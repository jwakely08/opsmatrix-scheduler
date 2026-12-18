// THE AGENT CONSOLE (Josh, 2026-12-17: "an ultimate game controller… it doesn't actually have to
// navigate to make changes and click on things").
//
// A list of commands, as JSON, run in one go against the workspace: read the schedules and rooms,
// build and reorder schedules, change room details — the same things the screens do, through the
// very same functions (classicStore.ts), so the minutes, the duties and the days follow exactly as
// they do after a tap. Nothing here is a second way of changing the data.
//
//   • ALL OR NOTHING: if any command in the list cannot be done, none of them is saved, and the
//     answer says which one and why.
//   • CHECK FIRST: with `check`, everything is worked out and reported and nothing is saved.
//   • A saved list is ONE entry in History (MapsApp.commit), so ↶ Undo takes the whole list back.
//   • Rooms are named by room number (with `building` / `floor` when a number is used twice) or by
//     "id:<the room's id>"; schedules by name or id. A name that fits more than one is refused —
//     nothing is ever guessed.
//
// Pure: `runConsole` changes the copy it is given and returns the answer. agentConsole.test.ts.
import {
  addRoomsToSchedule, applyRoomPatch, coverageForSpace, createSchedule, deleteSchedule, duplicateSpace, nonSpaceTaskMinutes,
  notCleaned, spaceIncomplete, refreshScheduleCoverage, removeRoomsFromSchedule, schedName, setCoverage, setScheduleNote, syncSpaceMinutes,
  uncovered, FLOOR_TYPES,
  type ClassicData, type ClassicSchedule, type ClassicSpace
} from "./classicStore";
import {
  autoTasksForSpace, includedTasksFor, isFloorCareTask, nonSpaceOccurrenceMinutes, rawSpaceTasks, requiredTasks,
  spaceCleanability, typeIdFromLabel, typeIdFromLabelStrict, SHIFT_NAMES, type Rules
} from "./rules";
import { DAY_SHORT, evenOutDays, planDays, runningDays, setItemDays, setScheduleDays, setWeekendSame } from "./dayPlan";
import { buildScheduleDoc, formatClock, scheduleCapacity, shiftFor } from "./scheduleDoc";
import { paidClock, schedInfo } from "./schedList";
import { isHexColor } from "./schedColors";
import { mergeFromList } from "./listMerge";
import { cantUndo, headline, readLog } from "./history";
import { undoEntry, undoWords } from "./historyUndo";
import type { RouteStore } from "./routes";
import type { FcStore } from "./floorcare";
import type { StudioSet } from "./studioSets";
import { syncPlansToRooms } from "./planFollow";
import { Refused, list, low, no, oneOf, round1, word } from "./consoleKit";
import { MORE_HELP, MORE_READS, moreCommands } from "./agentConsoleMore";

type Cmd = Record<string, unknown> & { do?: unknown };
export interface StepResult { n: number; do: string; ok: boolean; said?: string; data?: unknown; error?: string }
export interface ConsoleResult {
  ok: boolean;
  /** how many commands changed something */
  changes: number;
  /** set by the caller: the changes were saved */
  saved: boolean;
  checkOnly: boolean;
  results: StepResult[];
  error?: string;
}

/**
 * The stores a room merge reaches besides the rooms and schedules: route schedules, floor-care
 * schedules and the floor maps' traced sets. The caller hands them over; a merge changes them here.
 */
export interface ConsoleSide { routes: RouteStore; floorCare: FcStore; sets: StudioSet[] }
/** what a run changed OUTSIDE the main store — the caller saves these too */
export interface ConsoleEffects {
  /** the floor maps' own copy changed (data.plans) */
  plans: boolean;
  routes: boolean;
  floorCare: boolean;
  /** traced sets to save */
  sets: StudioSet[];
  /** the stores as they are now, when a merge touched them */
  side: ConsoleSide | null;
  /** the run was ONE undo from History: save it as that */
  undo: { id: string; note: string; rooms: string[] } | null;
  /** Scope was changed: the rulebook to save (the rooms and schedules in `data` already follow it) */
  rules: Rules | null;
}
export interface ConsoleOpts {
  check?: boolean;
  /** asked for only when a merge needs them */
  side?: () => ConsoleSide;
  /** filled in by the run */
  effects?: ConsoleEffects;
  /** may this login do that? (accountRole.can) — left out, everything is allowed */
  may?: (what: "settings" | "rooms" | "schedules" | "merge-spaces") => boolean;
  /** Scope changed: test the rooms still waiting for a room type again (roomListImport.resolvePendingRoomTypes) */
  pending?: (spaces: ClassicSpace[], next: Rules) => void;
}
export const noEffects = (): ConsoleEffects => ({ plans: false, routes: false, floorCare: false, sets: [], side: null, undo: null, rules: null });
export type ConsoleWorld = ReturnType<typeof world>;
export type ConsoleCmd = Cmd;

/** commands that only read — anything else changes the workspace */
const READS = new Set(["help", "summary", "schedules", "schedule", "rooms", "unassigned", "room", "roomtypes", "sheet", "week", "tasks", "shifts", "workers", "history", ...MORE_READS]);


