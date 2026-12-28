// Cleaning rules engine for the Map Scheduler ("how long does a room take?").
// Every number is visible and editable in the Rules panel; starting values
// follow ISSA-style healthcare production-rate conventions (editable
// estimates, not gospel). Persisted under its own key; classic app data is
// kept in sync by writing each space's estimatedCleaningMinutes.
import type { IntakeProfile } from "./intakeScope";
import { APPROVED_ROOM_TYPES, approvedType } from "./approvedTypes";
import { isElevatorLobbyName } from "./systemsNames";

export interface TaskRule {
  id: string;
  label: string;
  /** 1 minute per this many sq ft (null → flat minutes instead) */
  sqftPerMin: number | null;
  flatMin: number;
  /** room types that get this task automatically */
  autoFor: string[];
  /**
   * Floor types that get this task automatically, on top of autoFor (Josh,
   * 2026-10-12: mopping on every hard floor, vacuuming on every carpet).
   * Never applies to non-cleanable room types.
   */
  autoForFloor?: FloorKind[];
  /** room types the floor rule skips (corridors: their floors are the floor crew's) */
  floorSkipTypes?: string[];
  /** shown in the picker for manual adds */
  addable: boolean;
  /** floor-tech work: scheduled in Max Floor Care, not in Max Schedules */
  floorCare?: boolean;
  /**
   * How often the task is done when that ISN'T every clean (Josh, 2026-10-28:
   * an intake's floor care runs on its own days — burnishing patient rooms 3
   * days a week while they're cleaned daily). `frequencyFor` is per room type,
   * `frequency` everywhere else; absent = with every clean, as before. Only
   * weekly workload uses it: a scheduled visit is still one visit.
   */
  frequency?: string;
  frequencyFor?: Record<string, string>;
  /**
   * WHEN in the shift the task is done (Josh, 2026-11-02: "the second trash pick up is supposed
   * to happen at the end of the day"): absent = with the room's own clean; "end-of-day" = on a
   * return visit in the end-of-day round, after every room is finished. The room still owns the
   * task and the schedule still covers it — only the printed running order moves it.
   */
  when?: TaskWhen;
  /**
   * ROUNDS (Josh, 2026-12-15: patient rooms get "an initial trash pull right away, before they
   * actually do the cleaning… and then another refresh later on" — "at a specific time or at the
   * beginning or end of shift"): the task is NOT done with the room's own clean but on each round
   * listed here — one separate visit per round, each counting the task's minutes again. Absent or
   * empty = `when` decides (an old "end-of-day" task is one round at the end). Read with
   * `taskRounds`, written with `setTaskRounds` — never directly.
   */
  rounds?: TaskRound[];
  builtIn?: boolean;
}

/** when in the shift a task is done: with the room's clean (the default) or on the end-of-day round */
export type TaskWhen = "with-room" | "end-of-day";

/**
 * One round a task is done on: before the cleaning starts, at a set clock time (24h "HH:MM" — it
 * takes its place in the day AT that time, and the rooms carry on after it), or after every room,
 * finishing as the shift ends.
 */
export interface TaskRound { at: "start" | "time" | "end"; time?: string }

/** "13:00" / "1:00" → "13:00" / "01:00"; anything unusable → null */
function roundTime(v: unknown): string | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(v ?? ""));
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/** a round's identity: "start", "end", or "t:13:00" — rounds with the same key are the same round */
export function roundKey(r: TaskRound): string {
  return r.at === "time" ? `t:${r.time}` : r.at;
}

/** the rounds in the order a day runs: start, the set times by the clock, end — each once */
export function tidyRounds(list: unknown): TaskRound[] {
  const out = new Map<string, TaskRound>();
  for (const r of Array.isArray(list) ? list as TaskRound[] : []) {
    if (r?.at === "start" || r?.at === "end") out.set(r.at, { at: r.at });
    else if (r?.at === "time") { const t = roundTime(r.time); if (t) out.set(`t:${t}`, { at: "time", time: t }); }
  }
  const rank = (r: TaskRound) => (r.at === "start" ? "0" : r.at === "end" ? "2" : "1" + r.time);
  return [...out.values()].sort((a, b) => rank(a).localeCompare(rank(b)));
}

/** the rounds a task is done on — [] = with the room's own clean. Floor care is never on a round. */
export function taskRounds(t: TaskRule | undefined | null): TaskRound[] {
  if (!t || t.floorCare) return [];
  const own = tidyRounds(t.rounds);
  if (own.length) return own;
  return t.when === "end-of-day" ? [{ at: "end" }] : [];
}

/**
 * Put a task on these rounds (none = back with the room's own clean). `when` is kept in step, so
 * a copy of the app that has not updated yet still treats the task as a return visit.
 */
export function setTaskRounds(t: TaskRule, rounds: TaskRound[]): void {
  const list = tidyRounds(rounds);
  if (list.length) { t.rounds = list; t.when = "end-of-day"; }
  else { delete t.rounds; delete t.when; }
}

/** "Start-of-shift round" · "1:00 PM round" · "End-of-day round" */
export function roundLabel(r: TaskRound): string {
  if (r.at === "start") return "Start-of-shift round";
  if (r.at === "end") return "End-of-day round";
  return `${clock12(r.time ?? "00:00")} round`;
}

/** the same, short, for a chip: "Start of shift" · "1:00 PM" · "End of day" */
export function roundShort(r: TaskRound): string {
  return r.at === "start" ? "Start of shift" : r.at === "end" ? "End of day" : clock12(r.time ?? "00:00");
}

/** one visit's minutes for a task in a room of `sqft`: its rate at that size, or its flat minutes */
export function taskVisitMinutes(t: TaskRule, sqft: number): number {
  return t.sqftPerMin ? (Number(sqft) || 0) / t.sqftPerMin : Number(t.flatMin) || 0;
}

/** how many times a day the task is done in a room: once per round it is on, else once */
export function taskVisits(t: TaskRule | undefined | null): number {
  return Math.max(1, taskRounds(t).length);
}

/** the three floor types a room can have, as a task's floor trigger names them */
export type FloorKind = "carpet" | "hard-finished" | "hard-unfinished";

export const FLOOR_KINDS: { id: FloorKind; label: string }[] = [
  { id: "carpet", label: "Carpet" },
  { id: "hard-finished", label: "Hard floor — finished" },
  { id: "hard-unfinished", label: "Hard floor — unfinished" }
];

/**
 * A room's floor type as a FloorKind. Anything not carpet is hard floor, and
 * a blank one reads as finished hard floor — what the room sidebar has always
 * promised ("unset: prices as hard floor"), and Max Space flags it missing.
 */
export function floorKind(floorType: string | undefined): FloorKind {
  const s = String(floorType ?? "").trim();
  if (isCarpet(s)) return "carpet";
  return /unfinished/i.test(s) ? "hard-unfinished" : "hard-finished";
}

/**
 * Where a built-in floor task's starting rate comes from (ISSA 540 cleaning
 * times). Shown in Scope while the task still uses that rate.
 */
export const FLOOR_TASK_SOURCES: Record<string, { sqftPerMin: number; source: string }> = {
  "damp-mop": { sqftPerMin: 68.67, source: "ISSA 540 #429 — 18\" microfiber flat mop, single-use pad per room: 14.56 min per 1,000 sq ft (4,120 sq ft/hr)" },
  vacuum: { sqftPerMin: 47.62, source: "ISSA 540 #280 — 14\" upright vacuum: 21 min per 1,000 sq ft (2,857 sq ft/hr)" }
};

/** the ISSA source line for a task still at its ISSA rate, else null */
export function taskSourceLabel(t: TaskRule): string | null {
  const src = FLOOR_TASK_SOURCES[t.id];
  return src && t.sqftPerMin !== null && Math.abs(Number(t.sqftPerMin) - src.sqftPerMin) < 0.01 ? src.source : null;
}

/** the floor rule the built-in floor tasks start with (and pre-feature accounts get) */
const FLOOR_TASK_DEFAULTS: Record<string, { autoForFloor: FloorKind[]; floorSkipTypes: string[] }> = {
  "damp-mop": { autoForFloor: ["hard-finished", "hard-unfinished"], floorSkipTypes: ["corridor", "hallway", "elevator-lobby"] },
  vacuum: { autoForFloor: ["carpet"], floorSkipTypes: ["corridor", "hallway", "elevator-lobby"] }
};

/**
 * How a room type builds its General Clean time (Josh, 2026-10-12):
 * by size (sq ft ÷ rate), a fixed number of minutes per room, or both.
 */
export type GcMethod = "size" | "fixed" | "both" | "tasks" | "none";

/** the unit a rate is TYPED in — a hospital's numbers go in exactly as given */
export type RateUnit = "sqftPerHour" | "sqftPerMin" | "minPer100" | "minPer1000";

export interface RoomTypeRule {
  id: string;
  label: string;
  /**
   * The room type this one was copied from (its id; a copy of a copy keeps the first one's). A copy
   * keeps the original's place in the few rules that go by KIND of room, not by name: which rooms a
   * porter round offers, and where a restroom's fixture minutes start. Set by Scope's Duplicate type.
   */
  kindOf?: string;
  /**
   * The room type's General Clean formula — General Clean ACTIVATES it.
   * Floor type never changes it, and nothing else adds to it: a room that
   * needs more gets an extra task, a room that differs gets its own type.
   * "tasks" (Josh, 2026-11-02: "General Clean is a category that includes all
   * those tasks… I should be able to customize per room type what tasks I
   * want associated with it") = the General Clean is its included list and
   * its time is the SUM of those tasks' own rates — a corridor's General
   * Clean of high dusting + trash pull + spot mopping prices as exactly that.
   * "none" = this type has NO General Clean — its time is its extras alone,
   * nothing is "included", and schedules never print General Clean for it.
   * Optional only because rules saved before 2026-10-12 lack it; loadRules
   * fills it in (gcFormula reads an unmigrated type the same way).
   */
  method?: GcMethod;
  /** fixed minutes per room ("fixed" and "both") */
  fixedMin?: number;
  /** the rate, stored ONE way: sq ft per hour ("size" and "both") */
  sqftPerHour?: number;
  /** the unit the rate was entered in — display only, the math uses sqftPerHour */
  rateUnit?: RateUnit;
  /** the ISSA space category this type matches (ISSA_CATEGORIES id) — "Reset to ISSA" */
  issaCategory?: string;
  /**
   * Tasks this type's General Clean already covers (trash, damp mop, vacuum
   * by default). They can't be added as extras to rooms of this type and
   * never add time; a room still listing one is flagged.
   */
  includedTasks?: string[];
  /**
   * Minutes each FIXTURE in a room of this type adds (Josh, 2026-12-16: "3 minutes per fixture for
   * rest room… only 1 minute if it's assigned to any other room type"). Absent = the standard for
   * the type (fixtureMinFor: 3 on a restroom type, 1 on every other); 0 = fixtures add nothing.
   */
  fixtureMin?: number;
  /** @deprecated pre-2026-10-12 flat add-on; loadRules moves it into fixedMin */
  qualifierMin?: number;
  /** how often this type is cleaned, e.g. "7x / week" — editable per account */
  frequency: string;
  /**
   * Whether rooms of this type normally count toward EVS cleaning workload.
   * A mechanical room is real hospital square footage — it stays in Max Space
   * and in Total Facility Area — it just doesn't drive standard EVS staffing.
   * Absent = cleanable (every pre-existing type keeps its old behavior).
   */
  cleanability?: "cleanable" | "non-cleanable";
  /** from an intake form: the shifts that primarily clean this type ("1st, Weekends") */
  cleanedOn?: string;
  /** from an intake form: the facility does more here than the general clean (pick its extras) */
  beyondGeneral?: boolean;
  builtIn?: boolean;
}

/**
 * Reusable non-space work definitions (discharges, porters). Reworked
 * 2026-08-31 (Josh): a non-space task is priced PER OCCURRENCE — minutes for
 * one discharge — plus its attached qualifiers (travel time between
 * discharges). Schedules pick a def and a COUNT in Max Schedules; adding to
 * a schedule from Scope is gone.
 */
