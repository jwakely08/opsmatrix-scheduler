// Josh, 2026-12-09: the Room List edits every field in its row; fixtures are picked, not typed;
// and rooms an earlier import typed Storage from a name like "ELEC CLOSET" are put right, once.
import { describe, it, expect } from "vitest";
import {
  applyRoomPatch, fixtureChoices, FIXTURE_MAX, retypeUtilityClosets, utilityClosetTypeId, CLOSET_FIX,
  setCoverage, coverageForSpace, spaceIncomplete, notCleaned, type ClassicData, type ClassicSpace
} from "./classicStore";
import { defaultRules, computeMinutes, autoTasksFor } from "./rules";
import { roomMatchesFilters, type RoomListFilters } from "./SpacesApp";

const rules = defaultRules();
const NONE: RoomListFilters = { building: "", floor: "", dept: "", rtype: "", ftype: "", pri: "", show: "", task: "" };

function workspace(spaces: ClassicSpace[]): ClassicData {
  return {
    v7: {
      spaces,
      schedules: [{ id: "a", num: "101", name: "A", shift: "1st Shift", color: "#22c55e", targetHours: 8, spaceOrder: [], roomTasks: {} }],
      employees: []
    },
    plans: [], nonSpace: []
  } as ClassicData;
}
const room = (id: string, over: Partial<ClassicSpace> = {}): ClassicSpace => ({
  id, roomNumber: id, roomName: "", building: "Main", floor: "4", department: "4 North",
  roomType: "Office", floorType: "Carpet", squareFeet: 200, fixtureCount: 0, spaceTasks: [], ...over
});

describe("a field changed in the Room List", () => {
  it("a new room type brings its own automatic tasks and minutes", () => {
    const d = workspace([room("r1")]);
    expect(applyRoomPatch(d, rules, "r1", { roomType: "Patient Room" })).toBe(true);
    const sp = d.v7.spaces![0];
    expect(sp.roomType).toBe("Patient Room");
    expect(sp.estimatedCleaningMinutes).toBe(computeMinutes(rules, sp).total);
    expect(sp.estimatedCleaningMinutes).toBeGreaterThan(0);
  });

  it("a new floor type swaps the floor's automatic tasks (carpet → hard: vacuuming out, mopping in)", () => {
    // Josh's own setup: mop and vacuum sit outside General Clean, so they are tasks of their own
    const r = defaultRules();
    for (const rt of r.roomTypes) rt.includedTasks = ["trash-pull"];
    const d = workspace([room("r1", { spaceTasks: autoTasksFor(r, "office", "Carpet") })]);
    expect(d.v7.spaces![0].spaceTasks).toContain("vacuum");
    applyRoomPatch(d, r, "r1", { floorType: "Hard floor — finished" });
    expect(d.v7.spaces![0].spaceTasks).not.toContain("vacuum");
    expect(d.v7.spaces![0].spaceTasks).toContain("damp-mop");
  });

  it("number, name, department, fixtures, square feet and priority land as given", () => {
    const d = workspace([room("r1")]);
    applyRoomPatch(d, rules, "r1", { roomNumber: "4E-102", roomName: "Med Room", department: "Pharmacy", fixtureCount: 3, squareFeet: 350, priority: "High" as never });
    expect(d.v7.spaces![0]).toMatchObject({ roomNumber: "4E-102", roomName: "Med Room", department: "Pharmacy", fixtureCount: 3, squareFeet: 350, priority: "High" });
  });

  it("a schedule that has the room keeps it", () => {
    const d = workspace([room("r1")]);
    setCoverage(d, "r1", "a", true, []);
    applyRoomPatch(d, rules, "r1", { roomType: "Exam Room" });
    expect(coverageForSpace(d, "r1").map((c) => c.scheduleId)).toEqual(["a"]);
  });

  it("a room that is gone changes nothing", () => {
    expect(applyRoomPatch(workspace([]), rules, "nope", { roomName: "x" })).toBe(false);
  });
});

describe("fixtures are picked from a list", () => {
  it("0 to the top of the list", () => {
    const c = fixtureChoices(0);
    expect(c[0]).toBe(0);
    expect(c[c.length - 1]).toBe(FIXTURE_MAX);
    expect(c).toHaveLength(FIXTURE_MAX + 1);
  });
  it("a room that already holds more keeps its own number", () => {
    expect(fixtureChoices(63)).toContain(63);
    expect(fixtureChoices("7")).toHaveLength(FIXTURE_MAX + 1);
  });
});

