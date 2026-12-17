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