export interface NonSpaceDef {
  id: string;
  label: string;
  /** legacy flat-block sizing (pre-2026-08-31 schedules still carry hours) */
  defaultHours: number;
  /** minutes ONE occurrence takes (one discharge, one run) */
  minutes: number;
  /** qualifiers added per occurrence (e.g. travel time) */
  qualifierIds: string[];
  /**
   * When in the shift it happens (Josh, 2026-10-12). "start" and "end"
   * duties print as the first and last stops of the day (cart setup and
   * teardown); "anytime" — or absent — is an ongoing duty worked around
   * the rooms.
   */
  position?: DutyPosition;
  builtIn?: boolean;
}

export type DutyPosition = "start" | "end" | "anytime";

/** one step of the account's cleaning procedure, printed above the room list */
export interface ProcedureStep {
  title: string;
  detail?: string;
}

/**
 * The cleaning procedure printed on every schedule (Josh, 2026-10-12). The
 * packaged steps are an EXAMPLE, and the sheet says so, until the account
 * edits them into its own.
 */
export interface CleaningProcedure {
  steps: ProcedureStep[];
  /** print it on schedules */
  show: boolean;
  /** still the packaged example (any edit makes it the facility's own) */
  example: boolean;
}

export const EXAMPLE_PROCEDURE_STEPS: ProcedureStep[] = [
  { title: "Empty trash", detail: "Remove trash and recycling; replace liners. Bag soiled linen if present." },
  { title: "High dust", detail: "Dust vents, ledges and high surfaces first: work top to bottom." },
  { title: "Damp wipe / disinfect", detail: "Disinfect high-touch surfaces clean-to-dirty; follow the product's wet contact time." },
  { title: "Spot clean", detail: "Spot clean walls, doors, glass and mirrors." },
  { title: "Clean the restroom", detail: "Clean and disinfect sink, toilet and fixtures; restock soap, paper and towels." },
  { title: "Dust mop", detail: "Dust mop or vacuum the floor, removing loose debris from corners and under furniture." },
  { title: "Damp mop", detail: "Damp mop hard floors with a fresh microfiber pad, working toward the door. Place a wet-floor sign." }
];

export function exampleProcedure(): CleaningProcedure {
  return { steps: EXAMPLE_PROCEDURE_STEPS.map((s) => ({ ...s })), show: true, example: true };
}

/**
 * A per-occurrence add-on for non-space tasks. Travel time is built in: no
 * published industry standard breaks it out separately (terminal-clean
 * standards fold it into the 35–45 min figure), so the 5-minute default is
 * an honest editable starting point, not gospel.
 */
export interface NonSpaceQualifier {
  id: string;
  label: string;
  minutes: number;
  builtIn?: boolean;
}

/**
 * Breaks and lunches for the account. Set once in Admin Settings; every
 * schedule picks these up automatically and can override the time. The clock
 * on a printed schedule stops for these, so the times workers read are real.
 */
export interface BreakRule {
  id: string;
  label: string;
  minutes: number;
  /** when it starts, e.g. "12:30 PM" — a schedule may override it */
  start: string;
  /**
   * Unpaid (Josh, 2026-10-12): the break is ADDED to the day instead of
   * coming out of the paid shift — an 8-hour shift with a 30-minute unpaid
   * lunch runs 7:00 AM – 3:30 PM. Absent = paid, as before.
   */
  unpaid?: boolean;
  /**
   * The shift this break belongs to, by the shift's name ("2nd Shift") — only schedules on that
   * shift take it (Josh, 2026-12-08: each shift has its own break and lunch). Absent = every shift.
   */
  shift?: string;
  builtIn?: boolean;
}

/** the shift names a break can be tied to (Admin Settings → Shifts) */
export const SHIFT_NAMES = ["1st Shift", "2nd Shift", "3rd Shift"];

const shiftKey = (s: string | undefined) => String(s ?? "").trim().toLowerCase();

/** the account breaks a schedule on `shift` takes: its own shift's, plus the ones for every shift */
export function breaksForShift(rules: Rules, shift: string | undefined): BreakRule[] {
  return (rules.breaks ?? []).filter((b) => !shiftKey(b.shift) || !shiftKey(shift) || shiftKey(b.shift) === shiftKey(shift));
}

/** minutes in one paid shift — a shift is 8 paid hours */
export const PAID_SHIFT_MINUTES = 480;

/**
 * Room-work minutes in one paid shift, from Scope: 8 paid hours less the
 * paid breaks and the start/end-of-shift duties (cart setup, teardown).
 * Unpaid breaks don't come out of it — they lengthen the day instead.
 */
export function productiveFromScope(rules: Rules): number {
  // one worker takes one shift's breaks: the ones for every shift, plus the longest single shift's own
  const paid = (rules.breaks ?? []).filter((b) => !b.unpaid);
  const sum = (list: BreakRule[]) => list.reduce((s, b) => s + (Number(b.minutes) || 0), 0);
  const perShift = new Map<string, BreakRule[]>();
  for (const b of paid) if (shiftKey(b.shift)) perShift.set(shiftKey(b.shift), [...(perShift.get(shiftKey(b.shift)) ?? []), b]);
  const paidBreaks = sum(paid.filter((b) => !shiftKey(b.shift))) + Math.max(0, ...[...perShift.values()].map(sum));
  const duties = rules.nonSpaceDefs.filter((d) => d.position === "start" || d.position === "end")
    .reduce((s, d) => s + nonSpaceOccurrenceMinutes(rules, d), 0);
  return PAID_SHIFT_MINUTES - paidBreaks - duties;
}

/**
 * Named break plans for the Client Schedule Export (Josh, 2026-09-03):
 * "Break Schedule A, B, C…", each carrying its own 15-minute break(s) and
 * lunch. Managed in Scope's Breaks section; a schedule in Max Schedules
 * PICKS one by id, and the export writes its times into the client's
 * template. Times are 24h "HH:MM".
 */
export interface BreakWindow {
  kind: "break" | "lunch";
  start: string;
  minutes: number;
  /** unpaid — the export marks it "(unpaid)" */
  unpaid?: boolean;
}

export interface BreakSchedule {
  id: string;
  label: string;
  windows: BreakWindow[];
}

export interface Rules {
  version: number;
  general: {
    /**
     * WHAT A GENERAL CLEAN IS (Josh, 2026-11-02: "an overall rule for general
     * clean — I insert all the tasks that will be associated in a general
     * clean"): the hospital's standard steps, one list for the whole account.
     * A room type that has a General Clean gets every step here (a floor-tied
     * step only where the floor calls for it), the schedule prints the steps,
     * and the type's General Clean time covers them all — a step here adds no
     * time of its own. Absent on an older rulebook: migrateRules fills it in
     * from the room types' lists.
     */
    includedTasks?: string[];
    /**
     * RETIRED 2026-10-12 — the old per-floor-type General Clean rates and
     * the mop/vacuum toggles. Nothing prices from them any more (each room
     * type has its own formula and included-tasks list); kept so saved
     * accounts round-trip and migration can seed custom types' rates.
     */
    hardSqftPerMin: number;
    carpetSqftPerMin: number;
    mopIncluded: boolean;
    vacuumIncluded: boolean;
    /**
     * The nuclear option: General Clean itself was deleted in Scope. Rooms
     * then price ONLY their extra tasks — the warning in Scope says exactly
     * that until it's restored.
     */
    formulaOff?: boolean;
    /** RETIRED 2026-10-12: General Clean time is the pure formula, no minimum */
    minMinutes: number;
    /**
     * Productive cleaning minutes in one shift, breaks and setup excluded.
     * Same idea (and same 420-minute starting value) as the original
     * OpsMatrix staffing engine: FTE = workload minutes ÷ productive minutes.
     */
    productiveMinutes: number;
    /** shifts one full-time employee works per week */
    shiftsPerWeekPerFte: number;
  };
  tasks: TaskRule[];
  roomTypes: RoomTypeRule[];
  nonSpaceDefs: NonSpaceDef[];
  nonSpaceQualifiers: NonSpaceQualifier[];
  breaks: BreakRule[];
  breakSchedules: BreakSchedule[];
  procedure: CleaningProcedure;
  /** which preloaded set this rulebook has taken in (PRELOAD_ID) — see applyPreload */
  preload?: string;
  /** elevator lobbies broken out like corridors (ELEV_LOBBY_STAMP) — see breakOutElevatorLobbies */
  elevatorLobbies?: string;
  /** numbered copies told apart from their originals (NUMBERED_TYPES_STAMP) — see settleNumberedCopies */
  numberedTypes?: string;
  /** the intake form Scope was set up from — kept for reference (intakeScope.ts) */
  intake?: IntakeProfile;
}

/**
 * ISSA 612 production rates per space category (Josh, 2026-10-12: "ISSA by
 * default for everything" until a hospital supplies its own per-room times).
 * Midpoints of the published ranges, sq ft per hour, as listed at
 * os.xiri.ai/blog/issa-612-cleaning-rates-explained. Editable per room type.
 */
export interface IssaCategory { id: string; label: string; sqftPerHour: number; }

export const ISSA_CATEGORIES: IssaCategory[] = [
  { id: "office", label: "General office", sqftPerHour: 4250 },
  { id: "conference", label: "Conference", sqftPerHour: 3500 },
  { id: "lobby-corridor", label: "Lobbies & corridors", sqftPerHour: 5500 },
  { id: "elevator", label: "Elevator", sqftPerHour: 600 },
  { id: "restroom", label: "Restroom", sqftPerHour: 1000 },
  { id: "break-room", label: "Break room / cafeteria", sqftPerHour: 3150 },
  { id: "clinical", label: "Medical / clinical", sqftPerHour: 2150 },
  { id: "lab", label: "Laboratory", sqftPerHour: 1850 },
  { id: "locker", label: "Locker room", sqftPerHour: 1850 }
];

export function issaCategory(id: string | undefined): IssaCategory | undefined {
  return ISSA_CATEGORIES.find((c) => c.id === id);
}

/** built-in room type → its ISSA category (the nearest one where ISSA has none) */
export const ISSA_TYPE_CATEGORY: Record<string, string> = {
  office: "office", storage: "office", "conference-room": "conference",
  lobby: "lobby-corridor", "waiting-room": "lobby-corridor", corridor: "lobby-corridor",
  hallway: "lobby-corridor", stairwell: "lobby-corridor", "elevator-lobby": "lobby-corridor",
  elevator: "elevator", restroom: "restroom",
  lounge: "break-room", "break-room": "break-room",
  "exam-room": "clinical", "emergency-room": "clinical", "patient-room": "clinical",
  "procedure-room": "clinical", "operating-room": "clinical", "utility-room": "clinical",
  "nurses-station": "clinical", "clean-utility": "clinical",
  lab: "lab", "locker-room": "locker",
  // infrastructure is rarely cleaned; when it is, it prices like storage
  "mechanical-room": "office", "electrical-room": "office", "data-telecom": "office",
  shaft: "office", "shell-space": "office", roof: "office",
  // the approved room types (approvedTypes.ts) — each starts at its nearest category
  ...Object.fromEntries(APPROVED_ROOM_TYPES.map((x) => [x.id, x.issa]))
};

/** what ISSA rates already cover, so these never add time on top (default list) */
export const DEFAULT_INCLUDED_TASKS = ["trash-pull", "damp-mop", "vacuum"];

/** a built-in room type at its ISSA default: by size, at its category's rate */
function issaType(id: string, label: string, frequency: string, extra?: Partial<RoomTypeRule>): RoomTypeRule {
  const cat = issaCategory(ISSA_TYPE_CATEGORY[id])!;
  return {
    id, label, frequency, method: "size", fixedMin: 0, sqftPerHour: cat.sqftPerHour, rateUnit: "sqftPerHour",
    // no list of its own: it follows the account's General Clean (rules.general.includedTasks)
    issaCategory: cat.id, ...extra, builtIn: true
  };
}

