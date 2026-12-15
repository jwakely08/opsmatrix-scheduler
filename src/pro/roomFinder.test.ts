import { describe, it, expect } from "vitest";
import { findRooms, plainKey, planOfRoom, roomPlaceWords } from "./roomFinder";
import type { ClassicPlan, ClassicSpace } from "./classicStore";

const room = (id: string, roomNumber: string, roomName = "", extra: Partial<ClassicSpace> = {}): ClassicSpace =>
  ({ id, roomNumber, roomName, ...extra });
const ROOMS = [
  room("a", "E2-2040", "Med Room", { building: "Hospital E", floor: "02" }),
  room("b", "2040", "Exam", { building: "Clinic", floor: "2" }),
  room("c", "20401", "Storage"),
  room("d", "1204", "Office 2040 annex"),
  room("e", "12040B", "Lab"),
  room("f", "301", "Waiting")
];
const numbers = (typed: string) => findRooms(ROOMS, typed).hits.map((h) => h.space.roomNumber);

describe("finding a room by its number", () => {
  it("reads what is typed the same with or without dashes, spaces and capitals", () => {
    expect(plainKey(" E2-2040 ")).toBe("e22040");
    expect(numbers("e2 2040")).toEqual(["E2-2040"]);
    expect(numbers("E22040")).toEqual(["E2-2040"]);
  });

  it("puts the exact number first, then numbers that start with it, end with it, hold it — a name last", () => {
    expect(numbers("2040")).toEqual(["2040", "20401", "E2-2040", "12040B", "1204"]);
    expect(findRooms(ROOMS, "2040").hits.map((h) => h.rank)).toEqual([0, 1, 2, 3, 4]);
  });

  it("finds nothing for nothing typed, and says so for a number that is not there", () => {
    expect(findRooms(ROOMS, "  ")).toEqual({ hits: [], total: 0 });
    expect(findRooms(ROOMS, "9999")).toEqual({ hits: [], total: 0 });
  });

  it("shows only so many, and counts the rest", () => {
    const many = Array.from({ length: 30 }, (_, i) => room("m" + i, "5" + String(i).padStart(2, "0")));
    const r = findRooms(many, "5");
    expect(r.hits.length).toBe(12);
    expect(r.total).toBe(30);
    expect(r.hits[0].space.roomNumber).toBe("500");
  });

  it("two rooms with one number are both found, told apart by where they are", () => {
    const twins = [room("x", "101", "Exam", { building: "North", floor: "1", department: "Clinic" }), room("y", "101", "Office", { building: "South", floor: "Lower Level" })];
    const r = findRooms(twins, "101");
    expect(r.hits.map((h) => roomPlaceWords(h.space))).toEqual(["North · Floor 1 · Clinic", "South · Lower Level"]);
    expect(roomPlaceWords(room("z", "1", "", { building: "Demo", floor: "1st Floor" }))).toBe("Demo · 1st Floor");
  });

  it("knows which floor plan a room is drawn on — and when it is on none", () => {
    const plans = [{ id: "p1", img: "", w: 10, h: 10 }, { id: "p2", img: "", w: 10, h: 10 }] as ClassicPlan[];
    const pts = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
    expect(planOfRoom(room("a", "1", "", { visualPlanId: "p2", visualPts: pts }), plans)?.id).toBe("p2");
    expect(planOfRoom(room("b", "2", "", { visualPlanId: "p2" }), plans)).toBeNull();          // no shape
    expect(planOfRoom(room("c", "3", "", { visualPlanId: "gone", visualPts: pts }), plans)).toBeNull(); // its plan was removed
    expect(planOfRoom(room("d", "4"), plans)).toBeNull();
  });
});
