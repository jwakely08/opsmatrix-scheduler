// Admin Settings → Exporting (§12g, reshaped 2026-08-28 evening): turn any
// slice of the room inventory — a whole building, one floor, one department,
// or a single room — into a spreadsheet, in two shapes:
//   • DATA EXPORT — the whole dataset, one row per room, columns exactly
//     like the tree reads (Building → Floor → Department → Room + the room's
//     data points). NOT a report: no totals, no summary page.
//   • RE-IMPORT — the round-trip one: headers drawn from the importer's own
//     vocabulary, so ⬆ Import accepts the file and upserts every row back
//     onto the same rooms (matched by Internal Handle, then the composite
//     identity) with nothing invented and nothing lost.
// Row building is pure so the round trip is provable by test; the UI layer
// (ExportApp) only feeds these rows to SheetJS.
//   • SCHEDULES EXPORT — the schedules as raw rows (one row per room stop,
//     in cleaning order, plus schedule-level tasks), so a client's own
//     system — or the partner digitizing their facilities data — can ingest
//     who cleans what, when, with which tasks and minutes. Raw on purpose:
//     no totals, no formatting, just columns.
import {
  spacePriority, PRIORITY_NUM, coverageForSpace,
  type ClassicData, type ClassicSpace
} from "./classicStore";
import { buildScheduleDoc, parseClock, formatClock } from "./scheduleDoc";
import { computeMinutes, splitRounds, type Rules } from "./rules";
import { planDays, daysWords, weekWords, WEEK, DAY_SHORT, DAY_NAME, type DayPlan } from "./dayPlan";
import { clientResolver, clientTaskKeys, HOW_WORDS, type ClientResolver } from "./clientValues";

const txt = (v: unknown) => String(v ?? "").trim();
export type Cell = string | number;

export interface ExportScope {
  building?: string;
  floor?: string;
  department?: string;
  roomId?: string;
}

/** the rooms a scope selects, in a stable reading order */
export function scopeSpaces(data: ClassicData, scope: ExportScope): ClassicSpace[] {
  const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  return (data.v7.spaces ?? [])
    .filter((sp) => {
      if (scope.roomId) return sp.id === scope.roomId;
      if (scope.building && txt(sp.building) !== scope.building) return false;
      if (scope.floor && txt(sp.floor) !== scope.floor) return false;
      if (scope.department && txt(sp.department) !== scope.department) return false;
      return true;
    })
    .sort((a, b) =>
      cmp(txt(a.building), txt(b.building)) ||
      cmp(txt(a.floor), txt(b.floor)) ||
      cmp(txt(a.department), txt(b.department)) ||
      cmp(txt(a.roomNumber), txt(b.roomNumber)));
}

/** plain-English name for what's being exported (also drives filenames) */
export function scopeLabel(data: ClassicData, scope: ExportScope): string {
  if (scope.roomId) {
    const sp = (data.v7.spaces ?? []).find((s) => s.id === scope.roomId);
    return sp ? `Room ${txt(sp.roomNumber) || txt(sp.roomName) || "?"}` : "One room";
  }
  const parts = [scope.building, scope.floor, scope.department].filter(Boolean) as string[];
  return parts.length ? parts.join(" · ") : "Everything";
}

export function exportFilename(data: ClassicData, scope: ExportScope, kind: "data" | "reimport" | "schedules"): string {
  const day = new Date().toISOString().slice(0, 10);
  if (kind === "schedules") return `opsmatrix-schedules-${day}.xlsx`;
  const slug = scopeLabel(data, scope).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "all";
  return `opsmatrix-${kind === "data" ? "export" : "reimport"}-${slug}-${day}.xlsx`;
}

interface SourceLike { key?: string; department?: string; site?: string; }

// ── the RE-IMPORT shape ─────────────────────────────────────────────────────
// Every header below normalizes into the importer's HEADER_KWDS vocabulary.
// Internal Handle carries the room's stable identity (the CAD handle when the
// room came from a file, else its OpsMatrix id) so a re-import matches by key
// before it ever needs the composite. Blank cells stay blank on purpose —
// the importer's rule is that a blank never overwrites anything.

