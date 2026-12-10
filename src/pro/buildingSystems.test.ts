// Josh, 2026-12-10: plumbing rooms, fire alarm rooms — "anything that's not a room that would have
// function" — are not cleaned, verified, and filed under a department called Mechanical.
import { describe, it, expect } from "vitest";
import {
  buildingSystemsTypeId, buildingSystemsPlan, fileBuildingSystems, isSystemsRoom,
  MECHANICAL_DEPT, SYSTEMS_FIX, NOT_CLEANED_GRAY
} from "./buildingSystems";
import { notCleaned, spaceIncomplete, setCoverage, coverageForSpace, type ClassicData, type ClassicSpace } from "./classicStore";
import { colorForDept } from "./departments";
import { cadUsageToScopeLabel } from "./cadImport";
import { defaultRules } from "./rules";

const rules = defaultRules();
function workspace(spaces: ClassicSpace[]): ClassicData {
  return {
    v7: { spaces, schedules: [{ id: "a", num: "101", name: "A", shift: "1st Shift", color: "#22c55e", targetHours: 8, spaceOrder: [], roomTasks: {} }], employees: [] },
    plans: [], nonSpace: []
  } as unknown as ClassicData;
}
const room = (id: string, over: Partial<ClassicSpace> = {}): ClassicSpace => ({
  id, roomNumber: id, roomName: "", building: "Main", floor: "4", department: "4 North",
  roomType: "Storage", floorType: "", squareFeet: 120, fixtureCount: 0, spaceTasks: [], ...over
});

describe("a building-systems room is known by its name", () => {
  it.each([
    ["PLUMBING", "mechanical-room"], ["PLBG CHASE", "mechanical-room"], ["FIRE ALARM", "mechanical-room"],
    ["FACP", "mechanical-room"], ["FIRE PUMP RM", "mechanical-room"], ["SPRINKLER RISER", "mechanical-room"],
    ["BOILER ROOM", "mechanical-room"], ["CHILLER PLANT", "mechanical-room"], ["AHU-3", "mechanical-room"],
    ["AIR HANDLER", "mechanical-room"], ["FAN ROOM", "mechanical-room"], ["MED GAS", "mechanical-room"],
    ["WATER HEATER", "mechanical-room"], ["ELEV MACH RM", "mechanical-room"], ["ELEVATOR EQUIPMENT ROOM", "mechanical-room"],
    ["PUMP ROOM", "mechanical-room"], ["MECH", "mechanical-room"], ["MECHANICAL RM 2", "mechanical-room"], ["MECH. CLOSET", "mechanical-room"],
    ["PENTHOUSE", "mechanical-room"], ["METER RM", "mechanical-room"],
    ["ELEC", "electrical-room"], ["ELECTRICAL ROOM", "electrical-room"], ["ELEC CLOSET", "electrical-room"],
    ["SWITCHGEAR", "electrical-room"], ["GENERATOR", "electrical-room"], ["TRANSFORMER VAULT", "electrical-room"], ["UPS", "electrical-room"],
    ["IDF", "data-telecom"], ["MDF 2", "data-telecom"], ["TELECOM", "data-telecom"], ["DATA CLOSET", "data-telecom"],
    ["SERVER ROOM", "data-telecom"], ["IT ROOM", "data-telecom"], ["COMM RM", "data-telecom"],
    ["SHAFT", "shaft"], ["PIPE CHASE", "mechanical-room"], ["CHASE", "shaft"], ["DUCT", "shaft"]
  ])("%s → %s", (name, id) => { expect(buildingSystemsTypeId(name)).toBe(id); });

  it.each([
    "OFFICE", "PATIENT ROOM", "STORAGE", "SOILED UTILITY", "CORRIDOR", "ELEVATOR", "ELEVATOR LOBBY", "STAIR 2",
    "ELEC SHOP", "MECHANICAL OFFICE", "MED GAS STORAGE", "ELEC STORAGE", "BREAST PUMP ROOM", "LACTATION / PUMP ROOM",
    "IT OFFICE", "DATA ENTRY OFFICE", "CONTROL ROOM", "MRI CONTROL", "NURSE STATION", "FIRE EXTINGUISHER", "VACUUM", "CLEAN SUPPLY", ""
  ])("%s is left alone", (name) => { expect(buildingSystemsTypeId(name)).toBeNull(); });
});

