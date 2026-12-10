// Josh, 2026-12-10: "it'll break up the room into a grid … I can click the grid and that will
// merge … an L-shape … a little corridor in the middle … select the tiles in the grid to make new
// rooms … enter the measurements" — and "undo feature for merging or unmerge and have it remember".
import { describe, it, expect } from "vitest";
import {
  splitGrid, tileGroups, tilesOutline, planSplit, applySplit, nextRoomNumber, defaultAcross, ringArea,
  type SplitGrid, type SplitPick
} from "./splitRoom";
import { mergeRooms, unmergeRoom, mergeMemory, cantUnmerge, followMerges, type MergeStores } from "./mergeRooms";
import { syncPlansToRooms, followRoomsOnDevice, reshapedIds } from "./planFollow";
import { guardMainStore } from "./roleGuard";
import { readLog, keepHistory, summary, cantUndo, type LoggedStore } from "./history";
import { undoEntry } from "./historyUndo";
import { pointIn, type ClassicData, type ClassicPlan, type ClassicSpace } from "./classicStore";
import { defaultRules } from "./rules";
import { drawRoomsPicture } from "../bridge/aiPlanImport";

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const rules = defaultRules();
const NOW = "2026-12-10T15:00:00.000Z";
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const ids = (g: SplitGrid, keep: (r: number, c: number) => boolean) => g.tiles.filter((t) => keep(t.r, t.c)).map((t) => t.id);
const close = (a: number, b: number, tol = 0.01) => Math.abs(a - b) <= tol;

