import {execFile} from "node:child_process";
export const service = "sharpen-cli.opencode-go";
export const account = "opencode-go";
type Options = {encoding: "utf8"; timeout: number; maxBuffer: number; killSignal: "SIGKILL"; shell: false};
type KeychainRunner = (file: string, args: string[], opts: Options) => Promise<string>;
const run: KeychainRunner = (file,args,opts) =>
  new Promise((resolve,reject) => execFile(file,args,opts,(error,stdout) =>
    error ? reject(new Error("Keychain read failed.")) : resolve(stdout)));
export async function credential(
  mode: "env" | "keychain",
  platform = process.platform,
  environment: NodeJS.ProcessEnv = process.env,
  runner: KeychainRunner = run,
) {
  if (mode === "env") {
    const key = environment.OPENCODE_GO_API_KEY?.trim();
    if (!key) throw new Error("OPENCODE_GO_API_KEY を環境変数に設定してください。");
    return key;
  }
  if (platform !== "darwin") throw new Error("キーチェーンは macOS のみ対応です。");
  try {
    const key = (await runner("/usr/bin/security", ["find-generic-password","-s",service,"-a",account,"-w"],
      {encoding:"utf8",timeout:45000,maxBuffer:4096,killSignal:"SIGKILL",shell:false})).trim();
    if (!key || key.length > 2048 || !/^[\x21-\x7e]+$/.test(key)) throw new Error();
    return key;
  } catch {
    throw new Error("キーチェーンからキーを取得できませんでした。項目名・アカウント・アクセス許可を確認してください。");
  }
}
