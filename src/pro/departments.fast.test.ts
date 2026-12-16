import { describe, it, expect } from "vitest";
import {
  departmentBorders, departmentOutlineRuns, departmentOutlineRunsKept, outlineRuns, closeGaps,
  fillPoly, dilate, erode, components, traceOutline, simplifyLine, colorForDept, defaultJoinPx,
  type XY, type DeptBorder, type DeptColorMap
} from "./departments";

/**
 * THE DEPARTMENT OUTLINES, FAST (2026-12-16). The borders are now worked out in a window per
 * department and in four sweeps instead of 2r — and must come out EXACTLY as the whole-floor
 * version drew them. The whole-floor version is kept here, word for word, as the yardstick.
 * (The shared-wall step was also checked once, result for result, against the released code on
 * sixteen whole floors — see HANDOFF §12bc.)
 */

function bordersTheOldWay(
  rooms: { dept: string; pts: XY[] }[], planW: number, planH: number, colors: DeptColorMap
): DeptBorder[] {
  if (!(planW > 0) || !(planH > 0)) return [];
  const gridW = Math.min(1440, Math.max(64, Math.round(planW)));
  const s = gridW / planW;
  const gw = gridW, gh = Math.max(8, Math.round(planH * s));
  const joinPx = defaultJoinPx(planW, planH);
  const r = Math.max(1, Math.ceil((joinPx * s) / 2));
  const byDept = new Map<string, { pts: XY[] }[]>();
  for (const room of rooms) {
    const d = room.dept.trim();
    if (!d || room.pts.length < 3) continue;
    (byDept.get(d) ?? byDept.set(d, []).get(d)!).push({ pts: room.pts });
  }
  const out: DeptBorder[] = [];
  for (const [dept, list] of byDept) {
    const grid = new Uint8Array(gw * gh);
    for (const { pts } of list) fillPoly(grid, gw, gh, pts.map((p) => ({ x: p.x * s, y: p.y * s })));
    const closed = erode(dilate(grid, gw, gh, r), gw, gh, r);
    for (let i = 0; i < closed.length; i++) if (grid[i]) closed[i] = 1;
    const { labels, count } = components(closed, gw, gh);
    for (let c = 1; c <= count; c++) {
      let start = -1;
      for (let i = 0; i < labels.length; i++) if (labels[i] === c) { start = i; break; }
      if (start < 0) continue;
      const contour = traceOutline((x, y) => labels[y * gw + x] === c, gw, gh, start % gw, (start / gw) | 0);
      if (contour.length < 4) continue;
      const simplified = simplifyLine(contour, 1.9);
      out.push({ dept, color: colorForDept(dept, colors) ?? "#94a3b8", pts: simplified.map((p) => ({ x: p.x / s, y: p.y / s })) });
    }
  }
  return out;
}

// a small repeatable random-number maker, so a failure can be run again
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rect = (x: number, y: number, w: number, h: number): XY[] => [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
const ell = (x: number, y: number, w: number, h: number): XY[] =>
  [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h / 2 }, { x: x + w / 2, y: y + h / 2 }, { x: x + w / 2, y: y + h }, { x, y: y + h }];

/** a floor of rooms on a loose grid with wall gaps, corridors left out, some rooms hanging off the plan */
function floor(seed: number, planW: number, planH: number, depts: number, scatter: boolean) {
  const rnd = rng(seed);
  const rooms: { dept: string; pts: XY[] }[] = [];
  const cols = 6 + Math.floor(rnd() * 10), rows = 4 + Math.floor(rnd() * 8);
  const cw = planW / cols, ch = planH / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (rnd() < 0.18) continue;                                   // a corridor, nobody's
      const gap = rnd() * cw * 0.06;                                // a wall's thickness, more or less
      const x = c * cw + gap - (c === 0 && rnd() < 0.3 ? cw * 0.4 : 0);
      const y = r * ch + gap - (r === 0 && rnd() < 0.3 ? ch * 0.4 : 0);
      const w = cw - gap * 2 + (c === cols - 1 && rnd() < 0.3 ? cw * 0.5 : 0);
      const h = ch - gap * 2 + (r === rows - 1 && rnd() < 0.3 ? ch * 0.5 : 0);
      const dept = rnd() < 0.08 ? "" : "Dept " + (scatter ? Math.floor(rnd() * depts) : Math.floor((c / cols) * depts + (r % 2)) % depts);
      rooms.push({ dept, pts: rnd() < 0.25 ? ell(x, y, w, h) : rect(x, y, w, h) });
    }
  }
  rooms.push({ dept: "Dept 0", pts: rect(-planW, -planH, planW * 0.2, planH * 0.2) });   // wholly off the plan
  rooms.push({ dept: "Sliver", pts: rect(planW * 0.4, planH * 0.5, planW * 0.2, 0.6) }); // thinner than a cell
  return rooms;
}

