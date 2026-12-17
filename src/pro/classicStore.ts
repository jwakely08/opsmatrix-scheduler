// Direct, careful access to the CLASSIC app's stores from the scheduling hub.
// The classic app is never running on this page (separate document), so there
// are no in-memory races: we read, we write, and when the user goes back,
// Classic loads whatever is here.
//
// TASK OWNERSHIP MODEL (the important idea):
//   • a SPACE owns its required task list (spaceTasks; general clean implicit)
//   • a SCHEDULE owns which of those tasks it covers per room
//     (sched.roomTasks[spaceId] — classic's own field; 'general-cleaning'
//     in that list marks PRIMARY coverage, i.e. the base clean)
//   • a room may appear on several schedules with different tasks — that's
//     how a floor tech runs the corridor while someone else high-dusts it.
//   • space.assignedScheduleId mirrors the PRIMARY schedule for Classic.
import {
  computeMinutes, requiredTasks, toClassicRoomTasks, fromClassicRoomTasks,
  loadRules, autoTasksFor, tasksAfterFloorChange, typeIdFromLabel, typeIdFromLabelStrict, includedConflicts,
  isFloorCareTask, ISSA_HELPER_TASK, renamedTypeLabel, spaceCleanability, autoTasksForSpace,
  elevatorLobbyType, isElevatorLobbyName, type Rules
} from "./rules";
import { SCHED_COLORS, nextScheduleColor } from "./schedColors";
import { resolvePendingRoomTypes, loadAliases } from "./roomListImport";
import { keepHistory, shortenLog, type HistoryOpts } from "./history";
import { mergeStore, scheduleTouched } from "./workspaceMerge";
import { cloudConfigured } from "./cloudConfig";
import { keptProfile } from "./deviceSession";

/** room urgency, decided by the manager during Max Space validation */
export type Priority = "High" | "Medium" | "Low";
export const PRIORITIES: Priority[] = ["High", "Medium", "Low"];

/**
 * Josh's house numbering: priority is spoken as 1 / 2 / 3, not words.
 * 1 = must clean (High), 2 = standard (Medium), 3 = can slide (Low).
 */
export const PRIORITY_NUM: Record<Priority, string> = { High: "1", Medium: "2", Low: "3" };
export const PRIORITY_WORD: Record<Priority, string> = {
  High: "1 — top priority", Medium: "2 — standard", Low: "3 — low"
};

export interface ClassicSpace {
  id: string;
  roomNumber?: string;
  roomName?: string;
  building?: string;
  floor?: string;
  department?: string;
  roomType?: string;
  floorType?: string;
  squareFeet?: number;
  fixtureCount?: number;
  estimatedCleaningMinutes?: number;
  assignedScheduleId?: string;
  visualPts?: { x: number; y: number }[];
  visualPlanId?: string;
  /** fusion extras (ignored by Classic, preserved by its saves) */
  spaceTasks?: string[];
  fusionTasks?: string[]; // legacy name
  vacuumDaysPerWeek?: number;
  /** how urgent this room is — set during Max Space validation, prints on the schedule */
  priority?: Priority;
  /** General Clean steps switched off in this room — their share of the time comes off (rules.gcBreakdown) */
  stepsOff?: string[];
  updatedAt?: string;
  [k: string]: unknown;
}

export interface ClassicSchedule {
  id: string;
  num?: string;
  name?: string;
  shift?: string;
  employeeId?: string;
  employee?: string;
  color?: string;
  targetHours?: number;
  spaceOrder?: string[];
  roomTasks?: Record<string, string[]>;
  projectNoteId?: string;
  // the Client Schedule Export's header lines (Josh, 2026-09-03)
  /** day-of-week bubbles, 0=Sunday … 6=Saturday */
  days?: number[];
  /** shift hours, 24h "HH:MM" */
  hoursStart?: string;
  hoursEnd?: string;
  /** which Scope break schedule (rules.breakSchedules) this schedule follows */
  breakScheduleId?: string;
  [k: string]: unknown;
}

export interface ClassicEmployee {
  id: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  shift?: string;
  role?: string;
  [k: string]: unknown;
}

export interface ClassicPlan {
  id: string;
  building?: string;
  floor?: string;
  img: string;
  w: number;
  h: number;
  /** the plan's scale: pixels per foot (set when the plan was built to scale).
   *  Absent = unscaled, so on-plan distances can't be turned into feet. */
  ratio?: number;
  rooms?: { spaceId: string; pts: { x: number; y: number }[] }[];
  [k: string]: unknown;
}

export interface NonSpaceTask {
  id: string;
  name: string;
  /** total hours — legacy sizing, and kept in sync for counted tasks */
  hours: number;
  scheduleId: string;
  roomIds: string[];
  /** counted (2026-08-31) model: which Scope def, how many occurrences */
  defId?: string;
  count?: number;
  /** minutes per occurrence at add time (def minutes + qualifiers) */
  minutesPer?: number;
}

const V7 = "opsmatrix_v7";
const PLANS = "opsmatrix_v7_plans";
const NONSPACE = "opsmatrix_fusion_nonspace";

export interface ClassicData {
  v7: Record<string, unknown> & {
    spaces?: ClassicSpace[];
    schedules?: ClassicSchedule[];
    employees?: ClassicEmployee[];
  };
  plans: ClassicPlan[];
  nonSpace: NonSpaceTask[];
}

// ── ONE ROOM BY ITS ID, WITHOUT WALKING THE LIST (2026-12-16) ──────────────────────────────────
// Schedules look rooms up by id constantly; `spaces.find(...)` walked thousands of rooms each time.
// The index is per room LIST and is checked on every use: a hit must still be that room at that
// place, and a list that changed in place (a room added, removed, moved) is indexed again — so it
// answers exactly what `find` would, including inside a change that is still being made.
const SPACE_INDEX = new WeakMap<object, { len: number; at: Map<string, number> }>();
function indexSpaces(list: ClassicSpace[]) {
  const at = new Map<string, number>();
  for (let i = 0; i < list.length; i++) { const id = list[i]?.id; if (id !== undefined && !at.has(id)) at.set(id, i); }
  const ix = { len: list.length, at };
  SPACE_INDEX.set(list, ix);
  return ix;
}
export function spaceById(data: ClassicData, id: string | null | undefined): ClassicSpace | undefined {
  return spaceIn(data.v7.spaces, id);
}
export function spaceIn(list: ClassicSpace[] | undefined, id: string | null | undefined): ClassicSpace | undefined {
  if (!list || id === null || id === undefined) return undefined;
  let ix = SPACE_INDEX.get(list);
  if (!ix || ix.len !== list.length) ix = indexSpaces(list);
  let i = ix.at.get(id);
  if (i !== undefined && list[i]?.id === id) {
    // `find` returns the FIRST room with the id: the index holds the first too
    return list[i];
  }
  // Not where the index says: either the room is not in the list (the usual case — a schedule
  // still naming a deleted room), or the list was changed in place since it was indexed. Look the
  // plain way; only a room that IS there means the index is out of date.
  const hit = list.find((sp) => sp?.id === id);
  if (hit) indexSpaces(list);
  return hit;
}

