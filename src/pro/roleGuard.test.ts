import { describe, expect, it } from "vitest";
import { PROTECTED_STORES, guardMainStore, isGuarded, mayPush } from "./roleGuard";
import { can, roleName } from "./accountRole";

const v7 = (o: Record<string, unknown>) => JSON.stringify(o);
const room = (id: string, extra: Record<string, unknown> = {}) => ({ id, roomNumber: id.toUpperCase(), floorType: "", ...extra });
const BASE = v7({
  spaces: [room("a"), room("b"), room("c")],
  schedules: [{ id: "s1", name: "Days", spaceOrder: ["a"] }],
  employees: [{ id: "e1", displayName: "Pat" }],
  shifts: [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:30 PM" }],
  settings: { orgName: "Fairview", departmentColors: { ICU: "#f00" }, clientTemplates: [{ id: "t1" }] }
});

describe("what each login may do", () => {
  it("the admin does everything; the demo's owner too", () => {
    for (const what of ["settings", "floorplans", "delete-spaces", "rooms", "schedules"] as const) {
      expect(can("director", what)).toBe(true);
      expect(can("owner", what)).toBe(true);
    }
  });
  it("the scheduler does the day's work and nothing else", () => {
    expect(can("supervisor", "rooms")).toBe(true);
    expect(can("supervisor", "schedules")).toBe(true);
    expect(can("supervisor", "settings")).toBe(false);
    expect(can("supervisor", "floorplans")).toBe(false);
    expect(can("supervisor", "delete-spaces")).toBe(false);
  });
  // Josh, 2026-12-09: "They've been trained how to use merge, so they should at least be able to use it"
  it("the scheduler merges rooms on the map — and still deletes nothing", () => {
    expect(can("supervisor", "merge-spaces")).toBe(true);
    expect(can("director", "merge-spaces")).toBe(true);
    expect(can("owner", "merge-spaces")).toBe(true);
    expect(can("staff", "merge-spaces")).toBe(false);
    expect(can("supervisor", "delete-spaces")).toBe(false);
  });
  it("view-only changes nothing", () => {
    for (const what of ["settings", "floorplans", "delete-spaces", "rooms", "schedules"] as const) {
      expect(can("staff", what)).toBe(false);
    }
  });
  it("names people can read", () => {
    expect([roleName("director"), roleName("supervisor"), roleName("staff")]).toEqual(["Admin", "Scheduler", "View only"]);
  });
});

describe("which stores a login may upload", () => {
  it("a scheduler never uploads Scope, the floor plans, the editor's drafts or the name dictionary", () => {
    for (const k of PROTECTED_STORES) expect(mayPush("supervisor", k)).toBe(false);
    expect(PROTECTED_STORES).toContain("opsmatrix_fusion_rules");
    expect(PROTECTED_STORES).toContain("opsmatrix_v7_plans");
  });
  it("a scheduler uploads rooms, schedules and routes", () => {
    for (const k of ["opsmatrix_v7", "opsmatrix_fusion_nonspace", "opsmatrix_fusion_floorcare", "opsmatrix_fusion_routes"]) {
      expect(mayPush("supervisor", k)).toBe(true);
    }
  });
  it("the admin uploads everything", () => {
    for (const k of [...PROTECTED_STORES, "opsmatrix_v7"]) expect(mayPush("director", k)).toBe(true);
    expect(isGuarded("director")).toBe(false);
    expect(isGuarded("supervisor")).toBe(true);
  });
});

describe("a scheduler's rooms-and-schedules store, corrected before it is sent", () => {
  it("ordinary work goes through untouched — the very same text", () => {
    const local = v7({
      ...JSON.parse(BASE),
      spaces: [room("a", { floorType: "Carpet", fixtureCount: 2 }), room("b"), room("c"), room("d-new")],
      schedules: [{ id: "s1", name: "Days", spaceOrder: ["a", "b"] }, { id: "s2", name: "Evenings", spaceOrder: [] }],
      employees: [{ id: "e1", displayName: "Pat" }, { id: "e2", displayName: "Sam" }]
    });
    const out = guardMainStore(local, BASE);
    expect(out.fixed).toEqual([]);
    expect(out.content).toBe(local);
  });

  it("deleted rooms come back, and the scheduler's other edits stay", () => {
    const local = v7({ ...JSON.parse(BASE), spaces: [room("a", { floorType: "Carpet" })] });
    const out = guardMainStore(local, BASE);
    const spaces = JSON.parse(out.content).spaces as { id: string; floorType: string }[];
    expect(spaces.map((s) => s.id).sort()).toEqual(["a", "b", "c"]);
    expect(spaces.find((s) => s.id === "a")!.floorType).toBe("Carpet");
    expect(out.fixed).toEqual(["2 deleted rooms were put back"]);
  });

  it("a whole building wiped comes back", () => {
    const out = guardMainStore(v7({ ...JSON.parse(BASE), spaces: [] }), BASE);
    expect(JSON.parse(out.content).spaces).toHaveLength(3);
  });

  it("shifts are the organization's", () => {
    const local = v7({ ...JSON.parse(BASE), shifts: [{ id: "sh1", name: "1st Shift", start: "6:00 AM", end: "2:00 PM" }] });
    const out = guardMainStore(local, BASE);
    expect(JSON.parse(out.content).shifts[0].start).toBe("7:00 AM");
    expect(out.fixed).toEqual(["the shifts were put back"]);
  });

  it("shifts the organization never saved are left alone", () => {
    const base = v7({ spaces: [room("a")] });
    const local = v7({ spaces: [room("a")], shifts: [{ id: "sh1" }] });
    expect(guardMainStore(local, base).content).toBe(local);
  });

  it("settings keep the organization's values — but department colors are the scheduler's to change", () => {
    const local = v7({
      ...JSON.parse(BASE),
      settings: { orgName: "Somewhere Else", departmentColors: { ICU: "#f00", ER: "#0f0" }, somethingNew: 1 }
    });
    const out = guardMainStore(local, BASE);
    const s = JSON.parse(out.content).settings;
    expect(s.orgName).toBe("Fairview");                  // changed → put back
    expect(s.clientTemplates).toEqual([{ id: "t1" }]);    // removed → put back
    expect(s.departmentColors).toEqual({ ICU: "#f00", ER: "#0f0" }); // theirs
    expect(s.somethingNew).toBe(1);                       // a new default is nobody's loss
    expect(out.fixed).toEqual(["the settings were put back"]);
  });

  it("with nothing agreed yet, or text that can't be read, nothing is touched", () => {
    const local = v7({ spaces: [] });
    expect(guardMainStore(local, null).content).toBe(local);
    expect(guardMainStore("not json", BASE).content).toBe("not json");
    expect(guardMainStore(local, "not json").content).toBe(local);
  });

  it("correcting twice changes nothing more", () => {
    const local = v7({ ...JSON.parse(BASE), spaces: [room("a")], shifts: [] });
    const once = guardMainStore(local, BASE);
    const twice = guardMainStore(once.content, BASE);
    expect(twice.fixed).toEqual([]);
    expect(twice.content).toBe(once.content);
  });
});

describe("a scheduler's merge is not a delete", () => {
  it("a room merged into one that is still there goes through — the very same text", () => {
    const local = v7({ ...JSON.parse(BASE), spaces: [room("a", { squareFeet: 300, mergedFrom: ["b"] }), room("c")] });
    const out = guardMainStore(local, BASE);
    expect(out.content).toBe(local);
    expect(out.fixed).toEqual([]);
  });
  it("…a room deleted alongside it still comes back", () => {
    const local = v7({ ...JSON.parse(BASE), spaces: [room("a", { mergedFrom: ["b"] })] });
    const out = guardMainStore(local, BASE);
    expect(out.fixed).toEqual(["1 deleted room was put back"]);
    expect(JSON.parse(out.content).spaces.map((s: { id: string }) => s.id)).toEqual(["a", "c"]);
  });
  it("…and naming a room as merged into one that is itself gone does not excuse it", () => {
    const local = v7({ ...JSON.parse(BASE), spaces: [room("c")] });
    const out = guardMainStore(local, BASE);
    expect(out.fixed).toEqual(["2 deleted rooms were put back"]);
  });
  it("the floor plans still never leave a scheduler's device", () => {
    expect(mayPush("supervisor", "opsmatrix_v7_plans")).toBe(false);
    expect(mayPush("supervisor", "opsmatrix_fusion_planstudio")).toBe(false);
    expect(mayPush("supervisor", "opsmatrix_v7")).toBe(true);
  });
});
