// UNDO ONE ENTRY OF THE HISTORY LOG — and only that one (history.ts explains the log).
//
// The rule, field by field: a field goes back to its value BEFORE the entry only while it still
// holds the value the entry left it with. If somebody has changed it again since, it is left
// alone and named in the report — undoing an old mistake must never wipe out later work.
//   • a room the entry deleted is put back whole (unless a room with that id is there);
//   • a room the entry added is deleted, with every reference to it (deleteSpace);
//   • a schedule's rooms go back room by room: the ones the entry put on come off, the ones it
//     took off go back on — whatever else has been put on or taken off since stays;
//   • the app's own one-time stamps (`sysFix`, `typeFix`) are never taken back, or the app would
//     simply redo the automatic change the person just undid.
// Then the touched rooms' minutes are worked out again and their schedules follow.
//
// Pure: works on the data it is handed. historyUndo.test.ts.
import {
  deleteSchedule, deleteSpace, refreshScheduleCoverage, syncSpaceMinutes,
  type ClassicData, type ClassicSchedule, type ClassicSpace
} from "./classicStore";
import { fieldLabel, sameValue, type HistoryChange, type HistoryEntry } from "./history";
import type { Rules } from "./rules";

export interface UndoReport {
  /** rooms and schedules that went back (at least in part) — how many, and which */
  done: number;
  back: string[];
  /** what was left alone, and why — in plain words */
  skipped: { label: string; what: string; why: string }[];
}

const STAMP = (field: string) => /Fix$/.test(field);
const copy = <T,>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const AGAIN = "it has been changed again since";

function putBack(rec: Record<string, unknown>, field: string, before: unknown) {
  if (before === null || before === undefined) delete rec[field]; else rec[field] = copy(before);
}

function undoRoom(data: ClassicData, c: HistoryChange, rep: UndoReport, touched: Set<string>) {
  const spaces = data.v7.spaces ?? (data.v7.spaces = []);
  const at = spaces.findIndex((s) => String(s.id) === c.id);
  if (c.op === "removed") {
    if (at >= 0) { rep.skipped.push({ label: c.label, what: "", why: "it is already there" }); return; }
    if (!c.was) { rep.skipped.push({ label: c.label, what: "", why: "its details were not kept" }); return; }
    spaces.push(copy(c.was) as ClassicSpace);
    touched.add(c.id); rep.done++; rep.back.push(c.label);
    return;
  }
  if (c.op === "added") {
    if (at < 0) { rep.skipped.push({ label: c.label, what: "", why: "it was already deleted" }); return; }
    deleteSpace(data, c.id);
    rep.done++; rep.back.push(c.label);
    return;
  }
  if (at < 0) { rep.skipped.push({ label: c.label, what: "", why: "this room is no longer there" }); return; }
  const room = spaces[at] as Record<string, unknown>;
  let any = false;
  for (const [field, [before, after]] of Object.entries(c.f ?? {})) {
    if (STAMP(field)) continue;
    if (sameValue(room[field], after)) { putBack(room, field, before); any = true; }
    else if (!sameValue(room[field], before)) rep.skipped.push({ label: c.label, what: fieldLabel(field), why: AGAIN });
  }
  if (any) { touched.add(c.id); rep.done++; rep.back.push(c.label); }
}

