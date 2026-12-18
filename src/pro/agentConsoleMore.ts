// THE AGENT CONSOLE, THE REST OF THE APP (Josh, 2026-12-17: "I wanted to be able to do everything").
//
// agentConsole.ts holds the schedules' and rooms' everyday commands. This file holds what is left:
// Scope (the rulebook), shift hours, workers, department colors, splitting and un-merging rooms,
// Max Floor Care, Max Sanitation and Max Policing schedules, the exports as data, and the workload
// figures. Same rules as the first half: every change goes through the function its screen uses,
// nothing is guessed, and a list is all or nothing.
//
//   • SCOPE changes the rulebook AND brings every room and schedule up to date, exactly as Scope's
//     Save does (MapsApp.commitRules). Only an Admin login may (opts.may).
//   • Floor-care and route schedules live in their own stores: they are changed on a copy handed
//     back in `effects.side`, and shipped into Max Schedules the way their screens ship them.
//   • A split or an un-merge brings the floor map's own copy along (planFollow.syncPlansToRooms).
//
// Pure (no storage, no screen): agentConsoleMore.test.ts.
import {
  preloadShifts, refreshAutoTasks, refreshScheduleCoverage, renameRoomTypes, schedName, syncSpaceMinutes, centroidOf,
  type ClassicData, type ClassicEmployee, type ClassicSchedule, type ClassicSpace
} from "./classicStore";
import {
  followsAccountGeneralClean, fixtureMinFor, gcFormula, includedTasksFor, issaCategory, nonSpaceOccurrenceMinutes, rawSpaceTasks,
  resetToIssa, setTaskRounds, taskRounds, DEFAULT_INCLUDED_TASKS, FREQUENCIES, ISSA_CATEGORIES, SHIFT_NAMES,
  type GcMethod, type Rules, type RoomTypeRule, type TaskRound, type TaskRule
} from "./rules";
import { formatClock, parseClock, shiftFor } from "./scheduleDoc";
import { departmentsOf, deptColorMap, colorForDept, setDeptColor } from "./departments";
import { isHexColor } from "./schedColors";
import { applySplit, defaultAcross, nextRoomNumber, planSplit, splitGrid, type SplitPick } from "./splitRoom";
import { cantUnmerge, unmergeRoom } from "./mergeRooms";
import { syncPlansToRooms } from "./planFollow";
import {
  fcOfferable, fcScheduleId, fcTiming, floorCareTasks, shipToSchedules, stopMinutes, unship,
  type FcEquip, type FcSchedule, type FcStop, type FcTech
} from "./floorcare";
import {
  isPoliceable, isSoiledUtility, policeStopMinutes, policeTasks, sanTiming, shipPolicing, shipSanitation, unshipRoute, DOCK,
  type PoliceRoute, type PoliceStop, type SanRoute
} from "./routes";
import { buildSpaceReport, spaceReportRows } from "./spaceReport";
import { clientScheduleRows, clientValueRows, dataExportRows, reimportRows, schedulesWorkbookSheets, type Cell, type ExportScope } from "./exportData";
import { byDepartment, byFloor, buildTree, facilityTotals, type Totals, type WorkNode } from "./workload";
import { amount, copyOf, list, low, no, oneOf, round1, word } from "./consoleKit";
import type { ConsoleCmd, ConsoleEffects, ConsoleOpts, ConsoleSide, ConsoleWorld, StepResult } from "./agentConsole";

export const MORE_READS = ["scope", "departments", "room.squares", "floorcare", "routes", "export", "workload"];

export const MORE_HELP = {
  read: {
    "scope": {},
    "departments": {},
    "room.squares": { room: "N-101", across: 12 },
    "floorcare": {},
    "routes": {},
    "export": { what: "schedules | rooms | reimport | client | client-values | space-report", schedule: "102", sheet: "", building: "", floor: "", department: "", everyRoom: false, limit: 2000 },
    "workload": { by: "building | floor | department" }
  },
  change: {
    "scope.roomtype.set": { type: "Office", set: { name: "", method: "size | fixed | both | tasks | none", rate: 4250, fixedMinutes: 0, fixtureMinutes: 1, frequency: "5x / week", cleanable: true, generalClean: ["Trash Pull"], autoTasks: ["High Dusting"], taskFrequency: { "High Dusting": "1x / week" } } },
    "scope.roomtype.add": { name: "Sleep Lab", frequency: "7x / week", category: "clinical", set: {} },
    "scope.roomtype.remove": { type: "Sleep Lab", evenIfUsed: false },
    "scope.task.set": { task: "High Dusting", set: { name: "", sqftPerMin: 120, flatMinutes: 0, frequency: "1x / week", addable: true, rounds: ["start", "13:00", "end"] } },
    "scope.task.add": { name: "Glass Cleaning", sqftPerMin: 0, flatMinutes: 4, floorCare: false, frequency: "", rounds: [] },
    "scope.task.remove": { task: "Glass Cleaning", evenIfUsed: false },
    "scope.duty.set": { duty: "Discharges", set: { name: "", minutes: 40, when: "start | end | anytime" } },
    "scope.duty.add": { name: "Linen Run", minutes: 20, when: "anytime" },
    "scope.duty.remove": { duty: "Linen Run", evenIfUsed: false },
    "scope.break.set": { break: "Lunch", shift: "1st Shift", set: { name: "", start: "11:00 AM", minutes: 30, unpaid: true, shift: "1st Shift" } },
    "scope.break.add": { name: "Break", start: "9:00 AM", minutes: 15, unpaid: false, shift: "" },
    "scope.break.remove": { break: "Break", shift: "" },
    "scope.general": { set: { productiveMinutes: 420, shiftsPerWeekPerFte: 5, generalClean: ["Trash Pull", "Mopping", "Vacuuming"] } },
    "scope.procedure": { show: true, steps: [{ title: "Empty trash", detail: "" }] },
    "shift.set": { shift: "2nd Shift", starts: "3:00 PM", ends: "11:30 PM" },
    "worker.add": { name: "Pat Example", shift: "1st Shift", role: "EVS Worker" },
    "worker.set": { worker: "Pat Example", set: { name: "", shift: "", role: "" } },
    "department.color": { department: "4 East", color: "#1f77b4" },
    "room.split": { room: "N-101", into: 2, numbers: ["N-101A"] },
    "room.unmerge": { room: "C401" },
    "floorcare.save": { name: "Floor crew — nights", shift: "3rd Shift", techs: 1, equipment: { "Machine Scrubbing": { label: "Auto scrubber", sqftPerHour: 20000 } }, stops: [{ room: "C401", task: "Machine Scrubbing", tech: "T1" }] },
    "floorcare.delete": { name: "Floor crew — nights" },
    "sanitation.save": { name: "Soiled utility run", shift: "1st Shift", dock: { room: "N-100" }, stops: ["N-120", "DOCK", "N-220"] },
    "sanitation.delete": { name: "Soiled utility run" },
    "policing.save": { name: "Porter round", shift: "1st Shift", stops: [{ room: "N-101", task: "Trash Pull" }] },
    "policing.delete": { name: "Porter round" }
  },
  notes: [
    "scope shows the whole rulebook. Every scope.* change needs an Admin login, and brings every room and schedule up to date the way Scope's Save does — so it is slower than other commands and should be checked first.",
    "scope.roomtype.set: rate is square feet per hour; method says what the General Clean time is made of (size = by square feet, fixed = minutes per room, both, tasks = the sum of its General Clean steps, none = no General Clean). generalClean is the type's own list of steps (\"account\" hands it back to the account's list in scope.general). autoTasks are the extra tasks every room of the type gets; taskFrequency says how often one of them is done there.",
    "scope.*.remove refuses while rooms or schedules still use the thing, unless evenIfUsed:true (then, as in Scope: rooms of a removed type keep its name and read Needs review; a removed task comes off every room and schedule).",
    "A task's rounds: \"start\", \"end\", or a clock time like \"13:00\" — the task is then done on those rounds, not with the room's own clean. An empty list puts it back with the room.",
    "scope.break.set / remove name the break; add shift when two shifts each have a break of that name.",
    "shift.set changes a shift's hours (Admin). worker.add / worker.set are Max Team's name, shift and role; taking a worker off the list is done in Max Team.",
    "room.split with into cuts a room on a floor map into that many equal pieces along its long side; the first keeps the room's number and the others get numbers (yours, or 101A, 101B…). For other shapes: room.squares lists the room as squares, then room.split with across and pieces: [{ roomNumber, roomName, squareFeet, squares: [\"0:3\", …] }] — the room keeps the squares nobody picked.",
    "room.unmerge puts back the rooms a merged room was made from, as they were before the merge.",
    "floorcare.save makes or replaces a Max Floor Care schedule by name and ships it into Max Schedules, as Confirm does. techs is how many (1–4) or a list of worker names; a stop is a room, one of its floor-care tasks, and the technician (T1…). equipment sets the machine's rate for a task; without it the task's own rate in Scope is used.",
    "sanitation.save: stops are soiled-utility rooms on ONE floor map, in order, with \"DOCK\" wherever the cart goes back to unload; dock is where it starts and ends — a room on that map ({ room }) or a point on it ({ x, y }). policing.save: stops are a lobby / restroom / waiting room / corridor and one task each.",
    "export gives the same rows the Exporting page writes to its files: schedules (every sheet of the schedules workbook; sheet picks one), rooms, reimport, client (one schedule's daily list for the client; schedule required), client-values, space-report (the printed Space report's rows: building, floor, room number, name, type, fixtures, square feet — with the totals; cleanable space only unless everyRoom:true). limit caps the rows per sheet.",
    "Never in the console: deleting rooms, floors or buildings; uploading, tracing or calibrating a floor plan; Rover's voice walk-through; printing on paper and saving a file to the device (the buttons do that — sheet and export give the same content as data); backup and restore; adding a teammate's login."
  ]
};