/**
 * A copy of the workspace for ONE change to be made on. The rooms and schedules are copied; the
 * floor plans are NOT — their pictures run to megabytes, and copying them on every tap was a large
 * part of each save (2026-12-16). A change that does reach for `plans` gets its own copy at that
 * moment, so nothing a change does can touch the plans the screen is showing.
 * `sealDraft` turns the copy back into a plain object before it is kept.
 */
export function draftOf(data: ClassicData): ClassicData {
  const next = { v7: JSON.parse(JSON.stringify(data.v7)), nonSpace: JSON.parse(JSON.stringify(data.nonSpace)) } as ClassicData;
  const from = READ_FROM.get(data.v7);
  if (from !== undefined) READ_FROM.set(next.v7, from);
  let own: ClassicPlan[] | null = null;
  Object.defineProperty(next, "plans", {
    configurable: true, enumerable: true,
    get() { if (!own) own = JSON.parse(JSON.stringify(data.plans)) as ClassicPlan[]; return own; },
    set(v: ClassicPlan[]) { own = v; }
  });
  DRAFT_PLANS.set(next, () => own ?? data.plans);
  return next;
}
const DRAFT_PLANS = new WeakMap<object, () => ClassicPlan[]>();
export function sealDraft(next: ClassicData): ClassicData {
  const plans = DRAFT_PLANS.get(next);
  if (plans) {
    Object.defineProperty(next, "plans", { configurable: true, enumerable: true, writable: true, value: plans() });
    DRAFT_PLANS.delete(next);
  }
  return next;
}

// A COPY IN MEMORY NEVER SAVES OVER NEWER STORAGE (Josh, 2026-12-17 — "old schedules… delete new
// ones just because the whole thing was updated"). A save writes the whole main store from the
// copy a page holds in memory. If the device's storage has moved on since that copy was read —
// another open page of the app saved, or took in another tablet's changes — saving the copy as it
// is would put every schedule and room back the way this page last saw them, and the sync would
// send that to everyone as this person's edits. So each copy remembers the exact text it was read
// from (or last written as); a save that finds different text in storage COMBINES its own changes
// with what is there (workspaceMerge.ts, the remembered text as the base) and saves that.
// What this page itself last wrote is never "newer storage": saving an earlier copy over it is how
// a change that could not be finished is taken back.
const READ_FROM = new WeakMap<object, string>();
/** for a copy made some other way: the text this page last read or wrote */
let lastSeen: string | null = null;
/** the text this page last wrote */
let lastWrote: string | null = null;
function noteRead(v7: object, raw: string | null) {
  if (raw === null) return;
  READ_FROM.set(v7, raw);
  lastSeen = raw;
}
/** storage moved on under this copy: fold what is there now into it. True = the copy was changed. */
function catchUp(data: ClassicData, raw: string | null): boolean {
  const from = READ_FROM.get(data.v7) ?? lastSeen;
  if (raw === null || from === null || raw === from || raw === lastWrote) return false;
  try {
    const merged = mergeStore(from, JSON.stringify(data.v7), raw, { main: true });
    if (!merged) return false;
    const next = JSON.parse(merged);
    if (!next || typeof next !== "object") return false;
    const v7 = data.v7 as Record<string, unknown>;
    for (const k of Object.keys(v7)) delete v7[k];
    Object.assign(v7, next);
    tidyOnRead({ v7: data.v7, plans: [], nonSpace: [] });
    return true;
  } catch { return false; }
}

/** a schedule somebody changed in this save carries the time (what the app re-works on it by itself does not count) */
function stampSchedules(before: ClassicData["v7"], now: ClassicData["v7"]) {
  const was = new Map((before.schedules ?? []).map((s) => [s.id, s] as const));
  const at = new Date().toISOString();
  for (const s of now.schedules ?? []) {
    const b = was.get(s.id);
    if (!b || scheduleTouched(s, b)) s.updatedAt = at;
  }
}

export function loadClassic(): ClassicData {
  let v7: ClassicData["v7"] = {};
  let plans: ClassicPlan[] = [];
  let nonSpace: NonSpaceTask[] = [];
  let raw: string | null = null;
  try { raw = localStorage.getItem(V7); v7 = JSON.parse(raw ?? "{}") ?? {}; } catch { v7 = {}; }
  noteRead(v7, raw);
  try { plans = JSON.parse(localStorage.getItem(PLANS) ?? "[]") ?? []; } catch { plans = []; }
  try { nonSpace = JSON.parse(localStorage.getItem(NONSPACE) ?? "[]") ?? []; } catch { nonSpace = []; }
  const data = { v7, plans, nonSpace };
  tidyOnRead(data);
  return data;
}

/** what every read of the stores puts right — so the history log compares like with like */
function tidyOnRead(data: ClassicData) {
  // migrate legacy fusionTasks → spaceTasks
  for (const sp of data.v7.spaces ?? []) {
    if (!Array.isArray(sp.spaceTasks) && Array.isArray(sp.fusionTasks)) {
      sp.spaceTasks = sp.fusionTasks;
    }
    sp.floorType = fusionFloorLabel(sp.floorType);
  }
  // the 2026-10-12 operator workaround's helper tasks are gone from the
  // rulebook (migrateRules) — their ids go from rooms and schedules too
  stripIssaHelperTasks(data);
}

/**
 * The archive's own floor vocabulary ("Finished Floors"/"Unfinished Floors")
 * reads as the fusion trio, so a room Max or an old screen touched still
 * agrees with every fusion screen and with the rules engine.
 */
export function fusionFloorLabel(v: unknown): string {
  const s = String(v ?? "").trim();
  if (/^finished floors$/i.test(s)) return "Hard floor — finished";
  if (/^unfinished floors$/i.test(s)) return "Hard floor — unfinished";
  return s;
}

/**
 * The Anthropic API key: entered once, working everywhere, surviving
 * everything. It lives in TWO places on this device:
 *   • `opsmatrix_v7 → settings.maxApiKey` — where the classic app reads it
 *     (Max AI, AI Detect), and where its own Admin Settings screen saves it.
 *   • KEY_BACKUP — a dedicated slot the classic app never writes. Classic's
 *     save effect rewrites ALL of opsmatrix_v7 from its in-memory state, so a
 *     key saved from a fusion surface (or wiped by a demo reseed) used to
 *     vanish on the next save. The backup survives that, and healApiKey()
 *     puts it back before the app loads.
 * It stays on this device; it is never committed, bundled or synced.
 */
const KEY_BACKUP = "opsmatrix_max_api_key";

export function loadApiKey(): string {
  try {
    const v7 = JSON.parse(localStorage.getItem(V7) ?? "{}") ?? {};
    const inV7 = String((v7.settings ?? {}).maxApiKey ?? "");
    return inV7 || String(localStorage.getItem(KEY_BACKUP) ?? "");
  } catch { return ""; }
}

export function saveApiKey(key: string) {
  try {
    localStorage.setItem(KEY_BACKUP, key.trim());
    const v7 = JSON.parse(localStorage.getItem(V7) ?? "{}") ?? {};
    v7.settings = { ...(v7.settings ?? {}), maxApiKey: key.trim() };
    localStorage.setItem(V7, JSON.stringify(v7));
  } catch { /* storage unavailable — the caller still has the key in memory */ }
}

/**
 * Make the two key slots agree. A key the classic app saved itself (its
 * Admin Settings) refreshes the backup; a key the classic app LOST (save
 * effect clobber, demo reseed) is restored from the backup into opsmatrix_v7
 * so the app's next load sees it again. Run on every page entrance.
 */
