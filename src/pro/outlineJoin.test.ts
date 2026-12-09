import { describe, expect, it } from "vitest";
import { joinOutlines, stitchOutlines } from "./outlineJoin";
import { rectifyForDisplay, centroidOf, pathFrom, outlineParts } from "./classicStore";
import { pointIn } from "./classicStore";

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const area = (pts: P[]) => {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return Math.abs(a / 2);
};
const sorted = (pts: P[]) => pts.map((p) => `${p.x},${p.y}`).sort();
const joined = (r: ReturnType<typeof joinOutlines>) => {
  if (!("pts" in r)) throw new Error("refused: " + r.refused);
  return r.pts;
};

describe("joinOutlines — rooms right next to each other become one outline", () => {
  it("two rooms sharing an edge: one rectangle, corners exact", () => {
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10, 0, 20, 10)], { unitsPerFt: 1 }));
    expect(sorted(pts)).toEqual(sorted(rect(0, 0, 20, 10)));
  });

  it("two CAD rooms a wall apart: the wall between them is filled, the outside stays true", () => {
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 0, 20.5, 10)], { unitsPerFt: 1 }));
    expect(sorted(pts)).toEqual(sorted(rect(0, 0, 20.5, 10)));
    expect(area(pts)).toBeCloseTo(205, 5);
  });

  it("rooms stacked a wall apart, in plan pixels (4.7 px per foot)", () => {
    const s = 4.7;
    const a = rect(100, 100, 100 + 12 * s, 100 + 10 * s);
    const b = rect(100, 100 + 10.4 * s, 100 + 12 * s, 100 + 20.4 * s);
    const pts = joined(joinOutlines([a, b], { unitsPerFt: s }));
    expect(pts).toHaveLength(4);
    expect(area(pts)).toBeCloseTo(12 * 20.4 * s * s, 0);
  });

  it("offset neighbours: the wall is filled only where they face each other", () => {
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 4, 16, 20)], { unitsPerFt: 1 }));
    expect(pointIn(pts, 5, 5)).toBe(true);
    expect(pointIn(pts, 13, 15)).toBe(true);
    expect(pointIn(pts, 10.25, 7)).toBe(true); // the wall between them
    expect(pointIn(pts, 13, 1)).toBe(false);   // never floor that isn't there
    expect(pointIn(pts, 5, 15)).toBe(false);
    expect(area(pts)).toBeCloseTo(100 + 5.5 * 16 + 0.5 * 6, 0);
  });

  it("an L of three corridor pieces", () => {
    const pts = joined(joinOutlines([rect(0, 0, 30, 6), rect(30.4, 0, 36, 6), rect(30.4, 6.4, 36, 40)], { unitsPerFt: 1 }));
    expect(pointIn(pts, 33, 3)).toBe(true);
    expect(pointIn(pts, 33, 30)).toBe(true);
    expect(pointIn(pts, 15, 3)).toBe(true);
    expect(pointIn(pts, 15, 20)).toBe(false);
  });

  it("refuses rooms that aren't next to each other", () => {
    expect(joinOutlines([rect(0, 0, 10, 10), rect(16, 0, 26, 10)], { unitsPerFt: 1 })).toEqual({ refused: "apart" });
    // touching only at a corner is not sharing a wall
    expect(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 10.5, 20, 20)], { unitsPerFt: 1 })).toEqual({ refused: "apart" });
  });

  it("refuses when another room sits between them", () => {
    const closet = rect(10.2, 0, 11.2, 10);
    expect(joinOutlines([rect(0, 0, 10, 10), rect(11.4, 0, 20, 10)], { unitsPerFt: 1, others: [closet] }))
      .toEqual({ refused: "between" });
  });

  it("a neighbour's outline overlapping the wall a little doesn't stop the join", () => {
    // a wall-thin strip drawn down the wall line, far longer than the wall these rooms share
    const strip = rect(10.1, -20, 10.4, 30);
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 0, 20.5, 10)], { unitsPerFt: 1, others: [strip] }));
    expect(sorted(pts)).toEqual(sorted(rect(0, 0, 20.5, 10)));
  });

  it("a closet in the wall at one end stays out: the rooms join along the rest of the wall", () => {
    const closet = rect(10.05, 7, 10.45, 10);
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 0, 20.5, 10)], { unitsPerFt: 1, others: [closet] }));
    expect(pointIn(pts, 10.25, 3)).toBe(true);
    expect(pointIn(pts, 10.25, 8.5)).toBe(false);
  });

  it("a zone drawn around both rooms is not in the way", () => {
    const zone = rect(-5, -5, 30, 20);
    const pts = joined(joinOutlines([rect(0, 0, 10, 10), rect(10.5, 0, 20.5, 10)], { unitsPerFt: 1, others: [zone] }));
    expect(area(pts)).toBeCloseTo(205, 5);
  });

  it("a loop around nothing: the middle is floor", () => {
    const ring = [rect(0, 0, 30, 5), rect(0, 5, 5, 25), rect(25, 5, 30, 25), rect(0, 25, 30, 30)];
    const r = joinOutlines(ring, { unitsPerFt: 1 });
    expect(sorted(joined(r))).toEqual(sorted(rect(0, 0, 30, 30)));
    expect("pts" in r && r.around).toBeFalsy();
  });

  it("walls thicker than the limit don't count as next to each other", () => {
    expect(joinOutlines([rect(0, 0, 10, 10), rect(12.5, 0, 22.5, 10)], { unitsPerFt: 1 })).toEqual({ refused: "apart" });
    expect("pts" in joinOutlines([rect(0, 0, 10, 10), rect(12.5, 0, 22.5, 10)], { unitsPerFt: 1, maxWallFt: 3 })).toBe(true);
  });

  it("angled rooms join along their shared wall", () => {
    // two rooms either side of a wall at 30°, a quarter foot apart
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const rot = (pts: P[]) => pts.map((p) => ({ x: 50 + p.x * c - p.y * s, y: 50 + p.x * s + p.y * c }));
    const pts = joined(joinOutlines([rot(rect(0, 0, 10, 10)), rot(rect(10.25, 0, 20.25, 10))], { unitsPerFt: 1 }));
    expect(area(pts)).toBeGreaterThan(200);
    expect(area(pts)).toBeLessThan(206);
    const mid = rot([{ x: 10.12, y: 5 }])[0];
    expect(pointIn(pts, mid.x, mid.y)).toBe(true);
  });
});

