// 📍 WHERE A ROOM IS, IN WORDS (Josh, 2026-12-10: "is there a way in the list view … some sort of
// marking or accurate listing of the location that an agent would be able to tell where something
// is? … if it wanted to merge corridors on one side versus the other side and not the middle
// lobby … understand exactly where the corridor is and where it should stop").
//
// Two things a list can say about a room that otherwise only the map shows:
//   • its MAP SQUARE — the floor is ruled like a street map, letters across and numbers down
//     (ten squares along the longer side); a room is "C3", a corridor "A3–F3". The same squares
//     are drawn on the Map View, so a person and an agent point at the same place;
//   • the rooms NEXT TO it — the ones it shares a wall with. A chain of corridor pieces is
//     followed from one piece to the next by this list, and it stops where the list says "Lobby".
//
// Worked out from the rooms' outlines, never stored. Pure. whereOnFloor.test.ts.
import type { ClassicSpace } from "./classicStore";

type XY = { x: number; y: number };
const usable = (pts: unknown): pts is XY[] =>
  Array.isArray(pts) && pts.length >= 3 && pts.every((p) => p && Number.isFinite((p as XY).x) && Number.isFinite((p as XY).y));

/** a floor's ruling: squares of `cell` plan pixels from (x0, y0), `cols` across (A, B, C…) and `rows` down (1, 2, 3…) */
export interface FloorGrid { x0: number; y0: number; cell: number; cols: number; rows: number }

/** squares along the floor's longer side */
export const GRID_ACROSS = 10;

/** the ruling for a floor, from every room outline on it — null when nothing is drawn */
export function floorGrid(outlines: XY[][]): FloorGrid | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const pts of outlines) for (const p of pts) {
    if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
    if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
  }
  const w = x1 - x0, h = y1 - y0;
  if (!(w > 0) || !(h > 0)) return null;
  const cell = Math.max(w, h) / GRID_ACROSS;
  return { x0, y0, cell, cols: Math.max(1, Math.ceil(w / cell - 1e-9)), rows: Math.max(1, Math.ceil(h / cell - 1e-9)) };
}

/** column 0 → "A" … 25 → "Z", 26 → "AA" */
export function columnLetter(c: number): string {
  let s = "", n = Math.max(0, Math.floor(c));
  do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0);
  return s;
}
export const squareName = (col: number, row: number) => columnLetter(col) + (row + 1);

function inside(pts: XY[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

function centre(pts: XY[]): XY {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    a += f; cx += (pts[j].x + pts[i].x) * f; cy += (pts[j].y + pts[i].y) * f;
  }
  if (Math.abs(a) < 1e-9) return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length };
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

const LATTICE = 6;   // sample points a side, per square
const EDGE_STEPS = 16; // outline samples per square's width

/**
 * The squares a room is really in, as [col, row] pairs in reading order. A square counts when the
 * room fills a fair part of it (so a room that pokes a foot over a line isn't "in" the next
 * square) or — for corridors, which are too thin to fill anything — when a good length of its
 * outline runs through it. A room too small for either is in the one square its middle is in.
 */
export function roomSquares(pts: XY[], g: FloorGrid): [number, number][] {
  if (!usable(pts)) return [];
  const clampC = (v: number) => Math.min(g.cols - 1, Math.max(0, v));
  const clampR = (v: number) => Math.min(g.rows - 1, Math.max(0, v));
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y; }
  const c0 = clampC(Math.floor((minX - g.x0) / g.cell)), c1 = clampC(Math.floor((maxX - g.x0) / g.cell - 1e-9));
  const r0 = clampR(Math.floor((minY - g.y0) / g.cell)), r1 = clampR(Math.floor((maxY - g.y0) / g.cell - 1e-9));
  const key = (c: number, r: number) => r * g.cols + c;
  const filled = new Map<number, number>(), along = new Map<number, number>();
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    let n = 0;
    for (let j = 0; j < LATTICE; j++) for (let i = 0; i < LATTICE; i++) {
      if (inside(pts, g.x0 + (c + (i + 0.5) / LATTICE) * g.cell, g.y0 + (r + (j + 0.5) / LATTICE) * g.cell)) n++;
    }
    if (n) filled.set(key(c, r), n);
  }
  const step = g.cell / EDGE_STEPS;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j], b = pts[i];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.round(len / step));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      const c = clampC(Math.floor((a.x + (b.x - a.x) * t - g.x0) / g.cell)), r = clampR(Math.floor((a.y + (b.y - a.y) * t - g.y0) / g.cell));
      along.set(key(c, r), (along.get(key(c, r)) ?? 0) + len / n);
    }
  }
  const out: [number, number][] = [];
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    const k = key(c, r);
    // a tenth of the square filled, or the outline runs through it for more than its width (both walls of a corridor)
    if ((filled.get(k) ?? 0) >= LATTICE * LATTICE * 0.1 || (along.get(k) ?? 0) >= g.cell * 1.1) out.push([c, r]);
  }
  if (!out.length) {
    const m = centre(pts);
    out.push([clampC(Math.floor((m.x - g.x0) / g.cell)), clampR(Math.floor((m.y - g.y0) / g.cell))]);
  }
  return out;
}