export function healApiKey() {
  try {
    const backup = String(localStorage.getItem(KEY_BACKUP) ?? "");
    const v7 = JSON.parse(localStorage.getItem(V7) ?? "{}") ?? {};
    const inV7 = String((v7.settings ?? {}).maxApiKey ?? "");
    if (inV7 && inV7 !== backup) {
      localStorage.setItem(KEY_BACKUP, inV7);
    } else if (!inV7 && backup) {
      v7.settings = { ...(v7.settings ?? {}), maxApiKey: backup };
      localStorage.setItem(V7, JSON.stringify(v7));
    }
  } catch { /* unreadable storage — nothing to heal */ }
}

export function saveClassic(data: ClassicData, history: HistoryOpts = {}) {
  // THE HISTORY LOG (history.ts): what this save changes in the rooms and schedules, against what
  // the device holds, is kept as one entry in settings.changeLog. The save matters more than its
  // history — nothing in here may stop it.
  try {
    const raw = localStorage.getItem(V7);
    // storage moved on since this copy was read: this save's changes join what is there
    catchUp(data, raw);
    if (raw !== null) {
      const before: ClassicData = { v7: JSON.parse(raw) ?? {}, plans: [], nonSpace: [] };
      tidyOnRead(before);
      try { stampSchedules(before.v7, data.v7); } catch { /* saved without the stamps */ }
      keepHistory(before.v7, data.v7, { author: historyAuthor(), ...history });
    }
  } catch { /* saved without an entry */ }
  let text = JSON.stringify(data.v7);
  try {
    localStorage.setItem(V7, text);
  } catch (e) {
    // out of room: the log gives way before the work does
    if (!shortenLog(data.v7)) throw e;
    text = JSON.stringify(data.v7);
    localStorage.setItem(V7, text);
  }
  noteRead(data.v7, text);
  lastWrote = text;
  localStorage.setItem(NONSPACE, JSON.stringify(data.nonSpace));
}

/** who is making the change, for the history log: the login's name and role (a device with no sign-in is the owner's) */
export function historyAuthor(): { who: string; role: string } {
  if (!cloudConfigured) return { who: "", role: "owner" };
  try {
    const p = keptProfile();
    return p ? { who: p.display_name, role: p.role } : { who: "", role: "" };
  } catch { return { who: "", role: "" }; }
}

/**
 * The shift hours a workspace starts with (Josh, 2026-12-08, from the intake he supplied). Same
 * shape as Admin Settings → Shifts keeps them; only the 2nd shift differs from what that screen
 * showed before (it was 3:00 PM – 11:30 PM).
 */
export const PRELOAD_SHIFTS = [
  { id: "sh1", name: "1st Shift", code: "1st", start: "7:00 AM", end: "3:30 PM", active: true },
  { id: "sh2", name: "2nd Shift", code: "2nd", start: "4:00 PM", end: "12:30 AM", active: true },
  { id: "sh3", name: "3rd Shift", code: "3rd", start: "11:00 PM", end: "7:30 AM", active: true }
];
const OLD_STOCK_SHIFT_HOURS: Record<string, [string, string]> = { "2nd shift": ["3:00 PM", "11:30 PM"] };

interface ShiftRecord { id?: string; name?: string; code?: string; start?: string; end?: string; active?: boolean }

/**
 * Bring the preloaded shift hours into a workspace. A workspace that never saved its shifts gets
 * them outright. With `replaceStock` (the one-time bring-in on a workspace from before 2026-12-08)
 * a shift still on the old stock hours moves too; hours somebody set are never touched.
 * Returns whether anything changed.
 */
export function preloadShifts(v7: ClassicData["v7"], replaceStock: boolean): boolean {
  const box = v7 as { shifts?: ShiftRecord[] };
  if (!Array.isArray(box.shifts) || box.shifts.length === 0) {
    box.shifts = PRELOAD_SHIFTS.map((x) => ({ ...x }));
    return true;
  }
  if (!replaceStock) return false;
  let changed = false;
  for (const sh of box.shifts) {
    const key = String(sh.name ?? "").trim().toLowerCase();
    const old = OLD_STOCK_SHIFT_HOURS[key];
    const want = PRELOAD_SHIFTS.find((x) => x.name.toLowerCase() === key);
    if (!old || !want || sh.start !== old[0] || sh.end !== old[1]) continue;
    sh.start = want.start;
    sh.end = want.end;
    changed = true;
  }
  return changed;
}

/**
 * Rooms saved under a built-in type's old wording ("Laboratory", "Nurses Station") take the
 * approved wording the type carries now — the type itself is the same, so nothing re-prices.
 * Returns how many rooms were relabeled.
 */
export function adoptRenamedTypes(spaces: ClassicSpace[], rules: Rules): number {
  let n = 0;
  for (const sp of spaces) {
    const label = renamedTypeLabel(rules, sp.roomType);
    if (!label) continue;
    sp.roomType = label;
    sp.updatedAt = new Date().toISOString();
    n++;
  }
  return n;
}

/** apply the rules engine to one space (ALL its required tasks) for Classic */
export function syncSpaceMinutes(space: ClassicSpace, rules?: Rules) {
  const r = rules ?? loadRules();
  space.estimatedCleaningMinutes = computeMinutes(r, space).total;
  space.updatedAt = new Date().toISOString();
}

/**
 * Give a space a (new) room type THE WHOLE WAY: the label, the tasks Scope
 * says that type gets automatically (Auto Scrub + Dust Mop on a corridor…),
 * and the recalculated minutes. Every screen that changes a room's type must
 * come through here, so a bulk-classified room prices exactly like one
 * classified in the sidebar — same Scope rulebook, same result.
 */
export function applyRoomType(space: ClassicSpace, typeId: string, rules: Rules) {
  const rt = rules.roomTypes.find((x) => x.id === typeId);
  if (!rt) return;
  space.roomType = rt.label;
  space.spaceTasks = autoTasksFor(rules, typeId, space.floorType);
  syncSpaceMinutes(space, rules);
}

/**
 * A BOX OF ROOMS ONTO ONE SCHEDULE (drag-to-select on the Max Schedules map). Each room nobody has
 * the General Clean of yet goes on this schedule the way a tap puts it there (its General Clean,
 * plus its tasks nobody does — never floor care). A box is a blunt tool, so it only ever ADDS:
 *   • a room already on this schedule stays as it is (a tap takes one off);
 *   • a room whose General Clean another schedule has is LEFT with that schedule (a tap moves one);
 *   • a room EVS does not clean is left out.
 * Returns what happened, so the screen can say it and offer to undo exactly these rooms.
 */
