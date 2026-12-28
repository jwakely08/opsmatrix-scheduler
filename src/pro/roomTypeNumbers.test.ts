// "Exam Room (5x)" and "Exam Room (7x)" are two room types. The lookup used to keep letters only, so
// both were ONE key and a room of the second-listed type was read as the first — on the day plans,
// in the workload, and in the Agent Console ("already so"). (Josh's agent, 2026-12-28.)
import { describe, it, expect } from "vitest";
import { defaultRules, typeIdFromLabel, typeIdFromLabelStrict, weeklyMinutes, renamedTypeLabel, type Rules, type RoomTypeRule } from "./rules";
import { runConsole } from "./agentConsole";
import { createSchedule, addRoomsToSchedule, renameRoomTypes, syncSpaceMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { planDays, SEVEN_DAY } from "./dayPlan";

/** Scope as Josh's team set it up: the built-in renamed "… (7x)", and a 5-day copy listed right after it */
function twoRhythms(...bases: string[]): Rules {
  const rules = defaultRules();
  for (const base of bases) {
    const at = rules.roomTypes.findIndex((rt) => rt.label === base);
    const src = rules.roomTypes[at];
    src.label = `${base} (7x)`;
    src.frequency = "7x / week";
    const copy: RoomTypeRule = { ...JSON.parse(JSON.stringify(src)), id: "rt-" + base.toLowerCase().replace(/\W+/g, "") + "-five", label: `${base} (5x)`, frequency: "5x / week" };
    delete copy.builtIn;
    rules.roomTypes.splice(at + 1, 0, copy);
  }
  return rules;
}
const five = (rules: Rules, base: string) => rules.roomTypes.find((rt) => rt.label === `${base} (5x)`)!.id;
const seven = (rules: Rules, base: string) => rules.roomTypes.find((rt) => rt.label === `${base} (7x)`)!.id;

function world(rules: Rules): ClassicData {
  const d: ClassicData = { v7: { spaces: [], schedules: [], settings: {} }, plans: [], nonSpace: [] };
  const room = (id: string, number: string, roomType: string) => d.v7.spaces!.push({
    id, roomNumber: number, roomName: "ROOM " + number, roomType, floorType: "Hard floor — finished",
    squareFeet: 120, fixtureCount: 1, building: "EAST WING", floor: "2", department: "Clinic", spaceTasks: []
  } as ClassicSpace);
  room("a", "E-201", "Exam Room (7x)");
  room("b", "E-202", "Exam Room (5x)");
  room("c", "E-203", "Procedure Room");
  room("o", "E-204", "Other (7x)");
  for (const sp of d.v7.spaces!) syncSpaceMinutes(sp, rules);
  return d;
}

describe("room types that differ only by a number", () => {
  const rules = twoRhythms("Exam Room", "Corridor", "Other");

  it("each name finds its own type", () => {
    for (const base of ["Exam Room", "Corridor", "Other"]) {
      expect(typeIdFromLabel(rules, `${base} (5x)`)).toBe(five(rules, base));
      expect(typeIdFromLabel(rules, `${base} (7x)`)).toBe(seven(rules, base));
      expect(typeIdFromLabelStrict(rules, `${base} (5x)`)).toBe(five(rules, base));
      expect(typeIdFromLabelStrict(rules, `${base} (7x)`)).toBe(seven(rules, base));
    }
    // spelling is still forgiven; the number is not
    expect(typeIdFromLabelStrict(rules, "exam room 5X")).toBe(five(rules, "Exam Room"));
    expect(typeIdFromLabelStrict(rules, "Exam Room (3x)")).toBeNull();
    expect(typeIdFromLabel(rules, "Exam Room (3x)")).toBe("office");
    // a room still saved under the built-in's first name is still that built-in
    expect(typeIdFromLabelStrict(rules, "Exam Room")).toBe("exam-room");
  });

  it("a number that is only decoration still finds a type with no number in its name", () => {
    const plain = defaultRules();
    expect(typeIdFromLabelStrict(plain, "Office 2")).toBe("office");
    expect(typeIdFromLabelStrict(plain, "OR Room 2")).toBe("operating-room");
    expect(typeIdFromLabelStrict(plain, "Laboratory")).toBe("lab");
    expect(renamedTypeLabel(plain, "Laboratory")).toBe("Lab Room");
    // …and never a different numbered version
    const only7 = defaultRules();
    only7.roomTypes.find((rt) => rt.id === "corridor")!.label = "Corridor (7x)";
    expect(typeIdFromLabelStrict(only7, "Corridor (5x)")).toBeNull();
    expect(typeIdFromLabelStrict(only7, "Corridor 5")).toBeNull();
  });

  it("a type's name wins over another type's id", () => {
    const r = defaultRules();
    r.roomTypes.find((rt) => rt.id === "exam-room")!.label = "Exam Room (7x)";
    r.roomTypes.push({ ...JSON.parse(JSON.stringify(r.roomTypes.find((rt) => rt.id === "exam-room")!)), id: "rt-plain", label: "Exam Room", builtIn: undefined });
    expect(typeIdFromLabelStrict(r, "Exam Room")).toBe("rt-plain");
    expect(typeIdFromLabelStrict(r, "Exam Room (7x)")).toBe("exam-room");
  });

  it("a 5-day room is planned and counted as 5 days, beside its 7-day twin", () => {
    const d = world(rules);
    const [a, b] = d.v7.spaces!;
    expect(weeklyMinutes(rules, a as never)! / weeklyMinutes(rules, b as never)!).toBeCloseTo(7 / 5, 5);
    const s = createSchedule(d, "201", "1st Shift", "");
    s.days = [...SEVEN_DAY];
    addRoomsToSchedule(d, rules, s.id, ["a", "b"]);
    const plan = planDays(d, rules, s)!;
    expect(plan.on("a", 6)).not.toBeNull();
    expect(plan.on("a", 0)).not.toBeNull();
    expect(plan.on("b", 3)).not.toBeNull();
    expect(plan.on("b", 6)).toBeNull();
    expect(plan.on("b", 0)).toBeNull();
  });

  it("the console changes a room from one to the other, and to exactly the one named", () => {
    const d = world(rules);
    const r = runConsole(d, rules, [
      { do: "room.set", room: "E-201", set: { roomType: "Exam Room (5x)" } },
      { do: "room.set", room: "E-203", set: { roomType: "Corridor (5x)" } },
      { do: "room.set", room: "id:o", set: { roomType: "Other (5x)" } },
      { do: "room.set", room: "E-202", set: { roomType: "Exam Room (5x)" } }
    ]);
    expect(r.ok).toBe(true);
    expect(r.results.slice(0, 3).map((x) => (x.data as { changed: number }).changed)).toEqual([1, 1, 1]);
    expect(r.results[3].said).toBe("already so");
    expect(d.v7.spaces!.map((sp) => sp.roomType)).toEqual(["Exam Room (5x)", "Exam Room (5x)", "Corridor (5x)", "Other (5x)"]);
    // a numbered version Scope does not have is refused, never swapped for the one it does have
    const bad = runConsole(world(rules), rules, [{ do: "room.set", room: "E-201", set: { roomType: "Procedure Room (5x)" } }]);
    expect(bad.ok).toBe(false);
    expect(bad.error).toMatch(/is not a room type/);
  });

  it("renaming the 7-day type leaves the 5-day rooms alone", () => {
    const d = world(rules);
    const next: Rules = JSON.parse(JSON.stringify(rules));
    next.roomTypes.find((rt) => rt.id === "exam-room")!.label = "Exam Room — every day";
    expect(renameRoomTypes(d.v7.spaces!, rules, next)).toBe(1);
    expect(d.v7.spaces!.slice(0, 2).map((sp) => sp.roomType)).toEqual(["Exam Room — every day", "Exam Room (5x)"]);
  });
});

// A copy made with Scope's Duplicate type never got two things of the original's, and its rooms only
// had them because they were read as the original: the floors the cleaner does not do, and its kind.
import { settleNumberedCopies, linkCopiedType, computeMinutes, NUMBERED_TYPES_STAMP, includedTasksFor, gcBreakdown } from "./rules";
import { isPoliceable } from "./routes";

describe("a numbered copy keeps what its rooms had", () => {
  /** an old rulebook: copies as Duplicate type used to make them (automatic tasks only), not yet stamped */
  const old = (): Rules => {
    const rules = twoRhythms("Corridor", "Restroom", "Exam Room");
    for (const base of ["Corridor", "Restroom", "Exam Room"]) {
      for (const t of rules.tasks) if ((t.autoFor ?? []).includes(seven(rules, base))) t.autoFor = [...t.autoFor, five(rules, base)];
    }
    delete rules.numberedTypes;
    return rules;
  };
  const corridor = (roomType: string) => ({ id: "c", roomNumber: "C-1", roomType, floorType: "Hard floor — finished", squareFeet: 2200, fixtureCount: 0, spaceTasks: [] });
  const steps = (rules: Rules, roomType: string) => gcBreakdown(rules, corridor(roomType) as never).steps.map((x) => x.id);

  it("once: the cleaner still does not mop a Corridor (5x), and a porter round still offers it", () => {
    const rules = old();
    const c5 = five(rules, "Corridor");
    // as it stood: the copy is not on mopping's "except" list
    expect(rules.tasks.find((t) => t.id === "damp-mop")!.floorSkipTypes).not.toContain(c5);
    const before = computeMinutes(twoRhythms("Corridor"), corridor("Corridor (7x)") as never).total;
    settleNumberedCopies(rules);
    expect(rules.numberedTypes).toBe(NUMBERED_TYPES_STAMP);
    for (const id of ["damp-mop", "vacuum"]) expect(rules.tasks.find((t) => t.id === id)!.floorSkipTypes).toContain(c5);
    expect(steps(rules, "Corridor (5x)")).toEqual(steps(rules, "Corridor (7x)"));
    expect(steps(rules, "Corridor (5x)")).not.toContain("damp-mop");
    expect(computeMinutes(rules, corridor("Corridor (5x)") as never).total).toBe(before);
    expect(rules.roomTypes.find((rt) => rt.id === c5)!.kindOf).toBe("corridor");
    expect(isPoliceable(rules, { roomType: "Corridor (5x)" } as never)).toBe(true);
    expect(isPoliceable(rules, { roomType: "Restroom (5x)" } as never)).toBe(true);
    expect(isPoliceable(rules, { roomType: "Exam Room (5x)" } as never)).toBe(false);
    // an exam room copy is on no list it should not be on
    expect(rules.tasks.find((t) => t.id === "damp-mop")!.floorSkipTypes).not.toContain(five(rules, "Exam Room"));
    expect(includedTasksFor(rules, five(rules, "Exam Room"))).toEqual(includedTasksFor(rules, "exam-room"));
  });

  it("only once: what the account changes afterwards stays", () => {
    const rules = settleNumberedCopies(old());
    const c5 = five(rules, "Corridor");
    const mop = rules.tasks.find((t) => t.id === "damp-mop")!;
    mop.floorSkipTypes = mop.floorSkipTypes!.filter((x) => x !== c5);
    settleNumberedCopies(rules);
    expect(mop.floorSkipTypes).not.toContain(c5);
  });

  it("a type duplicated from now on gets them at once", () => {
    const rules = defaultRules();
    const copy: RoomTypeRule = { ...JSON.parse(JSON.stringify(rules.roomTypes.find((rt) => rt.id === "hallway")!)), id: "rt-hall", label: "Hallway (copy)" };
    delete copy.builtIn;
    rules.roomTypes.push(copy);
    linkCopiedType(rules, "hallway", copy);
    expect(copy.kindOf).toBe("hallway");
    for (const id of ["damp-mop", "vacuum"]) expect(rules.tasks.find((t) => t.id === id)!.floorSkipTypes).toContain("rt-hall");
    for (const id of ["auto-scrub", "dust-mop"]) expect(rules.tasks.find((t) => t.id === id)!.autoFor).toContain("rt-hall");
    expect(isPoliceable(rules, { roomType: "Hallway (copy)" } as never)).toBe(true);
  });
});

import { saveRoomType, saveSection, sectionDirty } from "./scopeDraft";

describe("saving a duplicated type's card", () => {
  it("lands it with the original's automatic tasks AND the floors the cleaner does not do", () => {
    const saved = defaultRules();
    const draft: Rules = JSON.parse(JSON.stringify(saved));
    const copy: RoomTypeRule = { ...JSON.parse(JSON.stringify(draft.roomTypes.find((rt) => rt.id === "corridor")!)), id: "rt-c5", label: "Corridor (5x)", frequency: "5x / week" };
    delete copy.builtIn;
    draft.roomTypes.splice(draft.roomTypes.findIndex((rt) => rt.id === "corridor") + 1, 0, copy);
    linkCopiedType(draft, "corridor", copy);
    const next = saveRoomType(saved, draft, "rt-c5");
    expect(next.roomTypes.find((rt) => rt.id === "rt-c5")!.kindOf).toBe("corridor");
    for (const id of ["damp-mop", "vacuum"]) expect(next.tasks.find((t) => t.id === id)!.floorSkipTypes).toContain("rt-c5");
    for (const id of ["auto-scrub", "dust-mop"]) expect(next.tasks.find((t) => t.id === id)!.autoFor).toContain("rt-c5");
    // the Room types section's own Save changes does the same, and leaves Space tasks with nothing to save
    const whole = saveSection(saved, draft, "roomTypes");
    for (const id of ["damp-mop", "vacuum"]) expect(whole.tasks.find((t) => t.id === id)!.floorSkipTypes).toContain("rt-c5");
    expect(sectionDirty(whole, draft, "tasks")).toBe(false);
    // an existing type's card does not save the Space tasks section's list for it
    const d2: Rules = JSON.parse(JSON.stringify(saved));
    d2.tasks.find((t) => t.id === "damp-mop")!.floorSkipTypes!.push("lobby");
    expect(saveRoomType(saved, d2, "lobby").tasks.find((t) => t.id === "damp-mop")!.floorSkipTypes).not.toContain("lobby");
  });
});