/** runs of neighbouring numbers: [1,2,3,5] → [[1,3],[5,5]] */
function runs(vals: number[]): [number, number][] {
  const out: [number, number][] = [];
  for (const v of [...vals].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && v === last[1] + 1) last[1] = v; else if (!last || v !== last[1]) out.push([v, v]);
  }
  return out;
}

const MAX_PARTS = 6;

/**
 * The squares in words: "C3" · "A3–F3" (a run along a row or down a column) · "B2–D4" (a full
 * block) · "A3–F3, F4–F6" (an L). More than six parts is cut short with "…".
 */
export function squaresText(squares: [number, number][]): string {
  if (!squares.length) return "";
  const cols = squares.map((s) => s[0]), rows = squares.map((s) => s[1]);
  const c0 = Math.min(...cols), c1 = Math.max(...cols), r0 = Math.min(...rows), r1 = Math.max(...rows);
  const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
  if (squares.length === (c1 - c0 + 1) * (r1 - r0 + 1)) return span(squareName(c0, r0), squareName(c1, r1));
  const byRow = new Map<number, number[]>(), byCol = new Map<number, number[]>();
  for (const [c, r] of squares) {
    byRow.set(r, [...(byRow.get(r) ?? []), c]);
    byCol.set(c, [...(byCol.get(c) ?? []), r]);
  }
  const across: string[] = [], down: string[] = [];
  for (const r of [...byRow.keys()].sort((a, b) => a - b)) for (const [a, b] of runs(byRow.get(r)!)) across.push(span(squareName(a, r), squareName(b, r)));
  for (const c of [...byCol.keys()].sort((a, b) => a - b)) for (const [a, b] of runs(byCol.get(c)!)) down.push(span(squareName(c, a), squareName(c, b)));
  // an L or a T reads best as its long runs: a run across, then what hangs off it going down
  const mixed = mixRuns(squares);
  const best = [across, down, ...(mixed ? [mixed] : [])].sort((a, b) => a.length - b.length)[0];
  return best.length > MAX_PARTS ? best.slice(0, MAX_PARTS).join(", ") + "…" : best.join(", ");
}

/** the longest straight run first, then the rest the same way — "A3–F3, F4–F6" for an L */
function mixRuns(squares: [number, number][]): string[] | null {
  const left = new Set(squares.map(([c, r]) => `${c}:${r}`));
  const has = (c: number, r: number) => left.has(`${c}:${r}`);
  const out: { text: string; at: number }[] = [];
  const span = (a: string, b: string) => (a === b ? a : `${a}–${b}`);
  while (left.size && out.length <= MAX_PARTS + 1) {
    let best: { c: number; r: number; n: number; dir: 0 | 1 } | null = null;
    for (const k of left) {
      const [c, r] = k.split(":").map(Number);
      if (!has(c - 1, r)) { let n = 1; while (has(c + n, r)) n++; if (!best || n > best.n) best = { c, r, n, dir: 0 }; }
      if (!has(c, r - 1)) { let n = 1; while (has(c, r + n)) n++; if (!best || n > best.n) best = { c, r, n, dir: 1 }; }
    }
    if (!best) break;
    for (let i = 0; i < best.n; i++) left.delete(best.dir === 0 ? `${best.c + i}:${best.r}` : `${best.c}:${best.r + i}`);
    out.push({
      text: best.dir === 0 ? span(squareName(best.c, best.r), squareName(best.c + best.n - 1, best.r)) : span(squareName(best.c, best.r), squareName(best.c, best.r + best.n - 1)),
      at: best.r * 1000 + best.c
    });
  }
  if (left.size) return null; // too many pieces to be worth saying this way
  return out.sort((a, b) => a.at - b.at).map((o) => o.text);
}

