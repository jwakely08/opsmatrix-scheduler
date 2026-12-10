// ▦ SPLIT (Josh, 2026-12-10) — in Max Space's Map View: tap ▦ Split, tap a room, and the room
// turns into squares. Tap squares (or drag a box across them) to pick the ones that make one new
// room, give it a number (and square feet, if the worked-out figure isn't right), tap "＋ Make this
// a room", and carry on for the next one. "✓ Split the room" does it; the room keeps whatever was
// not picked. splitRoom.ts holds the grid and the rules; this is the screen's side of it.
//
// The squares are handed to the map as if they were rooms (`mapSpaces` / `mapShapes`), so tapping,
// "Drag to select", two-finger panning and zooming all work exactly as they do everywhere else.
import React, { useMemo, useState } from "react";
import { pathFrom, type ClassicSpace } from "./classicStore";
import {
  GRID_STEPS, MAX_TILES, defaultAcross, nextRoomNumber, planSplit, ringArea, splitGrid, tileGroups,
  type SplitPick, type SplitPiece, type SplitTile
} from "./splitRoom";

type XY = { x: number; y: number };
type Shape = { pts: XY[]; path: string; c: XY };

/** a square on the map is a pretend room with this id prefix */
const TILE = "▦tile:";
const LABEL = "▦label:";
/** new rooms, in the order they are made */
export const SPLIT_COLORS = ["#22d3ee", "#f59e0b", "#a78bfa", "#34d399", "#f472b6", "#fb923c", "#60a5fa", "#facc15"];
const FREE = "#64748b", PICKING = "#ffffff";

const usable = (pts: unknown): pts is XY[] => Array.isArray(pts) && pts.length >= 3;
export const roomWord = (sp: { roomNumber?: unknown; roomName?: unknown }) => {
  const n = String(sp.roomNumber ?? "").trim();
  return n ? `Room ${n}` : String(sp.roomName ?? "").trim() || "this room";
};
const feet = (v: number) => (v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10));

