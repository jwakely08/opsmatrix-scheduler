import { describe, expect, it } from "vitest";
import { mergeRooms, followMerges, followMergesOnDevice, type MergeStores } from "./mergeRooms";
import { pointIn } from "./classicStore";
import { defaultRules, computeMinutes } from "./rules";
import { drawRoomsPicture } from "../bridge/aiPlanImport";
import type { ClassicSpace } from "./classicStore";
import type { StudioSet } from "./studioSets";

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const rules = defaultRules();
const NOW = "2026-10-22T12:00:00.000Z";

// a floor drawn at 5 px per foot: 101 (10×10 ft) and 101A (6×10 ft) a 6-inch wall apart,
// 102 across a 20 ft corridor, and 201 on another floor
function world(): MergeStores {
  const room = (id: string, num: string, name: string, pts: P[], extra: Partial<ClassicSpace> = {}): ClassicSpace => ({
    id, roomNumber: num, roomName: name, building: "Fairview", floor: "4", department: "4 East",
    roomType: "Patient Room", floorType: "Hard floor — finished", squareFeet: 0, fixtureCount: 0,
    spaceTasks: [], visualPlanId: "p4", visualW: 1000, visualH: 600, visualPts: pts, ...extra
  });
  const spaces = [
    room("a", "101", "PATIENT", rect(100, 100, 150, 150), { squareFeet: 100, fixtureCount: 1, spaceTasks: ["high-dusting"], assignedScheduleId: "s1", notes: "keys at desk" }),
    room("b", "101A", "TOILET", rect(152.5, 100, 182.5, 150), { squareFeet: 60, fixtureCount: 2, roomType: "Restroom", spaceTasks: ["trash-pull", "burnish"], assignedScheduleId: "s2", department: "" }),
    room("c", "102", "OFFICE", rect(100, 250, 150, 300), { squareFeet: 100 }),
    room("d", "201", "OFFICE", rect(100, 100, 150, 150), { floor: "2", visualPlanId: "p2", squareFeet: 100 })
  ];
  return {
    data: {
      v7: {
        spaces,
        schedules: [
          { id: "s1", num: "101", spaceOrder: ["c", "a"], roomTasks: { a: ["general-cleaning", "wet-mop", "high-dusting"], c: ["general-cleaning", "wet-mop"] } },
          { id: "s2", num: "102", spaceOrder: ["b"], roomTasks: { b: ["general-cleaning", "wet-mop", "trash-pull", "high-dusting"] } },
          { id: "s3", num: "103", spaceOrder: ["b", "c"], roomTasks: { b: ["high-dusting"], c: ["high-dusting"] }, routeOnly: true, routeStopMinutes: { b: 3, c: 4 } }
        ],
        inspections: [{ id: "i1", spaceId: "b", roomNum: "101A", roomName: "TOILET", dept: "" }, { id: "i2", spaceId: "c", roomNum: "102" }],
        notes: [{ id: "n1", linkedSpaceId: "b" }, { id: "n2", linkedSpaceId: "c" }]
      },
      plans: [
        {
          id: "p4", building: "Fairview", floor: "4", w: 1000, h: 600, ratio: 5, source: "ai-plan-read",
          img: drawRoomsPicture([rect(100, 100, 150, 150), rect(152.5, 100, 182.5, 150), rect(100, 250, 150, 300)], 1000, 600, 5),
          rooms: [{ spaceId: "a", pts: rect(100, 100, 150, 150) }, { spaceId: "b", pts: rect(152.5, 100, 182.5, 150) }, { spaceId: "c", pts: rect(100, 250, 150, 300) }]
        },
        { id: "p2", building: "Fairview", floor: "2", w: 1000, h: 600, img: "data:image/png;base64,xx", rooms: [{ spaceId: "d", pts: rect(100, 100, 150, 150) }] }
      ],
      nonSpace: [{ id: "t1", name: "Discharges", hours: 1, scheduleId: "s1", roomIds: ["b", "a", "c"] }]
    },
    routes: {
      sanitation: [{ id: "r1", name: "Soiled", shift: "1st", building: "Fairview", planId: "p4", dock: null, seq: ["b", "DOCK", "a", "DOCK", "c"], createdAt: NOW, updatedAt: NOW }],
      policing: [{ id: "r2", name: "Porter", shift: "1st", building: "Fairview", planId: "p4", stops: [{ spaceId: "a", taskId: "trash-pull" }, { spaceId: "b", taskId: "trash-pull" }, { spaceId: "c", taskId: "trash-pull" }], createdAt: NOW, updatedAt: NOW }]
    },
    floorCare: {
      schedules: [{ id: "f1", name: "Scrub", shift: "3rd", techs: [], equipment: {}, stops: [{ spaceId: "a", taskId: "auto-scrub", techKey: "T1" }, { spaceId: "b", taskId: "auto-scrub", techKey: "T2" }, { spaceId: "b", taskId: "burnish", techKey: "T2" }], createdAt: NOW, updatedAt: NOW }],
      projects: [{ id: "pr1", task: "Scrub", date: "2026-10-30", hours: 2, teamMembers: 1, manHours: 2, spaceId: "b", location: "101A TOILET", createdAt: NOW }]
    },
    sets: [{
      id: "set4", account: "Cleveland Clinic", building: "Fairview", floor: "4", planId: "p4", readMode: true,
      picture: { dataUrl: "data:,", width: 2000, height: 1200, aspect: 2000 / 1200 },
      shapes: [
        { id: "sa", pts: rect(200, 200, 300, 300), roomNumber: "101", roomName: "PATIENT", roomType: "Patient Room", floorType: "", fixtureCount: 1, department: "4 East", knownSqFt: 100, source: "traced" },
        { id: "sb", pts: rect(305, 200, 365, 300), roomNumber: "101A", roomName: "TOILET", roomType: "Restroom", floorType: "", fixtureCount: 2, department: "", knownSqFt: 60, source: "traced" },
        { id: "sc", pts: rect(200, 500, 300, 600), roomNumber: "102", roomName: "OFFICE", roomType: "Office", floorType: "", fixtureCount: 0, department: "", knownSqFt: 100, source: "traced" }
      ],
      spaceIdByShape: { sa: "a", sb: "b", sc: "c" },
      createdAt: NOW, updatedAt: NOW
    } as StudioSet]
  };
}

