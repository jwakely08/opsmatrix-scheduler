// A DEVICE NEVER SENDS AN EMPTIED WORKSPACE (2026-12-28).
//
// That morning one device came up without its rooms (public/storage-room.js could not open the
// device's storage on one page load) and the sync sent the emptiness to the organization: 2,521
// rooms and 51 schedules gone from every device, back only because a backup file had been
// downloaded the night before. storage-room.js now stops instead of starting empty; this is the
// second lock, on the way OUT of the device, and it does not care how the device got that way.
//
// The rule: the main store about to be sent is compared with the organization's copy it would
// replace. If most of the rooms, or most of the schedules, are gone, it is NOT sent — the
// organization's copy is put back on this device instead (syncEngine.ts). Nobody removes half a
// hospital's rooms in one step (Josh: "I would never ask to remove rooms from the program"); the
// one deliberate way to do it — Restore from a backup — says so first (ALLOW_SHRINK_KEY).

/** set by "Restore from a backup": the next save may be much smaller than the organization's copy */
export const ALLOW_SHRINK_KEY = "opsmatrix_allow_shrink";

/** too few to judge: a new workspace, a demo, a test building */
const ROOMS_FLOOR = 20;
const SCHEDULES_FLOOR = 6;

export interface MainCounts { rooms: number; schedules: number }

/** how many rooms and schedules a main store's text holds; null when it has none to read */
export function mainCounts(content: string | null | undefined): MainCounts | null {
  if (content === null || content === undefined) return null;
  try {
    const v7 = JSON.parse(content) as { spaces?: unknown; schedules?: unknown } | null;
    if (!v7 || typeof v7 !== "object") return { rooms: 0, schedules: 0 };
    return {
      rooms: Array.isArray(v7.spaces) ? v7.spaces.length : 0,
      schedules: Array.isArray(v7.schedules) ? v7.schedules.length : 0
    };
  } catch {
    return { rooms: 0, schedules: 0 };
  }
}

/**
 * Would sending `after` in place of `before` throw away most of the organization's rooms or
 * schedules? `before` unreadable or small → false (nothing to protect). `after` missing counts as empty.
 */
export function lostMostOfIt(before: string | null | undefined, after: string | null | undefined): boolean {
  const b = mainCounts(before);
  if (!b) return false;
  const a = mainCounts(after) ?? { rooms: 0, schedules: 0 };
  if (b.rooms >= ROOMS_FLOOR && a.rooms * 2 < b.rooms) return true;
  if (b.schedules >= SCHEDULES_FLOOR && a.schedules * 2 < b.schedules) return true;
  return false;
}