/** where a list sorts a room: its first square in reading order, across then down ("A1" < "B1" < "A2") */
export const squaresOrder = (squares: [number, number][]): number =>
  squares.length ? Math.min(...squares.map(([c, r]) => r * 1000 + c)) : Number.MAX_SAFE_INTEGER;

// ───────────────────────────── next to ─────────────────────────────

/** the thickest wall two rooms can face each other across and still be "next to" each other (the merge's own rule) */
export const WALL_FT = 2;
/** how much wall they must share: less than this is two rooms meeting at a corner */
export const SHARE_FT = 1.5;

/** plan pixels per foot, from the rooms themselves when the floor map doesn't say */
export function pixelsPerFoot(rooms: { pts: XY[]; squareFeet?: unknown }[], ratio?: unknown): number {
  const r = Number(ratio);
  if (r > 0 && Number.isFinite(r)) return r;
  const vals: number[] = [];
  for (const room of rooms) {
    const sq = Number(room.squareFeet);
    if (!(sq > 0) || !usable(room.pts)) continue;
    let a = 0;
    for (let i = 0, j = room.pts.length - 1; i < room.pts.length; j = i++) a += (room.pts[j].x + room.pts[i].x) * (room.pts[j].y - room.pts[i].y);
    if (Math.abs(a) > 0) vals.push(Math.sqrt(Math.abs(a / 2) / sq));
  }
  if (!vals.length) return 0;
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)];
}

interface Edge { ax: number; ay: number; ux: number; uy: number; len: number }

/**
 * Which rooms sit right next to which: a stretch of one room's wall faces a stretch of the
 * other's — running the same way, no further apart than a wall, for at least a couple of feet.
 * `unitsPerFt` 0 = unknown (a wall is then taken as 1% of the floor's longer side).
 */
export function neighbours(rooms: { id: string; pts: XY[] }[], unitsPerFt: number): Map<string, string[]> {
  const out = new Map<string, string[]>(rooms.map((r) => [r.id, []]));
  const list = rooms.filter((r) => usable(r.pts));
  if (list.length < 2) return out;
  let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
  const boxes = list.map((r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of r.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    if (x0 < gx0) gx0 = x0; if (y0 < gy0) gy0 = y0; if (x1 > gx1) gx1 = x1; if (y1 > gy1) gy1 = y1;
    return { x0, y0, x1, y1 };
  });
  const long = Math.max(gx1 - gx0, gy1 - gy0);
  const wall = unitsPerFt > 0 ? WALL_FT * unitsPerFt : long * 0.01;
  const share = unitsPerFt > 0 ? SHARE_FT * unitsPerFt : long * 0.0075;
  const gap = wall * 1.05 + 1e-6;
  const edges = list.map((r) => {
    const es: Edge[] = [];
    for (let i = 0, j = r.pts.length - 1; i < r.pts.length; j = i++) {
      const a = r.pts[j], b = r.pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len >= share * 0.5) es.push({ ax: a.x, ay: a.y, ux: (b.x - a.x) / len, uy: (b.y - a.y) / len, len });
    }
    return es;
  });
  const faces = (ea: Edge[], eb: Edge[]): boolean => {
    for (const p of ea) for (const q of eb) {
      // the same way (either direction), within about 8°
      if (Math.abs(p.ux * q.uy - p.uy * q.ux) > 0.14) continue;
      // how far q's line is from p's, measured at q's two ends
      const d0 = (q.ax - p.ax) * -p.uy + (q.ay - p.ay) * p.ux;
      const qbx = q.ax + q.ux * q.len, qby = q.ay + q.uy * q.len;
      const d1 = (qbx - p.ax) * -p.uy + (qby - p.ay) * p.ux;
      if (Math.abs(d0) > gap || Math.abs(d1) > gap) continue;
      // how much of q lies alongside p
      const t0 = (q.ax - p.ax) * p.ux + (q.ay - p.ay) * p.uy, t1 = (qbx - p.ax) * p.ux + (qby - p.ay) * p.uy;
      const over = Math.min(p.len, Math.max(t0, t1)) - Math.max(0, Math.min(t0, t1));
      if (over >= share) return true;
    }
    return false;
  };
  for (let i = 0; i < list.length; i++) {
    const a = boxes[i];
    for (let j = i + 1; j < list.length; j++) {
      const b = boxes[j];
      if (b.x0 > a.x1 + gap || b.x1 < a.x0 - gap || b.y0 > a.y1 + gap || b.y1 < a.y0 - gap) continue;
      if (faces(edges[i], edges[j])) { out.get(list[i].id)!.push(list[j].id); out.get(list[j].id)!.push(list[i].id); }
    }
  }
  return out;
}

