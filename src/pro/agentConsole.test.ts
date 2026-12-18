// The agent console: a list of commands in one go — all or nothing, through the app's own actions.
import { describe, it, expect } from "vitest";
import { runConsole, type ConsoleResult } from "./agentConsole";
import { defaultRules } from "./rules";
import { createSchedule, addRoomsToSchedule, coverageForSpace, syncSpaceMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { settleAllDayPlans, runningDays } from "./dayPlan";

const rules = defaultRules();
const TYPES = ["Office", "Exam Room", "Patient Room", "Restroom", "Conference Room", "Office"];

function world(): ClassicData {
  const d: ClassicData = { v7: { spaces: [], schedules: [], settings: {} }, plans: [], nonSpace: [] };
  for (let i = 1; i <= 12; i++) {
    d.v7.spaces!.push({
      id: "r" + i, roomNumber: "N-" + (100 + i), roomName: "ROOM " + i, roomType: TYPES[i % TYPES.length], floorType: "Carpet",
      squareFeet: 100, fixtureCount: 1, building: "North", floor: i <= 6 ? "1" : "2", department: i <= 6 ? "East" : "West", spaceTasks: []
    } as ClassicSpace);
  }
  // the same number in another building, and a room EVS does not clean
  d.v7.spaces!.push({ id: "s1", roomNumber: "N-101", roomName: "TWIN", roomType: "Office", floorType: "Carpet", squareFeet: 100, building: "South", floor: "1", spaceTasks: [] } as ClassicSpace);
  d.v7.spaces!.push({ id: "m1", roomNumber: "M-1", roomName: "MECH", roomType: "Office", floorType: "Carpet", squareFeet: 100, building: "North", floor: "1", cleanability: "Non-cleanable", spaceTasks: [] } as ClassicSpace);
  for (const sp of d.v7.spaces!) syncSpaceMinutes(sp, rules);
  const mk = (name: string, ids: string[]) => { const s = createSchedule(d, name, "1st Shift", ""); s.days = [1, 2, 3, 4, 5]; addRoomsToSchedule(d, rules, s.id, ids); };
  mk("101", ["r2", "r3", "r4"]);
  mk("102", ["r7", "r8", "r9", "r10"]);
  settleAllDayPlans(d, rules);
  return d;
}
const order = (d: ClassicData, name: string) => (d.v7.schedules!.find((s) => s.name === name)?.spaceOrder ?? []).join(",");
const run = (d: ClassicData, cmds: unknown, check = false): ConsoleResult => runConsole(d, rules, cmds, { check });
const data = <T,>(r: ConsoleResult, n = 0) => r.results[n].data as T;

describe("reading", () => {
  it("summary, schedules, one schedule's rooms in order, rooms by a filter, rooms on no schedule", () => {
    const d = world();
    const r = run(d, [{ do: "summary" }, { do: "schedules" }, { do: "schedule", schedule: "102" }, { do: "rooms", where: { floor: "2", schedule: "none" } }, { do: "unassigned" }, { do: "room", room: "N-108" }]);
    expect(r.ok).toBe(true);
    expect(r.changes).toBe(0);
    expect(data<{ rooms: number; schedules: number; onNoSchedule: number }>(r, 0)).toMatchObject({ rooms: 14, schedules: 2, onNoSchedule: 6 });
    const scheds = data<{ name: string; rooms: number; days: string[]; hours: number; of: number }[]>(r, 1);
    expect(scheds.map((s) => s.name)).toEqual(["101", "102"]);
    expect(scheds[1]).toMatchObject({ rooms: 4, days: ["Mon", "Tue", "Wed", "Thu", "Fri"] });
    expect(scheds[1].hours).toBeGreaterThan(0);
    expect(data<{ roomList: { stop: number; number: string }[] }>(r, 2).roomList.map((x) => x.number)).toEqual(["N-107", "N-108", "N-109", "N-110"]);
    expect(data<{ count: number; rooms: { number: string }[] }>(r, 3).rooms.map((x) => x.number)).toEqual(["N-111", "N-112"]);
    // the room EVS does not clean is not "waiting for a schedule"
    expect(data<{ rooms: { id: string }[] }>(r, 4).rooms.map((x) => x.id)).toEqual(["r1", "r5", "r6", "r11", "r12", "s1"]);
    expect(data<{ schedules: string[]; floor: string }>(r, 5)).toMatchObject({ schedules: ["102"], floor: "2" });
  });
  it("help lists every command, and text that is not JSON is answered plainly", () => {
    const d = world();
    const help = data<{ change: Record<string, unknown>; read: Record<string, unknown> }>(run(d, '[{"do":"help"}]'));
    expect(Object.keys(help.change)).toContain("schedule.order");
    expect(Object.keys(help.read)).toContain("unassigned");
    const bad = run(d, "reorder 102 please");
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/not JSON/);
  });
});

