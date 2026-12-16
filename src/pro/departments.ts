// Departments as a first-class map concept (Josh, 2026-09-25): select rooms
// in Max Space and assign them to a department with a color; Max Schedules
// can then OUTLINE rooms in their department's color while the fill keeps
// showing who cleans them. Colors live in opsmatrix_v7 → settings.
// departmentColors so they sync and back up with everything else.
import type { ClassicData, ClassicSpace } from "./classicStore";
import { NOT_CLEANED_GRAY } from "./systemsNames";

export type DeptColorMap = Record<string, string>;

/** distinct from SCHED_COLORS on purpose — a department outline must never
 *  read as some schedule's fill */
export const DEPT_PALETTE = [
  "#f43f5e", "#a855f7", "#0ea5e9", "#84cc16", "#f59e0b",
  "#10b981", "#6366f1", "#d946ef", "#f97316", "#2dd4bf"
];

export function deptColorMap(data: ClassicData): DeptColorMap {
  const settings = (data.v7.settings ?? {}) as { departmentColors?: unknown };
  const raw = settings.departmentColors;
  if (!raw || typeof raw !== "object") return {};
  const out: DeptColorMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) out[k] = v;
  }
  return out;
}

export function setDeptColor(data: ClassicData, dept: string, color: string) {
  const settings = (data.v7.settings ?? (data.v7.settings = {})) as { departmentColors?: DeptColorMap };
  const map = settings.departmentColors ?? (settings.departmentColors = {});
  map[dept.trim()] = color;
}

/** the department's color: the one the account picked, else a stable pick
 *  from the palette (same name → same color, everywhere, forever) */
export function colorForDept(dept: string | undefined, map: DeptColorMap): string | null {
  const d = String(dept ?? "").trim();
  if (!d) return null;
  if (map[d]) return map[d];
  // the building's equipment rooms read dark grey unless the account picked another color (buildingSystems.ts)
  if (d.toLowerCase() === "mechanical") return NOT_CLEANED_GRAY;
  let h = 0;
  for (let i = 0; i < d.length; i++) h = (h * 31 + d.charCodeAt(i)) >>> 0;
  return DEPT_PALETTE[h % DEPT_PALETTE.length];
}

/** every department in use, first-seen order preserved then sorted */
export function departmentsOf(spaces: Pick<ClassicSpace, "department">[]): string[] {
  return [...new Set(spaces.map((s) => String(s.department ?? "").trim()).filter(Boolean))].sort();
}

// ── department BORDERS (Josh, 2026-09-25): one outline around each
// CONTIGUOUS group of a department's rooms — never per-room boxes. A
// department split by someone else's hallway gets one border per side.
// Method: paint the department's room polygons into a small grid, close the
// wall-thickness gaps between neighbours (CAD rooms are inset by their
// walls, so touching rooms don't quite touch), find connected components,
// and trace each component's outer contour. All pure and unit-tested. ─────

export interface XY { x: number; y: number }

/** scanline-fill a polygon into a binary grid (even-odd) */
export function fillPoly(grid: Uint8Array, gw: number, gh: number, pts: XY[]) {
  fillPolyInto(grid, gw, 0, 0, gw, gh, pts);
}

/**
 * fillPoly into a WINDOW of the grid: the cells are worked out against the whole gw × gh grid
 * exactly as before, and written into `grid` — `rowW` cells a row, its top-left cell being the
 * whole grid's (ox, oy). The window must hold every cell the polygon fills.
 */
function fillPolyInto(grid: Uint8Array, rowW: number, ox: number, oy: number, gw: number, gh: number, pts: XY[]) {
  if (pts.length < 3) return;
  let minY = Infinity, maxY = -Infinity;
  for (const p of pts) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
  const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(gh - 1, Math.ceil(maxY));
  for (let y = y0; y <= y1; y++) {
    const cy = y + 0.5;
    const xs: number[] = [];
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const a = pts[i], b = pts[j];
      if ((a.y > cy) !== (b.y > cy)) {
        xs.push(a.x + ((cy - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.round(xs[k])), xb = Math.min(gw - 1, Math.round(xs[k + 1]) - 1);
      for (let x = xa; x <= xb; x++) grid[(y - oy) * rowW + (x - ox)] = 1;
    }
  }
}

/** diamond dilation by r cells — bridges wall gaps up to 2r wide */
export function dilate(grid: Uint8Array, gw: number, gh: number, r: number): Uint8Array {
  let cur = grid;
  for (let pass = 0; pass < r; pass++) {
    const next = new Uint8Array(cur);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        if (cur[y * gw + x]) continue;
        if ((x > 0 && cur[y * gw + x - 1]) || (x < gw - 1 && cur[y * gw + x + 1]) ||
          (y > 0 && cur[(y - 1) * gw + x]) || (y < gh - 1 && cur[(y + 1) * gw + x])) {
          next[y * gw + x] = 1;
        }
      }
    }
    cur = next;
  }
  return cur;
}

