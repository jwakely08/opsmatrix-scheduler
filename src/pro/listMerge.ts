// ⧉ Merge from the ROOM LIST (Josh, 2026-12-15: "put a merge function in the list view… as long as
// it's being detected as connected or next to each other in the map view, allow the merge, but if
// it's two rooms across from each other that aren't touching, then we do not allow the merge from
// list view").
//
// The list has no picture to look at, so it is held to the map's own test and nothing looser: the
// ticked rooms go into the room that stays ONE AT A TIME, exactly as taps on the map would
// (mergeRooms.ts), and each must be right next to what has been joined so far. There is no "merge
// anyway" here — rooms that don't touch are named and NOTHING changes; the map is where a person
// can look and decide otherwise. A room with no shape on a floor map can't be told to touch
// anything, so it is refused too.
//
// Pure: works on its own copy of the stores and hands the merged copy back, so a refusal half way
// through a corridor leaves no trace.
import { mergeRooms, type MergeStores } from "./mergeRooms";
import { neighbours, pixelsPerFoot } from "./whereOnFloor";
import type { ClassicSpace } from "./classicStore";
import type { Rules } from "./rules";
import type { StudioSet } from "./studioSets";
import type { XY } from "./planSnap";

/** the most rooms one list merge takes — a floor's corridor is a few dozen pieces at the very most */
export const LIST_MERGE_MAX = 60;

export type ListMergeResult =
  | {
    ok: true;
    /** the stores with the merge made — save these */
    stores: MergeStores;
    /** the room that stayed, as it is now */
    keep: ClassicSpace;
    /** the rooms that went into it, as they were, in the order they were joined */
    merged: ClassicSpace[];
    plansChanged: boolean;
    routesChanged: boolean;
    floorCareChanged: boolean;
    setsChanged: StudioSet[];
    /** it goes all the way around other rooms (they stay their own rooms) */
    wraps: boolean;
  }
  /** `apart`: ids of the ticked rooms that don't touch the room that stays, through the other ticked rooms */
  | { ok: false; reason: string; apart?: string[] };

const word = (sp: ClassicSpace | undefined) => {
  const n = String(sp?.roomNumber ?? "").trim() || String(sp?.roomName ?? "").trim();
  return n ? `Room ${n}` : "a room with no number";
};

