// Josh, 2026-12-09: drag a box across the map to pick a group of rooms for a department.
import { describe, it, expect } from "vitest";
import { roomsInBox } from "./boxSelect";

const shapes = new Map([
  ["a", { c: { x: 50, y: 50 } }],
  ["b", { c: { x: 150, y: 50 } }],
  ["c", { c: { x: 250, y: 50 } }],
  ["d", { c: { x: 50, y: 150 } }]
]);
const ids = ["a", "b", "c", "d", "no-outline"];
const rect = (x0: number, y0: number, x1: number, y1: number) =>
  [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

describe("drag a box to pick rooms", () => {
  it("picks the rooms whose label point is inside the box", () => {
    expect(roomsInBox(ids, shapes, rect(0, 0, 200, 100))).toEqual(["a", "b"]);
    expect(roomsInBox(ids, shapes, rect(0, 0, 300, 200))).toEqual(["a", "b", "c", "d"]);
  });
  it("a box dragged right-to-left or bottom-to-top picks the same rooms", () => {
    expect(roomsInBox(ids, shapes, rect(200, 100, 0, 0))).toEqual(["a", "b"]);
  });
  it("a room the box only brushes is left out", () => {
    expect(roomsInBox(ids, shapes, rect(60, 0, 140, 100))).toEqual([]);
  });
  it("on a turned floor the box is a slanted four-corner shape in plan coordinates", () => {
    // a diamond around b only
    const diamond = [{ x: 150, y: 0 }, { x: 200, y: 50 }, { x: 150, y: 100 }, { x: 100, y: 50 }];
    expect(roomsInBox(ids, shapes, diamond)).toEqual(["b"]);
  });
  it("a room with no outline on the map is never picked, and no box picks nothing", () => {
    expect(roomsInBox(["no-outline"], shapes, rect(-1000, -1000, 1000, 1000))).toEqual([]);
    expect(roomsInBox(ids, shapes, [])).toEqual([]);
  });
});
