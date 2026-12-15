// The printed daily schedule, derived entirely from data OpsMatrix already
// holds. Nothing here is typed in by hand and nothing is boilerplate:
//
//   • the ROOM ORDER is the order rooms were tapped onto the schedule
//     (sched.spaceOrder) — room 1 on paper is the first room tapped
//   • the TASKS for each room come from the task-ownership model: what THIS
//     schedule covers in THAT room (general clean + its extras), in the
//     manager's own vocabulary from the rules engine
//   • the MINUTES come from the rules engine, same numbers as the map
//   • the TIME column walks the clock from the shift's start through those
//     minutes, so the times are a consequence of the workload, not a guess
//   • PRIORITY is the room's own field, set during Max Space validation
//   • the END-OF-DAY ROUND (Josh, 2026-11-02): a task Scope marks "end of the
//     day" — a second trash pull — comes off the room's own stop and prints as
//     one return round after every room, in the same order, timed to finish
//     as the shift ends (before cart teardown). The room keeps the task and
//     the schedule still covers it; only the running order moves it.
//   • ROUNDS (Josh, 2026-12-15: "an initial trash pull right away, before they actually do the
//     cleaning… and then another refresh later on" · "a specific time or at the beginning or end
//     of shift… that task would take precedence when it's given a direct time"): the end-of-day
//     round is now one of several a task can be on. A START-OF-SHIFT round goes through the rooms
//     before the cleaning starts; a round AT A SET TIME takes its place in the day at that time —
//     the room-by-room run stops for it at the first stop boundary at or after that time, then
//     carries on (like a break, never in the middle of a room); the END-OF-DAY round is as before.
//     Each round is its own visit and its minutes count again.
//   • ONE DAY'S SHEET (Josh, 2026-12-15: "generate a list of either five or seven sheets… tasks
//     that are maybe only done on Mondays"): with `opts.day`, on a schedule that has its days picked,
//     the document is THAT day's — only the rooms and tasks dayPlan.ts puts on it. A room keeps its
//     stop number on every day's sheet (a day it is skipped, its number is simply not there), so one
//     floor-plan page serves the whole stack.
//
// This module is pure (no DOM, no storage) so the numbers can be tested.
import {
  coverageForSpace, coverageMinutes, spacePriority, nonSpaceTaskMinutes,
  type ClassicData, type ClassicSchedule, type ClassicSpace, type NonSpaceTask, type Priority
} from "./classicStore";
import {
  breaksForShift, computeMinutes, generalCleanLine, hasGeneralClean, includedTasksFor, includedTasksForRoom, splitRounds,
  taskRounds, taskVisitMinutes, roundKey, roundLabel,
  typeIdFromLabel, type Rules, type BreakRule, type DutyPosition, type ProcedureStep, type TaskRound
} from "./rules";
import { planDays, DAY_NAME } from "./dayPlan";

export interface DocRow {
  spaceId: string;
  /** 1-based running order — the order the rooms were tapped in */
  order: number;
  startTime: string;
  roomNumber: string;
  roomName: string;
  roomType: string;
  /** plain-English task names for this room ON THIS SCHEDULE */
  tasks: string[];
  /**
   * The General Clean worked out, when this schedule does it here:
   * "Office: 152 sq ft ÷ 4,250 sq ft/hr = 2.1 min" — printed beside it
   */
  generalClean?: string;
  priority: Priority;
  minutes: number;
  /** a visit on a round (order = the room's own stop number, so it's found on the map) */
  round?: boolean;
  /** which round (DocRound.key) and its name — set with `round` */
  roundKey?: string;
  roundLabel?: string;
  /** the task ids done on this round visit */
  taskIds?: string[];
}

/** one round: every visit it makes, in the order the rooms are cleaned */
export interface DocRound {
  /** "start" · "t:13:00" · "end" */
  key: string;
  at: TaskRound["at"];
  /** "Start-of-shift round" · "1:00 PM round" · "End-of-day round" */
  label: string;
  /** what the worker is told: through the rooms first / back through the rooms */
  note: string;
  startTime: string;
  endTime: string;
  /** work minutes across the round's stops (breaks inside it are counted with the breaks) */
  minutes: number;
  rows: DocRow[];
  /** set for a time outside this schedule's shift hours: done straight after the rooms instead */
  offHours?: boolean;
  /** a round at a set time: the time it is set for ("1:00 PM") */
  setFor?: string;
  /**
   * minutes it starts AFTER its set time, because the stop before it was still going — a room is
   * never cut short (Josh, 2026-12-15: "let them finish that task… if it goes three minutes past
   * 1 PM, then it's set to start at 1:03 PM"). `startTime` is the real start.
   */
  lateBy?: number;
}

