import { describe, it, expect, beforeEach } from "vitest";
import {
  defaultRules, loadRules, saveRules, RULES_KEY, autoTasksFor, computeMinutes, includedTasksForRoom, splitRequiredTasks,
  elevatorLobbyType, isElevatorLobbyName, breakOutElevatorLobbies, typeIdFromLabelStrict,
  ELEVATOR_LOBBY_ID, ELEV_LOBBY_STAMP, type Rules
} from "./rules";
import {
  applyRoomType, coverageForSpace, createSchedule, elevatorLobbyDue, refreshAutoTasks, retypeElevatorLobbies, setCoverage,
  ELEV_LOBBY_FIX, type ClassicData, type ClassicSpace
} from "./classicStore";
import { fcEligible } from "./floorcare";
import { isPoliceable } from "./routes";
import { cadUsageToScopeLabel } from "./cadImport";
import { normalizeRoomType } from "./roomListImport";
import { groupRoomTypes } from "./approvedTypes";

/**
 * ELEVATOR LOBBIES ARE BROKEN OUT LIKE CORRIDORS (Josh, 2026-12-16): "no vacuuming or floor stuff
 * should be assigned to a general cleaner — that's broken out in the floor care engine to schedule
 * floor duties."
 */

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  };
});

const HARD = "Hard floor — finished";
const room = (id: string, roomName: string, roomType: string, floorType = HARD, extra?: Partial<ClassicSpace>): ClassicSpace =>
  ({ id, roomNumber: id, roomName, roomType, floorType, squareFeet: 400, spaceTasks: [], ...extra }) as ClassicSpace;
const labels = (rules: Rules, sp: ClassicSpace) => includedTasksForRoom(rules, sp).map((t) => t.label);

/** a rulebook as an account saved it BEFORE this change: no Elevator Lobby type, no stamp, corridors as they were */
function savedBefore(mut?: (r: Rules) => void): Rules {
  const r = defaultRules();
  r.roomTypes = r.roomTypes.filter((t) => t.id !== ELEVATOR_LOBBY_ID);
  for (const t of r.tasks) {
    t.autoFor = (t.autoFor ?? []).filter((x) => x !== ELEVATOR_LOBBY_ID);
    if (t.floorSkipTypes) t.floorSkipTypes = t.floorSkipTypes.filter((x) => x !== ELEVATOR_LOBBY_ID);
  }
  delete r.elevatorLobbies;
  mut?.(r);
  // (written straight to the store: saveRules would mark the missing built-in as deleted on purpose)
  store.set(RULES_KEY, JSON.stringify(r));
  return r;
}

