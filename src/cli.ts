import {stdin, stdout, stderr, argv} from "node:process";
import {randomInt} from "node:crypto";
import {createInterface} from "node:readline";
import {checked, validate, generate, EXAMPLE, PROPOSAL} from "./core.ts";
import {credential, credentialSpec} from "./credential.ts";
import {isProvider, type Provider} from "./provider.ts";
const HELP = "使い方:\n  bun run src/cli.ts --demo [--output prompt]\n  bun --no-env-file run src/cli.ts --provider opencode-go|openai|anthropic --model <model-id> [--credential env|keychain] < draft.txt\n既定は原文と候補を表示するのみ。--output prompt は候補のみ表示します。\n";
async function readInteractive(provider:Provider) {
  if (!stdin.isTTY) throw new Error("対話モードには専用のターミナルが必要です。");
  stderr.write("自分で選んだ下書きだけ貼り付け、最後に別の行で ::end と入力します。確定前は送信されません。\n");
  const rl = createInterface({input: stdin, terminal: false, crlfDelay: Infinity});
  const lines = rl[Symbol.asyncIterator]();
  const draft: string[] = [];
  let size = 0;
  try {
    for (;;) {
      const line = await lines.next();
      if (line.done) throw new Error("取り消しました。送信していません。");
      if (line.value === "::end") break;
      size += line.value.length + 1;
      if (size > 8000) throw new Error("下書きの上限は8,000文字です。");
      draft.push(line.value);
    }
    const source = checked(draft.join("\n"));
    const code = String(randomInt(100000, 1000000));
    stderr.write("\n【"+credentialSpec[provider].label+" に送る下書き】\n"+source+"\n\n送ってよければ確認コード "+code+" を入力してください。他の入力は取り消しです。\n");
    const confirmation = await lines.next();
    if (confirmation.done || confirmation.value !== code) throw new Error("取り消しました。送信していません。");
    return source;
  } finally { rl.close(); }
}
async function main() {
  const args = argv.slice(2);
  if (!args.length || args.length === 1 && args[0] === "--help") { stdout.write(HELP); return; }
  const opt = new Map<string, string>();
  for (let i=0;i<args.length;i++) {
    const a=args[i];
    if (!["--demo","--interactive","--output","--provider","--model","--credential"].includes(a) || opt.has(a)) throw new Error("引数を確認してください。--help を参照。");
    const v=(a==="--demo" || a==="--interactive")?"yes":args[++i];
    if (!v || v.startsWith("--")) throw new Error("引数の値を指定してください。");
    opt.set(a,v);
  }
  if (opt.has("--output") && opt.get("--output")!=="prompt") throw new Error("--output は prompt のみ対応。");
  const credentialMode = opt.get("--credential") ?? "env";
  if (credentialMode !== "env" && credentialMode !== "keychain") throw new Error("--credential は env または keychain のみ対応。");
  let source: string, proposal: string;
  if (opt.has("--demo")) {
    if (opt.has("--provider")||opt.has("--model")||opt.has("--interactive")||opt.has("--credential")) throw new Error("デモと実APIは併用できません。");
    source=EXAMPLE; proposal=validate(source,PROPOSAL);
  } else {
    const model = opt.get("--model");
    const provider = opt.get("--provider");
    if (!isProvider(provider) || !model || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/.test(model))
      throw new Error("接続先とモデルを明示してください。--help を参照。");
    if (opt.has("--interactive")) {

      source=await readInteractive(provider);
    } else {
      if (stdin.isTTY) throw new Error("下書きは標準入力に渡してください。");
      stdin.setEncoding("utf8");
      let input="";
      for await (const chunk of stdin) { input += chunk; if (input.length>8000) throw new Error("下書きの上限は8,000文字です。"); }
      source=checked(input);

    }
    proposal=await generate(source,{provider,model,key:await credential(credentialMode,provider)});
  }
  stdout.write(opt.has("--output") ? proposal+"\n" : "【原文】\n"+source+"\n\n【提案】\n"+proposal+"\n\nコーディングエージェントには未送信。禁止事項と権限が保たれているか読んでから使ってください。\n");
}
main().catch(e => {stderr.write((e instanceof Error ? e.message : "処理に失敗しました。")+"\n"); process.exitCode=1;});
