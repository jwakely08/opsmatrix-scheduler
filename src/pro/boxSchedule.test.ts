// Josh, 2026-12-09: the drag box also works on the Max Schedules map (and in Clone and Rename),
// and "Drag to select" starts switched on.
import { describe, it, expect, beforeEach } from "vitest";
import {
  addRoomsToSchedule, roomsForSchedule, removeRoomsFromSchedule, boxSummary,
  setCoverage, coverageForSpace, uncovered, type ClassicData, type ClassicSpace
} from "./classicStore";
import { defaultRules, isFloorCareTask } from "./rules";
import { readDragSelect, writeDragSelect, DRAG_SELECT_KEY } from "./boxSelect";

const rules = defaultRules();
const sched = (id: string) => ({ id, num: id, name: id.toUpperCase(), shift: "1st Shift", color: "#22c55e", targetHours: 8, spaceOrder: [], roomTasks: {} });
function workspace(spaces: ClassicSpace[]): ClassicData {
  return { v7: { spaces, schedules: [sched("a"), sched("b")], employees: [] }, plans: [], nonSpace: [] } as unknown as ClassicData;
}
const room = (id: string, over: Partial<ClassicSpace> = {}): ClassicSpace => ({
  id, roomNumber: id, roomName: "", building: "Main", floor: "4", department: "4 North",
  roomType: "Office", floorType: "Carpet", squareFeet: 200, fixtureCount: 0, spaceTasks: [], ...over
});

describe("a box of rooms dragged onto a schedule", () => {
  it("puts every free room on the schedule, the way a tap does", () => {
    const d = workspace([room("1"), room("2"), room("3")]);
    const r = addRoomsToSchedule(d, rules, "a", ["1", "2", "3"]);
    expect(r).toEqual({ added: ["1", "2", "3"], already: 0, taken: 0, notCleaned: 0 });
    for (const id of r.added) {
      const cov = coverageForSpace(d, id);
      expect(cov).toHaveLength(1);
      expect(cov[0].scheduleId).toBe("a");
      expect(cov[0].primary).toBe(true);
      // the General Clean is taken, and no floor-care task rode along
      expect(cov[0].tasks.some((t) => isFloorCareTask(rules, t))).toBe(false);
      expect(uncovered(d, rules, d.v7.spaces!.find((s) => s.id === id)!).baseUncovered).toBe(false);
    }
  });
  it("only ever adds — a room already on this schedule stays on it", () => {
    const d = workspace([room("1"), room("2")]);
    setCoverage(d, "1", "a", true, []);
    const r = addRoomsToSchedule(d, rules, "a", ["1", "2"]);
    expect(r.added).toEqual(["2"]);
    expect(r.already).toBe(1);
    expect(coverageForSpace(d, "1").map((c) => c.scheduleId)).toEqual(["a"]);
  });
  it("leaves a room with the schedule that already has its General Clean", () => {
    const d = workspace([room("1"), room("2")]);
    setCoverage(d, "1", "b", true, []);
    const r = addRoomsToSchedule(d, rules, "a", ["1", "2"]);
    expect(r.added).toEqual(["2"]);
    expect(r.taken).toBe(1);
    expect(coverageForSpace(d, "1").map((c) => c.scheduleId)).toEqual(["b"]);
  });
  it("leaves out a room EVS does not clean", () => {
    const d = workspace([room("1"), room("m", { roomType: "Mechanical Room" })]);
    const r = addRoomsToSchedule(d, rules, "a", ["m", "1"]);
    expect(r.added).toEqual(["1"]);
    expect(r.notCleaned).toBe(1);
    expect(coverageForSpace(d, "m")).toEqual([]);
  });
  it("sorting the box changes nothing, and says the same as adding does", () => {
    const d = workspace([room("1"), room("2"), room("m", { roomType: "Mechanical Room" })]);
    setCoverage(d, "2", "b", true, []);
    const before = JSON.stringify(d);
    const said = roomsForSchedule(d, rules, "a", ["1", "2", "m", "1", "gone"]);
    expect(JSON.stringify(d)).toBe(before);
    expect(said).toEqual({ added: ["1"], already: 0, taken: 1, notCleaned: 1 });
    expect(addRoomsToSchedule(d, rules, "a", ["1", "2", "m", "1", "gone"])).toEqual(said);
  });
  it("Undo takes exactly the box's rooms back off, and nothing else", () => {
    const d = workspace([room("1"), room("2"), room("3")]);
    setCoverage(d, "3", "a", true, []);
    const r = addRoomsToSchedule(d, rules, "a", ["1", "2", "3"]);
    removeRoomsFromSchedule(d, "a", r.added);
    expect(coverageForSpace(d, "1")).toEqual([]);
    expect(coverageForSpace(d, "2")).toEqual([]);
    expect(coverageForSpace(d, "3").map((c) => c.scheduleId)).toEqual(["a"]);
  });
  it("says what happened in plain words", () => {
    expect(boxSummary({ added: ["1", "2"], already: 0, taken: 0, notCleaned: 0 })).toBe("✓ 2 rooms added");
    expect(boxSummary({ added: ["1"], already: 3, taken: 2, notCleaned: 1 }))
      .toBe("✓ 1 room added · left out: 2 already on another schedule (tap one to move it), 1 not cleaned by EVS");
    expect(boxSummary({ added: [], already: 4, taken: 0, notCleaned: 0 })).toBe("Those rooms are already on this schedule");
    expect(boxSummary({ added: [], already: 0, taken: 0, notCleaned: 2 })).toBe("No rooms added · left out: 2 not cleaned by EVS");
  });
});

describe("the Drag to select switch", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); }
    };
  });
  it("starts on", () => { expect(readDragSelect()).toBe(true); });
  it("stays off once switched off, and comes back on when switched on", () => {
    writeDragSelect(false);
    expect(mem.get(DRAG_SELECT_KEY)).toBe("0");
    expect(readDragSelect()).toBe(false);
    writeDragSelect(true);
    expect(readDragSelect()).toBe(true);
  });
});
