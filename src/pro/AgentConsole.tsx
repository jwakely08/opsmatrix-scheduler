// THE AGENT CONSOLE's page (agentConsole.ts): a box for a list of commands, Run, and the answer as
// text. Made for an AI agent working the app for Josh — one paste and one press instead of a
// screen per change — and plain enough for a person to try. The same thing is on every hub page as
// `window.opsmatrix.run(commands, { check })` for an agent that can run script in the page.
import { useState } from "react";
import { consoleHelp, type ConsoleResult } from "./agentConsole";

const EXAMPLE = JSON.stringify([{ do: "summary" }, { do: "schedules" }], null, 2);

export function AgentConsole({ run }: { run: (input: unknown, check: boolean) => ConsoleResult }) {
  const [text, setText] = useState(EXAMPLE);
  const [answer, setAnswer] = useState("");
  const [state, setState] = useState<"" | "ok" | "bad" | "check">("");
  const [copied, setCopied] = useState(false);

  const go = (check: boolean) => {
    const res = run(text, check);
    setAnswer(JSON.stringify(res, null, 2));
    setState(!res.ok ? "bad" : res.checkOnly ? "check" : "ok");
    setCopied(false);
  };
  const line = state === "bad" ? "✕ Nothing was saved — read the answer below for which command and why."
    : state === "check" ? "Checked only — nothing was saved."
    : state === "ok" ? "✓ Done." : "";

  return (
    <div className="agentconsole">
      <p className="ac-lead">
        For an AI agent working the app for you: a list of commands goes in the box, <b>Run</b> does all of them at once, and the answer comes back as text.
        A list is all or nothing — if one command can't be done, none is saved — and a saved list is one entry in History, so one Undo takes it all back.
      </p>
      <div className="ac-bar">
        <button type="button" className="pbtn primary ac-run" onClick={() => go(false)}>▶ Run</button>
        <button type="button" className="pbtn ac-check" onClick={() => go(true)}>Check only — don't save</button>
        <button type="button" className="pbtn ac-help" onClick={() => { setAnswer(JSON.stringify(consoleHelp(), null, 2)); setState(""); }}>Show every command</button>
        <button type="button" className="pbtn ac-clear" onClick={() => { setText(""); setAnswer(""); setState(""); }}>Clear</button>
      </div>
      <label className="ac-label" htmlFor="ac-in">Commands</label>
      <textarea id="ac-in" className="ac-in" aria-label="Commands" spellCheck={false} autoCapitalize="off" autoCorrect="off"
        value={text} onChange={(e) => setText(e.target.value)} rows={12} />
      {line && <div className={"ac-line " + state} role="status">{line}</div>}
      <div className="ac-bar">
        <label className="ac-label" htmlFor="ac-out">Answer</label>
        {answer && (
          <button type="button" className="pbtn ac-copy" onClick={() => { void navigator.clipboard?.writeText(answer).then(() => setCopied(true)).catch(() => undefined); }}>
            {copied ? "✓ Copied" : "Copy the answer"}
          </button>
        )}
      </div>
      <textarea id="ac-out" className="ac-out" aria-label="Answer" readOnly spellCheck={false} value={answer} rows={18} />
    </div>
  );
}