describe("closing wall gaps in four sweeps = dilate then erode, cell for cell", () => {
  it("random grids, every radius, the edge counted as empty", () => {
    const rnd = rng(7);
    for (let n = 0; n < 60; n++) {
      const gw = 3 + Math.floor(rnd() * 40), gh = 3 + Math.floor(rnd() * 30), r = 1 + Math.floor(rnd() * 6);
      const grid = new Uint8Array(gw * gh);
      const fill = rnd() * rnd();
      for (let i = 0; i < grid.length; i++) grid[i] = rnd() < fill ? 1 : 0;
      const want = erode(dilate(grid, gw, gh, r), gw, gh, r);
      for (let i = 0; i < want.length; i++) if (grid[i]) want[i] = 1;
      expect(Array.from(closeGaps(grid, gw, gh, r))).toEqual(Array.from(want));
    }
  });

  it("an empty grid and a full grid", () => {
    expect(Array.from(closeGaps(new Uint8Array(12), 4, 3, 2))).toEqual(new Array(12).fill(0));
    expect(Array.from(closeGaps(new Uint8Array(12).fill(1), 4, 3, 2))).toEqual(new Array(12).fill(1));
  });
});

describe("department borders — the same lines as the whole-floor version", () => {
  const sizes: [number, number][] = [[1200, 1700], [3000, 2000], [640, 480], [90, 70]];
  it("clustered departments, on plans of every size", () => {
    let seed = 100;
    for (const [w, h] of sizes) for (const depts of [1, 9]) {
      const rooms = floor(seed++, w, h, depts, false);
      const colors = { "Dept 1": "#ff0000" };
      expect(departmentBorders(rooms, w, h, colors)).toEqual(bordersTheOldWay(rooms, w, h, colors));
    }
  });

  it("departments scattered all over the floor (the building-systems rooms are)", () => {
    let seed = 500;
    for (const [w, h] of sizes.slice(0, 2)) for (const depts of [14]) {
      const rooms = floor(seed++, w, h, depts, true);
      expect(departmentBorders(rooms, w, h, {})).toEqual(bordersTheOldWay(rooms, w, h, {}));
    }
  });

  it("rooms against every edge of the plan, and one department around another", () => {
    const w = 2000, h = 1500;
    const rooms = [
      { dept: "Edge", pts: rect(0, 0, 300, 200) }, { dept: "Edge", pts: rect(1700, 0, 300, 200) },
      { dept: "Edge", pts: rect(0, 1300, 300, 200) }, { dept: "Edge", pts: rect(1700, 1300, 300, 200) },
      { dept: "Ring", pts: rect(600, 400, 800, 100) }, { dept: "Ring", pts: rect(600, 900, 800, 100) },
      { dept: "Ring", pts: rect(600, 500, 100, 400) }, { dept: "Ring", pts: rect(1300, 500, 100, 400) },
      { dept: "Core", pts: rect(800, 600, 400, 200) }
    ];
    const got = departmentBorders(rooms, w, h, {});
    expect(got).toEqual(bordersTheOldWay(rooms, w, h, {}));
    expect(got.filter((b) => b.dept === "Edge")).toHaveLength(4);
    expect(got.filter((b) => b.dept === "Ring")).toHaveLength(1);
  });

  it("no rooms, no departments, no plan: nothing, and no crash", () => {
    expect(departmentBorders([], 1000, 800, {})).toEqual([]);
    expect(departmentBorders([{ dept: "", pts: rect(0, 0, 10, 10) }], 1000, 800, {})).toEqual([]);
    expect(departmentBorders([{ dept: "A", pts: rect(0, 0, 10, 10) }], 0, 0, {})).toEqual([]);
    expect(departmentBorders([{ dept: "A", pts: rect(5000, 5000, 10, 10) }], 1000, 800, {})).toEqual(bordersTheOldWay([{ dept: "A", pts: rect(5000, 5000, 10, 10) }], 1000, 800, {}));
  });
});

