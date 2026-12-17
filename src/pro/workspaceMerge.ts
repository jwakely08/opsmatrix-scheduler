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
// SCHEDULES ARE NOT UNDONE BY SOMEBODY ELSE'S ROOM WORK (Josh, 2026-12-17 — a partner editing rooms
// in Max Space put a schedule's old room order back, and a deleted schedule returned):
//   • a list of ids (a schedule's room order) keeps the order of whichever device REORDERED it; the
//     other device's removals and additions (a room it merged away, the room that took its place)
//     are applied to that order, each new room beside the room it follows on the device that added
//     it. Only when both reordered does this device's order stand;
//   • a schedule one device deleted stays deleted unless the other device WORKED ON it — renamed
//     it, changed its shift or days, added rooms, reordered it. What the app re-works by itself
//     when a room's details change (its duties there, its days) does not bring a schedule back.
//
// With NO base (a tablet that never kept one, or whose copy cannot be trusted) nobody can tell who
// changed what. Then the SERVER's copy is the truth: in the main store a room or a schedule both
// hold is the server's, unless this device stamped a change on it after it last held exactly the
// server's copy (`since`) and the server's is no newer; a room or schedule only this device holds
// is kept unless its stamp says the server already knew it (then the server deleted it). Without
// `since`, and everywhere else, every record either side has is kept and the server's details win.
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

interface Ctx { tie: Tie; since?: string; main?: boolean }

const stampOf = (r: Json, ...fields: string[]): string => {
  let best = "";
  if (isObj(r)) for (const f of fields) { const v = r[f]; if (typeof v === "string" && /^\d{4}-\d\d-\d\d/.test(v) && v > best) best = v; }
  return best;
};

/** what the app re-works on a schedule by itself (dayPlan.ts settles the days; a room's details re-work its duties there) */
const SCHEDULE_FOLLOWS = new Set(["dayAuto", "dayPicks", "updatedAt", "spaceOrder", "roomTasks"]);
/** did somebody WORK ON this schedule — more than rooms leaving it and the app's own follow-up? */
function scheduleWorkedOn(mine: Json, was: Json): boolean {
  if (!isObj(mine) || !isObj(was)) return !deepEqual(mine, was);
  for (const k of new Set([...Object.keys(mine), ...Object.keys(was)])) {
    if (!SCHEDULE_FOLLOWS.has(k) && !deepEqual(mine[k], was[k])) return true;
  }
  const now = Array.isArray(mine.spaceOrder) ? mine.spaceOrder.map(String) : [];
  const then = Array.isArray(was.spaceOrder) ? was.spaceOrder.map(String) : [];
  const before = new Set(then);
  if (now.some((id) => !before.has(id))) return true;                 // a room was put on it
  const still = new Set(now);
  return !deepEqual(now, then.filter((id) => still.has(id)));          // its rooms were reordered
}

/**
 * Did somebody change this schedule itself — its name, shift, days, notes, or which rooms are on it
 * and in what order? (classicStore.ts stamps the time on a schedule saved with such a change; the
 * duties and days the app re-works by itself when a room's details change do not count.)
 */
export function scheduleTouched(mine: Json, was: Json): boolean {
  if (!isObj(mine) || !isObj(was)) return !deepEqual(mine, was);
  for (const k of new Set([...Object.keys(mine), ...Object.keys(was)])) {
    if (!SCHEDULE_FOLLOWS.has(k) && !deepEqual(mine[k], was[k])) return true;
  }
  return !deepEqual(mine.spaceOrder ?? [], was.spaceOrder ?? []);
}

