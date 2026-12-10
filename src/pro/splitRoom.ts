// ▦ SPLIT A ROOM ON A GRID (Josh, 2026-12-10: "it'll break up the room into a grid … then I can
// click the grid and that will merge … an L-shape … a little corridor in the middle … then I can
// select the tiles in the grid to make new rooms. At that point, I can enter the measurements").
//
// The room is covered with squares that follow ITS shape:
//   • the grid is turned to lie along the room's longest wall, so a room drawn at an angle still
//     gets squares that run with its walls;
//   • when every wall runs with the grid (a box, an L, a T, a U — nearly every room), a grid line
//     is put through every corner, so each square is wholly in the room and the pieces cut from it
//     keep the room's own walls exactly;
//   • otherwise (a slanted or curved wall) the squares along that wall are trimmed to it.
// Squares picked together become one new room; the room keeps whatever is not picked. If what is
// left is in two pieces (a corridor cut through the middle), the larger stays the room and the
// other becomes a room of its own. Square feet are shared out by area unless typed.
//
// Nothing here deletes a room, so a Scheduler's login may split (roleGuard.ts).
// Pure. splitRoom.test.ts.
import ClipperLib from "clipper-lib";
import type { XY } from "./planSnap";
import {
  refreshScheduleCoverage, syncSpaceMinutes, type ClassicData, type ClassicSpace
} from "./classicStore";
import type { Rules } from "./rules";

/** clipper works in whole numbers: a thousandth of a plan pixel */
const S = 1000;
type IntPt = { X: number; Y: number };
const toInt = (pts: XY[]): IntPt[] => pts.map((p) => ({ X: Math.round(p.x * S), Y: Math.round(p.y * S) }));
const fromInt = (path: IntPt[]): XY[] => path.map((p) => ({ x: p.X / S, y: p.Y / S }));

export function ringArea(pts: XY[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return Math.abs(a / 2);
}

function inside(pts: XY[], p: XY): boolean {
  let hit = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

export interface SplitTile {
  /** "row:column" */
  id: string;
  r: number;
  c: number;
  /** the square as drawn, in plan pixels — more than one shape only where a wall cuts it in two */
  polys: XY[][];
  area: number;
  /** a point inside it */
  mid: XY;
  /** the whole square(s) before any wall trimmed them (only kept when the grid is not `exact`) */
  cells?: XY[][];
}

export interface SplitGrid {
  tiles: SplitTile[];
  rows: number;
  cols: number;
  /** one square's sides, in plan pixels (the usual square — ones beside a corner can be narrower) */
  cellW: number;
  cellH: number;
  /** every square is wholly inside the room, so the pieces keep its walls exactly */
  exact: boolean;
  /** the room's own outline, when squares were trimmed to it (not `exact`) */
  clip?: XY[];
}

/** the choices of "how many squares along the room's long side" */
export const GRID_STEPS = [4, 6, 8, 12, 16, 24, 36, 48, 72, 96] as const;
export const MAX_TILES = 4000;

/**
 * How many squares to start with: about 2 ft each when the room's size is known ("whatever makes
 * sense"), 24 along the long side when it isn't.
 */
export function defaultAcross(pts: XY[], squareFeet: number): number {
  const a = ringArea(pts);
  if (!(a > 0) || !(squareFeet > 0)) return 24;
  const pxPerFt = Math.sqrt(a / squareFeet);
  const { w, h } = frame(pts);
  const want = Math.max(w, h) / pxPerFt / 2;
  let best: number = GRID_STEPS[0];
  for (const s of GRID_STEPS) if (Math.abs(s - want) < Math.abs(best - want)) best = s;
  return Math.min(48, Math.max(6, best));
}

/** the room turned so its longest wall lies flat: the turn, the turned corners and their box */
function frame(pts: XY[]) {
  let best = 0, angle = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > best) { best = len; angle = Math.atan2(b.y - a.y, b.x - a.x); }
  }
  // the same grid whichever way the wall was drawn: a turn between −45° and +45°
  while (angle > Math.PI / 4) angle -= Math.PI / 2;
  while (angle <= -Math.PI / 4) angle += Math.PI / 2;
  if (Math.abs(angle) < 0.002) angle = 0;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const turned = pts.map((p) => ({ x: p.x * cos + p.y * sin, y: -p.x * sin + p.y * cos }));
  const xs = turned.map((p) => p.x), ys = turned.map((p) => p.y);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
  const back = (p: XY): XY => ({ x: p.x * cos - p.y * sin, y: p.x * sin + p.y * cos });
  return { angle, turned, x0, y0, w, h, back };
}