// ── the General Clean formula ───────────────────────────────────────────────

export const RATE_UNITS: { id: RateUnit; label: string; short: string }[] = [
  { id: "sqftPerHour", label: "sq ft per hour", short: "sq ft/hr" },
  { id: "sqftPerMin", label: "sq ft per minute", short: "sq ft/min" },
  { id: "minPer100", label: "minutes per 100 sq ft", short: "min per 100 sq ft" },
  { id: "minPer1000", label: "minutes per 1,000 sq ft", short: "min per 1,000 sq ft" }
];

/** a rate as typed in `unit` → the one stored form, sq ft per hour (0 = no rate) */
export function rateFromUnit(value: number, unit: RateUnit): number {
  const v = Number(value);
  if (!(v > 0)) return 0;
  switch (unit) {
    case "sqftPerMin": return v * 60;
    case "minPer100": return 6000 / v;
    case "minPer1000": return 60000 / v;
    default: return v;
  }
}

/** the stored sq ft per hour shown in `unit` (exact inverse of rateFromUnit, 4 decimals) */
export function rateInUnit(sqftPerHour: number, unit: RateUnit): number {
  const r = Number(sqftPerHour);
  if (!(r > 0)) return 0;
  const v = unit === "sqftPerMin" ? r / 60 : unit === "minPer100" ? 6000 / r : unit === "minPer1000" ? 60000 / r : r;
  return Math.round(v * 10000) / 10000;
}

export interface GcFormula {
  method: GcMethod;
  fixedMin: number;
  /** stored rate, sq ft per hour (0 = none) */
  sqftPerHour: number;
  rateUnit: RateUnit;
}

/** ids of the tasks the 2026-10-12 operator workaround added (one per ISSA category) */
export const ISSA_HELPER_TASK = /^issa-/;
const ISSA_HELPER_CATEGORY: Record<string, string> = {
  "issa-office": "office", "issa-conference": "conference", "issa-elevator": "elevator",
  "issa-restroom": "restroom", "issa-breakroom": "break-room", "issa-clinical": "clinical",
  "issa-lab": "lab", "issa-locker": "locker"
};

/** the ISSA category a type matches: its own, the workaround task riding on it, the built-in map */
export function categoryFor(rules: Rules, rt: RoomTypeRule): IssaCategory | undefined {
  const helpers = rules.tasks.filter((t) => ISSA_HELPER_TASK.test(t.id));
  const helper = helpers.find((t) => (t.autoFor ?? []).includes(rt.id));
  return issaCategory(rt.issaCategory)
    ?? issaCategory(helper ? ISSA_HELPER_CATEGORY[helper.id] : undefined)
    ?? issaCategory(ISSA_TYPE_CATEGORY[rt.id])
    // the workaround priced every type without a helper at its 5,500 sf/hr base
    ?? (helpers.length ? issaCategory("lobby-corridor") : undefined);
}

/**
 * A room type's General Clean formula. Types saved since 2026-10-12 carry
 * it; an older one is read the way migrateRules converts it: its ISSA rate
 * where ISSA applies (else the old hard-floor rate), its old qualifier as
 * the fixed minutes.
 */
export function gcFormula(rules: Rules, rt: RoomTypeRule): GcFormula {
  const num = (v: unknown) => (Number(v) > 0 ? Number(v) : 0);
  if (rt.method) {
    return { method: rt.method, fixedMin: num(rt.fixedMin), sqftPerHour: num(rt.sqftPerHour), rateUnit: rt.rateUnit ?? "sqftPerHour" };
  }
  const cat = categoryFor(rules, rt);
  const own = num(rt.sqftPerHour);
  const sqftPerHour = own || (cat ? cat.sqftPerHour : num(rules.general.hardSqftPerMin) * 60);
  const fixedMin = num(rt.fixedMin) || num(rt.qualifierMin);
  return {
    method: fixedMin > 0 ? (sqftPerHour > 0 ? "both" : "fixed") : "size",
    fixedMin, sqftPerHour,
    // an old floor rate reads in the unit it was known by
    rateUnit: own || cat ? "sqftPerHour" : "sqftPerMin"
  };
}

/** minutes the formula gives a room of `sqft` — unrounded, so audits reproduce */
export function gcMinutes(f: GcFormula, sqft: number): number {
  // "tasks" needs the type's task list — gcMinutesFor has it; "none" is simply nothing
  if (f.method === "none" || f.method === "tasks") return 0;
  const fixed = f.method === "size" ? 0 : f.fixedMin;
  const size = f.method === "fixed" || !(f.sqftPerHour > 0) ? 0 : (Number(sqft) || 0) * 60 / f.sqftPerHour;
  return fixed + size;
}

/**
 * The tasks a type's General Clean includes, as they apply to ONE room: a task tied to a floor
 * (vacuuming to carpet, mopping to hard floors) only counts where the floor calls for it, and floor
 * care is never part of a General Clean. These are what a General Clean "timed by its tasks" adds
 * up, and what the printed sheet lists under General Clean.
 */
export function includedTasksForRoom(rules: Rules, space: SpaceLike, includeOff = false): TaskRule[] {
  const typeId = typeIdFromLabel(rules, space.roomType ?? "");
  const kind = floorKind(space.floorType);
  const off = new Set(includeOff ? [] : (space.stepsOff ?? []));
  return includedTasksFor(rules, typeId)
    .map((id) => rules.tasks.find((t) => t.id === id))
    .filter((t): t is TaskRule => Boolean(t) && !t!.floorCare && !off.has(t!.id)
      // a floor-tied step applies where the floor calls for it, and never on a type the floor rule skips
      && (!(t!.autoForFloor ?? []).length || (t!.autoForFloor!.includes(kind) && !(t!.floorSkipTypes ?? []).includes(typeId))));
}

/** each included task's own minutes for a room of `sqft` (its rate, or its flat minutes) */
export function includedTaskLines(rules: Rules, space: SpaceLike): MinuteLine[] {
  const sqft = Number(space.squareFeet) || 0;
  return includedTasksForRoom(rules, space).map((t) => ({ label: t.label, minutes: t.sqftPerMin ? sqft / t.sqftPerMin : t.flatMin }));
}

/** General Clean minutes for a type at a size, whatever its method — "tasks" sums its included list */
export function gcMinutesFor(rules: Rules, rt: RoomTypeRule, sqft: number, floorType?: string): number {
  const f = gcFormula(rules, rt);
  if (f.method !== "tasks") return gcMinutes(f, sqft);
  return includedTaskLines(rules, { roomType: rt.label, squareFeet: sqft, floorType }).reduce((s, l) => s + l.minutes, 0);
}

/** one step of a room's General Clean, with its share of the time and whether this room does it */
export interface GcStep { id: string; label: string; rateText: string; standalone: number; minutes: number; on: boolean }

export interface GcBreakdown {
  /** the type's whole General Clean at this size — the ISSA time (or the sum of steps on a "tasks" type) */
  full: number;
  fullText: string;
  /** what is left of the whole once the steps are taken out of it: the rest of the standard clean */
  baseline: number;
  steps: GcStep[];
  /** this room's General Clean time: the baseline plus the steps it does */
  minutes: number;
  /** the steps' own rates added to more than the whole, so each was scaled to fit it */
  scaled: boolean;
}

/**
 * A room's General Clean, divided up (Josh, 2026-11-02: "an algorithm with general clean times,
 * using the tasks as qualifiers… divvy it out and come up with a baseline at the bottom, so when
 * you add all these tasks together it comes out the same… I want to be able to take things away
 * and put them back"). The type's ISSA time is the whole; each General Clean step takes its own
 * share (its rate at this size); what is left is the baseline. All steps on → exactly the ISSA
 * time. A step switched off in this room → that share comes off. When the steps' own rates add up
 * to more than the whole, they are scaled down to fit it, so the whole still holds.
 */
export function gcBreakdown(rules: Rules, space: SpaceLike): GcBreakdown {
  const sqft = Number(space.squareFeet) || 0;
  const rt = roomTypeOf(rules, space.roomType);
  const f: GcFormula = rt ? gcFormula(rules, rt)
    : { method: "size", fixedMin: 0, sqftPerHour: issaCategory("office")!.sqftPerHour, rateUnit: "sqftPerHour" };
  const name = rt?.label ?? (String(space.roomType ?? "").trim() || "Room");
  if (f.method === "none") return { full: 0, fullText: gcText(name, f, sqft), baseline: 0, steps: [], minutes: 0, scaled: false };
  const all = includedTasksForRoom(rules, space, true).map((t) => ({
    id: t.id, label: t.label,
    rateText: t.sqftPerMin ? `1 min per ${t.sqftPerMin} sq ft` : `${t.flatMin} min`,
    standalone: t.sqftPerMin ? sqft / t.sqftPerMin : t.flatMin
  }));
  const sumAll = all.reduce((s, x) => s + x.standalone, 0);
  const full = f.method === "tasks" ? sumAll : gcMinutes(f, sqft);
  const scale = f.method !== "tasks" && sumAll > full && sumAll > 0 ? full / sumAll : 1;
  const baseline = f.method === "tasks" ? 0 : Math.max(0, full - sumAll);
  const off = new Set(space.stepsOff ?? []);
  const steps: GcStep[] = all.map((x) => ({ ...x, minutes: x.standalone * scale, on: !off.has(x.id) }));
  const minutes = baseline + steps.filter((s) => s.on).reduce((s, x) => s + x.minutes, 0);
  const fullText = f.method === "tasks"
    ? `${name}: ${all.map((x) => `${x.label} ${fmtNum(x.standalone)}`).join(" + ") || "no General Clean tasks picked yet"} = ${fmtNum(full)} min`
    : gcText(name, f, sqft);
  return { full, fullText, baseline, steps, minutes, scaled: scale < 1 };
}

// one formatter per number of decimals, made once: `toLocaleString` builds a fresh one on EVERY
// call, and this runs for every line of every room's minutes (2026-12-16 — it was the slowest
// thing left on a schedule map). Same output.
const FMT = new Map<number, Intl.NumberFormat>();
export const fmtNum = (n: number, digits = 1) => {
  let f = FMT.get(digits);
  if (!f) { f = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }); FMT.set(digits, f); }
  return f.format(Math.round(n * 10 ** digits) / 10 ** digits);
};

/** "4,250 sq ft/hr", "3 min per 100 sq ft" — the rate as it was typed */
export function rateText(f: GcFormula): string {
  const unit = RATE_UNITS.find((u) => u.id === f.rateUnit) ?? RATE_UNITS[0];
  return `${fmtNum(rateInUnit(f.sqftPerHour, unit.id), 4)} ${unit.short}`;
}

const timesUnit = (f: GcFormula) => f.rateUnit === "minPer100" || f.rateUnit === "minPer1000";

/**
 * The ONE General Clean line, worked so anyone can redo it by hand:
 * "Office: 152 sq ft ÷ 4,250 sq ft/hr = 2.1 min", "Exam Room: 10 min",
 * "Exam Room: 4 min + 161 sq ft ÷ 2,150 sq ft/hr = 8.5 min".
 */
export function gcText(typeLabel: string, f: GcFormula, sqft: number): string {
  const total = fmtNum(gcMinutes(f, sqft));
  const size = `${fmtNum(Number(sqft) || 0)} sq ft ${timesUnit(f) ? "×" : "÷"} ${rateText(f)}`;
  if (f.method === "none") return `${typeLabel}: no General Clean — its tasks make up the time`;
  if (f.method === "tasks") return `${typeLabel}: the sum of its General Clean tasks`;
  if (f.method === "fixed") return `${typeLabel}: ${fmtNum(f.fixedMin)} min`;
  if (f.method === "size") return `${typeLabel}: ${size} = ${total} min`;
  return `${typeLabel}: ${fmtNum(f.fixedMin)} min + ${size} = ${total} min`;
}

