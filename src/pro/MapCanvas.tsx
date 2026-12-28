// The pan/zoom floor-plan canvas — shared by Max Schedules' Map, Max Space's
// Map View, and the Floor Care / Sanitation / Policing map pickers. Pinch,
// wheel and drag to move; tap slop is bigger for touch so real thumbs can
// select rooms.
import { squareName } from "./whereOnFloor";
import { fitLabel } from "./mapLabel";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeRead, placeWrite } from "./place";
import { boundsOf, pointIn, type ClassicData, type ClassicPlan, type ClassicSpace } from "./classicStore";
import { roomsInBox } from "./boxSelect";
import { buildingArtUrl } from "./buildingArt";
import { sortFloorsTopDown } from "./floorOrder";
import { neonPlanUrl } from "./neonMap";
import { NOT_CLEANED_GRAY } from "./systemsNames";
import { Map3D, type Map3DApi } from "./Map3D";
import {
  FACING_WORDS, askCompass, compassWord, delta, loadFacing, loadPlanUp, mapTurn, northOnScreen, saveFacing,
  savePlanUp, smooth, watchHeading, type MapFacing
} from "./compass";

const WALL_STROKE = 13;

/** the 3D showcase toggle sticks for the session, across every map page */
export const MAP_3D_KEY = "om_map_3d";
function load3d(): boolean {
  try { return sessionStorage.getItem(MAP_3D_KEY) === "1"; } catch { return false; }
}
function save3d(on: boolean) {
  try { sessionStorage.setItem(MAP_3D_KEY, on ? "1" : "0"); } catch { /* storage off */ }
}

// ── building-first hierarchy (Josh, 2026-08-31): every map view selects the
// BUILDING first, then that building's floor plans — and the chosen building
// is remembered across pages so the title in the corner always tells the
// manager whose floors they're editing. ─────────────────────────────────────

export const MAP_BUILDING_KEY = "om_map_building";

export function planBuilding(p: { building?: unknown }): string {
  return String(p.building ?? "").trim();
}

/** distinct buildings across the plans, in first-seen order ("" = unfiled) */
export function planBuildings(plans: { building?: unknown }[]): string[] {
  return [...new Set(plans.map(planBuilding))];
}

export function loadMapBuilding(): string | null {
  // this tab's choice; for an app the tablet closed and opened again, the device's last one (place.ts)
  try { return sessionStorage.getItem(MAP_BUILDING_KEY) ?? placeRead<string | null>("building", null); }
  catch { return placeRead<string | null>("building", null); }
}

export function saveMapBuilding(b: string | null) {
  placeWrite("building", b === null ? undefined : b);
  try {
    if (b === null) sessionStorage.removeItem(MAP_BUILDING_KEY);
    else sessionStorage.setItem(MAP_BUILDING_KEY, b);
  } catch { /* storage off */ }
}