export interface DocBreak {
  id: string;
  startTime: string;
  endTime: string;
  label: string;
  minutes: number;
  /** this break falls after this many rooms (index into rows) */
  afterRow: number;
  /** unpaid: not paid time — it still comes out of the shift's hours (the day never stretches) */
  unpaid: boolean;
}

export interface DocNonSpace {
  id: string;
  name: string;
  minutes: number;
  linkedRooms: string[];
}

/** a start- or end-of-shift duty (cart setup, cart teardown): a real stop */
export interface DocDuty extends DocNonSpace {
  position: "start" | "end";
  startTime: string;
  endTime: string;
}

/** one line of the printed running order, in the order the day happens */
export type DocStop =
  | { kind: "duty"; duty: DocDuty }
  | { kind: "room"; row: DocRow }
  | { kind: "break"; brk: DocBreak }
  /** the round's heading; its stops follow as "room" entries with row.round set */
  | { kind: "round"; round: DocRound };

export interface ScheduleDoc {
  num: string;
  name: string;
  shift: string;
  shiftStart: string;
  shiftEnd: string;
  unit: string;
  building: string;
  floor: string;
  date: string;
  /** one day's sheet of a schedule planned by day: 0 = Sunday … 6 = Saturday, and its name */
  day?: number;
  dayName?: string;
  color: string;
  /** the room-by-room run — one stop per room, numbered on the map */
  rows: DocRow[];
  /** every round this schedule makes, in the order the day happens */
  rounds: DocRound[];
  /** the end-of-day round among them, or null */
  round: DocRound | null;
  breaks: DocBreak[];
  /** start duties, rooms, breaks, the end-of-day round and end duties, in clock order */
  timeline: DocStop[];
  startDuties: DocDuty[];
  endDuties: DocDuty[];
  /** when the room-by-room run finishes */
  roomsEnd: string;
  /** when the last stop finishes (the end duties, when there are any) */
  dayEnd: string;
  /** the "anytime" duties, worked around the rooms */
  nonSpace: DocNonSpace[];
  nonSpaceWindow: { start: string; end: string } | null;
  /** the account's cleaning procedure, or null when hidden / empty */
  procedure: { steps: ProcedureStep[]; example: boolean } | null;
  totals: {
    rooms: number;
    roomMinutes: number;
    /** every non-space task on the schedule, start/end duties included */
    nonSpaceMinutes: number;
    /** just the start- and end-of-shift duties */
    shiftDutyMinutes: number;
    /** rooms + non-space work + every break: the whole day, start to finish */
    totalMinutes: number;
    /** the whole day the worker is there: the shift record's hours (every break falls inside) */
    shiftMinutes: number;
    breakMinutes: number;
    paidBreakMinutes: number;
    unpaidBreakMinutes: number;
    /** rooms + non-space work + paid breaks — what the shift pays for */
    paidMinutes: number;
    /** the paid part of the shift: its hours less the unpaid breaks */
    paidShiftMinutes: number;
    overShift: boolean;
    priority: Record<Priority, number>;
    /** how many rooms carry each task, most common first */
    taskCounts: { label: string; count: number }[];
  };
}

// ── clock helpers (12-hour, matching the way EVS schedules are written) ──────

/** "7:00 AM" / "07:00" / "3:30 PM" → minutes since midnight (null if unusable) */
export function parseClock(text: string | undefined): number | null {
  if (!text) return null;
  const m = /^\s*(\d{1,2})[:.](\d{2})\s*([AaPp][Mm])?\s*$/.exec(text);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  const ampm = m[3]?.toLowerCase();
  if (ampm === "pm" && h < 12) h += 12;
  if (ampm === "am" && h === 12) h = 0;
  return h * 60 + min;
}

