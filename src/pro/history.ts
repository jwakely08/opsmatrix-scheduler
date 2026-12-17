// THE HISTORY LOG (Josh, 2026-12-10: "a history log that I can revert back to in case there was a
// mistake made … go back and track one specific mistake and undo that one instead of like erasing
// everything that was done").
//
// What it is: every time the workspace is saved (classicStore.saveClassic), the rooms and schedules
// about to be written are compared with the ones already on the device, and what differs is kept
// as ONE entry — who, when, and for each room / schedule touched the fields that changed, each
// with its value before and after. That before/after pair is what lets ONE entry be undone later
// without touching anything done since (historyUndo.ts).
//
// Where it lives: `opsmatrix_v7 → settings.changeLog`, a list of records that each carry an `id`.
//   • inside the main store, because a NEW store needs a database migration (workspaceStore.ts) —
//     this rides the existing sync, and workspaceMerge.ts already combines id-keyed lists record
//     by record, so both iPads' entries end up in one log;
//   • under `settings`, because the classic page rewrites the whole store from memory and keeps
//     only the top-level keys it knows — but it does keep every setting it was given.
//   A Scheduler's device may add to it (roleGuard.ts SCHEDULER_SETTINGS); only an Admin sees it.
//
// What is NOT covered (v1): Scope's rules, the floor plans and their pictures, the Calibration
// Editor's drafts, routes, Floor Care — those are other stores. An entry too large to keep its
// undo (a re-priced building) is kept as a line with no undo.
//
// Pure — no storage, no clock unless handed one. history.test.ts.
import type { ClassicSchedule, ClassicSpace } from "./classicStore";
import { deepEqual } from "./workspaceMerge";

/** one room or schedule, as an entry remembers it */
export interface HistoryChange {
  k: "room" | "schedule";
  id: string;
  /** "Room 501", "Schedule 101 East Wing" — as it read when the change was made */
  label: string;
  op: "changed" | "added" | "removed";
  /** changed: field → [before, after]; a blank is null. A schedule's task picks are one field per room: "roomTasks.<room id>" */
  f?: Record<string, [unknown, unknown]>;
  /** removed: the whole record, so it can be put back */
  was?: Record<string, unknown>;
}

export interface HistoryEntry {
  id: string;
  /** when it happened (ISO) — and, for changes that ran together, when the last of them did */
  at: string;
  to?: string;
  /** the login's name ("" on a device with no sign-in) and role */
  who: string;
  role: string;
  /** the screen's own words for what it did, when it gave any */
  note?: string;
  changes: HistoryChange[];
  /** too large to keep an undo for: how many records it touched */
  big?: number;
  /** this entry IS an undo — of that entry */
  undoOf?: string;
  /** this entry was undone */
  undone?: { at: string; who: string };
}

export interface HistoryAuthor { who: string; role: string }
export interface HistoryOpts { note?: string; undoOf?: string; author?: HistoryAuthor; now?: Date }

/** the slice of the main store the log reads */
export interface LoggedStore {
  spaces?: ClassicSpace[];
  schedules?: ClassicSchedule[];
  settings?: Record<string, unknown>;
  [k: string]: unknown;
}

export const HISTORY_KEY = "changeLog";
/** never recorded: they move with every save and are worked out again anyway */
// dayAuto: the days the app itself picked for a room or task (dayPlan.ts) — bookkeeping, not a person's change
const QUIET = new Set(["updatedAt", "estimatedCleaningMinutes", "dayAuto"]);
export const MAX_ENTRIES = 300;
/** the whole log, as text — iPads give a website very little storage */
export const MAX_LOG_CHARS = 300_000;
/** one entry, as text; past this it keeps its line but not its undo */
export const MAX_ENTRY_CHARS = 100_000;
/** changes by the same person to the same records within this long are one entry (typing a name) */
export const RUN_TOGETHER_MS = 30_000;

const blank = (v: unknown) => v === undefined || v === null || v === "" ||
  (Array.isArray(v) ? v.length === 0 : typeof v === "object" && Object.keys(v as object).length === 0);
/** the same value — a missing field, null, "", an empty list and an empty set of picks are all "blank" */
export const sameValue = (a: unknown, b: unknown): boolean => (blank(a) && blank(b)) || deepEqual(a, b);