export interface More {
  data: ClassicData;
  rules: Rules;
  c: ConsoleCmd;
  name: string;
  step: StepResult;
  w: ConsoleWorld;
  fx: ConsoleEffects;
  opts: ConsoleOpts;
  changed: (said: string) => void;
  /** Scope changed: every command after this one reads `next` */
  setRules: (next: Rules) => void;
}

const uid = (p: string) => p + "-" + Math.random().toString(36).slice(2, 9);
const METHODS: GcMethod[] = ["size", "fixed", "both", "tasks", "none"];
const many = (n: number, one: string, more = one + "s") => `${n} ${n === 1 ? one : more}`;
const num = (sp: ClassicSpace) => word(sp.roomNumber) || word(sp.roomName) || "id:" + sp.id;
const hasShape = (sp: ClassicSpace) => Array.isArray(sp.visualPts) && sp.visualPts.length > 2;
const obj = (v: unknown, what: string): Record<string, unknown> =>
  (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : no(`${what} must be written as { … }`));
const yes = (v: unknown, what: string): boolean => (typeof v === "boolean" ? v : no(`${what} must be true or false`));

function frequency(v: unknown): string {
  const hit = FREQUENCIES.find((f) => low(f) === low(v));
  return hit ?? no(`"${word(v)}" is not a how-often the app knows (${FREQUENCIES.join(" · ")})`);
}
/** "start" · "end" · "13:00" · "1:00 PM" → a round */
function round(v: unknown): TaskRound {
  const s = low(v);
  if (s === "start" || s === "end") return { at: s };
  const m = parseClock(word(v));
  const mins = m ?? (/^\d{1,2}:\d{2}$/.test(s) ? Number(s.split(":")[0]) * 60 + Number(s.split(":")[1]) : null);
  if (mins === null || mins < 0 || mins >= 24 * 60) return no(`"${word(v)}" is not a round — use "start", "end" or a time like "13:00"`);
  return { at: "time", time: `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}` };
}
const roundWord = (r: TaskRound) => (r.at === "time" ? String(r.time) : r.at);
/** "3:00 pm" → "3:00 PM", or refused */
function clock(v: unknown, what: string): string {
  const m = parseClock(word(v));
  return m === null ? no(`${what} must be a time like 3:00 PM`) : formatClock(m);
}

const totalsOut = (t: Totals) => ({
  rooms: t.rooms, cleanedRooms: t.cleanableRooms, notCleanedRooms: t.nonCleanableRooms, needReview: t.reviewRooms, cannotBeTimed: t.incalculableRooms,
  squareFeet: Math.round(t.totalSqFt), cleanedSquareFeet: Math.round(t.cleanableSqFt),
  weeklyHours: round1(t.weeklyHours), dailyHours: round1(t.dailyHours), fullTimeWorkers: Math.round(t.fte * 100) / 100
});

/** the rulebook as the agent reads it */
function scopeOut(rules: Rules) {
  const tn = (id: string) => rules.tasks.find((t) => t.id === id)?.label ?? id;
  return {
    general: {
      productiveMinutes: rules.general.productiveMinutes, shiftsPerWeekPerFte: rules.general.shiftsPerWeekPerFte,
      generalClean: (rules.general.includedTasks ?? DEFAULT_INCLUDED_TASKS).map(tn)
    },
    roomTypes: rules.roomTypes.map((rt) => {
      const f = gcFormula(rules, rt);
      const auto = rules.tasks.filter((t) => (t.autoFor ?? []).includes(rt.id));
      const freq = Object.fromEntries(rules.tasks.filter((t) => t.frequencyFor?.[rt.id]).map((t) => [t.label, t.frequencyFor![rt.id]]));
      return {
        id: rt.id, name: rt.label, method: f.method, rate: Math.round(f.sqftPerHour), fixedMinutes: f.fixedMin, fixtureMinutes: fixtureMinFor(rt),
        frequency: rt.frequency, cleanable: rt.cleanability !== "non-cleanable",
        generalClean: includedTasksFor(rules, rt.id).map(tn), ownGeneralCleanList: !followsAccountGeneralClean(rt),
        autoTasks: auto.map((t) => t.label), ...(Object.keys(freq).length ? { taskFrequency: freq } : {})
      };
    }),
    tasks: rules.tasks.map((t) => ({
      id: t.id, name: t.label, sqftPerMin: t.sqftPerMin, flatMinutes: t.flatMin, frequency: t.frequency ?? "", addable: t.addable,
      floorCare: !!t.floorCare, rounds: taskRounds(t).map(roundWord), autoOnFloors: t.autoForFloor ?? []
    })),
    duties: rules.nonSpaceDefs.map((d) => ({
      id: d.id, name: d.label, minutes: d.minutes, minutesEach: nonSpaceOccurrenceMinutes(rules, d), when: d.position ?? "anytime",
      qualifiers: (d.qualifierIds ?? []).map((q) => rules.nonSpaceQualifiers?.find((x) => x.id === q)?.label ?? q)
    })),
    breaks: (rules.breaks ?? []).map((b) => ({ id: b.id, name: b.label, start: b.start, minutes: b.minutes, unpaid: !!b.unpaid, shift: b.shift ?? "every shift" })),
    procedure: { show: !!rules.procedure?.show, steps: (rules.procedure?.steps ?? []).map((s) => ({ title: s.title, detail: s.detail ?? "" })) },
    howOften: FREQUENCIES, categories: ISSA_CATEGORIES.map((c) => ({ id: c.id, name: c.label, rate: c.sqftPerHour }))
  };
}