describe("mergeRooms — two rooms become one, in all the data", () => {
  it("the first room stays and takes on the second room's floor, fixtures and tasks", () => {
    const w = world();
    const res = mergeRooms(w, "a", ["b"], rules, NOW);
    expect(res.ok).toBe(true);
    const spaces = w.data.v7.spaces!;
    expect(spaces.map((s) => s.id)).toEqual(["a", "c", "d"]);
    const a = spaces[0];
    expect(a).toMatchObject({ roomNumber: "101", roomName: "PATIENT", roomType: "Patient Room", department: "4 East", squareFeet: 160, fixtureCount: 3 });
    // trash pull is in a patient room's General Clean — never an extra
    expect(a.spaceTasks).toEqual(["high-dusting", "burnish"]);
    expect(a.notes).toBe("keys at desk");
    expect(a.estimatedCleaningMinutes).toBe(computeMinutes(rules, a).total);
    // one outline: both rooms and the wall between them
    expect(a.visualPts).toEqual([{ x: 100, y: 100 }, { x: 182.5, y: 100 }, { x: 182.5, y: 150 }, { x: 100, y: 150 }]);
  });

  it("schedules: one stop where the rooms were, one schedule with the base clean, extras kept", () => {
    const w = world();
    mergeRooms(w, "a", ["b"], rules, NOW);
    const [s1, s2, s3] = w.data.v7.schedules!;
    expect(s1.spaceOrder).toEqual(["c", "a"]);
    expect(s1.roomTasks!.a).toEqual(["general-cleaning", "wet-mop", "high-dusting"]);
    // 101A's schedule keeps its high dusting in the merged room, but not a second base clean
    // (and not the trash pull a patient room's General Clean already does)
    expect(s2.spaceOrder).toEqual(["a"]);
    expect(s2.roomTasks).toEqual({ a: ["high-dusting"] });
    expect(w.data.v7.spaces![0].assignedScheduleId).toBe("s1");
    // a route's stop minutes follow the room
    expect(s3.spaceOrder).toEqual(["a", "c"]);
    expect(s3.routeStopMinutes).toEqual({ c: 4, a: 3 });
  });

  it("inspections, notes and non-space tasks point at the merged room", () => {
    const w = world();
    mergeRooms(w, "a", ["b"], rules, NOW);
    expect(w.data.v7.inspections).toEqual([
      { id: "i1", spaceId: "a", roomNum: "101", roomName: "PATIENT", dept: "4 East" },
      { id: "i2", spaceId: "c", roomNum: "102" }
    ]);
    expect(w.data.v7.notes).toEqual([{ id: "n1", linkedSpaceId: "a" }, { id: "n2", linkedSpaceId: "c" }]);
    expect(w.data.nonSpace[0].roomIds).toEqual(["a", "c"]);
  });

  it("the floor map: one outline for the room, and a picture without the wall between", () => {
    const w = world();
    const before = String(w.data.plans[0].img);
    const res = mergeRooms(w, "a", ["b"], rules, NOW);
    expect(res.ok && res.plansChanged).toBe(true);
    const p4 = w.data.plans[0];
    expect(p4.rooms).toEqual([
      { spaceId: "a", pts: [{ x: 100, y: 100 }, { x: 182.5, y: 100 }, { x: 182.5, y: 150 }, { x: 100, y: 150 }] },
      { spaceId: "c", pts: rect(100, 250, 150, 300) }
    ]);
    expect(p4.img).toBe(drawRoomsPicture(p4.rooms!.map((r) => r.pts), 1000, 600, 5));
    expect(p4.img).not.toBe(before);
    // other floors are left alone
    expect(w.data.plans[1].img).toBe("data:image/png;base64,xx");
  });

  it("routes and Floor Care: the merged room is visited once per task", () => {
    const w = world();
    const res = mergeRooms(w, "a", ["b"], rules, NOW);
    expect(res.ok && res.routesChanged && res.floorCareChanged).toBe(true);
    expect(w.routes.sanitation[0].seq).toEqual(["a", "DOCK", "c"]);
    expect(w.routes.policing[0].stops).toEqual([{ spaceId: "a", taskId: "trash-pull" }, { spaceId: "c", taskId: "trash-pull" }]);
    expect(w.floorCare.schedules[0].stops).toEqual([
      { spaceId: "a", taskId: "auto-scrub", techKey: "T1" },
      { spaceId: "a", taskId: "burnish", techKey: "T2" }
    ]);
    expect(w.floorCare.projects[0]).toMatchObject({ spaceId: "a", location: "101 PATIENT" });
  });

  it("the Calibration Editor's drawing: one shape, so re-shipping lands on the merged room", () => {
    const w = world();
    const res = mergeRooms(w, "a", ["b"], rules, NOW);
    expect(res.ok && res.setsChanged.map((s) => s.id)).toEqual(["set4"]);
    const set = w.sets[0];
    expect(set.shapes.map((s) => s.id)).toEqual(["sa", "sc"]);
    expect(set.spaceIdByShape).toEqual({ sa: "a", sc: "c" });
    expect(set.shapes[0]).toMatchObject({ roomNumber: "101", knownSqFt: 160, fixtureCount: 3 });
    expect(set.shapes[0].pts).toEqual([{ x: 200, y: 200 }, { x: 365, y: 200 }, { x: 365, y: 300 }, { x: 200, y: 300 }]);
  });

  it("rooms that aren't right next to each other don't merge, and nothing changes", () => {
    const w = world();
    const snapshot = JSON.stringify(w);
    const res = mergeRooms(w, "a", ["c"], rules, NOW);
    expect(res).toEqual({ ok: false, canForce: true, reason: "101 and 102 don't share a wall on this map, so they can't be drawn as one shape." });
    const other = mergeRooms(w, "a", ["d"], rules, NOW);
    expect(other.ok).toBe(false);
    expect(!other.ok && other.reason).toMatch(/different floors/);
    expect(JSON.stringify(w)).toBe(snapshot);
  });

  it("the second room's schedule becomes the merged room's when the first had none", () => {
    const w = world();
    const a = w.data.v7.spaces![0];
    a.assignedScheduleId = "";
    w.data.v7.schedules![0].spaceOrder = ["c"];
    delete w.data.v7.schedules![0].roomTasks!.a;
    mergeRooms(w, "a", ["b"], rules, NOW);
    const s2 = w.data.v7.schedules![1];
    expect(s2.spaceOrder).toEqual(["a"]);
    expect(s2.roomTasks!.a).toEqual(["general-cleaning", "wet-mop", "high-dusting"]);
    expect(w.data.v7.spaces![0].assignedScheduleId).toBe("s2");
  });
});