describe("electrical and mechanical closets typed Storage by an earlier import", () => {
  it("knows the names", () => {
    expect(utilityClosetTypeId("ELEC CLOSET")).toBe("electrical-room");
    expect(utilityClosetTypeId("Electrical Closet 4B")).toBe("electrical-room");
    expect(utilityClosetTypeId("ELEC. CLST.")).toBe("electrical-room");
    expect(utilityClosetTypeId("MECH CLOSET")).toBe("mechanical-room");
    expect(utilityClosetTypeId("MECHANICAL CL")).toBe("mechanical-room");
    expect(utilityClosetTypeId("LINEN CLOSET")).toBeNull();
    expect(utilityClosetTypeId("CLOSET")).toBeNull();
    expect(utilityClosetTypeId("ELECTROPHYSIOLOGY CLOSET")).toBeNull();
    expect(utilityClosetTypeId("")).toBeNull();
  });

  it("become Electrical Room / Mechanical on every floor, not cleaned and complete", () => {
    const d = workspace([
      room("e1", { roomName: "ELEC CLOSET", roomType: "Storage", floor: "2", floorType: "" }),
      room("m1", { roomName: "MECH CLOSET", roomType: "Storage", floor: "7", floorType: "" }),
      room("s1", { roomName: "SUPPLY CLOSET", roomType: "Storage", floorType: "" }),
      room("o1", { roomName: "ELEC CLOSET", roomType: "Office" })
    ]);
    expect(retypeUtilityClosets(d, rules)).toBe(2);
    const [e1, m1, s1, o1] = d.v7.spaces!;
    expect(e1.roomType).toBe("Electrical Room");
    expect(m1.roomType).toBe("Mechanical");
    expect(notCleaned(rules, e1) && notCleaned(rules, m1)).toBe(true);
    expect(spaceIncomplete(e1, rules)).toEqual([]);
    // a real store room, and a room somebody typed as something else, are left alone
    expect(s1.roomType).toBe("Storage");
    expect(o1.roomType).toBe("Office");
  });

  it("reads the import's own name when the room's name is blank", () => {
    const d = workspace([room("e1", { roomName: "", roomType: "Storage", source: { roomName: "ELEC. CLOSET" } })]);
    expect(retypeUtilityClosets(d, rules)).toBe(1);
  });

  it("happens once: a room put back to Storage by hand stays Storage", () => {
    const d = workspace([room("e1", { roomName: "ELEC CLOSET", roomType: "Storage" })]);
    retypeUtilityClosets(d, rules);
    expect(d.v7.spaces![0].typeFix).toBe(CLOSET_FIX);
    applyRoomPatch(d, rules, "e1", { roomType: "Storage" });
    expect(retypeUtilityClosets(d, rules)).toBe(0);
    expect(d.v7.spaces![0].roomType).toBe("Storage");
  });

  it("a second run finds nothing to do", () => {
    const d = workspace([room("e1", { roomName: "ELEC CLOSET", roomType: "Storage" })]);
    expect(retypeUtilityClosets(d, rules)).toBe(1);
    expect(retypeUtilityClosets(d, rules)).toBe(0);
  });
});

describe("Room List filters", () => {
  const office = room("o", { roomType: "Office", floorType: "" });
  const mech = room("m", { roomType: "Mechanical", floorType: "", department: "" });
  const patient = room("p", { roomType: "Patient Room", floorType: "Hard floor — finished", floor: "5", spaceTasks: ["high-dusting"] });

  it("no filter shows everything", () => {
    for (const sp of [office, mech, patient]) expect(roomMatchesFilters(sp, NONE, rules)).toBe(true);
  });
  it("Show: needs attention / complete / cleaned / not cleaned", () => {
    const pick = (show: string) => [office, mech, patient].filter((sp) => roomMatchesFilters(sp, { ...NONE, show }, rules)).map((sp) => sp.id);
    expect(pick("attention")).toEqual(["o"]);
    expect(pick("complete")).toEqual(["m", "p"]);
    expect(pick("notcleaned")).toEqual(["m"]);
    expect(pick("cleaned")).toEqual(["o", "p"]);
  });
  it("floor, room type, task", () => {
    // ! Has a note (2026-12-15): only rooms with a note of their own; spaces alone are not a note
    expect([office, mech, patient].filter((sp) => roomMatchesFilters({ ...sp, notes: sp.id === office.id ? "key at the desk" : "  " }, { ...NONE, show: "noted" }, rules)).map((sp) => sp.id)).toEqual([office.id]);
    expect(roomMatchesFilters(patient, { ...NONE, floor: "5", rtype: "Patient Room", task: "high-dusting" }, rules)).toBe(true);
    expect(roomMatchesFilters(office, { ...NONE, floor: "5" }, rules)).toBe(false);
    expect(roomMatchesFilters(office, { ...NONE, task: "high-dusting" }, rules)).toBe(false);
  });
  it("(not set) finds the blanks", () => {
    const NOT_SET = "\u0000none";
    expect(roomMatchesFilters(mech, { ...NONE, dept: NOT_SET }, rules)).toBe(true);
    expect(roomMatchesFilters(office, { ...NONE, dept: NOT_SET }, rules)).toBe(false);
    expect(roomMatchesFilters(office, { ...NONE, ftype: NOT_SET }, rules)).toBe(true);
    expect(roomMatchesFilters(patient, { ...NONE, ftype: NOT_SET }, rules)).toBe(false);
  });
});
