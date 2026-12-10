// ADMIN SETTINGS — HISTORY (Josh, 2026-12-10). Every change to rooms and schedules, from both
// iPads, newest first — and "↶ Undo this change" on each one, which takes back that change alone
// (historyUndo.ts). Admin only: the page isn't reachable by a Scheduler or a view-only login
// (MapsApp gates the tab; the sidebar leaves it out). history.ts explains what is recorded.
import { useMemo, useState } from "react";
import type { ClassicData } from "./classicStore";
import { cantUndo, detailLines, headline, readLog, roomLabel, type HistoryEntry } from "./history";
import { undoEntry, undoQuestion, undoWords } from "./historyUndo";
import { roleName } from "./accountRole";
import type { Rules } from "./rules";

const person = (e: { who: string; role: string }) => e.who.trim() || roleName(e.role) || "This device";
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

function dayTitle(d: Date, now: Date): string {
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (dayKey(d) === dayKey(now)) return "Today";
  if (dayKey(d) === dayKey(y)) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export function HistoryApp({ data, rules, apply }: {
  data: ClassicData;
  rules: Rules;
  /** save the undone copy; false when the device couldn't */
  apply: (next: ClassicData, undoOf: string, note: string, roomIds: string[]) => boolean;
}) {
  const log = useMemo(() => [...readLog(data.v7)].reverse(), [data.v7]);
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ id: string; text: string; ok: boolean } | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const roomName = useMemo(() => {
    const by = new Map((data.v7.spaces ?? []).map((sp) => [String(sp.id), roomLabel(sp).replace(/^Room /, "")] as const));
    return (id: string) => by.get(id) ?? "a room that is gone";
  }, [data.v7.spaces]);

  const people = useMemo(() => [...new Set(log.map(person))].sort(), [log]);
  const rows = useMemo(() => log.map((e) => {
    const h = headline(e);
    return { e, h, text: `${h.title} ${h.sub} ${person(e)} ${e.changes.map((c) => c.label).join(" ")}`.toLowerCase() };
  }), [log]);
  const needle = q.trim().toLowerCase();
  const shown = rows.filter((r) => (!who || person(r.e) === who) && (!needle || r.text.includes(needle)));

  const now = new Date();
  const days: { title: string; rows: typeof shown }[] = [];
  for (const r of shown) {
    const title = dayTitle(new Date(r.e.at), now);
    const last = days[days.length - 1];
    if (last && last.title === title) last.rows.push(r); else days.push({ title, rows: [r] });
  }

  /** try the undo on a copy, so the question can say exactly what will happen */
  const tryUndo = (e: HistoryEntry) => {
    const copy: ClassicData = JSON.parse(JSON.stringify(data));
    const rep = undoEntry(copy, e, rules);
    return { copy, words: undoWords(rep), question: undoQuestion(rep) };
  };
  const ask = (e: HistoryEntry) => {
    setNote(null);
    const { question } = tryUndo(e);
    setAsking({ id: e.id, ok: question.ok, text: question.text });
  };
  const doUndo = (e: HistoryEntry) => {
    const { copy, words } = tryUndo(e);
    setAsking(null);
    if (!words.ok) { setNote(words); return; }
    const saved = apply(copy, e.id, `Undid: ${headline(e).title}`, e.changes.filter((c) => c.k === "room").map((c) => c.id));
    setNote(saved ? words : { ok: false, text: "This device couldn't save the undo (it's out of storage space), so nothing changed." });
  };

  return (
    <div className="pro-list histpage">
      <p className="pnote">
        Every change to rooms and schedules is listed here, newest first — yours and the other iPad's.
        <b> ↶ Undo this change</b> takes back that one change and leaves everything done since as it is.
        Only an Admin sees this page.
      </p>
      <div className="pro-filters wrap">
        <label className="psel grow"><span>Find</span>
          <input type="search" value={q} placeholder="a room number, a schedule, a name…" aria-label="Find a change"
            onChange={(ev) => setQ(ev.target.value)} />
        </label>
        {people.length > 1 && (
          <label className="psel"><span>Who</span>
            <select value={who} onChange={(ev) => setWho(ev.target.value)} aria-label="Whose changes">
              <option value="">Everyone</option>
              {people.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
        )}
      </div>
      {note && <p className={"histnote " + (note.ok ? "ok" : "bad")} role="status">{note.text}</p>}

      {log.length === 0 && (
        <p className="histempty">Nothing has been changed yet. As rooms and schedules are edited, each change is listed here.</p>
      )}
      {log.length > 0 && shown.length === 0 && <p className="histempty">No change matches that.</p>}

      {days.map((day) => (
        <section key={day.title + day.rows[0].e.id}>
          <h3>{day.title}</h3>
          {day.rows.map(({ e, h }) => {
            const why = cantUndo(e);
            const isOpen = open === e.id;
            return (
              <div key={e.id} className={"histcard" + (e.undone ? " undone" : "") + (e.undoOf ? " isundo" : "")}>
                <div className="histwhen">{clock(e.at)}</div>
                <div className="histmain">
                  <b>{h.title}</b>
                  {h.sub && <span>{h.sub}</span>}
                  <small>
                    {person(e)}{e.who.trim() && roleName(e.role) ? ` · ${roleName(e.role)}` : ""}
                    {e.undone && ` · undone ${new Date(e.undone.at).toLocaleDateString(undefined, { month: "short", day: "numeric" })} at ${clock(e.undone.at)}`}
                  </small>
                  {isOpen && (
                    <ul className="histlines">
                      {detailLines(e, roomName).map((line, i) => <li key={i}>{line}</li>)}
                      {e.big ? <li>This change touched too much to keep every detail.</li> : null}
                    </ul>
                  )}
                  {asking?.id === e.id && (
                    <div className="histask" role="alertdialog" aria-label="Undo this change?">
                      <p>{asking.text}</p>
                      {asking.ok && <button className="pbtn primary" onClick={() => doUndo(e)}>Yes, undo it</button>}
                      <button className="pbtn" onClick={() => setAsking(null)}>{asking.ok ? "No, keep it" : "OK"}</button>
                    </div>
                  )}
                </div>
                <div className="histbtns">
                  <button className="pbtn small" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : e.id)}>
                    {isOpen ? "Hide details" : "Show details"}
                  </button>
                  {why
                    ? <em>{why}</em>
                    : <button className="pbtn small undo" onClick={() => ask(e)}>↶ Undo this change</button>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
