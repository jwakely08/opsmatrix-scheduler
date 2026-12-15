import { describe, expect, it } from "vitest";
import { mergeFromList, cantListMerge, LIST_MERGE_MAX } from "./listMerge";
import { unmergeRoom, type MergeStores } from "./mergeRooms";
import { pointIn } from "./classicStore";
import { defaultRules } from "./rules";
import { logAfter } from "./history";
import { undoEntry } from "./historyUndo";
import { drawRoomsPicture } from "../bridge/aiPlanImport";
import type { ClassicSpace } from "./classicStore";

// Josh, 2026-12-15: "put a merge function in the list view… as long as it's being detected as
// connected or next to each other in the map view, allow the merge, but if it's two rooms across
// from each other that aren't touching, then we do not allow the merge from list view."

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const rules = defaultRules();
const NOW = "2026-12-15T12:00:00.000Z";
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

// a floor at 5 px per foot: four corridor legs in a ring around two patient rooms (c1 top, c2 left,
// c3 right, c4 bottom — c4 touches c1 only THROUGH c2 and c3), an office across the corridor from
// 401's side of the ring (20 ft of nothing between), a storeroom far off, a room with no shape, and
// a corridor on another floor
function floor(): MergeStores {
  const room = (id: string, num: string, name: string, type: string, pts: P[] | null, sq: number, extra: Partial<ClassicSpace> = {}): ClassicSpace => ({
    id, roomNumber: num, roomName: name, building: "Main", floor: "4", department: "4 East",
    roomType: type, floorType: "Hard floor — finished", squareFeet: sq, fixtureCount: 0, spaceTasks: [],
    ...(pts ? { visualPlanId: "p4", visualW: 1000, visualH: 600, visualPts: pts } : {}), ...extra
  });
  const shapes: [string, string, string, string, P[], number][] = [
    ["c1", "C401", "CORRIDOR", "Corridor", rect(100, 100, 400, 125), 300],
    ["c2", "C402", "CORRIDOR", "Corridor", rect(100, 125, 125, 275), 150],
    ["c3", "C403", "CORRIDOR", "Corridor", rect(375, 125, 400, 275), 150],
    ["c4", "C404", "CORRIDOR", "Corridor", rect(100, 275, 400, 300), 300],
    ["r1", "401", "PATIENT", "Patient Room", rect(130, 130, 245, 270), 644],
    ["r2", "402", "PATIENT", "Patient Room", rect(250, 130, 370, 270), 672],
    ["of", "450", "OFFICE", "Office", rect(100, 400, 200, 450), 200],
    ["st", "490", "STORAGE", "Storage", rect(600, 100, 650, 150), 100]
  ];
  const spaces = [
    ...shapes.map(([id, num, name, type, pts, sq]) => room(id, num, name, type, pts, sq)),
    room("ns", "499", "CORRIDOR", "Corridor", null, 80),
    room("up", "C501", "CORRIDOR", "Corridor", rect(100, 100, 400, 125), 300, { floor: "5", visualPlanId: "p5" })
  ];
  return {
    data: {
      v7: {
        spaces,
        schedules: [{ id: "s1", num: "101", spaceOrder: ["c1", "c2", "c3", "c4", "r1"], roomTasks: { c1: ["general-cleaning"], c2: ["general-cleaning"], c3: ["general-cleaning"], c4: ["general-cleaning"], r1: ["general-cleaning"] } }]
      },
      plans: [
        {
          id: "p4", building: "Main", floor: "4", w: 1000, h: 600, ratio: 5, source: "ai-plan-read",
          img: drawRoomsPicture(shapes.map((s) => s[4]), 1000, 600, 5),
          rooms: shapes.map((s) => ({ spaceId: s[0], pts: s[4] }))
        },
        { id: "p5", building: "Main", floor: "5", w: 1000, h: 600, ratio: 5, img: "data:image/png;base64,xx", rooms: [{ spaceId: "up", pts: rect(100, 100, 400, 125) }] }
      ],
      nonSpace: []
    },
    routes: { sanitation: [], policing: [] },
    floorCare: { schedules: [], projects: [] },
    sets: []
  };
}