// ── 2026-12-09 ───────────────────────────────────────────────────────────────
// Josh: "corridors, I wanna merge them all on a floor sometimes, or even merge them to a unit, and
// it's not working … I wanna have a way to remediate that … I don't wanna have to re-upload it
// because I already started validating space."

// a floor at 5 px per foot: four corridor legs in a ring around a block of two rooms, and a
// storeroom off to one side — as a CAD import leaves them (legs touching end to end)
function corridorFloor(): MergeStores {
  const room = (id: string, num: string, name: string, type: string, pts: P[], sq: number): ClassicSpace => ({
    id, roomNumber: num, roomName: name, building: "Fairview", floor: "4", department: "4 East",
    roomType: type, floorType: "Hard floor — finished", squareFeet: sq, fixtureCount: 0,
    spaceTasks: [], visualPlanId: "p4", visualW: 1000, visualH: 600, visualPts: pts
  });
  const shapes: [string, string, string, string, P[], number][] = [
    ["c1", "C401", "CORRIDOR", "Corridor", rect(100, 100, 400, 125), 300],
    ["c2", "C402", "CORRIDOR", "Corridor", rect(100, 125, 125, 275), 150],
    ["c3", "C403", "CORRIDOR", "Corridor", rect(375, 125, 400, 275), 150],
    ["c4", "C404", "CORRIDOR", "Corridor", rect(100, 275, 400, 300), 300],
    ["r1", "401", "PATIENT", "Patient Room", rect(130, 130, 245, 270), 644],
    ["r2", "402", "PATIENT", "Patient Room", rect(250, 130, 370, 270), 672],
    ["st", "490", "STORAGE", "Storage", rect(600, 100, 650, 150), 100]
  ];
  const spaces = shapes.map(([id, num, name, type, pts, sq]) => room(id, num, name, type, pts, sq));
  return {
    data: {
      v7: {
        spaces,
        schedules: [{ id: "s1", num: "101", spaceOrder: ["c1", "c2", "c3", "c4", "r1"], roomTasks: { c1: ["general-cleaning"], c2: ["general-cleaning"], c3: ["general-cleaning"], c4: ["general-cleaning"], r1: ["general-cleaning"] } }]
      },
      plans: [{
        id: "p4", building: "Fairview", floor: "4", w: 1000, h: 600, ratio: 5, source: "ai-plan-read",
        img: drawRoomsPicture(shapes.map((s) => s[4]), 1000, 600, 5),
        rooms: shapes.map((s) => ({ spaceId: s[0], pts: s[4] }))
      }],
      nonSpace: []
    },
    routes: { sanitation: [], policing: [] },
    floorCare: { schedules: [], projects: [] },
    sets: [{
      id: "set4", account: "CC", building: "Fairview", floor: "4", planId: "p4", readMode: true,
      picture: { dataUrl: "data:,", width: 2000, height: 1200, aspect: 2000 / 1200 },
      shapes: shapes.map((s) => ({ id: "sh-" + s[0], pts: s[4].map((p) => ({ x: p.x * 2, y: p.y * 2 })), roomNumber: s[1], roomName: s[2], roomType: s[3], floorType: "", fixtureCount: 0, department: "", knownSqFt: s[5], source: "traced" })),
      spaceIdByShape: Object.fromEntries(shapes.map((s) => ["sh-" + s[0], s[0]])),
      createdAt: NOW, updatedAt: NOW
    } as StudioSet]
  };
}
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const svgOf = (img: string) => atob(img.split(",")[1]);

