import { describe, it, expect } from "vitest";
import { legendStartsOpen, splitByFloor, LEGEND_OPEN_UP_TO } from "./mapLegend";

describe("the map's list of schedules", () => {
  it("starts open when it is short, tucked away when it is long — and the device's own choice wins", () => {
    expect(legendStartsOpen(null, 3)).toBe(true);
    expect(legendStartsOpen(null, LEGEND_OPEN_UP_TO)).toBe(true);
    expect(legendStartsOpen(null, LEGEND_OPEN_UP_TO + 1)).toBe(false);
    expect(legendStartsOpen(undefined, 40)).toBe(false);
    expect(legendStartsOpen("1", 40)).toBe(true);
    expect(legendStartsOpen("0", 2)).toBe(false);
  });

  it("puts the schedules with a room on this floor first, each group in its own order", () => {
    const s = [
      { name: "101", spaceOrder: ["a1", "a2"] }, { name: "102", spaceOrder: ["b1"] },
      { name: "103", spaceOrder: ["b2", "a3"] }, { name: "104" }, { name: "105", spaceOrder: ["b3"] }
    ];
    const got = splitByFloor(s, new Set(["b1", "b2", "b3", "b4"]));
    expect(got.here.map((x) => x.name)).toEqual(["102", "103", "105"]);
    expect(got.others.map((x) => x.name)).toEqual(["101", "104"]);
    // nothing known about the floor, or no schedule here: one plain list, nothing hidden
    expect(splitByFloor(s, new Set())).toEqual({ here: s, others: [] });
    expect(splitByFloor(s, new Set(["zz"]))).toEqual({ here: s, others: [] });
    // every schedule is here: no "other floors" heading
    expect(splitByFloor(s.slice(1, 3), new Set(["b1", "b2"])).others).toEqual([]);
  });
});
