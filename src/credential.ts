import {execFile} from "node:child_process";
import type {Provider} from "./provider.ts";
export const credentialSpec = {
  "opencode-go": {label:"OpenCode Go", variable:"OPENCODE_GO_API_KEY", account:"opencode-go"},
  openai: {label:"OpenAI", variable:"OPENAI_API_KEY", account:"openai"},
  anthropic: {label:"Anthropic", variable:"ANTHROPIC_API_KEY", account:"anthropic"},
} as const satisfies Record<Provider, {label:string; variable:string; account:string}>;
type Options = {encoding: "utf8"; timeout: number; maxBuffer: number; killSignal: "SIGKILL"; shell: false};
type KeychainRunner = (file: string, args: string[], opts: Options) => Promise<string>;
const run: KeychainRunner = (file,args,opts) =>
  new Promise((resolve,reject) => execFile(file,args,opts,(error,stdout) =>
    error ? reject(new Error("Keychain read failed.")) : resolve(stdout)));
export async function credential(
  mode: "env" | "keychain",
  provider: Provider,
  dependencies: {platform?:string; environment?:NodeJS.ProcessEnv; runner?:KeychainRunner} = {},
) {
  const {platform=process.platform, environment=process.env, runner=run} = dependencies;
  const {variable,account} = credentialSpec[provider];
  const service = "sharpen-cli." + account;
  const valid = (key?:string): key is string => Boolean(key && key.length <= 2048 && /^[\x21-\x7e]+$/.test(key));
  if (mode === "env") {
    const key = environment[variable]?.trim();
    if (!valid(key)) throw new Error(variable + " にこの接続先のAPIキーを設定してください。");
    return key;
  }
  if (platform !== "darwin") throw new Error("キーチェーンは macOS のみ対応です。");
  try {
    const key = (await runner("/usr/bin/security", ["find-generic-password","-s",service,"-a",account,"-w"],
      {encoding:"utf8",timeout:45000,maxBuffer:4096,killSignal:"SIGKILL",shell:false})).trim();
    if (!valid(key)) throw new Error();
    return key;
  } catch {
    throw new Error("キーチェーンからキーを取得できませんでした。項目名 " + service + "・アカウント " + account + "・アクセス許可を確認してください。");
  }
}