/** the formula in words, no room: "4 min + sq ft ÷ 2,150 sq ft/hr" */
export function gcFormulaText(f: GcFormula): string {
  const size = `sq ft ${timesUnit(f) ? "×" : "÷"} ${rateText(f)}`;
  if (f.method === "none") return "no General Clean — tasks only";
  if (f.method === "tasks") return "the sum of its General Clean tasks";
  if (f.method === "fixed") return `${fmtNum(f.fixedMin)} min per room`;
  if (f.method === "size") return size;
  return `${fmtNum(f.fixedMin)} min + ${size}`;
}

/**
 * Does this room get a General Clean at all? No when the account deleted the formula, or when the
 * room's type is timed by its tasks alone ("none"). A room whose type is unknown prices as an
 * office, General Clean and all.
 */
export function hasGeneralClean(rules: Rules, space: { roomType?: string }): boolean {
  if (rules.general.formulaOff) return false;
  const rt = roomTypeOf(rules, space.roomType);
  return !rt || gcFormula(rules, rt).method !== "none";
}

/** "ISSA Medical / clinical" while the formula is still ISSA's own, else null */
export function issaSourceLabel(rules: Rules, rt: RoomTypeRule): string | null {
  const f = gcFormula(rules, rt);
  const cat = categoryFor(rules, rt);
  return cat && f.method === "size" && Math.abs(f.sqftPerHour - cat.sqftPerHour) < 0.01 ? `ISSA ${cat.label}` : null;
}

/** put a type back on its ISSA formula (category given, else its own/built-in, else General office) */
export function resetToIssa(rules: Rules, rt: RoomTypeRule, categoryId?: string): void {
  const cat = issaCategory(categoryId) ?? categoryFor(rules, rt) ?? issaCategory("office")!;
  rt.issaCategory = cat.id;
  rt.method = "size";
  rt.fixedMin = 0;
  rt.sqftPerHour = cat.sqftPerHour;
  rt.rateUnit = "sqftPerHour";
}

/**
 * The steps a type's General Clean covers: the type's own list when it has adjusted one, else the
 * account's General Clean list (rules.general.includedTasks — what every type follows unless it
 * says otherwise); nothing for a type with no General Clean (à la carte).
 */
export function includedTasksFor(rules: Rules, typeId: string): string[] {
  const rt = rules.roomTypes.find((x) => x.id === typeId);
  if (rt && gcFormula(rules, rt).method === "none") return [];
  return rt?.includedTasks ?? rules.general.includedTasks ?? defaultIncluded(rules);
}

/** does this type follow the account's General Clean list (no list of its own)? */
export function followsAccountGeneralClean(rt: RoomTypeRule): boolean {
  return !Array.isArray(rt.includedTasks);
}

/** every task that can be a General Clean step: cleaning work, not the floor crew's */
export function generalCleanChoices(rules: Rules): TaskRule[] {
  return rules.tasks.filter((t) => t.addable && !t.floorCare);
}

function defaultIncluded(rules: Rules): string[] {
  const g = rules.general;
  return DEFAULT_INCLUDED_TASKS.filter((id) =>
    !(id === "damp-mop" && g.mopIncluded === false) && !(id === "vacuum" && g.vacuumIncluded === false));
}

/**
 * Bring a saved rulebook up to the 2026-10-12 model, in place: every room
 * type gets its formula (gcFormula's reading — ISSA where it applies, the
 * old hard-floor rate otherwise, the old qualifier as fixed minutes) and an
 * included-tasks list (trash + the mop/vacuum the old floor rates covered),
 * and the operator workaround's "issa-*" helper tasks are removed — their
 * categories already landed on the types. Rooms and schedules drop the
 * helper ids through stripIssaHelperTasks (classicStore).
 */
export function migrateRules(rules: Rules): Rules {
  const hadHelpers = rules.tasks.some((t) => ISSA_HELPER_TASK.test(t.id));
  for (const rt of rules.roomTypes) {
    if (!rt.method) {
      const f = gcFormula(rules, rt);
      const cat = categoryFor(rules, rt);
      rt.method = f.method;
      rt.fixedMin = f.fixedMin;
      rt.sqftPerHour = f.sqftPerHour;
      rt.rateUnit = f.rateUnit;
      if (cat && !rt.issaCategory) rt.issaCategory = cat.id;
    }
    // a type with no list of its own follows the account's (filled in just below on an old rulebook)
    delete rt.qualifierMin;
  }
  // ONE General Clean list for the account (2026-11-02): an older rulebook kept a list per type —
  // the list most types share becomes the account's, and the types that had exactly it now simply
  // follow it (a type with a list of its own keeps it), so nothing re-prices
  if (!Array.isArray(rules.general.includedTasks)) {
    const key = (list: string[]) => [...list].sort().join("|");
    const tally = new Map<string, { list: string[]; n: number }>();
    for (const rt of rules.roomTypes) {
      if (gcFormula(rules, rt).method === "none") continue;
      const list = rt.includedTasks ?? defaultIncluded(rules);
      const e = tally.get(key(list));
      if (e) e.n++; else tally.set(key(list), { list: [...list], n: 1 });
    }
    const top = [...tally.values()].sort((a, b) => b.n - a.n)[0];
    rules.general.includedTasks = top ? top.list : defaultIncluded(rules);
    for (const rt of rules.roomTypes) {
      if (Array.isArray(rt.includedTasks) && key(rt.includedTasks) === key(rules.general.includedTasks)) delete rt.includedTasks;
    }
  }
  // the standard steps every account can pick from (Josh, 2026-11-02: spot mopping for corridors,
  // surface wiping in the general clean) — starting rates, editable like any task
  for (const t of STANDARD_TASKS) {
    if (!rules.tasks.some((x) => x.id === t.id)) rules.tasks.push({ ...t, autoFor: [] });
  }
  if (hadHelpers) {
    rules.tasks = rules.tasks.filter((t) => !ISSA_HELPER_TASK.test(t.id));
    // the workaround's 5,500 sf/hr base goes back to the stock numbers
    const def = defaultRules().general;
    rules.general.hardSqftPerMin = def.hardSqftPerMin;
    rules.general.carpetSqftPerMin = def.carpetSqftPerMin;
  }
  // an included task is never an automatic extra for that type
  for (const t of rules.tasks) {
    t.autoFor = (t.autoFor ?? []).filter((typeId) => !includedTasksFor(rules, typeId).includes(t.id));
  }
  rules.version = 2;
  return rules;
}

export const FREQUENCIES = [
  "7x / week", "6x / week", "5x / week", "4x / week", "3x / week", "2x / week", "1x / week", "Every other week", "Monthly",
  // cleaned only when someone asks (an intake form's "As needed / on request"): no routine weekly time
  "As needed"
];

export const RULES_KEY = "opsmatrix_fusion_rules";

/**
 * Steps added 2026-11-02 for every account, old or new: spot mopping (a corridor's à la carte
 * floor touch-up, not the floor crew's full mop) and surface wiping (a General Clean step). The
 * rates are starting points — ISSA has no single figure for either — and edit like any task.
 */
export const STANDARD_TASKS: TaskRule[] = [
  { id: "spot-mop", label: "Spot Mopping", sqftPerMin: 300, flatMin: 0, autoFor: [], addable: true, builtIn: true },
  { id: "surface-wipe", label: "Surface Wiping", sqftPerMin: 250, flatMin: 0, autoFor: [], addable: true, builtIn: true }
];

function floorRule(id: string): { autoForFloor: FloorKind[]; floorSkipTypes: string[] } {
  const d = FLOOR_TASK_DEFAULTS[id];
  return { autoForFloor: [...d.autoForFloor], floorSkipTypes: [...d.floorSkipTypes] };
}

/** the floor tasks' stock values before ISSA 540 (2026-10-12) — untouched ones move up */
const OLD_FLOOR_TASK_RATES: Record<string, { label: string; sqftPerMin: number }> = {
  "damp-mop": { label: "Mopping", sqftPerMin: 60 },
  vacuum: { label: "Vacuuming", sqftPerMin: 55 }
};

export function defaultRules(): Rules {
  return {
    version: 2,
    general: {
      hardSqftPerMin: 33, carpetSqftPerMin: 40, mopIncluded: true, vacuumIncluded: true,
      minMinutes: 3, productiveMinutes: 420, shiftsPerWeekPerFte: 5,
      // the hospital's General Clean steps, one list for the account (Josh, 2026-11-02)
      includedTasks: [...DEFAULT_INCLUDED_TASKS]
    },
    tasks: [
      // floor-tech work (Max Floor Care owns scheduling these)
      { id: "auto-scrub", label: "Machine Scrubbing", sqftPerMin: 200, flatMin: 0, autoFor: ["corridor", "hallway", "elevator-lobby"], addable: true, floorCare: true, builtIn: true },
      { id: "dust-mop", label: "Dust Mopping", sqftPerMin: 150, flatMin: 0, autoFor: ["corridor", "hallway", "elevator-lobby"], addable: true, floorCare: true, builtIn: true },
      { id: "burnish", label: "Burnishing", sqftPerMin: 100, flatMin: 0, autoFor: [], addable: true, floorCare: true, builtIn: true },
      { id: "machine-sweep", label: "Machine Sweeping", sqftPerMin: 300, flatMin: 0, autoFor: [], addable: true, floorCare: true, builtIn: true },
      { id: "machine-carpet", label: "Machine Carpet Cleaning", sqftPerMin: 180, flatMin: 0, autoFor: [], addable: true, floorCare: true, builtIn: true },
      // everyone-else tasks
      { id: "high-dusting", label: "High Dusting", sqftPerMin: 120, flatMin: 0, autoFor: [], addable: true, builtIn: true },
      { id: "trash-pull", label: "Trash Pull", sqftPerMin: null, flatMin: 2, autoFor: [], addable: true, builtIn: true },
      // mopping/vacuuming/trash are INCLUDED in every type's General Clean by
      // default (ISSA rates cover them); untick one on a type in Scope and it
      // becomes an extra that adds its own time there — on every room of that
      // type whose FLOOR matches (mop: hard floors, vacuum: carpet; corridors
      // and hallways skipped, their floors are the floor crew's). Rates: ISSA
      // 540 (FLOOR_TASK_SOURCES).
      { id: "damp-mop", label: "Mopping", sqftPerMin: 68.67, flatMin: 0, autoFor: [], ...floorRule("damp-mop"), addable: true, builtIn: true },
      { id: "vacuum", label: "Vacuuming", sqftPerMin: 47.62, flatMin: 0, autoFor: [], ...floorRule("vacuum"), addable: true, builtIn: true },
      ...STANDARD_TASKS.map((t) => ({ ...t, autoFor: [] }))
    ],
    // each type's General Clean formula — ISSA midpoints by default (2026-10-12)
    roomTypes: [
      // the approved list (Josh, 2026-12-08), in the workbook's order…
      ...APPROVED_ROOM_TYPES.map((x) =>
        issaType(x.id, x.label, x.frequency, x.cleanability ? { cleanability: x.cleanability } : undefined)),
      // …then the older built-ins it doesn't list: the CAD importer and intake forms still name them
      issaType("emergency-room", "Emergency Room", "7x / week"),
      issaType("hallway", "Hallway", "7x / week"),
      // an elevator lobby is broken out like a corridor (Josh, 2026-12-16): its floor is the floor crew's
      issaType(ELEVATOR_LOBBY_ID, "Elevator Lobby", "7x / week"),
      issaType("utility-room", "Utility Room", "7x / week"),
      // infrastructure: real square footage, but not normal EVS workload
      issaType("data-telecom", "Data / Telecom Room", "1x / week", { cleanability: "non-cleanable" }),
      issaType("shaft", "Shaft", "1x / week", { cleanability: "non-cleanable" }),
      issaType("shell-space", "Shell Space", "1x / week", { cleanability: "non-cleanable" }),
      issaType("roof", "Roof", "1x / week", { cleanability: "non-cleanable" })
    ],
    // Sanitation Route left this list 2026-08-31 — routes are built in the
    // Max Sanitation engine now, not booked as a flat block of hours.
    nonSpaceDefs: [
      // 40 min = the middle of the published 35–45 min terminal-clean range
      { id: "discharge", label: "Discharges", defaultHours: 2, minutes: 40, qualifierIds: ["travel-time"], builtIn: true },
      { id: "day-porter", label: "Day Porter", defaultHours: 8, minutes: 480, qualifierIds: [], builtIn: true },
      // 15 min each — HFM Magazine EVS staffing guidance (Josh, 2026-10-12)
      { id: "cart-setup", label: "Cart Setup", defaultHours: 0.25, minutes: 15, qualifierIds: [], position: "start", builtIn: true },
      { id: "cart-teardown", label: "Cart Teardown", defaultHours: 0.25, minutes: 15, qualifierIds: [], position: "end", builtIn: true }
    ],
    nonSpaceQualifiers: [
      { id: "travel-time", label: "Travel time", minutes: 5, builtIn: true }
    ],
    // each shift's own break and lunch (Josh, 2026-12-08)
    breaks: shiftBreaks(),
    // …and the same times as break schedules, for the client schedule export
    breakSchedules: shiftBreakSchedules(),
    procedure: exampleProcedure(),
    preload: PRELOAD_ID,
    elevatorLobbies: ELEV_LOBBY_STAMP,
    numberedTypes: NUMBERED_TYPES_STAMP
  };
}

