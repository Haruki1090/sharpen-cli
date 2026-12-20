type Agent = "codex" | "claude";
const prompt = {codex: /^ *› (.+)$/u, claude: /^ *❯[ \u00a0](.+)$/u};
const rule = /^ *─{8,} *$/u;
const codexFooter = /^ +\? for shortcuts(?: +\d{1,3}% context left)? *$/u;
const claudeHistoryRule = /^ *─{3,} History \d{1,6}\/\d{1,6} ─{8,} *$/u;
const claudeFooter = /^ +(?:\? for shortcuts|(?:⏵⏵|⏸) (?:accept edits on|plan mode on|bypass permissions on|auto mode on)(?: \(shift\+tab to cycle\))?(?:[ ·]+[^\x00-\x1f]*)?) *$/u;
const claudeStatus = /^ +\uf09b [^\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]{1,300} +(?:Opus|Sonnet|Haiku) \d+(?:\.\d+)+ +(?:[█▓▒░]{1,24} +\d{1,3}% +)?\$\d+(?:\.\d+)?(?: +¥[\d,.]+)? +\d{1,3}% *$/u;
const unsafe = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const attachment = /\[(?:Image|Pasted(?: Content)?|File|Attachment)\b/i;

export function locateComposer(screen: string, agent: Agent, allowEmpty = false) {
  if (screen.length > 256_000) return null;
  const rows = screen.replace(/\r\n/g, "\n").split("\n").map(r => r.replace(/\x1b\[[0-9;:]*m/g, ""));
  const totalRows = rows.length;
  const blank = (r: string) => /^ *$/.test(r);
  const popBlanks = () => { while (rows.length && blank(rows.at(-1)!)) rows.pop(); };
  popBlanks();

  let row: string | undefined;
  let below = 0;
  let history = "";
  if (agent === "codex") {
    if (codexFooter.test(rows.at(-1) ?? "")) { rows.pop(); popBlanks(); }
    if (rule.test(rows.at(-1) ?? "")) {
      rows.pop();
      row = rows.pop();
      below = totalRows - rows.length - 1;
      if (!rule.test(rows.pop() ?? "")) return null;
    } else {
      const originalRows = screen.replace(/\r\n/g, "\n").split("\n").filter(r => !blank(r));
      if (!codexFooter.test(originalRows.at(-1) ?? "")) return null;
      row = rows.pop();
      below = totalRows - rows.length - 1;
      if (rows.length && !blank(rows.at(-1)!)) return null;
      const near = rows.slice(-8);
      const lastResponse = near.findLastIndex(r => /^ *• /u.test(r));
      if (near.slice(lastResponse + 1).some(r => /^ *[›❯] /u.test(r))) return null;
    }
    if (rows.slice(-8).some(r => /^ *(?:[•·] )?Working\b.*\besc to interrupt\b/i.test(r))) return null;
  } else {
    if (claudeFooter.test(rows.at(-1) ?? "")) {
      rows.pop(); popBlanks();
      if (claudeStatus.test(rows.at(-1) ?? "")) { rows.pop(); popBlanks(); }
    }
    if (!rule.test(rows.pop() ?? "")) return null;
    row = rows.pop();
    below = totalRows - rows.length - 1;
    const top = rows.pop() ?? "";
    if (!rule.test(top)) {
      if (!claudeHistoryRule.test(top)) return null;
      history = /History \d+\/\d+/u.exec(top)?.[0] ?? "";
    }
  }
  if (!row || unsafe.test(row)) return null;
  if (allowEmpty && agent === "claude" &&
      /^ *❯(?:[ \u00a0]+(?:Try (?:"[^"\r\n]+"|“[^”\r\n]+”))?)? *$/u.test(row) && !history) {
    return {draft:"", below, history, inputStart:row.indexOf("❯") + 3};
  }
  // Rex may right-pad rendered rows.
  const draft = prompt[agent].exec(row)?.[1]?.replace(/ +$/u, "");
  if (!draft || !draft.trim() || /^(?:[!/]|Ask Codex to do anything$|Try |Enter a prompt)/i.test(draft) ||
      attachment.test(draft)) return null;
  return {draft, below, history, inputStart:null};
}

export function readComposer(screen: string, agent: Agent): string | null {
  return locateComposer(screen, agent)?.draft ?? null;
}