export const CONSOLE_HELP = {
  how: [
    "Send a JSON list of commands. They run in order, all or nothing: if one cannot be done, none is saved.",
    "Add check:true (or press Check only) to see what would happen without saving.",
    "A saved list is one entry in History — Undo there takes the whole list back.",
    "Rooms: by room number (add building / floor to the command when a number is used twice) or \"id:<room id>\". Schedules: by name or id.",
    "Days: Mon Tue Wed Thu Fri Sat Sun (or 1-6 and 0 for Sunday)."
  ],
  read: {
    "summary": {},
    "schedules": {},
    "schedule": { schedule: "102" },
    "sheet": { schedule: "102", day: "Mon" },
    "week": { schedule: "102" },
    "rooms": { where: { building: "", floor: "", department: "", type: "", floorType: "", schedule: "102 | none", search: "", attention: false }, limit: 500 },
    "room": { room: "N-101" },
    "unassigned": { where: { floor: "3" } },
    "roomtypes": {},
    "tasks": {},
    "shifts": {},
    "workers": {},
    "history": { limit: 30 }
  },
  change: {
    "schedule.create": { name: "118", shift: "1st Shift", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], rooms: [] },
    "schedule.rename": { schedule: "118", name: "118 East" },
    "schedule.delete": { schedule: "118" },
    "schedule.days": { schedule: "102", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] },
    "schedule.weekend": { schedule: "102", same: true },
    "schedule.evenout": { schedule: "102" },
    "schedule.shift": { schedule: "102", shift: "2nd Shift" },
    "schedule.worker": { schedule: "102", worker: "" },
    "schedule.color": { schedule: "102", color: "#1f77b4" },
    "schedule.note": { schedule: "102", text: "" },
    "schedule.add": { schedule: "102", rooms: ["N-101"], move: false, after: "N-100" },
    "schedule.remove": { schedule: "102", rooms: ["N-101"] },
    "schedule.move": { rooms: ["N-101"], to: "103", after: "N-200" },
    "schedule.order": { schedule: "102", rooms: ["N-103", "N-102", "N-101"] },
    "schedule.set": { schedule: "102", rooms: ["N-103", "N-102", "N-101"], move: false },
    "schedule.tasks": { schedule: "102", rooms: ["N-101"], generalClean: true, tasks: ["High Dusting"], add: [], remove: [] },
    "room.days": { schedule: "102", rooms: ["N-101"], task: "", days: ["Mon", "Wed", "Fri"], auto: false },
    "duty.add": { schedule: "102", duty: "Discharges", count: 2 },
    "duty.count": { schedule: "102", duty: "Discharges", count: 3 },
    "duty.remove": { schedule: "102", duty: "Discharges" },
    "room.set": { rooms: ["N-101"], set: { roomName: "", roomNumber: "", roomType: "", floorType: "", department: "", squareFeet: 0, fixtureCount: 0, priority: "1 | 2 | 3", cleanable: true, notes: "" } },
    "room.tasks": { rooms: ["N-101"], set: ["High Dusting"], add: [], remove: [], auto: false },
    "room.add": { roomNumber: "N-150", roomName: "", building: "", floor: "", department: "", roomType: "", floorType: "", squareFeet: 0, fixtureCount: 0 },
    "room.copy": { room: "N-101", roomNumber: "N-151" },
    "room.merge": { keep: "N-101", rooms: ["N-102", "N-103"] },
    "history.undo": { id: "<an id from history>" }
  },
  notes: [
    "schedule.add leaves out a room another schedule already cleans, unless move:true (then it moves). It puts new rooms at the end, or after / before the room named.",
    "schedule.order puts the rooms listed first, in that order; rooms not listed keep their order after them. With after / before, the listed rooms go beside that room instead.",
    "schedule.set makes the schedule exactly these rooms in this order: others come off, missing ones go on.",
    "schedule.tasks says what THIS schedule does in a room it has: generalClean true/false, and tasks (the whole list) or add / remove. A task must be one the room has (room.tasks gives a room a task). Only one schedule does a room's General Clean: giving it here takes it from the other. A room not on the schedule yet is put on it for just what is named — that is how a second schedule helps in a room.",
    "room.days puts a room (or, with task, one task in it) on the days named, on that schedule; auto:true hands the choice back to the app. It only applies to something not done every day the schedule runs — week lists them.",
    "room.set takes room, rooms, or where (the same filter as rooms). A room type must be one of roomtypes; a floor type one of: " + FLOOR_TYPES.join(" / ") + ".",
    "room.tasks changes the extra tasks a room needs (tasks lists them); auto:true puts back the ones its room type and floor give it. Schedules that have the room follow.",
    "room.add makes a room with no shape on a floor map — the same as + Add Room. Rooms cannot be deleted from here.",
    "room.merge joins rooms that touch on the same floor map into the one named in keep, as the Room List's merge does. It is slower than other commands.",
    "duty.add / duty.count / duty.remove are a schedule's non-room work (Discharges, Cart Setup — tasks lists them under duties). History does not record duties: take one off with duty.remove.",
    "history lists the saved changes, newest first. history.undo takes one back and must be sent on its own (reads may go with it).",
    "sheet is one day's printed running order with clock times; leave day out for everything on one sheet.",
    "Not here yet: Scope (rates, tasks, breaks, shift hours), floor-care / sanitation / policing schedules, floor plans, printing and file exports."
  ]
};

/** the whole command list: this file's and agentConsoleMore.ts's */
export function consoleHelp() {
  return {
    how: CONSOLE_HELP.how,
    read: { ...CONSOLE_HELP.read, ...MORE_HELP.read },
    change: { ...CONSOLE_HELP.change, ...MORE_HELP.change },
    notes: [...CONSOLE_HELP.notes.filter((n) => !n.startsWith("Not here yet")), ...MORE_HELP.notes]
  };
}

const PRIORITY: Record<string, string> = { "1": "High", "2": "Medium", "3": "Low", high: "High", medium: "Medium", low: "Low" };
const DAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

function dayOf(v: unknown): number {
  if (typeof v === "number" && v >= 0 && v <= 6) return v;
  const s = low(v);
  if (/^[0-6]$/.test(s)) return Number(s);
  const d = DAYS[s.slice(0, 3)];
  return d === undefined ? no(`"${word(v)}" is not a day (use Mon Tue Wed Thu Fri Sat Sun)`) : d;
}