/**
 * The break and lunch each shift takes (Josh, 2026-12-08, from the intake he supplied): a 20-minute
 * paid break and a 30-minute unpaid lunch. One table feeds the account's breaks and its break schedules.
 */
const SHIFT_BREAKS: { shift: string; n: number; windows: BreakWindow[] }[] = [
  { shift: "1st Shift", n: 1, windows: [{ kind: "break", start: "09:00", minutes: 20 }, { kind: "lunch", start: "11:00", minutes: 30, unpaid: true }] },
  { shift: "2nd Shift", n: 2, windows: [{ kind: "break", start: "18:00", minutes: 20 }, { kind: "lunch", start: "20:00", minutes: 30, unpaid: true }] },
  { shift: "3rd Shift", n: 3, windows: [{ kind: "break", start: "01:00", minutes: 20 }, { kind: "lunch", start: "03:00", minutes: 30, unpaid: true }] }
];

/** "18:00" → "6:00 PM" (account breaks are written the way a person reads them) */
function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

function shiftBreaks(): BreakRule[] {
  return SHIFT_BREAKS.flatMap(({ shift, n, windows }) => windows.map((w): BreakRule => ({
    id: `shift${n}-${w.kind}`, label: w.kind === "lunch" ? "Lunch" : "Break", minutes: w.minutes,
    start: clock12(w.start), ...(w.unpaid ? { unpaid: true } : {}), shift, builtIn: true
  })));
}

function shiftBreakSchedules(): BreakSchedule[] {
  return SHIFT_BREAKS.map(({ shift, n, windows }) => ({ id: `bs-shift${n}`, label: shift, windows: windows.map((w) => ({ ...w })) }));
}

/** the three breaks every account started with before 2026-12-08 */
const OLD_STOCK_BREAKS = [["break-am", "9:30 AM", 15], ["lunch", "12:30 PM", 30], ["break-pm", "2:00 PM", 15]] as const;

/** stamped on a rulebook once the 2026-12-08 values have been brought in — they are never forced twice */
// ── elevator lobbies ────────────────────────────────────────────────────────

export const ELEVATOR_LOBBY_ID = "elevator-lobby";
export const ELEV_LOBBY_STAMP = "2026-12-16";
const ELEV_LOBBY_LABEL = /^elev(ator)?s?\.?\s+lobb(y|ies)$/i;

/** the account's Elevator Lobby room type: the built-in, or one it made itself under that name */
export function elevatorLobbyType(rules: Rules): RoomTypeRule | undefined {
  return rules.roomTypes.find((rt) => rt.id === ELEVATOR_LOBBY_ID)
    ?? rules.roomTypes.find((rt) => ELEV_LOBBY_LABEL.test(String(rt.label ?? "").trim()));
}

export { isElevatorLobbyName };

/**
 * ELEVATOR LOBBIES ARE BROKEN OUT LIKE CORRIDORS (Josh, 2026-12-16: "no vacuuming or floor stuff
 * should be assigned to a general cleaner — that's broken out in the floor care engine to schedule
 * floor duties"). ONCE per rulebook, for the account's Elevator Lobby type:
 *   • mopping and vacuuming (the floor-tied tasks) skip it — they leave its General Clean and are
 *     never an automatic extra there;
 *   • the floor-care work a Corridor comes with (Machine Scrubbing, Dust Mopping, whatever the
 *     account gives its corridors) comes with it too, for Max Floor Care to schedule;
 *   • a type the account never had (`fresh`) starts as its Corridor stands today — the same
 *     General Clean formula and steps, how often, and the same automatic extras.
 * A type the account already made keeps its own formula and extras; only its floor work moves.
 * After the stamp the type is the account's to change in Scope like any other.
 */
export function breakOutElevatorLobbies(rules: Rules, fresh = false): Rules {
  if (rules.elevatorLobbies === ELEV_LOBBY_STAMP) return rules;
  const lobby = elevatorLobbyType(rules);
  if (lobby) {
    const corridor = rules.roomTypes.find((x) => x.id === "corridor");
    if (fresh && corridor) {
      const f = gcFormula(rules, corridor);
      lobby.method = f.method; lobby.fixedMin = f.fixedMin; lobby.sqftPerHour = f.sqftPerHour; lobby.rateUnit = f.rateUnit;
      if (corridor.issaCategory) lobby.issaCategory = corridor.issaCategory;
      if (Array.isArray(corridor.includedTasks)) lobby.includedTasks = [...corridor.includedTasks]; else delete lobby.includedTasks;
      if (corridor.frequency) lobby.frequency = corridor.frequency;
      if (corridor.fixtureMin !== undefined) lobby.fixtureMin = corridor.fixtureMin;
    }
    const follow = (t: TaskRule) => {
      if (!t.autoFor.includes(lobby.id)) t.autoFor.push(lobby.id);
      const freq = t.frequencyFor?.corridor;
      if (freq && !t.frequencyFor?.[lobby.id]) t.frequencyFor = { ...(t.frequencyFor ?? {}), [lobby.id]: freq };
    };
    for (const t of rules.tasks) {
      if (!Array.isArray(t.autoFor)) t.autoFor = [];
      if (t.floorCare) {
        // the floor crew's work a corridor comes with (the stock pair where the account has no Corridor)
        if (corridor ? t.autoFor.includes("corridor") : t.id === "auto-scrub" || t.id === "dust-mop") follow(t);
      } else if ((t.autoForFloor ?? []).length > 0 || FLOOR_TASK_DEFAULTS[t.id]) {
        // mopping and vacuuming are never the general cleaner's here
        t.floorSkipTypes = [...new Set([...(t.floorSkipTypes ?? []), lobby.id])];
        t.autoFor = t.autoFor.filter((x) => x !== lobby.id);
      } else if (fresh && corridor && t.autoFor.includes("corridor")) {
        follow(t);
      }
    }
    // a floor step whose floor rule the account cleared applies on every floor — it would still sit in this type's General Clean
    const always = rules.tasks.filter((t) => !t.floorCare && FLOOR_TASK_DEFAULTS[t.id] && !(t.autoForFloor ?? []).length).map((t) => t.id);
    const inc = includedTasksFor(rules, lobby.id);
    if (always.some((id) => inc.includes(id))) lobby.includedTasks = inc.filter((id) => !always.includes(id));
    // (an included task is never an automatic extra for that type)
    for (const t of rules.tasks) if (includedTasksFor(rules, lobby.id).includes(t.id)) t.autoFor = t.autoFor.filter((x) => x !== lobby.id);
  }
  rules.elevatorLobbies = ELEV_LOBBY_STAMP;
  return rules;
}

export const NUMBERED_TYPES_STAMP = "2026-12-28";

/**
 * NUMBERED COPIES KEEP WHAT THEY HAD (2026-12-28). Until today a room type that differed from an
 * earlier one only by a number — "Corridor (5x)" listed after "Corridor (7x)" — was READ as the
 * earlier one (see "DIGITS COUNT" below). From today it is read as itself: its own days a week, its
 * own rate. But two things were never the copy's own to begin with, because Scope's Duplicate type
 * did not carry them over, and its rooms only had them through that misreading:
 *   • mopping and vacuuming skip a Corridor / Hallway / Elevator Lobby — the floor is Max Floor Care's;
 *   • the copy's KIND (`kindOf`): a porter round offers corridors, lobbies, restrooms, waiting areas.
 * ONCE per rulebook, each such copy is given both from the type it was read as, so nothing about its
 * rooms changes except what the copy itself says differently. Afterwards it is the account's to change.
 */
export function settleNumberedCopies(rules: Rules): Rules {
  if (rules.numberedTypes === NUMBERED_TYPES_STAMP) return rules;
  const letters = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z]+/g, "");
  // the old lookup: a type's name or id, letters only — the FIRST type in the list that carried it
  const readAs = new Map<string, RoomTypeRule>();
  for (const rt of rules.roomTypes) {
    for (const key of [letters(rt.label), letters(rt.id)]) if (key && !readAs.has(key)) readAs.set(key, rt);
  }
  for (const rt of rules.roomTypes) {
    const was = readAs.get(letters(rt.label));
    if (!was || was === rt) continue;
    if (!rt.kindOf && !rt.builtIn) rt.kindOf = was.kindOf ?? was.id;
    for (const t of rules.tasks) {
      if ((t.floorSkipTypes ?? []).includes(was.id) && !t.floorSkipTypes!.includes(rt.id)) t.floorSkipTypes = [...t.floorSkipTypes!, rt.id];
    }
  }
  rules.numberedTypes = NUMBERED_TYPES_STAMP;
  return rules;
}

/**
 * What Scope's Duplicate type hands a copy besides the type's own settings: the original's automatic
 * tasks, its place among the floors the cleaner does not do, and its kind.
 */
export function linkCopiedType(rules: Rules, sourceId: string, copy: RoomTypeRule): void {
  const src = rules.roomTypes.find((rt) => rt.id === sourceId);
  copy.kindOf = src?.kindOf ?? sourceId;
  for (const t of rules.tasks) {
    if ((t.autoFor ?? []).includes(sourceId) && !t.autoFor.includes(copy.id)) t.autoFor = [...t.autoFor, copy.id];
    if ((t.floorSkipTypes ?? []).includes(sourceId) && !t.floorSkipTypes!.includes(copy.id)) t.floorSkipTypes = [...t.floorSkipTypes!, copy.id];
  }
}

export const PRELOAD_ID = "2026-12-08";

/**
 * Bring a rulebook saved before 2026-12-08 up to the preloaded break times, ONCE: breaks nobody
 * touched become each shift's break and lunch (changed ones are the account's own and stay), and
 * the three shift break schedules join whatever the account has. Room types need nothing here —
 * loadRules adds every built-in the account lacks.
 */
export function applyPreload(rules: Rules): Rules {
  if (rules.preload === PRELOAD_ID) return rules;
  const cur = rules.breaks ?? [];
  const untouched = cur.length === OLD_STOCK_BREAKS.length && OLD_STOCK_BREAKS.every(([id, start, minutes]) =>
    cur.some((b) => b.id === id && b.start === start && Number(b.minutes) === minutes && !b.unpaid && !b.shift));
  if (untouched) rules.breaks = shiftBreaks();
  const label = (s: string) => s.trim().toLowerCase();
  const have = rules.breakSchedules ?? [];
  rules.breakSchedules = [
    ...have,
    ...shiftBreakSchedules().filter((bs) => !have.some((x) => x.id === bs.id || label(x.label) === label(bs.label)))
  ];
  rules.preload = PRELOAD_ID;
  return rules;
}