export const REIMPORT_HEADERS = [
  "Campus", "Building", "Floor", "Room Number", "Room Name", "Room Type",
  "Department Code", "Department Name", "Cost Center", "Cost Center Description",
  "Floor Type", "Square Feet",
  "Fixture Count", "Priority", "Cleanable", "Notes",
  "Space Definition", "AHU", "Internal Handle"
] as const;
// deliberately NOT exported: Gross/Net S.F. — the importer's area-column
// selection could prefer them over Square Feet, and gross is display-only
// (hard rule 3). Square Feet here IS the cleanable area OpsMatrix uses.

export function reimportRows(data: ClassicData, scope: ExportScope): Cell[][] {
  const rows: Cell[][] = [[...REIMPORT_HEADERS]];
  for (const sp of scopeSpaces(data, scope)) {
    const src = sp.source as SourceLike | undefined;
    // departments grouped by cost center (identity "cc:<code>") re-import
    // through the importer's own cost-center path; everything else through
    // the department columns — identical identity either way
    const key = txt(sp.departmentKey);
    const isCC = key.startsWith("cc:");
    rows.push([
      txt(sp.system ?? src?.site),
      txt(sp.building),
      txt(sp.floor),
      txt(sp.roomNumber),
      txt(sp.roomName),
      txt(sp.roomType),
      isCC ? "" : key,
      isCC ? "" : txt(sp.department),
      isCC ? key.slice(3) : "",
      isCC ? txt(sp.department) : "",
      txt(sp.floorType),
      Number(sp.squareFeet) > 0 ? Number(sp.squareFeet) : "",
      Number.isFinite(Number(sp.fixtureCount)) ? Number(sp.fixtureCount) || 0 : "",
      // only an EXPLICIT priority exports — unset stays blank so a re-import
      // doesn't turn "never decided" into a decision
      sp.priority ? PRIORITY_NUM[spacePriority(sp)] : "",
      sp.cleanability ? (String(sp.cleanability) === "Non-cleanable" ? "No"
        : String(sp.cleanability) === "Needs review" ? "Needs review" : "Yes") : "",
      txt(sp.notes),
      txt((sp.source as { spaceDefinition?: string } | undefined)?.spaceDefinition),
      txt((sp.source as { ahu?: string } | undefined)?.ahu),
      txt(src?.key) || sp.id
    ]);
  }
  return rows;
}

// ── the DATA EXPORT shape ───────────────────────────────────────────────────
// Not a report (Josh, 2026-08-28): no totals, no summary page — the whole
// dataset, one row per room, columns laid out exactly like the tree reads:
// Building → Floor → Department → Room, then the room's own data points.

export const DATA_EXPORT_HEADERS = [
  "Building", "Floor", "Department", "Room Number", "Room Name", "Room Type",
  "Floor Type", "Fixtures", "Square Feet", "Priority (1-3)", "Internal Handle"
] as const;

export function dataExportRows(data: ClassicData, scope: ExportScope): Cell[][] {
  const rows: Cell[][] = [[...DATA_EXPORT_HEADERS]];
  for (const sp of scopeSpaces(data, scope)) {
    const src = sp.source as SourceLike | undefined;
    rows.push([
      txt(sp.building),
      txt(sp.floor),
      txt(sp.department),
      txt(sp.roomNumber),
      txt(sp.roomName),
      txt(sp.roomType),
      txt(sp.floorType),
      Number(sp.fixtureCount) || 0,
      Number(sp.squareFeet) > 0 ? Number(sp.squareFeet) : "",
      PRIORITY_NUM[spacePriority(sp)],
      txt(src?.key) || sp.id
    ]);
  }
  return rows;
}

// ── the SCHEDULES shape ─────────────────────────────────────────────────────
// One row per room stop, in the order the rooms are cleaned (the same order
// the printed sheet uses), then one row per schedule-level task (discharges,
// project work). Times, tasks and minutes come from the same engine as the
// map and the printed sheet, so the file always matches what's on screen.

export interface NamedSheet { name: string; rows: Cell[][] }

export const SCHEDULES_SHEET_HEADERS = [
  "Schedule #", "Schedule Name", "Shift", "Shift Start", "Shift End", "Days",
  "Worker", "Target Hours", "Room Stops", "Room Minutes",
  "Schedule-Task Minutes", "Break Minutes", "Total Est. Minutes"
] as const;