describe("changing schedules", () => {
  it("reorder: the rooms listed go first in that order, the rest keep theirs — or beside a named room", () => {
    const d = world();
    expect(run(d, [{ do: "schedule.order", schedule: "102", rooms: ["N-110", "N-108"] }]).ok).toBe(true);
    expect(order(d, "102")).toBe("r10,r8,r7,r9");
    run(d, [{ do: "schedule.order", schedule: "102", rooms: ["N-110"], after: "N-109" }]);
    expect(order(d, "102")).toBe("r8,r7,r9,r10");
    const same = run(d, [{ do: "schedule.order", schedule: "102", rooms: ["N-108", "N-107", "N-109", "N-110"] }]);
    expect(same.changes).toBe(0);
    expect(same.results[0].said).toBe("already in that order");
  });
  it("add: at the end, or beside a room; a room another schedule cleans is left out unless move:true", () => {
    const d = world();
    const r = run(d, [{ do: "schedule.add", schedule: "101", rooms: ["N-105", "N-107", "M-1"], after: "N-102" }]);
    expect(r.ok).toBe(true);
    expect(order(d, "101")).toBe("r2,r5,r3,r4");
    expect(data<{ added: number; leftOut: string[] }>(r)).toMatchObject({ added: 1 });
    expect(data<{ leftOut: string[] }>(r).leftOut.join(" ")).toMatch(/N-107 \(on 102.*M-1 \(not cleaned/);
    run(d, [{ do: "schedule.add", schedule: "101", rooms: ["N-107"], move: true }]);
    expect(order(d, "101")).toBe("r2,r5,r3,r4,r7");
    expect(order(d, "102")).toBe("r8,r9,r10");
    expect(coverageForSpace(d, "r7").filter((c) => c.primary)).toHaveLength(1);
  });
  it("move, remove, set exactly, create with rooms and days, rename, note, delete", () => {
    const d = world();
    const r = run(d, [
      { do: "schedule.move", rooms: ["N-108", "N-109"], to: "101", first: true },
      { do: "schedule.remove", schedule: "101", rooms: ["N-104"] },
      { do: "schedule.create", name: "103", days: ["Mon", "Wed", "Fri"], rooms: ["N-112", "N-111"] },
      { do: "schedule.set", schedule: "102", rooms: ["N-110", "N-104", "N-107"] },
      { do: "schedule.rename", schedule: "103", name: "103 West" },
      { do: "schedule.note", schedule: "103 West", text: "check the corridor" },
      { do: "schedule.days", schedule: "101", days: [1, 2, 3, 4, 5, 6, 0] }
    ]);
    expect(r.ok).toBe(true);
    expect(r.changes).toBe(7);
    expect(order(d, "101")).toBe("r8,r9,r2,r3");
    expect(order(d, "103 West")).toBe("r12,r11");
    expect(order(d, "102")).toBe("r10,r4,r7");
    const s103 = d.v7.schedules!.find((s) => s.name === "103 West")!;
    expect(runningDays(s103)).toEqual([1, 3, 5]);
    expect(s103.notes).toBe("check the corridor");
    expect(runningDays(d.v7.schedules!.find((s) => s.name === "101")!)).toHaveLength(7);
    expect(run(d, [{ do: "schedule.delete", schedule: "103 West" }]).ok).toBe(true);
    expect(d.v7.schedules!.map((s) => s.name)).toEqual(["101", "102"]);
    expect(coverageForSpace(d, "r12")).toEqual([]);
  });
});

describe("changing rooms", () => {
  it("one room, several, or every room a filter finds — the minutes follow as after a tap", () => {
    const d = world();
    const before = Number(d.v7.spaces!.find((r) => r.id === "r8")!.estimatedCleaningMinutes);
    const r = run(d, [
      { do: "room.set", room: "N-108", set: { fixtureCount: 6, roomName: "LOUNGE", priority: 1 } },
      { do: "room.set", where: { floor: "2" }, set: { department: "ICU" } },
      { do: "room.set", rooms: ["N-102", "N-103"], set: { roomType: "exam room", floorType: "hard floor — finished" } }
    ]);
    expect(r.ok).toBe(true);
    const r8 = d.v7.spaces!.find((x) => x.id === "r8")!;
    expect(r8).toMatchObject({ fixtureCount: 6, roomName: "LOUNGE", priority: "High", department: "ICU" });
    expect(Number(r8.estimatedCleaningMinutes)).toBeGreaterThan(before);
    expect(d.v7.spaces!.filter((x) => x.department === "ICU")).toHaveLength(6);
    expect(d.v7.spaces!.find((x) => x.id === "r2")).toMatchObject({ roomType: "Exam Room", floorType: "Hard floor — finished" });
    // the rooms stayed exactly where they were on their schedules
    expect(order(d, "101")).toBe("r2,r3,r4");
    expect(order(d, "102")).toBe("r7,r8,r9,r10");
  });
});

describe("nothing is guessed, and a list is all or nothing", () => {
  it("a room number used twice is refused until the building is given; an id always works", () => {
    const d = world();
    const twice = run(d, [{ do: "room", room: "N-101" }]);
    expect(twice.ok).toBe(false);
    expect(twice.results[0].error).toMatch(/2 rooms are numbered N-101.*North.*South.*id:s1/);
    expect(data<{ id: string }>(run(d, [{ do: "room", room: "N-101", building: "South" }])).id).toBe("s1");
    expect(data<{ id: string }>(run(d, [{ do: "room", room: "id:r1" }])).id).toBe("r1");
  });
  it("unknown rooms, schedules, room types, fields and commands are each refused with the reason", () => {
    const d = world();
    const why = (c: unknown) => run(world(), [c]).results[0].error;
    expect(why({ do: "schedule", schedule: "999" })).toMatch(/no schedule is called 999/);
    expect(why({ do: "schedule.order", schedule: "102", rooms: ["N-999"] })).toMatch(/no room is numbered N-999/);
    expect(why({ do: "schedule.order", schedule: "102", rooms: ["N-102"] })).toMatch(/not on 102: N-102/);
    expect(why({ do: "schedule.order", schedule: "102", rooms: ["N-107", "N-107"] })).toMatch(/listed twice/);
    expect(why({ do: "room.set", room: "N-102", set: { roomType: "Spaceship" } })).toMatch(/not a room type/);
    expect(why({ do: "room.set", room: "N-102", set: { id: "x" } })).toMatch(/cannot be set here/);
    expect(why({ do: "schedule.create", name: "101" })).toMatch(/already exists/);
    expect(why({ do: "schedule.set", schedule: "101", rooms: ["N-107"] })).toMatch(/move:true/);
    expect(why({ do: "delete everything" })).toMatch(/not a command/);
    expect(d.v7.schedules).toHaveLength(2);
  });
  it("one command that cannot be done stops the list: the answer says which, the rest are not run", () => {
    const d = world();
    const r = run(d, [
      { do: "schedule.order", schedule: "102", rooms: ["N-110"] },
      { do: "schedule.remove", schedule: "102", rooms: ["N-102"] },
      { do: "schedule.delete", schedule: "101" }
    ]);
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Nothing was saved: command 2 \(schedule.remove\)/);
    expect(r.results.map((x) => x.ok)).toEqual([true, false, false]);
    expect(r.results[2].error).toMatch(/not run/);
    expect(d.v7.schedules!.map((s) => s.name)).toEqual(["101", "102"]); // the third never ran
  });
  it("check only: reported as it would be, and marked as not saved", () => {
    const r = run(world(), { check: true, commands: [{ do: "schedule.delete", schedule: "101" }] });
    expect(r).toMatchObject({ ok: true, checkOnly: true, saved: false, changes: 1 });
  });
});

// ── the second batch (2026-12-17: "can the console do every single feature…?") ───────────────────
import { noEffects, type ConsoleSide } from "./agentConsole";
import { keepHistory, readLog } from "./history";
import { drawRoomsPicture } from "../bridge/aiPlanImport";

/** a rulebook where offices are cleaned 3 days a week and High Dusting is weekly */
function slowRules() {
  const r = defaultRules();
  r.roomTypes.find((t) => t.id === "office")!.frequency = "3x / week";
  r.tasks.find((t) => t.id === "high-dusting")!.frequency = "1x / week";
  return r;
}
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

describe("reading a day, a week, a room's tasks and the history", () => {
  it("sheet: one day's running order with clock times; a day the schedule does not run is refused", () => {
    const d = world();
    const r = run(d, [{ do: "sheet", schedule: "102", day: "Mon" }]);
    expect(r.ok).toBe(true);
    const sheet = data<{ day: string; starts: string; stops: { at: string; what: string; number?: string; minutes: number }[]; totals: { rooms: number; over: boolean } }>(r);
    expect(sheet.day).toBe("Mon");
    expect(sheet.starts).toBe("7:00 AM");
    expect(sheet.stops.filter((x) => x.what === "room").map((x) => x.number)).toEqual(["N-107", "N-108", "N-109", "N-110"]);
    expect(sheet.stops[0].at).toBe("7:00 AM");
    expect(sheet.stops.some((x) => x.what === "break")).toBe(true);
    expect(sheet.totals).toMatchObject({ rooms: 4, over: false });
    expect(run(d, [{ do: "sheet", schedule: "102", day: "Sun" }]).error).toMatch(/does not run on Sun/);
  });
  it("tasks, shifts and workers are listed; a room says its tasks, who does each, and what nobody does", () => {
    const d = world();
    d.v7.employees = [{ id: "e1", displayName: "Pat Example", shift: "1st Shift" }];
    const r = run(d, [{ do: "tasks" }, { do: "shifts" }, { do: "workers" }, { do: "room.tasks", room: "N-107", add: ["High Dusting"] }, { do: "room", room: "N-107" }]);
    expect(r.ok).toBe(true);
    expect(data<{ tasks: { name: string }[]; duties: { name: string; minutesEach: number }[] }>(r, 0).tasks.map((t) => t.name)).toContain("High Dusting");
    expect(data<{ duties: { name: string }[] }>(r, 0).duties.map((t) => t.name)).toContain("Discharges");
    expect(data<{ name: string; starts: string }[]>(r, 1)[0]).toMatchObject({ name: "1st Shift", starts: "7:00 AM" });
    expect(data<{ name: string }[]>(r, 2)).toEqual([{ id: "e1", name: "Pat Example", shift: "1st Shift" }]);
    const room = data<{ tasks: string[]; doneBy: { schedule: string; generalClean: boolean; tasks: string[] }[]; nobodyDoes: { generalClean: boolean; tasks: string[] } }>(r, 4);
    expect(room.tasks).toContain("High Dusting");
    // the schedule that cleans the room took the new task up, as it does after a tap
    expect(room.doneBy).toEqual([{ schedule: "102", generalClean: true, tasks: ["High Dusting"] }]);
    expect(room.nobodyDoes).toEqual({ generalClean: false, tasks: [] });
  });
});

describe("the rest of a schedule's card", () => {
  it("shift, worker, color, weekend, even out — each checked, each saying when nothing changed", () => {
    const d = world();
    d.v7.employees = [{ id: "e1", displayName: "Pat Example" }];
    const r = run(d, [
      { do: "schedule.shift", schedule: "102", shift: "2nd shift" },
      { do: "schedule.worker", schedule: "102", worker: "pat example" },
      { do: "schedule.color", schedule: "102", color: "#123ABC" },
      { do: "schedule.days", schedule: "102", days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] },
      { do: "schedule.weekend", schedule: "102", same: true },
      { do: "schedule.shift", schedule: "102", shift: "2nd Shift" },
      { do: "schedule", schedule: "102" }
    ]);
    expect(r.ok).toBe(true);
    expect(r.changes).toBe(5);
    expect(r.results[5].said).toBe("already so");
    const s = d.v7.schedules!.find((x) => x.name === "102")!;
    expect(s).toMatchObject({ shift: "2nd Shift", employeeId: "e1", employee: "Pat Example", color: "#123abc", weekendSame: true });
    expect(data<{ weekendSame: boolean; color: string; worker: string }>(r, 6)).toMatchObject({ weekendSame: true, color: "#123abc", worker: "Pat Example" });
    expect(run(d, [{ do: "schedule.worker", schedule: "102", worker: "" }]).ok).toBe(true);
    expect(s.employee).toBe("");
    for (const [cmd, why] of [
      [{ do: "schedule.shift", schedule: "102", shift: "Night" }, /not a shift/],
      [{ do: "schedule.worker", schedule: "102", worker: "Nobody" }, /no worker is called Nobody/],
      [{ do: "schedule.color", schedule: "102", color: "blue" }, /#1f77b4/],
      [{ do: "schedule.weekend", schedule: "101", same: true }, /nothing to switch/],
      [{ do: "schedule.weekend", schedule: "102", same: "yes" }, /true .* or false/]
    ] as const) expect(run(clone(d), [cmd]).error).toMatch(why);
  });
  it("what a schedule does in a room: a second schedule helps with one task, General Clean moves, nothing is left empty", () => {
    const d = world();
    const cov = (id: string) => coverageForSpace(d, id).map((c) => `${d.v7.schedules!.find((s) => s.id === c.scheduleId)!.name}:${c.primary ? "GC" : ""}${c.tasks.join("+")}`).join(" ");
    expect(run(d, [{ do: "room.tasks", rooms: ["N-107", "N-108"], add: ["High Dusting"] }]).ok).toBe(true);
    expect(cov("r7")).toBe("102:GChigh-dusting");
    // 101 takes the High Dusting in N-107; 102 keeps the General Clean
    const r = run(d, [
      { do: "schedule.tasks", schedule: "102", room: "N-107", remove: ["High Dusting"] },
      { do: "schedule.tasks", schedule: "101", room: "N-107", add: ["high-dusting"] }
    ]);
    expect(r.ok).toBe(true);
    expect(data<{ putOn: string[] }>(r, 1).putOn).toEqual(["N-107"]);
    expect(cov("r7")).toBe("101:high-dusting 102:GC");
    // General Clean handed to 101: 102 has nothing left there and comes off, as after a tap
    expect(run(d, [{ do: "schedule.tasks", schedule: "101", room: "N-107", generalClean: true }]).ok).toBe(true);
    expect(cov("r7")).toBe("101:GChigh-dusting");
    expect(run(d, [{ do: "schedule.tasks", schedule: "101", room: "N-107", tasks: ["Vacuuming"] }]).error).toMatch(/does not have Vacuuming/);
    expect(run(d, [{ do: "schedule.tasks", schedule: "101", room: "N-107", generalClean: false, tasks: [] }]).error).toMatch(/nothing to do in room N-107/);
    expect(run(d, [{ do: "schedule.tasks", schedule: "101", room: "N-107" }]).error).toMatch(/say what changes/);
    expect(cov("r7")).toBe("101:GChigh-dusting");
  });
  it("duties: added with a count, counted again, taken off — and shown on the schedule", () => {
    const d = world();
    const r = run(d, [{ do: "duty.add", schedule: "102", duty: "Discharges", count: 2 }, { do: "duty.count", schedule: "102", duty: "discharge", count: 3 }, { do: "schedule", schedule: "102" }]);
    expect(r.ok).toBe(true);
    expect(data<{ duties: unknown[] }>(r, 2).duties).toEqual([{ name: "Discharges", count: 3, minutes: 135 }]);
    expect(d.nonSpace).toHaveLength(1);
    expect(run(d, [{ do: "duty.add", schedule: "102", duty: "Discharges" }]).error).toMatch(/already on 102/);
    expect(run(d, [{ do: "duty.count", schedule: "101", duty: "Discharges", count: 2 }]).error).toMatch(/not on 101/);
    expect(run(d, [{ do: "duty.add", schedule: "101", duty: "Window Washing" }]).error).toMatch(/not a duty/);
    expect(run(d, [{ do: "duty.remove", schedule: "102", duty: "Discharges" }]).ok).toBe(true);
    expect(d.nonSpace).toHaveLength(0);
  });
});

describe("which days a room or a task is done", () => {
  const rules3 = slowRules();
  const go = (d: ClassicData, cmds: unknown) => runConsole(d, rules3, cmds);
  function weekWorld() {
    const d = world();
    for (const sp of d.v7.spaces!) syncSpaceMinutes(sp, rules3);
    settleAllDayPlans(d, rules3);
    return d;
  }
  type Week = { canMove: { room: string; task?: string; days: string[]; couldBe: string[]; pickedByHand: boolean }[] };
  it("week lists only what is not done every day; room.days puts it on the days named, auto hands it back", () => {
    const d = weekWorld();
    // r12 is an Office (3 days a week) — put it on 102, Monday to Friday
    expect(go(d, [{ do: "schedule.add", schedule: "102", rooms: ["N-112"] }]).ok).toBe(true);
    settleAllDayPlans(d, rules3);
    const before = data<Week>(go(d, [{ do: "week", schedule: "102" }])).canMove;
    expect(before.map((x) => x.room)).toEqual(["N-112"]);
    expect(before[0].days).toHaveLength(3);
    expect(before[0].pickedByHand).toBe(false);
    const r = go(d, [{ do: "room.days", schedule: "102", rooms: ["N-112"], days: ["Tue", "Wed", "Thu"] }, { do: "week", schedule: "102" }]);
    expect(r.ok).toBe(true);
    expect(data<Week>(r, 1).canMove[0]).toMatchObject({ days: ["Tue", "Wed", "Thu"], pickedByHand: true });
    expect(go(d, [{ do: "room.days", schedule: "102", rooms: ["N-112"], days: ["Sat"] }]).error).toMatch(/cannot go on Sat/);
    expect(go(d, [{ do: "room.days", schedule: "102", rooms: ["N-108"], days: ["Mon"] }]).error).toMatch(/done every day/);
    expect(go(d, [{ do: "room.days", schedule: "102", rooms: ["N-112"], auto: true }]).ok).toBe(true);
    expect(data<Week>(go(d, [{ do: "week", schedule: "102" }])).canMove[0].pickedByHand).toBe(false);
  });
  it("one task in a room: weekly High Dusting moved to Friday", () => {
    const d = weekWorld();
    const r = go(d, [
      { do: "room.tasks", room: "N-108", add: ["High Dusting"] },
      { do: "room.days", schedule: "102", room: "N-108", task: "High Dusting", days: ["Fri"] },
      { do: "week", schedule: "102" }
    ]);
    expect(r.ok).toBe(true);
    expect(data<Week>(r, 2).canMove).toEqual([expect.objectContaining({ room: "N-108", task: "High Dusting", days: ["Fri"], pickedByHand: true })]);
  });
});

describe("rooms: tasks, a new room, a copy", () => {
  it("room.tasks: set, add, remove, auto — over one room or a whole filter; unknown tasks are refused", () => {
    const d = world();
    const tasks = (id: string) => (d.v7.spaces!.find((s) => s.id === id)!.spaceTasks ?? []).join(",");
    const before = d.v7.spaces!.find((s) => s.id === "r8")!.estimatedCleaningMinutes as number;
    expect(run(d, [{ do: "room.tasks", where: { floor: "2" }, add: ["High Dusting"] }]).ok).toBe(true);
    expect(["r7", "r8", "r12"].map(tasks)).toEqual(["high-dusting", "high-dusting", "high-dusting"]);
    expect(d.v7.spaces!.find((s) => s.id === "r8")!.estimatedCleaningMinutes as number).toBeGreaterThan(before);
    expect(run(d, [{ do: "room.tasks", room: "N-108", remove: ["High Dusting"] }]).ok).toBe(true);
    expect(tasks("r8")).toBe("");
    expect(run(d, [{ do: "room.tasks", room: "N-108", set: ["Surface Wiping", "spot-mop"] }]).ok).toBe(true);
    expect(tasks("r8")).toBe("surface-wipe,spot-mop");
    expect(run(d, [{ do: "room.tasks", room: "N-108", auto: true }]).ok).toBe(true);
    expect(tasks("r8")).toBe("");
    expect(run(d, [{ do: "room.tasks", room: "N-108", add: ["Polishing"] }]).error).toMatch(/"Polishing" is not a task/);
    expect(run(d, [{ do: "room.tasks", room: "N-108" }]).error).toMatch(/say what changes/);
  });
  it("room.add makes a room and the same list can put it on a schedule; a number already on that floor is refused", () => {
    const d = world();
    const r = run(d, [
      { do: "room.add", roomNumber: "N-150", roomName: "NEW OFFICE", building: "North", floor: "2", department: "West", roomType: "office", floorType: "carpet", squareFeet: 120 },
      { do: "schedule.add", schedule: "102", rooms: ["N-150"], first: true },
      { do: "room.copy", room: "N-150", roomNumber: "N-151" }
    ]);
    expect(r.ok).toBe(true);
    const made = d.v7.spaces!.find((s) => s.roomNumber === "N-150")!;
    expect(made).toMatchObject({ roomType: "Office", floorType: "Carpet", squareFeet: 120, building: "North" });
    expect(Number(made.estimatedCleaningMinutes)).toBeGreaterThan(0);
    expect(order(d, "102").startsWith(made.id + ",")).toBe(true);
    const copy = d.v7.spaces!.find((s) => s.roomNumber === "N-151")!;
    expect(copy.id).not.toBe(made.id);
    expect(coverageForSpace(d, copy.id)).toEqual([]);
    expect(run(d, [{ do: "room.add", roomNumber: "n-150", building: "North", floor: "2" }]).error).toMatch(/already there/);
    expect(run(d, [{ do: "room.add", building: "North" }]).error).toMatch(/needs a roomNumber or a roomName/);
    expect(run(d, [{ do: "room.add", roomNumber: "X", roomType: "Ballroom" }]).error).toMatch(/not a room type/);
    expect(run(d, [{ do: "room.copy", room: "N-150", roomNumber: "N-151" }]).error).toMatch(/already on that floor/);
  });
});

describe("merging rooms", () => {
  type P = { x: number; y: number };
  const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  // three corridor pieces in a row (they touch), and an office across the floor (it does not)
  function floor(): { d: ClassicData; side: ConsoleSide } {
    const shapes: [string, string, string, P[], number][] = [
      ["c1", "C401", "Corridor", rect(100, 100, 400, 125), 300],
      ["c2", "C402", "Corridor", rect(400, 100, 700, 125), 300],
      ["c3", "C403", "Corridor", rect(700, 100, 900, 125), 200],
      ["of", "450", "Office", rect(100, 400, 200, 450), 200]
    ];
    const d: ClassicData = {
      v7: {
        spaces: shapes.map(([id, num, type, pts, sq]) => ({
          id, roomNumber: num, roomName: type.toUpperCase(), building: "Main", floor: "4", roomType: type, floorType: "Hard floor — finished",
          squareFeet: sq, fixtureCount: 0, spaceTasks: [], visualPlanId: "p4", visualW: 1000, visualH: 600, visualPts: pts
        } as ClassicSpace)),
        schedules: [], settings: {}
      },
      plans: [{
        id: "p4", building: "Main", floor: "4", w: 1000, h: 600, ratio: 5, source: "ai-plan-read",
        img: drawRoomsPicture(shapes.map((s) => s[3]), 1000, 600, 5), rooms: shapes.map((s) => ({ spaceId: s[0], pts: s[3] }))
      }] as never,
      nonSpace: []
    };
    for (const sp of d.v7.spaces!) syncSpaceMinutes(sp, rules);
    const s = createSchedule(d, "201", "1st Shift", "");
    addRoomsToSchedule(d, rules, s.id, ["c1", "c2", "c3", "of"]);
    return { d, side: { routes: { sanitation: [], policing: [] }, floorCare: { schedules: [], projects: [] }, sets: [] } };
  }
  it("rooms that touch become one, schedules follow, and the floor map is marked to be saved", () => {
    const { d, side } = floor();
    const v7 = d.v7;
    const fx = noEffects();
    const r = runConsole(d, rules, [{ do: "room.merge", keep: "C401", rooms: ["C403", "C402"] }, { do: "schedule", schedule: "201" }], { side: () => side, effects: fx });
    expect(r.ok).toBe(true);
    expect(data<{ squareFeet: number; merged: string[] }>(r)).toMatchObject({ squareFeet: 800 });
    // the save knows the workspace by this object: it is the same one, with the merge in it
    expect(d.v7).toBe(v7);
    expect(d.v7.spaces!.map((s) => s.id).sort()).toEqual(["c1", "of"]);
    expect(order(d, "201")).toBe("c1,of");
    expect(data<{ roomList: { number: string }[] }>(r, 1).roomList.map((x) => x.number)).toEqual(["C401", "450"]);
    expect(fx.plans).toBe(true);
    expect(fx.side).not.toBeNull();
    expect((d.plans[0] as unknown as { rooms: { spaceId: string }[] }).rooms.map((x) => x.spaceId).sort()).toEqual(["c1", "of"]);
  });
  it("rooms that do not touch are refused and the whole list is dropped; with nowhere to keep the side stores, so is any merge", () => {
    const { d, side } = floor();
    const r = runConsole(clone(d), rules, [{ do: "room.set", room: "450", set: { roomName: "X" } }, { do: "room.merge", keep: "C401", rooms: ["450"] }], { side: () => side });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/command 2 \(room\.merge\)/);
    expect(runConsole(clone(d), rules, [{ do: "room.merge", keep: "C401", rooms: ["C402"] }]).error).toMatch(/cannot be merged from here/);
    expect(runConsole(clone(d), rules, [{ do: "room.merge", keep: "C401", rooms: ["C401"] }], { side: () => side }).error).toMatch(/list the rooms that go into it/);
  });
});