/** erosion — dilate's inverse pass; the grid boundary counts as empty */
export function erode(grid: Uint8Array, gw: number, gh: number, r: number): Uint8Array {
  let cur = grid;
  for (let pass = 0; pass < r; pass++) {
    const next = new Uint8Array(cur);
    for (let y = 0; y < gh; y++) {
      for (let x = 0; x < gw; x++) {
        const i = y * gw + x;
        if (!cur[i]) continue;
        if (x === 0 || y === 0 || x === gw - 1 || y === gh - 1 ||
          !cur[i - 1] || !cur[i + 1] || !cur[i - gw] || !cur[i + gw]) next[i] = 0;
      }
    }
    cur = next;
  }
  return cur;
}

/**
 * erode(dilate(grid, r), r) with the original cells put back — in four sweeps instead of 2r.
 * r rounds of "a cell next to a filled cell fills" reach exactly the cells within r steps of a
 * filled one, so one distance sweep each way says the same; the same holds for the erosion,
 * counting the grid's edge as empty the way `erode` does. Same cells out, to the cell (tested
 * against the two originals).
 */
export function closeGaps(grid: Uint8Array, gw: number, gh: number, r: number): Uint8Array {
  const n = gw * gh, FAR = 60000;
  const d = new Uint16Array(n);
  // steps to the nearest filled cell
  for (let y = 0, i = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++, i++) {
      if (grid[i]) { d[i] = 0; continue; }
      let v = FAR;
      if (x > 0 && d[i - 1] + 1 < v) v = d[i - 1] + 1;
      if (y > 0 && d[i - gw] + 1 < v) v = d[i - gw] + 1;
      d[i] = v;
    }
  }
  for (let y = gh - 1, i = n - 1; y >= 0; y--) {
    for (let x = gw - 1; x >= 0; x--, i--) {
      let v = d[i];
      if (x < gw - 1 && d[i + 1] + 1 < v) v = d[i + 1] + 1;
      if (y < gh - 1 && d[i + gw] + 1 < v) v = d[i + gw] + 1;
      d[i] = v;
    }
  }
  // steps to the nearest cell that is still empty after the fill-out (the grid's edge counts as empty)
  const e = new Uint16Array(n);
  for (let y = 0, i = 0; y < gh; y++) {
    for (let x = 0; x < gw; x++, i++) {
      if (d[i] > r) { e[i] = 0; continue; }
      let v = FAR;
      const left = x > 0 ? e[i - 1] + 1 : 1, up = y > 0 ? e[i - gw] + 1 : 1;
      if (left < v) v = left;
      if (up < v) v = up;
      e[i] = v;
    }
  }
  const out = new Uint8Array(n);
  for (let y = gh - 1, i = n - 1; y >= 0; y--) {
    for (let x = gw - 1; x >= 0; x--, i--) {
      let v = e[i];
      if (v) {
        const right = x < gw - 1 ? e[i + 1] + 1 : 1, down = y < gh - 1 ? e[i + gw] + 1 : 1;
        if (right < v) v = right;
        if (down < v) v = down;
        e[i] = v;
      }
      out[i] = v > r || grid[i] ? 1 : 0;
    }
  }
  return out;
}