/** grid lines from `from` to `from + len`: one through each of `stops`, the gaps between cut evenly */
function lines(from: number, len: number, cell: number, stops: number[]): number[] {
  const marks = [from, ...stops.filter((v) => v > from && v < from + len), from + len].sort((a, b) => a - b);
  const out: number[] = [from];
  for (let i = 1; i < marks.length; i++) {
    const a = marks[i - 1], b = marks[i];
    if (b - a < 1e-9) continue;
    const n = Math.max(1, Math.round((b - a) / cell));
    for (let k = 1; k <= n; k++) out.push(a + ((b - a) * k) / n);
  }
  return out;
}

const uniq = (vals: number[], tol: number) => {
  const out: number[] = [];
  for (const v of [...vals].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1] > tol) out.push(v);
  return out;
};

/** the room as squares: `across` of them along its longer side */
export function splitGrid(pts: XY[], across: number): SplitGrid {
  const f = frame(pts);
  const long = Math.max(f.w, f.h);
  const empty: SplitGrid = { tiles: [], rows: 0, cols: 0, cellW: 0, cellH: 0, exact: true };
  if (!(long > 0) || pts.length < 3) return empty;
  const cell = long / Math.max(1, across);
  const tol = long * 1e-4;
  // every wall runs with the grid → a line through every corner, and whole squares only
  const exact = pts.length <= 80 && f.turned.every((a, i) => {
    const b = f.turned[(i + 1) % f.turned.length];
    return Math.abs(a.x - b.x) <= tol * 10 || Math.abs(a.y - b.y) <= tol * 10;
  });
  const xs = lines(f.x0, f.w, cell, exact ? uniq(f.turned.map((p) => p.x), tol * 10) : []);
  const ys = lines(f.y0, f.h, cell, exact ? uniq(f.turned.map((p) => p.y), tol * 10) : []);
  const cols = xs.length - 1, rows = ys.length - 1;
  if (rows * cols > MAX_TILES * 4) return empty;
  const room = exact ? null : toInt(pts);
  const tiles: SplitTile[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const sq = [
        { x: xs[c], y: ys[r] }, { x: xs[c + 1], y: ys[r] }, { x: xs[c + 1], y: ys[r + 1] }, { x: xs[c], y: ys[r + 1] }
      ];
      const mid = { x: (xs[c] + xs[c + 1]) / 2, y: (ys[r] + ys[r + 1]) / 2 };
      if (exact) {
        if (!inside(f.turned, mid)) continue;
        const poly = sq.map(f.back);
        tiles.push({ id: `${r}:${c}`, r, c, polys: [poly], area: ringArea(poly), mid: f.back(mid) });
        continue;
      }
      const clip = new ClipperLib.Clipper();
      clip.AddPath(room, ClipperLib.PolyType.ptSubject, true);
      clip.AddPath(toInt(sq.map(f.back)), ClipperLib.PolyType.ptClip, true);
      const out: IntPt[][] = [];
      clip.Execute(ClipperLib.ClipType.ctIntersection, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
      const polys = out.map(fromInt).filter((p) => p.length >= 3);
      const area = polys.reduce((a, p) => a + ringArea(p), 0);
      if (!(area > 1e-6)) continue;
      const big = [...polys].sort((a, b) => ringArea(b) - ringArea(a))[0];
      const centre = { x: big.reduce((a, p) => a + p.x, 0) / big.length, y: big.reduce((a, p) => a + p.y, 0) / big.length };
      tiles.push({ id: `${r}:${c}`, r, c, polys, area, mid: inside(big, centre) ? centre : big[0], cells: [sq.map(f.back)] });
    }
  }
  if (!exact) absorbSlivers(tiles, cell * cell);
  return { tiles, rows, cols, cellW: cell, cellH: cell, exact, ...(exact ? {} : { clip: pts }) };
}

/**
 * A slanted wall leaves slivers — corners of squares too small to tap. Each joins the largest
 * square beside it, so no sliver is left behind to become a room of its own.
 */
function absorbSlivers(tiles: SplitTile[], cellArea: number): void {
  const by = new Map(tiles.map((t) => [t.id, t] as const));
  const small = tiles.filter((t) => t.area < cellArea * 0.25).sort((a, b) => a.area - b.area);
  const gone = new Set<string>();
  for (const t of small) {
    let into: SplitTile | null = null;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = by.get(`${t.r + dr}:${t.c + dc}`);
      if (n && !gone.has(n.id) && (!into || n.area > into.area)) into = n;
    }
    if (!into) continue;
    into.polys.push(...t.polys);
    into.cells = [...(into.cells ?? []), ...(t.cells ?? [])];
    into.area += t.area;
    gone.add(t.id);
  }
  if (gone.size) tiles.splice(0, tiles.length, ...tiles.filter((t) => !gone.has(t.id)));
}