describe("history: listed, and one change taken back", () => {
  function withHistory() {
    const d = world();
    const after = clone(d);
    expect(run(after, [{ do: "room.set", room: "N-108", set: { roomName: "RENAMED" } }, { do: "schedule.order", schedule: "102", rooms: ["N-110"] }]).ok).toBe(true);
    keepHistory(d.v7, after.v7, { note: "Agent console: 2 changes", author: { who: "Tester", role: "owner" } });
    return after;
  }
  it("history lists the saved changes, newest first, with whether each can be undone", () => {
    const d = withHistory();
    const h = data<{ count: number; entries: { id: string; what: string; who: string; canUndo: boolean; records: number }[] }>(run(d, [{ do: "history" }]));
    expect(h.count).toBe(1);
    expect(h.entries[0]).toMatchObject({ what: "Agent console: 2 changes", who: "Tester", canUndo: true, records: 2 });
  });
  it("history.undo puts that change back and marks the run as an undo; it will not share a list with another change", () => {
    const d = withHistory();
    const id = readLog(d.v7)[0].id;
    const fx = noEffects();
    const r = runConsole(d, rules, [{ do: "history" }, { do: "history.undo", id }, { do: "room", room: "N-108" }], { effects: fx });
    expect(r.ok).toBe(true);
    expect(r.changes).toBe(1);
    expect(r.results[1].said).toMatch(/^Undone/);
    expect(d.v7.spaces!.find((s) => s.id === "r8")!.roomName).toBe("ROOM 8");
    expect(order(d, "102")).toBe("r7,r8,r9,r10");
    expect(fx.undo).toMatchObject({ id, note: "Undid: Agent console: 2 changes", rooms: ["r8"] });
    const mixed = run(withHistory(), [{ do: "history.undo", id }, { do: "schedule.note", schedule: "102", text: "x" }]);
    expect(mixed.ok).toBe(false);
    expect(mixed.error).toMatch(/goes on its own/);
    expect(run(withHistory(), [{ do: "history.undo", id: "nope" }]).error).toMatch(/no saved change has the id nope/);
  });
  it("says why a room is red in Max Space, and finds every room that is", () => {
    const rules = defaultRules();
    const mk = (id: string, roomNumber: string, roomType: string, floorType: string, squareFeet: number | string) =>
      ({ id, roomNumber, roomName: "ROOM", building: "EAST WING", floor: "8", roomType, floorType, squareFeet, fixtureCount: 0 }) as unknown as ClassicSpace;
    const d: ClassicData = { v7: { spaces: [
      mk("ok", "801", "Office", "Carpet", 120), mk("other", "802", "Other", "Carpet", 120), mk("nosq", "803", "Office", "Carpet", 0),
      mk("nofloor", "804", "Office", "", 120), mk("mech", "805", "Mechanical", "", 0)
    ], schedules: [], settings: {} }, plans: [], nonSpace: [] };
    const r = runConsole(d, rules, [{ do: "room", room: "801" }, { do: "room", room: "802" }, { do: "room", room: "803" }, { do: "room", room: "804" }, { do: "room", room: "805" }, { do: "rooms", where: { attention: true } }]);
    expect(r.ok).toBe(true);
    type Why = { redOnMap: boolean; missing: string[]; cleanedByEvs: boolean };
    const why = (n: number) => { const x = r.results[n].data as Why; return [x.redOnMap, x.missing, x.cleanedByEvs]; };
    expect(why(0)).toEqual([false, [], true]);
    expect(why(1)).toEqual([true, ["room type"], true]);      // "Other" is not a room type
    expect(why(2)).toEqual([true, ["square feet"], true]);
    expect(why(3)).toEqual([true, ["floor type"], true]);
    expect(why(4)).toEqual([false, [], false]);               // not cleaned by EVS: nothing to fill in, never red
    expect((r.results[5].data as { rooms: { number: string }[] }).rooms.map((x) => x.number)).toEqual(["802", "803", "804"]);
  });
});