export function addRoomsToSchedule(data: ClassicData, rules: Rules, scheduleId: string, spaceIds: Iterable<string>):
  { added: string[]; already: number; taken: number; notCleaned: number } {
  const out = roomsForSchedule(data, rules, scheduleId, spaceIds);
  for (const id of out.added) {
    const sp = spaceById(data, id)!;
    const u = uncovered(data, rules, sp);
    setCoverage(data, id, scheduleId, true, u.tasks.filter((t) => !isFloorCareTask(rules, t)));
  }
  return out;
}
/** the sorting half of the above, changing nothing: which boxed rooms WOULD go on, and why the rest stay */
export function roomsForSchedule(data: ClassicData, rules: Rules, scheduleId: string, spaceIds: Iterable<string>):
  { added: string[]; already: number; taken: number; notCleaned: number } {
  const out = { added: [] as string[], already: 0, taken: 0, notCleaned: 0 };
  const byId = new Map((data.v7.spaces ?? []).map((s) => [s.id, s]));
  for (const id of new Set(spaceIds)) {
    const sp = byId.get(id);
    if (!sp) continue;
    const cov = coverageForSpace(data, id);
    if (cov.some((c) => c.scheduleId === scheduleId)) out.already++;
    else if (cov.some((c) => c.primary)) out.taken++;
    else if (notCleaned(rules, sp)) out.notCleaned++;
    else out.added.push(id);
  }
  return out;
}
/** what a box did, in plain words for the schedule's bar */
export function boxSummary(r: { added: string[]; already: number; taken: number; notCleaned: number }): string {
  const n = (k: number) => `${k} room${k === 1 ? "" : "s"}`;
  const left: string[] = [];
  if (r.taken) left.push(`${r.taken} already on another schedule (tap one to move it)`);
  if (r.notCleaned) left.push(`${r.notCleaned} not cleaned by EVS`);
  const head = r.added.length ? `✓ ${n(r.added.length)} added`
    : r.already && !left.length ? "Those rooms are already on this schedule" : "No rooms added";
  return left.length ? `${head} · left out: ${left.join(", ")}` : head;
}
/** ↶ Undo for the above: exactly these rooms come back off the schedule */
export function removeRoomsFromSchedule(data: ClassicData, scheduleId: string, spaceIds: Iterable<string>): void {
  for (const id of spaceIds) setCoverage(data, id, scheduleId, false, []);
}

/**
 * Change a room's own details the whole way — the ONE place a field edit lands, whichever screen
 * made it (the Map View panel, a cell in the Room List): a new room type brings its automatic
 * tasks, a new floor type swaps the floor's, the minutes follow, and a schedule that has the room
 * follows its new tasks.
 */
export function applyRoomPatch(data: ClassicData, rules: Rules, spaceId: string, patch: Partial<ClassicSpace>): boolean {
  const sp = spaceById(data, spaceId);
  if (!sp) return false;
  // a floor change with no task list swaps the floor's tasks against the room as it was
  const floorTasks = patch.floorType !== undefined && patch.spaceTasks === undefined
    ? tasksAfterFloorChange(rules, sp, String(patch.floorType)) : null;
  Object.assign(sp, patch);
  if (patch.roomType !== undefined && patch.spaceTasks === undefined) sp.spaceTasks = autoTasksForSpace(rules, sp);
  else if (floorTasks) sp.spaceTasks = floorTasks;
  syncSpaceMinutes(sp, rules);
  refreshScheduleCoverage(data, rules, [sp.id]);
  return true;
}

/**
 * The note on a whole schedule (Josh, 2026-12-15: "things that need to change"): written, changed,
 * or — with nothing but spaces — cleared. Ours to read: never printed, never exported to a client.
 * Returns whether anything changed.
 */
export function setScheduleNote(data: ClassicData, scheduleId: string, text: string): boolean {
  const s = (data.v7.schedules ?? []).find((x) => x.id === scheduleId);
  if (!s) return false;
  const next = String(text ?? "").trim();
  if (String(s.notes ?? "").trim() === next) return false;
  s.notes = next;
  s.updatedAt = new Date().toISOString();
  return true;
}

/** how many fixtures a drop-down offers (a room that already holds more keeps its own number in the list) */
export const FIXTURE_MAX = 40;
export function fixtureChoices(current?: unknown): number[] {
  const out = Array.from({ length: FIXTURE_MAX + 1 }, (_, i) => i);
  const n = Math.round(Number(current) || 0);
  if (n > FIXTURE_MAX) out.push(n);
  return out;
}

/** "ELEC CLOSET", "ELECTRICAL CLST.", "MECH CL" — a closet that is really an electrical or mechanical room */
const ELEC_CLOSET = /\belec(t|trical)?\.?\s*(cl|clo|clos|clst|closet)\b/i;
const MECH_CLOSET = /\bmech(anical)?\.?\s*(cl|clo|clos|clst|closet)\b/i;
export function utilityClosetTypeId(name: unknown): "electrical-room" | "mechanical-room" | null {
  const n = String(name ?? "");
  return ELEC_CLOSET.test(n) ? "electrical-room" : MECH_CLOSET.test(n) ? "mechanical-room" : null;
}
/** the mark a room carries once this pass has looked at it — set back to Storage by hand, it stays Storage */
export const CLOSET_FIX = "utility-closet-2026-12-09";

/**
 * Josh, 2026-12-09 ("Yes please make those changes on all floors"): imports before that day read
 * "ELEC CLOSET" / "MECH CLOSET" as a closet and typed the room Storage. Every such room — typed
 * Storage, named like an electrical or mechanical closet — becomes Electrical Room / Mechanical,
 * ONCE per room (it is marked, so a room somebody puts back to Storage is left alone). Nothing
 * else about a room is touched; a room of any other type is never retyped. Returns how many changed.
 */
export function retypeUtilityClosets(data: ClassicData, rules: Rules): number {
  const changed: string[] = [];
  for (const sp of data.v7.spaces ?? []) {
    if (sp.typeFix === CLOSET_FIX) continue;
    if (typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) !== "storage") continue;
    const src = sp.source as { roomName?: unknown } | undefined;
    const to = utilityClosetTypeId(String(sp.roomName ?? "").trim() || src?.roomName);
    if (!to || !rules.roomTypes.some((rt) => rt.id === to)) continue;
    applyRoomType(sp, to, rules);
    sp.typeFix = CLOSET_FIX;
    sp.updatedAt = new Date().toISOString();
    changed.push(sp.id);
  }
  if (changed.length) refreshScheduleCoverage(data, rules, changed);
  return changed.length;
}

export const ELEV_LOBBY_FIX = "elevator-lobby-2026-12-16";

/** the name a room goes by for the app's own one-time type fixes: its name, else what its import called it, else its number */
function fixName(sp: ClassicSpace): string {
  const src = sp.source as { roomName?: unknown } | undefined;
  return String(sp.roomName ?? "").trim() || String(src?.roomName ?? "").trim() || String(sp.roomNumber ?? "").trim();
}

/** is this room due the elevator-lobby fix? typed Lobby, named like an elevator lobby, never fixed before */
export function elevatorLobbyDue(rules: Rules, sp: ClassicSpace): boolean {
  return sp.typeFix !== ELEV_LOBBY_FIX && isElevatorLobbyName(fixName(sp))
    && typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) === "lobby";
}

/**
 * ELEVATOR LOBBIES TYPED "LOBBY" BECOME "ELEVATOR LOBBY" (Josh, 2026-12-16: "Elevator lobbies should
 * be broken out like corridors"). The drawings and room lists name them ("ELEV. LOBBY") and the
 * importers filed them under Lobby, whose floor is the general cleaner's. ONCE per room (it is
 * marked, so one somebody puts back to Lobby is left alone); a room of any other type is never
 * retyped, and nothing else about the room is touched. Returns how many changed.
 */
