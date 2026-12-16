// DAY-BY-DAY SCHEDULES (Josh, 2026-12-15: "when we generate a schedule, we should decide if it's
// a seven day schedule or a five day schedule… generate a list of either five or seven sheets
// because we need to load evenly the tasks that are maybe only done on Mondays… and being able to
// monitor each day of the 7 or 5 day schedule timing wise as we add things").
//
// What decides which day something is done:
//   • the SCHEDULE's days (the S M T W T F S buttons on its card) — the days it runs. None picked
//     = the schedule is not planned by day: one sheet, everything on it, exactly as before.
//   • the ROOM TYPE's "how often" (Scope → Room types): a 7x room is on every day the schedule
//     runs, a 5x room on its weekdays, a 3x room on three of them.
//   • a TASK's own "how often" (Scope → Space tasks, or per room type): a once-a-week task gets
//     one of the room's days. A step of the General Clean always goes with the clean.
//   • the WEEKEND check-off on a schedule that runs on a weekend (Josh: "a check off button to
//     make that distinction — a 7 day schedule that stays exactly the same, or if it will change
//     on the weekends"): ticked, Saturday and Sunday carry the same rooms and tasks as a weekday
//     (anything done 5 or more times a week is done every day the schedule runs); unticked, the
//     weekend follows the room types — 5x rooms and 5x tasks stay on the weekdays.
//
// WHICH days, when there is a choice (3 of 5): the app picks, putting each thing on the lightest
// days so far (ties: spaced out, then earliest in the week), and REMEMBERS the pick on the schedule
// (`dayAuto`) so a printed week does not reshuffle when a room is added. A pick made by hand
// (`dayPicks`) always wins and is never moved by the app.
//
// Pure: no DOM, no storage — the numbers are tested (dayPlan.test.ts).
import {
  nonSpaceTaskMinutes, scheduleMinutes, spaceIn, type ClassicData, type ClassicSchedule, type ClassicSpace
} from "./classicStore";
import {
  computeMinutes, freqPerWeek, fromClassicRoomTasks, includedTasksFor, taskFrequency, taskVisitMinutes, taskVisits,
  typeIdFromLabel, roomTypeById, type Rules
} from "./rules";

/** the order days are shown in: Monday first, the weekend together at the end (0 = Sunday … 6 = Saturday) */
export const WEEK = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAME = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const FIVE_DAY = [1, 2, 3, 4, 5];
export const SEVEN_DAY = [1, 2, 3, 4, 5, 6, 0];

const isWeekend = (d: number) => d === 0 || d === 6;
/** the given days, once each, in week order */
export function inWeek(days: Iterable<number>): number[] {
  const s = new Set(days);
  return WEEK.filter((d) => s.has(d));
}

