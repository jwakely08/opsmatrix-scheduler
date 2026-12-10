// THE FLOOR MAP FOLLOWS THE ROOMS. A room's own outline (`visualPts`) is what every map in the app
// draws; the floor-map record (`opsmatrix_v7_plans → rooms`) keeps a copy of each outline for the
// classic Floor Plans page and — on a map whose picture is drawn from its rooms — for the picture
// itself. ▦ Split, ⤺ Unmerge and the History page's undo change rooms; this brings the copy along.
//
// It is also how a split or an unmerge made on a Scheduler's tablet reaches the other devices:
// that login may not send floor plans (roleGuard.ts), so they arrive as rooms only, each stamped
// `reshapedAt`; `followRoomsOnDevice` (run when the app opens and when the other device's work
// arrives, beside followMerges) finishes the job on each device from that stamp.
//
// Not touched: the Calibration Editor's saved drawings — they may hold work that hasn't been
// shipped, so nothing rewrites them from here.
// Pure except followRoomsOnDevice. Tested in splitRoom.test.ts.
import type { ClassicPlan, ClassicSpace } from "./classicStore";
import { drawRoomsPicture } from "../bridge/aiPlanImport";

type XY = { x: number; y: number };
const usable = (pts: unknown): pts is XY[] =>
  Array.isArray(pts) && pts.length >= 3 && pts.every((p) => p && Number.isFinite((p as XY).x) && Number.isFinite((p as XY).y));
const same = (a: unknown, b: XY[]): boolean =>
  Array.isArray(a) && a.length === b.length && a.every((p, i) => p && Math.abs((p as XY).x - b[i].x) < 1e-6 && Math.abs((p as XY).y - b[i].y) < 1e-6);

/** a plan whose picture is drawn from its own room outlines (CAD reading, rebuilt maps) */
const drawnFromRooms = (plan: ClassicPlan): boolean =>
  typeof plan.img === "string" && plan.img.startsWith("data:image/svg+xml") &&
  (plan.source === "ai-plan-read" || plan.source === "rebuilt-from-rooms");

type PlanRoom = { spaceId: string; pts: XY[]; by?: string };

/**
 * Make each floor map's copy agree with these rooms (`ids`): a room's outline is updated or added;
 * an outline this file added for a room that is gone is taken away (whichever rooms were asked for). Maps with no outline list are
 * left alone. Changes `plans` in place; true = something changed.
 */
export function syncPlansToRooms(plans: ClassicPlan[], spaces: ClassicSpace[], ids: Iterable<string>): boolean {
  const want = new Set(ids);
  const live = new Map(spaces.map((s) => [String(s.id), s] as const));
  let changed = false;
  for (const plan of plans) {
    if (!Array.isArray(plan.rooms)) continue;
    let touched = false;
    const rooms: PlanRoom[] = [];
    const seen = new Set<string>();
    for (const r of plan.rooms as PlanRoom[]) {
      const sp = live.get(String(r.spaceId));
      if (!sp) {
        // an outline put here for a room that has since gone (a split that was undone)
        if (r.by === "rooms") { touched = true; continue; }
        rooms.push(r);
        continue;
      }
      seen.add(String(r.spaceId));
      if (want.has(sp.id) && String(sp.visualPlanId ?? "") === String(plan.id) && usable(sp.visualPts) && !same(r.pts, sp.visualPts)) {
        rooms.push({ ...r, pts: sp.visualPts.map((p) => ({ x: p.x, y: p.y })) });
        touched = true;
      } else rooms.push(r);
    }
    for (const id of want) {
      const sp = live.get(id);
      if (!sp || seen.has(id) || String(sp.visualPlanId ?? "") !== String(plan.id) || !usable(sp.visualPts)) continue;
      rooms.push({ spaceId: id, pts: sp.visualPts.map((p) => ({ x: p.x, y: p.y })), by: "rooms" });
      touched = true;
    }
    if (!touched) continue;
    plan.rooms = rooms;
    if (drawnFromRooms(plan)) {
      const ratio = Number(plan.ratio);
      plan.img = drawRoomsPicture(rooms.filter((r) => usable(r.pts)).map((r) => r.pts), plan.w, plan.h, ratio > 0 ? ratio : null);
    }
    changed = true;
  }
  return changed;
}

/** the rooms a split or an unmerge has reshaped (on this device or another) */
export const reshapedIds = (spaces: ClassicSpace[]): string[] =>
  spaces.filter((s) => typeof s.reshapedAt === "string" && s.reshapedAt).map((s) => String(s.id));

/** rooms reshaped on another device, finished on this one's floor maps. Safe to run any number of times. */
export function followRoomsOnDevice(store: Pick<Storage, "getItem" | "setItem"> = localStorage): number {
  try {
    const v7 = JSON.parse(store.getItem("opsmatrix_v7") ?? "null");
    if (!v7 || !Array.isArray(v7.spaces)) return 0;
    const ids = reshapedIds(v7.spaces);
    const plans = JSON.parse(store.getItem("opsmatrix_v7_plans") ?? "[]");
    if (!Array.isArray(plans)) return 0;
    if (!syncPlansToRooms(plans, v7.spaces, ids)) return 0;
    store.setItem("opsmatrix_v7_plans", JSON.stringify(plans));
    return 1;
  } catch {
    return 0; // never block the app
  }
}
