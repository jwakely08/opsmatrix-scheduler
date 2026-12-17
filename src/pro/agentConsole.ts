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
  addRoomsToSchedule, applyRoomPatch, coverageForSpace, createSchedule, deleteSchedule, notCleaned,
  removeRoomsFromSchedule, schedName, setCoverage, setScheduleNote, uncovered, FLOOR_TYPES,
  type ClassicData, type ClassicSchedule, type ClassicSpace
} from "./classicStore";
import { isFloorCareTask, spaceCleanability, typeIdFromLabelStrict, type Rules } from "./rules";
import { DAY_SHORT, planDays, runningDays, setScheduleDays } from "./dayPlan";
import { scheduleCapacity } from "./scheduleDoc";
import { paidClock, schedInfo } from "./schedList";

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

class Refused extends Error {}
const no = (why: string): never => { throw new Refused(why); };
const word = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
const low = (v: unknown) => word(v).toLowerCase();
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]);
const round1 = (n: number) => Math.round(n * 10) / 10;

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
    "rooms": { where: { building: "", floor: "", department: "", type: "", floorType: "", schedule: "102 | none", search: "" }, limit: 500 },
    "room": { room: "N-101" },
    "unassigned": { where: { floor: "3" } },
    "roomtypes": {}
  },
  change: {
    "schedule.create": { name: "118", shift: "1st Shift", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], rooms: [] },
    "schedule.rename": { schedule: "118", name: "118 East" },
    "schedule.delete": { schedule: "118" },
    "schedule.days": { schedule: "102", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] },
    "schedule.note": { schedule: "102", text: "" },
    "schedule.add": { schedule: "102", rooms: ["N-101"], move: false, after: "N-100" },
    "schedule.remove": { schedule: "102", rooms: ["N-101"] },
    "schedule.move": { rooms: ["N-101"], to: "103", after: "N-200" },
    "schedule.order": { schedule: "102", rooms: ["N-103", "N-102", "N-101"] },
    "schedule.set": { schedule: "102", rooms: ["N-103", "N-102", "N-101"], move: false },
    "room.set": { rooms: ["N-101"], set: { roomName: "", roomNumber: "", roomType: "", floorType: "", department: "", squareFeet: 0, fixtureCount: 0, priority: "1 | 2 | 3", cleanable: true } }
  },
  notes: [
    "schedule.add leaves out a room another schedule already cleans, unless move:true (then it moves). It puts new rooms at the end, or after / before the room named.",
    "schedule.order puts the rooms listed first, in that order; rooms not listed keep their order after them. With after / before, the listed rooms go beside that room instead.",
    "schedule.set makes the schedule exactly these rooms in this order: others come off, missing ones go on.",
    "room.set takes room, rooms, or where (the same filter as rooms). A room type must be one of roomtypes; a floor type one of: " + FLOOR_TYPES.join(" / ") + "."
  ]
};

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
      (!sched || (on ? on.has(sp.id) : coverageForSpace(data, sp.id).length === 0)));
  }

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

  function schedOut(s: ClassicSchedule) {
    const info = schedInfo(data, rules, s);
    const clock = paidClock(info.minutes, scheduleCapacity(data, rules, s));
    const week = planDays(data, rules, s);
    return {
      id: s.id, name: schedName(s), shift: word(s.shift), worker: word(s.employee), kind: info.kind,
      days: runningDays(s).map((d) => DAY_SHORT[d]),
      rooms: info.members.length, where: info.where,
      hours: round1(clock.minutes / 60), of: round1(clock.of / 60), over: clock.minutes > clock.of,
      ...(week && !week.fixed ? { dayMinutes: Object.fromEntries(week.days.map((d) => [DAY_SHORT[d], Math.round(week.minutes[d])])) } : {}),
      note: word(s.notes)
    };
  }
  return { spaces, schedules, room, rooms, schedule, matching, roomOut, schedOut, stale };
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
export function runConsole(data: ClassicData, rules: Rules, input: unknown, opts: { check?: boolean } = {}): ConsoleResult {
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
  const w = world(data, rules);

  cmds.forEach((c, i) => {
    const name = word(c && typeof c === "object" ? c.do : "");
    const step: StepResult = { n: i + 1, do: name, ok: true };
    if (!out.ok) { out.results.push({ ...step, ok: false, error: "not run — an earlier command could not be done" }); return; }
    try {
      if (!c || typeof c !== "object" || !name) no('each command needs "do" (send {"do":"help"} for the list)');
      const changed = (said: string) => { step.said = said; out.changes++; w.stale(); };
      switch (name) {
        case "help": step.data = CONSOLE_HELP; break;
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
          step.data = { ...w.schedOut(s), roomList: members.map((sp, n) => ({ stop: n + 1, ...w.roomOut(sp, false), floor: word(sp.floor), department: word(sp.department) })) };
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
        case "room": step.data = w.roomOut(w.room(c.room, c)); break;
        case "roomtypes": step.data = { roomTypes: rules.roomTypes.map((t) => t.label), floorTypes: FLOOR_TYPES }; break;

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
            else if (k === "cleanable") patch.cleanability = v === true || low(v) === "true" || low(v) === "yes" ? "Cleanable" : "Non-cleanable";
            else no(`"${k}" cannot be set here (roomName, roomNumber, roomType, floorType, department, squareFeet, fixtureCount, priority, cleanable)`);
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
        default: no(`"${name}" is not a command (send {"do":"help"} for the list)`);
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