describe("⧉ merge from the Room List — only rooms that touch on the floor map", () => {
  it("a corridor's pieces go into one room, whatever order they were ticked in", () => {
    const w = floor();
    const was = clone(w);
    // c4 is ticked first, and touches the room that stays only through c2 / c3
    const res = mergeFromList(w, "c1", ["c4", "c3", "c2"], rules, NOW);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.keep.roomNumber).toBe("C401");
    expect(res.keep.squareFeet).toBe(900);
    expect(res.merged.map((m) => m.id).sort()).toEqual(["c2", "c3", "c4"]);
    expect(res.wraps).toBe(true);
    expect(res.plansChanged).toBe(true);
    // one room in the data, on the schedule, and on the floor map — the rooms inside the ring untouched
    const after = res.stores.data;
    expect(after.v7.spaces!.map((s) => s.id)).toEqual(["c1", "r1", "r2", "of", "st", "ns", "up"]);
    expect(after.v7.schedules![0].spaceOrder).toEqual(["c1", "r1"]);
    const pts = res.keep.visualPts as P[];
    for (const [x, y] of [[250, 112], [112, 200], [387, 200], [250, 287]]) expect(pointIn(pts, x, y)).toBe(true);
    for (const [x, y] of [[190, 200], [310, 200]]) expect(pointIn(pts, x, y)).toBe(false);
    expect(after.plans[0].rooms!.map((r) => r.spaceId)).toEqual(["c1", "r1", "r2", "of", "st"]);
    // the stores handed in were not touched — the caller saves the copy handed back
    expect(w).toEqual(was);
  });

  it("two rooms across from each other that don't touch are refused, and nothing changes", () => {
    const w = floor();
    const was = clone(w);
    const res = mergeFromList(w, "c4", ["of"], rules, NOW); // the office is 20 ft below the corridor
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.apart).toEqual(["of"]);
    expect(res.reason).toBe("Room 450 doesn't touch Room C404 on the floor map, so nothing was merged. " +
      "Untick it — or, if it really is the same space, merge it on the Map View, where you can see the rooms.");
    expect(w).toEqual(was);
  });

  it("one room that doesn't touch stops the WHOLE merge — the pieces that do touch are not half-merged", () => {
    const w = floor();
    const was = clone(w);
    const res = mergeFromList(w, "c1", ["c2", "st", "c3"], rules, NOW);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.apart).toEqual(["st"]);
    expect(res.reason).toContain("Room 490 doesn't touch Room C401 or any of the other ticked rooms on the floor map, so nothing was merged.");
    expect(w).toEqual(was);
    expect(w.data.v7.spaces!.find((s) => s.id === "c1")!.squareFeet).toBe(300);
  });

  it("several that don't touch are all named", () => {
    const res = mergeFromList(floor(), "c1", ["c2", "st", "of"], rules, NOW);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect([...res.apart!].sort()).toEqual(["of", "st"]);
    expect(res.reason).toMatch(/^Room (490 and Room 450|450 and Room 490) don't touch Room C401 or any of the other ticked rooms/);
    expect(res.reason).toContain("Untick them");
  });

  it("a room with no shape on a floor map can't be merged from the list", () => {
    const w = floor();
    const was = clone(w);
    expect(cantListMerge(w.data.v7.spaces!.find((s) => s.id === "ns"))).toContain("not on a floor map");
    expect(cantListMerge(w.data.v7.spaces!.find((s) => s.id === "c1"))).toBe("");
    const res = mergeFromList(w, "c1", ["c2", "ns"], rules, NOW);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.apart).toEqual(["ns"]);
    expect(res.reason).toBe("Room 499 has no shape on a floor map, so the list can't tell whether it touches the others. Nothing was merged.");
    expect(w).toEqual(was);
  });

  it("rooms on different floors are refused", () => {
    const res = mergeFromList(floor(), "c1", ["up"], rules, NOW);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.reason).toContain("different floor maps");
    expect(res.reason).toContain("Nothing was merged.");
  });

  it("needs a room that stays and at least one more, and no more than the limit", () => {
    expect(mergeFromList(floor(), "c1", [], rules, NOW).ok).toBe(false);
    expect(mergeFromList(floor(), "c1", ["c1"], rules, NOW).ok).toBe(false);
    expect(mergeFromList(floor(), "c1", ["gone"], rules, NOW).ok).toBe(false);
    const many = mergeFromList(floor(), "c1", Array.from({ length: LIST_MERGE_MAX }, (_, i) => "x" + i), rules, NOW);
    expect(many.ok).toBe(false);
    if (!many.ok) expect(many.reason).toContain(`merge up to ${LIST_MERGE_MAX} at a time`);
  });

  it("⤺ Unmerge brings every piece of a list merge back", () => {
    const res = mergeFromList(floor(), "c1", ["c2", "c3", "c4"], rules, NOW);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const un = unmergeRoom(res.stores.data, "c1", rules, NOW);
    expect(un.ok).toBe(true);
    const back = res.stores.data.v7.spaces!;
    expect(back.filter((s) => /^c\d$/.test(s.id)).map((s) => [s.id, s.squareFeet]).sort()).toEqual([["c1", 300], ["c2", 150], ["c3", 150], ["c4", 300]]);
  });

  it("History lists a list merge as ONE change, and undoing it brings the rooms back", () => {
    const w = floor();
    const res = mergeFromList(w, "c1", ["c2", "c3", "c4"], rules, NOW);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const log = logAfter(w.data.v7, res.stores.data.v7, { note: "Merged Room C402, Room C403 and Room C404 into Room C401" });
    expect(log).not.toBeNull();
    const entry = log![0];
    const rep = undoEntry(res.stores.data, entry, rules);
    expect(rep.done).toBeGreaterThan(0);
    const now = res.stores.data.v7.spaces!; // undone in place
    expect(now.filter((s) => /^c\d$/.test(s.id)).map((s) => s.id).sort()).toEqual(["c1", "c2", "c3", "c4"]);
    expect(now.find((s) => s.id === "c1")!.squareFeet).toBe(300);
  });
});
