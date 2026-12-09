// DRAG A BOX ACROSS THE MAP TO PICK ROOMS (Josh, 2026-12-09: "a press and drag selector where I
// can select a large group of rooms and then change or name their department").
//
// A room is in the box when its LABEL POINT is — the spot its number is drawn at. That is what
// the eye goes by ("the rooms whose numbers I boxed"), it never half-catches the neighbours a box
// merely brushes, and it is one cheap test per room on a floor of hundreds.
import { pointIn } from "./classicStore";

type Pt = { x: number; y: number };

/**
 * The rooms whose label point lies inside `quad` — the dragged box, as four corners in PLAN
 * coordinates (four, not two: on a floor turned by the compass the box is no longer square to the plan).
 */
export function roomsInBox(
  ids: Iterable<string>,
  shapes: Map<string, { c: Pt }>,
  quad: Pt[]
): string[] {
  const out: string[] = [];
  if (quad.length < 3) return out;
  for (const id of ids) {
    const sh = shapes.get(id);
    if (sh && pointIn(quad, sh.c.x, sh.c.y)) out.push(id);
  }
  return out;
}

/** this device remembers whether "Drag to select" was left on */
export const DRAG_SELECT_KEY = "om_dept_drag_select";
/** ON unless somebody on this device switched it off (Josh, 2026-12-09: it should start on) */
export function readDragSelect(): boolean {
  try { return localStorage.getItem(DRAG_SELECT_KEY) !== "0"; } catch { return true; }
}
export function writeDragSelect(on: boolean): void {
  try { localStorage.setItem(DRAG_SELECT_KEY, on ? "1" : "0"); } catch { /* storage off */ }
}