export function formatClock(minutes: number): string {
  const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h}:${String(m).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

/** shift length in minutes, handling shifts that cross midnight (3rd shift) */
function shiftSpan(start: number, end: number): number {
  return end > start ? end - start : end + 1440 - start;
}

interface ClassicShift { id?: string; name?: string; start?: string; end?: string; active?: boolean }

export interface ShiftHours {
  name: string;
  start: number;
  /** when the day ends — the shift record's own end; no break moves it */
  end: number;
  /** the shift record's hours, in minutes: the whole day the worker is there */
  spanMinutes: number;
  /** the paid part of it: the shift's hours less its unpaid breaks */
  paidMinutes: number;
  /** unpaid break minutes this schedule takes — inside the shift, not added on */
  unpaidMinutes: number;
}

/**
 * The hours this schedule works: the shift record, as set in Scope, is the whole day. Every break,
 * paid or unpaid, comes out of those hours (Josh, 2026-11-02: "first shift is set from 7 AM to 3:30 PM;
 * regardless if a break is paid or unpaid it takes out of that shift — it doesn't add an extra 30
 * minutes"). Unpaid only means the time isn't paid; it no longer lengthens the day.
 */
export function shiftFor(data: ClassicData, sched: ClassicSchedule, rules?: Rules): ShiftHours {
  const record = paidShiftFor(data, sched);
  const spanMinutes = shiftSpan(record.start, record.end);
  const unpaidMinutes = rules
    ? resolveBreaks(rules, sched, record).filter((b) => b.unpaid).reduce((s, b) => s + b.minutes, 0)
    : 0;
  return { ...record, spanMinutes, paidMinutes: spanMinutes - unpaidMinutes, unpaidMinutes };
}

/** the shift record this schedule runs on, by name, with sane fallbacks */
function paidShiftFor(data: ClassicData, sched: ClassicSchedule): { name: string; start: number; end: number } {
  const shifts = ((data.v7 as { shifts?: ClassicShift[] }).shifts ?? []).filter((s) => s.active !== false);
  const name = String(sched.shift ?? "").trim();
  const hit = shifts.find((s) => String(s.name ?? "").trim().toLowerCase() === name.toLowerCase());
  // Until someone changes a shift, Admin Settings → Shifts SHOWS these hours without saving them — so
  // these must be the same hours, or the printed sheet disagrees with the settings screen (it read
  // 7:00 AM – 3:00 PM under a screen that said 3:30 PM).
  const fallback: Record<string, [string, string]> = {
    "1st shift": ["7:00 AM", "3:30 PM"],
    "2nd shift": ["3:00 PM", "11:30 PM"],
    "3rd shift": ["11:00 PM", "7:30 AM"]
  };
  const fb = fallback[name.toLowerCase()] ?? ["7:00 AM", "3:30 PM"];
  const start = parseClock(hit?.start) ?? parseClock(fb[0])!;
  const end = parseClock(hit?.end) ?? parseClock(fb[1])!;
  return { name: name || (hit?.name ?? "1st Shift"), start, end };
}

// ── breaks: the account's, unless this schedule says otherwise ──────────────

/** a break as it applies to one schedule, in minutes-since-shift-start */
export interface ResolvedBreak { id: string; label: string; minutes: number; offset: number; unpaid: boolean }

/** per-schedule break override, stored on the schedule itself */
export interface SchedBreak { id: string; start?: string; minutes?: number; off?: boolean; unpaid?: boolean }

/**
 * Which breaks this schedule takes and when. Account settings supply the
 * defaults; a schedule may move one, shorten it, or switch it off. A break is
 * skipped when it does not land inside this schedule's shift — that is what
 * keeps a 1st-shift lunch off a 3rd-shift sheet without anyone configuring it.
 */
export function resolveBreaks(
  rules: Rules,
  sched: ClassicSchedule,
  shift: { start: number; end: number }
): ResolvedBreak[] {
  const overrides = (sched.breaks ?? []) as SchedBreak[];
  const span = shiftSpan(shift.start, shift.end);
  const out: ResolvedBreak[] = [];

  // a break tied to a shift is only that shift's; the rest are everyone's
  for (const b of breaksForShift(rules, sched.shift)) {
    const ov = overrides.find((o) => o.id === b.id);
    if (ov?.off) continue;
    const minutes = Number(ov?.minutes ?? b.minutes) || 0;
    if (minutes <= 0) continue;
    const at = parseClock(ov?.start ?? b.start);
    if (at === null) continue;
    // measured from the shift's own start, so shifts crossing midnight work
    const offset = ((at - shift.start) % 1440 + 1440) % 1440;
    if (offset >= span) continue;
    out.push({ id: b.id, label: b.label, minutes, offset, unpaid: Boolean(ov?.unpaid ?? b.unpaid) });
  }
  return out.sort((a, b) => a.offset - b.offset);
}

/**
 * How much work one schedule can hold: the shift record's hours (set in Scope) less EVERY break it
 * takes, paid or unpaid (Josh, 2026-11-02: "the shift configuration sets the parameters for what the
 * shift operates in"). Non-space duties count as work against it, like rooms. `paidMinutes` is the
 * paid part of the shift (its hours less the unpaid breaks) — for payroll, not for the clock.
 */
export function scheduleCapacity(data: ClassicData, rules: Rules, sched: ClassicSchedule): {
  shiftMinutes: number; paidMinutes: number; paidBreakMinutes: number; unpaidBreakMinutes: number; workMinutes: number;
} {
  const record = paidShiftFor(data, sched);
  const shiftMinutes = shiftSpan(record.start, record.end);
  const breaks = resolveBreaks(rules, sched, record);
  const paidBreakMinutes = breaks.filter((b) => !b.unpaid).reduce((s, b) => s + b.minutes, 0);
  const unpaidBreakMinutes = breaks.filter((b) => b.unpaid).reduce((s, b) => s + b.minutes, 0);
  return {
    shiftMinutes, paidMinutes: shiftMinutes - unpaidBreakMinutes, paidBreakMinutes, unpaidBreakMinutes,
    workMinutes: shiftMinutes - paidBreakMinutes - unpaidBreakMinutes
  };
}

/** the account breaks that would apply, for showing in the schedule editor */
export function breakChoices(rules: Rules): BreakRule[] {
  return rules.breaks ?? [];
}

// ── start / end-of-shift duties ─────────────────────────────────────────────

/** when in the shift a schedule's non-space task happens, from its Scope def */
export function dutyPosition(rules: Rules, t: Pick<NonSpaceTask, "defId" | "name">): DutyPosition {
  const def = rules.nonSpaceDefs.find((d) => d.id === t.defId)
    ?? (t.defId ? undefined : rules.nonSpaceDefs.find((d) => d.label === t.name));
  return def?.position ?? "anytime";
}

/**
 * The summary-strip wording for the start/end duties, said the way a
 * supervisor would: ["Cart Setup", "Cart Teardown"] → "cart setup & teardown".
 */
export function shiftDutyPhrase(names: string[]): string {
  const words = [...new Set(names.map((n) => n.trim().toLowerCase()).filter(Boolean))]
    .map((n) => n.split(/\s+/));
  const list = (xs: string[]) =>
    xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} & ${xs[xs.length - 1]}`;
  const lead = words[0]?.[0];
  if (words.length > 1 && words.every((w) => w.length > 1 && w[0] === lead)) {
    return `${lead} ${list(words.map((w) => w.slice(1).join(" ")))}`;
  }
  return list(words.map((w) => w.join(" ")));
}

// ── the builder ─────────────────────────────────────────────────────────────

export interface DocOptions {
  /** printed date; defaults to today */
  date?: Date;
  /**
   * ONE day's sheet (0 = Sunday … 6 = Saturday) of a schedule that has its days picked: only what
   * is done that day. Left out — or on a schedule with no days picked — everything is on the sheet.
   */
  day?: number;
}

/**
 * Turn one schedule into the document that gets printed. Every field traces
 * back to something a manager set in OpsMatrix.
 */
export function buildScheduleDoc(
  data: ClassicData,
  rules: Rules,
  sched: ClassicSchedule,
  opts: DocOptions = {}
): ScheduleDoc {
  const spaces = data.v7.spaces ?? [];
  const shift = shiftFor(data, sched, rules);

  // the whole day: the shift record's hours — every break falls inside them
  const span = shift.spanMinutes;
  const pending = resolveBreaks(rules, sched, { start: shift.start, end: shift.end });

  const rows: DocRow[] = [];
  const breaks: DocBreak[] = [];
  const timeline: DocStop[] = [];
  // absolute minutes, counted forward from the shift start so a shift that
  // runs past midnight keeps moving forward instead of wrapping backwards
  let clock = shift.start;

  /** take any breaks due by `by` (the clock, unless told otherwise) — always between stops, never inside one */
  const takeBreaksDue = (force = false, by = clock) => {
    while (pending.length) {
      const b = pending[0];
      const due = shift.start + b.offset;
      if (!force && by < due) break;
      pending.shift();
      const at = Math.max(clock, due);
      const brk: DocBreak = {
        id: b.id, label: b.label, minutes: b.minutes, afterRow: rows.length, unpaid: b.unpaid,
        startTime: formatClock(at), endTime: formatClock(at + b.minutes)
      };
      breaks.push(brk);
      timeline.push({ kind: "break", brk });
      clock = at + b.minutes;
    }
  };

  // this schedule's non-space work, each sorted by WHEN in the shift it falls
  const tasks = data.nonSpace
    .filter((t) => t.scheduleId === sched.id)
    .map((t) => ({ t, position: dutyPosition(rules, t) }))
    .map(({ t, position }) => ({
      position,
      item: {
        id: t.id,
        // counted tasks print the count so the worker knows the volume planned
        // (a once-a-shift duty like cart setup is just its name)
        name: Number(t.count) > 0 && !(position !== "anytime" && Number(t.count) === 1)
          ? `${t.name} × ${t.count}` : t.name,
        minutes: Math.round(nonSpaceTaskMinutes(t)),
        linkedRooms: t.roomIds
          .map((id) => spaces.find((s) => s.id === id))
          .filter(Boolean)
          .map((sp) => String((sp as ClassicSpace).roomNumber ?? (sp as ClassicSpace).roomName ?? ""))
      } as DocNonSpace
    }));
  const startDuties: DocDuty[] = [];
  const endDuties: DocDuty[] = [];
  const runDuty = (item: DocNonSpace, position: "start" | "end", out: DocDuty[]) => {
    const duty: DocDuty = {
      ...item, position, startTime: formatClock(clock), endTime: formatClock(clock + item.minutes)
    };
    out.push(duty);
    timeline.push({ kind: "duty", duty });
    clock += item.minutes;
  };

  // start-of-shift duties (cart setup) are the first stops: rooms begin after
  for (const t of tasks) {
    if (t.position !== "start") continue;
    takeBreaksDue();
    runDuty(t.item, "start", startDuties);
  }

  const ordered = (sched.spaceOrder ?? [])
    .map((id) => spaces.find((s) => s.id === id))
    .filter(Boolean) as ClassicSpace[];

  // Sanitation/Policing routes aren't cleaning coverage — their per-stop
  // minutes ride on the schedule itself (routeStopMinutes), and the printed
  // running order uses them directly
  const routeMinutes = (sched.routeOnly
    ? (sched.routeStopMinutes as Record<string, number> | undefined)
    : undefined) ?? null;

  // one day's sheet: what dayPlan puts on that day (a floor-care or route schedule is the same every day)
  const week = opts.day === undefined ? null : planDays(data, rules, sched);
  const day = week && !week.fixed ? opts.day! : null;

  // ── first, the plan: each room's own stop, and the visits each ROUND makes to it ──
  interface Visit { sp: ClassicSpace; tasks: string[]; raw: number; minutes: number; order: number }
  interface Slot { spec: TaskRound; key: string; visits: Visit[] }
  interface Stop { sp: ClassicSpace; cov: ReturnType<typeof coverageForSpace>[number] | undefined; now: string[]; minutes: number; order: number }
  const slots = new Map<string, Slot>();
  const stops: Stop[] = [];
  const roundOnly: { visits: Visit[]; at: number }[] = [];
  // the numbering is the WHOLE schedule's, so a room wears the same number on every day's sheet
  let stopNo = 0, roundOnlyNo = 0;
  for (const sp of ordered) {
    const covAll = coverageForSpace(data, sp.id).find((c) => c.scheduleId === sched.id);
    if (!covAll && !routeMinutes) continue;
    const all = covAll && !routeMinutes ? splitRounds(rules, covAll.tasks) : { now: covAll?.tasks ?? [], later: [] };
    const ownStop = !(covAll && !covAll.primary && !all.now.length && all.later.length);
    const order = ownStop ? ++stopNo : 0;
    const roundAt = ownStop ? -1 : roundOnlyNo++;
    // this day's part of it — nothing at all on a day the room is not done
    const today = day !== null && covAll ? week!.on(sp.id, day) : undefined;
    if (today === null) continue;
    const cov = today && covAll ? { ...covAll, tasks: today } : covAll;

    // what this schedule does here on the room's own stop, and what it comes (back) for on a round
    const { now, later } = cov && !routeMinutes ? splitRounds(rules, cov.tasks) : { now: cov?.tasks ?? [], later: [] };
    const whole = routeMinutes
      ? Math.round(Number(routeMinutes[sp.id]) || 0)
      : coverageMinutes(rules, sp, cov!);
    // a room this schedule only visits on rounds has no stop of its own in the run
    const hasStop = !(cov && !cov.primary && !now.length && later.length);
    const minutes = !hasStop ? 0
      : later.length ? computeMinutes(rules, sp, { tasks: now, includeBase: cov!.primary }).total : whole;
    if (hasStop) stops.push({ sp, cov, now, minutes, order });

    // one visit per round the room's round tasks are on; a task on two rounds is in both
    const mine = new Map<string, Visit>();
    const sqft = Number(sp.squareFeet) || 0;
    const included = includedTasksFor(rules, typeIdFromLabel(rules, String(sp.roomType ?? "")));
    for (const id of later) {
      const t = rules.tasks.find((x) => x.id === id);
      for (const spec of taskRounds(t)) {
        const key = roundKey(spec);
        if (!slots.has(key)) slots.set(key, { spec, key, visits: [] });
        let v = mine.get(key);
        if (!v) { v = { sp, tasks: [], raw: 0, minutes: 0, order }; mine.set(key, v); slots.get(key)!.visits.push(v); }
        v.tasks.push(id);
        // a task the room's General Clean already includes prices nothing, on a round as anywhere
        if (t && !included.includes(id)) v.raw += taskVisitMinutes(t, sqft);
      }
    }
    // whole minutes for each visit, so that the stop and its round visits ALWAYS add up to what the
    // schedule counts for the room (largest remainders take the odd minute)
    const visits = [...mine.values()];
    const target = Math.max(0, whole - minutes);
    const rawSum = visits.reduce((a, v) => a + v.raw, 0);
    const ideal = visits.map((v, i) => (rawSum > 0 ? (v.raw / rawSum) * target : i === 0 ? target : 0));
    let left = target;
    visits.forEach((v, i) => { v.minutes = Math.floor(ideal[i]); left -= v.minutes; });
    visits.map((v, i) => ({ v, frac: ideal[i] - Math.floor(ideal[i]) })).sort((a, b) => b.frac - a.frac)
      .slice(0, Math.max(0, left)).forEach(({ v }) => { v.minutes += 1; });
    if (!ownStop) roundOnly.push({ visits, at: roundAt });
  }
  // a room with no stop of its own is numbered after the rooms that have one — the same number on every round
  for (const { visits, at } of roundOnly) for (const v of visits) v.order = stopNo + at + 1;

  // the rounds in the order a day runs: start, the set times by this shift's clock, end
  const startSlot = slots.get("start") ?? null;
  const endSlot = slots.get("end") ?? null;
  const timed = [...slots.values()].filter((sl) => sl.spec.at === "time").map((sl) => {
    const at = parseClock(sl.spec.time) ?? 0;
    // measured from the shift's own start, so shifts crossing midnight work
    const offset = ((at - shift.start) % 1440 + 1440) % 1440;
    return { slot: sl, due: offset < span ? shift.start + offset : null };
  }).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || a.slot.key.localeCompare(b.slot.key));

  /** "every other week" / "monthly" beside a task that is on this day's sheet but not every week */
  const tagFor = (sp: ClassicSpace) => (day === null ? undefined : (taskId: string) => week!.cadence(sp.id, taskId));

  const rounds: DocRound[] = [];
  /** run one round, starting no earlier than `at`: its heading, then a stop in each room, breaks between */
  const runRound = (sl: Slot, at: number, offHours = false, due: number | null = null): number => {
    // breaks due before the round still print at their proper times, ahead of it
    takeBreaksDue(false, at);
    clock = Math.max(clock, at);
    const begun = clock;
    const label = roundLabel(sl.spec);
    const head: DocRound = {
      key: sl.key, at: sl.spec.at, label,
      note: offHours ? "outside this shift's hours, so it is done after the rooms"
        : sl.spec.at === "start" ? "through your rooms before the cleaning starts" : "back through your rooms",
      startTime: formatClock(clock), endTime: "", minutes: sl.visits.reduce((a, v) => a + v.minutes, 0), rows: [],
      ...(offHours ? { offHours: true } : {}),
      ...(due !== null ? { setFor: formatClock(due) } : {}),
      // the stop before it ran past the set time: the round starts when that stop ends
      ...(due !== null && begun > due ? { lateBy: begun - due } : {})
    };
    timeline.push({ kind: "round", round: head });
    for (const v of sl.visits) {
      takeBreaksDue();
      const row: DocRow = {
        spaceId: v.sp.id,
        order: v.order,
        startTime: formatClock(clock),
        roomNumber: String(v.sp.roomNumber ?? ""),
        roomName: String(v.sp.roomName ?? v.sp.roomNumber ?? ""),
        roomType: String(v.sp.roomType ?? ""),
        tasks: coverageTaskLabels(rules, { primary: false, tasks: v.tasks }, undefined, tagFor(v.sp)),
        priority: spacePriority(v.sp),
        minutes: v.minutes,
        round: true, roundKey: sl.key, roundLabel: label, taskIds: v.tasks
      };
      head.rows.push(row);
      timeline.push({ kind: "room", row });
      clock += v.minutes;
    }
    head.endTime = formatClock(clock);
    rounds.push(head);
    return begun;
  };

  // ── the start-of-shift round: through the rooms before the cleaning starts ──
  if (startSlot) { takeBreaksDue(); runRound(startSlot, clock); }

  // ── the room-by-room run. A round set for a time takes its place AT that time: the run stops
  // for it at the first stop boundary at or after it (never in the middle of a room), then carries on.
  for (const st of stops) {
    takeBreaksDue();
    while (timed.length && timed[0].due !== null && clock >= timed[0].due) {
      const t = timed.shift()!;
      runRound(t.slot, clock, false, t.due);
      takeBreaksDue();
    }
    const { sp, cov, now } = st;
    const row: DocRow = {
      spaceId: sp.id,
      order: st.order,
      startTime: formatClock(clock),
      roomNumber: String(sp.roomNumber ?? ""),
      roomName: String(sp.roomName ?? sp.roomNumber ?? ""),
      roomType: String(sp.roomType ?? ""),
      // the General Clean prints as its steps (the account's list, as this room needs them); a task
      // one of those steps already covers is not an extra; a type with no General Clean (a corridor:
      // high dusting, trash, spot mopping) prints its tasks alone
      tasks: cov ? coverageTaskLabels(rules, {
        primary: cov.primary && hasGeneralClean(rules, sp),
        tasks: now.filter((t) => !includedTasksFor(rules, typeIdFromLabel(rules, String(sp.roomType ?? ""))).includes(t))
      }, sp, tagFor(sp)) : ["Route stop"],
      ...(cov?.primary && hasGeneralClean(rules, sp) ? { generalClean: generalCleanLine(rules, sp).text } : {}),
      priority: spacePriority(sp),
      minutes: st.minutes
    };
    rows.push(row);
    timeline.push({ kind: "room", row });
    clock += st.minutes;
  }

  // when the last room is done — before any breaks still to come
  const roomsEnd = formatClock(clock);

  const ends = tasks.filter((t) => t.position === "end");
  const endTotal = ends.reduce((s, t) => s + t.item.minutes, 0);

  // ── the timed rounds still to come: one set for a time outside this shift's hours is done now,
  // straight after the rooms (it is never dropped); the rest wait for their own time
  for (const t of timed.filter((x) => x.due === null)) runRound(t.slot, clock, true);
  for (const t of timed.filter((x) => x.due !== null)) runRound(t.slot, t.due!, false, t.due);
  // when the end-of-day round begins — the ongoing duties' window closes there
  let roundStart: number | null = null;

  // ── the end-of-day round: back through the rooms, in the same order, timed
  // to finish as the shift ends (the end duties come after it). Breaks that
  // fall inside it stretch it, so it starts that much earlier.
  if (endSlot) {
    const roundTotal = endSlot.visits.reduce((s, v) => s + v.minutes, 0);
    let anchor = shift.start + span - endTotal - roundTotal;
    for (let i = 0; i < 5; i++) {
      // a break still to come that ends after the round would start lands inside it
      const inside = pending.filter((b) => shift.start + b.offset + b.minutes > anchor).reduce((s, b) => s + b.minutes, 0);
      const next = shift.start + span - endTotal - roundTotal - inside;
      if (next === anchor) break;
      anchor = next;
    }
    roundStart = runRound(endSlot, Math.max(clock, anchor));
  }
  const round = rounds.find((r) => r.at === "end") ?? null;

  // a short list of rooms can finish before a break comes round — the worker
  // still gets it, so it prints at its proper time rather than vanishing
  if (rows.length || rounds.length || startDuties.length || ends.length) takeBreaksDue(true);
  const roundRows = rounds.flatMap((r) => r.rows);
  const roomMinutes = [...rows, ...roundRows].reduce((s, r) => s + r.minutes, 0);

  // end-of-shift duties (cart teardown) are the last stops: they finish as
  // the shift ends, or straight after the rooms when the rooms run long
  const endsStart = Math.max(clock, shift.start + span - endTotal);
  if (ends.length) clock = endsStart;
  for (const t of ends) runDuty(t.item, "end", endDuties);

  const nonSpace: DocNonSpace[] = tasks.filter((t) => t.position === "anytime").map((t) => t.item);
  const nonSpaceMinutes = tasks.reduce((s, t) => s + t.item.minutes, 0);
  const shiftDutyMinutes = [...startDuties, ...endDuties].reduce((s, t) => s + t.minutes, 0);

  // every room this schedule visits, counted once — a round-only room counts too (once, however many rounds)
  const seenOnly = new Set<string>(rows.map((r) => r.spaceId));
  const visited = [...rows, ...roundRows.filter((r) => !seenOnly.has(r.spaceId) && Boolean(seenOnly.add(r.spaceId)))];
  const priority: Record<Priority, number> = { High: 0, Medium: 0, Low: 0 };
  for (const r of visited) priority[r.priority]++;

  const counts = new Map<string, number>();
  for (const r of [...rows, ...roundRows]) for (const t of r.tasks) counts.set(t, (counts.get(t) ?? 0) + 1);

  const breakMinutes = breaks.reduce((s, b) => s + b.minutes, 0);
  const unpaidBreakMinutes = breaks.filter((b) => b.unpaid).reduce((s, b) => s + b.minutes, 0);
  const paidBreakMinutes = breakMinutes - unpaidBreakMinutes;
  const totalMinutes = roomMinutes + nonSpaceMinutes + breakMinutes;
  const plan = spaces.find((s) => s.id === rows[0]?.spaceId);

  const proc = rules.procedure;
  const steps = (proc?.steps ?? []).filter((s) => String(s.title ?? "").trim());

  return {
    num: String(sched.num ?? ""),
    name: String(sched.name ?? "Schedule"),
    shift: shift.name,
    shiftStart: formatClock(shift.start),
    shiftEnd: formatClock(shift.end),
    unit: String(sched.name ?? ""),
    building: String(plan?.building ?? ""),
    floor: String(plan?.floor ?? ""),
    date: (opts.date ?? new Date()).toLocaleDateString(undefined,
      { month: "long", day: "numeric", year: "numeric" }),
    ...(day !== null ? { day, dayName: DAY_NAME[day] } : {}),
    color: String(sched.color ?? "#0d9488"),
    rows,
    rounds,
    round,
    breaks,
    timeline,
    startDuties,
    endDuties,
    roomsEnd,
    dayEnd: formatClock(clock),
    nonSpace,
    // the anytime duties fit between the rooms and whatever comes last: the round, the end duties
    nonSpaceWindow: nonSpace.length
      ? { start: roomsEnd, end: formatClock(roundStart ?? (ends.length ? endsStart : shift.end)) }
      : null,
    procedure: proc && proc.show !== false && steps.length
      ? { steps, example: proc.example === true }
      : null,
    totals: {
      rooms: visited.length,
      roomMinutes,
      nonSpaceMinutes,
      shiftDutyMinutes,
      totalMinutes,
      shiftMinutes: span,
      breakMinutes,
      paidBreakMinutes,
      unpaidBreakMinutes,
      paidMinutes: totalMinutes - unpaidBreakMinutes,
      paidShiftMinutes: shift.paidMinutes,
      overShift: totalMinutes > span,
      priority,
      taskCounts: [...counts.entries()]
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    }
  };
}

/**
 * The tasks one schedule performs in one room, in plain English. The General
 * Clean leads — as its steps when the room is known (Josh, 2026-11-02: "it
 * won't just say general clean, it'll say all the tasks"), as the words
 * "General Clean" otherwise — then the room's extras in the rules engine's
 * own order so every printed schedule reads the same way.
 */
export function coverageTaskLabels(
  rules: Rules,
  cov: { primary: boolean; tasks: string[] },
  space?: ClassicSpace,
  /** a few words to print after a task's name: "every other week" on a day's sheet */
  tag?: (taskId: string) => string | undefined
): string[] {
  const out: string[] = [];
  if (cov.primary) {
    const steps = space ? includedTasksForRoom(rules, space).map((t) => t.label) : [];
    if (steps.length) out.push(...steps); else out.push("General Clean");
  }
  for (const t of rules.tasks) {
    if (cov.tasks.includes(t.id)) out.push(t.label + (tag?.(t.id) ? ` (${tag(t.id)})` : ""));
  }
  // anything the rules engine no longer knows about still prints, never drops
  for (const id of cov.tasks) {
    if (!rules.tasks.some((t) => t.id === id)) out.push(id);
  }
  return out;
}