function mergeRecords(base: Json[] | undefined, local: Json[], server: Json[], key: string, ctx: Ctx, path: string): Json[] {
  const idOf = (r: Json) => String((r as Record<string, Json>)[key]);
  const baseBy = new Map((base ?? []).map((r) => [idOf(r), r] as const));
  const localBy = new Map(local.map((r) => [idOf(r), r] as const));
  const serverBy = new Map(server.map((r) => [idOf(r), r] as const));
  const out: Json[] = [];
  const schedules = !!ctx.main && path === "schedules";
  const changed = (mine: Json, was: Json) => (schedules ? scheduleWorkedOn(mine, was) : !deepEqual(mine, was));
  // no base, and the list is the rooms or the schedules: the server's copy is the truth, and the
  // stamps this device put on its own changes say what is still its own
  const since = ctx.tie === "server" && ctx.main && (path === "spaces" || path === "schedules") ? ctx.since : undefined;
  // this device's order; the other device's new records follow
  for (const r of local) {
    const id = idOf(r);
    if (serverBy.has(id)) {
      const s = serverBy.get(id);
      if (since) {
        const mine = stampOf(r, "updatedAt");
        out.push(mine > since && mine >= stampOf(s, "updatedAt") ? r : s);
      } else out.push(mergeJson(baseBy.get(id), r, s, ctx.tie, ctx, path + "[]"));
    } else if (since) {
      const mine = stampOf(r, "updatedAt", "createdAt");
      if (!mine || mine > since) out.push(r);                    // new here (or nobody can say): kept
      // else: the server knew this one when the two last agreed, and no longer has it → deleted there
    }
    else if (!baseBy.has(id)) out.push(r);                       // new here
    else if (changed(r, baseBy.get(id))) out.push(r);            // deleted there, but changed here → kept
    // else: deleted there, untouched here → gone
  }
  for (const r of server) {
    const id = idOf(r);
    if (localBy.has(id)) continue;
    if (!baseBy.has(id)) out.push(r);                            // new there
    else if (changed(r, baseBy.get(id))) out.push(r);            // deleted here, but changed there → kept
  }
  return out;
}

const sameList = (a: Json[], b: Json[]) => a.length === b.length && a.every((v, i) => String(v) === String(b[i]));

/**
 * A list of ids or names (a schedule's room order). The order is the one of whichever device
 * reordered it (this device's when both did, or neither); what the other device took off comes
 * off, and what it put on goes beside the item it follows there.
 */
function mergePlainList(base: Json[] | undefined, local: Json[], server: Json[]): Json[] {
  const inBase = new Set((base ?? []).map(String));
  const inLocal = new Set(local.map(String));
  const inServer = new Set(server.map(String));
  const shared = (list: Json[]) => list.filter((v) => inBase.has(String(v)) && inLocal.has(String(v)) && inServer.has(String(v)));
  const was = shared(base ?? []);
  const serverLeads = !!base && !sameList(shared(server), was) && sameList(shared(local), was);
  const [lead, other, inLead, inOther] = serverLeads ? [server, local, inServer, inLocal] : [local, server, inLocal, inServer];
  const out = lead.filter((v) => inOther.has(String(v)) || !inBase.has(String(v)));
  const placed = new Set(out.map(String));
  other.forEach((v, i) => {
    if (inLead.has(String(v)) || inBase.has(String(v))) return;   // not new there
    // added at the end there → at the end here; added part-way → after the item it follows there
    const later = other.slice(i + 1).some((x) => placed.has(String(x)));
    let at = out.length;
    if (later) {
      at = 0;
      for (let j = i - 1; j >= 0; j--) {
        const k = out.findIndex((x) => String(x) === String(other[j]));
        if (k >= 0) { at = k + 1; break; }
      }
    }
    out.splice(at, 0, v);
    placed.add(String(v));
  });
  return out;
}

/** who wins when the very same piece differs on both sides and the base can't settle it */
export type Tie = "local" | "server";

/** combine this device's value and the server's, knowing the value both started from */
export function mergeJson(base: Json, local: Json, server: Json, tie: Tie = "local", opts: { since?: string; main?: boolean } = {}, path = ""): Json {
  const ctx: Ctx = { tie, since: opts.since, main: opts.main };
  if (deepEqual(local, server)) return local;
  if (base !== undefined) {
    if (deepEqual(local, base)) return server;
    if (deepEqual(server, base)) return local;
  }
  if (Array.isArray(local) && Array.isArray(server)) {
    const b = Array.isArray(base) ? base : undefined;
    const key = recordKey(b, local, server);
    if (key) return mergeRecords(b, local, server, key, ctx, path);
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
      if (inLocal && inServer) out[k] = mergeJson(was, local[k], server[k], tie, ctx, path ? path + "." + k : k);
      else if (inLocal) { if (was === undefined || !deepEqual(local[k], was)) out[k] = local[k]; } // removed there, unless changed here
      else if (was === undefined || !deepEqual(server[k], was)) out[k] = server[k];                  // removed here, unless changed there
    }
    return out;
  }
  return tie === "server" ? server : local; // the same field, changed on both
}

/**
 * One store's text, combined. `base` is the text both devices last agreed on (null when this
 * device holds none it can trust — then the server's copy is the truth; see the top of the file).
 * `main`: the store is the rooms and schedules (opsmatrix_v7). `since`: when this device last held
 * exactly the server's copy, by its own clock — used only without a base.
 */
export function mergeStore(base: string | null, local: string | null, server: string | null, opts: { main?: boolean; since?: string } = {}): string | null {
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
  return JSON.stringify(mergeJson(b, l, s, b === undefined ? "server" : "local", opts));
}
