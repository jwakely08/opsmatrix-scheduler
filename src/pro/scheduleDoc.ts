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
//
// This module is pure (no DOM, no storage) so the numbers can be tested.
import {
  coverageForSpace, coverageMinutes, spacePriority, nonSpaceTaskMinutes,
  type ClassicData, type ClassicSchedule, type ClassicSpace, type NonSpaceTask, type Priority
} from "./classicStore";
import {
  breaksForShift, computeMinutes, generalCleanLine, hasGeneralClean, includedTasksFor, includedTasksForRoom, splitEndOfDay,
  typeIdFromLabel, type Rules, type BreakRule, type DutyPosition, type ProcedureStep
} from "./rules";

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
  /** a return visit in the end-of-day round (order = the room's own stop number, so it's found on the map) */
  round?: boolean;
}

/** the end-of-day round: every return visit, after the rooms, in the order the rooms were cleaned */
export interface DocRound {
  label: string;
  startTime: string;
  endTime: string;
  /** work minutes across the round's stops (breaks inside it are counted with the breaks) */
  minutes: number;
  rows: DocRow[];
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
  color: string;
  /** the room-by-room run — one stop per room, numbered on the map */
  rows: DocRow[];
  /** the end-of-day round's return visits, or null when no task on this schedule is timed that way */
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

  // the return visits the end-of-day round will make, collected as the rooms go by
  const returns: { sp: ClassicSpace; tasks: string[]; minutes: number; order: number | null }[] = [];

  for (const sp of ordered) {
    const cov = coverageForSpace(data, sp.id).find((c) => c.scheduleId === sched.id);
    if (!cov && !routeMinutes) continue;

    // what this schedule does here NOW, and what it comes back for at the end of the day
    const { now, later } = cov && !routeMinutes ? splitEndOfDay(rules, cov.tasks) : { now: cov?.tasks ?? [], later: [] };
    const whole = routeMinutes
      ? Math.round(Number(routeMinutes[sp.id]) || 0)
      : coverageMinutes(rules, sp, cov!);
    // the stop's own minutes; the round gets the rest, so the two always add up to the whole
    const minutes = later.length ? computeMinutes(rules, sp, { tasks: now, includeBase: cov!.primary }).total : whole;
    if (cov && !cov.primary && !now.length && later.length) {
      // this schedule only comes back here at the end of the day — no stop of its own in the run
      returns.push({ sp, tasks: later, minutes: whole, order: null });
      continue;
    }

    takeBreaksDue();

    const row: DocRow = {
      spaceId: sp.id,
      order: rows.length + 1,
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
      }, sp) : ["Route stop"],
      ...(cov?.primary && hasGeneralClean(rules, sp) ? { generalClean: generalCleanLine(rules, sp).text } : {}),
      priority: spacePriority(sp),
      minutes
    };
    rows.push(row);
    timeline.push({ kind: "room", row });
    clock += minutes;
    if (later.length) returns.push({ sp, tasks: later, minutes: Math.max(0, whole - minutes), order: row.order });
  }

  // when the last room is done — before any breaks still to come
  const roomsEnd = formatClock(clock);

  const ends = tasks.filter((t) => t.position === "end");
  const endTotal = ends.reduce((s, t) => s + t.item.minutes, 0);

  // ── the end-of-day round: back through the rooms, in the same order, timed
  // to finish as the shift ends (the end duties come after it). Breaks that
  // fall inside it stretch it, so it starts that much earlier.
  let round: DocRound | null = null;
  let roundStart: number | null = null;
  if (returns.length) {
    const roundTotal = returns.reduce((s, r) => s + r.minutes, 0);
    let anchor = shift.start + span - endTotal - roundTotal;
    for (let i = 0; i < 5; i++) {
      // a break still to come that ends after the round would start lands inside it
      const inside = pending.filter((b) => shift.start + b.offset + b.minutes > anchor).reduce((s, b) => s + b.minutes, 0);
      const next = shift.start + span - endTotal - roundTotal - inside;
      if (next === anchor) break;
      anchor = next;
    }
    roundStart = Math.max(clock, anchor);
    // breaks due before the round still print at their proper times, ahead of it
    takeBreaksDue(false, roundStart);
    clock = Math.max(clock, roundStart);
    const head: DocRound = { label: "End-of-day round", startTime: formatClock(clock), endTime: "", minutes: roundTotal, rows: [] };
    timeline.push({ kind: "round", round: head });
    // a room with no stop of its own in the run is numbered after the rooms that have one
    let extra = rows.length;
    for (const r of returns) {
      takeBreaksDue();
      const row: DocRow = {
        spaceId: r.sp.id,
        order: r.order ?? ++extra,
        startTime: formatClock(clock),
        roomNumber: String(r.sp.roomNumber ?? ""),
        roomName: String(r.sp.roomName ?? r.sp.roomNumber ?? ""),
        roomType: String(r.sp.roomType ?? ""),
        tasks: coverageTaskLabels(rules, { primary: false, tasks: r.tasks }),
        priority: spacePriority(r.sp),
        minutes: r.minutes,
        round: true
      };
      head.rows.push(row);
      timeline.push({ kind: "room", row });
      clock += r.minutes;
    }
    head.endTime = formatClock(clock);
    round = head;
  }

  // a short list of rooms can finish before a break comes round — the worker
  // still gets it, so it prints at its proper time rather than vanishing
  if (rows.length || round || startDuties.length || ends.length) takeBreaksDue(true);
  const roundRows = round?.rows ?? [];
  const roomMinutes = [...rows, ...roundRows].reduce((s, r) => s + r.minutes, 0);

  // end-of-shift duties (cart teardown) are the last stops: they finish as
  // the shift ends, or straight after the rooms when the rooms run long
  const endsStart = Math.max(clock, shift.start + span - endTotal);
  if (ends.length) clock = endsStart;
  for (const t of ends) runDuty(t.item, "end", endDuties);

  const nonSpace: DocNonSpace[] = tasks.filter((t) => t.position === "anytime").map((t) => t.item);
  const nonSpaceMinutes = tasks.reduce((s, t) => s + t.item.minutes, 0);
  const shiftDutyMinutes = [...startDuties, ...endDuties].reduce((s, t) => s + t.minutes, 0);

  // every room this schedule visits, counted once — a round-only room counts too
  const visited = [...rows, ...roundRows.filter((r) => r.order > rows.length)];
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
    color: String(sched.color ?? "#0d9488"),
    rows,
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
  space?: ClassicSpace
): string[] {
  const out: string[] = [];
  if (cov.primary) {
    const steps = space ? includedTasksForRoom(rules, space).map((t) => t.label) : [];
    if (steps.length) out.push(...steps); else out.push("General Clean");
  }
  for (const t of rules.tasks) {
    if (cov.tasks.includes(t.id)) out.push(t.label);
  }
  // anything the rules engine no longer knows about still prints, never drops
  for (const id of cov.tasks) {
    if (!rules.tasks.some((t) => t.id === id)) out.push(id);
  }
  return out;
}
