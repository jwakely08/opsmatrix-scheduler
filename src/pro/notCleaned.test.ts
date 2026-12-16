// Rooms EVS does not clean need nothing more (Josh, 2026-12-09: "auto verify all of the shell
// space and mechanical and electrical room as verified and uncleanable for all floors").
import { describe, it, expect } from "vitest";
import { notCleaned, spaceIncomplete, uncovered, setCoverage, coverageForSpace, type ClassicData, type ClassicSpace } from "./classicStore";
import { defaultRules, spaceCleanability, weeklyMinutes } from "./rules";
import { cadUsageToScopeLabel } from "./cadImport";
import { normalizeRoomType } from "./roomListImport";

const rules = defaultRules();
/** as an import leaves it: named, typed, measured — no floor type yet */
const room = (id: string, roomType: string, over: Partial<ClassicSpace> = {}): ClassicSpace =>
  ({ id, roomNumber: id, roomName: roomType, roomType, squareFeet: 120, spaceTasks: [], ...over } as ClassicSpace);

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

describe("rooms EVS does not clean", () => {
  it("shell space, mechanical and electrical rooms are complete as they stand — no floor type needed", () => {
    for (const type of ["Shell Space", "Mechanical", "Electrical Room"]) {
      const sp = room("x", type);
      expect(spaceCleanability(rules, sp as never), type).toBe("Non-cleanable");
      expect(notCleaned(rules, sp), type).toBe(true);
      expect(spaceIncomplete(sp, rules), type).toEqual([]);
      expect(weeklyMinutes(rules, sp as never), type).toBe(0);
    }
  });

  it("the other no-clean types follow the same rule, and so does any room with Cleanable unticked", () => {
    for (const type of ["Data / Telecom Room", "Shaft", "Roof"]) expect(spaceIncomplete(room("x", type), rules), type).toEqual([]);
    const office = room("o", "Office", { cleanability: "Non-cleanable" } as Partial<ClassicSpace>);
    expect(spaceIncomplete(office, rules)).toEqual([]);
    // …even with nothing else filled in
    expect(spaceIncomplete({ id: "bare", cleanability: "Non-cleanable" } as ClassicSpace, rules)).toEqual([]);
  });

  it("a room that IS cleaned is still checked", () => {
    expect(spaceIncomplete(room("o", "Office"), rules)).toEqual(["floor type"]);
    expect(spaceIncomplete({ id: "bare" } as ClassicSpace, rules).length).toBeGreaterThan(1);
  });

  it("ticking Cleanable on a mechanical room brings the check back", () => {
    const sp = room("m", "Mechanical", { cleanability: "Cleanable" } as Partial<ClassicSpace>);
    expect(notCleaned(rules, sp)).toBe(false);
    expect(spaceIncomplete(sp, rules)).toEqual(["floor type"]);
  });

  it("is never reported as unscheduled; an ordinary room still is", () => {
    const mech = room("m", "Mechanical"), office = room("o", "Office");
    const d = workspace([mech, office]);
    expect(uncovered(d, rules, mech)).toEqual({ baseUncovered: false, tasks: [] });
    expect(uncovered(d, rules, office).baseUncovered).toBe(true);
  });

  it("put on a schedule on purpose, it is covered like any other room", () => {
    const mech = room("m", "Mechanical");
    const d = workspace([mech]);
    setCoverage(d, "m", "a", true, []);
    expect(coverageForSpace(d, "m").map((c) => c.scheduleId)).toEqual(["a"]);
    expect(uncovered(d, rules, d.v7.spaces![0]).baseUncovered).toBe(false);
  });
});

describe("imports name these rooms correctly from now on", () => {
  it("drawing labels: an electrical or mechanical closet is not storage; shell is shell", () => {
    expect(cadUsageToScopeLabel("ELEC CLOSET")).toBe("Electrical Room");
    expect(cadUsageToScopeLabel("ELEC. CLST.")).toBe("Electrical Room");
    expect(cadUsageToScopeLabel("MECH CLOSET")).toBe("Mechanical Room");
    expect(cadUsageToScopeLabel("SHELL")).toBe("Shell Space");
    expect(cadUsageToScopeLabel("SHELLED SPACE")).toBe("Shell Space");
    // unchanged
    expect(cadUsageToScopeLabel("STOR.")).toBe("Storage");
    expect(cadUsageToScopeLabel("JAN CLOSET")).toBe("Storage");
    // an elevator lobby is its own type (2026-12-16) — never an Elevator, never equipment
    expect(cadUsageToScopeLabel("ELEV. LOBBY")).toBe("Elevator Lobby");
    expect(cadUsageToScopeLabel("MAIN LOBBY")).toBe("Lobby");
  });

  it("room lists: the same", () => {
    const label = (name: string) => normalizeRoomType(rules, { roomTypes: {}, floorTypes: {} }, name) ?? "";
    expect(label("ELEC CLOSET")).toBe("Electrical Room");
    expect(label("ELECTRICAL CLOSET")).toBe("Electrical Room");
    expect(label("ELEC. CL.")).toBe("Electrical Room");
    expect(label("MECH CLOSET")).toBe("Mechanical");
    expect(label("MECHANICAL CLST")).toBe("Mechanical");
    expect(label("SHELL SPACE")).toBe("Shell Space");
    // unchanged
    expect(label("CLOSET")).toBe("Storage");
    expect(label("SUPPLY CLOSET")).toBe("Storage");
  });
});