// Josh, 2026-12-09: "I can't merge because it says they'll surround a room … but like corridors,
// I wanna merge them all on a floor sometimes"
describe("corridors that go all the way around other rooms", () => {
  const ring = [rect(0, 0, 30, 5), rect(0, 5, 5, 25), rect(25, 5, 30, 25), rect(0, 25, 30, 30)];
  const inside = rect(6, 6, 24, 24);

  it("join into one outline, and the rooms inside stay a hole in it", () => {
    const r = joinOutlines(ring, { unitsPerFt: 1, others: [inside] });
    const pts = joined(r);
    expect("pts" in r && r.around).toBe(1);
    // the corridor's own floor: the whole square less the block in the middle
    expect(area(pts)).toBeCloseTo(30 * 30 - 20 * 20, 5);
    expect(pointIn(pts, 15, 2.5)).toBe(true);   // top leg
    expect(pointIn(pts, 2.5, 15)).toBe(true);   // left leg
    expect(pointIn(pts, 27.5, 15)).toBe(true);  // right leg
    expect(pointIn(pts, 15, 27.5)).toBe(true);  // bottom leg
    expect(pointIn(pts, 15, 15)).toBe(false);   // the room inside is NOT the corridor
    expect(pointIn(pts, 7, 7)).toBe(false);
    // the hole is reached along a cut of no width: one corner pair is visited twice
    const seen = new Map<string, number>();
    for (const p of pts) seen.set(`${p.x},${p.y}`, (seen.get(`${p.x},${p.y}`) ?? 0) + 1);
    expect([...seen.values()].filter((n) => n === 2).length).toBe(2);
    // corners stay where the rooms had them
    for (const p of pts) { expect([0, 5, 25, 30]).toContain(p.x); expect([0, 5, 25, 30]).toContain(p.y); }
  });

  it("two blocks of rooms, two holes; a gap with no room in it is still filled", () => {
    // a figure-of-eight of corridor around two blocks; the right block has a room, the left has none
    const eight = [rect(0, 0, 50, 5), rect(0, 25, 50, 30), rect(0, 5, 5, 25), rect(22.5, 5, 27.5, 25), rect(45, 5, 50, 25)];
    const one = joined(joinOutlines(eight, { unitsPerFt: 1, others: [rect(29, 7, 43, 23)] }));
    expect(pointIn(one, 36, 15)).toBe(false);
    expect(pointIn(one, 14, 15)).toBe(true);
    expect(area(one)).toBeCloseTo(50 * 30 - 17.5 * 20, 5);
    const both = joinOutlines(eight, { unitsPerFt: 1, others: [rect(29, 7, 43, 23), rect(7, 7, 21, 23)] });
    expect("pts" in both && both.around).toBe(2);
    expect(area(joined(both))).toBeCloseTo(50 * 30 - 2 * 17.5 * 20, 5);
    expect(pointIn(joined(both), 14, 15)).toBe(false);
  });

  it("a room joined to the ring afterwards keeps the hole", () => {
    const first = joined(joinOutlines(ring, { unitsPerFt: 1, others: [inside] }));
    const more = joinOutlines([first, rect(30, 10, 40, 20)], { unitsPerFt: 1, others: [inside] });
    const pts = joined(more);
    expect("pts" in more && more.around).toBe(1);
    expect(area(pts)).toBeCloseTo(500 + 100, 5);
    expect(pointIn(pts, 15, 15)).toBe(false);
    expect(pointIn(pts, 35, 15)).toBe(true);
  });

  it("the map shows it as it is, and its name sits on its own floor — not on the rooms inside", () => {
    const pts = joined(joinOutlines(ring, { unitsPerFt: 1, others: [inside] }));
    expect(rectifyForDisplay(pts)).toEqual(pts);
    const c = centroidOf(pts);
    expect(pointIn(pts, c.x, c.y)).toBe(true);
    expect(pointIn(inside, c.x, c.y)).toBe(false);
    // an ordinary room's name stays in its middle
    expect(centroidOf(rect(0, 0, 10, 10))).toEqual({ x: 5, y: 5 });
  });
});

