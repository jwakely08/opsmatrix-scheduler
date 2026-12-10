// BUILDING-SYSTEMS ROOMS (Josh, 2026-12-10): "not just the electrical mechanical and things like
// that … plumbing rooms or fire alarm rooms, anything that's not a room that would have function
// needs to be listed as uncleanable, verified, and put into a department called mechanical. And
// … all mechanical rooms could have some sort of color designation, like a dark gray."
//
// A room that holds the building's equipment — power, plumbing, fire protection, air, data, lifts'
// machinery, the shafts between floors — is not a room EVS cleans. This module knows such a room
// by its NAME, says which of the four not-cleaned types it is, and files every one of them, on
// every floor, under the department "Mechanical":
//   • typed as a not-cleaned type (so it is verified as it stands — classicStore.spaceIncomplete);
//   • department "Mechanical";
//   • ONCE per room (it is marked): a room somebody then moves or re-types by hand stays theirs.
// Shell Space and Roof are not cleaned either, but they are not equipment — they keep their type
// and whatever department they have.
//
// Pure — no storage. buildingSystems.test.ts.
import { applyRoomType, refreshScheduleCoverage, type ClassicData, type ClassicSpace } from "./classicStore";
import { typeIdFromLabelStrict, type Rules } from "./rules";
import { buildingSystemsTypeId, SYSTEMS_TYPE_IDS, type SystemsTypeId } from "./systemsNames";

export const MECHANICAL_DEPT = "Mechanical";
/** the mark a room carries once this has filed it */
export const SYSTEMS_FIX = "building-systems-2026-12-10";

export { buildingSystemsTypeId, SYSTEMS_TYPE_IDS, NOT_CLEANED_GRAY, type SystemsTypeId } from "./systemsNames";

/** a room that IS building systems: by its type, whatever it is called */
export function isSystemsRoom(rules: Rules, sp: Pick<ClassicSpace, "roomType">): boolean {
  const id = typeIdFromLabelStrict(rules, String(sp.roomType ?? ""));
  return !!id && (SYSTEMS_TYPE_IDS as string[]).includes(id);
}

export interface SystemsFiling { id: string; typeId?: SystemsTypeId; department?: true }

/**
 * What filing would change, changing nothing: each room that is (or is named like) a building-
 * systems room and has not been filed yet, with the type it should become (when it is not one of
 * the four already) and whether its department should become "Mechanical".
 * Left alone: a room already marked; a room somebody ticked "Cleanable" on by hand.
 */
export function buildingSystemsPlan(spaces: ClassicSpace[], rules: Rules): SystemsFiling[] {
  const have = new Set(rules.roomTypes.map((rt) => rt.id));
  const out: SystemsFiling[] = [];
  for (const sp of spaces) {
    if (sp.sysFix === SYSTEMS_FIX) continue;
    if (String(sp.cleanability ?? "").toLowerCase() === "cleanable") continue;
    let typeId: SystemsTypeId | undefined;
    if (!isSystemsRoom(rules, sp)) {
      const src = sp.source as { roomName?: unknown } | undefined;
      const named = buildingSystemsTypeId(String(sp.roomName ?? "").trim() || src?.roomName);
      if (!named || !have.has(named)) continue;
      typeId = named;
    }
    const department = String(sp.department ?? "").trim().toLowerCase() !== MECHANICAL_DEPT.toLowerCase();
    if (!typeId && !department) continue;
    out.push({ id: sp.id, ...(typeId ? { typeId } : {}), ...(department ? { department: true as const } : {}) });
  }
  return out;
}

/** File them (see the top of this file). Returns how many rooms changed. */
export function fileBuildingSystems(data: ClassicData, rules: Rules): number {
  const plan = buildingSystemsPlan(data.v7.spaces ?? [], rules);
  if (!plan.length) return 0;
  const byId = new Map((data.v7.spaces ?? []).map((sp) => [sp.id, sp]));
  const now = new Date().toISOString();
  for (const f of plan) {
    const sp = byId.get(f.id);
    if (!sp) continue;
    if (f.typeId) applyRoomType(sp, f.typeId, rules);
    if (f.department) sp.department = MECHANICAL_DEPT;
    sp.sysFix = SYSTEMS_FIX;
    sp.updatedAt = now;
  }
  refreshScheduleCoverage(data, rules, plan.map((f) => f.id));
  return plan.length;
}