export const STOPS_SHEET_HEADERS = [
  "Schedule #", "Schedule Name", "Stop #", "Start Time", "End Time",
  "Room Number", "Room Name", "Building", "Floor", "Department", "Room Type",
  "Square Feet", "Priority (1-3)", "Tasks This Visit", "Est. Minutes",
  // "Clean" for the room's own stop; the round's name ("Start-of-shift round", "1:00 PM round",
  // "End-of-day round") for a round visit, same Stop #
  "Visit",
  // a schedule planned by day (2026-12-15): the days this stop is made, and its tasks that are
  // not done on every one of them — "High Dusting: Mon · Mop: Tue, Thu". Blank otherwise.
  "Days", "Not Every Day"
] as const;

/**
 * THE DAILY LIST (Josh, 2026-12-17: "a list of a whole five days of cleaning tasks and rooms, or
 * seven days' worth, all on the spreadsheet") — one row for every room on every day it is cleaned:
 * the Room Stops columns with the Day in front (the two day-words columns have no place on it).
 */
// "Order" (Josh, 2026-12-18: "they need to know the exact order… even if they repeat a room, they
// need to know WHEN"): 1, 2, 3… down each day, every visit counted — a room's return on a round is
// its own line with its own number, where the round falls.
export const DAILY_LIST_HEADERS = ["Day", "Order", ...STOPS_SHEET_HEADERS.slice(0, -2)] as const;

export const TASK_MINUTES_HEADERS = [
  "Schedule #", "Stop #", "Room Number", "Task", "Est. Minutes"
] as const;

export const SCHEDULE_TASKS_HEADERS = [
  "Schedule #", "Task", "Count", "Est. Minutes", "Linked Rooms"
] as const;

export const BREAKS_HEADERS = [
  "Schedule #", "Break", "Start", "End", "Minutes", "After Stop #"
] as const;

/** short weekday letters, Sunday-first — matches the day pills in the UI */
const DAY_ABBR = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function daysText(days: unknown): string {
  const list = Array.isArray(days) ? days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6) : [];
  if (!list.length || list.length === 7) return "Every day";
  return list.map((d) => DAY_ABBR[d as number]).join(" ");
}