/** ids of built-ins the account deliberately deleted — stamped by saveRules
 *  so loadRules doesn't resurrect them on the next visit */
interface DeletedBuiltIns {
  tasks?: string[]; roomTypes?: string[]; nonSpaceDefs?: string[]; nonSpaceQualifiers?: string[];
}

export function loadRules(opts?: { /** the rulebook as it read BEFORE elevator lobbies were broken out — to tell which rooms were following it */ beforeElevatorLobbies?: boolean }): Rules {
  try {
    const raw = localStorage.getItem(RULES_KEY);
    if (!raw) return defaultRules();
    const parsed = JSON.parse(raw);
    const def = defaultRules();
    const gone: DeletedBuiltIns = (parsed.deletedBuiltIns && typeof parsed.deletedBuiltIns === "object")
      ? parsed.deletedBuiltIns : {};
    // merge: keep user edits, guarantee every built-in exists — EXCEPT the
    // ones the account deleted on purpose (the tombstones saveRules stamps)
    const rules: Rules = {
      version: Number(parsed.version) || 1,
      // the account's General Clean list is never pre-filled from the defaults: a saved rulebook
      // without one gets it worked out from its room types in migrateRules
      general: { ...def.general, includedTasks: undefined, ...(parsed.general ?? {}) },
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : def.tasks,
      roomTypes: Array.isArray(parsed.roomTypes) ? parsed.roomTypes : def.roomTypes,
      nonSpaceDefs: def.nonSpaceDefs,
      nonSpaceQualifiers: Array.isArray(parsed.nonSpaceQualifiers) ? parsed.nonSpaceQualifiers : def.nonSpaceQualifiers,
      // an account that predates break setup keeps the standard ones
      breaks: Array.isArray(parsed.breaks) ? parsed.breaks : def.breaks,
      // a saved EMPTY list means the account deleted them all — only a
      // missing field (pre-feature account) gets the starter
      breakSchedules: Array.isArray(parsed.breakSchedules) ? parsed.breakSchedules : def.breakSchedules,
      // accounts saved before the procedure existed start on the example
      procedure: parsed.procedure && Array.isArray(parsed.procedure.steps)
        ? { show: parsed.procedure.show !== false, example: parsed.procedure.example === true, steps: parsed.procedure.steps }
        : def.procedure,
      ...(parsed.intake && typeof parsed.intake === "object" ? { intake: parsed.intake } : {}),
      ...(typeof parsed.preload === "string" ? { preload: parsed.preload } : {}),
      ...(typeof parsed.elevatorLobbies === "string" ? { elevatorLobbies: parsed.elevatorLobbies } : {}),
      ...(typeof parsed.numberedTypes === "string" ? { numberedTypes: parsed.numberedTypes } : {})
    };
    rules.nonSpaceDefs = Array.isArray(parsed.nonSpaceDefs) ? parsed.nonSpaceDefs : def.nonSpaceDefs;
    // Sanitation Route retired 2026-08-31: the Max Sanitation engine builds
    // routes now. The stock def goes away; a renamed/custom one stays.
    rules.nonSpaceDefs = rules.nonSpaceDefs.filter(
      (x: NonSpaceDef) => !(x.id === "sanitation-route" && x.builtIn && x.label === "Sanitation Route"));
    const OLD_TASK_LABELS: Record<string, string> = { "auto-scrub": "Auto Scrub", "dust-mop": "Dust Mop" };
    for (const t of def.tasks) {
      const saved = rules.tasks.find((x: TaskRule) => x.id === t.id);
      if (!saved) {
        if (!gone.tasks?.includes(t.id)) rules.tasks.push(t);
        continue;
      }
      // floor-care membership is structural, not a per-account edit
      if (t.floorCare) saved.floorCare = true;
      // floor tasks saved before the floor trigger existed get the stock
      // floor rule (an account that cleared it saved [] and keeps that), and
      // an untouched stock rate moves to the ISSA 540 one
      if (FLOOR_TASK_DEFAULTS[t.id]) {
        const rule = floorRule(t.id);
        if (!Array.isArray(saved.autoForFloor)) saved.autoForFloor = rule.autoForFloor;
        if (!Array.isArray(saved.floorSkipTypes)) saved.floorSkipTypes = rule.floorSkipTypes;
        const old = OLD_FLOOR_TASK_RATES[t.id];
        if (saved.label === old.label && Number(saved.sqftPerMin) === old.sqftPerMin) saved.sqftPerMin = t.sqftPerMin;
      }
      // accounts saved before the rename keep custom labels, but the old
      // DEFAULT labels move to the new defaults ("Dust Mop" → "Dust Mopping")
      if (saved.label === OLD_TASK_LABELS[t.id]) saved.label = t.label;
    }
    // an account that already made its own "Elevator Lobby" keeps it — the built-in would be a second one by the same name
    let freshLobby = false;
    for (const rt of def.roomTypes) {
      if (rt.id === ELEVATOR_LOBBY_ID && elevatorLobbyType(rules)) continue;
      if (!rules.roomTypes.some((x: RoomTypeRule) => x.id === rt.id) && !gone.roomTypes?.includes(rt.id)) {
        rules.roomTypes.push(rt);
        if (rt.id === ELEVATOR_LOBBY_ID) freshLobby = true;
      }
    }
    for (const rt of rules.roomTypes) {
      if (!rt.frequency) rt.frequency = def.roomTypes.find((x) => x.id === rt.id)?.frequency ?? "7x / week";
      // the approved list renamed a few built-ins ("Laboratory" → "Lab Room"): a label nobody
      // changed moves to the approved wording, unless the account already has a type by that name
      const approved = approvedType(rt.id);
      if (approved?.was && rt.label === approved.was &&
        !rules.roomTypes.some((x: RoomTypeRule) => x !== rt && x.label === approved.label)) {
        rt.label = approved.label;
      }
    }
    for (const ns of def.nonSpaceDefs) {
      if (!rules.nonSpaceDefs.some((x: NonSpaceDef) => x.id === ns.id) && !gone.nonSpaceDefs?.includes(ns.id)) {
        rules.nonSpaceDefs.push(ns);
      }
    }
    for (const q of def.nonSpaceQualifiers) {
      if (!rules.nonSpaceQualifiers.some((x: NonSpaceQualifier) => x.id === q.id) && !gone.nonSpaceQualifiers?.includes(q.id)) {
        rules.nonSpaceQualifiers.push(q);
      }
    }
    // per-occurrence migration: defs saved before minutes existed derive it
    // from their hours block (their built-in default when they still match)
    for (const ns of rules.nonSpaceDefs) {
      if (!(Number(ns.minutes) > 0)) {
        ns.minutes = def.nonSpaceDefs.find((x) => x.id === ns.id)?.minutes
          ?? (Math.round((Number(ns.defaultHours) || 0) * 60) || 30);
      }
      if (!Array.isArray(ns.qualifierIds)) {
        ns.qualifierIds = def.nonSpaceDefs.find((x) => x.id === ns.id)?.qualifierIds ?? [];
      }
      // cart setup/teardown saved before positions existed take the built-in's
      if (!ns.position) {
        const pos = def.nonSpaceDefs.find((x) => x.id === ns.id)?.position;
        if (pos) ns.position = pos;
      }
    }
    // the 2026-10-12 General Clean model: per-type formulas + included tasks; then the 2026-12-08 values
    const ready = applyPreload(migrateRules(rules));
    return opts?.beforeElevatorLobbies ? ready : settleNumberedCopies(breakOutElevatorLobbies(ready, freshLobby));
  } catch {
    return defaultRules();
  }
}

export function saveRules(rules: Rules) {
  // stamp the tombstones: built-ins missing from the lists were DELETED by
  // the account, and must not come back on the next load
  const def = defaultRules();
  const missing = (defs: { id: string }[], cur: { id: string }[]) =>
    defs.filter((d) => !cur.some((c) => c.id === d.id)).map((d) => d.id);
  const stamped = {
    ...rules,
    deletedBuiltIns: {
      tasks: missing(def.tasks, rules.tasks),
      roomTypes: missing(def.roomTypes, rules.roomTypes),
      nonSpaceDefs: missing(def.nonSpaceDefs, rules.nonSpaceDefs),
      nonSpaceQualifiers: missing(def.nonSpaceQualifiers, rules.nonSpaceQualifiers ?? [])
    }
  };
  localStorage.setItem(RULES_KEY, JSON.stringify(stamped));
}

/**
 * Minutes a schedule spends on `count` occurrences of a non-space task:
 * count × (the task's own minutes + every attached qualifier's minutes).
 * Five discharges at 40 min with 5-min travel = 5 × 45 = 225.
 */
export function nonSpaceOccurrenceMinutes(rules: Rules, def: NonSpaceDef): number {
  const qual = (def.qualifierIds ?? [])
    .map((id) => rules.nonSpaceQualifiers.find((q) => q.id === id)?.minutes ?? 0)
    .reduce((s, m) => s + m, 0);
  return (Number(def.minutes) || 0) + qual;
}

// ── THE ROOM-TYPE LOOKUP, FAST (2026-12-16) ─────────────────────────────────
// Every minute the app shows goes through "which room type is this label?". It used to compare the
// label against every room type with a regex each time — and several callers did that INSIDE a
// search over the room types, so one room cost thousands of regex runs. With 71 approved types
// and schedules on screen that froze the iPads (a tap took seconds). Now: the clean-up of a
// string is remembered, and each rulebook's types are indexed once. The index is checked against
// the live list on every use (same ids and labels, in order — a pointer check per type), so a
// type renamed or added IN PLACE is seen at once.
//
// DIGITS COUNT (2026-12-28). The clean-up used to keep letters only, so "Exam Room (5x)" and
// "Exam Room (7x)" were ONE key and every room of the second-listed type was read as the first:
// its days a week, its rate, its tasks — on the schedules' day plans, in the workload, and in the
// Agent Console, which answered "already so" when asked to change one into the other. Now the key
// keeps letters AND digits. A label whose digits are only decoration ("Office 2") still finds a
// type that has no digit in its own name (`loose`); it never finds a different numbered version.
// And a type's NAME wins over another type's id: a type called "Exam Room" is found before a
// renamed built-in whose id is still exam-room.
const NORM = new Map<string, string>();
function normKey(v: unknown): string {
  const s = typeof v === "string" ? v : String(v ?? "");
  let k = NORM.get(s);
  if (k === undefined) {
    k = s.toLowerCase().replace(/[^a-z0-9]+/g, "");
    if (NORM.size > 4000) NORM.clear();
    NORM.set(s, k);
  }
  return k;
}
const HAS_DIGIT = /[0-9]/;
/** a key with its digits taken out — the old, looser reading, for legacy wording only */
function lettersOf(key: string): string {
  return HAS_DIGIT.test(key) ? key.replace(/[0-9]+/g, "") : key;
}
interface TypeIndex {
  labels: unknown[]; ids: unknown[];
  /** cleaned label → the first type called that; then cleaned id → the first type with that id */
  first: Map<string, string>;
  /** letters-only key → the first type whose own name (or id) has no digit in it */
  loose: Map<string, string>;
  at: Map<string, number>;
  forgiving: Map<string, string>;
  strict: Map<string, string | null>;
  /** every type's cleaned LABEL (not its id) */
  labelKeys: Set<string>;
}
const TYPE_INDEX = new WeakMap<object, TypeIndex>();
function typeIndex(rules: Rules): TypeIndex {
  const list = rules.roomTypes;
  const had = TYPE_INDEX.get(list);
  if (had && had.labels.length === list.length) {
    let same = true;
    for (let i = 0; i < list.length; i++) {
      if (list[i].label !== had.labels[i] || list[i].id !== had.ids[i]) { same = false; break; }
    }
    if (same) return had;
  }
  const ix: TypeIndex = { labels: [], ids: [], first: new Map(), loose: new Map(), at: new Map(), forgiving: new Map(), strict: new Map(), labelKeys: new Set() };
  list.forEach((rt, i) => {
    ix.labels.push(rt.label); ix.ids.push(rt.id);
    if (!ix.at.has(rt.id)) ix.at.set(rt.id, i);
    const key = normKey(rt.label);
    ix.labelKeys.add(key);
    if (!ix.first.has(key)) ix.first.set(key, rt.id);
  });
  // names first, ids second: a room is saved under its type's NAME
  for (const rt of list) {
    const key = normKey(rt.id);
    if (!ix.first.has(key)) ix.first.set(key, rt.id);
  }
  // the looser reading only ever lands on a type whose own NAME has no digit in it
  for (const rt of list) {
    if (HAS_DIGIT.test(normKey(rt.label))) continue;
    for (const key of [normKey(rt.label), normKey(rt.id)]) {
      if (!HAS_DIGIT.test(key) && ix.first.get(key) === rt.id && !ix.loose.has(key)) ix.loose.set(key, rt.id);
    }
  }
  TYPE_INDEX.set(list, ix);
  return ix;
}
/** the type a cleaned label names: exactly, or — when the label has digits no type carries — a type with no digit in its name */
function typeForKey(ix: TypeIndex, key: string): string | undefined {
  const id = ix.first.get(key);
  if (id !== undefined || !HAS_DIGIT.test(key)) return id;
  return ix.loose.get(lettersOf(key));
}
/** the rulebook's type with this id (the first, as `roomTypes.find` gives) — without walking the list */
export function roomTypeById(rules: Rules, id: string | null | undefined): RoomTypeRule | undefined {
  if (id === null || id === undefined) return undefined;
  const i = typeIndex(rules).at.get(id);
  return i === undefined ? undefined : rules.roomTypes[i];
}
/** the rulebook's type a room's label means (forgiving: an unknown label prices as Office) */
export function roomTypeOf(rules: Rules, label: string | undefined): RoomTypeRule | undefined {
  return roomTypeById(rules, typeIdFromLabel(rules, label ?? ""));
}

