// 🔎 FIND A ROOM (Josh, 2026-12-15: "a feature in space where you can look up a room number and
// it finds the room for you"). Pure: which rooms a typed number means, best match first. The box
// itself is RoomFinder.tsx; MapsApp takes the map to the room that is picked.
import type { ClassicPlan, ClassicSpace } from "./classicStore";

/** letters and digits only, lower case — so "E2-2040", "e2 2040" and "E22040" are the same thing typed */
export function plainKey(text: unknown): string {
  return String(text ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export interface RoomHit {
  space: ClassicSpace;
  /** 0 the number exactly · 1 the number starts with it · 2 ends with it · 3 has it inside · 4 only the name has it */
  rank: number;
}

/**
 * The rooms a typed room number means, best first: the number exactly, then numbers that start
 * with it, end with it ("2040" finds "E2-2040"), or hold it; a room whose NAME holds it comes last.
 * `total` counts every match, so the box can say how many more there are.
 */
export function findRooms(spaces: ClassicSpace[], typed: string, limit = 12): { hits: RoomHit[]; total: number } {
  const q = plainKey(typed);
  if (!q) return { hits: [], total: 0 };
  const all: RoomHit[] = [];
  for (const space of spaces) {
    const num = plainKey(space.roomNumber);
    const rank = num === q ? 0 : num.startsWith(q) ? 1 : num.endsWith(q) ? 2 : num.includes(q) ? 3
      : plainKey(space.roomName).includes(q) ? 4 : -1;
    if (rank >= 0) all.push({ space, rank });
  }
  const text = (v: unknown) => String(v ?? "");
  all.sort((a, b) => a.rank - b.rank
    || text(a.space.roomNumber).localeCompare(text(b.space.roomNumber), undefined, { numeric: true })
    || text(a.space.building).localeCompare(text(b.space.building), undefined, { numeric: true })
    || text(a.space.floor).localeCompare(text(b.space.floor), undefined, { numeric: true }));
  return { hits: all.slice(0, limit), total: all.length };
}

/** the floor plan a room is drawn on — null when it has no shape on any plan (it cannot be shown on a map) */
export function planOfRoom(space: ClassicSpace, plans: ClassicPlan[]): ClassicPlan | null {
  if ((space.visualPts?.length ?? 0) < 3 || !space.visualPlanId) return null;
  return plans.find((p) => p.id === space.visualPlanId) ?? null;
}

/** "Main Hospital · Floor 2 · Cardiology" — where a room is, for telling two rooms with one number apart */
export function roomPlaceWords(space: ClassicSpace): string {
  const floor = String(space.floor ?? "").trim();
  return [String(space.building ?? "").trim(), floor ? (/floor|level|lower|basement|ground|mezz|roof|penthouse/i.test(floor) ? floor : `Floor ${floor}`) : "",
    String(space.department ?? "").trim()].filter(Boolean).join(" · ");
}