/** the console's world for one run: look-ups built once */
function world(data: ClassicData, rules: Rules) {
  const spaces = () => data.v7.spaces ?? [];
  const schedules = () => (data.v7.schedules ?? []).filter((s) => !s.projectNoteId);
  let byNumber: Map<string, ClassicSpace[]> | null = null;
  let byId: Map<string, ClassicSpace> | null = null;
  const index = () => {
    if (byNumber && byId) return;
    byNumber = new Map(); byId = new Map();
    for (const sp of spaces()) {
      byId.set(String(sp.id), sp);
      const k = low(sp.roomNumber);
      if (k) byNumber.set(k, [...(byNumber.get(k) ?? []), sp]);
    }
  };
  const stale = () => { byNumber = null; byId = null; };
  const place = (sp: ClassicSpace) => [word(sp.building), word(sp.floor) && "floor " + word(sp.floor)].filter(Boolean).join(", ") || "no building";

  function room(ref: unknown, c: Cmd): ClassicSpace {
    index();
    const raw = word(ref);
    if (!raw) no("a room is missing");
    if (/^id:/i.test(raw)) return byId!.get(raw.slice(3).trim()) ?? no(`no room has the id ${raw.slice(3).trim()}`);
    let found = byNumber!.get(raw.toLowerCase()) ?? [];
    if (!found.length) return byId!.get(raw) ?? no(`no room is numbered ${raw}`);
    const b = low(c.building), f = low(c.floor);
    if (found.length > 1 && (b || f)) found = found.filter((sp) => (!b || low(sp.building) === b) && (!f || low(sp.floor) === f));
    if (found.length === 1) return found[0];
    if (!found.length) no(`no room numbered ${raw} is in that building / floor`);
    return no(`${found.length} rooms are numbered ${raw} (${found.map((sp) => place(sp) + " = id:" + sp.id).join("; ")}) — add building / floor to the command, or use the id`);
  }
  const rooms = (refs: unknown, c: Cmd): ClassicSpace[] => {
    const out = list(refs).map((r) => room(r, c));
    const seen = new Set<string>();
    for (const sp of out) { if (seen.has(sp.id)) no(`room ${word(sp.roomNumber) || sp.id} is listed twice`); seen.add(sp.id); }
    return out;
  };
  function schedule(ref: unknown): ClassicSchedule {
    const raw = word(ref);
    if (!raw) no("a schedule is missing");
    const all = schedules();
    const byIdHit = all.find((s) => s.id === raw);
    if (byIdHit) return byIdHit;
    const hits = all.filter((s) => low(schedName(s)) === raw.toLowerCase());
    if (hits.length === 1) return hits[0];
    if (!hits.length) return no(`no schedule is called ${raw}`);
    return no(`${hits.length} schedules are called ${raw} (ids ${hits.map((s) => s.id).join(", ")}) — use the id`);
  }
  const namesOn = (sp: ClassicSpace) => coverageForSpace(data, sp.id)
    .map((c) => schedules().find((s) => s.id === c.scheduleId)).filter(Boolean).map((s) => schedName(s!));

  function matching(where: unknown): ClassicSpace[] {
    const w = (where && typeof where === "object" ? where : {}) as Record<string, unknown>;
    const eq = (k: string, v: unknown) => !word(w[k]) || low(v) === low(w[k]);
    const q = low(w.search);
    const sched = word(w.schedule);
    const on = sched && low(sched) !== "none" ? new Set(schedule(sched).spaceOrder ?? []) : null;
    return spaces().filter((sp) =>
      eq("building", sp.building) && eq("floor", sp.floor) && eq("department", sp.department) &&
      eq("type", sp.roomType) && eq("floorType", sp.floorType) &&
      (!q || [sp.roomNumber, sp.roomName, sp.roomType, sp.department].some((v) => low(v).includes(q))) &&
      // red on the Max Space map: something is still to be filled in
      (w.attention !== true || spaceIncomplete(sp, rules).length > 0) &&
      (!sched || (on ? on.has(sp.id) : coverageForSpace(data, sp.id).length === 0)));
  }

  const task = (ref: unknown) => oneOf(rules.tasks, ref, "a task", "tasks");
  const duty = (ref: unknown) => oneOf(rules.nonSpaceDefs, ref, "a duty", "tasks");
  const taskName = (id: string) => rules.tasks.find((t) => t.id === id)?.label ?? id;
  const shiftNames = () => [...new Set([...SHIFT_NAMES,
    ...((data.v7 as { shifts?: { name?: unknown; active?: boolean }[] }).shifts ?? []).filter((x) => x.active !== false).map((x) => word(x.name)).filter(Boolean)])];
  const dutiesOn = (s: ClassicSchedule) => (data.nonSpace ?? []).filter((t) => t.scheduleId === s.id);
  /** what one schedule does in one room */
  const does = (s: ClassicSchedule, sp: ClassicSpace) => {
    const c = coverageForSpace(data, sp.id).find((x) => x.scheduleId === s.id);
    return { generalClean: !!c?.primary, tasks: (c?.tasks ?? []).map(taskName) };
  };

  const roomOut = (sp: ClassicSpace, full = true) => ({
    id: sp.id, number: word(sp.roomNumber), name: word(sp.roomName), type: word(sp.roomType),
    minutes: round1(Number(sp.estimatedCleaningMinutes) || 0),
    ...(full ? {
      building: word(sp.building), floor: word(sp.floor), department: word(sp.department), floorType: word(sp.floorType),
      squareFeet: Number(sp.squareFeet) || 0, fixtureCount: Number(sp.fixtureCount) || 0,
      priority: sp.priority ? ({ High: 1, Medium: 2, Low: 3 } as Record<string, number>)[String(sp.priority)] ?? null : null,
      cleanable: spaceCleanability(rules, sp as never) !== "Non-cleanable",
      schedules: namesOn(sp)
    } : {})
  });
  /** one room, with its tasks and who does each */
  const roomFull = (sp: ClassicSpace) => {
    const left = uncovered(data, rules, sp);
    return {
      ...roomOut(sp),
      onFloorMap: Array.isArray(sp.visualPts) && sp.visualPts.length > 2,
      // WHY A ROOM IS RED in Max Space (Josh, 2026-12-18: "will not turn blue from red… I don't know
      // why"): exactly what the map goes by — empty means it is not red. A room type of "Other" counts
      // as no room type; square feet of 0 as none.
      cleanedByEvs: !notCleaned(rules, sp),
      redOnMap: spaceIncomplete(sp, rules).length > 0,
      missing: spaceIncomplete(sp, rules),
      tasks: requiredTasks(rules, sp).map(taskName),
      doneBy: coverageForSpace(data, sp.id).map((c) => ({
        schedule: schedName(schedules().find((s) => s.id === c.scheduleId)), generalClean: c.primary, tasks: c.tasks.map(taskName)
      })),
      nobodyDoes: { generalClean: left.baseUncovered, tasks: left.tasks.map(taskName) }
    };
  };

  function schedOut(s: ClassicSchedule) {
    const info = schedInfo(data, rules, s);
    const clock = paidClock(info.minutes, scheduleCapacity(data, rules, s));
    const week = planDays(data, rules, s);
    return {
      id: s.id, name: schedName(s), shift: word(s.shift), worker: word(s.employee), color: word(s.color), kind: info.kind,
      days: runningDays(s).map((d) => DAY_SHORT[d]),
      ...(week?.canDiffer ? { weekendSame: week.weekendSame } : {}),
      rooms: info.members.length, where: info.where,
      hours: round1(clock.minutes / 60), of: round1(clock.of / 60), over: clock.minutes > clock.of,
      ...(week && !week.fixed ? { dayMinutes: Object.fromEntries(week.days.map((d) => [DAY_SHORT[d], Math.round(week.minutes[d])])) } : {}),
      duties: dutiesOn(s).map((t) => ({ name: word(t.name), ...(Number(t.count) > 0 ? { count: Number(t.count) } : {}), minutes: Math.round(nonSpaceTaskMinutes(t)) })),
      note: word(s.notes)
    };
  }
  return { spaces, schedules, room, rooms, schedule, matching, roomOut, roomFull, schedOut, stale, task, duty, taskName, shiftNames, dutiesOn, does };
}

/** put `ids` (already on the schedule) beside `anchor`, or at the front / end */
function place(s: ClassicSchedule, ids: string[], where: { after?: string; before?: string; first?: boolean; end?: boolean }) {
  const moving = new Set(ids);
  const rest = (s.spaceOrder ?? []).filter((id) => !moving.has(id));
  let at = where.end ? rest.length : 0;
  if (where.after !== undefined) { const i = rest.indexOf(where.after); if (i < 0) no("the room named in after is not on that schedule"); at = i + 1; }
  else if (where.before !== undefined) { const i = rest.indexOf(where.before); if (i < 0) no("the room named in before is not on that schedule"); at = i; }
  rest.splice(at, 0, ...ids);
  s.spaceOrder = rest;
}

/**
 * Run a list of commands on `data` (a copy the caller owns — it is changed in place). The answer
 * says, for every command, what it did or why it could not. When `ok` is false the copy must be
 * thrown away.
 */
