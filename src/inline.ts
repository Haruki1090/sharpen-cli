import {execFile} from "node:child_process";
import {basename, isAbsolute} from "node:path";
import {pathToFileURL} from "node:url";
import {setTimeout as sleep} from "node:timers/promises";
import {checked, rewriteInstructions, validate} from "./core.ts";
import {credential} from "./credential.ts";
import {isProvider, requestRewrite, RewriteRequestError} from "./provider.ts";
import {locateComposer} from "./composer.ts";

type Agent = "codex" | "claude";
type Snapshot = { agent: Agent; identity: string; draft: string; rendering?: string };
type Port = { read(): Promise<Snapshot | null>; replace(text: string, original?: Snapshot): Promise<void> };
export const marker = "⏳ Sharpening...";

export async function inlineRewrite(port: Port, model: (draft: string) => Promise<string>,
    wait = () => sleep(70), prepare?: () => Promise<void>) {
  const original = await port.read();
  if (!original || original.draft === marker || original.draft.includes("\n") ||
      /^[!/]/u.test(original.draft.trimStart())) return "unsupported";
  let draft: string;
  try { draft = checked(original.draft); } catch { return "unsupported"; }
  const same = (s: Snapshot | null, text: string) =>
    s?.agent === original.agent && s.identity === original.identity && s.draft === text;
  let loading: Snapshot | null = null;
  let firstMarker: Snapshot | null = null;
  const sameRendering = (a: Snapshot | null, b: Snapshot | null) => a?.rendering === b?.rendering;
  const restore = async () => {
    const s = await port.read();
    if (loading && same(s, marker) && sameRendering(s, loading)) await port.replace(original.draft, s!);
  };
  try { await prepare?.(); } catch { return "credential"; }
  try {
    const before = await port.read();
    if (!same(before, original.draft) || !sameRendering(before, original)) return "changed";
    await port.replace(marker);

    for (let attempt = 0; attempt < 12; attempt++) {
      const snapshot = await port.read();
      if (same(snapshot, marker)) {
        if (firstMarker && sameRendering(snapshot, firstMarker)) { loading = snapshot; break; }
        firstMarker = snapshot;
      } else {
        firstMarker = null;
        if (snapshot && !same(snapshot, original.draft)) return "changed";
      }
      await wait();
    }
    if (!loading) return "not-rendered";
    const reject = async (reason: RewriteRequestError["outcome"] | "refused") => {
      try { await restore(); } catch { /* Do not retry a terminal write. */ }
      return reason;
    };
    let candidate: string;
    try { candidate = await model(draft); }
    catch (error) { return await reject(error instanceof RewriteRequestError ? error.outcome : "provider"); }
    let proposal: string;
    try { proposal = validate(draft, candidate); } catch { return await reject("refused"); }
    if (/^[!/]/u.test(proposal.trimStart()) || proposal === marker) return await reject("refused");
    const after = await port.read();
    if (!same(after, marker) || !sameRendering(after, loading)) return "changed";
    await port.replace(proposal, after!);
    return "applied";
  } catch {
    try { await restore(); } catch { /* Do not retry a terminal write. */ }
    return "failed";
  }
}

type RexCall = (method: string, payload: object) => Promise<any>;
function program(p: any): Agent | null {
  const paths = [p?.path, p?.invoked_path, p?.script].filter((x): x is string => typeof x === "string");
  const names = paths.map(x => basename(x));
  if (names.some(x => /^codex(?:-(?:aarch64|x86_64)-apple-darwin)?$/u.test(x))) return "codex";
  if (names.some(x => x === "claude") ||
    (typeof p?.path === "string" && /\/\.local\/share\/claude\/versions\/[^/]+$/u.test(p.path))) return "claude";
  return null;
}