/** the days this schedule runs, Monday first — empty when none are picked (not planned by day) */
export function runningDays(sched: Pick<ClassicSchedule, "days">): number[] {
  return inWeek((Array.isArray(sched.days) ? sched.days : []).map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
}

/** "Mon–Fri" · "Mon, Wed, Fri" · "Sat, Sun" · "no day" */
export function daysWords(days: number[]): string {
  const ds = inWeek(days);
  if (!ds.length) return "no day";
  const at = ds.map((d) => WEEK.indexOf(d));
  const run = at.every((p, i) => i === 0 || p === at[i - 1] + 1);
  if (run && ds.length >= 3) return `${DAY_SHORT[ds[0]]}–${DAY_SHORT[ds[ds.length - 1]]}`;
  return ds.map((d) => DAY_SHORT[d]).join(", ");
}

/** "5-day" · "7-day" · "weekend" · "3-day" — how a supervisor would call the schedule */
export function weekWords(days: number[]): string {
  const ds = inWeek(days);
  if (!ds.length) return "";
  if (ds.every(isWeekend)) return "weekend";
  return `${ds.length}-day`;
}

/** something that is NOT done on every day its schedule runs, and where there is a choice of days */
export interface DayItem {
  /** "r:<room id>" — the whole room · "t:<room id>:<task id>" — one task in one room */
  key: string;
  kind: "room" | "task";
  spaceId: string;
  taskId?: string;
  /** "101 — Office" */
  room: string;
  /** the task's name, or "Whole room" */
  what: string;
  /** the "how often" it comes from: "3x / week" */
  freq: string;
  /** how many days a week it should get on this schedule (0: as needed — none unless picked by hand) */
  want: number;
  /** the days it could go on */
  cand: number[];
  /** the days it is on, in week order */
  days: number[];
  /** picked by hand: the app never moves it */
  hand: boolean;
  /** minutes it adds to each of its days */
  minutes: number;
  /** "every other week" · "monthly": on its day, but not every week */
  cadence?: string;
}

export interface DayPlan {
  /** the days the schedule runs, Monday first */
  days: number[];
  /** runs on a weekend AND on weekdays: the weekend check-off applies */
  canDiffer: boolean;
  /** Saturday and Sunday carry the same rooms and tasks as a weekday */
  weekendSame: boolean;
  /** a floor-care / route schedule: its minutes are its own, the same every day */
  fixed: boolean;
  /** everything with a choice of days, in the schedule's running order */
  items: DayItem[];
  /** work minutes each running day: rooms, rounds and duties (breaks are not work) */
  minutes: Record<number, number>;
  /** rooms visited each running day */
  rooms: Record<number, number>;
  /** items whose days are worked out but not yet remembered on the schedule */
  unsettled: number;
  /** a schedule with no weekend day: its rooms that are cleaned 6 or 7 days a week */
  weekendGap: { rooms: number; minutes: number } | null;
  /** weekends differ: rooms left off Saturday and Sunday */
  weekendOff: number;
  /** what the schedule does in a room on a day: its task ids, or null when the room is not on that day */
  on(spaceId: string, day: number): string[] | null;
  /** "every other week" / "monthly" for a task in a room, when it is not done every week */
  cadence(spaceId: string, taskId?: string): string | undefined;
  /** the days a room is done — or, with a task, the days that task is done there (Monday first) */
  daysOf(spaceId: string, taskId?: string): number[];
}

interface Stored { dayPicks?: Record<string, number[]>; dayAuto?: Record<string, number[]> }

const roomLabel = (sp: ClassicSpace) =>
  [String(sp.roomNumber ?? "").trim(), String(sp.roomName ?? "").trim() || String(sp.roomType ?? "").trim()]
    .filter((x, i, a) => x && a.indexOf(x) === i).join(" — ") || "Room";

function cadenceOf(freq: string | undefined): string | undefined {
  const per = freqPerWeek(freq);
  if (per <= 0 || per >= 1) return undefined;
  return /month/i.test(String(freq)) ? "monthly" : "every other week";
}

function* combos(from: number[], n: number, start = 0, got: number[] = []): Generator<number[]> {
  if (got.length === n) { yield got; return; }
  for (let i = start; i <= from.length - (n - got.length); i++) yield* combos(from, n, i + 1, [...got, from[i]]);
}

/** the shortest gap, in days round the week, between any two of these days (7 for one day) */
function spread(days: number[]): number {
  if (days.length < 2) return 7;
  const at = days.map((d) => WEEK.indexOf(d)).sort((a, b) => a - b);
  return Math.min(...at.map((p, i) => (i === at.length - 1 ? at[0] + 7 - p : at[i + 1] - p)));
}

/**
 * `want` days out of `cand` for something that adds the same minutes to each: the lightest days so
 * far; between equally light sets, the most spaced-out one; then the earliest in the week.
 */
function choose(cand: number[], want: number, load: Record<number, number>): number[] {
  if (want <= 0) return [];
  if (want >= cand.length) return cand;
  let best: number[] = [], bestLoad = Infinity, bestSpread = -1;
  for (const c of combos(cand, want)) {
    const sum = Math.round(c.reduce((s, d) => s + (load[d] ?? 0), 0) * 100) / 100;
    const gap = spread(c);
    if (sum < bestLoad || (sum === bestLoad && gap > bestSpread)) { best = c; bestLoad = sum; bestSpread = gap; }
  }
  return best;
}

const isFixed = (sched: ClassicSchedule) =>
  Number(sched.floorCareMinutes) > 0 || Number(sched.fixedMinutes) > 0 || Boolean(sched.routeOnly);

/**
 * One schedule's week: which days each room and task falls on, and each day's minutes.
 * null = the schedule has no days picked, so it is not planned by day.
 * `fresh` works the days out again from nothing (hand picks stay) — "Even out the days".
 */
// A schedule's week is worked out from four things only: the schedule itself, the rooms on it, its
// duties, and the rulebook. The answer is REMEMBERED against exactly those (2026-12-16): the cards,
// the map's legend and strip, and every save all ask for it, and with dozens of schedules working
// each one out again on every tap froze the iPads. Anything in those four changing — a room's type,
// a rate in Scope, a day picked — gives a different key, so a remembered week is never out of date.
// The plan handed back is shared: read it, never change it.
const PLAN_MEMO = new Map<string, { sig: string; plan: DayPlan | null }>();
export function planDays(data: ClassicData, rules: Rules, sched: ClassicSchedule, opts: { fresh?: boolean } = {}): DayPlan | null {
  if (!runningDays(sched).length) return null;
  const spaces = data.v7.spaces;
  const rooms = (sched.spaceOrder ?? []).map((id) => spaceIn(spaces, id) ?? null);
  const sig = JSON.stringify([rules, sched, rooms, data.nonSpace.filter((t) => t.scheduleId === sched.id)]);
  const key = sched.id + (opts.fresh ? "|fresh" : "");
  const had = PLAN_MEMO.get(key);
  if (had && had.sig === sig) return had.plan;
  const plan = planDaysNow(data, rules, sched, opts);
  if (PLAN_MEMO.size > 400) PLAN_MEMO.clear();
  PLAN_MEMO.set(key, { sig, plan });
  return plan;
}

function planDaysNow(data: ClassicData, rules: Rules, sched: ClassicSchedule, opts: { fresh?: boolean } = {}): DayPlan | null {
  const days = runningDays(sched);
  if (!days.length) return null;
  const weekdays = days.filter((d) => !isWeekend(d));
  const canDiffer = weekdays.length > 0 && days.some(isWeekend);
  const weekendSame = canDiffer ? sched.weekendSame === true : true;
  const each = <T,>(v: () => T) => Object.fromEntries(days.map((d) => [d, v()])) as Record<number, T>;

  if (isFixed(sched)) {
    const m = Math.round(scheduleMinutes(data, rules, sched));
    const n = (sched.spaceOrder ?? []).length;
    return {
      days, canDiffer, weekendSame, fixed: true, items: [], minutes: each(() => m), rooms: each(() => n),
      unsettled: 0, weekendGap: null, weekendOff: 0, on: () => null, cadence: () => undefined, daysOf: () => days
    };
  }

  /** the running days something done this many times a week may fall on */
  const scope = (perWeek: number): number[] => {
    if (weekendSame || perWeek >= 7) return days;
    if (perWeek > 5) { const notSun = days.filter((d) => d !== 0); return notSun.length ? notSun : days; }
    return weekdays.length ? weekdays : days;
  };
  /** how many of those days it gets */
  const wantOf = (perWeek: number, cand: number[]): number => {
    if (perWeek <= 0) return 0;
    if (perWeek < 1) return Math.min(1, cand.length);
    // "exactly the same" on the weekend: whatever is done 5 or more times a week is done every running day
    if (weekendSame && perWeek >= 5) return cand.length;
    return Math.min(cand.length, Math.max(1, Math.round(perWeek)));
  };

  const st = sched as ClassicSchedule & Stored;
  const picks = (st.dayPicks && typeof st.dayPicks === "object" ? st.dayPicks : {}) as Record<string, unknown>;
  const auto = (!opts.fresh && st.dayAuto && typeof st.dayAuto === "object" ? st.dayAuto : {}) as Record<string, unknown>;
  let unsettled = 0;
  /** an item's remembered days: a hand pick as it stands; the app's own pick only while it still fits */
  const remembered = (it: DayItem): boolean => {
    const h = picks[it.key];
    if (Array.isArray(h)) { it.days = inWeek(h.map(Number).filter((d) => days.includes(d))); it.hand = true; return true; }
    const a = auto[it.key];
    if (Array.isArray(a)) {
      const ds = inWeek(a.map(Number));
      if (ds.length === it.want && ds.every((d) => it.cand.includes(d))) { it.days = ds; return true; }
    }
    return false;
  };

  interface Own { id: string; perWeek: number; freq: string; minutes: number; days: number[]; item?: DayItem }
  interface Room {
    sp: ClassicSpace; primary: boolean; tasks: string[]; plain: string[]; own: Own[];
    perWeek: number; weight: number; days: number[]; item?: DayItem; freq: string;
  }
  const byId = { get: (id: string) => spaceIn(data.v7.spaces, id) };
  const load = each(() => data.nonSpace.filter((t) => t.scheduleId === sched.id).reduce((s, t) => s + nonSpaceTaskMinutes(t), 0));
  const rooms: Room[] = [];
  const items: DayItem[] = [];

  // ── the rooms: every running day, the weekdays, or a pick of days ──
  for (const id of sched.spaceOrder ?? []) {
    const sp = byId.get(id);
    if (!sp) continue;
    const { primary, tasks } = fromClassicRoomTasks(sched.roomTasks?.[id]);
    const typeId = typeIdFromLabel(rules, String(sp.roomType ?? ""));
    const rt = roomTypeById(rules, typeId);
    const perWeek = freqPerWeek(rt?.frequency);
    const included = includedTasksFor(rules, typeId);
    const sqft = Number(sp.squareFeet) || 0;
    const plain: string[] = [], own: Own[] = [];
    for (const tid of tasks) {
      const t = rules.tasks.find((x) => x.id === tid);
      // a step of the General Clean goes with the clean; a task as often as the room goes with the room
      const f = t && !included.includes(tid) ? taskFrequency(t, rt?.id) : undefined;
      if (!t || !f || freqPerWeek(f) >= perWeek) plain.push(tid);
      else own.push({ id: tid, perWeek: freqPerWeek(f), freq: f, minutes: taskVisitMinutes(t, sqft) * taskVisits(t), days: [] });
    }
    const room: Room = {
      sp, primary, tasks, plain, own, perWeek, days: [], freq: String(rt?.frequency ?? ""),
      weight: computeMinutes(rules, sp, { tasks: plain, includeBase: primary }).total
    };
    const cand = scope(perWeek), want = wantOf(perWeek, cand);
    if (want >= cand.length) room.days = cand;
    else {
      room.item = {
        key: "r:" + id, kind: "room", spaceId: id, room: roomLabel(sp), what: "Whole room", freq: room.freq,
        want, cand, days: [], hand: false, minutes: room.weight, ...(cadenceOf(room.freq) ? { cadence: cadenceOf(room.freq) } : {})
      };
    }
    rooms.push(room);
  }
  const place = (list: { item: DayItem; set: (days: number[]) => void }[]) => {
    const open: typeof list = [];
    for (const x of list) {
      if (remembered(x.item)) { x.set(x.item.days); for (const d of x.item.days) load[d] += x.item.minutes; }
      else open.push(x);
    }
    // working it all out again: the biggest first, which balances best; filling in: in running order,
    // so what was shown before a new room came along does not move
    if (opts.fresh) open.sort((a, b) => b.item.minutes - a.item.minutes);
    for (const x of open) {
      x.item.days = choose(x.item.cand, x.item.want, load);
      unsettled++;
      x.set(x.item.days);
      for (const d of x.item.days) load[d] += x.item.minutes;
    }
  };
  for (const r of rooms) if (!r.item) for (const d of r.days) load[d] += r.weight;
  place(rooms.filter((r) => r.item).map((r) => ({ item: r.item!, set: (ds: number[]) => { r.days = ds; } })));

  // ── the tasks with their own "how often": some of the room's days ──
  const taskItems: { item: DayItem; set: (days: number[]) => void }[] = [];
  for (const r of rooms) {
    for (const o of r.own) {
      const inScope = r.days.filter((d) => scope(o.perWeek).includes(d));
      const cand = inScope.length ? inScope : r.days;
      const want = wantOf(o.perWeek, cand);
      if (want >= cand.length && o.perWeek > 0) { o.days = cand; for (const d of cand) load[d] += o.minutes; continue; }
      if (!cand.length) continue;
      const t = rules.tasks.find((x) => x.id === o.id);
      o.item = {
        key: `t:${r.sp.id}:${o.id}`, kind: "task", spaceId: r.sp.id, taskId: o.id, room: roomLabel(r.sp),
        what: String(t?.label ?? o.id), freq: o.freq, want, cand, days: [], hand: false, minutes: o.minutes,
        ...(cadenceOf(o.freq) ? { cadence: cadenceOf(o.freq) } : {})
      };
      taskItems.push({ item: o.item, set: (ds: number[]) => { o.days = ds; } });
    }
  }
  place(taskItems);
  for (const r of rooms) { if (r.item) items.push(r.item); for (const o of r.own) if (o.item) items.push(o.item); }

  // ── each day, exactly: the same minutes the day's printed sheet adds up to ──
  const where = new Map(rooms.map((r) => [r.sp.id, r] as const));
  const on = (spaceId: string, day: number): string[] | null => {
    const r = where.get(spaceId);
    if (!r || !r.days.includes(day)) return null;
    const today = r.tasks.filter((t) => r.plain.includes(t) || r.own.some((o) => o.id === t && o.days.includes(day)));
    // a room this schedule only does extras in has nothing to come for on a day none of them is due
    if (!r.primary && r.tasks.length && !today.length) return null;
    return today;
  };
  const minutes = each(() => 0), count = each(() => 0);
  const duties = data.nonSpace.filter((t) => t.scheduleId === sched.id).reduce((s, t) => s + nonSpaceTaskMinutes(t), 0);
  for (const d of days) {
    let m = duties;
    for (const r of rooms) {
      const today = on(r.sp.id, d);
      if (!today) continue;
      count[d]++;
      m += computeMinutes(rules, r.sp, { tasks: today, includeBase: r.primary }).total;
    }
    minutes[d] = Math.round(m);
  }

  const sevenDay = rooms.filter((r) => r.primary && r.perWeek > 5);
  const weekendDays = days.filter(isWeekend);
  return {
    days, canDiffer, weekendSame, fixed: false, items, minutes, rooms: count, unsettled,
    weekendGap: !weekendDays.length && sevenDay.length
      ? { rooms: sevenDay.length, minutes: sevenDay.reduce((s, r) => s + computeMinutes(rules, r.sp, { tasks: r.tasks, includeBase: r.primary }).total, 0) }
      : null,
    weekendOff: canDiffer && !weekendSame
      ? rooms.filter((r) => r.days.some((d) => !isWeekend(d)) && !weekendDays.some((d) => on(r.sp.id, d))).length
      : 0,
    on,
    cadence: (spaceId, taskId) => {
      const r = where.get(spaceId);
      return taskId ? r?.own.find((o) => o.id === taskId)?.item?.cadence : r?.item?.cadence;
    },
    daysOf: (spaceId, taskId) => days.filter((d) => {
      const today = on(spaceId, d);
      return today !== null && (taskId === undefined || today.includes(taskId));
    })
  };
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Remember the plan's picks on the schedule, so they stay put: the app's own under `dayAuto`, the
 * hand-made under `dayPicks`; picks for things no longer on the schedule are dropped. Returns
 * whether anything changed. `fresh` works the app's picks out again first.
 */
export function settleDayPlan(data: ClassicData, rules: Rules, sched: ClassicSchedule, fresh = false): boolean {
  const st = sched as ClassicSchedule & Stored;
  const plan = planDays(data, rules, sched, { fresh });
  const auto: Record<string, number[]> = {}, hand: Record<string, number[]> = {};
  for (const it of plan?.items ?? []) (it.hand ? hand : auto)[it.key] = it.days;
  // with no days picked the hand picks wait (the days may come back); the app's own are worked out again
  const nextHand = plan ? hand : (st.dayPicks ?? {});
  const changed = !sameJson(st.dayAuto ?? {}, auto) || !sameJson(st.dayPicks ?? {}, nextHand);
  if (Object.keys(auto).length) st.dayAuto = auto; else delete st.dayAuto;
  if (Object.keys(nextHand).length) st.dayPicks = nextHand; else delete st.dayPicks;
  return changed;
}

/** every schedule that is planned by day — called on each save, so a new room's days are kept */
export function settleAllDayPlans(data: ClassicData, rules: Rules): boolean {
  let changed = false;
  for (const s of data.v7.schedules ?? []) {
    if (s.projectNoteId) continue;
    const st = s as ClassicSchedule & Stored;
    if (!runningDays(s).length && !st.dayAuto) continue;
    if (settleDayPlan(data, rules, s)) changed = true;
  }
  return changed;
}

const schedOf = (data: ClassicData, id: string) => (data.v7.schedules ?? []).find((s) => s.id === id);

/** set the days a schedule runs (none = not planned by day) */
export function setScheduleDays(data: ClassicData, rules: Rules, scheduleId: string, days: number[]): boolean {
  const s = schedOf(data, scheduleId);
  if (!s) return false;
  const next = [...new Set(days.map(Number).filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (sameJson(s.days ?? [], next)) return false;
  if (next.length) s.days = next; else delete s.days;
  settleDayPlan(data, rules, s);
  return true;
}

/** the weekend check-off: true = Saturday and Sunday are exactly the same as a weekday */
export function setWeekendSame(data: ClassicData, rules: Rules, scheduleId: string, same: boolean): boolean {
  const s = schedOf(data, scheduleId);
  if (!s || (s.weekendSame === true) === same) return false;
  if (same) s.weekendSame = true; else delete s.weekendSame;
  settleDayPlan(data, rules, s);
  return true;
}

/** move something to days picked by hand — or, with null, give it back to the app to pick */
export function setItemDays(data: ClassicData, rules: Rules, scheduleId: string, key: string, days: number[] | null): boolean {
  const s = schedOf(data, scheduleId) as (ClassicSchedule & Stored) | undefined;
  if (!s) return false;
  const picks = { ...(s.dayPicks ?? {}) };
  if (days === null) delete picks[key]; else picks[key] = inWeek(days.filter((d) => runningDays(s).includes(d)));
  if (sameJson(s.dayPicks ?? {}, picks)) return false;
  if (Object.keys(picks).length) s.dayPicks = picks; else delete s.dayPicks;
  settleDayPlan(data, rules, s);
  return true;
}

/** "Even out the days": the app works out every pick again from nothing; hand picks stay where they are */
export function evenOutDays(data: ClassicData, rules: Rules, scheduleId: string): boolean {
  const s = schedOf(data, scheduleId);
  return s ? settleDayPlan(data, rules, s, true) : false;
}

/** the heaviest running day: what the schedule has to fit into a shift */
export function busiestDay(plan: DayPlan): { day: number; minutes: number } {
  let day = plan.days[0], minutes = -1;
  for (const d of plan.days) if (plan.minutes[d] > minutes) { day = d; minutes = plan.minutes[d]; }
  return { day, minutes: Math.max(0, minutes) };
}