describe("the room as squares", () => {
  it("covers a box exactly: every square inside, the areas adding up", () => {
    const g = splitGrid(rect(100, 100, 340, 220), 24); // 240 × 120
    expect([g.cols, g.rows]).toEqual([24, 12]);
    expect(g.tiles).toHaveLength(288);
    expect(g.exact).toBe(true);
    expect(close(g.tiles.reduce((a, t) => a + t.area, 0), 240 * 120)).toBe(true);
    expect(g.cellW).toBeCloseTo(10);
  });
  it("follows an L: no square where the room isn't, and a grid line through its inside corner", () => {
    // 100 × 100 with the top-right 37 × 41 missing — the corner is off any even grid
    const L: P[] = [{ x: 0, y: 0 }, { x: 63, y: 0 }, { x: 63, y: 41 }, { x: 100, y: 41 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
    const g = splitGrid(L, 10);
    expect(g.exact).toBe(true);
    expect(close(g.tiles.reduce((a, t) => a + t.area, 0), ringArea(L))).toBe(true);
    for (const t of g.tiles) expect(pointIn(L, t.mid.x, t.mid.y)).toBe(true);
    // all the squares together give the room's own outline back, corner for corner
    const back = tilesOutline(g.tiles)!;
    expect(back).toHaveLength(6);
    expect(close(ringArea(back), ringArea(L))).toBe(true);
    for (const p of L) expect(back.some((q) => close(q.x, p.x) && close(q.y, p.y))).toBe(true);
  });
  it("turns with a room drawn at an angle, so the squares run along its walls", () => {
    const a = (30 * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    const turned = rect(0, 0, 120, 60).map((p) => ({ x: 200 + p.x * cos - p.y * sin, y: 200 + p.x * sin + p.y * cos }));
    const g = splitGrid(turned, 12);
    expect(g.exact).toBe(true);
    expect(g.tiles).toHaveLength(12 * 6);
    expect(close(g.tiles.reduce((s, t) => s + t.area, 0), 120 * 60, 0.5)).toBe(true);
    const back = tilesOutline(g.tiles)!;
    expect(back).toHaveLength(4);
    for (const p of turned) expect(back.some((q) => close(q.x, p.x) && close(q.y, p.y))).toBe(true);
  });
  it("trims the squares along a slanted wall instead of leaving it out", () => {
    const tri: P[] = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 80 }];
    const g = splitGrid(tri, 10);
    expect(g.exact).toBe(false);
    expect(close(g.tiles.reduce((s, t) => s + t.area, 0), 4000, 1)).toBe(true);
    const back = tilesOutline(g.tiles, g.clip)!;
    expect(back).toHaveLength(3);
    expect(close(ringArea(back), 4000, 0.01)).toBe(true);
    // the bottom half of it: a piece with the slanted wall still on it
    const low = tilesOutline(g.tiles.filter((t) => t.mid.y > 40), g.clip);
    expect(low && low.length).toBeGreaterThanOrEqual(3);
    // no sliver is left for someone to miss: every square is big enough to tap
    for (const t of g.tiles) expect(t.area).toBeGreaterThan(g.cellW * g.cellH * 0.25);
  });
  it("starts at about 2 ft a square when the room's size is known, 24 across when it isn't", () => {
    expect(defaultAcross(rect(0, 0, 120, 100), 12 * 10)).toBe(6);    // a 12 × 10 ft office
    expect(defaultAcross(rect(0, 0, 500, 300), 50 * 30)).toBe(24);   // a 50 × 30 ft room
    expect(defaultAcross(rect(0, 0, 500, 300), 0)).toBe(24);
    expect(defaultAcross(rect(0, 0, 3000, 50), 300 * 5)).toBe(48);   // a long corridor: never finer than 48 to begin with
  });
  it("knows which squares touch", () => {
    const g = splitGrid(rect(0, 0, 40, 40), 4);
    expect(tileGroups(g.tiles)).toHaveLength(1);
    expect(tileGroups(g.tiles.filter((t) => t.c !== 1))).toHaveLength(2);            // a column taken out
    expect(tileGroups(g.tiles.filter((t) => t.id === "0:0" || t.id === "1:1"))).toHaveLength(2); // corner to corner is not touching
  });
});

describe("squares into rooms", () => {
  const room = { roomNumber: "501", roomName: "OPEN OFFICE", squareFeet: 600 };
  const g = splitGrid(rect(0, 0, 300, 200), 6); // 6 × 4 squares of 50

  it("an L along two walls: the new room is the L, the room keeps the rest, the sizes add up", () => {
    const L = ids(g, (r, c) => r === 0 || c === 0); // top row and left column: 6 + 3 = 9 squares
    const plan = planSplit(room, g, [{ tileIds: L, roomNumber: "501A" }]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const [stays, made] = plan.pieces;
    expect(stays).toMatchObject({ kind: "stays", roomNumber: "501", squareFeet: 600 - 225 });
    expect(made).toMatchObject({ kind: "new", roomNumber: "501A", roomName: "OPEN OFFICE", squareFeet: 225 });
    expect(made.pts).toHaveLength(6);
    expect(close(ringArea(made.pts), 9 * 2500)).toBe(true);
    expect(close(ringArea(stays.pts), 15 * 2500)).toBe(true);
  });
  it("a corridor through the middle: the room is left in two pieces, so the smaller becomes a room too", () => {
    const corridor = ids(g, (_r, c) => c === 2); // the third column, wall to wall
    const plan = planSplit(room, g, [{ tileIds: corridor, roomNumber: "501C", roomName: "CORRIDOR" }], ["501A"]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.pieces.map((p) => [p.kind, p.roomNumber, p.squareFeet, !!p.auto])).toEqual([
      ["stays", "501", 300, false],      // the three columns right of it
      ["new", "501C", 100, false],
      ["new", "501B", 200, true]         // 501A is taken; the two columns left of it
    ]);
    expect(plan.pieces[1].roomName).toBe("CORRIDOR");
  });
  it("a room in the middle: what is left goes all the way around it, as one outline with a hole", () => {
    const mid = ids(g, (r, c) => (r === 1 || r === 2) && (c === 2 || c === 3));
    const plan = planSplit(room, g, [{ tileIds: mid, roomNumber: "501A" }]);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    const stays = plan.pieces[0];
    expect(close(ringArea(stays.pts), 20 * 2500)).toBe(true); // the hole is not counted
    expect(stays.pts.some((p, i) => stays.pts.findIndex((q) => q.x === p.x && q.y === p.y) !== i)).toBe(true); // comes back along a cut
    expect(pointIn(plan.pieces[1].pts, 150, 100)).toBe(true);
  });
  it("uses the square feet that were typed, and gives the room what remains", () => {
    const plan = planSplit(room, g, [{ tileIds: ids(g, (r, c) => r === 0 && c < 2), roomNumber: "501A", squareFeet: 80 }]);
    expect(plan.ok && plan.pieces.map((p) => p.squareFeet)).toEqual([520, 80]);
  });
  it("several rooms at once", () => {
    const picks: SplitPick[] = [
      { tileIds: ids(g, (r, c) => r < 2 && c < 2), roomNumber: "501A" },
      { tileIds: ids(g, (r, c) => r < 2 && c >= 4), roomNumber: "501B" },
      { tileIds: ids(g, (r, c) => r >= 2 && c >= 3), roomNumber: "501C" }
    ];
    const plan = planSplit(room, g, picks);
    expect(plan.ok && plan.pieces.map((p) => p.squareFeet)).toEqual([250, 100, 100, 150]);
  });
  it("refuses squares that don't touch, a square used twice, and taking every square", () => {
    const apart = planSplit(room, g, [{ tileIds: ["0:0", "3:5"], roomNumber: "501A" }]);
    expect(apart).toEqual({ ok: false, reason: "The squares picked for Room 501A aren't all touching — a room has to be one piece." });
    const twice = planSplit(room, g, [{ tileIds: ["0:0"], roomNumber: "A" }, { tileIds: ["0:0", "0:1"], roomNumber: "B" }]);
    expect(twice.ok).toBe(false);
    const all = planSplit(room, g, [{ tileIds: g.tiles.map((t) => t.id), roomNumber: "501A" }]);
    expect(all).toEqual({ ok: false, reason: "Leave at least one square for Room 501 — it keeps whatever isn't picked." });
    expect(planSplit(room, g, [])).toEqual({ ok: false, reason: "Pick the squares for a new room first." });
  });
  it("numbers the next room after the ones in use — and never with an I or an O", () => {
    expect(nextRoomNumber("501", [])).toBe("501A");
    expect(nextRoomNumber("501", ["501a", "501B"])).toBe("501C");
    expect(nextRoomNumber("501", "ABCDEFGH".split("").map((l) => "501" + l))).toBe("501J");
    expect(nextRoomNumber("", ["x"])).toBe("");
  });
});

// one floor: 501 (30 × 20 ft at 10 px/ft) on schedule s1 with its base clean, on s2 for an extra task
function world(): ClassicData {
  const room = (id: string, num: string, pts: P[], extra: Partial<ClassicSpace> = {}): ClassicSpace => ({
    id, roomNumber: num, roomName: "OPEN OFFICE", building: "Fairview", floor: "5", department: "5 North",
    roomType: "Office", floorType: "Carpet", squareFeet: 600, fixtureCount: 2, priority: "Medium",
    spaceTasks: ["high-dusting"], notes: "badge needed", visualPlanId: "p5", visualW: 1000, visualH: 600, visualPts: pts,
    assignedScheduleId: "s1", ...extra
  });
  return {
    v7: {
      spaces: [room("a", "501", rect(100, 100, 400, 300)), room("b", "502", rect(400, 100, 500, 300), { squareFeet: 200, roomName: "STORAGE", roomType: "Storage" })],
      schedules: [
        { id: "s1", num: "101", name: "East", spaceOrder: ["a", "b"], roomTasks: { a: ["general-cleaning", "high-dusting"], b: ["general-cleaning"] } },
        { id: "s2", num: "102", name: "Extras", spaceOrder: ["a"], roomTasks: { a: ["high-dusting"] } },
        { id: "s3", num: "103", name: "Porter", spaceOrder: ["a"], roomTasks: { a: ["trash-pull"] }, routeOnly: true }
      ],
      employees: []
    },
    plans: [{
      id: "p5", building: "Fairview", floor: "5", w: 1000, h: 600, ratio: 10, source: "ai-plan-read",
      img: drawRoomsPicture([rect(100, 100, 400, 300), rect(400, 100, 500, 300)], 1000, 600, 10),
      rooms: [{ spaceId: "a", pts: rect(100, 100, 400, 300) }, { spaceId: "b", pts: rect(400, 100, 500, 300) }]
    }],
    nonSpace: []
  } as unknown as ClassicData;
}
const cut = (d: ClassicData, picks: (g: SplitGrid) => SplitPick[]) => {
  const room = d.v7.spaces!.find((s) => s.id === "a")!;
  const g = splitGrid(room.visualPts as P[], 6);
  const plan = planSplit(room, g, picks(g), d.v7.spaces!.map((s) => String(s.roomNumber)));
  if (!plan.ok) throw new Error(plan.reason);
  return applySplit(d, "a", plan.pieces, rules, NOW);
};

describe("splitting a room in the data", () => {
  it("the room keeps its number and shrinks; the new room sits right after it with the same details", () => {
    const d = world();
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A", squareFeet: null }]);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(d.v7.spaces!.map((s) => s.roomNumber)).toEqual(["501", "501A", "502"]);
    const [a, n] = d.v7.spaces!;
    expect(a).toMatchObject({ id: "a", squareFeet: 400, fixtureCount: 2, notes: "badge needed", reshapedAt: NOW });
    expect(a.visualPts).toHaveLength(4);
    expect(a.visualPts).toEqual(expect.arrayContaining(rect(100, 100, 300, 300)));
    expect(n).toMatchObject({
      roomNumber: "501A", roomName: "OPEN OFFICE", squareFeet: 200, fixtureCount: 0, building: "Fairview", floor: "5",
      department: "5 North", roomType: "Office", floorType: "Carpet", priority: "Medium", spaceTasks: ["high-dusting"],
      visualPlanId: "p5", splitFrom: "a", reshapedAt: NOW
    });
    expect(n.notes).toBeUndefined();
    expect(n.id).not.toBe("a");
    expect(close(ringArea(n.visualPts as P[]), 100 * 200)).toBe(true);
    expect(Number(n.estimatedCleaningMinutes)).toBeGreaterThan(0);
    expect(Number(a.estimatedCleaningMinutes)).toBeLessThan(Number(world().v7.spaces![0].estimatedCleaningMinutes ?? Infinity) || Infinity);
  });
  it("the new rooms go on the same schedules, right after the room, doing the same tasks — engine-built schedules are left alone", () => {
    const d = world();
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    if (!res.ok) throw new Error();
    const id = res.made[0].id;
    const [s1, s2, s3] = d.v7.schedules!;
    expect(s1.spaceOrder).toEqual(["a", id, "b"]);
    expect(s1.roomTasks![id]).toEqual(["general-cleaning", "high-dusting"]);
    expect(s2.spaceOrder).toEqual(["a", id]);
    expect(s2.roomTasks![id]).toEqual(["high-dusting"]);
    expect(s3.spaceOrder).toEqual(["a"]);
    expect(res.made[0].assignedScheduleId).toBe("s1");
  });
  it("a corridor through the middle makes three rooms", () => {
    const d = world();
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c === 2), roomNumber: "501C", roomName: "CORRIDOR" }]);
    if (!res.ok) throw new Error();
    expect(d.v7.spaces!.map((s) => [s.roomNumber, s.roomName, s.squareFeet])).toEqual([
      ["501", "OPEN OFFICE", 300], ["501C", "CORRIDOR", 100], ["501A", "OPEN OFFICE", 200], ["502", "STORAGE", 200]
    ]);
  });
  it("deletes nothing, so a Scheduler's device may send it", () => {
    const d = world();
    const base = JSON.stringify(d.v7);
    cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    expect(guardMainStore(JSON.stringify(d.v7), base).fixed).toEqual([]);
  });
  it("↶ Undo the split on a Scheduler's tablet: the new rooms may go — and every other device lets go of their outlines", () => {
    const whole = world();
    const d = copy(whole);
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    if (!res.ok) throw new Error();
    // the split has been sent; now it is taken back
    const back = copy(whole);
    back.v7.spaces![0].reshapedAt = "2026-12-10T15:05:00.000Z";
    expect(guardMainStore(JSON.stringify(back.v7), JSON.stringify(d.v7)).fixed).toEqual([]);
    // …but a room that was NOT made by a split may still not disappear from that login
    const cheat = copy(back);
    cheat.v7.spaces = cheat.v7.spaces!.filter((s) => s.id !== "b");
    expect(guardMainStore(JSON.stringify(cheat.v7), JSON.stringify(d.v7)).fixed).toEqual(["1 deleted room was put back"]);
    // …nor a split-made room whose own room is gone too
    const both = copy(back);
    both.v7.spaces = both.v7.spaces!.filter((s) => s.id !== "a");
    expect(guardMainStore(JSON.stringify(both.v7), JSON.stringify(d.v7)).fixed).toEqual(["2 deleted rooms were put back"]);
    // another device: it had followed the split onto its floor map; now it follows the undo
    const plans = copy(whole.plans);
    syncPlansToRooms(plans, d.v7.spaces!, reshapedIds(d.v7.spaces!));
    expect(plans[0].rooms).toHaveLength(3);
    const mem = new Map<string, string>([["opsmatrix_v7", JSON.stringify(back.v7)], ["opsmatrix_v7_plans", JSON.stringify(plans)]]);
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    expect(followRoomsOnDevice(store)).toBe(1);
    const rooms = (JSON.parse(mem.get("opsmatrix_v7_plans")!) as ClassicPlan[])[0].rooms as { spaceId: string; pts: P[] }[];
    expect(rooms.map((r) => [r.spaceId, ringArea(r.pts)])).toEqual([["a", 60000], ["b", 20000]]);
  });
  it("the floor map follows: the room's outline is updated, the new room's is added, the picture is drawn again", () => {
    const d = world();
    const before = d.plans[0].img;
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    if (!res.ok) throw new Error();
    expect(syncPlansToRooms(d.plans, d.v7.spaces!, ["a", res.made[0].id])).toBe(true);
    const rooms = d.plans[0].rooms as { spaceId: string; pts: P[]; by?: string }[];
    expect(rooms.map((r) => [r.spaceId, r.by])).toEqual([["a", undefined], ["b", undefined], [res.made[0].id, "rooms"]]);
    expect(rooms[0].pts).toEqual(d.v7.spaces![0].visualPts);
    expect(d.plans[0].img).not.toBe(before);
    expect(syncPlansToRooms(d.plans, d.v7.spaces!, ["a", res.made[0].id])).toBe(false); // nothing left to do
  });
  it("a split made on a Scheduler's tablet is finished on every other device from the rooms alone", () => {
    const d = world();
    const plansBefore = copy(d.plans);
    cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    expect(reshapedIds(d.v7.spaces!)).toHaveLength(2);
    const mem = new Map<string, string>([["opsmatrix_v7", JSON.stringify(d.v7)], ["opsmatrix_v7_plans", JSON.stringify(plansBefore)]]);
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } };
    expect(followRoomsOnDevice(store)).toBe(1);
    expect((JSON.parse(mem.get("opsmatrix_v7_plans")!) as ClassicPlan[])[0].rooms).toHaveLength(3);
    expect(followRoomsOnDevice(store)).toBe(0);
  });
  it("is one entry in the History log, and undoing it there puts the room back whole", () => {
    const before = world();
    const d = copy(before);
    const res = cut(d, (g) => [{ tileIds: ids(g, (_r, c) => c >= 4), roomNumber: "501A" }]);
    if (!res.ok) throw new Error();
    keepHistory(before.v7 as LoggedStore, d.v7 as LoggedStore, { note: "Split Room 501 into 2 rooms", now: new Date(NOW) });
    const entry = readLog(d.v7 as LoggedStore)[0];
    expect(summary(entry)).toBe("Room 501A added · Room 501 — Square feet: 600 → 400; Shape on the map: shape → shape · Schedule 101 East — 1 room put on · and 1 more");
    expect(cantUndo(entry)).toBe("");
    undoEntry(d, entry, rules);
    expect(d.v7.spaces!.map((s) => s.id)).toEqual(["a", "b"]);
    expect(d.v7.spaces![0]).toMatchObject({ squareFeet: 600, visualPts: rect(100, 100, 400, 300) });
    expect(d.v7.schedules![0].spaceOrder).toEqual(["a", "b"]);
    // …and the floor map lets go of the outline it was given for the room that is gone
    syncPlansToRooms(d.plans, d.v7.spaces!, ["a", res.made[0].id]); // nothing was added to this copy's plan
    const plan = copy(before.plans);
    syncPlansToRooms(plan, [...before.v7.spaces!, res.made[0]], ["a", res.made[0].id]);
    expect(plan[0].rooms).toHaveLength(3);
    syncPlansToRooms(plan, d.v7.spaces!, ["a", res.made[0].id]);
    expect((plan[0].rooms as { spaceId: string }[]).map((r) => r.spaceId)).toEqual(["a", "b"]);
  });
});