describe("stitchOutlines — shapes that are not next to each other, as one outline", () => {
  it("each keeps its shape; a line of no width joins them where they are closest", () => {
    const pts = stitchOutlines([rect(0, 0, 10, 10), rect(30, 2, 40, 8)])!;
    expect(area(pts)).toBeCloseTo(100 + 60, 5);
    expect(pointIn(pts, 5, 5)).toBe(true);
    expect(pointIn(pts, 35, 5)).toBe(true);
    expect(pointIn(pts, 20, 5)).toBe(false);   // what lies between is not part of it
    // the join runs straight across: from the first room's side to the second's corner
    expect(pts).toContainEqual({ x: 10, y: 2 });
    expect(pts.filter((p) => p.x === 30 && p.y === 2).length).toBe(2);
  });

  it("works whichever way round each was drawn, and for three", () => {
    const back = [...rect(30, 0, 40, 10)].reverse();
    const pts = stitchOutlines([rect(0, 0, 10, 10), back, rect(0, 30, 10, 40)])!;
    expect(area(pts)).toBeCloseTo(300, 5);
    for (const [x, y] of [[5, 5], [35, 5], [5, 35]]) expect(pointIn(pts, x, y)).toBe(true);
    expect(pointIn(pts, 20, 20)).toBe(false);
  });

  it("nothing to join is nothing", () => {
    expect(stitchOutlines([])).toBeNull();
    expect(stitchOutlines([rect(0, 0, 10, 10)])).toEqual(rect(0, 0, 10, 10));
  });
});

describe("how a merged outline is drawn on the maps", () => {
  it("an ordinary room is drawn exactly as it always was", () => {
    expect(outlineParts(rect(0, 0, 10, 10))).toBeNull();
    expect(pathFrom(rect(0, 0, 10, 10))).toBe("M0.0 0.0 L10.0 0.0 L10.0 10.0 L0.0 10.0 Z");
  });
  it("a corridor around rooms: its outer edge and the edge of the block inside, and no line across its floor", () => {
    const pts = joined(joinOutlines([rect(0, 0, 150, 25), rect(0, 25, 25, 125), rect(125, 25, 150, 125), rect(0, 125, 150, 150)],
      { unitsPerFt: 5, others: [rect(25, 25, 125, 125)] }));
    const parts = outlineParts(pts)!;
    expect(parts.loops.map((l) => Math.round(area(l))).sort((a, b) => a - b)).toEqual([10000, 22500]);
    expect(parts.cuts).toHaveLength(1);
    const d = pathFrom(pts);
    expect(d.match(/M/g)).toHaveLength(2);
    expect(d.match(/Z/g)).toHaveLength(2);
    expect(d.endsWith("Z")).toBe(true);
  });
  it("two shapes that don't touch: both shapes, and the line between them", () => {
    const pts = stitchOutlines([rect(0, 0, 10, 10), rect(30, 0, 40, 10)])!;
    const parts = outlineParts(pts)!;
    expect(parts.loops.map((l) => area(l))).toEqual([100, 100]);
    const d = pathFrom(pts);
    expect(d.match(/Z/g)).toHaveLength(2);
    expect(d).toMatch(/ M(10|30)\.0 [\d.]+ L(30|10)\.0 [\d.]+$/);
  });
});