describe("a floor's corridors, merged into one", () => {
  it("leg after leg goes in — and the last one, which closes the ring around the rooms, goes in too", () => {
    const w = corridorFloor();
    for (const leg of ["c2", "c3"]) expect(mergeRooms(w, "c1", [leg], rules, NOW).ok).toBe(true);
    const res = mergeRooms(w, "c1", ["c4"], rules, NOW);   // until today: "would wrap all the way around another room"
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.wraps).toBe(1);
    expect(res.apart).toBe(false);
    const c = res.keep;
    expect(c.squareFeet).toBe(900);
    expect(c.mergedFrom).toEqual(["c2", "c3", "c4"]);
    expect(w.data.v7.spaces!.map((s) => s.id)).toEqual(["c1", "r1", "r2", "st"]);
    const pts = c.visualPts as P[];
    for (const [x, y] of [[250, 112], [112, 200], [387, 200], [250, 287]]) expect(pointIn(pts, x, y)).toBe(true);
    // the rooms inside are untouched and are NOT under the corridor
    for (const [x, y] of [[190, 200], [310, 200]]) expect(pointIn(pts, x, y)).toBe(false);
    const inside = w.data.v7.spaces!.filter((s) => s.id === "r1" || s.id === "r2");
    expect(inside.map((s) => s.squareFeet)).toEqual([644, 672]);
    expect(inside[0].visualPts).toEqual(rect(130, 130, 245, 270));
    // the schedule: one stop for the corridor, the room still its own stop
    expect(w.data.v7.schedules![0].spaceOrder).toEqual(["c1", "r1"]);
    // the floor map: one outline for the corridor, both rooms still on it
    const plan = w.data.plans[0];
    expect(plan.rooms!.map((r) => r.spaceId)).toEqual(["c1", "r1", "r2", "st"]);
    expect(plan.rooms![0].pts).toEqual(pts);
  });

  it("the picture loses the walls between the legs and gains no line across the corridor", () => {
    const w = corridorFloor();
    for (const leg of ["c2", "c3", "c4"]) mergeRooms(w, "c1", [leg], rules, NOW);
    const svg = svgOf(w.data.plans[0].img as string);
    const walls = svg.split("<path").filter((p) => p.includes('fill="none"'));
    // the corridor's walls are drawn in pieces, never closed across its own floor
    const corridor = walls[0];
    expect(corridor).not.toContain("Z");
    expect(corridor.match(/M/g)!.length).toBeGreaterThanOrEqual(2);  // outer edge, and the edge of the block inside
    // every other room's wall is drawn exactly as it always was
    expect(walls[1]).toContain('d="M130 130 L245 130 L245 270 L130 270 Z"');
    expect(svg).toContain(drawPath(rect(600, 100, 650, 150)));
  });

  it("a room that isn't next to the corridor is refused first — and can be merged anyway", () => {
    const w = corridorFloor();
    const before = JSON.stringify(w);
    const no = mergeRooms(w, "c1", ["st"], rules, NOW);
    expect(no).toEqual({ ok: false, canForce: true, reason: "C401 and 490 don't share a wall on this map, so they can't be drawn as one shape." });
    expect(JSON.stringify(w)).toBe(before);
    const yes = mergeRooms(w, "c1", ["st"], rules, NOW, { force: true });
    expect(yes.ok).toBe(true);
    if (!yes.ok) return;
    expect(yes.apart).toBe(true);
    expect(yes.keep.squareFeet).toBe(400);
    const pts = yes.keep.visualPts as P[];
    expect(pointIn(pts, 250, 112)).toBe(true);    // the corridor leg
    expect(pointIn(pts, 625, 125)).toBe(true);    // the storeroom, where it always was
    expect(pointIn(pts, 500, 112)).toBe(false);   // not what lies between
    expect(w.data.v7.spaces!.some((s) => s.id === "st")).toBe(false);
    // different floors are still not mergeable, forced or not
    const w2 = world();
    const far = mergeRooms(w2, "a", ["d"], rules, NOW, { force: true });
    expect(far.ok).toBe(false);
    expect(!far.ok && far.canForce).toBeFalsy();
  });

  it("a room that had taken rooms in passes them on when it is merged itself", () => {
    const w = corridorFloor();
    mergeRooms(w, "c2", ["c4"], rules, NOW);
    const res = mergeRooms(w, "c1", ["c2"], rules, NOW);
    expect(res.ok && res.keep.mergedFrom).toEqual(["c2", "c4"]);
  });
});