describe("the Elevator Lobby room type — like a Corridor", () => {
  it("is a built-in room type, in Circulation right after Lobby", () => {
    const r = defaultRules();
    const rt = elevatorLobbyType(r)!;
    expect(rt).toMatchObject({ id: "elevator-lobby", label: "Elevator Lobby", builtIn: true });
    const circ = groupRoomTypes(r.roomTypes).find((g) => g.label === "Circulation")!.types.map((t) => t.label);
    expect(circ.slice(circ.indexOf("Lobby"), circ.indexOf("Lobby") + 2)).toEqual(["Lobby", "Elevator Lobby"]);
  });

  it("times and tasks exactly like a Corridor of the same size and floor", () => {
    const r = defaultRules();
    for (const floor of [HARD, "Carpet", "Hard floor — unfinished"]) {
      const lobby = room("a", "ELEV LOBBY", "Elevator Lobby", floor);
      const corr = room("b", "CORR", "Corridor", floor);
      expect(autoTasksFor(r, "elevator-lobby", floor), floor).toEqual(autoTasksFor(r, "corridor", floor));
      expect(labels(r, lobby), floor).toEqual(labels(r, corr));
      lobby.spaceTasks = autoTasksFor(r, "elevator-lobby", floor); corr.spaceTasks = autoTasksFor(r, "corridor", floor);
      expect(computeMinutes(r, lobby).total, floor).toBe(computeMinutes(r, corr).total);
    }
  });

  it("no mopping and no vacuuming for the general cleaner — on hard floor or carpet", () => {
    const r = defaultRules();
    for (const floor of [HARD, "Carpet"]) {
      const sp = room("a", "ELEV LOBBY", "Elevator Lobby", floor);
      applyRoomType(sp, "elevator-lobby", r);
      expect(labels(r, sp), floor).toEqual(["Trash Pull"]);                       // its General Clean's steps
      const { cleaning, floorCare } = splitRequiredTasks(r, sp);
      expect(cleaning, floor).toEqual([]);                                         // no extra cleaning task either
      expect(floorCare.sort(), floor).toEqual(["auto-scrub", "dust-mop"]);         // the floor is the floor crew's
      expect(fcEligible(r, sp), floor).toBe(true);                                 // …so it is on Max Floor Care's list
    }
    // a plain Lobby is unchanged: its floor is still the cleaner's
    const plain = room("b", "MAIN LOBBY", "Lobby");
    applyRoomType(plain, "lobby", r);
    expect(labels(r, plain)).toEqual(["Trash Pull", "Mopping"]);
    expect(fcEligible(r, plain)).toBe(false);
  });

  it("a cleaning schedule that has the room carries no floor work for it", () => {
    const r = defaultRules();
    const sp = room("a", "ELEV LOBBY", "Elevator Lobby");
    applyRoomType(sp, "elevator-lobby", r);
    const d = { v7: { spaces: [sp], schedules: [], scheduleAssignments: [] }, plans: [] } as unknown as ClassicData;
    const s = createSchedule(d, "EVS 1", "1st Shift", "");
    setCoverage(d, sp.id, s.id, true, splitRequiredTasks(r, sp).cleaning);
    const cov = coverageForSpace(d, sp.id).find((c) => c.scheduleId === s.id)!;
    expect(cov.primary).toBe(true);
    expect(cov.tasks).toEqual([]);
    const lines = computeMinutes(r, sp, { tasks: cov.tasks, includeBase: true }).lines.map((l) => l.label).join(" | ");
    expect(lines).not.toMatch(/Mopping|Vacuuming|Scrubbing|Dust Mopping/);
  });

  it("is still a room Max Policing can walk", () => {
    const r = defaultRules();
    expect(isPoliceable(r, room("a", "ELEV LOBBY", "Elevator Lobby"))).toBe(true);
  });
});

