export type Provider = "opencode-go" | "openai" | "anthropic";

export function isProvider(value: unknown): value is Provider {
  return value === "opencode-go" || value === "openai" || value === "anthropic";
}

export class RewriteRequestError extends Error {
  readonly outcome: "timeout" | "network" | "auth" | "access" | "limit" | "truncated" | "provider";
  constructor(outcome: RewriteRequestError["outcome"], message: string) {
    super(message);
    this.outcome = outcome;
  }
}

const endpoints: Record<Provider, string> = {
  "opencode-go": "https://opencode.ai/inference/go/openai/v1/chat/completions",
  openai: "https://api.openai.com/v1/responses",
  anthropic: "https://api.anthropic.com/v1/messages",
};

function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}
function arr(value: unknown): unknown[] { return Array.isArray(value) ? value : []; }
function texts(parts: unknown, type: string): string | null {
  const blocks = arr(parts).map(object);
  if (!blocks.length || blocks.some(block => block.type !== type || typeof block.text !== "string")) return null;
  return blocks.map(block => block.text).join("\n");
}
function responseText(provider: Provider, payload: unknown): string | null {
  const data = object(payload);
  if (provider === "openai") {
    if (data.status !== "completed" || data.error || data.incomplete_details) return null;
    const outputs = arr(data.output).map(object);
    const messages = outputs.filter(item => item.type !== "reasoning");
    if (messages.length !== 1) return null;
    const [message] = messages;
    if (message.type !== "message" || message.role !== "assistant" || message.status !== "completed") return null;
    return texts(message.content, "output_text");
  }
  if (provider === "anthropic") {
    if (data.stop_reason !== "end_turn" || data.type !== "message" || data.role !== "assistant") return null;
    return texts(data.content, "text");
  }
  const choices = arr(data.choices);
  if (choices.length !== 1) return null;
  const choice = object(choices[0]);
  const message = object(choice.message);
  if (choice.finish_reason !== "stop" || (message.role !== undefined && message.role !== "assistant") ||
    message.refusal || message.function_call || arr(message.tool_calls).length > 0 ||
    (message.tool_calls != null && !Array.isArray(message.tool_calls))) return null;
  return typeof message.content === "string" ? message.content : null;
}

export async function requestRewrite(
  provider: Provider, draft: string, system: string, model: string, key: string, send: typeof fetch = fetch,
): Promise<string> {
  if (!isProvider(provider)) throw new Error("未対応の接続先です。");
  const credential = key.trim();
  if (!credential || !/^[\x21-\x7e]+$/.test(credential)) throw new Error("APIキーの形式が正しくありません。");
  if ([draft,system,model].some(value => value.includes(credential))) throw new Error("認証情報を含むため送信しませんでした。");

  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "sharpen-cli/1.0.0" };
  let body: Record<string, unknown>;
  if (provider === "openai") {
    headers.Authorization = "Bearer " + credential;
    body = {model, instructions:system, input:draft, max_output_tokens:1000, store:false};
  } else if (provider === "anthropic") {
    headers["x-api-key"] = credential;
    headers["anthropic-version"] = "2023-06-01";
    body = {model, system, max_tokens:1000, messages:[{role:"user",content:draft}]};
  } else {
    headers.Authorization = "Bearer " + credential;
    headers["x-opencode-session"] = crypto.randomUUID();
    body = {model, max_tokens:1000, messages:[{role:"system",content:system},{role:"user",content:draft}]};
    if (/^deepseek-v4(?:[.-]|$)/i.test(model)) body.thinking = {type:"disabled"};
  }

  const signal = AbortSignal.timeout(30000);
  let response: Response;
  try {
    response = await send(endpoints[provider], {
      method:"POST", redirect:"error", signal,
      headers, body:JSON.stringify(body),
    });
  } catch {
    throw signal.aborted
      ? new RewriteRequestError("timeout","モデルの応答がタイムアウトしました。")
      : new RewriteRequestError("network","モデルへ接続できませんでした。");
  }
  if (!response.ok) {
    const outcome = response.status === 401 ? "auth" : response.status === 403 ? "access"
      : response.status === 429 ? "limit" : "provider";
    throw new RewriteRequestError(outcome,"モデルがリクエストを受理しませんでした (HTTP " + response.status + ")。");
  }
  let payload: unknown;
  try { payload = await response.json(); }
  catch {
    throw signal.aborted
      ? new RewriteRequestError("timeout","モデルの応答がタイムアウトしました。")
      : new RewriteRequestError("provider","モデルの応答形式を確認できませんでした。");
  }
  const data = object(payload);
  if ((provider === "opencode-go" && object(arr(data.choices)[0]).finish_reason === "length") ||
      (provider === "openai" && object(data.incomplete_details).reason === "max_output_tokens") ||
      (provider === "anthropic" && data.stop_reason === "max_tokens")) {
    throw new RewriteRequestError("truncated","モデルの応答が出力上限で打ち切られました。");
  }
  const proposal = responseText(provider, payload);
  if (!proposal?.trim() || proposal.includes(credential))
    throw new Error("安全に表示できる完全な書き換えを取得できませんでした。");
  return proposal;
}