/** squares that touch along a side, gathered into groups — largest first */
export function tileGroups(tiles: SplitTile[]): SplitTile[][] {
  const by = new Map(tiles.map((t) => [t.id, t] as const));
  const seen = new Set<string>();
  const groups: SplitTile[][] = [];
  for (const t of tiles) {
    if (seen.has(t.id)) continue;
    const group: SplitTile[] = [], queue = [t];
    seen.add(t.id);
    while (queue.length) {
      const cur = queue.pop()!;
      group.push(cur);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = by.get(`${cur.r + dr}:${cur.c + dc}`);
        if (n && !seen.has(n.id)) { seen.add(n.id); queue.push(n); }
      }
    }
    groups.push(group);
  }
  const size = (g: SplitTile[]) => g.reduce((a, t) => a + t.area, 0);
  return groups.sort((a, b) => size(b) - size(a));
}

/** a hole joined to the outline around it by a cut of no width (the way a merged corridor carries one) */
function keyhole(outer: XY[], hole: XY[]): XY[] {
  let bi = 0, bj = 0, bd = Infinity;
  for (let i = 0; i < outer.length; i++) {
    for (let j = 0; j < hole.length; j++) {
      const d = (outer[i].x - hole[j].x) ** 2 + (outer[i].y - hole[j].y) ** 2;
      if (d < bd) { bd = d; bi = i; bj = j; }
    }
  }
  return [...outer.slice(0, bi + 1), ...hole.slice(bj), ...hole.slice(0, bj + 1), ...outer.slice(bi)];
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** a ring without the corners that sit on a straight run of wall (squares leave one at every grid line) */
function straighten(ring: XY[]): XY[] {
  let pts = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 1e-6; });
  for (let again = true; again && pts.length > 3;) {
    again = false;
    const keep: XY[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = keep.length ? keep[keep.length - 1] : pts[pts.length - 1], b = pts[i], c = pts[(i + 1) % pts.length];
      const len = Math.hypot(c.x - a.x, c.y - a.y);
      const off = len > 0 ? Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / len : 0;
      const ahead = (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) > 0;
      if (len > 0 && off < 0.003 && ahead) again = true; else keep.push(b);
    }
    if (keep.length < 3) break;
    pts = keep;
  }
  return pts;
}

/**
 * The one outline around a set of squares — null when they don't make one piece. `clipTo` = the
 * room's outline when the squares were trimmed to it (grid.clip): the whole squares are joined
 * first (their corners meet exactly; trimmed ones can miss by a hair) and then cut to the room.
 */
