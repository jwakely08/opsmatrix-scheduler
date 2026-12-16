import { describe, it, expect } from "vitest";
import {
  defaultRules, computeMinutes, gcBreakdown, weeklyMinutes, freqPerWeek, fixtureMinFor, fixtureMinStandard, isRestroomType,
  fixtureCountOf, fixtureLine, FIXTURE_MIN_RESTROOM, FIXTURE_MIN_OTHER, type Rules
} from "./rules";
import { applyRoomPatch, applyRoomType, coverageMinutes, syncSpaceMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { roomMinutes } from "./roomTypeCheck";

/**
 * FIXTURE TIME (Josh, 2026-12-16): "We are going to add 3 minutes per fixture for rest room but
 * have it only add 1 minute if it's assigned to any other room type."
 */

const room = (roomType: string, fixtureCount: number, extra?: Partial<ClassicSpace>): ClassicSpace =>
  ({ id: "r1", roomNumber: "101", roomType, squareFeet: 100, fixtureCount, ...extra }) as ClassicSpace;

/** unrounded minutes: what the lines add up to */
const raw = (rules: Rules, sp: ClassicSpace) => computeMinutes(rules, sp).lines.reduce((s, l) => s + l.minutes, 0);

describe("fixture time — 3 minutes a fixture in a restroom, 1 minute anywhere else", () => {
  it("the standard is 3 and 1", () => {
    expect(FIXTURE_MIN_RESTROOM).toBe(3);
    expect(FIXTURE_MIN_OTHER).toBe(1);
  });

  it("a restroom with 4 fixtures gains 12 minutes; the same room with none gains nothing", () => {
    const r = defaultRules();
    const none = raw(r, room("Restroom", 0));
    expect(raw(r, room("Restroom", 4)) - none).toBeCloseTo(12, 9);
    expect(computeMinutes(r, room("Restroom", 0)).lines.some((l) => /fixture/i.test(l.label))).toBe(false);
  });

  it("an office, a patient room and an exam room gain 1 minute a fixture", () => {
    const r = defaultRules();
    for (const type of ["Office", "Patient Room", "Exam Room", "Break Room", "Corridor"]) {
      const none = raw(r, room(type, 0));
      expect(raw(r, room(type, 2)) - none, type).toBeCloseTo(2, 9);
    }
  });

  it("every built-in type starts on 1 except the restroom ones, which start on 3", () => {
    const r = defaultRules();
    const three = r.roomTypes.filter((rt) => fixtureMinFor(rt) === 3).map((rt) => rt.id).sort();
    expect(three).toEqual(["patient-room-restroom", "restroom", "shower-room"]);
    for (const rt of r.roomTypes) if (!three.includes(rt.id)) expect(fixtureMinFor(rt), rt.label).toBe(1);
  });

  it("a restroom type the account made itself counts as a restroom by its name", () => {
    const r = defaultRules();
    for (const label of ["Public Restroom", "Staff Rest Room", "Family Bathroom", "Toilet Room", "Lavatory", "Washroom"]) {
      r.roomTypes.push({ ...r.roomTypes.find((x) => x.id === "office")!, id: "own-" + label, label, builtIn: false } as never);
      const none = raw(r, room(label, 0));
      expect(raw(r, room(label, 3)) - none, label).toBeCloseTo(9, 9);
    }
    expect(isRestroomType({ id: "own", label: "Restorative Therapy" })).toBe(false);
    expect(isRestroomType({ id: "own", label: "Rest Area" })).toBe(false);
  });

  it("the built-in restroom stays a restroom when the account renames it", () => {
    const r = defaultRules();
    r.roomTypes.find((x) => x.id === "restroom")!.label = "Comfort Station";
    const none = raw(r, room("Comfort Station", 0));
    expect(raw(r, room("Comfort Station", 2)) - none).toBeCloseTo(6, 9);
  });

  it("the line says what it added", () => {
    const r = defaultRules();
    expect(fixtureLine(r, room("Restroom", 4))).toEqual({ label: "Fixtures — 4 × 3 min each", minutes: 12 });
    expect(fixtureLine(r, room("Office", 1))).toEqual({ label: "Fixtures — 1 × 1 min each", minutes: 1 });
    expect(fixtureLine(r, room("Office", 0))).toBeNull();
  });

  it("a blank, negative or nonsense count is no fixtures", () => {
    for (const bad of [undefined, null, "", "abc", -3, NaN, 0]) expect(fixtureCountOf({ fixtureCount: bad })).toBe(0);
    expect(fixtureCountOf({ fixtureCount: "5" })).toBe(5);
    expect(fixtureCountOf({ fixtureCount: 2.6 })).toBe(3);
  });
});

describe("fixture time — a room type's own number, set in Scope", () => {
  it("a type's own minutes per fixture wins over the standard", () => {
    const r = defaultRules();
    r.roomTypes.find((x) => x.id === "restroom")!.fixtureMin = 5;
    r.roomTypes.find((x) => x.id === "office")!.fixtureMin = 2.5;
    expect(raw(r, room("Restroom", 2)) - raw(r, room("Restroom", 0))).toBeCloseTo(10, 9);
    expect(raw(r, room("Office", 2)) - raw(r, room("Office", 0))).toBeCloseTo(5, 9);
    // the standard itself has not moved
    expect(fixtureMinStandard(r.roomTypes.find((x) => x.id === "restroom"))).toBe(3);
    expect(fixtureMinStandard(r.roomTypes.find((x) => x.id === "office"))).toBe(1);
  });

  it("0 means fixtures add nothing for that type", () => {
    const r = defaultRules();
    r.roomTypes.find((x) => x.id === "restroom")!.fixtureMin = 0;
    expect(raw(r, room("Restroom", 6))).toBeCloseTo(raw(r, room("Restroom", 0)), 9);
    expect(fixtureLine(r, room("Restroom", 6))).toBeNull();
  });

  it("taking the number away goes back to the standard", () => {
    const r = defaultRules();
    const rt = r.roomTypes.find((x) => x.id === "restroom")!;
    rt.fixtureMin = 9;
    delete rt.fixtureMin;
    expect(fixtureMinFor(rt)).toBe(3);
  });

  it("a rulebook saved before fixture time needs no conversion — its types simply follow the standard", () => {
    const r = JSON.parse(JSON.stringify(defaultRules())) as Rules;
    expect(r.roomTypes.every((rt) => rt.fixtureMin === undefined)).toBe(true);
    expect(raw(r, room("Restroom", 1)) - raw(r, room("Restroom", 0))).toBeCloseTo(3, 9);
  });
});

describe("fixture time — where it goes", () => {
  it("it leaves the General Clean and its steps exactly as they were", () => {
    const r = defaultRules();
    expect(gcBreakdown(r, room("Restroom", 8))).toEqual(gcBreakdown(r, room("Restroom", 0)));
    const with8 = computeMinutes(r, room("Restroom", 8)).lines.filter((l) => !/^Fixtures/.test(l.label));
    expect(with8).toEqual(computeMinutes(r, room("Restroom", 0)).lines);
  });

  it("it rides with the room's clean: the schedule that has the room, not one that only took a task", () => {
    const r = defaultRules();
    const sp = room("Restroom", 4);
    const withBase = coverageMinutes(r, sp, { scheduleId: "s1", primary: true, tasks: [] } as never);
    const taskOnly = coverageMinutes(r, sp, { scheduleId: "s2", primary: false, tasks: ["high-dusting"] } as never);
    expect(withBase).toBe(Math.round(raw(r, room("Restroom", 0)) + 12));
    expect(taskOnly).toBe(computeMinutes(r, room("Restroom", 0), { tasks: ["high-dusting"], includeBase: false }).total);
    expect(computeMinutes(r, sp, { tasks: [], includeBase: false }).lines).toEqual([]);
  });

  it("a type with no General Clean still gets its fixtures' time", () => {
    const r = defaultRules();
    const rt = r.roomTypes.find((x) => x.id === "office")!;
    rt.method = "none";
    // (a floor-triggered extra may still be there — the type has no General Clean to include it)
    const lines = computeMinutes(r, room("Office", 3)).lines;
    expect(lines.some((l) => /General Clean/.test(l.label))).toBe(false);
    expect(lines).toContainEqual({ label: "Fixtures — 3 × 1 min each", minutes: 3 });
  });

  it("a room's saved minutes, its cleaning minutes and its week all carry it", () => {
    const r = defaultRules();
    const sp = room("Restroom", 4);
    const bare = room("Restroom", 0);
    syncSpaceMinutes(sp, r); syncSpaceMinutes(bare, r);
    expect(sp.estimatedCleaningMinutes).toBe(Math.round(raw(r, bare) + 12));
    expect(roomMinutes(r, sp).cleaning).toBe(sp.estimatedCleaningMinutes);
    expect(roomMinutes(r, sp).lines.some((l) => l.label === "Fixtures — 4 × 3 min each" && !l.floorCare)).toBe(true);
    const visits = freqPerWeek(r.roomTypes.find((x) => x.id === "restroom")!.frequency);
    expect(weeklyMinutes(r, sp as never)).toBe(sp.estimatedCleaningMinutes! * visits);
  });

  it("changing a room's fixtures, or its type, re-prices it at once", () => {
    const r = defaultRules();
    const sp = room("Office", 0);
    const data = { v7: { spaces: [sp], schedules: [], scheduleAssignments: [] }, plans: [] } as unknown as ClassicData;
    syncSpaceMinutes(sp, r);
    const before = sp.estimatedCleaningMinutes!;
    applyRoomPatch(data, r, sp.id, { fixtureCount: 5 });
    expect(sp.estimatedCleaningMinutes).toBe(Math.round(raw(r, room("Office", 0)) + 5));
    expect(sp.estimatedCleaningMinutes).toBeGreaterThan(before);
    applyRoomType(sp, "restroom", r);
    expect(sp.estimatedCleaningMinutes).toBe(Math.round(raw(r, room("Restroom", 0, { spaceTasks: sp.spaceTasks })) + 15));
  });
});
