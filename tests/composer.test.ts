import {test} from "node:test";
import assert from "node:assert/strict";
import {readComposer} from "../src/composer.ts";
const footer="  ? for shortcuts            100% context left";
const rule="─────────────────────────────";
const codex=(line:string)=>"previous output\n\n› "+line+"\n\n"+footer+"\n";
const claude=(line:string)=>"previous ❯ history\n"+rule+"\n❯ "+line+"\n"+rule+"\n  ? for shortcuts\n";
test("reads idle Codex single-line rendered draft only",()=>{
  assert.equal(readComposer("› old message\n• older response\n"+codex("Inspect file @src/test.ts"),"codex"),"Inspect file @src/test.ts");
  assert.equal(readComposer(codex("  日本語を  そのまま"),"codex"),"  日本語を  そのまま");
});
test("reads isolated Claude single-line draft only",()=>{
  assert.equal(readComposer(claude("Inspect file @src/test.ts"),"claude"),"Inspect file @src/test.ts");
  assert.equal(readComposer(claude("調査だけ。修正しない。"),"claude"),"調査だけ。修正しない。");
});
test("exact marker and SGR presentation",()=>{
  for(const [make,agent] of [[codex,"codex"],[claude,"claude"]] as const) {
    assert.equal(readComposer(make("\x1b[2m⏳ Sharpening...\x1b[0m   ").replace(/\n/g,"\r\n"),agent),"⏳ Sharpening...");
  }
});
test("no generic or cross-agent fallback; no shell command/attachment placeholders",()=>{
  for(const agent of ["codex","claude"] as const) for (const screen of ["$ tool\n","> secret\n","❯ shell\n"]) assert.equal(readComposer(screen,agent),null);
  assert.equal(readComposer(claude("draft"),"codex"),null);
  assert.equal(readComposer(codex("draft"),"claude"),null);
  for(const value of ["!echo test","/model","[Pasted Content 1005 chars]","[Image #1]","Ask Codex to do anything"]) {
    assert.equal(readComposer(codex(value),"codex"),null);
  }
});
test("rejects wrapped, multiline, busy and ambiguous layouts",()=>{
  for(const screen of [
    codex("first\n  continued"), codex("first\n› second"),
    "› first\n\n› second\n\n"+footer,
    "• Working (1s • esc to interrupt)\n\n"+codex("draft"),
    codex("draft").replace(footer,"  unknown footer"),
  ]) assert.equal(readComposer(screen,"codex"),null);
  for(const screen of [claude("first\n  continued"),claude("first\n❯ second"),claude("draft")+"unknown footer\n"]) assert.equal(readComposer(screen,"claude"),null);
});
test("rejects unrecognized terminal controls",()=>{
  assert.equal(readComposer(codex("abc\x1b[2Jdef"),"codex"),null);
  assert.equal(readComposer(claude("abc\u202edef"),"claude"),null);
});


test("Codex 0.177.4: paired dividers and no footer after entering text", () => {
  assert.equal(readComposer("  >_ OpenAI Codex (v0.177.4)\n\n────────────────────────\n› DraftX7_FIXTURE\n────────────────────────\n\n","codex"),"DraftX7_FIXTURE");
  assert.equal(readComposer("────────────────────────\n› line one\na continuation\n────────────────────────\n","codex"),null);
});

test("Claude Code 2.1.353: NBSP and auto mode footer", () => {
  assert.equal(readComposer("────────────────────────\n❯\u00a0DraftX7_FIXTURE\n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle) · ← for agents · ◐ medium · /effort\n","claude"),"DraftX7_FIXTURE");
});

test("Claude active mode footer without optional agents hint", () => {
  assert.equal(readComposer("────────────────────────\n❯\u00a0DraftX7_FIXTURE\n────────────────────────\n  ⏵⏵ auto mode on (shift+tab to cycle)             ◐ medium · /effort\n","claude"),"DraftX7_FIXTURE");
});

test("Claude Code accepts a recognized custom status above its mode footer", () => {
  const status = "  \uf09b main  fixture-repo  3*0  Opus 4.7  $0.07 ¥11 9%";
  const mode = "  ⏵⏵ auto mode on (shift+tab to cycle)";
  const rendered = (draft: string, footer: string) =>
    [rule, "❯\u00a0" + draft, rule, footer].join("\n");
  const draft = "一覧の並び順が戻る。原因だけ調べて。";
  assert.equal(readComposer(rendered(draft, status + "\n" + mode), "claude"), draft);
  assert.equal(readComposer(rendered("⏳ Sharpening...", status + "\n" + mode), "claude"), "⏳ Sharpening...");
  assert.equal(readComposer(rendered(draft, "  other status\n" + mode), "claude"), null);
  assert.equal(readComposer(rendered(draft, status + "\n" + status + "\n" + mode), "claude"), null);
  assert.equal(readComposer(rendered(draft + "\n  wrapped", status + "\n" + mode), "claude"), null);
});

test("Claude history accepts only a single visible entry in the composer", () => {
  const top = "─── History 12/99 " + rule;
  const render = (draft: string, divider = top) =>
    [divider, "❯ " + draft, rule, "  ? for shortcuts"].join("\n");
  assert.equal(readComposer(render("visible draft"),"claude"),"visible draft");
  for (const draft of ["first\n  continued","/help","[Image #1]"]) {
    assert.equal(readComposer(render(draft),"claude"),null);
  }
  assert.equal(readComposer(render("draft",top.replace("History","Search")),"claude"),null);
  assert.equal(readComposer("  History 12/99\n❯ visible draft","claude"),null);
});

test("Claude Code recognizes the status footer when the usage meter appears", () => {
  const status = "  \uf09b main  fixture  1*0  Opus 4.7  ███░░ 42%  $0.17 ¥1,029 81%";
  const mode = "  ⏵⏵ auto mode on · 1 task";
  const rows = [rule, "❯\u00a0確認だけ。修正しない。", rule, status, mode];
  assert.equal(readComposer(rows.join("\n"),"claude"),"確認だけ。修正しない。");
  assert.equal(readComposer(rows.map(row => row === status ? status.replace("42%","unknown") : row).join("\n"),"claude"),null);
});