export function roomLabel(sp: { roomNumber?: unknown; roomName?: unknown }): string {
  const num = String(sp.roomNumber ?? "").trim(), name = String(sp.roomName ?? "").trim();
  return num ? `Room ${num}` : name || "A room with no number";
}
export function scheduleLabel(s: { num?: unknown; name?: unknown }): string {
  // its name only — the number it was made under is not shown anywhere (classicStore.schedName)
  const t = String(s.name ?? "").trim() || String(s.num ?? "").trim();
  return t ? `Schedule ${t}` : "A schedule with no name";
}

export function readLog(v7: LoggedStore | null | undefined): HistoryEntry[] {
  const log = v7?.settings?.[HISTORY_KEY];
  return Array.isArray(log) ? (log as HistoryEntry[]).filter((e) => e && typeof e === "object" && typeof e.id === "string" && Array.isArray(e.changes)) : [];
}

function fieldsOf(before: Record<string, unknown>, after: Record<string, unknown>, perRoom?: string): Record<string, [unknown, unknown]> {
  const f: Record<string, [unknown, unknown]> = {};
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (QUIET.has(key) || key === "id") continue;
    const b = before[key], a = after[key];
    if (sameValue(b, a)) continue;
    if (key === perRoom) {
      // a schedule's task picks: one line per room, so one room's picks can go back on their own
      const bo = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
      const ao = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      for (const rid of new Set([...Object.keys(bo), ...Object.keys(ao)])) {
        if (!sameValue(bo[rid], ao[rid])) f[`${key}.${rid}`] = [bo[rid] ?? null, ao[rid] ?? null];
      }
      continue;
    }
    f[key] = [b ?? null, a ?? null];
  }
  return f;
}

function diffList<T extends { id: string }>(
  k: "room" | "schedule", before: T[], after: T[], label: (r: T) => string, perRoom?: string
): HistoryChange[] {
  const out: HistoryChange[] = [];
  const was = new Map(before.map((r) => [String(r.id), r] as const));
  const now = new Map(after.map((r) => [String(r.id), r] as const));
  for (const r of after) {
    const b = was.get(String(r.id));
    if (!b) { out.push({ k, id: String(r.id), label: label(r), op: "added" }); continue; }
    if (b === r) continue;
    const f = fieldsOf(b as Record<string, unknown>, r as Record<string, unknown>, perRoom);
    if (Object.keys(f).length) out.push({ k, id: String(r.id), label: label(r), op: "changed", f });
  }
  for (const r of before) {
    if (!now.has(String(r.id))) out.push({ k, id: String(r.id), label: label(r), op: "removed", was: JSON.parse(JSON.stringify(r)) });
  }
  return out;
}

/** what differs between the rooms and schedules on the device and the ones about to be saved */
export function diffWorkspace(before: LoggedStore, after: LoggedStore): HistoryChange[] {
  const list = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]).filter((r) => r && typeof r === "object" && (r as { id?: unknown }).id !== undefined) : []);
  return [
    ...diffList("room", list<ClassicSpace>(before.spaces), list<ClassicSpace>(after.spaces), roomLabel),
    // a cleaning project's schedule is made by Max Notes, not by a person on these screens
    ...diffList("schedule", list<ClassicSchedule>(before.schedules).filter((s) => !s.projectNoteId),
      list<ClassicSchedule>(after.schedules).filter((s) => !s.projectNoteId), scheduleLabel, "roomTasks")
  ];
}