export function useSplitMode(opts: {
  /** the rooms on the floor being shown */
  floorSpaces: ClassicSpace[];
  /** every room — a new room's number must not be one already in use */
  allSpaces: ClassicSpace[];
  /** do it: the room, and the pieces it becomes */
  doSplit: (roomId: string, pieces: SplitPiece[]) => { ok: boolean; text: string };
}) {
  const { floorSpaces, allSpaces, doSplit } = opts;
  const [on, setOn] = useState(false);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [across, setAcross] = useState(24);
  const [picked, setPicked] = useState<string[]>([]);
  const [made, setMade] = useState<SplitPick[]>([]);
  const [num, setNum] = useState<string | null>(null); // null = the suggested number
  const [sq, setSq] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const room = useMemo(
    () => (roomId ? floorSpaces.find((s) => s.id === roomId && usable(s.visualPts)) ?? null : null),
    [roomId, floorSpaces]);
  const grid = useMemo(() => (room ? splitGrid(room.visualPts as XY[], across) : null), [room, across]);
  const tileBy = useMemo(() => new Map((grid?.tiles ?? []).map((t) => [t.id, t] as const)), [grid]);
  const groupOf = useMemo(() => {
    const m = new Map<string, number>();
    made.forEach((g, i) => g.tileIds.forEach((id) => m.set(id, i)));
    return m;
  }, [made]);

  const taken = useMemo(() => allSpaces.map((s) => String(s.roomNumber ?? "").trim()).filter(Boolean), [allSpaces]);
  const suggested = room ? nextRoomNumber(String(room.roomNumber ?? ""), [...taken, ...made.map((m) => m.roomNumber)]) : "";
  const number = num ?? suggested;

  // sizes, in the room's own feet
  const total = Number(room?.squareFeet) || 0;
  const areaAll = (grid?.tiles ?? []).reduce((a, t) => a + t.area, 0);
  const pxPerFt = room && total > 0 && usable(room.visualPts) ? Math.sqrt(ringArea(room.visualPts as XY[]) / total) : 0;
  const cellFt = grid && pxPerFt > 0 ? grid.cellW / pxPerFt : 0;
  const sqFtOf = (ids: string[]) => (areaAll > 0 ? Math.round((total * ids.reduce((a, id) => a + (tileBy.get(id)?.area ?? 0), 0)) / areaAll) : 0);

  const reset = () => { setPicked([]); setMade([]); setNum(null); setSq(""); };
  const stop = () => { setOn(false); setRoomId(null); reset(); setNote(null); };
  const start = () => { setOn(true); setRoomId(null); reset(); setNote(null); };

  const pick = (sp: ClassicSpace) => {
    if (!usable(sp.visualPts)) { setNote({ ok: false, text: `${roomWord(sp)} has no shape on this map, so there is nothing to split.` }); return; }
    reset();
    setNote(null);
    setAcross(defaultAcross(sp.visualPts as XY[], Number(sp.squareFeet) || 0));
    setRoomId(sp.id);
  };

  const tileId = (sp: ClassicSpace) => (sp.id.startsWith(TILE) ? sp.id.slice(TILE.length) : null);
  /** a tap on the map while a room is in squares */
  const tap = (sp: ClassicSpace) => {
    const id = tileId(sp);
    if (!id) return;
    const g = groupOf.get(id);
    if (g !== undefined) {
      setNote({ ok: false, text: `That square is already part of ${roomWord(made[g])}. Tap ✕ beside ${roomWord(made[g])} below to free its squares.` });
      return;
    }
    setNote(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  /** a box dragged across the squares: they are added (a tap takes one back out) */
  const box = (ids: string[]) => {
    const add = ids.map((id) => (id.startsWith(TILE) ? id.slice(TILE.length) : "")).filter((id) => id && !groupOf.has(id));
    if (!add.length) return;
    setNote(null);
    setPicked((p) => [...new Set([...p, ...add])]);
  };

  const make = () => {
    if (!room || !grid) return;
    if (!picked.length) { setNote({ ok: false, text: "Tap the squares that make the new room first." }); return; }
    const tiles = picked.map((id) => tileBy.get(id)).filter((t): t is SplitTile => !!t);
    if (tileGroups(tiles).length > 1) {
      setNote({ ok: false, text: "These squares aren't all touching — a room has to be one piece. Pick the squares between them too, or make them two rooms." });
      return;
    }
    const n = number.trim();
    if (n && [...taken, ...made.map((m) => m.roomNumber)].some((t) => t.trim().toUpperCase() === n.toUpperCase())) {
      setNote({ ok: false, text: `There is already a Room ${n}. Give this one another number.` });
      return;
    }
    const typed = sq.trim() === "" ? null : Number(sq);
    if (typed !== null && !(Number.isFinite(typed) && typed >= 0)) { setNote({ ok: false, text: "Square feet has to be a number." }); return; }
    setMade((m) => [...m, { tileIds: [...picked], roomNumber: n, squareFeet: typed }]);
    setPicked([]); setNum(null); setSq(""); setNote(null);
  };
  const unmake = (i: number) => { setMade((m) => m.filter((_, k) => k !== i)); setNote(null); };

  const step = (dir: 1 | -1) => {
    if (!room || made.length) return;
    const i = GRID_STEPS.findIndex((s) => s >= across);
    const next = GRID_STEPS[Math.min(GRID_STEPS.length - 1, Math.max(0, (i < 0 ? GRID_STEPS.length - 1 : i) + dir))];
    if (dir > 0 && splitGrid(room.visualPts as XY[], next).tiles.length > MAX_TILES) return;
    setAcross(next); setPicked([]); setNote(null);
  };

  const preview = useMemo(
    () => (room && grid && made.length ? planSplit(room, grid, made, taken) : null),
    [room, grid, made, taken]);

  const apply = () => {
    if (!room || !grid) return;
    if (picked.length) { setNote({ ok: false, text: "Some squares are picked but not made into a room yet — tap ＋ Make this a room, or Clear." }); return; }
    const plan = planSplit(room, grid, made, taken);
    if (!plan.ok) { setNote({ ok: false, text: plan.reason }); return; }
    const res = doSplit(room.id, plan.pieces);
    setNote(res);
    if (res.ok) { setRoomId(null); reset(); }
  };

  // ── what the map draws while a room is in squares ──
  const mapSpaces = useMemo(() => {
    if (!room || !grid) return floorSpaces;
    const tiles = grid.tiles.map((t) => ({ id: TILE + t.id, roomNumber: "", splitTile: t.id, noLabel: true }) as ClassicSpace);
    const labels = made.map((m, i) => ({
      id: LABEL + i, roomNumber: m.roomNumber || "new room", splitLabel: true,
      mapSub: `${(m.squareFeet ?? sqFtOf(m.tileIds)).toLocaleString()} ft²`
    }) as ClassicSpace);
    return [...floorSpaces.filter((s) => s.id !== room.id), ...tiles, ...labels];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, grid, made, floorSpaces]);

  const mapShapes = (base: Map<string, Shape>): Map<string, Shape> => {
    if (!room || !grid) return base;
    const out = new Map(base);
    out.delete(room.id);
    for (const t of grid.tiles) out.set(TILE + t.id, { pts: t.polys[0], path: t.polys.map(pathFrom).join(" "), c: t.mid });
    made.forEach((m, i) => {
      const tiles = m.tileIds.map((id) => tileBy.get(id)).filter((t): t is SplitTile => !!t);
      if (!tiles.length) return;
      const xs = tiles.flatMap((t) => t.polys[0].map((p) => p.x)), ys = tiles.flatMap((t) => t.polys[0].map((p) => p.y));
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      // the label sits on the square nearest the middle, so it is always on the new room itself
      const at = [...tiles].sort((a, b) => Math.hypot(a.mid.x - cx, a.mid.y - cy) - Math.hypot(b.mid.x - cx, b.mid.y - cy))[0];
      out.set(LABEL + i, {
        pts: [{ x: Math.min(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.min(...ys) }, { x: Math.max(...xs), y: Math.max(...ys) }, { x: Math.min(...xs), y: Math.max(...ys) }],
        path: "", c: at.mid
      });
    });
    return out;
  };

  /** a square's color — null for anything that isn't one */
  const fill = (sp: ClassicSpace): string | null => {
    if (sp.id.startsWith(LABEL)) return "transparent";
    const id = tileId(sp);
    if (!id) return null;
    const g = groupOf.get(id);
    if (g !== undefined) return SPLIT_COLORS[g % SPLIT_COLORS.length];
    return picked.includes(id) ? PICKING : FREE;
  };

  return {
    on, start, stop, room, grid, pick, tap, box, picked, made, make, unmake, step, apply, note, setNote,
    number, setNumber: (v: string) => setNum(v), sq, setSq, clearPicked: () => setPicked([]),
    startOver: () => { reset(); setNote(null); }, leaveRoom: () => { setRoomId(null); reset(); setNote(null); },
    cellFt, pickedSqFt: sqFtOf(picked), sqFtOf, preview, across, mapSpaces, mapShapes, fill
  };
}

export type SplitApi = ReturnType<typeof useSplitMode>;

/** the bar above the map while ▦ Split is on */
export function SplitBar({ split, extra, undo }: {
  split: SplitApi;
  /** the "Drag to select" switch */
  extra?: React.ReactNode;
  /** ↶ Undo for the split just made */
  undo?: React.ReactNode;
}) {
  const { room, grid, made, picked, note, preview } = split;
  const first = GRID_STEPS[0], last = GRID_STEPS[GRID_STEPS.length - 1];
  return (
    <span className="linkhint schedlive mergebar splitbar">
      {note && <em className={note.ok ? "mergeok" : "mergewarn"}>{note.ok ? "✓ " : "⚠ "}{note.text}</em>}
      {!room && <>
        <span>▦ Tap the room you want to split into smaller rooms</span>
        {undo}
        <button className="pbtn small primary" onClick={split.stop}>Done</button>
      </>}
      {room && grid && <>
        <span>
          ▦ Splitting <b>{roomWord(room)}</b>{Number(room.squareFeet) > 0 ? ` (${Math.round(Number(room.squareFeet)).toLocaleString()} sq ft)` : ""} —
          tap the squares that make one new room{split.cellFt > 0 ? `. Each square is about ${feet(split.cellFt)} ft × ${feet(split.cellFt)} ft` : ""}
        </span>
        <span className="splitsize">
          <button className="pbtn small" disabled={made.length > 0 || split.across <= first} onClick={() => split.step(-1)}
            aria-label="Bigger squares">− Bigger squares</button>
          <button className="pbtn small" disabled={made.length > 0 || split.across >= last} onClick={() => split.step(1)}
            aria-label="Smaller squares">＋ Smaller squares</button>
        </span>
        {extra}
        <span className="splitrow">
          <b>{picked.length}</b> {picked.length === 1 ? "square" : "squares"} picked
          {picked.length > 0 && Number(room.squareFeet) > 0 ? ` — about ${split.pickedSqFt.toLocaleString()} sq ft` : ""}
          <label>Room number
            <input value={split.number} onChange={(e) => split.setNumber(e.target.value)} aria-label="New room's number" size={7} />
          </label>
          <label>Square feet
            <input value={split.sq} onChange={(e) => split.setSq(e.target.value)} inputMode="decimal" size={6}
              placeholder={picked.length ? String(split.pickedSqFt) : ""} aria-label="New room's square feet" />
          </label>
          <button className="pbtn small primary" disabled={!picked.length} onClick={split.make}>＋ Make this a room</button>
          {picked.length > 0 && <button className="pbtn small" onClick={split.clearPicked}>Clear</button>}
        </span>
        {made.length > 0 && (
          <span className="splitrow">
            {made.map((m, i) => (
              <span key={i} className="splitchip" style={{ borderColor: SPLIT_COLORS[i % SPLIT_COLORS.length] }}>
                <i style={{ background: SPLIT_COLORS[i % SPLIT_COLORS.length] }} />
                {m.roomNumber ? `Room ${m.roomNumber}` : "New room"} · {(m.squareFeet ?? split.sqFtOf(m.tileIds)).toLocaleString()} sq ft
                <button className="plink" aria-label={`Remove ${m.roomNumber ? "Room " + m.roomNumber : "this new room"}`} onClick={() => split.unmake(i)}>✕</button>
              </span>
            ))}
            {preview?.ok && (() => {
              const stays = preview.pieces.find((p) => p.kind === "stays")!;
              const autos = preview.pieces.filter((p) => p.auto);
              return (
                <span className="splitleft">
                  What's left stays <b>{roomWord(room)}</b> — {Math.round(stays.squareFeet).toLocaleString()} sq ft
                  {autos.length > 0 && ` · it is in ${autos.length + 1} pieces, so ${autos.map((a) => (a.roomNumber ? `Room ${a.roomNumber}` : "a new room") + ` (${a.squareFeet.toLocaleString()} sq ft)`).join(" and ")} ${autos.length === 1 ? "is" : "are"} made too`}
                </span>
              );
            })()}
            {preview && !preview.ok && <em className="mergewarn">⚠ {preview.reason}</em>}
          </span>
        )}
        <button className="pbtn small primary" disabled={!made.length} onClick={split.apply}>✓ Split the room</button>
        {(made.length > 0 || picked.length > 0) && <button className="pbtn small" onClick={split.startOver}>✕ Start over</button>}
        <button className="pbtn small" onClick={split.leaveRoom}>Pick another room</button>
        <button className="pbtn small" onClick={split.stop}>Cancel</button>
      </>}
    </span>
  );
}