describe("⤺ Unmerge — a merge remembers the rooms it was made from", () => {
  const stores = (d: ClassicData): MergeStores => ({ data: d, routes: { sanitation: [], policing: [] } as never, floorCare: { schedules: [], projects: [] } as never, sets: [] });
  const merged = () => {
    const d = world();
    const res = mergeRooms(stores(d), "a", ["b"], rules, NOW);
    if (!res.ok) throw new Error(res.reason);
    return d;
  };

  it("the merged room carries each room as it was, itself first", () => {
    const d = merged();
    const keep = d.v7.spaces![0];
    expect(d.v7.spaces).toHaveLength(1);
    expect(keep.squareFeet).toBe(800);
    expect(mergeMemory(keep).map((p) => [p.id, p.roomNumber, p.squareFeet])).toEqual([["a", "501", 600], ["b", "502", 200]]);
    expect(mergeMemory(keep)[0].mergeParts).toBeUndefined();
  });
  it("brings every room back exactly as it was — shape, size, type, name — on the schedules the merged room is on now", () => {
    const before = world();
    const d = merged();
    d.v7.spaces![0].roomType = "Conference Room"; // changed on the merged room since: not kept
    const res = unmergeRoom(d, "a", rules, "2026-12-11T09:00:00.000Z");
    expect(res.ok).toBe(true);
    const [a, b] = d.v7.spaces!;
    for (const [now, was] of [[a, before.v7.spaces![0]], [b, before.v7.spaces![1]]] as const) {
      expect(now).toMatchObject({
        id: was.id, roomNumber: was.roomNumber, roomName: was.roomName, roomType: was.roomType, squareFeet: was.squareFeet,
        fixtureCount: was.fixtureCount, visualPts: was.visualPts, department: was.department
      });
      expect(now.mergeParts).toBeUndefined();
      expect(now.reshapedAt).toBe("2026-12-11T09:00:00.000Z");
    }
    expect(a.mergedFrom ?? []).toEqual([]);
    expect(d.v7.schedules![0].spaceOrder).toEqual(["a", "b"]);
    expect(d.v7.schedules![0].roomTasks!.b).toContain("general-cleaning");
    expect(d.v7.schedules![1].spaceOrder).toEqual(["a", "b"]);
  });
  it("three rooms merged one after another all come back in one go", () => {
    const d = world();
    d.v7.spaces!.push({ ...copy(d.v7.spaces![1]), id: "c", roomNumber: "503", visualPts: rect(500, 100, 600, 300) });
    expect(mergeRooms(stores(d), "a", ["b"], rules, NOW).ok).toBe(true);
    expect(mergeRooms(stores(d), "a", ["c"], rules, NOW).ok).toBe(true);
    expect(mergeMemory(d.v7.spaces![0]).map((p) => p.roomNumber)).toEqual(["501", "502", "503"]);
    const res = unmergeRoom(d, "a", rules);
    expect(res.ok && res.rooms.map((r) => r.roomNumber)).toEqual(["501", "502", "503"]);
    expect(d.v7.spaces!.map((s) => s.squareFeet)).toEqual([600, 200, 200]);
  });
  it("says why when it can't: never merged, merged before merges were remembered, or already back", () => {
    const d = world();
    expect(cantUnmerge(d.v7.spaces!, d.v7.spaces![0])).toBe("501 wasn't made by merging rooms.");
    d.v7.spaces![0].mergedFrom = ["zz"];
    expect(cantUnmerge(d.v7.spaces!, d.v7.spaces![0])).toMatch(/before the app kept a memory of merges.*▦ Split/);
    expect(unmergeRoom(d, "a", rules).ok).toBe(false);
    const m = merged();
    m.v7.spaces!.push({ ...copy(world().v7.spaces![1]) });
    expect(cantUnmerge(m.v7.spaces!, m.v7.spaces![0])).toBe("502 is already a room of its own again.");
  });
  it("deletes nothing, so a Scheduler's device may send it — and the other devices don't merge the rooms again", () => {
    const d = merged();
    const base = JSON.stringify(d.v7);
    const plans = copy(d.plans);
    unmergeRoom(d, "a", rules);
    expect(guardMainStore(JSON.stringify(d.v7), base).fixed).toEqual([]);
    expect(followMerges(d.v7.spaces!, plans, []).plansChanged).toBe(false);
    expect(syncPlansToRooms(plans, d.v7.spaces!, reshapedIds(d.v7.spaces!))).toBe(true);
    expect((plans[0].rooms as { spaceId: string; pts: P[] }[]).map((r) => [r.spaceId, ringArea(r.pts)])).toEqual([["a", 60000], ["b", 20000]]);
  });
  it("splitting a merged room lets go of the memory — its old shapes no longer add up to it", () => {
    const d = merged();
    const room = d.v7.spaces![0];
    const g = splitGrid(room.visualPts as P[], 8);
    const plan = planSplit(room, g, [{ tileIds: ids(g, (_r, c) => c === 0), roomNumber: "501A" }]);
    if (!plan.ok) throw new Error(plan.reason);
    applySplit(d, "a", plan.pieces, rules, NOW);
    expect(mergeMemory(d.v7.spaces![0])).toEqual([]);
  });
});