/** `components`, plus each component's first cell in reading order (where its outline starts) */
function componentsWithStarts(grid: Uint8Array, gw: number, gh: number): { labels: Int32Array; starts: number[] } {
  const labels = new Int32Array(gw * gh);
  const starts: number[] = [];
  const stack = new Int32Array(gw * gh);
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || labels[i]) continue;
    starts.push(i);
    const c = starts.length;
    let top = 0;
    stack[top++] = i;
    labels[i] = c;
    while (top) {
      const k = stack[--top];
      const x = k % gw;
      if (x > 0 && grid[k - 1] && !labels[k - 1]) { labels[k - 1] = c; stack[top++] = k - 1; }
      if (x < gw - 1 && grid[k + 1] && !labels[k + 1]) { labels[k + 1] = c; stack[top++] = k + 1; }
      if (k >= gw && grid[k - gw] && !labels[k - gw]) { labels[k - gw] = c; stack[top++] = k - gw; }
      if (k + gw < grid.length && grid[k + gw] && !labels[k + gw]) { labels[k + gw] = c; stack[top++] = k + gw; }
    }
  }
  return { labels, starts };
}

/** label 4-connected components; returns labels (0 = empty) and the count */
export function components(grid: Uint8Array, gw: number, gh: number): { labels: Int32Array; count: number } {
  const labels = new Int32Array(gw * gh);
  let count = 0;
  const stack: number[] = [];
  for (let i = 0; i < grid.length; i++) {
    if (!grid[i] || labels[i]) continue;
    count++;
    stack.push(i);
    labels[i] = count;
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % gw, y = (k / gw) | 0;
      for (const n of [x > 0 ? k - 1 : -1, x < gw - 1 ? k + 1 : -1, y > 0 ? k - gw : -1, y < gh - 1 ? k + gw : -1]) {
        if (n >= 0 && grid[n] && !labels[n]) { labels[n] = count; stack.push(n); }
      }
    }
  }
  return { labels, count };
}

/**
 * Trace ONE component's outer contour (edge walker, filled cells kept on
 * the right, so the walk is clockwise in screen coordinates). Returns
 * lattice-corner points in grid units.
 */
export function traceOutline(filled: (x: number, y: number) => boolean, gw: number, gh: number, startX: number, startY: number): XY[] {
  // start on the TOP edge of a cell whose north neighbour is empty
  const pts: XY[] = [];
  // direction: 0=E, 1=S, 2=W, 3=N; position = lattice corner
  let x = startX, y = startY, dir = 0;
  const sx = x, sy = y, sdir = dir;
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  // cell to the RIGHT of travel and the cell RIGHT-AHEAD decide the turn
  const rightCell = (px: number, py: number, d: number): [number, number] =>
    d === 0 ? [px, py] : d === 1 ? [px - 1, py] : d === 2 ? [px - 1, py - 1] : [px, py - 1];
  const leftCell = (px: number, py: number, d: number): [number, number] =>
    d === 0 ? [px, py - 1] : d === 1 ? [px, py] : d === 2 ? [px - 1, py] : [px - 1, py - 1];
  const inb = (cx: number, cy: number) => cx >= 0 && cy >= 0 && cx < gw && cy < gh;
  const f = (c: [number, number]) => inb(c[0], c[1]) && filled(c[0], c[1]);
  let guard = gw * gh * 8;
  do {
    pts.push({ x, y });
    // advance one lattice step
    const nx = x + DX[dir], ny = y + DY[dir];
    x = nx; y = ny;
    // choose the next direction: keep the region on the right
    const lc = f(leftCell(x, y, dir));
    const rc = f(rightCell(x, y, dir));
    if (lc) dir = (dir + 3) % 4;        // region grew across our path — turn left
    else if (!rc) dir = (dir + 1) % 4;  // region fell away — turn right
    // else straight
    if (--guard <= 0) break;
  } while (!(x === sx && y === sy && dir === sdir));
  return pts;
}

/** Ramer–Douglas–Peucker — smooths the staircase into clean segments */
export function simplifyLine(pts: XY[], eps: number): XY[] {
  if (pts.length <= 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const A = pts[a], B = pts[b];
    const dx = B.x - A.x, dy = B.y - A.y;
    const len = Math.hypot(dx, dy) || 1;
    let worst = -1, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i].x - A.x) * dy - (pts[i].y - A.y) * dx) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (worst > eps && at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** point-in-polygon over a border (test + legend hit checks) */
export function pointInPtsDept(pts: XY[], x: number, y: number): boolean {
  let ok = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) ok = !ok;
  }
  return ok;
}

export interface DeptBorder { dept: string; color: string; pts: XY[] }