export function retypeElevatorLobbies(data: ClassicData, rules: Rules): number {
  const lobby = elevatorLobbyType(rules);
  if (!lobby) return 0;
  const changed: string[] = [];
  for (const sp of data.v7.spaces ?? []) {
    if (!elevatorLobbyDue(rules, sp)) continue;
    applyRoomType(sp, lobby.id, rules);
    sp.typeFix = ELEV_LOBBY_FIX;
    sp.updatedAt = new Date().toISOString();
    changed.push(sp.id);
  }
  if (changed.length) refreshScheduleCoverage(data, rules, changed);
  return changed.length;
}

/**
 * Give a space a (new) floor type the whole way: the old floor's automatic
 * tasks come off, the new floor's go on (tasksAfterFloorChange — manual
 * edits the change doesn't touch stay), and the minutes recalculate. Every
 * screen that changes a room's floor type comes through here.
 */
export function applyFloorType(space: ClassicSpace, floorType: string, rules: Rules) {
  const next = fusionFloorLabel(floorType);
  space.spaceTasks = tasksAfterFloorChange(rules, space, next);
  space.floorType = next;
  syncSpaceMinutes(space, rules);
}

/**
 * Scope changed AFTER rooms existed: rooms whose task list still exactly
 * matches what the OLD rulebook assigned them are following the rulebook,
 * so they follow it to its new state (add Burnishing to corridors in Scope
 * and every untouched corridor gains it — and its minutes — instantly).
 * A room whose list a manager customized by hand keeps the custom list:
 * the same manual-edit-wins rule the importer lives by.
 */
/**
 * The whole-account response to a rules change, in one call: rooms waiting
 * in Needs Review get re-tested against the new Scope, rulebook-following
 * rooms pick up new automatic task lists, archive floor labels normalize,
 * and every room is repriced by the engine. Mutates the passed objects and
 * returns the ones that actually changed — the classic page hands in COPIES
 * of its React state and commits only the changed ones back.
 */
export function retuneAllSpaces(spaces: ClassicSpace[], next: Rules, prev?: Rules): ClassicSpace[] {
  const snap = (sp: ClassicSpace) =>
    JSON.stringify([sp.roomType, sp.spaceTasks, sp.estimatedCleaningMinutes, sp.floorType]);
  const before = spaces.map(snap);
  if (prev) renameRoomTypes(spaces, prev, next);
  resolvePendingRoomTypes(spaces as never, next, loadAliases());
  refreshAutoTasks(spaces, prev ?? next, next);
  for (const sp of spaces) {
    sp.floorType = fusionFloorLabel(sp.floorType);
    sp.estimatedCleaningMinutes = computeMinutes(next, sp).total;
  }
  const changed = spaces.filter((sp, i) => snap(sp) !== before[i]);
  const now = new Date().toISOString();
  for (const sp of changed) sp.updatedAt = now;
  return changed;
}

export function refreshAutoTasks(spaces: ClassicSpace[], prev: Rules, next: Rules): number {
  const sameSet = (a: string[], b: string[]) =>
    a.length === b.length && a.every((x) => b.includes(x));
  let changed = 0;
  for (const sp of spaces) {
    if (!Array.isArray(sp.spaceTasks)) continue; // legacy rooms follow autoFor live already
    const label = String(sp.roomType ?? "");
    if (!label.trim()) continue;
    const prevAuto = autoTasksFor(prev, typeIdFromLabel(prev, label), sp.floorType);
    if (!sameSet(sp.spaceTasks, prevAuto)) continue; // hand-customized — keep it
    const nextAuto = autoTasksFor(next, typeIdFromLabel(next, label), sp.floorType);
    if (!sameSet(sp.spaceTasks, nextAuto)) {
      sp.spaceTasks = nextAuto;
      changed++;
    }
  }
  return changed;
}

/**
 * Keep every cleaning schedule's coverage in step with what its rooms need NOW (Josh, 2026-11-02:
 * "I made the changes in Scope… the cleaning time should have changed, but it didn't"). A schedule
 * took its copy of a room's tasks the moment the room was tapped on; Scope changes and room edits
 * since then changed the room, not the copy. So: a schedule drops a task the room no longer
 * carries (or that its General Clean now includes), and the schedule that OWNS the room — the one
 * with its base clean, else the first that has it — picks up any cleaning task nobody covers yet.
 * Floor care is never touched: it is Max Floor Care's, and its schedules are left alone. Limit it
 * to `spaceIds` after one room's edit; run it over everything after a Scope change. Returns how
 * many schedule stops changed.
 */
export function refreshScheduleCoverage(data: ClassicData, rules: Rules, spaceIds?: string[]): number {
  const only = spaceIds ? new Set(spaceIds) : null;
  const scheds = (data.v7.schedules ?? []).filter((s) => !s.projectNoteId && !s.routeOnly && !s.floorCareId);
  let changed = 0;
  for (const sp of data.v7.spaces ?? []) {
    if (only && !only.has(sp.id)) continue;
    const covs = scheds
      .filter((s) => (s.spaceOrder ?? []).includes(sp.id))
      .map((s) => ({ s, ...fromClassicRoomTasks(s.roomTasks?.[sp.id]) }));
    if (!covs.length) continue;
    const need = requiredTasks(rules, sp).filter((t) => !isFloorCareTask(rules, t));
    const owner = covs.find((c) => c.primary) ?? covs[0];
    const covered = new Set(covs.flatMap((c) => c.tasks));
    for (const c of covs) {
      const keep = c.tasks.filter((t) => need.includes(t));
      const take = c === owner ? need.filter((t) => !covered.has(t)) : [];
      const next = [...keep, ...take];
      const same = next.length === c.tasks.length && next.every((t) => c.tasks.includes(t));
      if (same) continue;
      // the owner keeps the room even with nothing left to do; a helper schedule with nothing left lets it go
      setCoverage(data, sp.id, c.s.id, c.primary, next, c === owner);
      changed++;
    }
  }
  return changed;
}

/**
 * The data half of applyIssaStandards: drop the operator workaround's
 * "issa-*" helper task ids from hand-customized rooms and from schedule
 * coverage (rulebook-following rooms already lose them through
 * refreshAutoTasks). Run AFTER the rules change. Returns rooms + schedule
 * stops touched.
 */
export function stripIssaHelperTasks(data: ClassicData): number {
  let n = 0;
  for (const sp of data.v7.spaces ?? []) {
    if (!Array.isArray(sp.spaceTasks) || !sp.spaceTasks.some((t) => ISSA_HELPER_TASK.test(t))) continue;
    sp.spaceTasks = sp.spaceTasks.filter((t) => !ISSA_HELPER_TASK.test(t));
    n++;
  }
  for (const sched of data.v7.schedules ?? []) {
    for (const [spaceId, ids] of Object.entries(sched.roomTasks ?? {})) {
      if (!ids.some((t) => ISSA_HELPER_TASK.test(t))) continue;
      sched.roomTasks![spaceId] = ids.filter((t) => !ISSA_HELPER_TASK.test(t));
      n++;
    }
  }
  return n;
}

/**
 * A room type renamed in Scope takes its rooms with it (rooms store the
 * type's LABEL) — e.g. a duplicated "Exam Room (copy)" renamed to "Exam
 * Room – Bariatric". Returns how many rooms moved to the new name.
 */
