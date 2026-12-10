// Josh, 2026-12-10: "some sort of marking or accurate listing of the location that an agent would
// be able to tell where something is … merge corridors on one side versus the other side and not
// the middle lobby … where the corridor is and where it should stop".
import { describe, it, expect } from "vitest";
import {
  floorGrid, roomSquares, squaresText, squareName, columnLetter, neighbours, pixelsPerFoot, whereOf, shapesKey, squaresOrder
} from "./whereOnFloor";
import type { ClassicSpace } from "./classicStore";

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

// A floor 1000 × 600 px at 10 px/ft (100 × 60 ft): a corridor along the middle in three pieces —
// west, the lobby, east — with rooms above and below, drawn the CAD way (a 6-inch wall between).
const W = 5; // the wall, in px
const floor = {
  westCorr: rect(0, 270, 395, 330),
  lobby: rect(400, 200, 600, 400),
  eastCorr: rect(605, 270, 1000, 330),
  n1: rect(0, 0, 195, 265), n2: rect(200, 0, 395, 265),
  n3: rect(400, 0, 600, 195),
  n4: rect(605, 0, 800, 265), n5: rect(805, 0, 1000, 265),
  s1: rect(0, 335, 395, 600), s2: rect(400, 405, 600, 600), s3: rect(605, 335, 1000, 600)
};
const rooms = Object.entries(floor).map(([id, pts]) => ({ id, pts }));

