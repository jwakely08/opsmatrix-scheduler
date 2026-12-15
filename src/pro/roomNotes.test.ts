import { describe, expect, it } from "vitest";
import { applyRoomPatch, setScheduleNote, type ClassicData } from "./classicStore";
import { defaultRules } from "./rules";
import { logAfter } from "./history";

// Josh, 2026-12-15: "add notes in space on each room… with an ! red thing whenever there's a note…
// and then the ability to clear the note. And then the same thing for schedules, like on the entire
// schedule, write a note on maybe things that need to change, and then the ability to clear that."

const rules = defaultRules();
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

function workspace(): ClassicData {
  return {
    v7: {
      spaces: [
        { id: "r1", roomNumber: "101", roomName: "EXAM", roomType: "Exam Room", floorType: "Hard floor — finished", squareFeet: 120, spaceTasks: ["damp-mop", "high-dusting"], priority: "High" },
        { id: "r2", roomNumber: "102", roomName: "OFFICE", roomType: "Office", floorType: "Carpet", squareFeet: 150 }
      ],
      schedules: [
        { id: "s1", num: "101", name: "Clinic AM", shift: "1st Shift", color: "#22c55e", spaceOrder: ["r1"], roomTasks: { r1: ["general-cleaning"] }, notes: "" },
        { id: "s2", num: "102", name: "Clinic PM", shift: "2nd Shift", color: "#3b82f6", spaceOrder: [], roomTasks: {} }
      ],
      employees: [], shifts: []
    },
    plans: [], nonSpace: []
  };
}

describe("! a note on a room", () => {
  it("is written and cleared without touching anything else about the room", () => {
    const d = workspace();
    const was = clone(d.v7.spaces![0]);
    expect(applyRoomPatch(d, rules, "r1", { notes: "Door sticks — key at the desk" })).toBe(true);
    const r = d.v7.spaces![0];
    expect(r.notes).toBe("Door sticks — key at the desk");
    expect([r.roomType, r.spaceTasks, r.priority, r.squareFeet, r.floorType]).toEqual([was.roomType, was.spaceTasks, was.priority, was.squareFeet, was.floorType]);
    expect(d.v7.schedules![0].spaceOrder).toEqual(["r1"]);
    applyRoomPatch(d, rules, "r1", { notes: "" });
    expect(d.v7.spaces![0].notes).toBe("");
    expect(d.v7.spaces![0].spaceTasks).toEqual(was.spaceTasks);
  });

  it("History writes the note down, and its clearing", () => {
    const d = workspace();
    const noted = clone(d);
    applyRoomPatch(noted, rules, "r1", { notes: "Isolation — check with the nurse" });
    const log = logAfter(d.v7, noted.v7, {});
    expect(log).toHaveLength(1);
    const change = log![0].changes.find((c) => c.k === "room")!;
    expect(JSON.stringify(change)).toContain("Isolation — check with the nurse");
  });
});

describe("! a note on a whole schedule", () => {
  it("is written, changed and cleared; spaces at the ends don't count", () => {
    const d = workspace();
    expect(setScheduleNote(d, "s1", "  Move 101 to the PM run  ")).toBe(true);
    expect(d.v7.schedules![0].notes).toBe("Move 101 to the PM run");
    expect(setScheduleNote(d, "s1", "Move 101 to the PM run")).toBe(false);      // nothing new
    expect(setScheduleNote(d, "s1", "Too many rooms before lunch")).toBe(true);
    expect(d.v7.schedules![0].notes).toBe("Too many rooms before lunch");
    expect(setScheduleNote(d, "s1", "   ")).toBe(true);                           // cleared
    expect(d.v7.schedules![0].notes).toBe("");
    expect(setScheduleNote(d, "s1", "")).toBe(false);
  });

  it("works on a schedule that never had one, leaves the others and the rooms alone", () => {
    const d = workspace();
    const before = clone(d);
    expect(setScheduleNote(d, "s2", "Needs a second person on Fridays")).toBe(true);
    expect(d.v7.schedules![1].notes).toBe("Needs a second person on Fridays");
    expect(d.v7.schedules![0]).toEqual(before.v7.schedules![0]);
    expect(d.v7.spaces).toEqual(before.v7.spaces);
    expect(d.v7.schedules![1].spaceOrder).toEqual([]);
    expect(setScheduleNote(d, "no-such", "x")).toBe(false);
  });

  it("History writes it down as a change to that schedule", () => {
    const d = workspace();
    const after = clone(d);
    setScheduleNote(after, "s1", "Swap 101 and 102");
    const log = logAfter(d.v7, after.v7, { note: "Wrote a note on schedule 101 · Clinic AM" });
    expect(log).toHaveLength(1);
    expect(log![0].note).toBe("Wrote a note on schedule 101 · Clinic AM");
    expect(log![0].changes.some((c) => c.k === "schedule" && JSON.stringify(c).includes("Swap 101 and 102"))).toBe(true);
  });
});