export function typeIdFromLabel(rules: Rules, label: string): string {
  const ix = typeIndex(rules);
  const key = normKey(label);
  const known = ix.forgiving.get(key);
  if (known !== undefined) return known;
  let id = typeForKey(ix, key);
  if (id === undefined) {
    // legacy classic labels → our ids
    const m: Record<string, string> = {
      orroom: "operating-room", utilityroom: "utility-room", storage: "storage", other: "office",
      erroom: "emergency-room"
    };
    const old = lettersOf(key);
    id = oldLabelType(rules, old) ?? m[old] ?? legacyNewType(rules, old) ?? "office";
  }
  ix.forgiving.set(key, id);
  return id;
}

/**
 * A built-in's label from before the approved list ("Laboratory", "Clean Supply / Med Room") →
 * its id, while the account still has that type — so a room saved under the old wording stays
 * the same type. An account type that carries the wording itself wins (matched before this).
 */
const OLD_LABEL = new Map(APPROVED_ROOM_TYPES.filter((x) => x.was)
  .map((x) => [x.was!.toLowerCase().replace(/[^a-z]+/g, ""), x.id]));
function oldLabelType(rules: Rules, key: string): string | undefined {
  const id = OLD_LABEL.get(key);
  return id && rules.roomTypes.some((rt) => rt.id === id) ? id : undefined;
}

/**
 * Legacy labels that have a dedicated built-in type since 2026-10-12 — used
 * only while the account has that type (deleted it → the old stand-in).
 */
const LEGACY_NEW_TYPES: Record<string, [string, string]> = {
  nursesstation: ["nurses-station", "office"],
  breakroom: ["break-room", "lounge"],
  conferenceroom: ["conference-room", "office"]
};
function legacyNewType(rules: Rules, key: string): string | undefined {
  const pair = LEGACY_NEW_TYPES[key];
  if (!pair) return undefined;
  return rules.roomTypes.some((rt) => rt.id === pair[0]) ? pair[0] : pair[1];
}

/**
 * A room saved under a built-in's old wording ("Laboratory") → the label that type carries now
 * ("Lab Room"); null when the label is current, unknown, or the account has its own type by that name.
 */
export function renamedTypeLabel(rules: Rules, label: string | undefined): string | null {
  const raw = String(label ?? "").trim();
  if (!raw) return null;
  const key = normKey(raw);
  if (typeIndex(rules).labelKeys.has(key)) return null;
  const id = oldLabelType(rules, lettersOf(key));
  const rt = id ? roomTypeById(rules, id) : undefined;
  return rt && rt.label !== raw ? rt.label : null;
}

export function isCarpet(floorType: string | undefined): boolean {
  return /carpet/i.test(floorType ?? "");
}

/**
 * Like typeIdFromLabel, but honest about failure: null when the label maps to
 * nothing, instead of quietly falling back to Office. Validation and
 * cleanability decisions need the truth; pricing keeps the forgiving version.
 */
export function typeIdFromLabelStrict(rules: Rules, label: string | undefined): string | null {
  const raw = String(label ?? "").trim();
  if (!raw) return null;
  const ix = typeIndex(rules);
  const key = normKey(raw);
  const known = ix.strict.get(key);
  if (known !== undefined) return known;
  let id: string | null | undefined = typeForKey(ix, key);
  if (id === undefined) {
    const m: Record<string, string> = {
      orroom: "operating-room", utilityroom: "utility-room", storage: "storage",
      erroom: "emergency-room", isolationroom: "patient-room"
    };
    const old = lettersOf(key);
    id = oldLabelType(rules, old) ?? m[old] ?? legacyNewType(rules, old) ?? null;
  }
  ix.strict.set(key, id);
  return id;
}

/** "7x / week" → 7, "Every other week" → 0.5, "Monthly" → 12/52, "As needed" → 0. */
export function freqPerWeek(frequency: string | undefined): number {
  const f = String(frequency ?? "").trim().toLowerCase();
  const m = f.match(/^(\d+(?:\.\d+)?)\s*x/);
  if (m) return Number(m[1]);
  if (/every other week/.test(f)) return 0.5;
  if (/month/.test(f)) return 12 / 52;
  if (/as needed|on request/.test(f)) return 0;
  return 7; // unset frequency reads as daily, matching the built-in defaults
}

/** how often a task is done in rooms of a type, when that isn't with every clean */
export function taskFrequency(t: TaskRule, typeId: string | null | undefined): string | undefined {
  return (typeId ? t.frequencyFor?.[typeId] : undefined) || t.frequency || undefined;
}

export type Cleanability = "Cleanable" | "Non-cleanable" | "Needs review";

export interface CleanableSpaceLike extends SpaceLike {
  /** manual override set in Space Validation; wins over the room type */
  cleanability?: string;
}

/**
 * Does this room count toward normal EVS workload?
 * Manual override → room type's cleanability → "Needs review" when the room
 * type is missing or maps to nothing we know. Unresolved rooms are NEVER
 * silently counted as cleanable.
 */
export function spaceCleanability(rules: Rules, space: CleanableSpaceLike): Cleanability {
  const o = String(space.cleanability ?? "").toLowerCase();
  if (o === "cleanable") return "Cleanable";
  if (o === "non-cleanable" || o === "noncleanable") return "Non-cleanable";
  if (o === "needs review" || o === "review") return "Needs review";
  const tid = typeIdFromLabelStrict(rules, space.roomType);
  if (!tid) return "Needs review";
  const rt = rules.roomTypes.find((x) => x.id === tid);
  if (!rt) return "Needs review";
  return rt.cleanability === "non-cleanable" ? "Non-cleanable" : "Cleanable";
}

/**
 * One room's weekly EVS workload minutes: the SAME per-visit formula every
 * other screen uses (computeMinutes) × the room type's cleaning frequency.
 * null = cannot be calculated yet (no usable square footage, or the room
 * still needs classification) — callers must report that, not hide it.
 * Non-cleanable rooms are a real 0, not an unknown.
 */
export function weeklyMinutes(rules: Rules, space: CleanableSpaceLike): number | null {
  const clean = spaceCleanability(rules, space);
  if (clean === "Non-cleanable") return 0;
  if (clean === "Needs review") return null;
  if (!(Number(space.squareFeet) > 0)) return null;
  const per = computeMinutes(rules, space).total;
  const tid = typeIdFromLabelStrict(rules, space.roomType);
  const rt = rules.roomTypes.find((x) => x.id === tid);
  const visits = freqPerWeek(rt?.frequency);
  // a task done on its own days (an intake's floor care) counts at its own frequency
  const own: { minutes: number; perWeek: number }[] = [];
  const included = rt ? includedTasksFor(rules, rt.id) : [];
  for (const id of requiredTasks(rules, space)) {
    if (included.includes(id)) continue;
    const t = rules.tasks.find((x) => x.id === id);
    const f = t ? taskFrequency(t, rt?.id) : undefined;
    if (!t || !f) continue;
    const sqft = Number(space.squareFeet) || 0;
    own.push({ minutes: taskVisitMinutes(t, sqft) * taskVisits(t), perWeek: freqPerWeek(f) });
  }
  if (!own.length) return per * visits;
  const rest = Math.max(0, per - own.reduce((s, x) => s + x.minutes, 0));
  return rest * visits + own.reduce((s, x) => s + x.minutes * x.perWeek, 0);
}

/**
 * Estimated FTE for a weekly workload. The original OpsMatrix staffing
 * engine's algorithm — workload minutes ÷ productive minutes — carried to a
 * week: one FTE supplies (productive minutes per shift × shifts per week).
 */
export function estimatedFte(weeklyMin: number, rules: Rules): number {
  const perWeek = Math.max(1, rules.general.productiveMinutes * rules.general.shiftsPerWeekPerFte);
  return weeklyMin / perWeek;
}

export interface MinuteLine { label: string; minutes: number; }

export interface SpaceLike {
  squareFeet?: number;
  roomType?: string;
  floorType?: string;
  /** sinks, toilets and the like — each adds the room type's minutes per fixture (fixtureLine) */
  fixtureCount?: number;
  /** tasks this SPACE requires (general clean is always implicit) */
  spaceTasks?: string[];
  /** legacy field name, migrated on read */
  fusionTasks?: string[];
  /** floor-care tasks the manager marked "does not need" for this room */
  fcNotNeeded?: string[];
  /** General Clean steps switched off in THIS room (Josh, 2026-11-02: "take things away and put them back") */
  stepsOff?: string[];
}

/**
 * The extra tasks a room needs — what gets priced, scheduled and reported
 * uncovered. A task the room type's General Clean already includes is not
 * one of them, even if the room still lists it (see includedConflicts).
 */
export function requiredTasks(rules: Rules, space: SpaceLike): string[] {
  const typeId = typeIdFromLabel(rules, space.roomType ?? "");
  const included = includedTasksFor(rules, typeId);
  return rawSpaceTasks(rules, space).filter((id) => !included.includes(id));
}

/** the room's task list exactly as stored (the editors' view) */
export function rawSpaceTasks(rules: Rules, space: SpaceLike): string[] {
  const explicit = space.spaceTasks ?? space.fusionTasks;
  if (Array.isArray(explicit)) return explicit;
  return autoTasksForSpace(rules, space);
}

/** tasks a room lists that its type's General Clean already covers — flag these */
export function includedConflicts(rules: Rules, space: SpaceLike): string[] {
  const included = includedTasksFor(rules, typeIdFromLabel(rules, space.roomType ?? ""));
  return rawSpaceTasks(rules, space).filter((id) => included.includes(id));
}

/** is this task the floor crew's (scheduled ONLY in Max Floor Care)? */
export function isFloorCareTask(rules: Rules, taskId: string): boolean {
  return Boolean(rules.tasks.find((t) => t.id === taskId)?.floorCare);
}

/** is this task done on a round (start of shift, a set time, end of day), not with the room's own clean? */
export function isRoundTask(rules: Rules, taskId: string): boolean {
  return taskRounds(rules.tasks.find((t) => t.id === taskId)).length > 0;
}
/** the older name: the end-of-day round was the first round there was */
export const isEndOfDayTask = isRoundTask;

