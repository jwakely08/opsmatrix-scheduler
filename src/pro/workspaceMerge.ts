// TWO TABLETS, ONE WORKSPACE (Josh, 2026-12-05: "a partner working with me… both editing at once").
//
// The sync engine sends whole stores (all the rooms are one store). When two devices both changed
// the same store, picking one side throws the other's work away. This module combines them
// instead, piece by piece, against the copy both devices last agreed on (the BASE):
//
//   • a piece only one device changed → that device's version;
//   • a list of records (rooms, schedules, plans — anything with an id) → record by record, and
//     inside a record field by field: one walker's floor type and the other's fixture count on
//     the same room both survive;
//   • a record one device deleted and the other left alone → deleted; deleted here but CHANGED
//     there → kept (an edit is never silently lost to a delete);
//   • the very same field changed on both → THIS device's value (it is the one saving now).
//
// With NO base (a tablet that never kept one) nobody can tell who changed what. Then every record
// either side has is kept, and where a detail differs the SERVER's wins: this device may lose the
// few edits it hadn't saved, but it can never wipe out everything the other tablet did since.
//
// Pure — no storage, no network. workspaceMerge.test.ts.

type Json = unknown;
const isObj = (v: Json): v is Record<string, Json> => !!v && typeof v === "object" && !Array.isArray(v);

export function deepEqual(a: Json, b: Json): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const bb = b as Json[];
    if (a.length !== bb.length) return false;
    for (let i = 0; i < a.length; i++) if (!deepEqual(a[i], bb[i])) return false;
    return true;
  }
  const ao = a as Record<string, Json>, bo = b as Record<string, Json>;
  const ak = Object.keys(ao), bk = Object.keys(bo);
  if (ak.length !== bk.length) return false;
  for (const k of ak) {
    if (!Object.prototype.hasOwnProperty.call(bo, k) || !deepEqual(ao[k], bo[k])) return false;
  }
  return true;
}

/** the field that names a record in a list: rooms/schedules/plans use `id`, a plan's room outlines `spaceId` */
function recordKey(...lists: (Json[] | undefined)[]): string | null {
  for (const key of ["id", "spaceId"]) {
    let any = false, ok = true;
    for (const list of lists) {
      if (!list) continue;
      const seen = new Set<string>();
      for (const item of list) {
        any = true;
        const id = isObj(item) ? item[key] : undefined;
        if ((typeof id !== "string" && typeof id !== "number") || id === "" || seen.has(String(id))) { ok = false; break; }
        seen.add(String(id));
      }
      if (!ok) break;
    }
    if (any && ok) return key;
  }
  return null;
}

const isPlainList = (list: Json[] | undefined) =>
  !list || (list.every((v) => typeof v === "string" || typeof v === "number") && new Set(list.map(String)).size === list.length);

function mergeRecords(base: Json[] | undefined, local: Json[], server: Json[], key: string, tie: Tie): Json[] {
  const idOf = (r: Json) => String((r as Record<string, Json>)[key]);
  const baseBy = new Map((base ?? []).map((r) => [idOf(r), r] as const));
  const localBy = new Map(local.map((r) => [idOf(r), r] as const));
  const serverBy = new Map(server.map((r) => [idOf(r), r] as const));
  const out: Json[] = [];
  // this device's order; the other device's new records follow
  for (const r of local) {
    const id = idOf(r);
    if (serverBy.has(id)) out.push(mergeJson(baseBy.get(id), r, serverBy.get(id), tie));
    else if (!baseBy.has(id)) out.push(r);                       // new here
    else if (!deepEqual(r, baseBy.get(id))) out.push(r);         // deleted there, but changed here → kept
    // else: deleted there, untouched here → gone
  }
  for (const r of server) {
    const id = idOf(r);
    if (localBy.has(id)) continue;
    if (!baseBy.has(id)) out.push(r);                            // new there
    else if (!deepEqual(r, baseBy.get(id))) out.push(r);         // deleted here, but changed there → kept
  }
  return out;
}

/** a list of ids or names (a schedule's room order): this device's order, minus what the other removed, plus what it added */
function mergePlainList(base: Json[] | undefined, local: Json[], server: Json[]): Json[] {
  const inBase = new Set((base ?? []).map(String));
  const inLocal = new Set(local.map(String));
  const inServer = new Set(server.map(String));
  const out = local.filter((v) => inServer.has(String(v)) || !inBase.has(String(v)));
  for (const v of server) if (!inLocal.has(String(v)) && !inBase.has(String(v))) out.push(v);
  return out;
}

/** who wins when the very same piece differs on both sides and the base can't settle it */
export type Tie = "local" | "server";

/** combine this device's value and the server's, knowing the value both started from */
export function mergeJson(base: Json, local: Json, server: Json, tie: Tie = "local"): Json {
  if (deepEqual(local, server)) return local;
  if (base !== undefined) {
    if (deepEqual(local, base)) return server;
    if (deepEqual(server, base)) return local;
  }
  if (Array.isArray(local) && Array.isArray(server)) {
    const b = Array.isArray(base) ? base : undefined;
    const key = recordKey(b, local, server);
    if (key) return mergeRecords(b, local, server, key, tie);
    if (isPlainList(b) && isPlainList(local) && isPlainList(server)) return mergePlainList(b, local, server);
    return tie === "server" ? server : local;
  }
  if (isObj(local) && isObj(server)) {
    const b = isObj(base) ? base : undefined;
    const out: Record<string, Json> = {};
    const keys = new Set([...Object.keys(local), ...Object.keys(server)]);
    for (const k of keys) {
      const inLocal = Object.prototype.hasOwnProperty.call(local, k);
      const inServer = Object.prototype.hasOwnProperty.call(server, k);
      const was = b && Object.prototype.hasOwnProperty.call(b, k) ? b[k] : undefined;
      if (inLocal && inServer) out[k] = mergeJson(was, local[k], server[k], tie);
      else if (inLocal) { if (was === undefined || !deepEqual(local[k], was)) out[k] = local[k]; } // removed there, unless changed here
      else if (was === undefined || !deepEqual(server[k], was)) out[k] = server[k];                  // removed here, unless changed there
    }
    return out;
  }
  return tie === "server" ? server : local; // the same field, changed on both
}

/**
 * One store's text, combined. `base` is the text both devices last agreed on (null when this
 * device never kept one — then nothing can be told as deleted, and both sides' records are kept).
 */
export function mergeStore(base: string | null, local: string | null, server: string | null): string | null {
  if (local === server) return local;
  if (server === null || server === undefined) return local;
  if (local === null || local === undefined) return base === null || base === undefined || base !== server ? server : null;
  if (base !== null && base !== undefined) {
    if (local === base) return server;
    if (server === base) return local;
  }
  let l: Json, s: Json, b: Json;
  try { l = JSON.parse(local); s = JSON.parse(server); } catch { return local; } // not JSON (the demo stamp): this device's
  try { b = base === null || base === undefined ? undefined : JSON.parse(base); } catch { b = undefined; }
  return JSON.stringify(mergeJson(b, l, s, b === undefined ? "server" : "local"));
}