/** the full-width "pick a building" step that fronts every map view */
export function BuildingPicker({ plans, spaces, onPick, note, art }: {
  plans: ClassicPlan[];
  spaces: ClassicSpace[];
  onPick: (building: string) => void;
  note?: string;
  /** saved building-picture choices (buildingArtMap) — presets deal in automatically */
  art?: Record<string, string>;
}) {
  const buildings = planBuildings(plans);
  return (
    <div className="pro-empty buildpick">
      <h2>Which building?</h2>
      <p>{note ?? "Floor plans are filed by building. Pick one — then choose the floor."}</p>
      <div className="bcards">
        {buildings.map((b) => {
          const bPlans = plans.filter((p) => planBuilding(p) === b);
          const planIds = new Set(bPlans.map((p) => p.id));
          const roomCount = spaces.filter((sp) => planIds.has(String(sp.visualPlanId ?? ""))).length;
          return (
            <button key={b || "~none"} className="bcard" onClick={() => onPick(b)}>
              <span className="bcardimg" style={{ backgroundImage: `url(${buildingArtUrl(b, art ?? {})})` }} />
              <b>{b || "No building set"}</b>
              <span>{bPlans.length} floor plan{bPlans.length === 1 ? "" : "s"} · {roomCount} rooms drawn</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** the always-there corner badge: which building these floors belong to */
export function BuildingBadge({ building, onChange }: {
  building: string;
  onChange?: () => void;
}) {
  return (
    <div className="mapbuilding">
      <b>🏢 {building || "No building set"}</b>
      {onChange && <button className="plink" onClick={onChange}>change</button>}
    </div>
  );
}

// ── the map canvas (shared by Map + Spaces tabs, and Floor Care's builder) ──

const NO_VIEW_YET = { k: 1, tx: 0, ty: 0 };

/** a floor's zoom and position as the person left them, with the plan and canvas they were set on */
export interface KeptView { k: number; tx: number; ty: number; pw: number; ph: number; w: number; h: number }
/**
 * The remembered view, if it still fits this floor: the plan must be the size it was (a re-shipped
 * floor starts fitted). On a canvas of another size (the tablet was turned) the same spot of the
 * floor stays in the middle.
 */
export function keptView(v: KeptView | null, plan: { w: number; h: number }, w: number, h: number): { k: number; tx: number; ty: number } | null {
  if (!v || typeof v !== "object") return null;
  const nums = [v.k, v.tx, v.ty, v.pw, v.ph, v.w, v.h];
  if (!nums.every((n) => typeof n === "number" && Number.isFinite(n)) || !(v.k > 0)) return null;
  if (v.pw !== plan.w || v.ph !== plan.h) return null;
  // the same canvas, give or take (a page that is still settling as it opens): exactly as it was
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(a, b) * 0.15;
  if (near(v.w, w) && near(v.h, h)) return { k: v.k, tx: v.tx, ty: v.ty };
  const cx = (v.w / 2 - v.tx) / v.k, cy = (v.h / 2 - v.ty) / v.k;
  return { k: v.k, tx: w / 2 - cx * v.k, ty: h / 2 - cy * v.k };
}

export function MapCanvas({ plan, plans, onPlan, spaces, shapes, fillFor, outlines, overlayFor, flagFor, noteFor, selectedId, onRoom, legend, mode, badge, onCanvas, marker, keepView, follow, compass, minutesFor, onBox, grid, labelFor }: {
  /** the words a room's label shows instead of its number (Max Schedules: room type or name) — fitted to the room */
  labelFor?: (sp: ClassicSpace) => string;
  /** 📍 the floor ruled into lettered squares (whereOnFloor.ts) — the Room List's "Where" names the same ones */
  grid?: { x0: number; y0: number; cell: number; cols: number; rows: number } | null;
  /** DRAG TO SELECT: when given, one finger dragged across the flat map draws a box and hands back
   *  the rooms inside it (boxSelect.ts) instead of moving the map — two fingers move and zoom it */
  onBox?: (ids: string[]) => void;
  /** offer the compass: the floor can face north, or turn with the walker (Max Space, Rover) */
  compass?: boolean;
  /** the minutes a room's label shows; default = the room's stored total (Max Schedules passes EVS cleaning minutes) */
  minutesFor?: (sp: ClassicSpace) => number;
  /** the view is the user's from the first fit on: a resize never refits (Rover's room card
   *  opening under the map, Josh 2026-10-28: "it zooms back out… I lose track of which room") */
  keepView?: boolean;
  /** keep this room in sight — when it changes, or the map is resized, slide it into view
   *  without touching the zoom */
  follow?: string | null;
  plan: NonNullable<ClassicData["plans"][0]>;
  plans: ClassicData["plans"];
  onPlan: (id: string) => void;
  spaces: ClassicSpace[];
  /** the persistent building title, top-right (BuildingBadge) */
  badge?: React.ReactNode;
  /** a tap that hit NO room, in plan coordinates (Max Sanitation's dock pin) */
  onCanvas?: (pt: { x: number; y: number }) => void;
  /** a dropped pin on the plan (Max Sanitation's sanitation dock) */
  /** `found`: the room Find a room went to — drawn ON TOP of the rooms, with a ring that pulses */
  marker?: { x: number; y: number; label: string; found?: boolean } | null;
  shapes: Map<string, { pts: { x: number; y: number }[]; path: string; c: { x: number; y: number } }>;
  fillFor: (sp: ClassicSpace) => string;
  /** department borders in plan pixels, rendered above the plan, under the
   *  labels: solid runs on the rooms' own walls; a run carrying TWO colors
   *  is a wall two departments share, drawn hatched between them */
  outlines?: { pts: { x: number; y: number }[]; color: string; color2?: string; closed?: boolean }[];
  /** second schedule's color → the room renders two-tone striped */
  overlayFor?: (sp: ClassicSpace) => string | null;
  /** a small marker on the room (e.g. ⚠ when its tasks aren't all scheduled) */
  flagFor?: (sp: ClassicSpace) => string | null;
  /** a red "!" on the room: it has a note (drawn at every zoom, even where the room's label is hidden) */
  noteFor?: (sp: ClassicSpace) => boolean;
  selectedId: string | null;
  onRoom: (sp: ClassicSpace | null) => void;
  legend: React.ReactNode;
  mode: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState(NO_VIEW_YET);
  const viewKey = `view:${mode}:${plan.id}`;
  // the 3D showcase view (Josh, 2026-09-04): same data, same colors, same
  // taps — the rooms just stand up
  const [view3d, setView3d] = useState(load3d);
  const map3dApi = useRef<Map3DApi | null>(null);
  // a long floor list scrolls inside the map: the floor you are on is brought into view
  const floorsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const on = floorsRef.current?.querySelector<HTMLElement>(".floorcard.on");
    const box = floorsRef.current;
    if (!on || !box) return;
    if (on.offsetTop < box.scrollTop) box.scrollTop = on.offsetTop - 6;
    else if (on.offsetTop + on.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = on.offsetTop + on.offsetHeight - box.clientHeight + 6;
  }, [plan.id, plans.length]);
  // the matrix image is BAKED (neonMap.ts) — live CSS filter+blend washed out
  // on iOS Safari; until the bake lands we show the plain plan, not a broken one
  const [neon, setNeon] = useState<string | null>(null);
  // canvas width drives how small a room can be and still carry its label —
  // a phone fitting the whole floor deserves labels too, just sooner-smaller
  const [mapW, setMapW] = useState(1000);
  useEffect(() => {
    let live = true;
    setNeon(null);
    neonPlanUrl(plan.img).then((u) => { if (live) setNeon(u); }).catch(() => { /* plain plan stands */ });
    return () => { live = false; };
  }, [plan.img]);
  // once the user pans/zooms, resizes must never yank the view back —
  // iOS Safari fires a resize when its URL bar collapses mid-gesture
  const userDrove = useRef(false);
  // sx/sy = where the gesture STARTED: a tap is judged by total travel from
  // there, not per-event deltas. A fingertip naturally wobbles a few pixels,
  // so touch gets a much bigger tap slop than a mouse — without this, real
  // thumbs "click" rooms and nothing happens.
  const drag = useRef({ x: 0, y: 0, sx: 0, sy: 0, moved: false, on: false, slop: 5 });
  // live pointers — two fingers on a phone means pinch-zoom, not a tap
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; cx: number; cy: number } | null>(null);
  // the box being dragged, in the map's own screen pixels (drag-to-select)
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const boxRef = useRef(box);
  boxRef.current = box;

  // ── which way the map faces (compass.ts; Josh, 2026-10-28): as drawn, north up, or turning
  // with the walker like Google Maps. The pan/zoom math stays in the un-turned frame; screen
  // points come back through `unturn`, and the drawing turns around the map's middle. ─────────
  const building = String(plan.building ?? "").trim();
  const [facing, setFacing] = useState<MapFacing>(loadFacing);
  const [planUp, setPlanUp] = useState<number | null>(() => loadPlanUp(building));
  useEffect(() => { setPlanUp(loadPlanUp(building)); }, [building]);
  const [heading, setHeading] = useState<number | null>(null);
  const [compassMenu, setCompassMenu] = useState(false);
  const [calibrating, setCalibrating] = useState(false);
  const [compassNote, setCompassNote] = useState("");
  const facingRef = useRef(facing);
  facingRef.current = facing;
  const planUpRef = useRef(planUp);
  planUpRef.current = planUp;
  const listening = Boolean(compass) && !view3d && ((facing === "heading" && planUp !== null) || calibrating);
  useEffect(() => {
    if (!listening) return;
    let eased: number | null = null, shown = NaN, raf = 0;
    const stop = watchHeading((h) => {
      eased = smooth(eased, h);
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (eased !== null && !(Math.abs(delta(shown, eased)) < 0.7)) {
          shown = eased;
          // the pivot's view change lands in the same render as the turn (React batches them)
          pivotRef.current(mapTurn(facingRef.current, planUpRef.current, eased));
          setHeading(eased);
        }
      });
    });
    return () => { stop(); cancelAnimationFrame(raf); };
  }, [listening]);
  useEffect(() => {
    if (!calibrating || heading !== null) return;
    const t = setTimeout(() => setCompassNote(NO_COMPASS), 3500);
    return () => clearTimeout(t);
  }, [calibrating, heading]);
  const turn2d = compass ? mapTurn(facing, planUp, heading) : 0;
  const turn = view3d ? 0 : turn2d;
  const turnRef = useRef(turn);
  turnRef.current = turn;
  const [mapH, setMapH] = useState(640);
  const centerRef = useRef({ x: 500, y: 320 });
  centerRef.current = { x: mapW / 2, y: mapH / 2 };
  /** a screen point (or, with `vec`, a movement) in the un-turned frame the pan/zoom math uses */
  const unturn = (x: number, y: number, vec = false, by = -turnRef.current) => {
    if (!by) return { x, y };
    const a = (by * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const o = vec ? { x: 0, y: 0 } : centerRef.current;
    const dx = x - o.x, dy = y - o.y;
    return { x: o.x + dx * c - dy * s, y: o.y + dx * s + dy * c };
  };
  /** an un-turned point as it shows on the screen */
  const onScreen = (x: number, y: number) => unturn(x, y, false, turnRef.current);
  const unturnRef = useRef(unturn);
  unturnRef.current = unturn;
  const chooseFacing = (f: MapFacing) => {
    setFacing(f);
    saveFacing(f);
    setCompassNote("");
    if (f === "plan") { setCompassMenu(false); return; }
    // the building's north comes first; turning with the walker needs the compass
    if (planUp === null) { startCalibrating(); return; }
    if (f === "heading") void askCompass().then((ok) => { if (!ok) setCompassNote(NO_COMPASS); });
    setCompassMenu(false);
  };
  const startCalibrating = () => {
    // asked inside the tap: iPad Safari only shares the compass from one
    void askCompass().then((ok) => {
      if (!ok) { setCompassNote(NO_COMPASS); return; }
      setHeading(null);
      setCompassNote("");
      setCalibrating(true);
      setCompassMenu(false);
    });
  };

  const zoomAt = (sx: number, sy: number, factor: number) => {
    userDrove.current = true;
    const p = unturn(sx, sy);
    setView((v) => {
      const k2 = Math.max(0.2, Math.min(12, v.k * factor));
      const f = k2 / v.k;
      return { k: k2, tx: p.x - (p.x - v.tx) * f, ty: p.y - (p.y - v.ty) * f };
    });
  };
  const zoomCenter = (factor: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    zoomAt(svg.clientWidth / 2, svg.clientHeight / 2, factor);
  };

  // ── following a room: slide it into sight, zoom untouched ──────────────────
  const viewRef = useRef(view);
  viewRef.current = view;
  const shapesRef = useRef(shapes);
  shapesRef.current = shapes;
  const followRef = useRef(follow ?? null);
  followRef.current = follow ?? null;
  const keepViewRef = useRef(Boolean(keepView));
  keepViewRef.current = Boolean(keepView);
  const panAnim = useRef(0);
  const ensureVisible = (id: string) => {
    const svg = svgRef.current;
    const sh = shapesRef.current.get(id);
    if (!svg || !sh) return;
    const w = svg.clientWidth, h = svg.clientHeight;
    const v = viewRef.current;
    const b = boundsOf(sh.pts);
    const m = 28;
    // the room's corners as they show on screen (the map may be turned)
    const corners = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]]
      .map(([x, y]) => onScreen(v.tx + x * v.k, v.ty + y * v.k));
    const xs = corners.map((p) => p.x), ys = corners.map((p) => p.y);
    if (Math.min(...xs) >= m && Math.max(...xs) <= w - m && Math.min(...ys) >= m && Math.max(...ys) <= h - m) return; // in sight
    const c = onScreen(v.tx + sh.c.x * v.k, v.ty + sh.c.y * v.k);
    const { x: dx, y: dy } = unturn(w / 2 - c.x, h / 2 - c.y, true);
    // a short glide, so the eye can follow where the room went
    cancelAnimationFrame(panAnim.current);
    const t0 = performance.now(), dur = 240;
    let done = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - (1 - p) * (1 - p);
      const f = eased - done;
      done = eased;
      setView((cur) => ({ ...cur, tx: cur.tx + dx * f, ty: cur.ty + dy * f }));
      if (p < 1) panAnim.current = requestAnimationFrame(step);
    };
    panAnim.current = requestAnimationFrame(step);
  };
  const ensureRef = useRef(ensureVisible);
  ensureRef.current = ensureVisible;
  useEffect(() => {
    if (!follow) return;
    // after the layout settles (a card opening under the map shrinks it)
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(() => ensureRef.current(follow)); });
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); };
  }, [follow]);
  useEffect(() => () => cancelAnimationFrame(panAnim.current), []);

  // ── a turning floor pivots on the walker — the room being worked (where they stand now), else
  // the YOU pin, whichever is in sight (Google Maps turns around its blue dot) — so it never
  // swings off the screen; with neither in sight it turns on the middle ──────────────────────
  const markerRef = useRef(marker ?? null);
  markerRef.current = marker ?? null;
  const pivotTurn = useRef(turn2d); // the turn the view was last squared with
  const pivot = (to: number) => {
    const from = pivotTurn.current;
    pivotTurn.current = to;
    const svg = svgRef.current;
    if (from === to || !svg || view3d) return;
    const id = followRef.current;
    const spots = [id ? shapesRef.current.get(id)?.c : undefined, markerRef.current]
      .filter((p): p is { x: number; y: number } => Boolean(p));
    if (!spots.length) return;
    const w = svg.clientWidth, h = svg.clientHeight;
    setView((v) => {
      for (const p of spots) {
        const u = { x: v.tx + p.x * v.k, y: v.ty + p.y * v.k }; // un-turned
        const s = unturnRef.current(u.x, u.y, false, from); // where it shows now
        if (s.x < 0 || s.y < 0 || s.x > w || s.y > h) continue;
        const u2 = unturnRef.current(s.x, s.y, false, -to); // where it has to sit to stay put
        return { ...v, tx: v.tx + u2.x - u.x, ty: v.ty + u2.y - u.y };
      }
      return v;
    });
  };
  const pivotRef = useRef(pivot);
  pivotRef.current = pivot;
  useLayoutEffect(() => { pivotRef.current(turn2d); }, [turn2d]);

  /** the whole floor in sight, centred — a turned floor needs the room its turned corners take */
  const fitView = (w: number, h: number) => {
    const a = (turnRef.current * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
    const k = Math.min(w / (plan.w * c + plan.h * s), h / (plan.w * s + plan.h * c)) * 0.94;
    return { k, tx: (w - plan.w * k) / 2, ty: (h - plan.h * k) / 2 };
  };
  // a floor nobody has moved fits again when it takes a new facing (turned, it's another shape)
  const fittedFacing = useRef(`${facing}|${planUp}`);
  useLayoutEffect(() => {
    const was = fittedFacing.current;
    fittedFacing.current = `${facing}|${planUp}`;
    const svg = svgRef.current;
    if (!compass || was === fittedFacing.current || !svg || view3d || userDrove.current || keepViewRef.current) return;
    setView(fitView(svg.clientWidth || 1000, svg.clientHeight || 640));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facing, planUp]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const fit = () => setView(fitView(svg.clientWidth || 1000, svg.clientHeight || 640));
    // a floor the person had zoomed and moved comes back the way they left it (place.ts) — after the
    // page starts over, and after a visit to another page; a floor nobody moved starts fitted
    const kept = keptView(placeRead<KeptView | null>(viewKey, null), plan, svg.clientWidth || 1000, svg.clientHeight || 640);
    userDrove.current = Boolean(kept);
    if (kept) setView(kept); else fit();
    setMapW(svg.clientWidth || 1000);
    setMapH(svg.clientHeight || 640);
    const ro = new ResizeObserver(() => {
      setMapW(svg.clientWidth || 1000);
      setMapH(svg.clientHeight || 640);
      if (!userDrove.current && !keepViewRef.current) fit();
      if (followRef.current) ensureRef.current(followRef.current);
    });
    ro.observe(svg);
    return () => ro.disconnect();
    // identity, not object: `plan` is rebuilt on EVERY commit, and refitting
    // then yanked the zoom out after each room tap while assigning a
    // schedule (Josh, production, 2026-09-25). Refit only when the floor
    // actually changes (or a remodel re-ships new dimensions on the same id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, plan.w, plan.h]);

  // the zoom and position are remembered while they are the person's own (not the app's fit)
  useEffect(() => {
    const svg = svgRef.current;
    // (the view the canvas is born with is nobody's: it is replaced by the fit or the remembered one)
    if (!svg || !userDrove.current || view === NO_VIEW_YET) return;
    placeWrite(viewKey, { k: view.k, tx: view.tx, ty: view.ty, pw: plan.w, ph: plan.h, w: svg.clientWidth || 1000, h: svg.clientHeight || 640 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userDrove.current = true;
      const r = svg.getBoundingClientRect();
      const p = unturnRef.current(e.clientX - r.left, e.clientY - r.top);
      setView((v) => {
        const k2 = Math.max(0.2, Math.min(12, v.k * Math.exp(-e.deltaY * 0.0015)));
        const f = k2 / v.k;
        return { k: k2, tx: p.x - (p.x - v.tx) * f, ty: p.y - (p.y - v.ty) * f };
      });
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);

  function click(e: React.PointerEvent) {
    if (drag.current.moved) return;
    const svg = svgRef.current!;
    const r = svg.getBoundingClientRect();
    const p = unturn(e.clientX - r.left, e.clientY - r.top);
    const x = (p.x - view.tx) / view.k;
    const y = (p.y - view.ty) / view.k;
    let hit: ClassicSpace | null = null;
    let hitArea = Infinity;
    for (const sp of spaces) {
      const sh = shapes.get(sp.id);
      if (!sh || !pointIn(sh.pts, x, y)) continue;
      const b = boundsOf(sh.pts);
      const area = (b.maxX - b.minX) * (b.maxY - b.minY);
      if (area < hitArea) { hit = sp; hitArea = area; }
    }
    if (!hit && onCanvas && x >= 0 && y >= 0 && x <= plan.w && y <= plan.h) {
      onCanvas({ x, y });
      return;
    }
    onRoom(hit);
  }

  return (
    <div className="pro-mapwrap">
      {view3d ? (
        <Map3D plan={plan} spaces={spaces} shapes={shapes} fillFor={fillFor}
          overlayFor={overlayFor} flagFor={flagFor} selectedId={selectedId}
          onRoom={onRoom} onCanvas={onCanvas} marker={marker}
          groundSrc={neon ?? plan.img} api={map3dApi} keepView={keepView} follow={follow} />
      ) : (
      <svg ref={svgRef} className="pro-map"
        onPointerDown={(e) => {
          cancelAnimationFrame(panAnim.current); // a finger on the map stops any glide
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* not capturable — fine */ }
          if (pointers.current.size === 2) {
            // second finger down → this gesture is a pinch, never a tap
            const [a, b] = [...pointers.current.values()];
            pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
            drag.current.on = false;
            drag.current.moved = true;
            setBox(null); // a second finger: this is moving the map, not boxing rooms
          } else {
            drag.current = {
              x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY,
              moved: false, on: true,
              slop: e.pointerType === "touch" ? 14 : 5
            };
          }
        }}
        onPointerMove={(e) => {
          if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (pinch.current && pointers.current.size >= 2) {
            const [a, b] = [...pointers.current.values()];
            const dist = Math.hypot(a.x - b.x, a.y - b.y);
            if (dist > 0 && pinch.current.dist > 0) {
              const r = svgRef.current!.getBoundingClientRect();
              zoomAt((a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, dist / pinch.current.dist);
            }
            pinch.current.dist = dist;
            if (onBox) {
              // one finger draws the box, so two fingers carry the map as well as zoom it
              const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
              const d = unturn(cx - pinch.current.cx, cy - pinch.current.cy, true);
              setView((v) => ({ ...v, tx: v.tx + d.x, ty: v.ty + d.y }));
              pinch.current.cx = cx; pinch.current.cy = cy;
            }
            return;
          }
          if (!drag.current.on) return;
          const dx = e.clientX - drag.current.x, dy = e.clientY - drag.current.y;
          const travel = Math.hypot(e.clientX - drag.current.sx, e.clientY - drag.current.sy);
          if (travel > drag.current.slop) drag.current.moved = true;
          if (drag.current.moved && onBox) {
            const r = svgRef.current!.getBoundingClientRect();
            setBox({ x0: drag.current.sx - r.left, y0: drag.current.sy - r.top, x1: e.clientX - r.left, y1: e.clientY - r.top });
            return;
          }
          if (drag.current.moved) {
            userDrove.current = true;
            const d = unturn(dx, dy, true);
            setView((v) => ({ ...v, tx: v.tx + d.x, ty: v.ty + d.y }));
            drag.current.x = e.clientX; drag.current.y = e.clientY;
          }
        }}
        onPointerUp={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinch.current = null;
          drag.current.on = false;
          const boxed = boxRef.current;
          if (boxed && onBox) {
            setBox(null);
            // the box's corners, back in plan coordinates (un-turned, un-zoomed)
            const quad = [[boxed.x0, boxed.y0], [boxed.x1, boxed.y0], [boxed.x1, boxed.y1], [boxed.x0, boxed.y1]].map(([sx, sy]) => {
              const p = unturn(sx, sy);
              return { x: (p.x - view.tx) / view.k, y: (p.y - view.ty) / view.k };
            });
            const ids = roomsInBox(spaces.map((sp) => sp.id), shapes, quad);
            if (ids.length) onBox(ids);
          }
          if (pointers.current.size === 0) {
            click(e);
            setTimeout(() => { drag.current.moved = false; }, 0);
          }
        }}
        onPointerCancel={(e) => {
          pointers.current.delete(e.pointerId);
          if (pointers.current.size < 2) pinch.current = null;
          drag.current.on = false;
          setBox(null);
        }}>
        <defs>
          {[...new Set(spaces.map((sp) => overlayFor?.(sp)).filter(Boolean) as string[])].map((c) => (
            <pattern key={c} id={"st-" + c.slice(1)} width="16" height="16"
              patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
              <rect width="8" height="16" fill={c} />
            </pattern>
          ))}
        </defs>
        <g transform={turn ? `rotate(${turn} ${mapW / 2} ${mapH / 2})` : undefined}>
        <g transform={`translate(${view.tx} ${view.ty}) scale(${view.k})`}>
          {spaces.map((sp) => {
            const sh = shapes.get(sp.id);
            if (!sh) return null;
            const color = fillFor(sp);
            const overlay = overlayFor?.(sp) ?? null;
            return (
              <g key={sp.id} className={"proom" + (sp.id === selectedId ? " sel" : "") + (color === "#33404d" ? " dim" : "") + (color === NOT_CLEANED_GRAY ? " offevs" : "") + (sp.splitTile ? " tile" : "") + (sp.splitLabel ? " ghost" : "")}>
                <path d={sh.path} fill={color} stroke={color}
                  strokeWidth={WALL_STROKE} strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke" />
                {overlay && (
                  <path d={sh.path} fill={"url(#st-" + overlay.slice(1) + ")"}
                    stroke="none" style={{ pointerEvents: "none", opacity: 0.8 }} />
                )}
              </g>
            );
          })}
          {/* the matrix, rendered as the mockups envision it: the stored
              drawing stays a light blueprint (prints clean on paper), and
              the MAP inverts + colorizes it into glowing neon linework */}
          <image href={neon ?? plan.img} width={plan.w} height={plan.h}
            className={neon ? "planneon" : "planimg"} style={{ pointerEvents: "none" }} />
          {/* department borders: on the rooms' own walls; a wall two
              departments share draws ONCE, hatched between their colors */}
          {outlines?.map((o, i) => {
            const d = o.pts.map((p, k) => `${k === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") + (o.closed ? " Z" : "");
            return o.color2 ? (
              <g key={"dept-border-" + i} className="deptborder">
                <path d={d} fill="none" stroke={o.color} strokeWidth={5}
                  strokeLinejoin="round" strokeLinecap="butt" strokeDasharray="10 10"
                  vectorEffect="non-scaling-stroke" />
                <path d={d} fill="none" stroke={o.color2} strokeWidth={5}
                  strokeLinejoin="round" strokeLinecap="butt" strokeDasharray="10 10"
                  strokeDashoffset={10} vectorEffect="non-scaling-stroke" />
              </g>
            ) : (
              <path key={"dept-border-" + i} className="deptborder" d={d}
                fill="none" stroke={o.color} strokeWidth={5}
                strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            );
          })}
          {grid && (
            <g className="wheregrid" style={{ pointerEvents: "none" }}>
              {Array.from({ length: grid.cols + 1 }, (_, c) => (
                <line key={"gc" + c} x1={grid.x0 + c * grid.cell} y1={grid.y0} x2={grid.x0 + c * grid.cell} y2={grid.y0 + grid.rows * grid.cell} vectorEffect="non-scaling-stroke" />
              ))}
              {Array.from({ length: grid.rows + 1 }, (_, r) => (
                <line key={"gr" + r} x1={grid.x0} y1={grid.y0 + r * grid.cell} x2={grid.x0 + grid.cols * grid.cell} y2={grid.y0 + r * grid.cell} vectorEffect="non-scaling-stroke" />
              ))}
              {Array.from({ length: grid.cols * grid.rows }, (_, i) => {
                const c = i % grid.cols, r = Math.floor(i / grid.cols);
                return (
                  <g key={"gl" + i} transform={`translate(${grid.x0 + c * grid.cell} ${grid.y0 + r * grid.cell})${turn ? ` rotate(${-turn})` : ""} scale(${1 / Math.max(0.34, view.k)})`}>
                    <text x={4} y={13}>{squareName(c, r)}</text>
                  </g>
                );
              })}
            </g>
          )}
          {marker && !marker.found && (
            <g className="mapmarker" transform={`translate(${marker.x} ${marker.y})${turn ? ` rotate(${-turn})` : ""} scale(${1 / Math.max(0.4, view.k)})`}>
              <circle r={13} />
              <text y={5}>📍</text>
              <text className="mklabel" y={30}>{marker.label}</text>
            </g>
          )}
          {spaces.map((sp) => {
            const sh = shapes.get(sp.id);
            if (!sh || sp.noLabel) return null; // ▦ Split's squares carry no label
            const b = boundsOf(sh.pts);
            // a phone fitting the whole floor renders every room small — on a
            // narrow canvas, labels appear sooner so the map reads like desktop
            const noted = noteFor?.(sp) ?? false;
            // ! the note mark: a fixed size on screen whatever the zoom
            const bang = (dy: number) => (
              <g className="pronote" transform={`translate(0 ${dy})`} role="img" aria-label={`${sp.roomNumber || sp.roomName || "Room"} has a note`}>
                <circle r={9} />
                <text y={4.5}>!</text>
              </g>
            );
            if ((b.maxX - b.minX) * view.k < (mapW < 700 ? 24 : 44)) {
              // too small for its label at this zoom — the note mark still shows, on the room
              return noted ? (
                <g key={"l" + sp.id} className="prolabel" transform={`translate(${sh.c.x} ${sh.c.y})${turn ? ` rotate(${-turn})` : ""} scale(${1 / Math.max(0.34, view.k)})`}>
                  {bang(0)}
                </g>
              ) : null;
            }
            const mins = minutesFor ? minutesFor(sp) : (Number(sp.estimatedCleaningMinutes) || 0);
            const own = labelFor?.(sp);
            const fit = own ? fitLabel(own, (b.maxX - b.minX) * Math.max(0.34, view.k)) : null;
            const up = fit && fit.lines.length > 1 ? fit.size + 1 : 0; // a second line lifts what is above it
            return (
              <g key={"l" + sp.id} className="prolabel" transform={`translate(${sh.c.x} ${sh.c.y})${turn ? ` rotate(${-turn})` : ""} scale(${1 / Math.max(0.34, view.k)})`}>
                {flagFor?.(sp) && <text className="proflag" y={-22 - up}>{flagFor(sp)}</text>}
                {noted && bang(-(flagFor?.(sp) ? 46 : 28) - up)}
                {fit
                  ? fit.lines.map((ln, i) => (
                    <text key={i} y={-4 - (fit.lines.length - 1 - i) * (fit.size + 1)} style={{ fontSize: fit.size }}>{ln}</text>
                  ))
                  : <text y={-4}>{sp.roomNumber || sp.roomName}</text>}
                <text className="sub" y={12}>{typeof sp.mapSub === "string" ? sp.mapSub : `${Math.round(Number(sp.squareFeet) || 0)} ft² · ${mins}m`}</text>
              </g>
            );
          })}
          {/* 🔎 the room Find a room went to: a 📍 over everything, its ring pulsing so the eye lands on it */}
          {marker?.found && (
            <g className="mapmarker found" transform={`translate(${marker.x} ${marker.y})${turn ? ` rotate(${-turn})` : ""} scale(${1 / Math.max(0.4, view.k)})`}>
              <circle className="mkring" r={34} />
              <circle className="mkhalo" r={34} />
              <text className="mkpin" y={-40}>📍</text>
              <text className="mklabel" y={-70}>{marker.label}</text>
            </g>
          )}
        </g>
        </g>
        {box && (
          <rect className="selbox" x={Math.min(box.x0, box.x1)} y={Math.min(box.y0, box.y1)}
            width={Math.abs(box.x1 - box.x0)} height={Math.abs(box.y1 - box.y0)} />
        )}
      </svg>
      )}
      {plans.length > 1 && (
        <div className="floorstack" ref={floorsRef}>
          {sortFloorsTopDown(plans).map((p) => (
            <button key={p.id} className={"floorcard" + (p.id === plan.id ? " on" : "")}
              onClick={() => onPlan(p.id)}>
              <span>{p.floor ?? p.id}</span>
            </button>
          ))}
        </div>
      )}
      {badge}
      {/* the 3D view sticks across every map page, and it is easy to switch on by accident: say so, and offer the way back */}
      {view3d && (
        <div className="map3dnote">
          <span>3D view — the floor as a picture. Room numbers and the editing tools are on the flat map.</span>
          <button className="pbtn primary small" onClick={() => { save3d(false); setView3d(false); }}>▢ Back to the flat map</button>
        </div>
      )}
      {legend}
      {/* touch-friendly zoom controls — pinch works too, but thumbs deserve buttons */}
      <div className="pro-zoomctl">
        <button aria-label="Zoom in"
          onClick={() => view3d ? map3dApi.current?.zoom(1.35) : zoomCenter(1.35)}>＋</button>
        <button aria-label="Zoom out"
          onClick={() => view3d ? map3dApi.current?.zoom(1 / 1.35) : zoomCenter(1 / 1.35)}>－</button>
        <button aria-label="Fit plan" onClick={() => {
          if (view3d) { map3dApi.current?.fit(); return; }
          const svg = svgRef.current;
          if (!svg) return;
          userDrove.current = false;
          placeWrite(viewKey, undefined);
          setView(fitView(svg.clientWidth || 1000, svg.clientHeight || 640));
        }}>⤢</button>
        <button aria-label={view3d ? "Flat view" : "3D view"}
          className={"map3dbtn" + (view3d ? " on" : "")}
          onClick={() => setView3d((v) => { save3d(!v); return !v; })}>
          {view3d ? "2D" : "3D"}
        </button>
      </div>
      {/* the compass has its own corner, top-left: the zoom stack already meets the floor list
          when Rover's room card shortens the map */}
      {compass && !view3d && (
        <div className="pro-compass">
          <button aria-label={"Which way the map faces: " + FACING_WORDS[facing]} title={FACING_WORDS[facing]}
            className={"compassbtn" + (facing !== "plan" && planUp !== null ? " on" : "")}
            onClick={() => { setCompassMenu((m) => !m); setCompassNote(""); }}>
            {/* the needle points at real north once the building's north is set */}
            <svg viewBox="0 0 20 20" width="22" height="22"
              style={{ transform: `rotate(${northOnScreen(turn, planUp) ?? 0}deg)`, opacity: planUp === null ? 0.5 : 1 }}>
              <path d="M10 1.5 L13.2 10 L10 8.8 L6.8 10 Z" fill="#ef4444" />
              <path d="M10 18.5 L13.2 10 L10 11.2 L6.8 10 Z" fill="#cbd5e1" />
            </svg>
          </button>
          {compassMenu && (
            <div className="compassmenu">
              <b>Map faces</b>
              {(["plan", "north", "heading"] as MapFacing[]).map((f) => (
                <button key={f} className={"pbtn small" + (facing === f ? " primary" : "")} onClick={() => chooseFacing(f)}>
                  {FACING_WORDS[f]}
                </button>
              ))}
              <button className="plink" onClick={startCalibrating}>
                {planUp === null ? "Set north" : "Set north again"} for {building || "this building"}…
              </button>
              {compassNote && <p className="warntext">{compassNote}</p>}
            </div>
          )}
        </div>
      )}
      {compass && calibrating && (
        <div className="compasscal">
          <b>Set north for {building || "this building"}</b>
          <p>
            Hold the iPad flat and point the top of the screen the way the top of this floor plan points —
            for example, stand looking down a hallway that runs straight up the screen. Then tap Set.
          </p>
          <p className="compassreading">
            {heading === null ? "Waiting for the compass…" : `Facing ${Math.round(heading)}° ${compassWord(heading)}`}
          </p>
          {compassNote && <p className="warntext">{compassNote}</p>}
          <div className="prow">
            <button className="pbtn primary" disabled={heading === null} onClick={() => {
              if (heading === null) return;
              savePlanUp(building, heading);
              setPlanUp(heading);
              setCalibrating(false);
              if (facing === "plan") { setFacing("north"); saveFacing("north"); }
            }}>Set</button>
            <button className="pbtn" onClick={() => { setCalibrating(false); setCompassNote(""); }}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}

const NO_COMPASS = "No compass reading here — North up and Turns with me need a device with a compass (an iPad or phone) and motion access allowed.";

