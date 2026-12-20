import { test } from "node:test";
import assert from "node:assert/strict";
import { inlineRewrite, marker } from "../src/inline.ts";

const original = "Check the fixture";
const proposal = "Inspect the fixture and report the observed result.";
function fake(agent: "codex" | "claude" = "codex") {
  let draft = original;
  let identity = "same-pid";
  const writes: string[] = [];
  return {
    writes,
    edit: (text: string) => { draft = text; },
    swap: () => { identity = "new-pid"; },
    async read() { return {agent,identity,draft}; },
    async replace(text: string) { writes.push(text); draft = text; },
  };
}

for (const agent of ["codex","claude"] as const) {
  test(agent + " loading marker then proposal, no submit", async () => {
    const p = fake(agent);
    assert.equal(await inlineRewrite(p, async draft => {assert.equal(draft,original); return proposal;}), "applied");
    assert.deepEqual(p.writes,[marker,proposal]);
  });
}
test("change during request is preserved", async () => {
  const p = fake();
  assert.equal(await inlineRewrite(p, async () => {p.edit("new human input");return proposal;}),"changed");
  assert.deepEqual(p.writes,[marker]);
});
test("provider failure restores only the surviving marker", async () => {
  const p = fake();
  assert.equal(await inlineRewrite(p, async () => {throw new Error("provider");}),"provider");
  assert.deepEqual(p.writes,[marker,original]);
});
test("never restore into a replacement process", async () => {
  const p = fake("claude");
  assert.equal(await inlineRewrite(p, async () => {p.swap();throw new Error("provider");}),"provider");
  assert.deepEqual(p.writes,[marker]);
});
test("unconfirmed loading display prevents network and replacement", async () => {
  let requested = false;
  const p = fake();
  p.replace = async (text) => {p.writes.push(text);};
  assert.equal(await inlineRewrite(p, async () => {requested=true;return proposal;},async () => {}),"not-rendered");
  assert.deepEqual(p.writes,[marker]);
  assert.equal(requested,false);
});
test("commands, multiline and unknown composers never replace or call model", async () => {
  for (const text of ["/review","!git status","a\nb",marker]) {
    const p = fake(); p.edit(text);
    assert.equal(await inlineRewrite(p, async () => assert.fail("unexpected model invocation")),"unsupported");
    assert.deepEqual(p.writes,[]);
  }
});

import { rexPort } from "../src/inline.ts";
test("Rex writes one bracketed paste without Enter; IDs are pinned", async () => {
  const calls: any[] = [];
  const p = rexPort(async (method,params: any) => {
    calls.push({method,params});
    return {bytes_written:Buffer.byteLength(params.args.data)};
  },"session:01","block:02",501);
  await p.replace("candidate\nsecond line");
  assert.deepEqual(calls,[{method:"com.superlogical.terminal.write",params:{
    session_id:"session:01",block_id:"block:02",
    args:{data:"\x05\x15\x1b[200~candidate\nsecond line\x1b[201~"},
  }}]);
});
test("shell, cooked/no-echo, truncated screen and other user fail closed", async () => {
  for (const kind of ["shell","cooked","truncated","other-user"]) {
    const p = rexPort(async (method) => {
      if (method.endsWith(".process")) return {foreground:{pid:33,user_id:kind==="other-user"?502:501,path:kind==="shell"?"/bin/zsh":"/bin/codex"}};
      if (method.endsWith(".input_mode")) return {canonical:kind==="cooked",echo:false};
      if (method.endsWith(".modes")) return {modes:[{name:"bracketed_paste",set:true}]};
      if (kind==="truncated" && method.endsWith(".format")) return {id:1,content:"\n› draft\n\n  ? for shortcuts"};
      assert.fail("unexpected read/write: "+method);
    },"session:01","block:02",501);
    assert.equal(await p.read(),null);
  }
});

test("even an edit that leaves the normalized text equal blocks writeback", async () => {
  const p = fake();
  const read = p.read.bind(p);
  let rendering = "cursor-1";
  p.read = async () => ({...await read(), rendering});
  assert.equal(await inlineRewrite(p, async () => {rendering="cursor-2";return proposal;}),"changed");
  assert.deepEqual(p.writes,[marker]);
});