describe("shared walls — skipping far-away borders changes nothing", () => {
  it("the runs are the same whether or not a far border is in the list", () => {
    const w = 3000, h = 2000;
    const near = floor(42, w, h, 8, false);
    const borders = departmentBorders(near, w, h, {});
    const tol = defaultJoinPx(w, h) * 1.25 + 2;
    const runs = outlineRuns(borders, tol);
    // a department a whole plan away cannot share a wall with anyone: every other run is untouched
    const far: DeptBorder = { dept: "Far", color: "#000000", pts: rect(w * 3, h * 3, 200, 200) };
    const withFar = outlineRuns([...borders, far], tol);
    expect(withFar.slice(0, runs.length)).toEqual(runs);
    expect(withFar).toHaveLength(runs.length + 1);
    // two departments sharing one wall still get ONE hatched run between them
    const pair = departmentBorders([{ dept: "A", pts: rect(100, 100, 400, 300) }, { dept: "B", pts: rect(508, 100, 400, 300) }], w, h, {});
    const shared = outlineRuns(pair, tol).filter((r) => r.color2);
    expect(shared).toHaveLength(1);
  });
});

describe("the outlines are remembered until something they are made from changes", () => {
  const w = 3000, h = 2000;
  it("the same rooms give the same runs back without working them out again", () => {
    const rooms = floor(9, w, h, 6, false);
    const a = departmentOutlineRunsKept("map|p1", rooms, w, h, {});
    expect(a).toEqual(departmentOutlineRuns(rooms, w, h, {}));
    // a save copies every room: equal content, different objects — still the kept answer
    const copy = JSON.parse(JSON.stringify(rooms)) as typeof rooms;
    expect(departmentOutlineRunsKept("map|p1", copy, w, h, {})).toBe(a);
  });

  it("a room changing department, a shape moving, a color changing, another floor: each is worked out again", () => {
    const rooms = floor(10, w, h, 6, false);
    const a = departmentOutlineRunsKept("map|p2", rooms, w, h, {});
    const moved = rooms.map((r, i) => (i === 3 ? { ...r, dept: "Somewhere Else" } : r));
    const b = departmentOutlineRunsKept("map|p2", moved, w, h, {});
    expect(b).not.toBe(a);
    expect(b).toEqual(departmentOutlineRuns(moved, w, h, {}));
    const shifted = moved.map((r, i) => (i === 5 ? { ...r, pts: r.pts.map((p) => ({ x: p.x + 40, y: p.y })) } : r));
    const c = departmentOutlineRunsKept("map|p2", shifted, w, h, {});
    expect(c).toEqual(departmentOutlineRuns(shifted, w, h, {}));
    const colored = departmentOutlineRunsKept("map|p2", shifted, w, h, { "Somewhere Else": "#123456" });
    expect(colored).not.toBe(c);
    expect(colored.some((r) => r.color === "#123456" || r.color2 === "#123456")).toBe(true);
    // another floor has its own memory, and coming back to this one is still right
    const other = floor(11, w, h, 3, false);
    expect(departmentOutlineRunsKept("map|p3", other, w, h, {})).toEqual(departmentOutlineRuns(other, w, h, {}));
    expect(departmentOutlineRunsKept("map|p2", shifted, w, h, { "Somewhere Else": "#123456" })).toBe(colored);
  });
});