/** one sheet of rows, header first, as the agent gets it */
function sheetOut(name: string, rows: Cell[][], limit: number) {
  const [header, ...body] = rows;
  return { name, header: header ?? [], count: body.length, shown: Math.min(body.length, limit), rows: body.slice(0, limit) };
}

/**
 * The commands of this file. Returns false when `name` is not one of them.
 */
export function moreCommands(m: More): boolean {
  const { data, rules, c, name, step, w, fx, opts, changed } = m;
  const spaces = () => data.v7.spaces ?? [];
  const admin = () => { if (opts.may && !opts.may("settings")) no("only an Admin login can change this — a Scheduler login cannot change Scope, shift hours or settings"); };
  const mayShape = () => { if (opts.may && !opts.may("merge-spaces")) no("this login cannot split or un-merge rooms"); };
  const taskId = (ref: unknown) => w.task(ref).id;
  const roomType = (ref: unknown): RoomTypeRule => oneOf(rules.roomTypes, ref, "a room type", "scope");

  /** Scope's Save: the rulebook changes, and every room and schedule is brought up to date */
  const scopeSave = (next: Rules, said: string) => {
    renameRoomTypes(spaces(), rules, next);
    // rooms still waiting for a room type are tested again against the new rulebook (the caller's pass)
    opts.pending?.(spaces(), next);
    refreshAutoTasks(spaces(), rules, next);
    refreshScheduleCoverage(data, next);
    for (const sp of spaces()) syncSpaceMinutes(sp, next);
    m.setRules(next);
    changed(said);
  };
  /** the floor-care / route stores, as a copy this run may change */
  const side = (): ConsoleSide => {
    if (fx.side) return fx.side;
    if (!opts.side) return no("floor-care and route schedules cannot be reached from here");
    return (fx.side = copyOf(opts.side()));
  };
  const nameTaken = (nm: string, ownId?: string) =>
    w.schedules().some((s) => s.id !== ownId && low(schedName(s)) === nm.toLowerCase());

  switch (name) {
    // ───────────────────────────── reading ─────────────────────────────
    case "scope": step.data = scopeOut(rules); return true;
    case "departments": {
      const colors = deptColorMap(data);
      step.data = departmentsOf(spaces()).map((d) => ({
        name: d, rooms: spaces().filter((sp) => word(sp.department) === d).length, color: colorForDept(d, colors), picked: !!colors[d]
      }));
      return true;
    }
    case "workload": {
      const by = low(c.by) || "building";
      const nodes: WorkNode[] = by === "department" ? byDepartment(spaces(), rules) : by === "floor" ? byFloor(spaces(), rules)
        : by === "building" ? buildTree(spaces(), rules).flatMap((n) => (n.level === "building" ? [n] : n.children.filter((k) => k.level === "building")))
          : no('by is "building", "floor" or "department"');
      step.data = { all: totalsOut(facilityTotals(spaces(), rules)), by, groups: nodes.map((n) => ({ name: n.label, ...totalsOut(n.totals) })) };
      return true;
    }
    case "export": {
      const what = low(c.what) || "schedules";
      const limit = Math.max(1, Number(c.limit) || 2000);
      const scope: ExportScope = {
        ...(word(c.building) ? { building: word(c.building) } : {}), ...(word(c.floor) ? { floor: word(c.floor) } : {}),
        ...(word(c.department) ? { department: word(c.department) } : {})
      };
      if (what === "schedules") {
        const all = schedulesWorkbookSheets(data, rules);
        const pick = word(c.sheet) ? all.filter((s) => low(s.name) === low(c.sheet)) : all;
        if (!pick.length) no(`no sheet is called ${word(c.sheet)} (${all.map((s) => s.name).join(" · ")})`);
        step.data = { sheets: pick.map((s) => sheetOut(s.name, s.rows, limit)) };
      } else if (what === "rooms") step.data = { sheets: [sheetOut("Rooms", dataExportRows(data, scope), limit)] };
      else if (what === "reimport") step.data = { sheets: [sheetOut("Room list", reimportRows(data, scope), limit)] };
      else if (what === "client") {
        const s = w.schedule(c.schedule);
        step.data = { sheets: [sheetOut(schedName(s), clientScheduleRows(data, rules, s), limit)] };
      } else if (what === "client-values") step.data = { sheets: [sheetOut("Client values", clientValueRows(data, rules), limit)] };
      else if (what === "space-report") {
        const rep = buildSpaceReport(data, scope, { rules, everyRoom: c.everyRoom === true });
        step.data = { sheets: [sheetOut("Space report", spaceReportRows(rep), limit)], totals: rep.totals, cleanableOnly: rep.cleanableOnly, notCleanedRooms: rep.notCleaned };
      }
      else no('what is "schedules", "rooms", "reimport", "client", "client-values" or "space-report"');
      return true;
    }
    case "room.squares": {
      const sp = w.room(c.room, c);
      if (!hasShape(sp)) no(`room ${num(sp)} has no shape on a floor map`);
      const across = c.across === undefined ? defaultAcross(sp.visualPts!, Number(sp.squareFeet) || 0) : Math.round(amount(c.across, "across", 2));
      const grid = splitGrid(sp.visualPts!, across);
      step.data = { across, rows: grid.rows, columns: grid.cols, squares: grid.tiles.map((t) => t.id), note: 'a square is "row:column"; squares outside the room are not listed' };
      return true;
    }
    case "floorcare": {
      const store = side().floorCare;
      step.data = store.schedules.map((fc) => {
        const t = fcTiming(rules, spaces(), fc);
        return {
          id: fc.id, name: fc.name, shift: fc.shift, techs: fc.techs.map((x) => ({ tech: x.key, name: word(x.name) })),
          equipment: Object.fromEntries(Object.entries(fc.equipment).map(([k, e]) => [w.taskName(k), { label: e.label, sqftPerHour: e.sqftPerHour }])),
          stops: fc.stops.map((s) => {
            const sp = spaces().find((x) => x.id === s.spaceId);
            return { room: sp ? num(sp) : "id:" + s.spaceId, task: w.taskName(s.taskId), tech: s.techKey, minutes: sp ? stopMinutes(rules, sp, s.taskId, fc.equipment) : 0 };
          }),
          minutesPerTech: t.perTech, minutes: Math.round(t.total)
        };
      });
      return true;
    }
    case "routes": {
      const store = side().routes;
      const roomOf = (id: string) => { const sp = spaces().find((x) => x.id === id); return sp ? num(sp) : "id:" + id; };
      step.data = {
        sanitation: store.sanitation.map((r) => ({
          id: r.id, name: r.name, shift: r.shift, building: r.building, dock: r.dock, stops: r.seq.map((t) => (t === DOCK ? DOCK : roomOf(t))),
          minutes: Math.round(sanTiming(data.plans.find((p) => String(p.id) === r.planId) ?? null, spaces(), r).total)
        })),
        policing: store.policing.map((r) => ({
          id: r.id, name: r.name, shift: r.shift, building: r.building,
          stops: r.stops.map((s) => ({ room: roomOf(s.spaceId), task: w.taskName(s.taskId) })),
          minutes: Math.round(r.stops.reduce((sum, x) => { const sp = spaces().find((q) => q.id === x.spaceId); return sum + (sp ? policeStopMinutes(rules, sp, x.taskId) : 0); }, 0))
        }))
      };
      return true;
    }

    // ───────────────────────────── Scope ─────────────────────────────
    case "scope.roomtype.set": case "scope.roomtype.add": {
      admin();
      const next = copyOf(rules);
      let rt: RoomTypeRule;
      if (name === "scope.roomtype.add") {
        const nm = word(c.name) || no("the new room type needs a name");
        if (rules.roomTypes.some((x) => low(x.label) === nm.toLowerCase())) no(`a room type called ${nm} already exists`);
        const cat = word(c.category) ? issaCategory(low(c.category)) ?? ISSA_CATEGORIES.find((x) => low(x.label) === low(c.category)) ?? no(`"${word(c.category)}" is not a category (scope lists them)`) : issaCategory("office")!;
        rt = { id: uid("rt"), label: nm, frequency: c.frequency === undefined ? "7x / week" : frequency(c.frequency), includedTasks: [...DEFAULT_INCLUDED_TASKS] };
        resetToIssa(next, rt, cat.id);
        next.roomTypes.push(rt);
      } else rt = next.roomTypes.find((x) => x.id === roomType(c.type).id)!;
      const set = c.set === undefined && name === "scope.roomtype.add" ? {} : obj(c.set, "set");
      if (name === "scope.roomtype.set" && !Object.keys(set).length) no("nothing to set");
      const tid = (ref: unknown) => oneOf(next.tasks, ref, "a task", "scope").id;
      for (const [k, v] of Object.entries(set)) {
        if (k === "name") {
          const nm = word(v) || no("the name is empty");
          if (next.roomTypes.some((x) => x.id !== rt.id && low(x.label) === nm.toLowerCase())) no(`a room type called ${nm} already exists`);
          rt.label = nm;
        } else if (k === "method") rt.method = METHODS.find((x) => x === low(v)) ?? no(`method is one of ${METHODS.join(" / ")}`);
        else if (k === "rate") { rt.sqftPerHour = amount(v, "rate", 1); rt.rateUnit = "sqftPerHour"; }
        else if (k === "fixedMinutes") rt.fixedMin = amount(v, "fixedMinutes");
        else if (k === "fixtureMinutes") rt.fixtureMin = amount(v, "fixtureMinutes");
        else if (k === "frequency") rt.frequency = frequency(v);
        else if (k === "cleanable") { if (yes(v, "cleanable")) delete rt.cleanability; else rt.cleanability = "non-cleanable"; }
        else if (k === "generalClean") { if (low(v) === "account") delete rt.includedTasks; else rt.includedTasks = [...new Set(list(v).map(tid))]; }
        else if (k === "autoTasks") {
          const want = new Set(list(v).map(tid));
          for (const t of next.tasks) {
            const has = (t.autoFor ?? []).includes(rt.id);
            if (want.has(t.id) && !has) t.autoFor = [...(t.autoFor ?? []), rt.id];
            if (!want.has(t.id) && has) t.autoFor = t.autoFor.filter((x) => x !== rt.id);
          }
        } else if (k === "taskFrequency") {
          for (const [tk, fv] of Object.entries(obj(v, "taskFrequency"))) {
            const t = next.tasks.find((x) => x.id === tid(tk))!;
            const f = { ...(t.frequencyFor ?? {}) };
            if (word(fv)) f[rt.id] = frequency(fv); else delete f[rt.id];
            if (Object.keys(f).length) t.frequencyFor = f; else delete t.frequencyFor;
          }
        } else no(`"${k}" cannot be set on a room type (name, method, rate, fixedMinutes, fixtureMinutes, frequency, cleanable, generalClean, autoTasks, taskFrequency)`);
      }
      if (name === "scope.roomtype.set" && JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      step.data = { id: rt.id, rooms: spaces().filter((sp) => low(sp.roomType) === low(rules.roomTypes.find((x) => x.id === rt.id)?.label ?? rt.label)).length };
      scopeSave(next, name === "scope.roomtype.add" ? `room type ${rt.label} added` : `room type ${rt.label} changed — rooms and schedules brought up to date`);
      return true;
    }
    case "scope.roomtype.remove": {
      admin();
      const rt = roomType(c.type);
      const used = spaces().filter((sp) => low(sp.roomType) === low(rt.label)).length;
      if (used && c.evenIfUsed !== true) no(`${used} room${used === 1 ? " is" : "s are"} still ${rt.label} — change them first (room.set with where: { type }), or add evenIfUsed:true and they will read Needs review`);
      const next = copyOf(rules);
      next.roomTypes = next.roomTypes.filter((x) => x.id !== rt.id);
      step.data = { rooms: used };
      scopeSave(next, `room type ${rt.label} removed` + (used ? ` — ${many(used, "room keeps", "rooms keep")} the name and read Needs review` : ""));
      return true;
    }
    case "scope.task.set": case "scope.task.add": {
      admin();
      const next = copyOf(rules);
      let t: TaskRule;
      let set: Record<string, unknown>;
      if (name === "scope.task.add") {
        const nm = word(c.name) || no("the new task needs a name");
        if (rules.tasks.some((x) => low(x.label) === nm.toLowerCase())) no(`a task called ${nm} already exists`);
        const per = c.sqftPerMin === undefined || !Number(c.sqftPerMin) ? null : amount(c.sqftPerMin, "sqftPerMin", 0.01);
        const flat = c.flatMinutes === undefined ? 0 : amount(c.flatMinutes, "flatMinutes");
        if (per === null && !flat) no("the new task needs sqftPerMin (one minute per that many square feet) or flatMinutes");
        t = { id: uid("task"), label: nm, sqftPerMin: per, flatMin: per === null ? flat : 0, autoFor: [], addable: true, ...(c.floorCare === true ? { floorCare: true } : {}) };
        next.tasks.push(t);
        set = { ...(c.frequency !== undefined && word(c.frequency) ? { frequency: c.frequency } : {}), ...(c.rounds !== undefined ? { rounds: c.rounds } : {}) };
      } else {
        t = next.tasks.find((x) => x.id === w.task(c.task).id)!;
        set = obj(c.set, "set");
        if (!Object.keys(set).length) no("nothing to set");
      }
      for (const [k, v] of Object.entries(set)) {
        if (k === "name") {
          const nm = word(v) || no("the name is empty");
          if (next.tasks.some((x) => x.id !== t.id && low(x.label) === nm.toLowerCase())) no(`a task called ${nm} already exists`);
          t.label = nm;
        } else if (k === "sqftPerMin") { t.sqftPerMin = amount(v, "sqftPerMin", 0.01); t.flatMin = 0; }
        else if (k === "flatMinutes") { t.flatMin = amount(v, "flatMinutes"); t.sqftPerMin = null; }
        else if (k === "frequency") { if (word(v)) t.frequency = frequency(v); else delete t.frequency; }
        else if (k === "addable") t.addable = yes(v, "addable");
        else if (k === "rounds") {
          if (t.floorCare) no("a floor-care task is never done on a round");
          setTaskRounds(t, list(v).map(round));
        } else no(`"${k}" cannot be set on a task (name, sqftPerMin, flatMinutes, frequency, addable, rounds)`);
      }
      if (name === "scope.task.set" && JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      step.data = { id: t.id };
      scopeSave(next, name === "scope.task.add" ? `task ${t.label} added` : `task ${t.label} changed — rooms and schedules brought up to date`);
      return true;
    }
    case "scope.task.remove": {
      admin();
      const t = w.task(c.task);
      const used = spaces().filter((sp) => rawSpaceTasks(rules, sp).includes(t.id)).length;
      if (used && c.evenIfUsed !== true) no(`${used} room${used === 1 ? " has" : "s have"} ${t.label} — add evenIfUsed:true and it comes off every room and schedule`);
      const next = copyOf(rules);
      next.tasks = next.tasks.filter((x) => x.id !== t.id);
      for (const rt of next.roomTypes) if (rt.includedTasks?.includes(t.id)) rt.includedTasks = rt.includedTasks.filter((x) => x !== t.id);
      if (next.general.includedTasks?.includes(t.id)) next.general.includedTasks = next.general.includedTasks.filter((x) => x !== t.id);
      // the rooms that listed it by hand let go of it too (Scope's own delete leaves that to the next edit of each room)
      for (const sp of spaces()) if (Array.isArray(sp.spaceTasks) && sp.spaceTasks.includes(t.id)) sp.spaceTasks = sp.spaceTasks.filter((x) => x !== t.id);
      step.data = { rooms: used };
      scopeSave(next, `task ${t.label} removed` + (used ? ` — taken off ${many(used, "room")} and their schedules` : ""));
      return true;
    }
    case "scope.duty.set": case "scope.duty.add": case "scope.duty.remove": {
      admin();
      const next = copyOf(rules);
      const when = (v: unknown) => (["start", "end", "anytime"] as const).find((x) => x === low(v)) ?? no('when is "start", "end" or "anytime"');
      if (name === "scope.duty.add") {
        const nm = word(c.name) || no("the new duty needs a name");
        if (rules.nonSpaceDefs.some((x) => low(x.label) === nm.toLowerCase())) no(`a duty called ${nm} already exists`);
        const mins = c.minutes === undefined ? 30 : amount(c.minutes, "minutes", 1);
        const pos = c.when === undefined ? "anytime" : when(c.when);
        const made = { id: uid("ns"), label: nm, defaultHours: Math.round((mins / 60) * 100) / 100, minutes: mins, qualifierIds: [] as string[], ...(pos === "anytime" ? {} : { position: pos }) };
        next.nonSpaceDefs.push(made);
        step.data = { id: made.id };
        scopeSave(next, `duty ${nm} added (${mins} min each)`);
        return true;
      }
      const def = w.duty(c.duty);
      const on = (data.nonSpace ?? []).filter((x) => x.defId === def.id).length;
      if (name === "scope.duty.remove") {
        if (on && c.evenIfUsed !== true) no(`${def.label} is on ${on} schedule${on === 1 ? "" : "s"} — duty.remove takes it off each, or add evenIfUsed:true (the schedules keep theirs, at the minutes they have)`);
        next.nonSpaceDefs = next.nonSpaceDefs.filter((x) => x.id !== def.id);
        scopeSave(next, `duty ${def.label} removed from Scope`);
        return true;
      }
      const d = next.nonSpaceDefs.find((x) => x.id === def.id)!;
      const set = obj(c.set, "set");
      if (!Object.keys(set).length) no("nothing to set");
      for (const [k, v] of Object.entries(set)) {
        if (k === "name") {
          const nm = word(v) || no("the name is empty");
          if (next.nonSpaceDefs.some((x) => x.id !== d.id && low(x.label) === nm.toLowerCase())) no(`a duty called ${nm} already exists`);
          d.label = nm;
        } else if (k === "minutes") { d.minutes = amount(v, "minutes", 1); d.defaultHours = Math.round((d.minutes / 60) * 100) / 100; }
        else if (k === "when") { const p = when(v); if (p === "anytime") delete d.position; else d.position = p; }
        else no(`"${k}" cannot be set on a duty (name, minutes, when)`);
      }
      if (JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      // the schedules that already carry it follow its new name and minutes, as a fresh pick would read
      const per = nonSpaceOccurrenceMinutes(next, d);
      for (const row of data.nonSpace ?? []) {
        if (row.defId !== d.id) continue;
        row.name = d.label;
        if (Number(row.count) > 0) { row.minutesPer = per; row.hours = Math.round((Number(row.count) * per) / 60 * 100) / 100; }
      }
      scopeSave(next, `duty ${d.label} changed` + (on ? ` — the ${on} schedule${on === 1 ? "" : "s"} that have it follow` : ""));
      return true;
    }
    case "scope.break.set": case "scope.break.add": case "scope.break.remove": {
      admin();
      const next = copyOf(rules);
      const shiftName = (v: unknown) => w.shiftNames().find((n) => low(n) === low(v)) ?? no(`"${word(v)}" is not a shift (${w.shiftNames().join(" / ")})`);
      if (name === "scope.break.add") {
        const nm = word(c.name) || no("the new break needs a name");
        const made = {
          id: uid("brk"), label: nm, start: clock(c.start, "start"), minutes: amount(c.minutes ?? 15, "minutes"),
          ...(c.unpaid === true ? { unpaid: true } : {}), ...(word(c.shift) ? { shift: shiftName(c.shift) } : {})
        };
        (next.breaks ?? (next.breaks = [])).push(made);
        step.data = { id: made.id };
        scopeSave(next, `break ${nm} added at ${made.start}` + (made.shift ? ` on ${made.shift}` : " on every shift"));
        return true;
      }
      const raw = word(c.break) || no("the break is missing");
      const all = rules.breaks ?? [];
      let hits = all.filter((b) => b.id === raw);
      if (!hits.length) hits = all.filter((b) => low(b.label) === raw.toLowerCase() && (!word(c.shift) || low(b.shift) === low(c.shift)));
      if (!hits.length) no(`no break is called ${raw}${word(c.shift) ? " on " + word(c.shift) : ""} (scope lists them)`);
      if (hits.length > 1) no(`${hits.length} breaks are called ${raw} (${hits.map((b) => `${b.shift ?? "every shift"} = ${b.id}`).join("; ")}) — add shift, or use the id`);
      if (name === "scope.break.remove") {
        next.breaks = next.breaks.filter((b) => b.id !== hits[0].id);
        scopeSave(next, `break ${hits[0].label} removed`);
        return true;
      }
      const b = next.breaks.find((x) => x.id === hits[0].id)!;
      const set = obj(c.set, "set");
      if (!Object.keys(set).length) no("nothing to set");
      for (const [k, v] of Object.entries(set)) {
        if (k === "name") b.label = word(v) || no("the name is empty");
        else if (k === "start") b.start = clock(v, "start");
        else if (k === "minutes") b.minutes = amount(v, "minutes");
        else if (k === "unpaid") { if (yes(v, "unpaid")) b.unpaid = true; else delete b.unpaid; }
        else if (k === "shift") { if (word(v) && low(v) !== "every shift") b.shift = shiftName(v); else delete b.shift; }
        else no(`"${k}" cannot be set on a break (name, start, minutes, unpaid, shift)`);
      }
      if (JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      scopeSave(next, `break ${b.label} changed — every schedule on ${b.shift ?? "every shift"} follows`);
      return true;
    }
    case "scope.general": {
      admin();
      const next = copyOf(rules);
      const set = obj(c.set, "set");
      if (!Object.keys(set).length) no("nothing to set");
      for (const [k, v] of Object.entries(set)) {
        if (k === "productiveMinutes") next.general.productiveMinutes = amount(v, "productiveMinutes", 1);
        else if (k === "shiftsPerWeekPerFte") next.general.shiftsPerWeekPerFte = amount(v, "shiftsPerWeekPerFte", 1);
        else if (k === "generalClean") next.general.includedTasks = [...new Set(list(v).map(taskId))];
        else no(`"${k}" cannot be set here (productiveMinutes, shiftsPerWeekPerFte, generalClean)`);
      }
      if (JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      scopeSave(next, "Scope's general settings changed — rooms and schedules brought up to date");
      return true;
    }
    case "scope.procedure": {
      admin();
      const next = copyOf(rules);
      const p = { ...(next.procedure ?? { steps: [], show: true, example: true }) };
      if (c.show !== undefined) p.show = yes(c.show, "show");
      if (c.steps !== undefined) {
        p.steps = list(c.steps).map((s) => {
          const o = typeof s === "string" ? { title: s } : obj(s, "a step");
          const title = word(o.title) || no("a step needs a title");
          return { title, ...(word(o.detail) ? { detail: word(o.detail) } : {}) };
        });
        p.example = false;
      }
      if (c.show === undefined && c.steps === undefined) no("say what changes: steps, show");
      next.procedure = p;
      if (JSON.stringify(next) === JSON.stringify(rules)) { step.said = "already so"; return true; }
      scopeSave(next, `the cleaning procedure has ${p.steps.length} step${p.steps.length === 1 ? "" : "s"} and is ${p.show ? "printed on" : "left off"} schedules`);
      return true;
    }

    // ───────────────────────────── shifts, workers, departments ─────────────────────────────
    case "shift.set": {
      admin();
      const nm = w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`);
      if (c.starts === undefined && c.ends === undefined) no("say what changes: starts, ends");
      const box = data.v7 as { shifts?: { id?: string; name?: string; code?: string; start?: string; end?: string; active?: boolean }[] };
      if (!Array.isArray(box.shifts) || !box.shifts.length) preloadShifts(data.v7, false);
      let rec = box.shifts!.find((x) => low(x.name) === nm.toLowerCase());
      const now = shiftFor(data, { shift: nm } as ClassicSchedule);
      if (!rec) { rec = { id: uid("sh"), name: nm, code: nm.split(" ")[0], start: formatClock(now.start), end: formatClock(now.end), active: true }; box.shifts!.push(rec); }
      const start = c.starts === undefined ? formatClock(now.start) : clock(c.starts, "starts");
      const end = c.ends === undefined ? formatClock(now.end) : clock(c.ends, "ends");
      if (start === formatClock(now.start) && end === formatClock(now.end)) { step.said = "already so"; return true; }
      rec.start = start; rec.end = end;
      const on = w.schedules().filter((s) => low(s.shift) === nm.toLowerCase()).length;
      changed(`${nm} is ${start} – ${end}` + (on ? ` — ${on} schedule${on === 1 ? "" : "s"} follow` : ""));
      return true;
    }
    case "worker.add": {
      const nm = word(c.name) || no("the worker needs a name");
      const all = data.v7.employees ?? (data.v7.employees = []);
      if (all.some((e) => low(e.displayName) === nm.toLowerCase())) no(`a worker called ${nm} is already on the list`);
      const shift = word(c.shift) ? w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`) : "1st Shift";
      const [first, ...rest] = nm.split(" ");
      // the same record Max Team's form saves
      const made: ClassicEmployee = {
        id: uid("emp"), employeeId: "", firstName: first, lastName: rest.join(" "), displayName: nm, role: word(c.role) || "EVS Worker", shift,
        buildingOrArea: "", phone: "", email: "", languages: "", certifications: "", birthday: "", startDate: "", payRate: "",
        onDays: "", offDays: "", ptoDates: "", isProjectTech: false, notes: ""
      };
      all.push(made);
      step.data = { id: made.id };
      changed(`${nm} added to the workers (${shift})`);
      return true;
    }
    case "worker.set": {
      const raw = word(c.worker) || no("the worker is missing");
      const all = data.v7.employees ?? [];
      const hits = all.filter((e) => e.id === raw || low(e.displayName) === raw.toLowerCase());
      if (hits.length !== 1) no(hits.length ? `${hits.length} workers are called ${raw} — use the id (${hits.map((e) => e.id).join(", ")})` : `no worker is called ${raw} (send {"do":"workers"} for the list)`);
      const e = hits[0];
      const before = JSON.stringify(e);
      const set = obj(c.set, "set");
      if (!Object.keys(set).length) no("nothing to set");
      for (const [k, v] of Object.entries(set)) {
        if (k === "name") {
          const nm = word(v) || no("the name is empty");
          if (all.some((x) => x.id !== e.id && low(x.displayName) === nm.toLowerCase())) no(`a worker called ${nm} is already on the list`);
          const [first, ...rest] = nm.split(" ");
          e.displayName = nm; e.firstName = first; e.lastName = rest.join(" ");
          // the schedules that name this worker follow
          for (const s of data.v7.schedules ?? []) if (s.employeeId === e.id) { s.employee = nm; s.updatedAt = new Date().toISOString(); }
        } else if (k === "shift") e.shift = w.shiftNames().find((n) => low(n) === low(v)) ?? no(`"${word(v)}" is not a shift (${w.shiftNames().join(" / ")})`);
        else if (k === "role") e.role = word(v) || no("the role is empty");
        else no(`"${k}" cannot be set on a worker (name, shift, role)`);
      }
      if (JSON.stringify(e) === before) { step.said = "already so"; return true; }
      changed(`worker ${word(e.displayName)} changed`);
      return true;
    }
    case "department.color": {
      const d = departmentsOf(spaces()).find((x) => low(x) === low(c.department)) ?? no(`no room is in a department called ${word(c.department)} (send {"do":"departments"} for the list)`);
      const col = low(c.color);
      if (!isHexColor(col)) no('the color must be written like "#1f77b4"');
      if (low(deptColorMap(data)[d]) === col) { step.said = "already so"; return true; }
      setDeptColor(data, d, col);
      changed(`department ${d} is ${col}`);
      return true;
    }

    // ───────────────────────────── a room's shape ─────────────────────────────
    case "room.split": {
      mayShape();
      const sp = w.room(c.room, c);
      if (!hasShape(sp)) no(`room ${num(sp)} has no shape on a floor map, so it cannot be split — room.copy makes a second room with the same details`);
      const taken = spaces().map((x) => word(x.roomNumber)).filter(Boolean);
      let picks: SplitPick[];
      let across: number;
      if (c.pieces !== undefined) {
        across = c.across === undefined ? defaultAcross(sp.visualPts!, Number(sp.squareFeet) || 0) : Math.round(amount(c.across, "across", 2));
        picks = list(c.pieces).map((p) => {
          const o = obj(p, "a piece");
          return {
            tileIds: list(o.squares).map((x) => word(x)), roomNumber: word(o.roomNumber), ...(word(o.roomName) ? { roomName: word(o.roomName) } : {}),
            ...(o.squareFeet !== undefined && word(o.squareFeet) !== "" ? { squareFeet: amount(o.squareFeet, "squareFeet") } : {})
          };
        });
        if (!picks.length) no("no pieces were listed");
      } else {
        const into = Math.round(amount(c.into, "into", 2));
        if (into > 12) no("into is 12 at the most — for more, split a piece again");
        const per = Math.max(1, Math.round(12 / into));
        across = into * per;
        const g = splitGrid(sp.visualPts!, across);
        const along = g.cols >= g.rows ? "c" : "r";
        const count = along === "c" ? g.cols : g.rows;
        const given = list(c.numbers).map((x) => word(x));
        const used = new Set(taken);
        picks = [];
        for (let k = 1; k < into; k++) {
          const tiles = g.tiles.filter((t) => Math.min(into - 1, Math.floor((t[along] * into) / count)) === k);
          const number = given[k - 1] || nextRoomNumber(word(sp.roomNumber), used);
          if (number) used.add(number);
          picks.push({ tileIds: tiles.map((t) => t.id), roomNumber: number });
        }
      }
      for (const p of picks) {
        if (p.roomNumber && spaces().some((x) => x.id !== sp.id && low(x.roomNumber) === low(p.roomNumber) && low(x.building) === low(sp.building) && low(x.floor) === low(sp.floor))) {
          no(`a room numbered ${p.roomNumber} is already on that floor`);
        }
      }
      const grid = splitGrid(sp.visualPts!, across);
      const plan = planSplit(sp, grid, picks, taken);
      if (!plan.ok) { no(plan.reason); return true; }
      const res = applySplit(data, sp.id, plan.pieces, rules);
      if (!res.ok) { no(res.reason); return true; }
      const all = [res.stays, ...res.made];
      if (syncPlansToRooms(data.plans, spaces(), all.map((r) => r.id))) fx.plans = true;
      step.data = { rooms: all.map((r) => ({ id: r.id, number: word(r.roomNumber), squareFeet: Math.round(Number(r.squareFeet) || 0) })) };
      changed(`room ${num(res.stays)} is now ${all.length} rooms — the new ones have the same type, floor, department and tasks, and are on the same schedules`);
      return true;
    }
    case "room.unmerge": {
      mayShape();
      const sp = w.room(c.room, c);
      const cant = cantUnmerge(spaces(), sp);
      if (cant) no(cant);
      const res = unmergeRoom(data, sp.id, rules);
      if (!res.ok) { no(res.reason); return true; }
      if (syncPlansToRooms(data.plans, spaces(), res.rooms.map((r) => r.id))) fx.plans = true;
      step.data = { rooms: res.rooms.map((r) => ({ id: r.id, number: word(r.roomNumber), squareFeet: Math.round(Number(r.squareFeet) || 0) })) };
      changed(`unmerged — ${res.rooms.map(num).join(", ")} are separate rooms again, as they were before the merge, on the same schedules`);
      return true;
    }

    // ───────────────────────────── Max Floor Care ─────────────────────────────
    case "floorcare.save": {
      const nm = word(c.name) || no("the floor-care schedule needs a name");
      const store = side().floorCare;
      const old = store.schedules.find((x) => low(x.name) === nm.toLowerCase());
      if (!old && nameTaken(nm)) no(`a schedule called ${nm} already exists in Max Schedules`);
      const now = new Date().toISOString();
      const fc: FcSchedule = old ? copyOf(old) : { id: uid("fc"), name: nm, shift: "3rd Shift", techs: [{ key: "T1" }], equipment: {}, stops: [], createdAt: now, updatedAt: now };
      if (c.shift !== undefined) fc.shift = w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`);
      if (c.techs !== undefined) {
        const names = Array.isArray(c.techs) ? c.techs.map((x) => word(x)) : Array.from({ length: Math.round(amount(c.techs, "techs", 1)) }, () => "");
        if (names.length < 1 || names.length > 4) no("a floor-care schedule has 1 to 4 technicians");
        fc.techs = names.map((n, i): FcTech => {
          if (!n) return fc.techs[i] && !Array.isArray(c.techs) ? fc.techs[i] : { key: "T" + (i + 1) };
          const e = (data.v7.employees ?? []).filter((x) => x.id === n || low(x.displayName) === n.toLowerCase());
          if (e.length !== 1) no(e.length ? `${e.length} workers are called ${n} — use the id` : `no worker is called ${n} (send {"do":"workers"} for the list)`);
          return { key: "T" + (i + 1), employeeId: e[0].id, name: word(e[0].displayName) };
        });
        fc.stops = fc.stops.filter((s) => fc.techs.some((t) => t.key === s.techKey));
      }
      const fcIds = new Set(floorCareTasks(rules).map((t) => t.id));
      const fcTask = (ref: unknown) => { const t = w.task(ref); return fcIds.has(t.id) ? t : no(`${t.label} is not a floor-care task (${floorCareTasks(rules).map((x) => x.label).join(" · ")})`); };
      if (c.equipment !== undefined) {
        const eq: Record<string, FcEquip> = {};
        for (const [k, v] of Object.entries(obj(c.equipment, "equipment"))) {
          const o = obj(v, "a machine");
          eq[fcTask(k).id] = { label: word(o.label) || "Custom", sqftPerHour: amount(o.sqftPerHour, "sqftPerHour", 1), ...(word(o.basis) ? { basis: word(o.basis) } : {}) };
        }
        fc.equipment = eq;
      }
      if (c.stops !== undefined) {
        const others = store.schedules.filter((x) => x.id !== fc.id).flatMap((x) => x.stops);
        const stops: FcStop[] = [];
        for (const raw of list(c.stops)) {
          const o = obj(raw, "a stop");
          const sp = w.room(o.room, c);
          const t = fcTask(o.task);
          const tech = word(o.tech) || fc.techs[0].key;
          if (!fc.techs.some((x) => x.key === tech)) no(`there is no technician ${tech} on this schedule (${fc.techs.map((x) => x.key).join(", ")})`);
          const booked = [...others, ...stops].filter((s) => s.spaceId === sp.id).map((s) => s.taskId);
          if (booked.includes(t.id)) no(`${t.label} in room ${num(sp)} is already on a floor-care schedule`);
          if (!fcOfferable(rules, sp, new Set(booked)).includes(t.id)) no(`${t.label} does not apply to room ${num(sp)} (its floor, what it is marked as not needing, or the same pass is already booked there)`);
          stops.push({ spaceId: sp.id, taskId: t.id, techKey: tech });
        }
        fc.stops = stops;
      }
      if (!old && !fc.stops.length) no("a new floor-care schedule needs stops");
      fc.name = nm;
      fc.updatedAt = now;
      fc.linkedScheduleId = fcScheduleId(fc);
      shipToSchedules(data, rules, fc);
      store.schedules = [...store.schedules.filter((x) => x.id !== fc.id), fc];
      fx.floorCare = true;
      const t = fcTiming(rules, spaces(), fc);
      step.data = { id: fc.id, scheduleId: fc.linkedScheduleId, stops: fc.stops.length, minutes: Math.round(t.total), minutesPerTech: t.perTech };
      changed(`floor-care schedule ${nm} ${old ? "changed" : "made"} — ${many(fc.stops.length, "stop")}, ${Math.round(t.total)} min, in Max Schedules`);
      return true;
    }
    case "floorcare.delete": {
      const store = side().floorCare;
      const fc = store.schedules.find((x) => x.id === word(c.name) || low(x.name) === low(c.name)) ?? no(`no floor-care schedule is called ${word(c.name)}`);
      unship(data, fc);
      store.schedules = store.schedules.filter((x) => x.id !== fc.id);
      fx.floorCare = true;
      changed(`floor-care schedule ${fc.name} deleted, and its schedule in Max Schedules with it`);
      return true;
    }

    // ───────────────────────────── Max Sanitation · Max Policing ─────────────────────────────
    case "sanitation.save": {
      const nm = word(c.name) || no("the route needs a name");
      const store = side().routes;
      const old = store.sanitation.find((x) => low(x.name) === nm.toLowerCase());
      if (!old && nameTaken(nm)) no(`a schedule called ${nm} already exists in Max Schedules`);
      const now = new Date().toISOString();
      const route: SanRoute = old ? copyOf(old) : { id: uid("san"), name: nm, shift: "1st Shift", building: "", planId: "", dock: null, seq: [], createdAt: now, updatedAt: now };
      if (c.shift !== undefined) route.shift = w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`);
      if (c.stops !== undefined) {
        const seq: string[] = [];
        let planId = "";
        for (const raw of list(c.stops)) {
          if (low(raw) === "dock") { seq.push(DOCK); continue; }
          const sp = w.room(raw, c);
          if (!isSoiledUtility(sp)) no(`room ${num(sp)} is not a soiled utility room (its name or type has to say "soil")`);
          if (!hasShape(sp)) no(`room ${num(sp)} has no shape on a floor map, so the route cannot be measured to it`);
          const pid = String(sp.visualPlanId ?? "");
          if (planId && pid !== planId) no(`room ${num(sp)} is on a different floor map — one route runs on one floor`);
          planId = pid;
          if (!route.building) route.building = word(sp.building);
          seq.push(sp.id);
        }
        if (!seq.some((x) => x !== DOCK)) no("the route needs at least one soiled utility room");
        if (old && route.dock && route.planId && route.planId !== planId && c.dock === undefined) no("these rooms are on a different floor map from the dock — give the dock again");
        route.seq = seq; route.planId = planId;
        route.building = word(spaces().find((x) => x.id === seq.find((s) => s !== DOCK))?.building);
      }
      if (c.dock !== undefined) {
        const o = obj(c.dock, "dock");
        if (o.room !== undefined) {
          const sp = w.room(o.room, c);
          if (!hasShape(sp)) no(`room ${num(sp)} has no shape on a floor map, so it cannot be the dock`);
          if (route.planId && String(sp.visualPlanId ?? "") !== route.planId) no(`the dock room ${num(sp)} is on a different floor map from the stops`);
          const p = centroidOf(sp.visualPts!);
          route.dock = { x: Math.round(p.x), y: Math.round(p.y) };
        } else route.dock = { x: amount(o.x, "dock x"), y: amount(o.y, "dock y") };
      }
      if (!route.dock) no("the route needs a dock — where the cart starts and unloads: { room } or { x, y }");
      if (!route.seq.length) no("the route needs stops");
      route.name = nm; route.updatedAt = now;
      const plan = data.plans.find((p) => String(p.id) === route.planId) ?? null;
      const sched = shipSanitation(data, plan, route);
      store.sanitation = [...store.sanitation.filter((x) => x.id !== route.id), route];
      fx.routes = true;
      const t = sanTiming(plan, spaces(), route);
      step.data = { id: route.id, scheduleId: sched.id, minutes: Math.round(t.total), ...(t.unscaled ? { note: "this floor map has no scale, so walking time could not be counted" } : {}) };
      changed(`sanitation route ${nm} ${old ? "changed" : "made"} — ${many(route.seq.filter((x) => x !== DOCK).length, "pickup")}, ${Math.round(t.total)} min, in Max Schedules`);
      return true;
    }
    case "policing.save": {
      const nm = word(c.name) || no("the route needs a name");
      const store = side().routes;
      const old = store.policing.find((x) => low(x.name) === nm.toLowerCase());
      if (!old && nameTaken(nm)) no(`a schedule called ${nm} already exists in Max Schedules`);
      const now = new Date().toISOString();
      const route: PoliceRoute = old ? copyOf(old) : { id: uid("pol"), name: nm, shift: "1st Shift", building: "", planId: "", stops: [], createdAt: now, updatedAt: now };
      if (c.shift !== undefined) route.shift = w.shiftNames().find((n) => low(n) === low(c.shift)) ?? no(`"${word(c.shift)}" is not a shift (${w.shiftNames().join(" / ")})`);
      if (c.stops !== undefined) {
        const allowed = new Set(policeTasks(rules));
        const stops: PoliceStop[] = [];
        let planId: string | null = null;
        for (const raw of list(c.stops)) {
          const o = obj(raw, "a stop");
          const sp = w.room(o.room, c);
          if (!isPoliceable(rules, sp)) no(`room ${num(sp)} is not a lobby, restroom, waiting room or corridor — a porter round does not go there`);
          const t = w.task(o.task);
          if (!allowed.has(t.id)) no(`${t.label} is not a task a porter carries (never floor care)`);
          const pid = String(sp.visualPlanId ?? "");
          if (planId !== null && pid !== planId) no(`room ${num(sp)} is on a different floor map — one round runs on one floor`);
          planId = pid;
          if (stops.some((s) => s.spaceId === sp.id && s.taskId === t.id)) no(`${t.label} in room ${num(sp)} is listed twice`);
          stops.push({ spaceId: sp.id, taskId: t.id });
        }
        if (!stops.length) no("the round needs at least one stop");
        route.stops = stops; route.planId = planId ?? "";
        route.building = word(spaces().find((x) => x.id === stops[0].spaceId)?.building);
      }
      if (!route.stops.length) no("the round needs stops");
      route.name = nm; route.updatedAt = now;
      const sched = shipPolicing(data, rules, route);
      store.policing = [...store.policing.filter((x) => x.id !== route.id), route];
      fx.routes = true;
      const mins = route.stops.reduce((s, x) => { const sp = spaces().find((r) => r.id === x.spaceId); return s + (sp ? policeStopMinutes(rules, sp, x.taskId) : 0); }, 0);
      step.data = { id: route.id, scheduleId: sched.id, minutes: Math.round(mins) };
      changed(`porter round ${nm} ${old ? "changed" : "made"} — ${many(route.stops.length, "stop")}, ${Math.round(mins)} min, in Max Schedules`);
      return true;
    }
    case "sanitation.delete": case "policing.delete": {
      const store = side().routes;
      const key = name === "sanitation.delete" ? "sanitation" : "policing";
      const all = store[key] as (SanRoute | PoliceRoute)[];
      const route = all.find((x) => x.id === word(c.name) || low(x.name) === low(c.name)) ?? no(`no ${key} route is called ${word(c.name)}`);
      unshipRoute(data, route);
      (store[key] as (SanRoute | PoliceRoute)[]) = all.filter((x) => x.id !== route.id);
      fx.routes = true;
      changed(`${key} route ${route.name} deleted, and its schedule in Max Schedules with it`);
      return true;
    }
    default: return false;
  }
}