/** an engine minute-line, reduced to the task's plain name */
function lineTaskName(label: string): string {
  const short = label.split(" — ")[0].trim();
  return /^general clean/i.test(short) ? "General Clean" : short;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The schedules as a RAW WORKBOOK another system can ingest and re-create
 * the schedule from — five sheets joined by Schedule # (and Stop #):
 *   Schedules       one row per schedule: shift hours, days, worker, totals
 *   Room Stops      one row per room, in cleaning order, timed start→end
 *   Task Minutes    one row per task per stop — how long EACH task takes
 *   Schedule Tasks  discharges / project work with counts and linked rooms
 *   Breaks          each break's window and where it falls in the run
 * Everything comes from buildScheduleDoc + computeMinutes — the same
 * engine as the map and the printed sheet, so the file matches the screen.
 */
// ── THE WEEK, AND THE CLIENT'S OWN VALUES (Josh, 2026-12-17) ────────────────────────────────────────
// "We have moved to a seven-day week model or a five-day week model for the schedules, so that needs
// to reflect in the spreadsheet and how that would work for them to ingest it." In the workbook every
// schedule, stop and task row carries SEVEN COLUMNS, Mon … Sun: "Y" on a day it is done, "N" on a day
// it is not — nothing to read out of words like "Mon–Fri". All seven are blank for a schedule that
// has no days picked. The older "Days" / "Not Every Day" columns stay exactly as they were.
// Later the same day (Josh: "they're looking for something that's like the daily list… a whole five
// days of cleaning tasks and rooms, or seven days' worth, all on the spreadsheet") the lists
// themselves are written A DAY AT A TIME — the per-schedule client sheet, and the workbook's first
// sheet, "Daily List": one row for every room on every day it is cleaned, with that day's tasks.
// And when the client's value list is loaded (clientValues.ts), each row also says what THEY call
// the campus, building, area type, floor type, priority and activity — in columns named the way
// their lookups are, added after the columns that were always there.

/** Mon, Tue, Wed, Thu, Fri, Sat, Sun */
export const DAY_HEADERS: string[] = WEEK.map((d) => DAY_SHORT[d]);
const dayCells = (days: number[] | null): Cell[] => WEEK.map((d) => (days ? (days.includes(d) ? "Y" : "N") : ""));

/** the client's values for one room — named as their lookups are */
export const CLIENT_ROOM_HEADERS = [
  "campus", "building", "building_code", "area_type", "area_type_title",
  "room_occupancy_type", "area_cleaning_priority", "floor_type"
] as const;
function clientRoomCells(cv: ClientResolver, sp: ClassicSpace | undefined, roomType: string, fallbackBuilding: string): Cell[] {
  const b = cv.building(txt(sp?.building) || fallbackBuilding);
  const a = cv.areaType(roomType);
  return [
    cv.campus, b.name, b.code, a.value, a.title,
    cv.occupancy(roomType), cv.areaPriority(sp ? spacePriority(sp) : "Medium"), cv.floorType(sp?.floorType).value
  ];
}
/** the client's activities for a visit's tasks, each once, in the order the tasks are done */
function clientActivities(cv: ClientResolver, tasks: string[], roomType: string, generalClean: boolean): string {
  const out: string[] = [];
  // the visit's General Clean is the client's room clean (restroom clean, stair clean) — first, then its tasks
  if (generalClean) { const v = cv.activity("General Clean", roomType).value; if (v) out.push(v); }
  for (const t of tasks) { const v = cv.activity(lineTaskName(t), roomType).value; if (v && !out.includes(v)) out.push(v); }
  return out.join(" + ");
}

/**
 * What was sent as what — one row for every building, floor type, room type and task in the
 * workspace, with how it was matched, so the client (and Josh) can see at a glance what still
 * needs a pick. Its own sheet in the Schedules export.
 */
export function clientValueRows(data: ClassicData, rules: Rules): Cell[][] {
  const cv = clientResolver(data);
  const rows: Cell[][] = [["What", "In OpsMatrix", "Sent As", "How It Was Matched"]];
  if (!cv) return rows;
  const spaces = data.v7.spaces ?? [];
  const uniq = (get: (sp: ClassicSpace) => unknown) => [...new Set(spaces.map((sp) => txt(get(sp))).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  rows.push(["campus", "", cv.campus, cv.campus ? HOW_WORDS.picked : HOW_WORDS.none]);
  for (const b of uniq((sp) => sp.building)) { const m = cv.building(b); rows.push(["building", b, m.name ? `${m.name}${m.code ? ` (${m.code})` : ""}` : "", HOW_WORDS[m.how]]); }
  for (const t of uniq((sp) => sp.roomType)) { const m = cv.areaType(t); rows.push(["area_type", t, m.value, HOW_WORDS[m.how]]); }
  for (const f of uniq((sp) => sp.floorType)) { const m = cv.floorType(f); rows.push(["floor_type", f, m.value, HOW_WORDS[m.how]]); }
  for (const p of ["High", "Medium", "Low"] as const) rows.push(["area_cleaning_priority", PRIORITY_NUM[p] + " — " + p, cv.areaPriority(p), cv.areaPriority(p) ? HOW_WORDS.name : HOW_WORDS.none]);
  for (const k of clientTaskKeys(rules)) { const m = cv.activity(k); rows.push(["activity", k, m.value, HOW_WORDS[m.how]]); }
  rows.push(["task_priority", "every task", cv.taskPriority, cv.taskPriority ? "" : HOW_WORDS.none]);
  return rows;
}

/**
 * The client's plain schedule sheet (Josh, 2026-11-02): "room number, room name, room type, the cleaning
 * tasks, priority, schedule name, shift, hours, unit, building — all in order of the schedule". The
 * estimated minutes stay unreported ("—") unless asked for — proprietary until a contract is signed.
 */
export const CLIENT_SCHEDULE_HEADERS = [
  // THE EXACT ORDER (Josh, 2026-12-18): "Order" counts every line of the day 1, 2, 3… with no gaps —
  // a room visited again on a round is its own line, numbered where it happens. "Stop #" stays the
  // room's own number on the schedule (↻ in front on a return visit); "Visit" says which it is —
  // "Clean", or the round ("1:00 PM round"); "Start Time" is the clock, unreported with the minutes.
  "Order", "Stop #", "Visit", "Start Time", "Room Number", "Room Name", "Room Type", "Square Feet", "Cleaning Tasks", "Priority", "Est. Minutes",
  "Schedule #", "Schedule", "Shift", "Hours", "Building", "Floor", "Department",
  // a schedule planned by day: the days the room is done, and its tasks not done on every one of them
  "Days", "Not Every Day"
] as const;
export const UNREPORTED = "—";

export function clientScheduleRows(
  data: ClassicData, rules: Rules, sched: Parameters<typeof buildScheduleDoc>[2], opts?: { includeMinutes?: boolean }
): Cell[][] {
  const week = planDays(data, rules, sched);
  const byId = new Map((data.v7.spaces ?? []).map((sp) => [sp.id, sp]));
  // "Day" first, then the columns that were always there, then the client's own values
  const cv = clientResolver(data);
  const rows: Cell[][] = [["Day", ...CLIENT_SCHEDULE_HEADERS, ...(cv ? [...CLIENT_ROOM_HEADERS, "activities", "task_priority"] : [])]];
  // THE DAILY LIST (Josh, 2026-12-17): Monday's whole list, then Tuesday's… — each day only the
  // rooms and tasks done that day, so "office A on Monday only, office B on Tuesday only" needs no
  // explaining. A schedule with no days picked is written once, its Day left blank.
  for (const day of listDays(week)) {
    const doc = buildScheduleDoc(data, rules, sched, day == null ? {} : { day });
    const hours = `${doc.shiftStart} – ${doc.shiftEnd}`;
    // every stop in the order the day happens — the rooms, and each round's visits where the round falls
    // (↻ with the room's own stop number). Building, floor and department are the ROOM's own (Josh:
    // "separate it out by floor and by department"), so a sheet sorts cleanly by any of them.
    let nth = 0;
    for (const r of dayStops(doc)) {
      const sp = byId.get(r.spaceId);
      rows.push([
        day == null ? "" : DAY_NAME[day],
        ++nth, r.round ? `↻ ${r.order}` : r.order, r.round ? (r.roundLabel ?? "Round") : "Clean",
        opts?.includeMinutes ? r.startTime : UNREPORTED, txt(r.roomNumber), txt(r.roomName), txt(r.roomType),
        Math.round(Number(sp?.squareFeet) || 0) || "",
        r.tasks.join(" + "), r.priority, opts?.includeMinutes ? r.minutes : UNREPORTED,
        txt(doc.num), txt(doc.name), txt(doc.shift), hours,
        txt(sp?.building) || txt(doc.building), txt(sp?.floor) || txt(doc.floor), txt(sp?.department),
        ...stopDays(data, rules, sched.id, week, r),
        ...(cv ? [...clientRoomCells(cv, sp, r.roomType, txt(doc.building)), clientActivities(cv, r.tasks, r.roomType, Boolean(r.generalClean)), cv.taskPriority] : [])
      ]);
    }
  }
  return rows;
}

/** the days a schedule's list is written out for, Monday first — [null] (one list, no day) when its days are not picked */
function listDays(week: DayPlan | null): (number | null)[] {
  const days = week ? WEEK.filter((d) => week.days.includes(d)) : [];
  return days.length ? days : [null];
}

/** the days one stop is made, as day numbers — null when the schedule is not planned by day */
function stopDayList(
  data: ClassicData, rules: Rules, scheduleId: string, week: DayPlan | null,
  r: { spaceId: string; round?: boolean; taskIds?: string[] }
): number[] | null {
  if (!week) return null;
  if (week.fixed) return week.days;
  if (!r.round) return week.daysOf(r.spaceId);
  const ids = r.taskIds ?? [];
  return week.days.filter((d) => ids.some((t) => week.daysOf(r.spaceId, t).includes(d)));
}

/**
 * For a schedule planned by day: the days one stop is made ("Mon–Fri"), and its tasks that are not
 * done on every one of those days ("High Dusting: Mon"). Two blanks when it is not planned by day.
 */
function stopDays(
  data: ClassicData, rules: Rules, scheduleId: string, week: DayPlan | null,
  r: { spaceId: string; round?: boolean; taskIds?: string[] }
): [string, string] {
  if (!week) return ["", ""];
  if (week.fixed) return [daysWords(week.days), ""];
  const cov = coverageForSpace(data, r.spaceId).find((c) => c.scheduleId === scheduleId);
  const ids = r.round ? (r.taskIds ?? []) : splitRounds(rules, cov?.tasks ?? []).now;
  // a round visit is made on the days any of its tasks is due; the room's own stop on the room's days
  const days = r.round ? week.days.filter((d) => ids.some((t) => week.daysOf(r.spaceId, t).includes(d))) : week.daysOf(r.spaceId);
  const own = ids.map((t) => ({ t, on: week.daysOf(r.spaceId, t) })).filter((x) => x.on.length !== days.length)
    .map((x) => `${rules.tasks.find((t) => t.id === x.t)?.label ?? x.t}: ${daysWords(x.on)}${week.cadence(r.spaceId, x.t) ? ` (${week.cadence(r.spaceId, x.t)})` : ""}`);
  return [daysWords(days), own.join(" · ")];
}

/** every room stop on a schedule in the order the day happens — the room-by-room run with each round's visits where the round falls */
function dayStops(doc: ReturnType<typeof buildScheduleDoc>) {
  return doc.timeline.flatMap((i) => (i.kind === "room" ? [i.row] : []));
}

export function schedulesWorkbookSheets(data: ClassicData, rules: Rules): NamedSheet[] {
  const spaces = data.v7.spaces ?? [];
  const byId = new Map(spaces.map((sp) => [sp.id, sp]));
  // each sheet: the columns it always had, then the week (Mon … Sun), then the client's own values
  const cv = clientResolver(data);
  const schedRows: Cell[][] = [[...SCHEDULES_SHEET_HEADERS, "Week", ...DAY_HEADERS, ...(cv ? ["campus"] : [])]];
  const stopRows: Cell[][] = [[...STOPS_SHEET_HEADERS, ...DAY_HEADERS, ...(cv ? [...CLIENT_ROOM_HEADERS] : [])]];
  const taskRows: Cell[][] = [[...TASK_MINUTES_HEADERS, ...DAY_HEADERS, ...(cv ? ["activity", "task_priority"] : [])]];
  const nsRows: Cell[][] = [[...SCHEDULE_TASKS_HEADERS, ...(cv ? ["activity"] : [])]];
  const breakRows: Cell[][] = [[...BREAKS_HEADERS]];
  const dailyRows: Cell[][] = [[...DAILY_LIST_HEADERS, ...(cv ? [...CLIENT_ROOM_HEADERS, "activities", "task_priority"] : [])]];

  for (const sched of data.v7.schedules ?? []) {
    const doc = buildScheduleDoc(data, rules, sched);
    const week = planDays(data, rules, sched);

    // THE DAILY LIST: this schedule's Monday, then its Tuesday… — only what is done that day, with
    // that day's times and minutes
    for (const day of listDays(week)) {
      const dd = day == null ? doc : buildScheduleDoc(data, rules, sched, { day });
      let nth = 0;
      for (const r of dayStops(dd)) {
        const sp = byId.get(r.spaceId);
        const end = parseClock(r.startTime);
        dailyRows.push([
          day == null ? "" : DAY_NAME[day], ++nth, txt(dd.num), txt(dd.name), r.order, r.startTime,
          end == null ? "" : formatClock(end + r.minutes),
          txt(r.roomNumber), txt(r.roomName), txt(sp?.building), txt(sp?.floor),
          txt(sp?.department), txt(r.roomType), Number(sp?.squareFeet) || "",
          PRIORITY_NUM[r.priority], r.tasks.join(" + "), r.minutes,
          r.round ? (r.roundLabel ?? "Round") : "Clean",
          ...(cv ? [...clientRoomCells(cv, sp, r.roomType, txt(dd.building)), clientActivities(cv, r.tasks, r.roomType, Boolean(r.generalClean)), cv.taskPriority] : [])
        ]);
      }
    }
    schedRows.push([
      txt(doc.num), txt(doc.name), txt(doc.shift), txt(doc.shiftStart),
      txt(doc.shiftEnd), daysText(sched.days), txt(sched.employee),
      Number(sched.targetHours) || 8, doc.totals.rooms, doc.totals.roomMinutes,
      doc.totals.nonSpaceMinutes, doc.totals.breakMinutes, doc.totals.totalMinutes,
      // "5-day" / "7-day" (or "3-day", "weekend") and a Y / N for each day the schedule runs
      week ? weekWords(week.days) : "", ...dayCells(week ? week.days : null),
      ...(cv ? [cv.campus] : [])
    ]);

    // every stop in the order the day happens: the rooms, and each round's visits where the round
    // falls (same Stop #, "Visit" says which round)
    for (const r of dayStops(doc)) {
      const sp = byId.get(r.spaceId);
      const end = parseClock(r.startTime);
      stopRows.push([
        txt(doc.num), txt(doc.name), r.order, r.startTime,
        end == null ? "" : formatClock(end + r.minutes),
        txt(r.roomNumber), txt(r.roomName), txt(sp?.building), txt(sp?.floor),
        txt(sp?.department), txt(r.roomType), Number(sp?.squareFeet) || "",
        PRIORITY_NUM[r.priority], r.tasks.join(" + "), r.minutes,
        r.round ? (r.roundLabel ?? "Round") : "Clean",
        ...stopDays(data, rules, sched.id, week, r),
        ...dayCells(stopDayList(data, rules, sched.id, week, r)),
        ...(cv ? clientRoomCells(cv, sp, r.roomType, txt(doc.building)) : [])
      ]);
      // per-task minutes: the engine's own itemized lines for this visit
      if (sp) {
        const cov = coverageForSpace(data, sp.id).find((c) => c.scheduleId === sched.id);
        if (cov) {
          const { now } = splitRounds(rules, cov.tasks);
          // a round visit prices its own tasks ONCE — the other rounds have their own rows
          const { lines } = computeMinutes(rules, sp, r.round
            ? { tasks: r.taskIds ?? [], includeBase: false, perVisit: true }
            : { tasks: now, includeBase: cov.primary });
          let sum = 0;
          // a task's own days where the schedule is planned by day (High Dusting: Mon only); the
          // General Clean and anything without days of its own goes with the visit
          const visitDays = stopDayList(data, rules, sched.id, week, r);
          const taskDays = (name: string): number[] | null => {
            if (!week || !visitDays || week.fixed) return visitDays;
            // only a task this schedule was GIVEN in the room has days of its own — a step of the
            // General Clean (Trash Pull, Mopping…) is done whenever the room is
            const id = rules.tasks.find((t) => t.label === name)?.id;
            const given = r.round ? (r.taskIds ?? []) : now;
            return id && given.includes(id) ? week.daysOf(sp.id, id).filter((d) => visitDays.includes(d)) : visitDays;
          };
          const clientTask = (name: string): Cell[] => (cv ? [cv.activity(name, r.roomType).value, cv.taskPriority] : []);
          for (const l of lines) {
            const name = lineTaskName(l.label);
            taskRows.push([txt(doc.num), r.order, txt(r.roomNumber), name, r1(l.minutes), ...dayCells(taskDays(name)), ...clientTask(name)]);
            sum += l.minutes;
          }
          // the per-room minimum can top the raw lines up — say so, so the
          // task rows always sum to the stop's minutes
          if (r.minutes - sum >= 0.5) {
            taskRows.push([txt(doc.num), r.order, txt(r.roomNumber), "Room minimum top-up", r1(r.minutes - sum), ...dayCells(visitDays), ...clientTask("Room minimum top-up")]);
          }
        }
      }
    }

    for (const t of [...doc.startDuties, ...doc.nonSpace, ...doc.endDuties]) {
      const raw = data.nonSpace.find((x) => x.id === t.id);
      nsRows.push([
        txt(doc.num), txt(raw?.name ?? t.name), Number(raw?.count) || "",
        t.minutes, t.linkedRooms.join(", "),
        ...(cv ? [cv.activity(txt(raw?.name ?? t.name)).value] : [])
      ]);
    }

    for (const b of doc.breaks) {
      breakRows.push([txt(doc.num), txt(b.label), b.startTime, b.endTime, b.minutes, b.afterRow]);
    }
  }

  return [
    // first, because it is the one the client reads: every schedule's week, a day at a time
    { name: "Daily List", rows: dailyRows },
    { name: "Schedules", rows: schedRows },
    { name: "Room Stops", rows: stopRows },
    { name: "Task Minutes", rows: taskRows },
    { name: "Schedule Tasks", rows: nsRows },
    { name: "Breaks", rows: breakRows },
    // with the client's value list loaded: what was sent as what, and what still needs a pick
    ...(cv ? [{ name: "Client Values", rows: clientValueRows(data, rules) }] : [])
  ];
}