/** "A", "A and B", "A, B and C" */
export const listWords = (names: string[]) =>
  (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

const hasShape = (sp: ClassicSpace | undefined): boolean =>
  Array.isArray(sp?.visualPts) && (sp!.visualPts as unknown[]).length >= 3;

/**
 * Can this room be ticked for a list merge at all? "" = yes; otherwise the reason, in plain words.
 * (Whether it TOUCHES the others is only known once they are all picked — mergeFromList says.)
 */
export function cantListMerge(sp: ClassicSpace | undefined): string {
  if (!sp) return "That room isn't in Max Space anymore.";
  if (!hasShape(sp)) return "not on a floor map, so the list can't tell what it touches";
  return "";
}

/**
 * Merge `otherIds` into `keepId` — only when every one of them touches the room that stays, directly
 * or through the other ticked rooms, by the map's own test. Refused → nothing changed anywhere.
 */
export function mergeFromList(
  storesIn: MergeStores,
  keepId: string,
  otherIds: string[],
  rules: Rules,
  now = new Date().toISOString()
): ListMergeResult {
  const others = [...new Set(otherIds)].filter((id) => id && id !== keepId);
  if (!others.length) return { ok: false, reason: "Tick at least two rooms: the room that stays, then each room to add to it." };
  if (others.length + 1 > LIST_MERGE_MAX) {
    return { ok: false, reason: `That is ${others.length + 1} rooms — merge up to ${LIST_MERGE_MAX} at a time.` };
  }
  const before = storesIn.data.v7.spaces ?? [];
  const find = (id: string) => before.find((s) => s.id === id);
  const keep0 = find(keepId);
  if (!keep0 || others.some((id) => !find(id))) return { ok: false, reason: "One of those rooms isn't in Max Space anymore. Start over." };
  const picked = [keep0, ...others.map((id) => find(id)!)];
  const shapeless = picked.filter((sp) => !hasShape(sp));
  if (shapeless.length) {
    return {
      ok: false, apart: shapeless.map((s) => s.id),
      reason: `${listWords(shapeless.map(word))} ${shapeless.length === 1 ? "has" : "have"} no shape on a floor map, so the list can't tell ` +
        `whether ${shapeless.length === 1 ? "it touches" : "they touch"} the others. Nothing was merged.`
    };
  }
  const planIds = new Set(picked.map((sp) => String(sp.visualPlanId ?? "")));
  if (planIds.size > 1) {
    return { ok: false, reason: "Those rooms are on different floor maps — only rooms on the same floor, right next to each other, can merge. Nothing was merged." };
  }

  // the order to try them in: outward from the room that stays, each one touching what came before
  // (the Where column's own wall test — only a hint for the order; the map's test below decides)
  const planId = [...planIds][0];
  const plan = storesIn.data.plans.find((p) => String(p.id) === planId);
  const onPlan = before.filter((sp) => String(sp.visualPlanId ?? "") === planId && hasShape(sp));
  const near = neighbours(
    picked.map((sp) => ({ id: sp.id, pts: sp.visualPts as XY[] })),
    pixelsPerFoot(onPlan.map((sp) => ({ pts: sp.visualPts as XY[], squareFeet: sp.squareFeet })), plan?.ratio)
  );
  const order: string[] = [];
  const seen = new Set<string>([keepId]);
  const queue = [keepId];
  while (queue.length) {
    for (const id of near.get(queue.shift()!) ?? []) {
      if (seen.has(id)) continue;
      seen.add(id); order.push(id); queue.push(id);
    }
  }
  for (const id of others) if (!seen.has(id)) order.push(id);

  const stores: MergeStores = JSON.parse(JSON.stringify(storesIn));
  const merged: ClassicSpace[] = [];
  const sets = new Map<string, StudioSet>();
  let plansChanged = false, routesChanged = false, floorCareChanged = false, wraps = false;
  let left = order;
  // one room at a time, as taps on the map would; a room that doesn't touch yet is tried again
  // once more of the others have gone in (the hint order is usually right first time)
  while (left.length) {
    const waiting: string[] = [];
    let joined = 0;
    for (const id of left) {
      const res = mergeRooms(stores, keepId, [id], rules, now);
      if (res.ok) {
        merged.push(...res.merged);
        plansChanged ||= res.plansChanged;
        routesChanged ||= res.routesChanged;
        floorCareChanged ||= res.floorCareChanged;
        for (const s of res.setsChanged) sets.set(String(s.id), s);
        wraps ||= res.wraps > 0;
        joined++;
      } else if (res.canForce) {
        waiting.push(id);
      } else {
        return { ok: false, reason: `${res.reason} Nothing was merged.` };
      }
    }
    if (waiting.length && !joined) {
      const names = waiting.map((id) => word(find(id)));
      const one = waiting.length === 1;
      const alone = waiting.length === others.length;
      return {
        ok: false, apart: waiting,
        reason: `${listWords(names)} ${one ? "doesn't" : "don't"} touch ${word(keep0)}` +
          (alone ? "" : " or any of the other ticked rooms") + " on the floor map, so nothing was merged. " +
          `Untick ${one ? "it" : "them"} — or, if ${one ? "it really is" : "they really are"} the same space, merge ${one ? "it" : "them"} on the Map View, where you can see the rooms.`
      };
    }
    left = waiting;
  }
  const keep = (stores.data.v7.spaces ?? []).find((s) => s.id === keepId)!;
  return { ok: true, stores, keep, merged, plansChanged, routesChanged, floorCareChanged, setsChanged: [...sets.values()], wraps };
}