export function renameRoomTypes(spaces: ClassicSpace[], prev: Rules, next: Rules): number {
  let n = 0;
  for (const rt of next.roomTypes) {
    const old = prev.roomTypes.find((x) => x.id === rt.id);
    if (!old || old.label === rt.label) continue;
    for (const sp of spaces) {
      if (typeIdFromLabelStrict(prev, String(sp.roomType ?? "")) !== rt.id) continue;
      sp.roomType = rt.label;
      n++;
    }
  }
  return n;
}

/**
 * Take tasks a room's type now INCLUDES in General Clean off that room's
 * list (they add no time and can't be scheduled as extras) — Scope's
 * "remove them" button behind the flag. Returns rooms changed.
 */
export function stripIncludedTasks(data: ClassicData, rules: Rules): number {
  let n = 0;
  for (const sp of data.v7.spaces ?? []) {
    const extra = includedConflicts(rules, sp);
    if (!extra.length || !Array.isArray(sp.spaceTasks)) continue;
    sp.spaceTasks = sp.spaceTasks.filter((t) => !extra.includes(t));
    n++;
  }
  return n;
}

// ── coverage: which schedules cover which tasks in which rooms ──────────────

export interface Coverage { scheduleId: string; primary: boolean; tasks: string[]; }

export function coverageForSpace(data: ClassicData, spaceId: string): Coverage[] {
  const out: Coverage[] = [];
  for (const sched of data.v7.schedules ?? []) {
    if (sched.projectNoteId) continue;
    // a Sanitation/Policing route VISITS rooms — it never covers their
    // cleaning tasks, so it stays out of coverage entirely
    if (sched.routeOnly) continue;
    if (!(sched.spaceOrder ?? []).includes(spaceId)) continue;
    const { primary, tasks } = fromClassicRoomTasks(sched.roomTasks?.[spaceId]);
    out.push({ scheduleId: sched.id, primary, tasks });
  }
  return out;
}

/** required tasks of the space that NO schedule covers (plus base clean) */
export function uncovered(data: ClassicData, rules: Rules, space: ClassicSpace):
  { baseUncovered: boolean; tasks: string[] } {
  const cov = coverageForSpace(data, space.id);
  // a room EVS does not clean has nothing waiting for a schedule — unless someone put it on one
  // anyway, and then it is treated like any other room
  if (!cov.length && notCleaned(rules, space)) return { baseUncovered: false, tasks: [] };
  const covered = new Set<string>();
  let baseCovered = false;
  for (const c of cov) {
    if (c.primary) baseCovered = true;
    for (const t of c.tasks) covered.add(t);
  }
  return {
    baseUncovered: !baseCovered,
    tasks: requiredTasks(rules, space).filter((t) => !covered.has(t))
  };
}

/**
 * Set one schedule's coverage of one room. tasks = our task ids;
 * primary = covers the base general clean. Empty tasks + !primary → remove,
 * unless keepEmpty (an explicit "add to schedule, tasks picked next").
 */
export function setCoverage(
  data: ClassicData,
  spaceId: string,
  scheduleId: string,
  primary: boolean,
  tasks: string[],
  keepEmpty = false
) {
  const space = spaceById(data, spaceId);
  const sched = (data.v7.schedules ?? []).find((s) => s.id === scheduleId);
  if (!space || !sched) return;
  const inOrder = (sched.spaceOrder ?? []).includes(spaceId);
  const wants = primary || tasks.length > 0 || keepEmpty;
  if (wants && !inOrder) sched.spaceOrder = [...(sched.spaceOrder ?? []), spaceId];
  if (!wants && inOrder) {
    sched.spaceOrder = (sched.spaceOrder ?? []).filter((id) => id !== spaceId);
    if (sched.roomTasks) delete sched.roomTasks[spaceId];
  }
  if (wants) {
    sched.roomTasks = { ...(sched.roomTasks ?? {}), [spaceId]: toClassicRoomTasks(space, tasks, primary) };
  }
  // only ONE schedule may be primary for a room
  if (primary) {
    for (const other of data.v7.schedules ?? []) {
      if (other.id === scheduleId || other.projectNoteId) continue;
      const rt = other.roomTasks?.[spaceId];
      if (rt?.includes("general-cleaning")) {
        const { tasks: keep } = fromClassicRoomTasks(rt);
        if (keep.length) {
          other.roomTasks![spaceId] = toClassicRoomTasks(space, keep, false);
        } else {
          other.spaceOrder = (other.spaceOrder ?? []).filter((id) => id !== spaceId);
          delete other.roomTasks![spaceId];
        }
      }
    }
    space.assignedScheduleId = scheduleId;
  } else if (space.assignedScheduleId === scheduleId) {
    // this schedule no longer carries the base clean
    space.assignedScheduleId = "";
    for (const other of data.v7.schedules ?? []) {
      if (other.roomTasks?.[spaceId]?.includes("general-cleaning")) {
        space.assignedScheduleId = other.id;
        break;
      }
    }
  }
  space.updatedAt = new Date().toISOString();
}

/** minutes one schedule spends in one room (base only if primary) */
export function coverageMinutes(rules: Rules, space: ClassicSpace, cov: Coverage): number {
  return computeMinutes(rules, space, { tasks: cov.tasks, includeBase: cov.primary }).total;
}

export function scheduleMinutes(data: ClassicData, rules: Rules, sched: ClassicSchedule): number {
  // a schedule shipped from Max Floor Care carries its equipment-priced
  // total (a rider scrubs a corridor far faster than the generic task rate);
  // Sanitation/Policing routes carry their distance/pass-priced total the
  // same way
  if (Number(sched.floorCareMinutes) > 0) return Number(sched.floorCareMinutes);
  if (Number(sched.fixedMinutes) > 0) return Number(sched.fixedMinutes);
  const spaces = data.v7.spaces ?? [];
  let total = 0;
  for (const id of sched.spaceOrder ?? []) {
    const sp = spaceIn(spaces, id);
    if (!sp) continue;
    const { primary, tasks } = fromClassicRoomTasks(sched.roomTasks?.[id]);
    total += computeMinutes(rules, sp, { tasks, includeBase: primary }).total;
  }
  for (const t of data.nonSpace) {
    if (t.scheduleId === sched.id) total += nonSpaceTaskMinutes(t);
  }
  return total;
}

/** one non-space entry's minutes: counted model when present, else the block */
export function nonSpaceTaskMinutes(t: NonSpaceTask): number {
  if (Number(t.count) > 0 && Number(t.minutesPer) > 0) {
    return Number(t.count) * Number(t.minutesPer);
  }
  return (Number(t.hours) || 0) * 60;
}

// ── schedule CRUD ────────────────────────────────────────────────────────────

export { SCHED_COLORS };

/**
 * What a schedule is CALLED — on every screen, on the printed sheet, in file names: its name, as
 * typed, and nothing else (Josh, 2026-12-17: "I don't want a number to show up for the order I was
 * creating. I just want one schedule number, and that's whatever you name it… the two numbers are
 * confusing"). `num` (101, 102… in the order schedules were made) stays in the data — the Excel
 * exports join their sheets by it — but is only ever SHOWN for a schedule that has no name.
 */
export function schedName(s: { num?: unknown; name?: unknown } | null | undefined): string {
  const name = String(s?.name ?? "").replace(/\s+/g, " ").trim();
  if (name) return name;
  const num = String(s?.num ?? "").trim();
  return num ? `Schedule ${num}` : "Schedule";
}