describe("the floor ruled like a street map", () => {
  const g = floorGrid(Object.values(floor))!;
  it("ten squares along the longer side, letters across and numbers down", () => {
    expect(g).toMatchObject({ x0: 0, y0: 0, cell: 100, cols: 10, rows: 6 });
    expect(squareName(0, 0)).toBe("A1");
    expect(squareName(9, 5)).toBe("J6");
    expect([columnLetter(25), columnLetter(26), columnLetter(27)]).toEqual(["Z", "AA", "AB"]);
    expect(floorGrid([])).toBeNull();
  });
  it("a room is the block of squares it fills", () => {
    expect(squaresText(roomSquares(floor.n1, g))).toBe("A1–B3");
    expect(squaresText(roomSquares(floor.lobby, g))).toBe("E3–F4");
    expect(squaresText(roomSquares(rect(310, 110, 390, 190), g))).toBe("D2");
  });
  it("a corridor — too thin to fill a square — is the run of squares it passes through", () => {
    expect(squaresText(roomSquares(floor.westCorr, g))).toBe("A3–D4"); // it straddles the line between rows 3 and 4
    expect(squaresText(roomSquares(rect(0, 210, 395, 270), g))).toBe("A3–D3");
    expect(squaresText(roomSquares(rect(605, 210, 1000, 270), g))).toBe("G3–J3");
    expect(squaresText(roomSquares(rect(450, 0, 480, 600), g))).toBe("E1–E6");
  });
  it("a room that only pokes over a line is not in the next square", () => {
    expect(squaresText(roomSquares(rect(110, 110, 205, 190), g))).toBe("B2");
  });
  it("an L is said as its two runs; a loop around a block as its sides", () => {
    const L: P[] = [{ x: 0, y: 210 }, { x: 600, y: 210 }, { x: 600, y: 600 }, { x: 540, y: 600 }, { x: 540, y: 270 }, { x: 0, y: 270 }];
    expect(squaresText(roomSquares(L, g))).toBe("A3–F3, F4–F6");
    expect(squaresText([[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [0, 2], [1, 2], [2, 2]])).toBe("A1–C1, A2, C2, A3–C3");
    expect(squaresText([[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [1, 1], [3, 1], [5, 1]])).toBe("A1, C1, E1, G1, I1, B2…");
    expect(squaresText([])).toBe("");
  });
  it("a tiny room is the square its middle is in; rooms sort in reading order", () => {
    expect(squaresText(roomSquares(rect(901, 501, 905, 505), g))).toBe("J6");
    expect(squaresOrder(roomSquares(floor.n1, g))).toBeLessThan(squaresOrder(roomSquares(floor.n5, g)));
    expect(squaresOrder(roomSquares(floor.n5, g))).toBeLessThan(squaresOrder(roomSquares(floor.s1, g)));
  });
});

describe("the rooms next to a room", () => {
  const near = neighbours(rooms, 10);
  it("the west corridor is next to the lobby and its own rooms — not the east corridor", () => {
    expect(near.get("westCorr")!.sort()).toEqual(["lobby", "n1", "n2", "s1"]);
    expect(near.get("eastCorr")!.sort()).toEqual(["lobby", "n4", "n5", "s3"]);
    expect(near.get("lobby")!.sort()).toEqual(["eastCorr", "n2", "n3", "n4", "s1", "s2", "s3", "westCorr"]);
  });
  it("rooms that meet only at a corner are not next to each other", () => {
    expect(near.get("n1")).not.toContain("lobby");
    const two = neighbours([{ id: "a", pts: rect(0, 0, 100, 100) }, { id: "b", pts: rect(100, 100, 200, 200) }], 10);
    expect(two.get("a")).toEqual([]);
  });
  it("across a wall, yes; across a corridor's width, no", () => {
    const t = (gapPx: number) => neighbours([{ id: "a", pts: rect(0, 0, 100, 100) }, { id: "b", pts: rect(100 + gapPx, 0, 200 + gapPx, 100) }], 10).get("a");
    expect(t(0)).toEqual(["b"]);     // an edge shared
    expect(t(W)).toEqual(["b"]);     // a 6-inch wall
    expect(t(20)).toEqual(["b"]);    // a 2 ft wall
    expect(t(30)).toEqual([]);       // 3 ft: something is between them
    expect(t(-3)).toEqual(["b"]);    // drawn overlapping a little
  });
  it("works on a floor drawn at an angle, and without a scale", () => {
    const a = (25 * Math.PI) / 180, turn = (p: P) => ({ x: p.x * Math.cos(a) - p.y * Math.sin(a), y: p.x * Math.sin(a) + p.y * Math.cos(a) });
    const turned = rooms.map((r) => ({ id: r.id, pts: r.pts.map(turn) }));
    expect(neighbours(turned, 10).get("westCorr")!.sort()).toEqual(["lobby", "n1", "n2", "s1"]);
    expect(neighbours(rooms, 0).get("westCorr")!.sort()).toEqual(["lobby", "n1", "n2", "s1"]);
  });
  it("reads the scale from the rooms when the floor map doesn't say", () => {
    expect(pixelsPerFoot([{ pts: rect(0, 0, 100, 100), squareFeet: 100 }], 0)).toBeCloseTo(10);
    expect(pixelsPerFoot([{ pts: rect(0, 0, 100, 100), squareFeet: 100 }], 7)).toBe(7);
    expect(pixelsPerFoot([{ pts: rect(0, 0, 100, 100) }], undefined)).toBe(0);
  });
});

describe("a whole workspace", () => {
  const sp = (id: string, pts: P[] | undefined, plan = "p1", extra: Partial<ClassicSpace> = {}): ClassicSpace =>
    ({ id, roomNumber: id, visualPlanId: plan, visualPts: pts, squareFeet: 100, ...extra }) as ClassicSpace;
  const spaces = [
    ...Object.entries(floor).map(([id, pts]) => sp(id, pts)),
    sp("other-floor", rect(0, 0, 50, 50), "p2"), sp("no-shape", undefined)
  ];
  it("each floor map has its own ruling; a room with no shape has no place", () => {
    const { rooms: where, grids } = whereOf(spaces, [{ id: "p1", ratio: 10 }]);
    expect([...grids.keys()].sort()).toEqual(["p1", "p2"]);
    expect(where.get("westCorr")).toMatchObject({ square: "A3–D4", nextTo: ["lobby", "n1", "n2", "s1"] });
    expect(where.get("other-floor")).toMatchObject({ square: "A1–J10", nextTo: [] }); // alone on its map, it IS the floor
    expect(where.has("no-shape")).toBe(false);
  });
  it("is worked out again only when a shape changes", () => {
    const before = shapesKey(spaces);
    const renamed = spaces.map((s) => (s.id === "n1" ? { ...s, roomName: "NEW NAME", roomType: "Office" } : s));
    expect(shapesKey(renamed)).toBe(before);
    const moved = spaces.map((s) => (s.id === "n1" ? { ...s, visualPts: rect(0, 0, 190, 265) } : s));
    expect(shapesKey(moved)).not.toBe(before);
  });
});