/**
 * The room types whose General Clean already covers this task as one of its steps. In a room of
 * those types the task is part of the clean — it adds nothing of its own and is NOT put on a round —
 * so Scope says so when a rounds task is one (the fix is a task of its own for the round).
 */
export function roundStepTypes(rules: Rules, taskId: string): string[] {
  if (!isRoundTask(rules, taskId)) return [];
  return rules.roomTypes.filter((rt) => includedTasksFor(rules, rt.id).includes(taskId)).map((rt) => rt.label);
}

/**
 * One schedule's tasks in one room, split by WHEN they happen: `now` with the room's own stop,
 * `later` on a round — a separate visit (or several). Order is kept either side.
 */
export function splitRounds(rules: Rules, taskIds: string[]): { now: string[]; later: string[] } {
  const later = taskIds.filter((id) => isRoundTask(rules, id));
  return { now: taskIds.filter((id) => !later.includes(id)), later };
}
/** the older name */
export const splitEndOfDay = splitRounds;

/**
 * A room's required tasks split by WHO schedules them (Josh's rule,
 * 2026-08-28: floor-care work — machine scrubbing, dust mopping, burnishing,
 * machine sweeping, machine carpet cleaning, and anything a manager flags as
 * floor care in Scope — can never be put on a schedule in Max Schedules;
 * it belongs to Max Floor Care exclusively).
 */
export function splitRequiredTasks(rules: Rules, space: SpaceLike): { cleaning: string[]; floorCare: string[] } {
  const req = requiredTasks(rules, space);
  return {
    cleaning: req.filter((id) => !isFloorCareTask(rules, id)),
    floorCare: req.filter((id) => isFloorCareTask(rules, id))
  };
}

// ── fixtures ────────────────────────────────────────────────────────────────

/** minutes one fixture adds in a restroom, and in a room of any other type — the standard a type starts on */
export const FIXTURE_MIN_RESTROOM = 3;
export const FIXTURE_MIN_OTHER = 1;

const RESTROOM_TYPE_IDS = new Set(["restroom", "patient-room-restroom", "shower-room"]);
const RESTROOM_WORDS = /rest\s*room|bath\s*room|wash\s*room|toilet|lavator|shower/i;

/**
 * Is this a restroom type? The built-in ones by id (so a renamed one still is), and any type the
 * account made whose name says so ("Public Restroom", "Staff Bathroom"). Only decides where a
 * type's minutes per fixture START — the number itself is the type's own, set in Scope.
 */
export function isRestroomType(rt: { id?: string; label?: string; kindOf?: string } | undefined, label?: string): boolean {
  if (rt?.id && RESTROOM_TYPE_IDS.has(rt.id)) return true;
  if (rt?.kindOf && RESTROOM_TYPE_IDS.has(rt.kindOf)) return true;
  return RESTROOM_WORDS.test(String(rt?.label ?? label ?? ""));
}

/** the standard minutes per fixture for a type: 3 on a restroom type, 1 on every other */
export function fixtureMinStandard(rt: { id?: string; label?: string; kindOf?: string } | undefined, label?: string): number {
  return isRestroomType(rt, label) ? FIXTURE_MIN_RESTROOM : FIXTURE_MIN_OTHER;
}

/** minutes each fixture adds in a room of this type: the type's own number, else the standard */
export function fixtureMinFor(rt: RoomTypeRule | undefined, label?: string): number {
  const own = rt?.fixtureMin;
  if (own !== undefined && own !== null && Number.isFinite(Number(own)) && Number(own) >= 0) return Number(own);
  return fixtureMinStandard(rt, label);
}

/** a room's whole-number fixture count (0 when none, blank or nonsense) */
export function fixtureCountOf(space: { fixtureCount?: unknown }): number {
  const n = Math.round(Number(space.fixtureCount));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * The time a room's fixtures add: its count × its type's minutes per fixture. Its own line, on top
 * of the General Clean — it never changes the General Clean's steps or their shares, and it goes
 * wherever the room's clean goes (the schedule that has the room, not one that only took a task).
 */
export function fixtureLine(rules: Rules, space: SpaceLike): MinuteLine | null {
  const n = fixtureCountOf(space);
  if (!n) return null;
  const each = fixtureMinFor(roomTypeOf(rules, space.roomType), space.roomType);
  if (!(each > 0)) return null;
  return { label: `Fixtures — ${n} × ${fmtNum(each)} min each`, minutes: n * each };
}

export interface MinuteOptions {
  /** compute only these extra tasks (default: the space's required tasks) */
  tasks?: string[];
  /** include the general-clean base + room-type qualifier (default true) */
  includeBase?: boolean;
  /** price ONE visit: a task on several rounds counts once, not once per round (a single round's stop) */
  perVisit?: boolean;
}

/**
 * The formula for one space, as visible line items.
 * With options it prices a SUBSET — e.g. what one schedule covers in a room.
 */
export function computeMinutes(
  rules: Rules,
  space: SpaceLike,
  opts?: MinuteOptions
): { lines: MinuteLine[]; total: number } {
  const sqft = Number(space.squareFeet) || 0;
  const includeBase = opts?.includeBase !== false;
  const lines: MinuteLine[] = [];
  const typeId = typeIdFromLabel(rules, space.roomType ?? "");
  const rt = rules.roomTypes.find((x) => x.id === typeId);

  if (includeBase && hasGeneralClean(rules, space)) {
    // the General Clean, divided up: the baseline (the rest of the standard clean) and each step the
    // room does, at its share — all on, they add up to the type's own formula; a step off comes off
    const b = gcBreakdown(rules, space);
    if (!b.steps.length) {
      // nothing to divide: the one worked line, as before
      lines.push({ label: "General Clean — " + b.fullText, minutes: b.baseline });
    } else if (b.baseline > 0) {
      lines.push({
        label: `General Clean baseline — ${b.fullText}, minus its steps below = ${fmtNum(b.baseline)} min`,
        minutes: b.baseline
      });
    }
    for (const s of b.steps) {
      if (!s.on) continue;
      lines.push({ label: `${s.label} — part of General Clean · ${s.rateText}${b.scaled ? " · fitted into the ISSA time" : ""}`, minutes: s.minutes });
    }
  }
  // the room's fixtures, on top (2026-12-16): they ride with the room's clean, whatever its formula
  if (includeBase) {
    const fx = fixtureLine(rules, space);
    if (fx) lines.push(fx);
  }
  // extras on their own lines; anything the type's General Clean already
  // includes adds nothing (requiredTasks drops it; a subset passed in is
  // filtered the same way)
  const included = rt ? includedTasksFor(rules, rt.id) : [];
  const taskIds = (opts?.tasks ?? requiredTasks(rules, space)).filter((id) => !included.includes(id));
  for (const tid of taskIds) {
    const t = rules.tasks.find((x) => x.id === tid);
    if (!t) continue;
    // a task on rounds is done once per round: each is its own visit and counts its minutes again
    const visits = opts?.perVisit ? 1 : taskVisits(t);
    const m = taskVisitMinutes(t, sqft) * visits;
    lines.push({
      label: t.label + (t.sqftPerMin ? ` — 1 min per ${t.sqftPerMin} sq ft` : ` — ${t.flatMin} min`) + (visits > 1 ? ` × ${visits} rounds a day` : ""),
      minutes: m
    });
  }
  const raw = lines.reduce((s, l) => s + l.minutes, 0);
  return { lines, total: Math.round(raw) };
}

/**
 * The room's General Clean, worked: "Office: 152 sq ft ÷ 4,250 sq ft/hr =
 * 2.1 min". A room whose type is gone prices as ISSA General office.
 */
export function generalCleanLine(rules: Rules, space: SpaceLike): { text: string; minutes: number } {
  // the whole worked out, then any step this room has switched off taken away
  const b = gcBreakdown(rules, space);
  const off = b.steps.filter((s) => !s.on);
  const text = off.length
    ? `${b.fullText} − ${off.map((s) => `${s.label} ${fmtNum(s.minutes)}`).join(" − ")} = ${fmtNum(b.minutes)} min`
    : b.fullText;
  return { text, minutes: b.minutes };
}

/**
 * The extras a room gets automatically: the ones Scope gives its room type,
 * plus the ones its FLOOR type triggers (an unset or omitted floor reads as
 * hard floor, see floorKind). Never one its General Clean already includes.
 */
export function autoTasksFor(rules: Rules, typeId: string, floorType?: string): string[] {
  const included = includedTasksFor(rules, typeId);
  return rules.tasks.filter((t) => ((t.autoFor ?? []).includes(typeId) || floorTriggers(rules, t, typeId, floorType))
    && !included.includes(t.id)).map((t) => t.id);
}

/** autoTasksFor for a room as it stands: its type and its floor */
export function autoTasksForSpace(rules: Rules, space: SpaceLike): string[] {
  return autoTasksFor(rules, typeIdFromLabel(rules, space.roomType ?? ""), space.floorType);
}

/** does this room's floor give it task t? (cleanable types not on the task's skip list) */
function floorTriggers(rules: Rules, t: TaskRule, typeId: string, floorType: string | undefined): boolean {
  const kind = floorKind(floorType);
  if (!(t.autoForFloor ?? []).includes(kind)) return false;
  if ((t.floorSkipTypes ?? []).includes(typeId)) return false;
  return rules.roomTypes.find((x) => x.id === typeId)?.cleanability !== "non-cleanable";
}

/**
 * A room's task list after its floor type changes to nextFloorType: the
 * automatic tasks the OLD floor gave it come off, the ones the NEW floor
 * gives it go on (carpet → hard floor: Vacuuming out, Mopping in). Every
 * other entry — manual adds, and manual removals the change doesn't touch —
 * stays exactly as it was, so nothing duplicates and nothing a manager took
 * off comes back unless the floor itself now calls for something new.
 */
export function tasksAfterFloorChange(rules: Rules, space: SpaceLike, nextFloorType: string | undefined): string[] {
  const typeId = typeIdFromLabel(rules, space.roomType ?? "");
  const before = autoTasksFor(rules, typeId, space.floorType);
  const after = autoTasksFor(rules, typeId, nextFloorType);
  const out = rawSpaceTasks(rules, space).filter((id) => !before.includes(id) || after.includes(id));
  for (const id of after) if (!before.includes(id) && !out.includes(id)) out.push(id);
  return out;
}

// ── our-vocab ↔ classic-vocab bridges (schedules store classic-friendly ids) ──
const TO_CLASSIC: Record<string, string> = {
  "auto-scrub": "floor-scrub", "dust-mop": "dust-mop", "high-dusting": "high-dusting",
  "burnish": "burnish", "trash-pull": "trash-pull"
};
const FROM_CLASSIC: Record<string, string> = {
  "floor-scrub": "auto-scrub", "dust-mop": "dust-mop", "high-dusting": "high-dusting",
  "burnish": "burnish", "trash-pull": "trash-pull"
};

/**
 * roomTasks entry for a schedule covering `ourTaskIds` in a room.
 * "general" in the list marks primary coverage (base clean included).
 */
export function toClassicRoomTasks(space: SpaceLike, ourTaskIds: string[], primary: boolean): string[] {
  const out: string[] = [];
  if (primary) {
    out.push("general-cleaning", isCarpet(space.floorType) ? "vacuuming" : "wet-mop");
  }
  for (const t of ourTaskIds) {
    const c = TO_CLASSIC[t] ?? t;
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

export function fromClassicRoomTasks(ids: string[] | undefined): { primary: boolean; tasks: string[] } {
  const list = ids ?? [];
  const primary = list.includes("general-cleaning");
  const tasks: string[] = [];
  for (const id of list) {
    if (["general-cleaning", "wet-mop", "vacuuming"].includes(id)) continue;
    const ours = FROM_CLASSIC[id] ?? id;
    if (!tasks.includes(ours)) tasks.push(ours);
  }
  return { primary, tasks };
}