export function createSchedule(data: ClassicData, name: string, shift: string, employeeId: string, color?: string): ClassicSchedule {
  const scheds = data.v7.schedules ?? (data.v7.schedules = []);
  const used = scheds.map((s) => s.color);
  const emp = (data.v7.employees ?? []).find((e) => e.id === employeeId);
  const sched: ClassicSchedule = {
    id: "sched-" + Math.random().toString(36).slice(2, 9),
    num: String(101 + scheds.filter((s) => !s.projectNoteId).length),
    name, shift,
    employeeId: employeeId || "",
    employee: emp ? String(emp.displayName ?? "") : "",
    // a color nobody has yet: the palette's next, then (past 32 schedules) the brightest one farthest from the rest
    color: color || nextScheduleColor(used),
    targetHours: 8,
    spaceOrder: [], roomTasks: {}, tasks: [], notes: "",
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
  };
  scheds.push(sched);
  return sched;
}

export function deleteSchedule(data: ClassicData, scheduleId: string) {
  data.v7.schedules = (data.v7.schedules ?? []).filter((s) => s.id !== scheduleId);
  for (const sp of data.v7.spaces ?? []) {
    if (sp.assignedScheduleId === scheduleId) sp.assignedScheduleId = "";
  }
  for (const t of data.nonSpace) {
    if (t.scheduleId === scheduleId) t.scheduleId = "";
  }
}

export function scheduleColor(schedules: ClassicSchedule[], id: string | undefined): string {
  const s = schedules.find((x) => x.id === id);
  return (s?.color as string) || "#517299"; // unscheduled reads holo slate-blue
}

/**
 * A room's priority. Unset reads as Medium so nothing is ever blank on a
 * printed schedule and older rooms don't suddenly look unfinished.
 */
export function spacePriority(space: ClassicSpace): Priority {
  return PRIORITIES.includes(space.priority as Priority) ? (space.priority as Priority) : "Medium";
}

/**
 * Move a room earlier/later in a schedule's running order. spaceOrder IS the
 * order the rooms were tapped in, and that order is what the printed schedule
 * numbers 1, 2, 3… — so this is how a manager fixes a mis-tap.
 */
export function moveInSchedule(data: ClassicData, scheduleId: string, spaceId: string, dir: -1 | 1) {
  const sched = (data.v7.schedules ?? []).find((s) => s.id === scheduleId);
  if (!sched) return;
  const order = [...(sched.spaceOrder ?? [])];
  const i = order.indexOf(spaceId);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  sched.spaceOrder = order;
  sched.updatedAt = new Date().toISOString();
}

/**
 * Remove a room everywhere it is referenced: the space list, every schedule's
 * running order and task map, and any non-space task's linked rooms. Deleting
 * from a table must never leave a schedule pointing at a ghost.
 */
export function deleteSpace(data: ClassicData, spaceId: string) {
  data.v7.spaces = (data.v7.spaces ?? []).filter((s) => s.id !== spaceId);
  for (const sched of data.v7.schedules ?? []) {
    if ((sched.spaceOrder ?? []).includes(spaceId)) {
      sched.spaceOrder = (sched.spaceOrder ?? []).filter((id) => id !== spaceId);
    }
    if (sched.roomTasks && sched.roomTasks[spaceId]) delete sched.roomTasks[spaceId];
  }
  for (const t of data.nonSpace) {
    t.roomIds = (t.roomIds ?? []).filter((id) => id !== spaceId);
  }
}

/**
 * What deleting a building would take with it — shown in the are-you-sure
 * prompt BEFORE anything happens. A building owns its floor plans (matched
 * by name) and every room filed under the name OR drawn on one of those
 * plans.
 */
export function buildingFootprint(data: ClassicData, building: string): { plans: number; rooms: number } {
  const match = (v: unknown) => String(v ?? "").trim() === building;
  const planIds = new Set((data.plans ?? []).filter((p) => match(p.building)).map((p) => String(p.id)));
  const rooms = (data.v7.spaces ?? [])
    .filter((sp) => match(sp.building) || planIds.has(String(sp.visualPlanId ?? ""))).length;
  return { plans: planIds.size, rooms };
}

/**
 * Delete a WHOLE building (Josh, 2026-09-03: the ✕ on Explorer's building
 * tiles): its floor plans, every room on them or filed under the name, and
 * every reference — schedules must never point at ghost rooms, so
 * spaceOrder, roomTasks, route stop minutes and non-space room links are
 * all scrubbed. The building's saved picture goes too.
 */
export function deleteBuilding(data: ClassicData, building: string) {
  const match = (v: unknown) => String(v ?? "").trim() === building;
  const planIds = new Set((data.plans ?? []).filter((p) => match(p.building)).map((p) => String(p.id)));
  const gone = new Set((data.v7.spaces ?? [])
    .filter((sp) => match(sp.building) || planIds.has(String(sp.visualPlanId ?? "")))
    .map((sp) => sp.id));
  data.v7.spaces = (data.v7.spaces ?? []).filter((sp) => !gone.has(sp.id));
  data.plans = (data.plans ?? []).filter((p) => !planIds.has(String(p.id)));
  for (const sched of data.v7.schedules ?? []) {
    if (sched.spaceOrder) sched.spaceOrder = sched.spaceOrder.filter((id) => !gone.has(id));
    if (sched.roomTasks) {
      for (const id of Object.keys(sched.roomTasks)) if (gone.has(id)) delete sched.roomTasks[id];
    }
    const stops = sched.routeStopMinutes as Record<string, number> | undefined;
    if (stops && typeof stops === "object") {
      for (const id of Object.keys(stops)) if (gone.has(id)) delete stops[id];
    }
  }
  for (const t of data.nonSpace) {
    t.roomIds = (t.roomIds ?? []).filter((id) => !gone.has(id));
  }
  const settings = (data.v7.settings ?? {}) as { buildingArt?: Record<string, string> };
  if (settings.buildingArt && building in settings.buildingArt) {
    const map = { ...settings.buildingArt };
    delete map[building];
    settings.buildingArt = map;
    data.v7.settings = settings;
  }
}

/**
 * Copy a room's DATA — number gets a "-copy" suffix so it is findable and
 * obviously needs renaming. The copy never inherits geometry (two rooms on
 * the same outline would be un-clickable) or any schedule assignment.
 */
export function duplicateSpace(data: ClassicData, spaceId: string): ClassicSpace | null {
  const src = (data.v7.spaces ?? []).find((s) => s.id === spaceId);
  if (!src) return null;
  const copy: ClassicSpace = {
    ...JSON.parse(JSON.stringify(src)),
    id: "sp-" + Math.random().toString(36).slice(2, 9),
    roomNumber: String(src.roomNumber ?? "") + "-copy",
    assignedScheduleId: "",
    updatedAt: new Date().toISOString()
  };
  delete copy.visualPts;
  delete copy.visualPlanId;
  delete copy.source; // the copy is manual data, not the import's row
  (data.v7.spaces ?? []).push(copy);
  return copy;
}

/** A room EVS does not clean: its room type is non-cleanable, or "Cleanable" is unticked on it. */
export function notCleaned(rules: Rules, space: ClassicSpace): boolean {
  return spaceCleanability(rules, space as never) === "Non-cleanable";
}

/** the three floor finishes (wax or no wax, plus carpet) */
export const FLOOR_TYPES = ["Carpet", "Hard floor — finished", "Hard floor — unfinished"];