// ───────────────────────────── a whole workspace ─────────────────────────────

export interface RoomWhere {
  /** "C3", "A3–F3"… — blank when the room has no shape on a map */
  square: string;
  /** for sorting a list by place */
  order: number;
  /** ids of the rooms it shares a wall with, in list order */
  nextTo: string[];
}

/** what `whereOf` depends on — the shapes only, so editing a name or a type never works it all out again */
export function shapesKey(spaces: ClassicSpace[], plans: { id?: unknown; ratio?: unknown }[] = []): string {
  let s = "";
  for (const sp of spaces) {
    const pts = sp.visualPts as XY[] | undefined;
    if (!usable(pts)) continue;
    let sum = 0;
    for (const p of pts) sum += p.x * 3 + p.y * 7;
    s += `${sp.id}:${sp.visualPlanId ?? ""}:${pts.length}:${Math.round(sum * 100)}:${Number(sp.squareFeet) || 0};`;
  }
  for (const p of plans) s += `|${p.id}:${Number(p.ratio) || 0}`;
  return s;
}

/** every room's place: the ruling of each floor map, and each room's squares and neighbours on it */
export function whereOf(
  spaces: ClassicSpace[], plans: { id?: unknown; ratio?: unknown }[] = []
): { rooms: Map<string, RoomWhere>; grids: Map<string, FloorGrid> } {
  const rooms = new Map<string, RoomWhere>(), grids = new Map<string, FloorGrid>();
  const byPlan = new Map<string, ClassicSpace[]>();
  for (const sp of spaces) {
    if (!usable(sp.visualPts)) continue;
    const pid = String(sp.visualPlanId ?? "");
    byPlan.set(pid, [...(byPlan.get(pid) ?? []), sp]);
  }
  const listed = new Map(spaces.map((sp, i) => [sp.id, i] as const));
  for (const [pid, list] of byPlan) {
    const shapes = list.map((sp) => ({ id: sp.id, pts: sp.visualPts as XY[], squareFeet: sp.squareFeet }));
    const g = floorGrid(shapes.map((s) => s.pts));
    if (!g) continue;
    grids.set(pid, g);
    const near = neighbours(shapes, pixelsPerFoot(shapes, plans.find((p) => String(p.id) === pid)?.ratio));
    for (const s of shapes) {
      const squares = roomSquares(s.pts, g);
      rooms.set(s.id, {
        square: squaresText(squares), order: squaresOrder(squares),
        nextTo: (near.get(s.id) ?? []).sort((a, b) => (listed.get(a) ?? 0) - (listed.get(b) ?? 0))
      });
    }
  }
  return { rooms, grids };
}

/** the ruling of ONE floor map — the same one `whereOf` uses for it (the Map View draws this) */
export function gridForPlan(spaces: ClassicSpace[], planId: unknown): FloorGrid | null {
  return floorGrid(spaces.filter((sp) => String(sp.visualPlanId ?? "") === String(planId ?? "") && usable(sp.visualPts)).map((sp) => sp.visualPts as XY[]));
}

/** this device remembers the two switches: the Room List's "Where" column (on until switched off) and the Map View's squares (off until switched on) */
export const WHERE_LIST_KEY = "om_where_list";
export const WHERE_MAP_KEY = "om_where_map";
export function readWhereList(): boolean {
  try { return localStorage.getItem(WHERE_LIST_KEY) !== "0"; } catch { return true; }
}
export function readWhereMap(): boolean {
  try { return localStorage.getItem(WHERE_MAP_KEY) === "1"; } catch { return false; }
}
export function writeWhere(key: typeof WHERE_LIST_KEY | typeof WHERE_MAP_KEY, on: boolean): void {
  try { localStorage.setItem(key, on ? "1" : "0"); } catch { /* storage off */ }
}