describe("a rulebook saved before — brought up once", () => {
  it("gains the type, as a copy of ITS Corridor, with the floor work moved", () => {
    savedBefore((r) => {
      const c = r.roomTypes.find((t) => t.id === "corridor")!;
      c.method = "none"; c.frequency = "5x / week"; c.fixtureMin = 0;            // an à-la-carte corridor
      r.tasks.find((t) => t.id === "high-dusting")!.autoFor.push("corridor");
      r.tasks.find((t) => t.id === "burnish")!.autoFor.push("corridor");
      r.tasks.find((t) => t.id === "burnish")!.frequencyFor = { corridor: "1x / week" };
    });
    const r = loadRules();
    const lobby = elevatorLobbyType(r)!;
    expect(lobby).toMatchObject({ id: "elevator-lobby", method: "none", frequency: "5x / week", fixtureMin: 0 });
    expect(autoTasksFor(r, "elevator-lobby", HARD).sort()).toEqual(autoTasksFor(r, "corridor", HARD).sort());
    expect(autoTasksFor(r, "elevator-lobby", HARD).sort()).toEqual(["auto-scrub", "burnish", "dust-mop", "high-dusting"]);
    expect(r.tasks.find((t) => t.id === "burnish")!.frequencyFor).toMatchObject({ corridor: "1x / week", "elevator-lobby": "1x / week" });
    for (const id of ["damp-mop", "vacuum"]) expect(r.tasks.find((t) => t.id === id)!.floorSkipTypes).toContain("elevator-lobby");
    expect(r.elevatorLobbies).toBe(ELEV_LOBBY_STAMP);
  });

  it("an Elevator Lobby type the account made itself is the one used — no second one, its own formula kept", () => {
    savedBefore((r) => {
      r.roomTypes.push({ ...r.roomTypes.find((t) => t.id === "lobby")!, id: "rt-own", label: "Elevator Lobby", builtIn: false, sqftPerHour: 3000 } as never);
      r.tasks.find((t) => t.id === "high-dusting")!.autoFor.push("corridor");   // a corridor extra that is NOT floor work
    });
    const r = loadRules();
    expect(r.roomTypes.filter((t) => /elevator lobby/i.test(t.label))).toHaveLength(1);
    const lobby = elevatorLobbyType(r)!;
    expect(lobby).toMatchObject({ id: "rt-own", sqftPerHour: 3000 });
    expect(typeIdFromLabelStrict(r, "Elevator Lobby")).toBe("rt-own");
    // only its floor work moved: floor care on, mopping/vacuuming out — the corridor's other extras are not copied
    expect(autoTasksFor(r, "rt-own", HARD).sort()).toEqual(["auto-scrub", "dust-mop"]);
    expect(labels(r, room("a", "x", "Elevator Lobby"))).toEqual(["Trash Pull"]);
    expect(labels(r, room("a", "x", "Elevator Lobby", "Carpet"))).toEqual(["Trash Pull"]);
    expect(isPoliceable(r, room("a", "x", "Elevator Lobby"))).toBe(true);
  });

  it("mopping or vacuuming put on the type as an automatic extra comes off", () => {
    savedBefore((r) => {
      r.roomTypes.push({ ...r.roomTypes.find((t) => t.id === "lobby")!, id: "rt-own", label: "Elevator Lobby", builtIn: false, includedTasks: ["trash-pull"] } as never);
      r.tasks.find((t) => t.id === "vacuum")!.autoFor.push("rt-own");
    });
    const r = loadRules();
    expect(autoTasksFor(r, "rt-own", "Carpet").sort()).toEqual(["auto-scrub", "dust-mop"]);
  });

  it("happens ONCE: what the account changes afterwards stays", () => {
    savedBefore();
    const r = loadRules();
    // the account decides elevator lobbies get mopped by the cleaner after all, and saves
    const mop = r.tasks.find((t) => t.id === "damp-mop")!;
    mop.floorSkipTypes = mop.floorSkipTypes!.filter((x) => x !== "elevator-lobby");
    const scrub = r.tasks.find((t) => t.id === "auto-scrub")!;
    scrub.autoFor = scrub.autoFor.filter((x) => x !== "elevator-lobby");
    saveRules(r);
    const again = loadRules();
    expect(again.tasks.find((t) => t.id === "damp-mop")!.floorSkipTypes).not.toContain("elevator-lobby");
    expect(again.tasks.find((t) => t.id === "auto-scrub")!.autoFor).not.toContain("elevator-lobby");
    expect(breakOutElevatorLobbies(again)).toBe(again);
  });

  it("a type the account deleted afterwards stays deleted", () => {
    savedBefore();
    const r = loadRules();
    r.roomTypes = r.roomTypes.filter((t) => t.id !== "elevator-lobby");
    saveRules(r);
    expect(elevatorLobbyType(loadRules())).toBeUndefined();
  });

  it("rooms already typed Elevator Lobby, still on the old rulebook's tasks, follow it — hand-changed ones are left", () => {
    const own = (r: Rules) => { r.roomTypes.push({ ...r.roomTypes.find((t) => t.id === "lobby")!, id: "rt-own", label: "Elevator Lobby", builtIn: false } as never); };
    savedBefore(own);
    const before = loadRules({ beforeElevatorLobbies: true });
    const now = loadRules();
    expect(autoTasksFor(before, "rt-own", HARD)).toEqual([]);
    const following = room("a", "x", "Elevator Lobby");
    const custom = room("b", "x", "Elevator Lobby", HARD, { spaceTasks: ["high-dusting"] });
    const office = room("c", "x", "Office");
    expect(refreshAutoTasks([following, custom, office], before, now)).toBe(1);
    expect([...following.spaceTasks!].sort()).toEqual(["auto-scrub", "dust-mop"]);
    expect(custom.spaceTasks).toEqual(["high-dusting"]);
    expect(office.spaceTasks).toEqual([]);
  });
});