const keyOf = (c: HistoryChange) => `${c.k}:${c.id}`;
let seq = 0;
const newId = (now: Date) => `h${now.getTime().toString(36)}${(seq = (seq + 1) % 1296).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** fold `changes` into the entry before it, when they are the same person carrying on with the same records */
function runsOn(last: HistoryEntry | undefined, changes: HistoryChange[], opts: HistoryOpts, author: HistoryAuthor, now: Date): boolean {
  if (!last || opts.note || opts.undoOf || last.note || last.undoOf || last.undone || last.big) return false;
  if (last.who !== author.who || last.role !== author.role) return false;
  if (now.getTime() - new Date(last.to ?? last.at).getTime() > RUN_TOGETHER_MS) return false;
  if ([...last.changes, ...changes].some((c) => c.op !== "changed")) return false;
  const a = new Set(last.changes.map(keyOf)), b = new Set(changes.map(keyOf));
  return a.size === b.size && [...a].every((x) => b.has(x));
}

function trim(log: HistoryEntry[]): HistoryEntry[] {
  let out = log.length > MAX_ENTRIES ? log.slice(log.length - MAX_ENTRIES) : log;
  let size = JSON.stringify(out).length;
  while (out.length > 1 && size > MAX_LOG_CHARS) {
    size -= JSON.stringify(out[0]).length + 1;
    out = out.slice(1);
  }
  return out;
}

/**
 * The log as it should be saved with `after`: the stored log (`before`'s — the device's copy is the
 * one that counts, never the screen's), plus an entry for what differs. Returns null when there is
 * nothing to add, so a save that changed no room and no schedule leaves the log alone.
 */
export function logAfter(before: LoggedStore, after: LoggedStore, opts: HistoryOpts = {}): HistoryEntry[] | null {
  const changes = diffWorkspace(before, after);
  if (!changes.length) return null;
  const now = opts.now ?? new Date();
  const author = opts.author ?? { who: "", role: "" };
  let log = readLog(before).map((e) => e);
  const last = log[log.length - 1];

  if (runsOn(last, changes, opts, author, now)) {
    const merged: HistoryEntry = JSON.parse(JSON.stringify(last));
    for (const c of changes) {
      const t = merged.changes.find((x) => keyOf(x) === keyOf(c))!;
      t.label = c.label;
      t.f = t.f ?? {};
      for (const [field, [b, a]] of Object.entries(c.f ?? {})) {
        if (t.f[field]) t.f[field] = [t.f[field][0], a]; else t.f[field] = [b, a];
        if (sameValue(t.f[field][0], t.f[field][1])) delete t.f[field]; // typed and taken back
      }
    }
    merged.changes = merged.changes.filter((c) => Object.keys(c.f ?? {}).length);
    merged.to = now.toISOString();
    log = merged.changes.length ? [...log.slice(0, -1), merged] : log.slice(0, -1);
    return trim(log);
  }

  const entry: HistoryEntry = { id: newId(now), at: now.toISOString(), who: author.who, role: author.role, changes };
  if (opts.note) entry.note = opts.note;
  if (opts.undoOf) {
    entry.undoOf = opts.undoOf;
    log = log.map((e) => (e.id === opts.undoOf ? { ...e, undone: { at: now.toISOString(), who: author.who } } : e));
  }
  if (JSON.stringify(entry).length > MAX_ENTRY_CHARS) {
    // too much to carry: the line stays, the undo doesn't
    entry.big = changes.length;
    entry.changes = changes.slice(0, 40).map((c) => ({ k: c.k, id: c.id, label: c.label, op: c.op }));
  }
  return trim([...log, entry]);
}

/**
 * Called by saveClassic just before it writes: puts the right log into `after.settings`. `before`
 * is what the device holds now (null: nothing saved yet — a first save is not a "change").
 */
export function keepHistory(before: LoggedStore | null, after: LoggedStore, opts: HistoryOpts = {}): void {
  if (!before) return;
  const stored = readLog(before);
  const next = logAfter(before, after, opts) ?? stored;
  if (!next.length && !after.settings?.[HISTORY_KEY]) return; // nothing to keep, nothing to clear
  after.settings = { ...(after.settings ?? {}), [HISTORY_KEY]: next };
}

/** a device that can't fit the save: the log gives way first (the newest few stay) */
export function shortenLog(after: LoggedStore, keep = 20): boolean {
  const log = readLog(after);
  if (log.length <= keep) return false;
  after.settings = { ...(after.settings ?? {}), [HISTORY_KEY]: log.slice(log.length - keep) };
  return true;
}

// ───────────────────────────── in plain words ─────────────────────────────

const FIELD: Record<string, string> = {
  roomNumber: "Room number", roomName: "Room name", building: "Building", floor: "Floor",
  department: "Department", roomType: "Room type", floorType: "Floor type", squareFeet: "Square feet",
  fixtureCount: "Fixtures", priority: "Priority", spaceTasks: "Tasks", stepsOff: "General Clean steps",
  cleanability: "Cleanable", visualPts: "Shape on the map", visualPlanId: "Floor plan",
  vacuumDaysPerWeek: "Vacuum days a week", notes: "Notes", mergedFrom: "Merged rooms",
  assignedScheduleId: "Schedule", chargeableArea: "Chargeable area", campus: "Campus",
  num: "Schedule number", name: "Name", shift: "Shift", employee: "Person", employeeId: "Person",
  color: "Color", targetHours: "Target hours", spaceOrder: "Rooms", days: "Days",
  hoursStart: "Start time", hoursEnd: "End time", breakScheduleId: "Break schedule", tasks: "Tasks",
  weekendSame: "Weekends the same as weekdays", dayPicks: "Days picked by hand"
};
const DAY_WORD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** fields the app sets for its own bookkeeping: never shown as a person's change */
const HIDDEN = (field: string) => /Fix$/.test(field) ||
  ["visualW", "visualH", "mergeParts", "splitFrom", "reshapedAt", "visualUpdatedAt"].includes(field);

export function fieldLabel(field: string): string {
  if (FIELD[field]) return FIELD[field];
  const words = field.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function showValue(field: string, v: unknown): string {
  if (blank(v)) return "(blank)";
  if (field === "visualPts") return "shape";
  // the days a schedule runs, Monday first: "Mon Tue Wed Thu Fri"
  if (field === "days" && Array.isArray(v)) return [1, 2, 3, 4, 5, 6, 0].filter((d) => v.map(Number).includes(d)).map((d) => DAY_WORD[d]).join(" ") || "(blank)";
  if (field === "dayPicks" && typeof v === "object") { const n = Object.keys(v as object).length; return `${n} thing${n === 1 ? "" : "s"}`; }
  if (Array.isArray(v)) return field === "spaceTasks" || field === "tasks" ? `${v.length} task${v.length === 1 ? "" : "s"}` : `${v.length} item${v.length === 1 ? "" : "s"}`;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  if (typeof v === "object") return "…";
  const s = String(v);
  return s.length > 44 ? s.slice(0, 43) + "…" : s;
}

const count = (n: number, one: string, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const visible = (c: HistoryChange) => Object.keys(c.f ?? {}).filter((f) => !HIDDEN(f));

/** what one schedule's change comes to: rooms put on, rooms taken off, picks changed, and the rest */
export function scheduleDelta(c: HistoryChange): { added: string[]; removed: string[]; reordered: boolean; tasksIn: string[]; other: string[] } {
  const f = c.f ?? {};
  const [b, a] = (f.spaceOrder ?? [[], []]) as [unknown, unknown];
  const before = Array.isArray(b) ? b.map(String) : [], after = Array.isArray(a) ? a.map(String) : [];
  const added = after.filter((id) => !before.includes(id)), removed = before.filter((id) => !after.includes(id));
  const moved = new Set([...added, ...removed]);
  return {
    added, removed,
    reordered: !!f.spaceOrder && !added.length && !removed.length,
    tasksIn: Object.keys(f).filter((k) => k.startsWith("roomTasks.")).map((k) => k.slice(10)).filter((id) => !moved.has(id)),
    other: Object.keys(f).filter((k) => k !== "spaceOrder" && !k.startsWith("roomTasks.") && !HIDDEN(k))
  };
}

function schedulePhrases(c: HistoryChange): string[] {
  const d = scheduleDelta(c), out: string[] = [];
  if (d.added.length) out.push(`${count(d.added.length, "room")} put on`);
  if (d.removed.length) out.push(`${count(d.removed.length, "room")} taken off`);
  if (d.reordered) out.push("room order changed");
  if (d.tasksIn.length) out.push(`tasks changed in ${count(d.tasksIn.length, "room")}`);
  for (const k of d.other.slice(0, 2)) out.push(`${fieldLabel(k)}: ${showValue(k, c.f![k][0])} → ${showValue(k, c.f![k][1])}`);
  if (d.other.length > 2) out.push(`${d.other.length - 2} more`);
  return out;
}

const names = (cs: HistoryChange[], max = 3) =>
  cs.slice(0, max).map((c) => c.label.replace(/^Room /, "")).join(", ") + (cs.length > max ? "…" : "");

/** what the entry did, worked out from what it changed — one line */
export function summary(e: HistoryEntry): string {
  if (e.big) return `${count(e.big, "room or schedule", "rooms and schedules")} changed at once`;
  const parts: string[] = [];
  const of = (k: "room" | "schedule", op: HistoryChange["op"]) => e.changes.filter((c) => c.k === k && c.op === op);
  const rAdd = of("room", "added"), rGone = of("room", "removed"), rCh = of("room", "changed").filter((c) => visible(c).length);
  if (rAdd.length) parts.push(rAdd.length === 1 ? `${rAdd[0].label} added` : `${count(rAdd.length, "room")} added (${names(rAdd)})`);
  if (rGone.length) parts.push(rGone.length === 1 ? `${rGone[0].label} deleted` : `${count(rGone.length, "room")} deleted (${names(rGone)})`);
  if (rCh.length === 1) {
    const c = rCh[0], fl = visible(c);
    parts.push(fl.length <= 2
      ? `${c.label} — ${fl.map((f) => `${fieldLabel(f)}: ${showValue(f, c.f![f][0])} → ${showValue(f, c.f![f][1])}`).join("; ")}`
      : `${c.label} — ${fl.length} details changed (${fl.slice(0, 4).map(fieldLabel).join(", ")}${fl.length > 4 ? "…" : ""})`);
  } else if (rCh.length > 1) {
    const fields = [...new Set(rCh.flatMap(visible))];
    const one = fields.length === 1 ? fields[0] : null;
    const sameTo = one && rCh.every((c) => sameValue(c.f![one][1], rCh[0].f![one][1]));
    parts.push(one && sameTo && one !== "visualPts"
      ? `${count(rCh.length, "room")} — ${fieldLabel(one)} set to ${showValue(one, rCh[0].f![one][1])}`
      : `${count(rCh.length, "room")} — ${fields.slice(0, 3).map(fieldLabel).join(", ")}${fields.length > 3 ? " and more" : ""} changed`);
  }
  for (const c of of("schedule", "added")) parts.push(`${c.label} created`);
  for (const c of of("schedule", "removed")) parts.push(`${c.label} deleted`);
  for (const c of of("schedule", "changed")) {
    const ph = schedulePhrases(c);
    if (ph.length) parts.push(`${c.label} — ${ph.join(", ")}`);
  }
  if (!parts.length) return "Small upkeep by the app";
  return parts.length > 3 ? parts.slice(0, 3).join(" · ") + ` · and ${parts.length - 3} more` : parts.join(" · ");
}

/** the entry's title: the screen's words if it gave any, else the summary */
export function headline(e: HistoryEntry): { title: string; sub: string } {
  const s = summary(e);
  return e.note ? { title: e.note, sub: s } : { title: s, sub: "" };
}

/** every change in the entry, one line each — `roomName` turns a room id into "Room 501" */
export function detailLines(e: HistoryEntry, roomName: (id: string) => string, max = 80): string[] {
  const out: string[] = [];
  for (const c of e.changes) {
    if (c.op === "added") { out.push(`${c.label} — added`); continue; }
    if (c.op === "removed") { out.push(`${c.label} — deleted`); continue; }
    if (!c.f) { out.push(`${c.label} — changed`); continue; }
    if (c.k === "schedule") {
      const d = scheduleDelta(c);
      if (d.added.length) out.push(`${c.label} — put on: ${d.added.map(roomName).join(", ")}`);
      if (d.removed.length) out.push(`${c.label} — taken off: ${d.removed.map(roomName).join(", ")}`);
      if (d.reordered) out.push(`${c.label} — room order changed`);
      if (d.tasksIn.length) out.push(`${c.label} — tasks changed in: ${d.tasksIn.map(roomName).join(", ")}`);
      for (const k of d.other) out.push(`${c.label} — ${fieldLabel(k)}: ${showValue(k, c.f[k][0])} → ${showValue(k, c.f[k][1])}`);
      continue;
    }
    for (const k of visible(c)) {
      out.push(k === "visualPts" ? `${c.label} — shape on the map changed`
        : `${c.label} — ${fieldLabel(k)}: ${showValue(k, c.f[k][0])} → ${showValue(k, c.f[k][1])}`);
    }
  }
  return out.length > max ? [...out.slice(0, max), `…and ${(out.length - max).toLocaleString()} more`] : out;
}

/** why this entry can't be undone from the History page — "" when it can */
export function cantUndo(e: HistoryEntry): string {
  if (e.undone) return "Already undone";
  if (e.big) return "Too large to undo from here";
  return "";
}
