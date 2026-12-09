// WHO IS USING THIS DEVICE, AND WHAT MAY THEY CHANGE?
//
// Josh, 2026-12-07: "I want my login to have the admin access, and the second login to have just
// scheduling access. Can't change any of the scope or the admin settings or anything like that.
// They can't delete buildings or floor plans or anything."
//
//   • LOCAL build (no sign-in — the demo): the device owner is the administrator.
//   • SIGN-IN build: the signed-in profile's role decides.
//       director   = ADMIN      everything.
//       supervisor = SCHEDULER  the day's work — room details, Rover, Clone, Rename, departments,
//                               MERGING rooms on the map (Josh, 2026-12-09: "They've been trained
//                               how to use merge, so they should at least be able to use it" —
//                               it is part of validating space), schedules and routes, printing,
//                               exporting a schedule. NOT Scope, Admin Settings, Workload
//                               Intelligence, Exporting setup, backup or restore; NOT uploading,
//                               re-drawing or deleting a floor plan; NOT deleting rooms, floors or
//                               buildings.
//       staff      = VIEW ONLY  looks, changes nothing.
//
// THREE LAYERS, on purpose: the screens leave out what a role can't do (this file's `can`); the sync
// engine never uploads a scheduler's change to a protected part — it puts the organization's copy
// back (roleGuard.ts); and the database refuses it (migration 0007). The first is what people see;
// the other two are why a stray button or an old tab can't get around it.
//
// To change what a scheduler may do, change SCHEDULER below — and PROTECTED_STORES in roleGuard.ts
// if it is a whole store.
import { cloudConfigured } from "./cloudConfig";
import { keptProfile, storedSession } from "./deviceSession";

export type AccountRole = "owner" | "director" | "supervisor" | "staff";

/** something a person may or may not be allowed to do */
export type Ability =
  | "settings"       // Scope, Admin Settings, Workload Intelligence, Exporting setup, backup / restore
  | "floorplans"     // upload, re-draw (Calibration Editor) or delete a floor plan
  | "delete-spaces"  // delete rooms, floors, buildings
  | "merge-spaces"   // ⧉ Merge on the map: two rooms become one (a room goes, but nothing is lost)
  | "rooms"          // room details, Rover, Clone, Rename, departments, add a room
  | "schedules";     // schedules, routes, who cleans what

const SCHEDULER: readonly Ability[] = ["rooms", "schedules", "merge-spaces"];

export function can(role: AccountRole, what: Ability): boolean {
  if (role === "owner" || role === "director") return true;
  if (role === "supervisor") return SCHEDULER.includes(what);
  return false;
}

/** the plain word for a role, as people see it */
export function roleName(role: string): string {
  return role === "owner" || role === "director" ? "Admin"
    : role === "supervisor" ? "Scheduler"
      : role === "staff" ? "View only" : "";
}

export function canEditFormula(role: AccountRole): boolean {
  return role === "owner" || role === "director";
}

const asRole = (r: unknown): AccountRole =>
  r === "director" ? "director" : r === "supervisor" ? "supervisor" : "staff";

/** told to every open screen when the server confirms (or changes) who this is */
export const ROLE_EVENT = "opsmatrix:role";

/**
 * The role, right now, from this device alone — no waiting, works offline. It is what the server
 * said the last time it was asked (deviceSession.ts keeps it); with no sign-in on the device it is
 * the least: view only.
 */
export function currentRole(): AccountRole {
  if (!cloudConfigured) return "owner";
  const s = storedSession();
  const p = keptProfile();
  return s && p && s.userId === p.userId ? asRole(p.role) : "staff";
}

/** ask the server when it can be reached; otherwise what it said last time (CloudGate keeps that) */
export async function fetchAccountRole(): Promise<AccountRole> {
  if (!cloudConfigured) return "owner";
  try {
    const { cloud } = await import("./cloud");
    const sb = cloud();
    if (!sb) return currentRole();
    const { data } = await sb.auth.getSession();
    if (!data.session) return currentRole();
    const prof = await sb.from("profiles").select("role")
      .eq("user_id", data.session.user.id).maybeSingle();
    if (prof.error || !prof.data) return currentRole(); // can't reach it: what it said last time
    return asRole(prof.data.role);
  } catch {
    return currentRole();
  }
}