export function runConsole(data: ClassicData, rulesIn: Rules, input: unknown, opts: ConsoleOpts = {}): ConsoleResult {
  const fx = opts.effects ?? noEffects();
  // Scope can change part-way down a list: every command after that reads the new rulebook
  let rules = rulesIn;
  const out: ConsoleResult = { ok: true, changes: 0, saved: false, checkOnly: !!opts.check, results: [] };
  let cmds: Cmd[];
  try {
    const parsed = typeof input === "string" ? JSON.parse(input.trim() || "[]") : input;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && Array.isArray((parsed as { commands?: unknown }).commands)) {
      if ((parsed as { check?: unknown }).check === true) out.checkOnly = true;
      cmds = (parsed as { commands: Cmd[] }).commands;
    } else cmds = (Array.isArray(parsed) ? parsed : [parsed]) as Cmd[];
  } catch (e) {
    return { ...out, ok: false, error: "That is not JSON: " + String((e as Error).message) + ' — send a list like [{"do":"schedules"}], or [{"do":"help"}] to see every command.' };
  }
  if (!cmds.length) return { ...out, ok: false, error: 'Nothing to run. Send [{"do":"help"}] to see every command.' };
  let w = world(data, rules);

  cmds.forEach((c, i) => {
    const name = word(c && typeof c === "object" ? c.do : "");
    const step: StepResult = { n: i + 1, do: name, ok: true };
    if (!out.ok) { out.results.push({ ...step, ok: false, error: "not run — an earlier command could not be done" }); return; }
    try {
      if (!c || typeof c !== "object" || !name) no('each command needs "do" (send {"do":"help"} for the list)');
      const changed = (said: string) => { step.said = said; out.changes++; w.stale(); };
      switch (name) {
        case "help": step.data = consoleHelp(); break;
        case "summary": {
          const cleaned = w.spaces().filter((sp) => !notCleaned(rules, sp));
          step.data = {
            rooms: w.spaces().length, schedules: w.schedules().length,
            cleanedRooms: cleaned.length,
            onNoSchedule: cleaned.filter((sp) => coverageForSpace(data, sp.id).length === 0).length
          };
          break;
        }
        case "schedules": step.data = w.schedules().map(w.schedOut); break;
        case "schedule": {
          const s = w.schedule(c.schedule);
          const members = (s.spaceOrder ?? []).map((id) => w.spaces().find((sp) => sp.id === id)).filter(Boolean) as ClassicSpace[];
          step.data = { ...w.schedOut(s), roomList: members.map((sp, n) => ({ stop: n + 1, ...w.roomOut(sp, false), floor: word(sp.floor), department: word(sp.department), ...w.does(s, sp) })) };
          break;
        }
        case "rooms": case "unassigned": {
          const where = name === "unassigned" ? { ...((c.where as object) ?? {}), schedule: "none" } : c.where;
          let found = w.matching(where);
          if (name === "unassigned") found = found.filter((sp) => !notCleaned(rules, sp));
          const limit = Math.max(1, Number(c.limit) || 500);
          step.data = { count: found.length, shown: Math.min(found.length, limit), rooms: found.slice(0, limit).map((sp) => w.roomOut(sp)) };
          break;
        }
        case "room": step.data = w.roomFull(w.room(c.room, c)); break;
        case "roomtypes": step.data = { roomTypes: rules.roomTypes.map((t) => t.label), floorTypes: FLOOR_TYPES }; break;
        case "tasks": step.data = {
          tasks: rules.tasks.map((t) => ({ id: t.id, name: t.label, floorCare: isFloorCareTask(rules, t.id) })),
          duties: rules.nonSpaceDefs.map((d) => ({ id: d.id, name: d.label, minutesEach: nonSpaceOccurrenceMinutes(rules, d), when: d.position ?? "anytime" }))
        }; break;
        case "shifts": step.data = w.shiftNames().map((n) => {
          const h = shiftFor(data, { shift: n } as ClassicSchedule);
          return { name: n, starts: formatClock(h.start), ends: formatClock(h.end) };
        }); break;
        case "workers": step.data = (data.v7.employees ?? []).map((e) => ({ id: e.id, name: word(e.displayName), shift: word(e.shift) })); break;
        case "history": {
          const log = [...readLog(data.v7)].reverse();
          const limit = Math.max(1, Number(c.limit) || 30);
          step.data = {
            count: log.length,
            entries: log.slice(0, limit).map((e) => {
              const h = headline(e), cant = cantUndo(e);
              return { id: e.id, at: e.at, who: word(e.who), what: h.title, ...(h.sub ? { detail: h.sub } : {}), records: e.changes.length, canUndo: !cant, ...(cant ? { why: cant } : {}) };
            })
          };
          break;
        }
        case "sheet": {
          const s = w.schedule(c.schedule);
          const day = c.day === undefined || word(c.day) === "" ? undefined : dayOf(c.day);
          const runs = runningDays(s);
          if (day !== undefined && !runs.length) no(`${schedName(s)} has no days picked, so it has one sheet — leave day out`);
          if (day !== undefined && !runs.includes(day)) no(`${schedName(s)} does not run on ${DAY_SHORT[day]} (it runs ${runs.map((d) => DAY_SHORT[d]).join(" ")})`);
          const doc = buildScheduleDoc(data, rules, s, day === undefined ? {} : { day });
          step.data = {
            schedule: schedName(s), ...(day !== undefined ? { day: DAY_SHORT[day] } : {}),
            shift: doc.shift, starts: doc.shiftStart, ends: doc.shiftEnd, roomsEnd: doc.roomsEnd, dayEnd: doc.dayEnd,
            stops: doc.timeline.map((t) =>
              t.kind === "room" ? {
                at: t.row.startTime, what: t.row.round ? "round stop" : "room", stop: t.row.order, id: t.row.spaceId,
                number: t.row.roomNumber, name: t.row.roomName, type: t.row.roomType, tasks: t.row.tasks, minutes: round1(t.row.minutes)
              }
                : t.kind === "break" ? { at: t.brk.startTime, what: "break", name: t.brk.label, minutes: t.brk.minutes, unpaid: t.brk.unpaid }
                  : t.kind === "duty" ? { at: t.duty.startTime, what: "duty", name: t.duty.name, minutes: round1(t.duty.minutes) }
                    : { at: t.round.startTime, what: "round", name: t.round.label, minutes: round1(t.round.minutes) }),
            anytimeDuties: doc.nonSpace.map((n) => ({ name: n.name, minutes: round1(n.minutes) })),
            totals: {
              rooms: doc.totals.rooms, roomMinutes: Math.round(doc.totals.roomMinutes), dutyMinutes: Math.round(doc.totals.nonSpaceMinutes),
              breakMinutes: doc.totals.breakMinutes, paidMinutes: Math.round(doc.totals.paidMinutes), paidShiftMinutes: doc.totals.paidShiftMinutes,
              over: doc.totals.overShift
            }
          };
          break;
        }
        case "week": {
          const s = w.schedule(c.schedule);
          const plan = planDays(data, rules, s);
          if (!plan) { step.data = { planned: false }; step.said = `${schedName(s)} has no days picked — every day is the same sheet`; break; }
          const num = (id: string) => word(w.spaces().find((sp) => sp.id === id)?.roomNumber) || "id:" + id;
          step.data = {
            planned: true, days: plan.days.map((d) => DAY_SHORT[d]),
            ...(plan.canDiffer ? { weekendSame: plan.weekendSame } : {}),
            minutes: Object.fromEntries(plan.days.map((d) => [DAY_SHORT[d], Math.round(plan.minutes[d])])),
            rooms: Object.fromEntries(plan.days.map((d) => [DAY_SHORT[d], plan.rooms[d]])),
            // only what is NOT done every running day — everything else is on every sheet
            canMove: plan.items.map((it) => ({
              room: num(it.spaceId), ...(it.kind === "task" ? { task: it.what } : {}), howOften: it.freq,
              days: it.days.map((d) => DAY_SHORT[d]), couldBe: it.cand.map((d) => DAY_SHORT[d]), pickedByHand: it.hand,
              minutes: round1(it.minutes), ...(it.cadence ? { cadence: it.cadence } : {})
            }))
          };
          break;
        }

        case "schedule.create": {
          const nm = word(c.name) || no("the new schedule needs a name");
          if (w.schedules().some((s) => low(schedName(s)) === nm.toLowerCase())) no(`a schedule called ${nm} already exists`);
          const s = createSchedule(data, nm, word(c.shift) || "1st Shift", "");
          if (c.days !== undefined) setScheduleDays(data, rules, s.id, list(c.days).map(dayOf));
          let added = 0;
          if (list(c.rooms).length) {
            const ids = w.rooms(c.rooms, c).map((sp) => sp.id);
            added = addRoomsToSchedule(data, rules, s.id, ids).added.length;
            place(s, ids.filter((id) => (s.spaceOrder ?? []).includes(id)), { first: true });
          }
          step.data = { id: s.id };
          changed(`made schedule ${nm}` + (added ? ` with ${added} rooms` : ""));
          break;
        }
        case "schedule.rename": {
          const s = w.schedule(c.schedule);
          const nm = word(c.name) || no("the new name is missing");
          if (w.schedules().some((x) => x.id !== s.id && low(schedName(x)) === nm.toLowerCase())) no(`a schedule called ${nm} already exists`);
          const was = schedName(s);
          s.name = nm;
          changed(`${was} is now called ${nm}`);
          break;
        }
        case "schedule.delete": {
          const s = w.schedule(c.schedule);
          const n = (s.spaceOrder ?? []).length;
          deleteSchedule(data, s.id);
          changed(`deleted schedule ${schedName(s)} (${n} rooms are on no schedule now, unless another has them)`);
          break;
        }
        case "schedule.days": {
          const s = w.schedule(c.schedule);
          const days = list(c.days).map(dayOf);
          if (setScheduleDays(data, rules, s.id, days)) changed(`${schedName(s)} runs ${runningDays(s).map((d) => DAY_SHORT[d]).join(" ") || "with no days set"}`);
          else step.said = "already so";
          break;
        }
        case "schedule.note": {
          const s = w.schedule(c.schedule);
          if (setScheduleNote(data, s.id, String(c.text ?? ""))) changed(`note on ${schedName(s)} ${word(c.text) ? "written" : "cleared"}`);
          else step.said = "already so";
          break;
        }
        case "schedule.add": case "schedule.move": {
          const s = w.schedule(name === "schedule.move" ? c.to : c.schedule);
          const picked = w.rooms(c.rooms, c);
          if (!picked.length) no("no rooms were listed");
          const move = name === "schedule.move" || c.move === true;
          const anchor = c.after !== undefined ? { after: w.room(c.after, c).id } : c.before !== undefined ? { before: w.room(c.before, c).id } : c.first === true ? { first: true } : { end: true };
          const wasOn = new Set(s.spaceOrder ?? []);
          const r = addRoomsToSchedule(data, rules, s.id, picked.map((sp) => sp.id));
          let moved = 0;
          const left: string[] = [];
          for (const sp of picked) {
            if ((s.spaceOrder ?? []).includes(sp.id)) continue;
            const num = word(sp.roomNumber) || sp.id;
            if (notCleaned(rules, sp)) { left.push(num + " (not cleaned by EVS)"); continue; }
            if (!move) { left.push(num + " (on " + (coverageForSpace(data, sp.id).filter((x) => x.primary).map((x) => schedName(w.schedules().find((y) => y.id === x.scheduleId))).join(", ") || "another schedule") + " — add move:true to move it)"); continue; }
            // the way a tap moves a room: this schedule takes its General Clean and whatever nobody does
            setCoverage(data, sp.id, s.id, true, uncovered(data, rules, sp).tasks.filter((t) => !isFloorCareTask(rules, t)));
            moved++;
          }
          if (name === "schedule.move" && left.length) no("could not move: " + left.join("; "));
          // with a place named, every listed room goes there; with none, only the new ones go to the end
          const now = picked.map((sp) => sp.id).filter((id) => (s.spaceOrder ?? []).includes(id) && (!("end" in anchor) || !wasOn.has(id)));
          const newly = r.added.length + moved;
          if (now.length) place(s, now, anchor);
          step.data = { added: r.added.length, moved, alreadyThere: r.already, leftOut: left };
          if (newly || (now.length && !("end" in anchor))) changed(`${schedName(s)}: ${r.added.length} added, ${moved} moved` + (left.length ? `, ${left.length} left out` : ""));
          else step.said = left.length ? "nothing added — see leftOut" : "already there";
          break;
        }
        case "schedule.remove": {
          const s = w.schedule(c.schedule);
          const picked = w.rooms(c.rooms, c);
          const on = picked.filter((sp) => (s.spaceOrder ?? []).includes(sp.id));
          const missing = picked.filter((sp) => !on.includes(sp)).map((sp) => word(sp.roomNumber) || sp.id);
          if (missing.length) no(`not on ${schedName(s)}: ${missing.join(", ")}`);
          removeRoomsFromSchedule(data, s.id, on.map((sp) => sp.id));
          changed(`${on.length} rooms taken off ${schedName(s)}`);
          break;
        }
        case "schedule.order": {
          const s = w.schedule(c.schedule);
          const picked = w.rooms(c.rooms, c);
          const missing = picked.filter((sp) => !(s.spaceOrder ?? []).includes(sp.id)).map((sp) => word(sp.roomNumber) || sp.id);
          if (missing.length) no(`not on ${schedName(s)}: ${missing.join(", ")} (schedule.add puts a room on)`);
          const before = (s.spaceOrder ?? []).join("|");
          const anchor = c.after !== undefined ? { after: w.room(c.after, c).id } : c.before !== undefined ? { before: w.room(c.before, c).id } : c.end === true ? { end: true } : { first: true };
          place(s, picked.map((sp) => sp.id), anchor);
          if ((s.spaceOrder ?? []).join("|") !== before) { s.updatedAt = new Date().toISOString(); changed(`${schedName(s)} reordered`); }
          else step.said = "already in that order";
          break;
        }
        case "schedule.set": {
          const s = w.schedule(c.schedule);
          const picked = w.rooms(c.rooms, c);
          const want = new Set(picked.map((sp) => sp.id));
          const before = (s.spaceOrder ?? []).join("|");
          const off = (s.spaceOrder ?? []).filter((id) => !want.has(id));
          removeRoomsFromSchedule(data, s.id, off);
          const r = addRoomsToSchedule(data, rules, s.id, picked.map((sp) => sp.id));
          let moved = 0;
          const left: string[] = [];
          for (const sp of picked) {
            if ((s.spaceOrder ?? []).includes(sp.id)) continue;
            const num = word(sp.roomNumber) || sp.id;
            if (notCleaned(rules, sp)) { left.push(num + " (not cleaned by EVS)"); continue; }
            if (c.move !== true) { left.push(num + " (on another schedule — add move:true to move it)"); continue; }
            setCoverage(data, sp.id, s.id, true, uncovered(data, rules, sp).tasks.filter((t) => !isFloorCareTask(rules, t)));
            moved++;
          }
          if (left.length) no(`${schedName(s)} cannot be exactly that list: ${left.join("; ")}`);
          s.spaceOrder = picked.map((sp) => sp.id);
          step.data = { added: r.added.length, moved, takenOff: off.length };
          if ((s.spaceOrder ?? []).join("|") !== before) { s.updatedAt = new Date().toISOString(); changed(`${schedName(s)}: ${picked.length} rooms, in the order given (${r.added.length} added, ${moved} moved, ${off.length} taken off)`); }
          else step.said = "already so";
          break;
        }
        case "schedule.shift": {
          const s = w.schedule(c.schedule);
          const nm = w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`);
          if (word(s.shift) === nm) { step.said = "already so"; break; }
          s.shift = nm; s.updatedAt = new Date().toISOString();
          changed(`${schedName(s)} is on ${nm} — its hours and breaks follow`);
          break;
        }
        case "schedule.worker": {
          const s = w.schedule(c.schedule);
          const raw = word(c.worker);
          const all = data.v7.employees ?? [];
          const hits = raw ? all.filter((e) => e.id === raw || low(e.displayName) === raw.toLowerCase()) : [];
          if (raw && hits.length !== 1) no(hits.length ? `${hits.length} workers are called ${raw} — use the id (${hits.map((e) => e.id).join(", ")})` : `no worker is called ${raw} (send {"do":"workers"} for the list)`);
          const id = raw ? hits[0].id : "", nm = raw ? word(hits[0].displayName) : "";
          if (word(s.employeeId) === id && word(s.employee) === nm) { step.said = "already so"; break; }
          s.employeeId = id; s.employee = nm; s.updatedAt = new Date().toISOString();
          changed(nm ? `${schedName(s)} is ${nm}'s` : `${schedName(s)} has no worker named`);
          break;
        }
        case "schedule.color": {
          const s = w.schedule(c.schedule);
          const col = low(c.color);
          if (!isHexColor(col)) no('the color must be written like "#1f77b4"');
          if (low(s.color) === col) { step.said = "already so"; break; }
          const same = w.schedules().filter((x) => x.id !== s.id && low(x.color) === col).map((x) => schedName(x));
          s.color = col; s.updatedAt = new Date().toISOString();
          changed(`${schedName(s)} is ${col}` + (same.length ? ` — the same color as ${same.join(", ")}` : ""));
          break;
        }
        case "schedule.weekend": {
          const s = w.schedule(c.schedule);
          if (typeof c.same !== "boolean") no("same must be true (Saturday and Sunday are like a weekday) or false (the app leaves off what is not needed at the weekend)");
          const plan = planDays(data, rules, s);
          if (!plan?.canDiffer) no(`${schedName(s)} does not run on both weekdays and a weekend day, so there is nothing to switch`);
          if (setWeekendSame(data, rules, s.id, c.same as boolean)) changed(`${schedName(s)}: the weekend is ${c.same ? "the same as a weekday" : "its own, lighter day"}`);
          else step.said = "already so";
          break;
        }
        case "schedule.evenout": {
          const s = w.schedule(c.schedule);
          if (!planDays(data, rules, s)) no(`${schedName(s)} has no days picked — schedule.days first`);
          if (evenOutDays(data, rules, s.id)) changed(`${schedName(s)}: days evened out (days picked by hand stayed)`);
          else step.said = "already as even as the app makes it";
          break;
        }
        case "schedule.tasks": {
          const s = w.schedule(c.schedule);
          if (s.routeOnly || s.floorCareId) no(`${schedName(s)} is a route / floor-care schedule — what it does is set on its own page`);
          const picked = w.rooms(c.rooms ?? c.room, c);
          if (!picked.length) no("no rooms were listed");
          const ids = (v: unknown) => list(v).map((t) => w.task(t).id);
          const whole = c.tasks !== undefined ? ids(c.tasks) : null, add = ids(c.add), off = new Set(ids(c.remove));
          if (whole === null && !add.length && !off.size && c.generalClean === undefined) no("say what changes: generalClean, tasks, add or remove");
          let n = 0;
          // a room that is not on the schedule yet is put on it for just what is named here — a helper
          const joined: string[] = [];
          for (const sp of picked) {
            if (!(s.spaceOrder ?? []).includes(sp.id)) joined.push(word(sp.roomNumber) || sp.id);
            const num = word(sp.roomNumber) || sp.id;
            const cur = coverageForSpace(data, sp.id).find((x) => x.scheduleId === s.id) ?? { primary: false, tasks: [] as string[] };
            const primary = c.generalClean === undefined ? cur.primary : c.generalClean === true;
            const has = new Set(requiredTasks(rules, sp));
            const named = [...(whole ?? []), ...add].filter((t) => !has.has(t));
            if (named.length) no(`room ${num} does not have ${named.map(w.taskName).join(", ")} (room.tasks gives a room a task)`);
            const next = [...new Set([...(whole ?? cur.tasks), ...add])].filter((t) => !off.has(t));
            if (!primary && !next.length) no(`that leaves ${schedName(s)} with nothing to do in room ${num} — schedule.remove takes a room off`);
            if (primary === cur.primary && next.join("|") === cur.tasks.join("|")) continue;
            setCoverage(data, sp.id, s.id, primary, next);
            n++;
          }
          step.data = { rooms: picked.length, changed: n, ...(joined.length ? { putOn: joined } : {}) };
          if (n) changed(`${schedName(s)}: what it does changed in ${n} room${n === 1 ? "" : "s"}` + (joined.length ? ` (${joined.length} put on it)` : "")); else step.said = "already so";
          break;
        }
        case "room.days": {
          const s = w.schedule(c.schedule);
          const picked = w.rooms(c.rooms ?? c.room, c);
          if (!picked.length) no("no rooms were listed");
          const t = word(c.task) ? w.task(c.task) : null;
          const auto = c.auto === true;
          const days = auto ? [] : list(c.days).map(dayOf);
          if (!auto && !days.length) no("name the days, or auto:true to let the app pick");
          let n = 0;
          for (const sp of picked) {
            const num = word(sp.roomNumber) || sp.id;
            const plan = planDays(data, rules, s) ?? no(`${schedName(s)} has no days picked — schedule.days first`);
            const key = t ? `t:${sp.id}:${t.id}` : "r:" + sp.id;
            const it = plan.items.find((x) => x.key === key)
              ?? no(`${t ? t.label + " in room " + num : "room " + num} has no days to pick on ${schedName(s)}: it is done every day the schedule runs, or is not on it ({"do":"week"} lists what can be moved)`);
            const bad = days.filter((d) => !it.cand.includes(d));
            if (bad.length) no(`${t ? t.label + " in room " + num : "room " + num} cannot go on ${bad.map((d) => DAY_SHORT[d]).join(" ")} — it can be on ${it.cand.map((d) => DAY_SHORT[d]).join(" ")}`);
            if (setItemDays(data, rules, s.id, key, auto ? null : days)) n++;
          }
          step.data = { rooms: picked.length, changed: n };
          if (n) changed(`${schedName(s)}: ${n} ${t ? t.label + " task" : "room"}${n === 1 ? "" : "s"} ${auto ? "handed back to the app" : "put on " + days.map((d) => DAY_SHORT[d]).join(" ")}`);
          else step.said = "already so";
          break;
        }
        case "duty.add": case "duty.count": case "duty.remove": {
          const s = w.schedule(c.schedule);
          const def = w.duty(c.duty);
          const rows = w.dutiesOn(s).filter((x) => x.defId === def.id || (!x.defId && low(x.name) === low(def.label)));
          if (name === "duty.remove") {
            if (!rows.length) no(`${def.label} is not on ${schedName(s)}`);
            data.nonSpace = data.nonSpace.filter((x) => !rows.includes(x));
            changed(`${def.label} taken off ${schedName(s)}`);
            break;
          }
          const count = c.count === undefined && name === "duty.add" ? 1 : Number(c.count);
          if (!Number.isInteger(count) || count < 1) no("count must be a whole number, 1 or more");
          if (name === "duty.add") {
            if (s.floorCareId) no(`${schedName(s)} is a floor-care schedule — duties are not added to those`);
            if (rows.length) no(`${def.label} is already on ${schedName(s)} — duty.count changes how many`);
            const per = nonSpaceOccurrenceMinutes(rules, def);
            data.nonSpace.push({
              id: "nst-" + Math.random().toString(36).slice(2, 9), name: def.label, defId: def.id, count, minutesPer: per,
              hours: Math.round((count * per) / 60 * 100) / 100, scheduleId: s.id, roomIds: []
            });
            changed(`${def.label} × ${count} added to ${schedName(s)} (${Math.round(count * per)} min)`);
            break;
          }
          const row = rows[0] ?? no(`${def.label} is not on ${schedName(s)} — duty.add puts it on`);
          if (!(Number(row.count) > 0 && Number(row.minutesPer) > 0)) no(`${def.label} on ${schedName(s)} is a fixed block of hours, not a count`);
          if (Number(row.count) === count) { step.said = "already so"; break; }
          row.count = count;
          row.hours = Math.round((count * (row.minutesPer ?? 0)) / 60 * 100) / 100;
          changed(`${def.label} on ${schedName(s)} is × ${count}`);
          break;
        }
        case "room.tasks": {
          const targets = c.where !== undefined ? w.matching(c.where) : w.rooms(c.rooms ?? c.room, c);
          if (!targets.length) no("no room fits");
          const ids = (v: unknown) => list(v).map((t) => w.task(t).id);
          const auto = c.auto === true;
          const whole = c.set !== undefined ? ids(c.set) : null, add = ids(c.add), off = new Set(ids(c.remove));
          if (!auto && whole === null && !add.length && !off.size) no("say what changes: set, add, remove, or auto:true");
          let n = 0;
          const inClean: string[] = [];
          for (const sp of targets) {
            const cur = rawSpaceTasks(rules, sp);
            // a task the room type's General Clean already covers is never an extra
            const included = new Set(includedTasksFor(rules, typeIdFromLabel(rules, sp.roomType ?? "")));
            const asked = [...new Set([...(auto ? autoTasksForSpace(rules, sp) : whole ?? cur), ...add])].filter((t) => !off.has(t));
            const next = asked.filter((t) => !included.has(t) || cur.includes(t));
            for (const t of asked) if (!next.includes(t)) inClean.push(`${word(sp.roomNumber) || sp.id}: ${w.taskName(t)}`);
            if (next.join("|") === cur.join("|") && Array.isArray(sp.spaceTasks)) continue;
            applyRoomPatch(data, rules, sp.id, { spaceTasks: next });
            n++;
          }
          step.data = { rooms: targets.length, changed: n, ...(inClean.length ? { alreadyPartOfGeneralClean: inClean.slice(0, 50) } : {}) };
          if (n) changed(`tasks changed on ${n} room${n === 1 ? "" : "s"}`); else step.said = inClean.length ? "nothing changed — see alreadyPartOfGeneralClean" : "already so";
          break;
        }
        case "room.add": {
          const number = word(c.roomNumber), nm = word(c.roomName);
          if (!number && !nm) no("the new room needs a roomNumber or a roomName");
          let type = "";
          if (word(c.roomType)) {
            const rt = rules.roomTypes.find((t) => t.id === typeIdFromLabelStrict(rules, word(c.roomType)));
            type = rt ? rt.label : no(`"${word(c.roomType)}" is not a room type (send {"do":"roomtypes"} for the list)`);
          }
          const floorType = word(c.floorType) ? FLOOR_TYPES.find((f) => low(f) === low(c.floorType)) ?? no(`"${word(c.floorType)}" is not a floor type (${FLOOR_TYPES.join(" / ")})`) : "";
          const amount = (k: "squareFeet" | "fixtureCount") => {
            if (c[k] === undefined || word(c[k]) === "") return 0;
            const n = Number(c[k]);
            return Number.isFinite(n) && n >= 0 ? n : no(`${k} must be a number, 0 or more`);
          };
          const building = word(c.building), floor = word(c.floor);
          if (number && w.spaces().some((sp) => low(sp.roomNumber) === number.toLowerCase() && low(sp.building) === building.toLowerCase() && low(sp.floor) === floor.toLowerCase())) {
            no(`a room numbered ${number} is already there (${[building, floor && "floor " + floor].filter(Boolean).join(", ") || "no building"}) — room.set changes it`);
          }
          const sp = {
            id: "sp-" + Math.random().toString(36).slice(2, 9),
            roomNumber: number, roomName: nm, building, floor, department: word(c.department),
            roomType: type, floorType, squareFeet: amount("squareFeet"), fixtureCount: amount("fixtureCount"),
            spaceTasks: [] as string[], updatedAt: new Date().toISOString()
          } as ClassicSpace;
          if (type) sp.spaceTasks = autoTasksForSpace(rules, sp);
          syncSpaceMinutes(sp, rules);
          (data.v7.spaces ?? (data.v7.spaces = [])).push(sp);
          refreshScheduleCoverage(data, rules, [sp.id]);
          step.data = { id: sp.id, minutes: round1(Number(sp.estimatedCleaningMinutes) || 0) };
          changed(`room ${number || nm} added (it has no shape on a floor map)`);
          break;
        }
        case "room.copy": {
          const src = w.room(c.room, c);
          const number = word(c.roomNumber);
          if (number && w.spaces().some((sp) => low(sp.roomNumber) === number.toLowerCase() && low(sp.building) === low(src.building) && low(sp.floor) === low(src.floor))) {
            no(`a room numbered ${number} is already on that floor`);
          }
          const copy = duplicateSpace(data, src.id) ?? no("that room is gone");
          if (number) copy.roomNumber = number;
          step.data = { id: copy.id, roomNumber: word(copy.roomNumber) };
          changed(`room ${word(src.roomNumber) || src.id} copied as ${word(copy.roomNumber)} (on no schedule, no shape on a floor map)`);
          break;
        }
        case "room.merge": {
          const keep = w.room(c.keep, c);
          const others = w.rooms(c.rooms, c).filter((sp) => sp.id !== keep.id);
          if (!others.length) no("list the rooms that go into it");
          if (!opts.side) no("rooms cannot be merged from here");
          const side = fx.side ?? opts.side!();
          const res = mergeFromList({ data, routes: side.routes, floorCare: side.floorCare, sets: side.sets }, keep.id, others.map((sp) => sp.id), rules);
          if (!res.ok) { no(res.reason); break; }
          // the merge was made on a copy of everything: take the copy in, keeping the object the save knows
          const v7 = data.v7 as Record<string, unknown>;
          for (const k of Object.keys(v7)) delete v7[k];
          Object.assign(v7, res.stores.data.v7);
          data.plans = res.stores.data.plans;
          data.nonSpace = res.stores.data.nonSpace;
          fx.side = { routes: res.stores.routes, floorCare: res.stores.floorCare, sets: res.stores.sets };
          fx.plans ||= res.plansChanged; fx.routes ||= res.routesChanged; fx.floorCare ||= res.floorCareChanged;
          for (const set of res.setsChanged) fx.sets = [...fx.sets.filter((x) => String(x.id) !== String(set.id)), set];
          step.data = { id: res.keep.id, squareFeet: Math.round(Number(res.keep.squareFeet) || 0), merged: res.merged.map((sp) => word(sp.roomNumber) || sp.id) };
          changed(`${res.merged.length} room${res.merged.length === 1 ? "" : "s"} merged into ${word(res.keep.roomNumber) || res.keep.id} — one room now, ${Math.round(Number(res.keep.squareFeet) || 0).toLocaleString()} sq ft`);
          break;
        }
        case "history.undo": {
          if (cmds.some((x, j) => j !== i && !READS.has(word(x && typeof x === "object" ? x.do : "")))) no("history.undo goes on its own — send it in a list with nothing else that changes things");
          const id = word(c.id) || no("the id is missing (send {\"do\":\"history\"} for the list)");
          const e = readLog(data.v7).find((x) => x.id === id) ?? no(`no saved change has the id ${id}`);
          const cant = cantUndo(e);
          if (cant) no(`${cant}: ${headline(e).title}`);
          const said = undoWords(undoEntry(data, e, rules));
          if (!said.ok) no(said.text);
          fx.undo = { id: e.id, note: `Undid: ${headline(e).title}`, rooms: e.changes.filter((x) => x.k === "room").map((x) => x.id) };
          // the floor maps follow the rooms that came back, went, or changed shape (planFollow.ts)
          if (fx.undo.rooms.length && syncPlansToRooms(data.plans, data.v7.spaces ?? [], fx.undo.rooms)) fx.plans = true;
          changed(said.text);
          break;
        }
        case "room.set": {
          const targets = c.where !== undefined ? w.matching(c.where) : w.rooms(c.rooms ?? c.room, c);
          if (!targets.length) no("no room fits");
          const set = (c.set && typeof c.set === "object" ? c.set : no('room.set needs "set": { … }')) as Record<string, unknown>;
          const patch: Partial<ClassicSpace> = {};
          for (const [k, v] of Object.entries(set)) {
            if (k === "roomName" || k === "roomNumber" || k === "department") patch[k] = word(v);
            else if (k === "roomType") {
              const id = typeIdFromLabelStrict(rules, word(v));
              const rt = rules.roomTypes.find((t) => t.id === id);
              patch.roomType = rt ? rt.label : no(`"${word(v)}" is not a room type (send {"do":"roomtypes"} for the list)`);
            } else if (k === "floorType") patch.floorType = FLOOR_TYPES.find((f) => low(f) === low(v)) ?? no(`"${word(v)}" is not a floor type (${FLOOR_TYPES.join(" / ")})`);
            else if (k === "squareFeet" || k === "fixtureCount") {
              const n = Number(v);
              patch[k] = Number.isFinite(n) && n >= 0 && word(v) !== "" ? n : no(`${k} must be a number, 0 or more`);
            } else if (k === "priority") patch.priority = (PRIORITY[low(v)] ?? no("priority is 1, 2 or 3")) as ClassicSpace["priority"];
            else if (k === "notes") patch.notes = String(v ?? "").trim();
            else if (k === "cleanable") patch.cleanability = v === true || low(v) === "true" || low(v) === "yes" ? "Cleanable" : "Non-cleanable";
            else no(`"${k}" cannot be set here (roomName, roomNumber, roomType, floorType, department, squareFeet, fixtureCount, priority, cleanable, notes)`);
          }
          if (!Object.keys(patch).length) no("nothing to set");
          if (patch.roomNumber !== undefined && targets.length > 1) no("one room number cannot be given to several rooms");
          let n = 0;
          for (const sp of targets) {
            if (Object.entries(patch).every(([k, v]) => (k === "cleanability" ? spaceCleanability(rules, sp as never) === v : sp[k] === v))) continue;
            applyRoomPatch(data, rules, sp.id, { ...patch });
            n++;
          }
          step.data = { rooms: targets.length, changed: n };
          if (n) changed(`${n} room${n === 1 ? "" : "s"} changed`); else step.said = "already so";
          break;
        }
        default: {
          const done = moreCommands({
            data, rules, c, name, step, w, fx, opts, changed,
            setRules: (next) => { rules = next; fx.rules = next; w = world(data, rules); }
          });
          if (!done) no(`"${name}" is not a command (send {"do":"help"} for the list)`);
        }
      }
    } catch (e) {
      step.ok = false;
      step.error = e instanceof Refused ? e.message : "The app could not do this: " + String((e as Error)?.message ?? e);
      out.ok = false;
    }
    out.results.push(step);
  });
  if (!out.ok) {
    const bad = out.results.find((r) => !r.ok)!;
    out.error = `Nothing was saved: command ${bad.n} (${bad.do || "?"}) could not be done — ${bad.error}`;
  }
  return out;
}