/** the wall-thickness gap we bridge between neighbouring rooms, in plan px */
export function defaultJoinPx(planW: number, planH: number): number {
  return Math.max(8, Math.min(planW, planH) * 0.008);
}

/**
 * Borders for every department: rooms in PLAN pixels in, contour polylines
 * in PLAN pixels out — one per contiguous cluster, sitting ON the rooms'
 * own walls (a morphological CLOSE: grow to bridge the wall-thickness gap
 * between neighbours, shrink back the same amount — so the traced line
 * lands on the real room edges, never a halo that cuts through the rooms
 * next door). joinPx sets that bridge; anything wider — a corridor someone
 * else owns — keeps clusters apart (Josh's administration-split-by-billing
 * case).
 */
export function departmentBorders(
  rooms: { dept: string; pts: XY[] }[],
  planW: number,
  planH: number,
  colors: DeptColorMap,
  opts?: { gridW?: number; joinPx?: number }
): DeptBorder[] {
  if (!(planW > 0) || !(planH > 0)) return [];
  const gridW = Math.min(opts?.gridW ?? 1440, Math.max(64, Math.round(planW)));
  const s = gridW / planW;
  const gw = gridW, gh = Math.max(8, Math.round(planH * s));
  const joinPx = opts?.joinPx ?? defaultJoinPx(planW, planH);
  const r = Math.max(1, Math.ceil((joinPx * s) / 2));

  const byDept = new Map<string, { pts: XY[] }[]>();
  for (const room of rooms) {
    const d = room.dept.trim();
    if (!d || room.pts.length < 3) continue;
    (byDept.get(d) ?? byDept.set(d, []).get(d)!).push({ pts: room.pts });
  }

  // Each department is worked out in a WINDOW of the grid just big enough for its own rooms (plus
  // the reach of the gap-closing), not on the whole floor — a floor with thirty departments was
  // thirty whole-floor passes, seconds of it, on every save (2026-12-16). Outside its window a
  // department has no cells, so the answer is the same, to the point.
  const out: DeptBorder[] = [];
  for (const [dept, list] of byDept) {
    const scaled = list.map(({ pts }) => pts.map((p) => ({ x: p.x * s, y: p.y * s })));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const pts of scaled) for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    // every cell fillPoly can touch, then r + 1 empty cells around it (the window's edge is either
    // the floor's own edge or empty ground, so the edge rule of the erosion is unchanged)
    const fx0 = Math.max(0, Math.floor(minX)), fx1 = Math.min(gw - 1, Math.ceil(maxX));
    const fy0 = Math.max(0, Math.floor(minY)), fy1 = Math.min(gh - 1, Math.ceil(maxY));
    if (!(fx0 <= fx1) || !(fy0 <= fy1)) continue; // nothing of it is on the plan
    const ox = Math.max(0, fx0 - r - 1), oy = Math.max(0, fy0 - r - 1);
    const sw = Math.min(gw - 1, fx1 + r + 1) - ox + 1, sh = Math.min(gh - 1, fy1 + r + 1) - oy + 1;
    const grid = new Uint8Array(sw * sh);
    for (const pts of scaled) fillPolyInto(grid, sw, ox, oy, gw, gh, pts);
    // close = dilate then erode; the original is OR-ed back in so no room —
    // however thin — ever erodes away
    const closed = closeGaps(grid, sw, sh, r);
    const { labels, starts } = componentsWithStarts(closed, sw, sh);
    for (let c = 1; c <= starts.length; c++) {
      // topmost-leftmost cell of the component = a guaranteed outer edge
      const start = starts[c - 1];
      const sxCell = start % sw, syCell = (start / sw) | 0;
      const contour = traceOutline((x, y) => labels[y * sw + x] === c, sw, sh, sxCell, syCell);
      if (contour.length < 4) continue;
      const simplified = simplifyLine(contour.map((p) => ({ x: p.x + ox, y: p.y + oy })), 1.9);
      out.push({
        dept,
        color: colorForDept(dept, colors) ?? "#94a3b8",
        pts: simplified.map((p) => ({ x: p.x / s, y: p.y / s }))
      });
    }
  }
  return out;
}

// ── shared walls (Josh, 2026-09-25): where TWO departments border each
// other, the line between them is ONE line, hatched between the two
// colors — not two parallel borders. We sample each border loop, mark the
// stretches that run along another department's border, and replace those
// stretches with the midline between the two, tagged with both colors. ──