describe("filing them", () => {
  it("a room named like one becomes a not-cleaned type, verified, in the department Mechanical", () => {
    const d = workspace([room("1", { roomName: "PLUMBING" }), room("2", { roomName: "FIRE ALARM", roomType: "Utility Room" }), room("3", { roomName: "IDF", roomType: "" })]);
    expect(fileBuildingSystems(d, rules)).toBe(3);
    const [a, b, c] = d.v7.spaces!;
    expect([a.roomType, b.roomType, c.roomType]).toEqual(["Mechanical", "Mechanical", "Data / Telecom Room"]);
    for (const sp of d.v7.spaces!) {
      expect(sp.department).toBe(MECHANICAL_DEPT);
      expect(notCleaned(rules, sp)).toBe(true);
      expect(spaceIncomplete(sp, rules)).toEqual([]);   // verified as it stands — no floor type asked for
      expect(sp.sysFix).toBe(SYSTEMS_FIX);
      expect(isSystemsRoom(rules, sp)).toBe(true);
    }
  });
  it("a room that already IS one keeps its type and only moves to Mechanical", () => {
    const d = workspace([room("e", { roomType: "Electrical Room", roomName: "ELEC" }), room("s", { roomType: "Shaft", department: "" })]);
    expect(buildingSystemsPlan(d.v7.spaces!, rules)).toEqual([{ id: "e", department: true }, { id: "s", department: true }]);
    fileBuildingSystems(d, rules);
    expect(d.v7.spaces!.map((sp) => [sp.roomType, sp.department])).toEqual([["Electrical Room", "Mechanical"], ["Shaft", "Mechanical"]]);
  });
  it("the name is read from the import when the room's own name is blank", () => {
    const d = workspace([room("1", { roomName: "", source: { roomName: "BOILER RM" } } as Partial<ClassicSpace>)]);
    fileBuildingSystems(d, rules);
    expect(d.v7.spaces![0].roomType).toBe("Mechanical");
  });
  it("ordinary rooms, Shell Space and Roof are not touched", () => {
    const d = workspace([
      room("o", { roomName: "OFFICE", roomType: "Office" }), room("st", { roomName: "STORAGE" }),
      room("sh", { roomName: "SHELL", roomType: "Shell Space" }), room("r", { roomName: "ROOF", roomType: "Roof" })
    ]);
    const before = JSON.stringify(d);
    expect(fileBuildingSystems(d, rules)).toBe(0);
    expect(JSON.stringify(d)).toBe(before);
  });
  it("is done once per room: one moved or re-typed by hand afterwards stays as it was put", () => {
    const d = workspace([room("1", { roomName: "PLUMBING" }), room("2", { roomType: "Electrical Room" })]);
    fileBuildingSystems(d, rules);
    d.v7.spaces![0].roomType = "Storage";          // "it is a store room really"
    d.v7.spaces![1].department = "4 North";        // "leave it with the wing"
    expect(buildingSystemsPlan(d.v7.spaces!, rules)).toEqual([]);
    expect(fileBuildingSystems(d, rules)).toBe(0);
    expect(d.v7.spaces!.map((sp) => [sp.roomType, sp.department])).toEqual([["Storage", "Mechanical"], ["Electrical Room", "4 North"]]);
  });
  it("a room somebody ticked Cleanable on is left alone", () => {
    const d = workspace([room("1", { roomName: "MECH", roomType: "Mechanical", cleanability: "Cleanable" })]);
    expect(fileBuildingSystems(d, rules)).toBe(0);
    expect(d.v7.spaces![0].department).toBe("4 North");
  });
  it("a room typed Mechanical by hand LATER is filed the next time", () => {
    const d = workspace([room("1", { roomName: "ROOM", roomType: "Office" })]);
    expect(fileBuildingSystems(d, rules)).toBe(0);
    d.v7.spaces![0].roomType = "Mechanical";
    expect(fileBuildingSystems(d, rules)).toBe(1);
    expect(d.v7.spaces![0].department).toBe("Mechanical");
  });
  it("one that was on a schedule stops asking that schedule for cleaning", () => {
    const d = workspace([room("1", { roomName: "FIRE PUMP", roomType: "Office", floorType: "Carpet", spaceTasks: ["trash-pull"] })]);
    setCoverage(d, "1", "a", true, ["trash-pull"]);
    fileBuildingSystems(d, rules);
    expect(coverageForSpace(d, "1").flatMap((c) => c.tasks)).toEqual([]);
  });
});

describe("the color and the importers", () => {
  it("the Mechanical department is dark grey unless the account picked another color", () => {
    expect(colorForDept("Mechanical", {})).toBe(NOT_CLEANED_GRAY);
    expect(colorForDept("mechanical", {})).toBe(NOT_CLEANED_GRAY);
    expect(colorForDept("Mechanical", { Mechanical: "#f43f5e" })).toBe("#f43f5e");
  });
  it("a CAD file's usage words land on the same types", () => {
    expect(cadUsageToScopeLabel("PLUMBING")).toBe("Mechanical Room");
    expect(cadUsageToScopeLabel("FIRE ALARM")).toBe("Mechanical Room");
    expect(cadUsageToScopeLabel("ELEV MACH RM")).toBe("Mechanical Room");
    expect(cadUsageToScopeLabel("DATA CLOSET")).toBe("Data / Telecom Room");
    expect(cadUsageToScopeLabel("ELEC CLOSET")).toBe("Electrical Room");
    expect(cadUsageToScopeLabel("ELEVATOR")).toBe("Elevator");
    expect(cadUsageToScopeLabel("STORAGE")).toBe("Storage");
    expect(cadUsageToScopeLabel("MECH OFFICE")).toBe("Office");
  });
});