export function tilesOutline(tiles: SplitTile[], clipTo?: XY[]): XY[] | null {
  if (!tiles.length) return null;
  const whole = !!clipTo && tiles.every((t) => t.cells?.length);
  // (not StrictlySimple: in this port it stops squares drawn at an angle from joining at all)
  const c = new ClipperLib.Clipper();
  c.AddPaths(tiles.flatMap((t) => (whole ? t.cells! : t.polys).map(toInt)), ClipperLib.PolyType.ptSubject, true);
  if (whole) c.AddPath(toInt(clipTo!), ClipperLib.PolyType.ptClip, true);
  const out: IntPt[][] = [];
  c.Execute(whole ? ClipperLib.ClipType.ctIntersection : ClipperLib.ClipType.ctUnion, out, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const rings = out.filter((p) => Math.abs(ClipperLib.Clipper.Area(p)) > S * S * 1e-3); // not a sliver
  const outers = rings.filter((p) => ClipperLib.Clipper.Orientation(p));
  const holes = rings.filter((p) => !ClipperLib.Clipper.Orientation(p));
  if (outers.length !== 1) return null;
  let ring = straighten(fromInt(outers[0]));
  if (ring.length < 3) return null;
  for (const h of holes) ring = keyhole(ring, straighten(fromInt(h)));
  // squares at an angle are rounded to the thousandth: a corner that is the room's own goes back on it
  const own = (p: XY) => clipTo?.find((q) => Math.abs(q.x - p.x) < 0.01 && Math.abs(q.y - p.y) < 0.01);
  return ring.map((p) => { const q = own(p); return q ? { x: q.x, y: q.y } : { x: r3(p.x), y: r3(p.y) }; });
}

// ───────────────────────────── from squares to rooms ─────────────────────────────

/** squares picked for one new room, and what was typed for it */
export interface SplitPick {
  tileIds: string[];
  roomNumber: string;
  roomName?: string;
  /** typed square feet; blank = its share of the room by area */
  squareFeet?: number | null;
}

export interface SplitPiece {
  /** "stays" = what is left: still the room that was split */
  kind: "stays" | "new";
  pts: XY[];
  squareFeet: number;
  roomNumber: string;
  roomName: string;
  /** a piece the split made by itself: what was left was in more than one piece */
  auto?: boolean;
}

export type SplitPlan = { ok: true; pieces: SplitPiece[] } | { ok: false; reason: string };

const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O — they read as 1 and 0
/** the next free number after `base`: 501 → 501A, 501B … (`taken` holds the numbers in use, any case) */
export function nextRoomNumber(base: string, taken: Iterable<string>): string {
  const b = base.trim();
  if (!b) return "";
  const used = new Set([...taken].map((t) => t.trim().toUpperCase()));
  for (const l of LETTERS) if (!used.has((b + l).toUpperCase())) return b + l;
  for (let n = 2; n < 500; n++) if (!used.has(`${b}-${n}`.toUpperCase())) return `${b}-${n}`;
  return b;
}

const label = (num: string, name: string) => (num.trim() ? `Room ${num.trim()}` : name.trim() || "the room");

/**
 * What the split will make, checked: every picked set is one piece, no square is picked twice, and
 * the room keeps at least one square. `taken` = room numbers already in use (for the piece the
 * split has to number by itself).
 */
export function planSplit(
  room: { roomNumber?: unknown; roomName?: unknown; squareFeet?: unknown }, grid: SplitGrid, picks: SplitPick[], taken: Iterable<string> = []
): SplitPlan {
  const num = String(room.roomNumber ?? "").trim(), name = String(room.roomName ?? "").trim();
  const me = label(num, name);
  const by = new Map(grid.tiles.map((t) => [t.id, t] as const));
  const used = new Set<string>();
  const sets: SplitTile[][] = [];
  for (const p of picks) {
    const tiles = [...new Set(p.tileIds)].map((id) => by.get(id)).filter((t): t is SplitTile => !!t);
    const who = label(p.roomNumber, p.roomName ?? "");
    if (!tiles.length) return { ok: false, reason: `No squares are picked for ${who}.` };
    if (tiles.some((t) => used.has(t.id))) return { ok: false, reason: `A square is in two of the new rooms.` };
    if (tileGroups(tiles).length > 1) return { ok: false, reason: `The squares picked for ${who} aren't all touching — a room has to be one piece.` };
    for (const t of tiles) used.add(t.id);
    sets.push(tiles);
  }
  const rest = tileGroups(grid.tiles.filter((t) => !used.has(t.id)));
  if (!rest.length) return { ok: false, reason: `Leave at least one square for ${me} — it keeps whatever isn't picked.` };
  if (!picks.length && rest.length === 1) return { ok: false, reason: "Pick the squares for a new room first." };

  const total = Math.max(0, Number(room.squareFeet) || 0);
  const areaAll = grid.tiles.reduce((a, t) => a + t.area, 0) || 1;
  const areaOf = (ts: SplitTile[]) => ts.reduce((a, t) => a + t.area, 0);
  const pieces: SplitPiece[] = [];
  const numbers = new Set([...taken, num, ...picks.map((p) => p.roomNumber)].map((t) => String(t).trim()).filter(Boolean));
  let given = 0;
  for (let i = 0; i < picks.length; i++) {
    const pts = tilesOutline(sets[i], grid.clip);
    if (!pts) return { ok: false, reason: `The squares picked for ${label(picks[i].roomNumber, picks[i].roomName ?? "")} don't make one shape.` };
    const typed = Number(picks[i].squareFeet);
    const sq = picks[i].squareFeet !== null && picks[i].squareFeet !== undefined && Number.isFinite(typed) && typed >= 0
      ? typed : Math.round((total * areaOf(sets[i])) / areaAll);
    given += sq;
    pieces.push({ kind: "new", pts, squareFeet: sq, roomNumber: picks[i].roomNumber.trim(), roomName: (picks[i].roomName ?? name).trim() });
  }
  // what is left: the largest piece is still the room; any other piece is a room of its own
  const pool = Math.max(0, total - given);
  const restArea = rest.reduce((a, g) => a + areaOf(g), 0) || 1;
  let autoGiven = 0;
  const autos: SplitPiece[] = [];
  for (const g of rest.slice(1)) {
    const pts = tilesOutline(g, grid.clip);
    if (!pts) return { ok: false, reason: `What is left of ${me} doesn't make a shape the map can draw. Try bigger squares.` };
    const sq = Math.round((pool * areaOf(g)) / restArea);
    autoGiven += sq;
    const n = nextRoomNumber(num, numbers);
    if (n) numbers.add(n);
    autos.push({ kind: "new", pts, squareFeet: sq, roomNumber: n, roomName: name, auto: true });
  }
  const stayPts = tilesOutline(rest[0], grid.clip);
  if (!stayPts) return { ok: false, reason: `What is left of ${me} doesn't make a shape the map can draw. Try bigger squares.` };
  const stays: SplitPiece = { kind: "stays", pts: stayPts, squareFeet: Math.round(Math.max(0, pool - autoGiven) * 100) / 100, roomNumber: num, roomName: name };
  return { ok: true, pieces: [stays, ...pieces, ...autos] };
}

/** never copied onto a room cut from another: who it is, where it came from, what belongs to the whole */
const NOT_COPIED = new Set([
  "id", "roomNumber", "roomName", "squareFeet", "visualPts", "fixtureCount", "notes", "mergedFrom", "mergeParts",
  "source", "estimatedCleaningMinutes", "createdAt", "updatedAt", "splitFrom"
]);

export type SplitResult =
  | { ok: true; stays: ClassicSpace; made: ClassicSpace[] }
  | { ok: false; reason: string };

let seq = 0;

/**
 * Do the split in the data: the room takes the "stays" shape and size; each other piece is a new
 * room right after it — same building, floor, department, room type, floor type, priority and
 * tasks — on the same schedules, doing the same tasks. The caller brings the floor map along
 * (planFollow.syncPlansToRooms).
 */
export function applySplit(
  data: ClassicData, roomId: string, pieces: SplitPiece[], rules: Rules, now = new Date().toISOString()
): SplitResult {
  const spaces = data.v7.spaces ?? [];
  const at = spaces.findIndex((s) => s.id === roomId);
  const stay = pieces.find((p) => p.kind === "stays");
  const fresh = pieces.filter((p) => p.kind === "new");
  if (at < 0) return { ok: false, reason: "That room isn't in Max Space anymore." };
  if (!stay || !fresh.length) return { ok: false, reason: "Pick the squares for a new room first." };
  const room = spaces[at];
  const base: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(JSON.parse(JSON.stringify(room)) as Record<string, unknown>)) if (!NOT_COPIED.has(k)) base[k] = v;

  room.visualPts = stay.pts.map((p) => ({ x: p.x, y: p.y }));
  room.squareFeet = stay.squareFeet;
  room.reshapedAt = now;
  room.visualUpdatedAt = now;
  // the shapes it was merged from no longer add up to it
  delete room.mergeParts;

  const stamp = Date.parse(now).toString(36);
  const made: ClassicSpace[] = fresh.map((p, i) => ({
    ...JSON.parse(JSON.stringify(base)),
    id: `sp-split-${stamp}-${i}-${(seq = (seq + 1) % 46656).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    roomNumber: p.roomNumber,
    roomName: p.roomName,
    squareFeet: p.squareFeet,
    fixtureCount: 0,
    visualPts: p.pts.map((q) => ({ x: q.x, y: q.y })),
    splitFrom: room.id,
    reshapedAt: now,
    visualUpdatedAt: now,
    createdAt: now,
    updatedAt: now
  }));
  spaces.splice(at + 1, 0, ...made);
  data.v7.spaces = spaces;

  // the same schedules, right after the room, doing what is done in it (engine-built schedules —
  // Floor Care, Sanitation, Policing — are edited in their engine only and are left alone)
  for (const sched of data.v7.schedules ?? []) {
    if (sched.projectNoteId || sched.routeOnly || sched.floorCareId) continue;
    const order = sched.spaceOrder ?? [];
    const k = order.indexOf(room.id);
    const picks = sched.roomTasks?.[room.id];
    if (k < 0 && !picks) continue;
    if (k >= 0) sched.spaceOrder = [...order.slice(0, k + 1), ...made.map((m) => m.id), ...order.slice(k + 1)];
    if (picks) for (const m of made) (sched.roomTasks ?? (sched.roomTasks = {}))[m.id] = [...picks];
    sched.updatedAt = now;
  }
  for (const sp of [room, ...made]) { syncSpaceMinutes(sp, rules); sp.updatedAt = now; }
  refreshScheduleCoverage(data, rules, [room.id, ...made.map((m) => m.id)]);
  return { ok: true, stays: room, made };
}
