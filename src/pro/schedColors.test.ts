import { describe, it, expect } from "vitest";
import {
  SCHED_COLORS, isHexColor, colorDistance, nextScheduleColor, sharedColorSchedules, spreadScheduleColors
} from "./schedColors";
import { createSchedule, SCHED_COLORS as FROM_STORE, type ClassicData } from "./classicStore";

const OLD_EIGHT = ["#22c55e", "#3b82f6", "#eab308", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#06b6d4"];

describe("schedule colors — the palette", () => {
  it("has 32 colors, the old eight first and in their old order", () => {
    expect(SCHED_COLORS).toHaveLength(32);
    expect(SCHED_COLORS.slice(0, 8)).toEqual(OLD_EIGHT);
    expect(FROM_STORE).toBe(SCHED_COLORS);
  });
  it("every color is a plain hex color, and no two are the same", () => {
    expect(SCHED_COLORS.every(isHexColor)).toBe(true);
    expect(new Set(SCHED_COLORS).size).toBe(32);
  });
  it("no two palette colors are hard to tell apart", () => {
    let closest = Infinity;
    for (let i = 0; i < SCHED_COLORS.length; i++) for (let j = i + 1; j < SCHED_COLORS.length; j++) {
      closest = Math.min(closest, colorDistance(SCHED_COLORS[i], SCHED_COLORS[j]));
    }
    expect(closest).toBeGreaterThan(0.05);
  });
  it("colorDistance: 0 for the same color whatever the case, bigger for colors further apart", () => {
    expect(colorDistance("#22C55E", "#22c55e")).toBe(0);
    expect(colorDistance("#22c55e", "#23c55e")).toBeLessThan(0.01);
    expect(colorDistance("#22c55e", "#f9061f")).toBeGreaterThan(0.3);
    expect(colorDistance("green", "#22c55e")).toBe(1);
  });
});

describe("schedule colors — a new schedule's color", () => {
  it("takes the first palette color nobody has", () => {
    expect(nextScheduleColor([])).toBe(OLD_EIGHT[0]);
    expect(nextScheduleColor([OLD_EIGHT[0], OLD_EIGHT[1].toUpperCase()])).toBe(OLD_EIGHT[2]);
    expect(nextScheduleColor([OLD_EIGHT[0], OLD_EIGHT[2]])).toBe(OLD_EIGHT[1]);
    expect(nextScheduleColor([undefined, "", "blue", 7])).toBe(OLD_EIGHT[0]);
  });
  it("past 32 schedules, still finds a color nobody has — 60 schedules, 60 colors", () => {
    const used: string[] = [];
    for (let i = 0; i < 60; i++) used.push(nextScheduleColor(used));
    expect(used.slice(0, 32)).toEqual(SCHED_COLORS);
    expect(used.every(isHexColor)).toBe(true);
    expect(new Set(used).size).toBe(60);
  });
  it("createSchedule gives each new schedule its own color, unless one is picked", () => {
    const data: ClassicData = { v7: { spaces: [], schedules: [], employees: [], shifts: [] }, plans: [], nonSpace: [] };
    for (let i = 0; i < 40; i++) createSchedule(data, "S" + i, "1st Shift", "");
    const colors = data.v7.schedules!.map((s) => s.color);
    expect(colors.slice(0, 8)).toEqual(OLD_EIGHT);
    expect(new Set(colors).size).toBe(40);
    expect(createSchedule(data, "Picked", "1st Shift", "", "#123456").color).toBe("#123456");
  });
});

describe("schedule colors — give each its own", () => {
  const eight = (n: number) => Array.from({ length: n }, (_, i) => ({ id: "s" + i, color: OLD_EIGHT[i % 8] }));

  it("finds the schedules whose color an earlier schedule already has, or that have none", () => {
    const list = [{ id: "a", color: "#22c55e" }, { id: "b", color: "#22C55E" }, { id: "c", color: "#3b82f6" }, { id: "d" }, { id: "e", color: "red" }];
    expect(sharedColorSchedules(list).map((s) => s.id)).toEqual(["b", "d", "e"]);
    expect(sharedColorSchedules(eight(8))).toEqual([]);
  });
  it("36 schedules going round eight colors: afterwards 36 colors, and the first eight kept theirs", () => {
    const list = eight(36);
    expect(sharedColorSchedules(list)).toHaveLength(28);
    expect(spreadScheduleColors(list)).toBe(28);
    expect(new Set(list.map((s) => s.color)).size).toBe(36);
    expect(list.slice(0, 8).map((s) => s.color)).toEqual(OLD_EIGHT);
    expect(sharedColorSchedules(list)).toEqual([]);
  });
  it("leaves a color somebody chose alone when it is theirs alone", () => {
    const list = [{ id: "a", color: "#abcdef" }, { id: "b", color: "#22c55e" }, { id: "c", color: "#22c55e" }];
    expect(spreadScheduleColors(list)).toBe(1);
    expect(list[0].color).toBe("#abcdef");
    expect(list[1].color).toBe("#22c55e");
    expect(list[2].color).not.toBe("#22c55e");
    expect(list[2].color).not.toBe("#abcdef");
  });
  it("does nothing, and says so, when every schedule already has its own color", () => {
    const list = eight(8);
    expect(spreadScheduleColors(list)).toBe(0);
    expect(list.map((s) => s.color)).toEqual(OLD_EIGHT);
  });
});
