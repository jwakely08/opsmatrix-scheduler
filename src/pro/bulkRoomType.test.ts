import { describe, expect, it } from "vitest";
import { changeRoomTypes, typeBreakdown } from "./bulkRoomType";
import { setCoverage, coverageForSpace, scheduleMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { autoTasksForSpace, computeMinutes, defaultRules, weeklyMinutes, type Rules } from "./rules";
import { logAfter } from "./history";
import { undoEntry } from "./historyUndo";

// Josh, 2026-12-15: "we have room types 5X and 7X now because most of outpatient… are only five days
// a week. Is there a way we can do like a mass application to a room type, so like for instance on
// first floor, we can change all exam rooms to Exam Room 5X, and then do it again for a different
// room type."

/** the account's rules with a 5-days-a-week copy of Exam Room, made the way Scope's "Duplicate type" makes one */
function rules5x(): Rules {
  const r = defaultRules();
  const exam = r.roomTypes.find((t) => t.id === "exam-room")!;
  r.roomTypes.push({ ...JSON.parse(JSON.stringify(exam)), id: "exam-room-5x", label: "Exam Room 5X", frequency: "5x / week", builtIn: false });
  return r;
}
const rules = rules5x();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function workspace(): ClassicData {
  const room = (id: string, num: string, type: string, floor: string, extra: Partial<ClassicSpace> = {}): ClassicSpace => ({
    id, roomNumber: num, roomName: type.toUpperCase(), building: "Outpatient", floor, department: "Clinic",
    roomType: type, floorType: "Hard floor — finished", squareFeet: 120, fixtureCount: 0, ...extra
  });
  const data: ClassicData = {
    v7: {
      spaces: [
        room("e1", "101", "Exam Room", "1"),
        room("e2", "102", "Exam Room", "1", { spaceTasks: ["damp-mop", "high-dusting"] }),   // High Dusting added by hand
        room("e3", "103", "Exam Room", "1", { priority: "High", stepsOff: ["trash-pull"], notes: "door sticks" }),
        room("o1", "110", "Office", "1", { floorType: "Carpet" }),
        room("e9", "201", "Exam Room", "2"),
        room("x5", "120", "Exam Room 5X", "1")
      ],
      schedules: [{ id: "s1", num: "101", name: "Clinic AM", shift: "1st Shift", color: "#22c55e", spaceOrder: [], roomTasks: {} }],
      employees: [],
      shifts: [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:00 PM", active: true }]
    },
    plans: [],
    nonSpace: []
  };
  setCoverage(data, "e1", "s1", true, []);
  setCoverage(data, "e2", "s1", true, ["high-dusting"]);
  return data;
}
const sp = (d: ClassicData, id: string) => d.v7.spaces!.find((s) => s.id === id)!;

describe("⇄ change the room type of many rooms at once", () => {
  it("every listed room takes the new type; the rest of the workspace is untouched", () => {
    const data = workspace();
    const before = clone(data);
    const res = changeRoomTypes(data, rules, ["e1", "e2", "e3"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    expect(res.changed).toEqual(["e1", "e2", "e3"]);
    expect(res.data.v7.spaces!.map((s) => s.roomType)).toEqual(["Exam Room 5X", "Exam Room 5X", "Exam Room 5X", "Office", "Exam Room", "Exam Room 5X"]);
    // floor 2's exam room and the office were not in the list
    expect(sp(res.data, "e9")).toEqual(sp(before, "e9"));
    expect(sp(res.data, "o1")).toEqual(sp(before, "o1"));
    // it worked on its own copy
    expect(data).toEqual(before);
    expect(res.from).toEqual([{ label: "Exam Room", count: 3 }]);
    expect(res.note).toBe("Changed the room type of 3 rooms from Exam Room to Exam Room 5X");
    expect(res.text).toMatch(/^3 rooms changed from Exam Room to Exam Room 5X\. Their tasks and minutes now follow Exam Room 5X · 5x \/ week/);
  });

  it("a room changes the way one changed in its own row does — and the week now counts five days", () => {
    const res = changeRoomTypes(workspace(), rules, ["e1"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    const room = sp(res.data, "e1");
    expect(room.estimatedCleaningMinutes).toBe(computeMinutes(rules, room).total);
    const was = sp(workspace(), "e1");
    expect(computeMinutes(rules, room).total).toBe(computeMinutes(rules, was).total);   // the same clean
    expect(weeklyMinutes(rules, room)! / weeklyMinutes(rules, was)!).toBeCloseTo(5 / 7, 5);   // five days, not seven
  });

  it("keeps a task somebody added to a room by hand, and everything else about the room", () => {
    const res = changeRoomTypes(workspace(), rules, ["e2", "e3"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    expect(sp(res.data, "e2").spaceTasks).toContain("high-dusting");
    expect(res.keptExtras).toBe(1);
    expect(res.text).toMatch(/1 room kept tasks added by hand/);
    const e3 = sp(res.data, "e3"), was = sp(workspace(), "e3");
    expect([e3.roomNumber, e3.roomName, e3.floor, e3.department, e3.floorType, e3.squareFeet, e3.priority, e3.stepsOff, e3.notes])
      .toEqual([was.roomNumber, was.roomName, was.floor, was.department, was.floorType, was.squareFeet, was.priority, was.stepsOff, was.notes]);
  });

  it("the rooms stay on their schedules, with the tasks they had there", () => {
    const data = workspace();
    const mins = scheduleMinutes(data, rules, data.v7.schedules![0]);
    const res = changeRoomTypes(data, rules, ["e1", "e2", "e3"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    const s = res.data.v7.schedules![0];
    expect(s.spaceOrder).toEqual(["e1", "e2"]);
    expect(coverageForSpace(res.data, "e2").find((c) => c.scheduleId === "s1")).toMatchObject({ primary: true, tasks: ["high-dusting"] });
    expect(scheduleMinutes(res.data, rules, s)).toBe(mins);
    expect(res.text).toMatch(/They stay on their schedules/);
  });

  it("a room that already has the type is left alone and counted", () => {
    const res = changeRoomTypes(workspace(), rules, ["e1", "x5"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    expect(res.changed).toEqual(["e1"]);
    expect(res.already).toBe(1);
    expect(res.text).toMatch(/1 room changed from Exam Room to Exam Room 5X \(1 room already had it\)/);
    const none = changeRoomTypes(workspace(), rules, ["x5"], "exam-room-5x");
    expect(none).toEqual({ ok: false, reason: "The listed room is already Exam Room 5X, so nothing changed." });
  });

  it("a mixed list says what it changed from", () => {
    const res = changeRoomTypes(workspace(), rules, ["e1", "e2", "o1"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    expect(res.from).toEqual([{ label: "Exam Room", count: 2 }, { label: "Office", count: 1 }]);
    expect(res.note).toBe("Changed the room type of 3 rooms from Exam Room (2), Office (1) to Exam Room 5X");
    // the office is carpet: it takes the new type's tasks for ITS floor (vacuuming, not mopping)
    expect(sp(res.data, "o1").spaceTasks).toEqual(autoTasksForSpace(rules, sp(res.data, "o1")));
    expect(sp(res.data, "o1").spaceTasks).not.toContain("damp-mop");
  });

  it("refuses with a reason when there is nothing to do", () => {
    expect(changeRoomTypes(workspace(), rules, ["e1"], "no-such-type")).toEqual({ ok: false, reason: "Pick the room type to change these rooms to." });
    expect(changeRoomTypes(workspace(), rules, [], "exam-room-5x")).toEqual({ ok: false, reason: "No rooms are listed, so there is nothing to change." });
  });

  it("what the listed rooms are now, most rooms first", () => {
    expect(typeBreakdown(workspace().v7.spaces!)).toEqual([
      { label: "Exam Room", count: 4 }, { label: "Exam Room 5X", count: 1 }, { label: "Office", count: 1 }
    ]);
    expect(typeBreakdown([{ id: "z", roomType: "" } as ClassicSpace])).toEqual([{ label: "(no room type)", count: 1 }]);
  });

  it("History writes it down as ONE entry and can undo it", () => {
    const data = workspace();
    const res = changeRoomTypes(data, rules, ["e1", "e2", "e3"], "exam-room-5x");
    if (!res.ok) throw new Error(res.reason);
    const after = clone(res.data);
    const log = logAfter(data.v7, after.v7, { note: res.note });
    expect(log).toHaveLength(1);
    expect(log![0].note).toBe("Changed the room type of 3 rooms from Exam Room to Exam Room 5X");
    const rep = undoEntry(after, log![0], rules);
    expect(rep.skipped).toEqual([]);
    expect(after.v7.spaces!.slice(0, 3).map((s) => s.roomType)).toEqual(["Exam Room", "Exam Room", "Exam Room"]);
  });
});