describe("rooms named like an elevator lobby", () => {
  it("the name check", () => {
    for (const yes of ["ELEV. LOBBY", "ELEVATOR LOBBY", "Elevator Lobby 2", "SERVICE ELEV LOBBY", "ELEVATORS LOBBY", "ELEV LBY", "Pub. Elevator Lobby - North"]) {
      expect(isElevatorLobbyName(yes), yes).toBe(true);
    }
    for (const no of ["LOBBY", "MAIN LOBBY", "ELEVATOR", "ELEV 3", "LOBBY ELEVATOR 3", "ELEV MACH RM", "ELEVATOR EQUIPMENT", "", null]) {
      expect(isElevatorLobbyName(no), String(no)).toBe(false);
    }
  });

  it("the importers file them under Elevator Lobby from now on", () => {
    expect(cadUsageToScopeLabel("ELEV. LOBBY")).toBe("Elevator Lobby");
    expect(cadUsageToScopeLabel("ELEVATOR LOBBY")).toBe("Elevator Lobby");
    expect(cadUsageToScopeLabel("LOBBY")).toBe("Lobby");
    expect(cadUsageToScopeLabel("ELEV 3")).toBe("Elevator");
    const r = defaultRules();
    const typed = (name: string) => normalizeRoomType(r, { roomTypes: {}, floorTypes: {} }, name);
    expect(typed("Elev. Lobby")).toBe("Elevator Lobby");
    expect(typed("Elevator Lobby")).toBe("Elevator Lobby");
    expect(typed("Main Lobby")).toBe("Lobby");
    expect(typed("Elevator")).toBe("Elevator");
  });

  it("one an import filed under Lobby becomes Elevator Lobby, once — with its floor work moved and its schedule following", () => {
    const r = defaultRules();
    const a = room("a", "ELEV. LOBBY", "Lobby");
    const b = room("b", "MAIN LOBBY", "Lobby");
    const c = room("c", "ELEVATOR LOBBY", "Waiting Area");           // somebody typed it otherwise: left alone
    const e = room("e", "", "Lobby", HARD, { source: { roomName: "ELEVATOR LOBBY" } } as never);
    for (const sp of [a, b, c, e]) applyRoomType(sp, typeIdFromLabelStrict(r, sp.roomType!)!, r);
    const d = { v7: { spaces: [a, b, c, e], schedules: [], scheduleAssignments: [] }, plans: [] } as unknown as ClassicData;
    const s = createSchedule(d, "EVS 1", "1st Shift", "");
    setCoverage(d, a.id, s.id, true, []);
    expect([a, b, c, e].map((sp) => elevatorLobbyDue(r, sp))).toEqual([true, false, false, true]);

    expect(retypeElevatorLobbies(d, r)).toBe(2);
    expect([a.roomType, b.roomType, c.roomType, e.roomType]).toEqual(["Elevator Lobby", "Lobby", "Waiting Area", "Elevator Lobby"]);
    expect(a.typeFix).toBe(ELEV_LOBBY_FIX);
    expect([...a.spaceTasks!].sort()).toEqual(["auto-scrub", "dust-mop"]);
    expect(labels(r, a)).toEqual(["Trash Pull"]);
    // the cleaner's schedule still has the room's clean — and none of its floor work
    const cov = coverageForSpace(d, a.id).find((x) => x.scheduleId === s.id)!;
    expect(cov.primary).toBe(true);
    expect(cov.tasks).toEqual([]);
    expect(a.roomName).toBe("ELEV. LOBBY");

    // once: nothing more to do, and one somebody puts back to Lobby stays a Lobby
    expect(retypeElevatorLobbies(d, r)).toBe(0);
    applyRoomType(a, "lobby", r);
    expect(elevatorLobbyDue(r, a)).toBe(false);
    expect(retypeElevatorLobbies(d, r)).toBe(0);
    expect(a.roomType).toBe("Lobby");
  });

  it("goes to the account's own Elevator Lobby type where it has one", () => {
    savedBefore((r) => { r.roomTypes.push({ ...r.roomTypes.find((t) => t.id === "lobby")!, id: "rt-own", label: "Elevator Lobby", builtIn: false } as never); });
    const r = loadRules();
    const a = room("a", "ELEV LOBBY", "Lobby");
    const d = { v7: { spaces: [a], schedules: [], scheduleAssignments: [] }, plans: [] } as unknown as ClassicData;
    expect(retypeElevatorLobbies(d, r)).toBe(1);
    expect(typeIdFromLabelStrict(r, a.roomType)).toBe("rt-own");
  });
});