/** what MapCanvas draws: solid loop/segments, or a two-color hatched run */
export interface OutlineRun { pts: XY[]; color: string; color2?: string; closed: boolean }

const lerpXY = (a: XY, b: XY, t: number): XY => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** cumulative arclengths of a CLOSED loop; lens[n] = full perimeter */
function loopLens(pts: XY[]): number[] {
  const lens = [0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    lens.push(lens[i] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  return lens;
}

/** the point a given arclength along the loop (wraps) */
function pointAt(pts: XY[], lens: number[], t: number): XY {
  const total = lens[lens.length - 1];
  let d = ((t % total) + total) % total;
  for (let i = 0; i < pts.length; i++) {
    const seg = lens[i + 1] - lens[i];
    if (d <= seg) return seg <= 0 ? pts[i] : lerpXY(pts[i], pts[(i + 1) % pts.length], d / seg);
    d -= seg;
  }
  return pts[0];
}

/** nearest point on a closed polyline */
function nearestOnLoop(pts: XY[], p: XY): { d2: number; q: XY } {
  let bd2 = Infinity, bq = pts[0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const vx = b.x - a.x, vy = b.y - a.y;
    const L2 = vx * vx + vy * vy;
    const t = L2 <= 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / L2));
    const qx = a.x + vx * t, qy = a.y + vy * t;
    const d2 = (p.x - qx) * (p.x - qx) + (p.y - qy) * (p.y - qy);
    if (d2 < bd2) { bd2 = d2; bq = { x: qx, y: qy }; }
  }
  return { d2: bd2, q: bq };
}

/**
 * Split border loops into drawable runs: stretches that run along ANOTHER
 * department's border (within sharedTol) become one midline run carrying
 * BOTH colors (drawn hatched); everything else stays solid in its own
 * color. Each shared wall is emitted once, by the lower-indexed border.
 */
export function outlineRuns(borders: DeptBorder[], sharedTol: number): OutlineRun[] {
  const out: OutlineRun[] = [];
  const tol2 = sharedTol * sharedTol;
  // a border whose whole box is further than the tolerance from a point cannot be the one that
  // runs along it — skipped without measuring every one of its segments
  const reach = sharedTol * 1.000001 + 1e-6;
  const boxes = borders.map((b) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of b.pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX: minX - reach, minY: minY - reach, maxX: maxX + reach, maxY: maxY + reach };
  });
  for (let i = 0; i < borders.length; i++) {
    const b = borders[i];
    if (b.pts.length < 3) continue;
    const lens = loopLens(b.pts);
    const total = lens[lens.length - 1];
    if (!(total > 0)) continue;
    const step = Math.max(3, sharedTol / 2);
    const n = Math.max(8, Math.ceil(total / step));
    // classify every sample: which other department's border runs here?
    const partner = new Int32Array(n).fill(-1);
    const mids: XY[] = new Array(n);
    for (let k = 0; k < n; k++) {
      const p = pointAt(b.pts, lens, (k * total) / n);
      mids[k] = p;
      let bestJ = -1, bestD2 = tol2, bestQ = p;
      for (let j = 0; j < borders.length; j++) {
        if (j === i || borders[j].dept === b.dept || borders[j].pts.length < 3) continue;
        const bx = boxes[j];
        if (p.x < bx.minX || p.x > bx.maxX || p.y < bx.minY || p.y > bx.maxY) continue;
        const near = nearestOnLoop(borders[j].pts, p);
        if (near.d2 < bestD2) { bestD2 = near.d2; bestJ = j; bestQ = near.q; }
      }
      if (bestJ >= 0) { partner[k] = bestJ; mids[k] = { x: (p.x + bestQ.x) / 2, y: (p.y + bestQ.y) / 2 }; }
    }
    // single-sample blips are sampling noise — absorb them
    for (let k = 0; k < n; k++) {
      const prev = partner[(k + n - 1) % n], next = partner[(k + 1) % n];
      if (partner[k] !== prev && partner[k] !== next && prev === next) partner[k] = prev;
    }
    if (!partner.some((v) => v >= 0)) {
      // nothing shared → the whole loop, crisp original geometry
      out.push({ pts: b.pts, color: b.color, closed: true });
      continue;
    }
    // split the loop into runs of equal classification, wrap-aware
    let start = 0;
    while (start < n && partner[start] === partner[(start + n - 1) % n]) start++;
    if (start >= n) start = 0; // uniform: everything shared with one dept
    const runs: { cls: number; a: number; len: number }[] = [];
    let a = start, len = 1;
    for (let c = 1; c < n; c++) {
      const k = (start + c) % n;
      if (partner[k] === partner[a]) { len++; continue; }
      runs.push({ cls: partner[a], a, len });
      a = k; len = 1;
    }
    runs.push({ cls: partner[a], a, len });
    const stepT = total / n;
    for (const run of runs) {
      const tA = ((run.a - 0.5) * stepT + total) % total;
      const tB = tA + run.len * stepT;
      if (run.cls < 0) {
        // solid stretch: run boundary points + the loop's own vertices in
        // between (so corners stay crisp)
        const pts: XY[] = [pointAt(b.pts, lens, tA)];
        for (let m = 0; m < b.pts.length * 2; m++) {
          const arc = lens[m % b.pts.length] + Math.floor(m / b.pts.length) * total;
          if (arc > tA + 0.5 && arc < tB - 0.5) pts.push(b.pts[m % b.pts.length]);
        }
        pts.push(pointAt(b.pts, lens, tB));
        out.push({ pts, color: b.color, closed: false });
      } else if (run.cls > i) {
        // shared wall: the midline, once (the lower index draws it)
        const other = borders[run.cls];
        const midOf = (p: XY) => {
          const q = nearestOnLoop(other.pts, p).q;
          return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        };
        const pts: XY[] = [midOf(pointAt(b.pts, lens, tA))];
        for (let c = 0; c < run.len; c++) pts.push(mids[(run.a + c) % n]);
        pts.push(midOf(pointAt(b.pts, lens, tB)));
        out.push({ pts, color: b.color, color2: other.color, closed: false });
      }
      // run.cls in [0, i): the partner border already drew this wall
    }
  }
  return out;
}