export function rexPort(call: RexCall, sid: string, bid: string, uid: number): Port {
  const terminal = (method: string, args: object = {}) =>
    call("com.superlogical.terminal." + method, {session_id:sid, block_id:bid, args});
  async function write(data: string) {
    if ((await terminal("write",{data}))?.bytes_written !== Buffer.byteLength(data))
      throw new Error("Rex did not queue the full replacement.");
  }
  async function read(allowEmpty = false): Promise<Snapshot | null> {
    const p = (await terminal("process"))?.foreground;
    const agent = program(p);
    if (!agent || p.user_id !== uid || !Number.isSafeInteger(p.pid) || p.pid <= 1) return null;
    const input = await terminal("input_mode");
    if (input?.canonical !== false || input.echo !== false) return null;
    const modes = await terminal("modes");
    if (!Array.isArray(modes?.modes) || !modes.modes.some((m: any) =>
      (m?.name === "bracketed_paste" || (m?.number === 2004 && !m?.ansi)) && m.set === true)) return null;
    const screen = await terminal("format", {format:"text",trim:true,unwrap:false,max_bytes:262144});
    // Rex may include scrollback; keep it local.
    if (typeof screen?.content !== "string" || screen.id != null || screen.eof === false) return null;
    const composer = locateComposer(screen.content, agent, allowEmpty);
    if (!composer) return null;
    const vt = await terminal("format", {format:"vt",extra_cursor:true,max_bytes:262144});
    if (typeof vt?.content !== "string" || vt.id != null || vt.eof === false) return null;
    const cursor = /\x1b\[(\d+);(\d+)H$/u.exec(vt.content);
    const size = await terminal("size");
    const row = Number(cursor?.[1]), column = Number(cursor?.[2]);
    if (!Number.isSafeInteger(size?.rows) || !Number.isSafeInteger(size?.columns) ||
        !Number.isSafeInteger(row) || row < 1 || row !== size.rows - composer.below ||
        !Number.isSafeInteger(column) || column < 1 || column > size.columns ||
        (composer.inputStart !== null && column !== composer.inputStart)) return null;
    const rendering = JSON.stringify([composer.history, column, size.columns]);
    const ident = (x: any) => JSON.stringify([x?.pid,x?.user_id,x?.path,x?.invoked_path,x?.script,x?.cwd]);
    if (ident((await terminal("process"))?.foreground) !== ident(p)) return null;
    return {agent, identity:ident(p), draft:composer.draft, rendering};
  }
  return {
    read,
    async replace(next, previous) {
      const paste = "\x1b[200~" + checked(next) + "\x1b[201~";
      if (previous?.agent !== "claude" || previous.draft !== marker) {
        await write("\x05\x15" + paste);
        return;
      }
      await write("\x05");
      const end = await read();
      if (end?.identity !== previous.identity || end.draft !== marker)
        throw new Error("The loading marker is no longer selected.");
      await write("\x7f".repeat([...marker].length));
      for (let i = 0; i < 8; i++) {
        const state = await read(true);
        if (state?.identity !== previous.identity) break;
        if (state.draft === "") {
          await write(paste);
          return;
        }
        if (state.draft !== marker) break;
        await sleep(40);
      }
      throw new Error("Claude Code did not clear the loading marker.");
    },
  };
}

function rexCall(binary: string): RexCall {
  return (method,payload) => new Promise((resolve,reject) => {
    const child = execFile(binary,["--autostart=false","api","call",method,"-"],
      {encoding:"utf8",timeout:4500,maxBuffer:300000,killSignal:"SIGKILL",shell:false},
      (err,out) => {
        if (err) { reject(new Error("Rex terminal request failed.")); return; }
        try { resolve(JSON.parse(out)); } catch { reject(new Error("Invalid Rex response.")); }
      });
    child.stdin?.on("error", () => {});
    child.stdin?.end(JSON.stringify(payload));
  });
}

async function cli() {
  const [binary,sid,bid,model,mode,provider="opencode-go"] = process.argv.slice(2);
  if (!binary || !isAbsolute(binary) || !/^session:[0-9a-f-]+$/iu.test(sid ?? "") ||
      !/^block:[0-9a-f-]+$/iu.test(bid ?? "") || !/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,127}$/u.test(model ?? "") ||
      (mode !== "keychain" && mode !== "env") || !isProvider(provider) || typeof process.getuid !== "function") {
    process.exitCode = 1; return;
  }
  let key: string;
  const result = await inlineRewrite(rexPort(rexCall(binary),sid,bid,process.getuid()),
    draft => requestRewrite(provider,draft,rewriteInstructions(draft),model,key), undefined,
    async () => { key = await credential(mode,provider); });
  process.exitCode = {applied:0,unsupported:20,changed:21,"not-rendered":22,
    credential:23,provider:24,refused:25,failed:26,timeout:27,network:28,
    auth:29,access:30,limit:31,truncated:32}[result];
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  cli().catch(() => { process.exitCode = 1; });
