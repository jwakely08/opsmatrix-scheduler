// WHAT A SCHEDULER'S DEVICE MAY SEND (Josh, 2026-12-07: the second login "can't change any of the
// scope or the admin settings… can't delete buildings or floor plans or anything").
//
// The screens already leave those things out for a scheduler (accountRole.ts). This is the layer
// under the screens, used by the sync engine, so that a stray button, an old tab or a page that
// was never fitted with the rule can't send such a change to the organization:
//
//   • PROTECTED_STORES — Scope's rules, the floor plans, the Calibration Editor's drafts, the
//     room-name dictionary. A scheduler's device never uploads these; when the organization's copy
//     changes, it simply replaces the device's.
//   • inside the main store (rooms, schedules, people, settings) a scheduler's copy is corrected
//     before it is sent, against the copy last agreed with the server:
//       – a room that was there and is gone is PUT BACK (no deleting rooms, floors, buildings) —
//         unless it was MERGED into a room that is still there (that room's `mergedFrom` names
//         it; mergeRooms.ts). Josh, 2026-12-09: the scheduler login merges rooms. The floor map's
//         own picture is in a protected store and is NOT sent from this device; every device
//         finishes the merge on its own copy from the rooms (followMerges) — or it was made by
//         ▦ Split from a room that is still there (`splitFrom`), i.e. a split taken back;
//       – the shifts are the organization's;
//       – every setting the organization has keeps the organization's value — except the
//         department colors, which belong to the day's work.
//     Everything else a scheduler did — room details, schedules, people — goes through untouched.
//
// The database repeats the first rule (migration 0007), so it holds even against a device that
// ignores this file. Pure — roleGuard.test.ts.
import { deepEqual } from "./workspaceMerge";

export const PROTECTED_STORES: readonly string[] = [
  "opsmatrix_fusion_rules",
  "opsmatrix_v7_plans",
  "opsmatrix_fusion_planstudio",
  "opsmatrix_fusion_aliases"
];

/** settings a scheduler's own work is allowed to change */
// …and the history log: a scheduler's changes are written into it like anybody's (history.ts)
const SCHEDULER_SETTINGS: readonly string[] = ["departmentColors", "changeLog"];

/** the roles whose uploads are held to the rules above */
export const isGuarded = (role: string): boolean => role === "supervisor";

/** may this role upload this store at all? */
export function mayPush(role: string, key: string): boolean {
  return !isGuarded(role) || !PROTECTED_STORES.includes(key);
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * A scheduler's main store, corrected against the last-agreed copy. Returns `local` itself — the
 * very same string — when there is nothing to correct, so "nothing changed" stays cheap to see.
 * `fixed` says, in plain words, what was put back (for the person, and for the tests).
 */
export function guardMainStore(local: string, base: string | null): { content: string; fixed: string[] } {
  const untouched = { content: local, fixed: [] as string[] };
  if (base === null) return untouched; // nothing agreed yet — nothing to hold it to
  let l: unknown, b: unknown;
  try { l = JSON.parse(local); b = JSON.parse(base); } catch { return untouched; }
  if (!isObj(l) || !isObj(b)) return untouched;
  const fixed: string[] = [];

  // rooms: none may disappear
  const baseSpaces = Array.isArray(b.spaces) ? (b.spaces as unknown[]).filter(isObj) : [];
  if (baseSpaces.length) {
    const localSpaces = Array.isArray(l.spaces) ? (l.spaces as unknown[]) : [];
    const have = new Set(localSpaces.filter(isObj).map((s) => String(s.id)));
    // merged into a room that is still here: gone on purpose, and nothing of it is lost
    const merged = new Set<string>();
    for (const s of localSpaces.filter(isObj)) {
      if (Array.isArray(s.mergedFrom)) for (const id of s.mergedFrom) merged.add(String(id));
    }
    // made by ▦ Split from a room that is still here, and taken back (↶ Undo the split): its floor
    // went back to that room (splitRoom.ts `splitFrom`)
    const unsplit = (s: Obj) => typeof s.splitFrom === "string" && s.splitFrom !== "" && have.has(s.splitFrom);
    const gone = baseSpaces.filter((s) => s.id !== undefined && !have.has(String(s.id)) && !merged.has(String(s.id)) && !unsplit(s));
    if (gone.length) {
      l.spaces = [...localSpaces, ...gone];
      fixed.push(gone.length === 1 ? "1 deleted room was put back" : `${gone.length} deleted rooms were put back`);
    }
  }

  // shifts: the organization's
  if (b.shifts !== undefined && !deepEqual(l.shifts, b.shifts)) {
    l.shifts = b.shifts;
    fixed.push("the shifts were put back");
  }

  // settings: every one the organization has keeps its value (new ones are left alone)
  if (isObj(b.settings)) {
    const ls: Obj = isObj(l.settings) ? { ...l.settings } : {};
    let touched = false;
    for (const k of Object.keys(b.settings)) {
      if (SCHEDULER_SETTINGS.includes(k) || k === "maxApiKey") continue;
      if (!deepEqual(ls[k], b.settings[k])) { ls[k] = b.settings[k]; touched = true; }
    }
    if (touched) { l.settings = ls; fixed.push("the settings were put back"); }
  }

  return fixed.length ? { content: JSON.stringify(l), fixed } : untouched;
}