/** the one-call version MapsApp uses: borders → drawable runs */
export function departmentOutlineRuns(
  rooms: { dept: string; pts: XY[] }[],
  planW: number,
  planH: number,
  colors: DeptColorMap,
  opts?: { gridW?: number; joinPx?: number }
): OutlineRun[] {
  const borders = departmentBorders(rooms, planW, planH, colors, opts);
  const joinPx = opts?.joinPx ?? defaultJoinPx(planW, planH);
  // two borders "share a wall" when they sit within a wall's thickness of
  // each other — comfortably under any real corridor's width
  return outlineRuns(borders, joinPx * 1.25 + 2);
}

/**
 * departmentOutlineRuns, remembered per map (`key`: the screen + the floor plan). The borders are
 * worked out again only when something they are made from changes — a room's shape or department,
 * the plan's size, a department's color — and not on every save (2026-12-16: with Dept outlines on,
 * each tap that saved redrew every border on the floor).
 */
const RUNS_KEPT = new Map<string, { sig: string; runs: OutlineRun[] }>();
export function departmentOutlineRunsKept(
  key: string,
  rooms: { dept: string; pts: XY[] }[],
  planW: number,
  planH: number,
  colors: DeptColorMap
): OutlineRun[] {
  const sig = JSON.stringify([planW, planH, colors, rooms.map((r) => [r.dept, r.pts.map((p) => [p.x, p.y])])]);
  const had = RUNS_KEPT.get(key);
  if (had && had.sig === sig) return had.runs;
  const runs = departmentOutlineRuns(rooms, planW, planH, colors);
  if (RUNS_KEPT.size >= 24 && !had) RUNS_KEPT.delete(RUNS_KEPT.keys().next().value as string);
  RUNS_KEPT.set(key, { sig, runs });
  return runs;
}

/** assign every selected room to the department (and remember the color) */
export function assignDepartment(
  data: ClassicData,
  spaceIds: Iterable<string>,
  dept: string,
  color?: string
): number {
  const want = new Set(spaceIds);
  const name = dept.trim();
  let n = 0;
  for (const sp of data.v7.spaces ?? []) {
    if (!want.has(sp.id)) continue;
    sp.department = name;
    n++;
  }
  if (name && color) setDeptColor(data, name, color);
  return n;
}