// Josh, 2026-12-09: "the logins for my partner's restriction from using the merge feature … They've
// been trained how to use merge, so they should at least be able to use it." A Scheduler's device
// may not send the floor plans or the Calibration Editor's drawings — only the rooms travel.
describe("a merge made on a Scheduler's device, finished on every other device", () => {
  it("from the rooms alone, the other device's floor map and drawing end up exactly as the first device's", () => {
    const made = corridorFloor();          // the Scheduler's tablet
    const other = corridorFloor();         // the Admin's tablet
    for (const leg of ["c2", "c3", "c4"]) mergeRooms(made, "c1", [leg], rules, NOW);
    // only the rooms arrive
    other.data.v7.spaces = clone(made.data.v7.spaces);
    const res = followMerges(other.data.v7.spaces!, other.data.plans, other.sets);
    expect(res.plansChanged).toBe(true);
    expect(res.setsChanged.map((s) => s.id)).toEqual(["set4"]);
    expect(other.data.plans).toEqual(made.data.plans);
    expect(other.sets[0].shapes).toEqual(made.sets[0].shapes);
    expect(other.sets[0].spaceIdByShape).toEqual(made.sets[0].spaceIdByShape);
    // a second look finds nothing to do, and changes nothing
    const again = JSON.stringify(other);
    expect(followMerges(other.data.v7.spaces!, other.data.plans, other.sets)).toEqual({ plansChanged: false, setsChanged: [] });
    expect(JSON.stringify(other)).toBe(again);
  });

  it("the device that made the merge has nothing left to finish", () => {
    const w = corridorFloor();
    mergeRooms(w, "c1", ["c2"], rules, NOW);
    const before = JSON.stringify(w);
    expect(followMerges(w.data.v7.spaces!, w.data.plans, w.sets).plansChanged).toBe(false);
    expect(JSON.stringify(w)).toBe(before);
  });

  it("a merge that was undone is not done again", () => {
    const made = corridorFloor();
    mergeRooms(made, "c1", ["c2"], rules, NOW);
    const other = corridorFloor();
    // the room is back (undo), though a stale note of the merge lingers
    other.data.v7.spaces!.find((s) => s.id === "c1")!.mergedFrom = ["c2"];
    const before = JSON.stringify(other.data.plans);
    expect(followMerges(other.data.v7.spaces!, other.data.plans, other.sets).plansChanged).toBe(false);
    expect(JSON.stringify(other.data.plans)).toBe(before);
  });

  it("on a device's own storage: read, finished, saved — and never in the way", () => {
    const made = corridorFloor();
    for (const leg of ["c2", "c3", "c4"]) mergeRooms(made, "c1", [leg], rules, NOW);
    const stale = corridorFloor();
    const box = new Map<string, string>([
      ["opsmatrix_v7", JSON.stringify(made.data.v7)],
      ["opsmatrix_v7_plans", JSON.stringify(stale.data.plans)],
      ["opsmatrix_fusion_planstudio", JSON.stringify(stale.sets)]
    ]);
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } };
    expect(followMergesOnDevice(store)).toBe(2);
    expect(JSON.parse(box.get("opsmatrix_v7_plans")!)).toEqual(made.data.plans);
    expect(followMergesOnDevice(store)).toBe(0);
    box.set("opsmatrix_v7", "not json");
    expect(followMergesOnDevice(store)).toBe(0);
    expect(followMergesOnDevice({ getItem: () => null, setItem: () => { throw new Error("full"); } })).toBe(0);
  });
});

function drawPath(pts: P[]): string {
  return 'd="' + pts.map((q, i) => `${i === 0 ? "M" : "L"}${q.x} ${q.y}`).join(" ") + ' Z"';
}

describe("drawRoomsPicture", () => {
  it("draws ordinary rooms exactly as before", () => {
    const svg = svgOf(drawRoomsPicture([rect(0, 0, 10, 10), rect(20, 0, 30, 10)], 100, 50, 5));
    expect(svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50"><rect width="100" height="50" fill="#fcfdfe"/>' +
      '<path d="M0 0 L10 0 L10 10 L0 10 Z" fill="none" stroke="#2b3f4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M20 0 L30 0 L30 10 L20 10 Z" fill="none" stroke="#2b3f4a" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M0 0 L10 0 L10 10 L0 10 Z" fill="#ffffff"/><path d="M20 0 L30 0 L30 10 L20 10 Z" fill="#ffffff"/></svg>');
  });
});