function undoSchedule(data: ClassicData, c: HistoryChange, rep: UndoReport, touched: Set<string>) {
  const scheds = data.v7.schedules ?? (data.v7.schedules = []);
  const have = new Set((data.v7.spaces ?? []).map((s) => String(s.id)));
  const at = scheds.findIndex((s) => String(s.id) === c.id);
  if (c.op === "removed") {
    if (at >= 0) { rep.skipped.push({ label: c.label, what: "", why: "it is already there" }); return; }
    if (!c.was) { rep.skipped.push({ label: c.label, what: "", why: "its details were not kept" }); return; }
    const s = copy(c.was) as ClassicSchedule;
    // never a schedule pointing at rooms that are gone
    if (Array.isArray(s.spaceOrder)) s.spaceOrder = s.spaceOrder.filter((id) => have.has(String(id)));
    if (s.roomTasks) for (const id of Object.keys(s.roomTasks)) if (!have.has(id)) delete s.roomTasks[id];
    scheds.push(s);
    for (const id of s.spaceOrder ?? []) touched.add(String(id));
    rep.done++; rep.back.push(c.label);
    return;
  }
  if (c.op === "added") {
    if (at < 0) { rep.skipped.push({ label: c.label, what: "", why: "it was already deleted" }); return; }
    deleteSchedule(data, c.id);
    rep.done++; rep.back.push(c.label);
    return;
  }
  if (at < 0) { rep.skipped.push({ label: c.label, what: "", why: "this schedule is no longer there" }); return; }
  const sched = scheds[at] as ClassicSchedule & Record<string, unknown>;
  let any = false;
  for (const [field, [before, after]] of Object.entries(c.f ?? {})) {
    if (field === "spaceOrder") {
      const was = Array.isArray(before) ? before.map(String) : [], left = Array.isArray(after) ? after.map(String) : [];
      const cur = (sched.spaceOrder ?? []).map(String);
      let next: string[];
      if (sameValue(cur, left)) next = was.filter((id) => have.has(id));
      else {
        const putOn = new Set(left.filter((id) => !was.includes(id)));
        next = cur.filter((id) => !putOn.has(id));
        for (const id of was) if (!left.includes(id) && !next.includes(id) && have.has(id)) next.push(id);
      }
      if (!sameValue(cur, next)) {
        for (const id of [...cur, ...next]) if (cur.includes(id) !== next.includes(id)) touched.add(id);
        sched.spaceOrder = next;
        any = true;
      }
      continue;
    }
    if (field.startsWith("roomTasks.")) {
      const rid = field.slice(10);
      const picks = (sched.roomTasks ?? (sched.roomTasks = {})) as Record<string, unknown>;
      if (sameValue(picks[rid], after)) {
        if (before === null || before === undefined || !have.has(rid)) delete picks[rid]; else picks[rid] = copy(before);
        touched.add(rid); any = true;
      }
      continue; // picks changed again since follow the room's tasks; nothing to tell the person
    }
    if (STAMP(field)) continue;
    if (sameValue(sched[field], after)) { putBack(sched, field, before); any = true; }
    else if (!sameValue(sched[field], before)) rep.skipped.push({ label: c.label, what: fieldLabel(field), why: AGAIN });
  }
  if (any) { sched.updatedAt = new Date().toISOString(); rep.done++; rep.back.push(c.label); }
}

/** undo `entry` inside `data` (which is changed in place) and say what went back and what didn't */
export function undoEntry(data: ClassicData, entry: HistoryEntry, rules: Rules): UndoReport {
  const rep: UndoReport = { done: 0, back: [], skipped: [] };
  const touched = new Set<string>();
  // rooms first: a schedule can only take back rooms that are there
  for (const c of entry.changes) if (c.k === "room") undoRoom(data, c, rep, touched);
  for (const c of entry.changes) if (c.k === "schedule") undoSchedule(data, c, rep, touched);
  const ids = [...touched].filter((id) => (data.v7.spaces ?? []).some((s) => String(s.id) === id));
  for (const sp of data.v7.spaces ?? []) if (touched.has(String(sp.id))) syncSpaceMinutes(sp, rules);
  if (ids.length) refreshScheduleCoverage(data, rules, ids);
  return rep;
}

/** "Room 500", "Room 500 and Schedule 101 East", or a count when there are many */
function whatWentBack(rep: UndoReport): { text: string; one: boolean } {
  const b = rep.back;
  if (b.length === 1) return { text: b[0], one: true };
  if (b.length > 1 && b.length <= 3) return { text: `${b.slice(0, -1).join(", ")} and ${b[b.length - 1]}`, one: false };
  return { text: `${rep.done.toLocaleString()} rooms and schedules`, one: false };
}

/** the question before the undo: what it will put back, and what it will leave alone */
export function undoQuestion(rep: UndoReport): { ok: boolean; text: string } {
  const w = undoWords(rep);
  if (!w.ok) return w;
  const what = whatWentBack(rep);
  return { ok: true, text: `This will put ${what.text} back the way ${what.one ? "it was" : "they were"}.` + w.text.slice(w.text.indexOf(".") + 1) };
}

/** the report, as the two sentences the person reads */
export function undoWords(rep: UndoReport): { ok: boolean; text: string } {
  const left = rep.skipped.slice(0, 6).map((s) => (s.what ? `${s.label} (${s.what})` : s.label) + ` — ${s.why}`);
  const more = rep.skipped.length > 6 ? ` …and ${rep.skipped.length - 6} more.` : "";
  if (!rep.done) {
    return { ok: false, text: "Nothing was undone" + (left.length ? `: ${left.join("; ")}.${more}` : " — everything in this change is already back the way it was.") };
  }
  return {
    ok: true,
    text: `Undone — ${whatWentBack(rep).text} ${whatWentBack(rep).one ? "is" : "are"} back the way ${whatWentBack(rep).one ? "it was" : "they were"}.` +
      (left.length ? ` Left alone: ${left.join("; ")}.${more}` : "")
  };
}