/**
 * data-completeness check for the Spaces map (red = fix me).
 * A room EVS does not clean — Shell Space, Mechanical, Electrical Room, or any room with
 * "Cleanable" unticked — has nothing left to fill in (Josh, 2026-12-09: "auto verify all of the
 * shell space and mechanical and electrical room as verified and uncleanable for all floors"):
 * no floor type, no fixtures, no walk. Worked out, never stored, so it holds on every floor, on
 * every device and for every floor imported later; tick "Cleanable" on one and it is checked again.
 */
export function spaceIncomplete(space: ClassicSpace, rules: Rules): string[] {
  if (notCleaned(rules, space)) return [];
  const issues: string[] = [];
  const number = String(space.roomNumber ?? "").trim();
  const name = String(space.roomName ?? "").trim();
  // the FULL truth, not a subset: a room with no number can't be printed on
  // a schedule meaningfully, and one with no name at all can't be discussed
  if (!name && !number) issues.push("room name");
  if (!number) issues.push("room number");
  if (!space.roomType || space.roomType === "Other") issues.push("room type");
  if (!space.floorType) issues.push("floor type");
  if (!Number(space.squareFeet)) issues.push("square feet");
  return issues;
}

// ── display geometry: clean, even, gap-free room shapes ─────────────────────

type XY = { x: number; y: number };

/** snap near-axis edges straight (display only — data stays untouched) */
export function rectifyForDisplay(pts: XY[]): XY[] {
  const out = pts.map((p) => ({ x: p.x, y: p.y }));
  // An outline that comes back to a corner it has already been to carries a hole or a second shape
  // on a cut of no width (a merged corridor around other rooms — outlineJoin.ts). Its two passes
  // along the cut must stay exactly on top of each other, so it is shown as it is.
  const seen = new Set<string>();
  for (const p of out) {
    const k = p.x + "," + p.y;
    if (seen.has(k)) return out;
    seen.add(k);
  }
  // tolerances are PROPORTIONAL to the polygon (capped at the old absolute
  // values). Fixed pixel tolerances mangled small shapes: a whole hospital
  // floor shipped at 1400px stores rooms 3–26px wide, and eating a 2.3px
  // wall jog welded two straight walls into one diagonal — Josh's "crooked
  // rooms" on the FV-01 CAD import (2026-09-12). A small shape's real
  // geometry always outranks cosmetic straightening.
  const b0 = boundsOf(out);
  const short = Math.max(1, Math.min(b0.maxX - b0.minX, b0.maxY - b0.minY));
  const mergeTol = Math.min(2.5, short * 0.08);
  const riseCap = short * 0.25; // never flatten a jog a quarter of the room deep
  for (let pass = 0; pass < 3; pass++) {
    for (let a = 0; a < out.length; a++) {
      const b = (a + 1) % out.length;
      const adx = Math.abs(out[b].x - out[a].x);
      const ady = Math.abs(out[b].y - out[a].y);
      if (ady <= adx * 0.22 && ady <= riseCap) { const my = (out[a].y + out[b].y) / 2; out[a].y = my; out[b].y = my; }
      else if (adx <= ady * 0.22 && adx <= riseCap) { const mx = (out[a].x + out[b].x) / 2; out[a].x = mx; out[b].x = mx; }
    }
  }
  const simplified: XY[] = [];
  for (let i = 0; i < out.length; i++) {
    const prev = simplified[simplified.length - 1];
    if (!prev || Math.hypot(out[i].x - prev.x, out[i].y - prev.y) > mergeTol) simplified.push(out[i]);
  }
  return simplified.length >= 3 ? simplified : out;
}

/**
 * An outline that reaches a hole, or a second shape, along a cut of no width — a merged corridor
 * that goes all the way around other rooms, or two rooms merged though they don't touch
 * (outlineJoin.ts) — taken apart again: its closed loops, and the cuts between them. null = an
 * ordinary outline, where no corner is visited twice.
 */
export function outlineParts(pts: XY[]): { loops: XY[][]; cuts: [XY, XY][] } | null {
  const key = (p: XY) => p.x + "," + p.y;
  if (new Set(pts.map(key)).size === pts.length) return null;
  const loops: XY[][] = [], cuts: [XY, XY][] = [];
  const stack: XY[] = [];
  const at = new Map<string, number>();
  const take = (loop: XY[]) => {
    if (loop.length >= 3) loops.push(loop);
    else if (loop.length === 2) cuts.push([loop[0], loop[1]]);
  };
  for (const p of pts) {
    const k = key(p), i = at.get(k);
    if (i !== undefined) {
      // back at a corner already walked: what lies between is a loop of its own (or the cut)
      const loop = stack.splice(i);
      for (const q of loop) at.delete(key(q));
      take(loop);
    }
    at.set(k, stack.length);
    stack.push(p);
  }
  take(stack);
  return { loops, cuts };
}

export function pathFrom(pts: XY[]): string {
  const ring = (loop: XY[]) => loop.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + " Z";
  const parts = outlineParts(pts);
  if (!parts) return ring(pts);
  // each loop is drawn on its own, so the cut to a hole is not drawn as a wall across the room's
  // own floor; the line between two shapes that don't touch IS drawn — it says they are one room
  const between = parts.cuts.filter(([a, b]) => {
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    return parts.loops.filter((loop) => pointIn(loop, mx, my)).length % 2 === 0;
  });
  return [...parts.loops.map(ring),
    ...between.map(([a, b]) => `M${a.x.toFixed(1)} ${a.y.toFixed(1)} L${b.x.toFixed(1)} ${b.y.toFixed(1)}`)].join(" ");
}

export function centroidOf(pts: XY[]): XY {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    a += f; cx += (pts[j].x + pts[i].x) * f; cy += (pts[j].y + pts[i].y) * f;
  }
  if (Math.abs(a) < 1e-6) {
    return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  }
  const c = { x: cx / (3 * a), y: cy / (3 * a) };
  // a room that bends around others (an L, a corridor ring) can have its middle OUTSIDE itself —
  // on top of another room's name. Then: the middle of its widest stretch of floor.
  return pointIn(pts, c.x, c.y) ? c : widestSpot(pts) ?? c;
}

/** the middle of the widest left-to-right stretch of floor, looked for on a few lines across the room */
function widestSpot(pts: XY[]): XY | null {
  const b = boundsOf(pts);
  let best: XY | null = null, bestW = 0;
  const xs: number[] = [];
  for (let n = 1; n <= 15; n++) {
    const y = b.minY + ((b.maxY - b.minY) * n) / 16;
    xs.length = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      if ((pts[i].y > y) !== (pts[j].y > y)) xs.push(pts[j].x + ((y - pts[j].y) * (pts[i].x - pts[j].x)) / (pts[i].y - pts[j].y));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w = xs[k + 1] - xs[k];
      if (w > bestW) { bestW = w; best = { x: (xs[k] + xs[k + 1]) / 2, y }; }
    }
  }
  return best;
}

export function boundsOf(pts: XY[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

export function pointIn(pts: XY[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    if ((pts[i].y > y) !== (pts[j].y > y) &&
      x < ((pts[j].x - pts[i].x) * (y - pts[i].y)) / (pts[j].y - pts[i].y) + pts[i].x) inside = !inside;
  }
  return inside;
}