test("credential failure preserves the untouched draft and never calls the model", async () => {
  const p = fake("claude");
  assert.equal(await inlineRewrite(p, async () => assert.fail("unexpected model"), undefined,
    async () => { assert.equal((await p.read()).draft,original); throw new Error("denied"); }),"credential");
  assert.deepEqual(p.writes,[]);
});
test("edits while approving credentials are preserved", async () => {
  const p = fake("claude");
  assert.equal(await inlineRewrite(p, async () => assert.fail("unexpected model"), undefined,
    async () => p.edit("new human input")),"changed");
  assert.deepEqual(p.writes,[]);
});
test("validation failure restores the draft only when the marker is unchanged", async () => {
  const p = fake("claude");
  const source = "原因を調べて。修正しない。";
  p.edit(source);
  assert.equal(await inlineRewrite(p, async () => proposal),"refused");
  assert.deepEqual(p.writes,[marker,source]);
});

test("rewrites only the selected Claude history entry through Rex without Enter", async () => {
  const source = "保存後の並び順を調べて。修正しない。";
  const proposal = "保存後に並び順が変わる原因を調べて。\n修正しない。";
  const line = "─".repeat(66);
  let composer = source;
  let history = true;
  let status = "9%";
  let background = "Not the selected history entry";
  const sent: string[] = [];
  const p = rexPort(async (method, payload: any) => {
    if (method.endsWith(".process")) return {foreground:{pid:33,user_id:501,path:"/bin/claude"}};
    if (method.endsWith(".input_mode")) return {canonical:false,echo:false};
    if (method.endsWith(".modes")) return {modes:[{name:"bracketed_paste",set:true}]};
    if (method.endsWith(".size")) return {rows:6,columns:100};
    if (method.endsWith(".format") && payload.args.format === "vt") {
      return {eof:true,content:background + (composer ? "\x1b[3;16H" : "\x1b[3;3H")};
    }
    if (method.endsWith(".format")) return {eof:true,content:[
      background,
      history ? "─── History 2/13 " + line : line,
      "❯ " + composer,
      line,
      "  \uf09b main  fixture-repo  3*0  Opus 4.7  $0.07 ¥11 " + status,
      "  ⏵⏵ auto mode on (shift+tab to cycle)",
    ].join("\n")};
    if (method.endsWith(".write")) {
      const data: string = payload.args.data;
      if (data === "\x05") assert.equal(composer,marker);
      else if (data === "\x7f".repeat([...marker].length)) composer = "";
      else if (data.startsWith("\x05\x15")) {
        assert.match(data,/^\x05\x15\x1b\[200~[^\r\n]+\x1b\[201~$/u);
        composer = data.slice(8,-6);
        history = false;
      } else {
        assert.equal(composer,"");
        assert.match(data,/^\x1b\[200~[^\r]+\x1b\[201~$/u);
        composer = data.slice(6,-6);
      }
      return {bytes_written:Buffer.byteLength(data)};
    }
    assert.fail(method);
  },"session:01","block:02",501);
  assert.equal(await inlineRewrite(p, async draft => {
    sent.push(draft);
    assert.equal(composer,marker);
    background = "Terminal status redrew outside the composer";
    status = "10%";
    return proposal;
  }),"applied");
  assert.deepEqual(sent,[source]);
  assert.equal(composer,proposal);
});

test("Rex requires the cursor inside the recognized composer", async () => {
  const divider = "─".repeat(30);
  const screen = [divider,"❯ draft",divider,"  ? for shortcuts"].join("\n");
  for (const [sequence,ok] of [["\x1b[2;4H",true],["\x1b[3;4H",false],["",false]] as const) {
    const p = rexPort(async (method, payload: any) => {
      if (method.endsWith(".process")) return {foreground:{pid:33,user_id:501,path:"/bin/claude"}};
      if (method.endsWith(".input_mode")) return {canonical:false,echo:false};
      if (method.endsWith(".modes")) return {modes:[{name:"bracketed_paste",set:true}]};
      if (method.endsWith(".size")) return {rows:4,columns:30};
      if (method.endsWith(".format")) return {eof:true,content:payload.args.format === "text" ? screen : sequence};
      assert.fail(method);
    },"session:01","block:02",501);
    assert.equal(Boolean(await p.read()),ok);
  }
});
