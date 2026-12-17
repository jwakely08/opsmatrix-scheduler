import { describe, it, expect } from "vitest";
import { decideSync, changedStores, type SyncMeta } from "./syncEngine";
import { collectWorkspace, snapshotFingerprint, storeHash } from "./workspaceStore";

const fp = (stores: Record<string, string>) => snapshotFingerprint(stores);

describe("decideSync — the whole truth table", () => {
  const stores = { opsmatrix_v7: '{"spaces":[]}' };
  const baseMeta = (over: Partial<SyncMeta> = {}): SyncMeta => ({
    rev: 5, fingerprint: fp(stores), hashes: { opsmatrix_v7: storeHash(stores.opsmatrix_v7) }, ...over
  });

  it("new device, org already has data → first-pull (never clobber the org)", () => {
    expect(decideSync({ meta: null, serverRev: 9, serverHasData: true, localFingerprint: fp(stores) }))
      .toBe("first-pull");
  });
  it("new device, empty org → first-push", () => {
    expect(decideSync({ meta: null, serverRev: 0, serverHasData: false, localFingerprint: fp(stores) }))
      .toBe("first-push");
  });
  it("nothing changed anywhere → in-sync", () => {
    expect(decideSync({ meta: baseMeta(), serverRev: 5, serverHasData: true, localFingerprint: fp(stores) }))
      .toBe("in-sync");
  });
  it("local edits, server unchanged → push", () => {
    const edited = { opsmatrix_v7: '{"spaces":[{"id":"x"}]}' };
    expect(decideSync({ meta: baseMeta(), serverRev: 5, serverHasData: true, localFingerprint: fp(edited) }))
      .toBe("push");
  });
  it("server moved, local untouched → apply-server", () => {
    expect(decideSync({ meta: baseMeta(), serverRev: 6, serverHasData: true, localFingerprint: fp(stores) }))
      .toBe("apply-server");
  });
  it("both changed → conflict (the two are combined — workspaceMerge)", () => {
    const edited = { opsmatrix_v7: '{"spaces":[{"id":"x"}]}' };
    expect(decideSync({ meta: baseMeta(), serverRev: 6, serverHasData: true, localFingerprint: fp(edited) }))
      .toBe("conflict");
  });
});

describe("delta pushes", () => {
  it("only stores whose content changed are uploaded", () => {
    const last = { a: storeHash("one"), b: storeHash("two") };
    expect(changedStores({ a: "one", b: "CHANGED" }, last)).toEqual(["b"]);
    expect(changedStores({ a: "one", b: "two" }, last)).toEqual([]);
    expect(changedStores({ a: "one", b: "two", c: "new" }, last)).toEqual(["c"]);
  });
});

describe("phantom-push regression — the API key is invisible to sync", () => {
  it("injecting a device key into opsmatrix_v7 does NOT change the sync fingerprint", () => {
    const withoutKey = { opsmatrix_v7: JSON.stringify({ spaces: [1], settings: { orgName: "A" } }) };
    const withKey = {
      opsmatrix_v7: JSON.stringify({ spaces: [1], settings: { orgName: "A", maxApiKey: "sk-ant-api-X" } })
    };
    const g1 = (k: string) => (withoutKey as Record<string, string>)[k] ?? null;
    const g2 = (k: string) => (withKey as Record<string, string>)[k] ?? null;
    expect(snapshotFingerprint(collectWorkspace(g1).stores))
      .toBe(snapshotFingerprint(collectWorkspace(g2).stores));
  });
});

// ════════════════════════════════════════════════════════════════════════════
// TWO TABLETS, ONE ORGANIZATION (Josh, 2026-12-05): whole engines against a
// pretend server that behaves like migrations 0001–0006.
// ════════════════════════════════════════════════════════════════════════════
import { SyncEngine, SYNC_META_KEY, type SyncState } from "./syncEngine";
import { memoryBase } from "./syncBase";
import type { SupabaseClient } from "@supabase/supabase-js";

class PretendServer {
  rev = 0;
  rows = new Map<string, string>();
  hasPushRpc = true;
  pushes = 0;
  /** runs once, just before the next save reaches the server (another tablet getting in first) */
  beforeNextPush: (() => Promise<void> | void) | null = null;
  /** runs once, while the next device is fetching the rows */
  duringNextFetch: (() => void) | null = null;

  client(): SupabaseClient {
    const server = this;
    const query = (table: string, cols: string) => {
      const result = async () => {
        if (table === "organizations") return { data: { state_rev: server.rev }, error: null };
        if (table === "workspaces" && cols === "key") return { data: [...server.rows.keys()].slice(0, 1).map((key) => ({ key })), error: null };
        if (table === "workspaces") {
          const data = [...server.rows.entries()].map(([key, content]) => ({ key, content }));
          const hook = server.duringNextFetch; server.duringNextFetch = null;
          if (hook) hook();
          return { data, error: null };
        }
        return { data: null, error: null };
      };
      const q: Record<string, unknown> = {
        eq: () => q, limit: () => q, single: () => result(),
        then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result().then(ok, bad)
      };
      return q;
    };
    return {
      from: (table: string) => ({
        select: (cols: string) => query(table, cols),
        upsert: async (rows: { key: string; content: string }[]) => { for (const r of rows) server.rows.set(r.key, r.content); return { error: null }; },
        insert: async () => ({ error: null })
      }),
      rpc: async (name: string, args: { expected_rev: number; stores?: Record<string, string> }) => {
        if (name === "push_workspace") {
          if (!server.hasPushRpc) return { data: null, error: { code: "PGRST202", message: "Could not find the function public.push_workspace in the schema cache" } };
          const hook = server.beforeNextPush; server.beforeNextPush = null;
          if (hook) await hook();
          if (args.expected_rev !== server.rev) return { data: -1, error: null };
          server.rev++; server.pushes++;
          for (const [k, v] of Object.entries(args.stores ?? {})) server.rows.set(k, v);
          return { data: server.rev, error: null };
        }
        if (name === "bump_state_rev") {
          if (args.expected_rev !== server.rev) return { data: -1, error: null };
          server.rev++; server.pushes++;
          return { data: server.rev, error: null };
        }
        return { data: null, error: { message: "no such function" } };
      }
    } as unknown as SupabaseClient;
  }
}

type Room = { id: string; roomType?: string; floorType?: string; fixtureCount?: number; a?: number; b?: number };

function tablet(server: PretendServer, role = "director") {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => { mem.set(k, String(v)); },
    removeItem: (k: string) => { mem.delete(k); }
  };
  const states: [SyncState, string][] = [];
  const applied: string[][] = [];
  const putBack: string[][] = [];
  // the last-agreed copy; `cutOff` = the page was closed before it could be written
  const kept = memoryBase();
  const flags = { cutOff: false };
  const base = { get: kept.get, clear: kept.clear, keys: kept.keys, set: async (k: string, v: string | null) => { if (!flags.cutOff) await kept.set(k, v); } };
  const engine = new SyncEngine({
    sb: server.client(), orgId: "org", userId: "user-" + role, role, storage, base,
    onState: (s, d) => states.push([s, d ?? ""]),
    onApplied: (keys) => { applied.push(keys); return true; },
    onGuard: (fixed) => putBack.push(fixed)
  });
  const v7 = () => JSON.parse(storage.getItem("opsmatrix_v7") ?? '{"spaces":[]}') as { spaces: Room[]; settings?: Record<string, unknown> };
  const write = (data: unknown) => storage.setItem("opsmatrix_v7", JSON.stringify(data));
  return {
    engine, storage, states, applied, v7, putBack, flags,
    change: (mut: (d: ReturnType<typeof v7> & Record<string, unknown>) => void) => { const d = v7() as ReturnType<typeof v7> & Record<string, unknown>; mut(d); write(d); },
    setStore: (key: string, value: unknown) => storage.setItem(key, JSON.stringify(value)),
    getStore: (key: string) => JSON.parse(storage.getItem(key) ?? "null"),
    rooms: () => v7().spaces,
    room: (id: string) => v7().spaces.find((r) => r.id === id),
    seed: (rooms: Room[]) => write({ spaces: rooms, settings: {} }),
    edit: (id: string, patch: Partial<Room>) => { const d = v7(); Object.assign(d.spaces.find((r) => r.id === id)!, patch); write(d); },
    add: (room: Room) => { const d = v7(); d.spaces.push(room); write(d); },
    remove: (id: string) => { const d = v7(); d.spaces = d.spaces.filter((r) => r.id !== id); write(d); },
    sync: () => engine.syncNow(),
    last: () => states[states.length - 1]?.[0]
  };
}

const three = (): Room[] => [
  { id: "101", roomType: "Office", floorType: "Carpet", fixtureCount: 0 },
  { id: "102", roomType: "Office", floorType: "Carpet", fixtureCount: 0 },
  { id: "103", roomType: "Office", floorType: "Carpet", fixtureCount: 0 }
];

async function pair(partnerRole = "director") {
  const server = new PretendServer();
  const josh = tablet(server), partner = tablet(server, partnerRole);
  josh.seed(three());
  await josh.sync();      // the organization's first save
  await partner.sync();   // the partner's tablet joins and downloads it
  return { server, josh, partner };
}

describe("two tablets editing at once", () => {
  it("a new tablet joining takes the organization's data as it is", async () => {
    const { server, josh, partner } = await pair();
    expect(server.rev).toBe(1);
    expect(partner.rooms()).toEqual(josh.rooms());
    expect(partner.last()).toBe("synced");
  });

  it("each walker's room reaches the other — nobody is asked to pick a side", async () => {
    const { josh, partner } = await pair();
    josh.edit("101", { roomType: "Exam Room" });
    partner.edit("103", { fixtureCount: 2 });
    await josh.sync();      // Josh saves first
    await partner.sync();   // the partner's tablet sees Josh saved, combines, saves
    await josh.sync();      // Josh's tablet takes the combined copy
    for (const t of [josh, partner]) {
      expect(t.room("101")!.roomType).toBe("Exam Room");
      expect(t.room("103")!.fixtureCount).toBe(2);
      expect(t.last()).toBe("synced");
    }
  });

  it("the same room, a different detail each: both details survive", async () => {
    const { josh, partner } = await pair();
    josh.edit("102", { floorType: "Hard floor — finished" });
    partner.edit("102", { fixtureCount: 4 });
    await partner.sync(); await josh.sync(); await partner.sync();
    for (const t of [josh, partner]) expect(t.room("102")).toMatchObject({ floorType: "Hard floor — finished", fixtureCount: 4 });
  });

  it("the page is told which stores changed, in the same breath as the write", async () => {
    const { josh, partner } = await pair();
    partner.applied.length = 0;
    josh.edit("101", { fixtureCount: 7 });
    await josh.sync(); await partner.sync();
    expect(partner.applied).toEqual([["opsmatrix_v7"]]);
  });

  it("both save in the same second: the slower one writes nothing, then combines and saves", async () => {
    const { server, josh, partner } = await pair();
    josh.edit("101", { roomType: "Lounge" });
    partner.edit("103", { roomType: "Restroom" });
    server.beforeNextPush = () => josh.sync();       // Josh's save lands while the partner's is on its way
    await partner.sync();
    expect(JSON.parse(server.rows.get("opsmatrix_v7")!).spaces.find((r: Room) => r.id === "103").roomType).toBe("Office"); // refused whole
    expect(partner.last()).toBe("syncing");
    await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      expect(t.room("101")!.roomType).toBe("Lounge");
      expect(t.room("103")!.roomType).toBe("Restroom");
    }
  });

  it("a room typed while the download was on its way is not overwritten", async () => {
    const { server, josh, partner } = await pair();
    josh.edit("101", { fixtureCount: 5 });
    await josh.sync();
    server.duringNextFetch = () => partner.edit("102", { fixtureCount: 9 }); // the partner keeps working mid-download
    await partner.sync();                              // nothing written this time round
    expect(partner.room("102")!.fixtureCount).toBe(9);
    await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      expect(t.room("101")!.fixtureCount).toBe(5);
      expect(t.room("102")!.fixtureCount).toBe(9);
    }
  });

  it("rooms added on both tablets all arrive; a room one deleted is gone on both", async () => {
    const { josh, partner } = await pair();
    josh.add({ id: "J1" }); partner.add({ id: "P1" }); partner.remove("102");
    await josh.sync(); await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) expect(t.rooms().map((r) => r.id).sort()).toEqual(["101", "103", "J1", "P1"]);
  });

  it("a view-only account receives changes and never saves", async () => {
    const { server, josh } = await pair();
    const viewer = tablet(server, "staff");
    await viewer.sync();
    josh.edit("101", { roomType: "Lounge" });
    await josh.sync(); await viewer.sync();
    expect(viewer.room("101")!.roomType).toBe("Lounge");
    const before = server.pushes;
    viewer.edit("102", { roomType: "Hacked" });
    await viewer.sync();
    expect(server.pushes).toBe(before);
    expect(viewer.last()).toBe("view-only");
  });

  it("this tablet's API key stays on it through a merge, and never reaches the server", async () => {
    const { server, josh, partner } = await pair();
    const d = partner.v7(); d.settings = { maxApiKey: "sk-device-only" }; partner.storage.setItem("opsmatrix_v7", JSON.stringify(d));
    partner.edit("103", { fixtureCount: 1 });
    josh.edit("101", { fixtureCount: 1 });
    await josh.sync(); await partner.sync(); await josh.sync();
    expect(partner.v7().settings!.maxApiKey).toBe("sk-device-only");
    expect(partner.room("101")!.fixtureCount).toBe(1);
    expect(server.rows.get("opsmatrix_v7")).not.toContain("sk-device-only");
    expect(JSON.stringify(josh.v7())).not.toContain("sk-device-only");
  });

  it("a database without migration 0006 still syncs, the old way", async () => {
    const server = new PretendServer(); server.hasPushRpc = false;
    const josh = tablet(server), partner = tablet(server, "supervisor");
    josh.seed(three());
    await josh.sync(); await partner.sync();
    partner.edit("102", { roomType: "Lounge" });
    await partner.sync(); await josh.sync();
    expect(josh.room("102")!.roomType).toBe("Lounge");
  });

  it("a tablet updated from the old app keeps its last-agreed copy on its first look, then merges like any other", async () => {
    const { server, josh } = await pair();
    const old = tablet(server, "supervisor");
    await old.sync();
    // the older app kept no last-agreed copy: a fresh engine on the same storage, in step with the server
    const upgraded = new SyncEngine({ sb: server.client(), orgId: "org", userId: "u", role: "supervisor", storage: old.storage, base: memoryBase(), onApplied: () => true });
    await upgraded.syncNow();                       // in step → the copy is kept now
    old.edit("103", { fixtureCount: 3 });
    josh.edit("101", { roomType: "Lounge" }); josh.add({ id: "J1" });
    await josh.sync(); await upgraded.syncNow(); await josh.sync();
    for (const t of [old, josh]) {
      expect(t.room("101")!.roomType).toBe("Lounge");
      expect(t.room("103")!.fixtureCount).toBe(3);
      expect(t.rooms().map((r) => r.id)).toContain("J1");
    }
  });

  it("with no last-agreed copy at all, a stale tablet can never wipe out the other's work", async () => {
    const { server, josh } = await pair();
    const old = tablet(server, "supervisor");
    await old.sync();
    old.edit("103", { fixtureCount: 3 }); old.add({ id: "P1" });   // unsaved on the stale tablet
    josh.edit("101", { roomType: "Lounge" }); josh.add({ id: "J1" });
    await josh.sync();
    const noBase = new SyncEngine({ sb: server.client(), orgId: "org", userId: "u", role: "supervisor", storage: old.storage, base: memoryBase(), onApplied: () => true });
    await noBase.syncNow(); await josh.sync();
    for (const t of [old, josh]) {
      expect(t.room("101")!.roomType).toBe("Lounge");                 // Josh's work stands
      expect(t.rooms().map((r) => r.id).sort()).toEqual(["101", "102", "103", "J1", "P1"]); // every room either had
    }
  });

  it("a long walk: hundreds of edits and syncs in any order, and every edit is on both tablets at the end", async () => {
    const { server, josh, partner } = await pair();
    let seed = 20261205;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    const lastA = new Map<string, number>(), lastB = new Map<string, number>();
    let n = 0, added = 0;
    for (let step = 0; step < 600; step++) {
      const who = rnd(2) === 0 ? josh : partner;
      const field = who === josh ? "a" : "b";
      const roll = rnd(10);
      if (roll < 5) {
        const ids = who.rooms().map((r) => r.id);
        const id = ids[rnd(ids.length)];
        who.edit(id, { [field]: ++n } as Partial<Room>);
        (who === josh ? lastA : lastB).set(id, n);
      } else if (roll === 5 && added < 40) {
        const id = (who === josh ? "J" : "P") + ++added;
        who.add({ id, [field]: ++n } as Room);
        (who === josh ? lastA : lastB).set(id, n);
      } else {
        // sometimes the two saves collide
        if (rnd(6) === 0) { const other = who === josh ? partner : josh; server.beforeNextPush = () => other.sync(); }
        await who.sync();
      }
    }
    for (let i = 0; i < 4; i++) { await josh.sync(); await partner.sync(); }
    const sorted = (rooms: Room[]) => [...rooms].sort((p, q) => p.id.localeCompare(q.id));
    expect(sorted(josh.rooms())).toEqual(sorted(partner.rooms()));
    expect(sorted(JSON.parse(server.rows.get("opsmatrix_v7")!).spaces)).toEqual(sorted(josh.rooms()));
    for (const [id, v] of lastA) expect(josh.room(id)!.a, "Josh's last edit to " + id).toBe(v);
    for (const [id, v] of lastB) expect(josh.room(id)!.b, "the partner's last edit to " + id).toBe(v);
    expect(josh.last()).toBe("synced");
    expect(partner.last()).toBe("synced");
    expect(josh.storage.getItem(SYNC_META_KEY)).toBeTruthy();
  });
});

// Josh, 2026-12-07: "my login admin… the second login just scheduling access. Can't change any of
// the scope or the admin settings… can't delete buildings or floor plans or anything."
describe("the scheduler's tablet beside the admin's", () => {
  const RULES = "opsmatrix_fusion_rules", PLANS = "opsmatrix_v7_plans";

  it("the scheduler's room details and the admin's both arrive, as between any two tablets", async () => {
    const { josh, partner } = await pair("supervisor");
    josh.edit("101", { roomType: "Exam Room" });
    partner.edit("101", { fixtureCount: 3 }); partner.edit("102", { floorType: "Hard floor — finished" });
    await josh.sync(); await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      expect(t.room("101")).toMatchObject({ roomType: "Exam Room", fixtureCount: 3 });
      expect(t.room("102")).toMatchObject({ floorType: "Hard floor — finished" });
    }
    expect(partner.putBack).toEqual([]);
  });

  it("a room the scheduler deleted is put back — on their own tablet, and never leaves it", async () => {
    const { server, josh, partner } = await pair("supervisor");
    partner.remove("102"); partner.edit("103", { fixtureCount: 5 });
    await partner.sync(); await josh.sync();
    expect(partner.rooms().map((r) => r.id).sort()).toEqual(["101", "102", "103"]);
    expect(josh.rooms().map((r) => r.id).sort()).toEqual(["101", "102", "103"]);
    expect(josh.room("103")!.fixtureCount).toBe(5); // their real work still arrived
    expect(partner.putBack).toEqual([["1 deleted room was put back"]]);
    expect(JSON.parse(server.rows.get("opsmatrix_v7")!).spaces).toHaveLength(3);
  });

  it("a room the ADMIN deleted stays deleted on the scheduler's tablet — even after hours offline with edits of their own", async () => {
    const { josh, partner } = await pair("supervisor");
    // the scheduler works offline for a long stretch
    partner.edit("101", { floorType: "Carpet", fixtureCount: 2 }); partner.add({ id: "P1" });
    // meanwhile the admin removes a room and saves, more than once
    josh.remove("102"); await josh.sync();
    josh.edit("103", { roomType: "Storage" }); await josh.sync();
    // the scheduler comes back online
    await partner.sync(); await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      expect(t.rooms().map((r) => r.id).sort()).toEqual(["101", "103", "P1"]);
      expect(t.room("101")).toMatchObject({ fixtureCount: 2 });
      expect(t.room("103")).toMatchObject({ roomType: "Storage" });
    }
    expect(partner.putBack).toEqual([]);
  });

  it("a save cut off half-way (the page closed) never brings the admin's deleted room back", async () => {
    const { josh, partner } = await pair("supervisor");
    josh.remove("102"); await josh.sync();
    partner.flags.cutOff = true;   // the tablet takes the deletion in, but its last-agreed copy isn't written
    await partner.sync();
    partner.flags.cutOff = false;
    partner.edit("101", { fixtureCount: 9 });
    await partner.sync(); await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) expect(t.rooms().map((r) => r.id).sort()).toEqual(["101", "103"]);
    expect(josh.room("101")!.fixtureCount).toBe(9);
    expect(partner.putBack).toEqual([]);
    // and once in step again, the rule is back in force
    partner.remove("103"); await partner.sync();
    expect(partner.rooms().map((r) => r.id).sort()).toEqual(["101", "103"]);
  });

  it("the scheduler's tablet never uploads Scope or the floor plans; the admin's replace them", async () => {
    const { server, josh, partner } = await pair("supervisor");
    josh.setStore(RULES, { rate: 1 }); josh.setStore(PLANS, [{ id: "p1", img: "a" }]);
    await josh.sync(); await partner.sync();
    expect(partner.getStore(RULES)).toEqual({ rate: 1 });
    // something on the scheduler's tablet changes them (an old tab, a repair at start-up…)
    partner.setStore(RULES, { rate: 99 }); partner.setStore(PLANS, []);
    partner.edit("101", { fixtureCount: 4 });
    const before = server.pushes;
    await partner.sync(); await partner.sync();
    expect(JSON.parse(server.rows.get(RULES)!)).toEqual({ rate: 1 });
    expect(JSON.parse(server.rows.get(PLANS)!)).toEqual([{ id: "p1", img: "a" }]);
    expect(server.pushes).toBe(before + 1); // the room edit, once — not a save every look
    expect(partner.last()).toBe("synced");
    await josh.sync();
    expect(josh.getStore(RULES)).toEqual({ rate: 1 });
    expect(josh.room("101")!.fixtureCount).toBe(4);
    // the admin changes Scope: the scheduler's tablet takes it, whatever it was holding
    josh.setStore(RULES, { rate: 2 }); await josh.sync(); await partner.sync();
    expect(partner.getStore(RULES)).toEqual({ rate: 2 });
  });

  it("only Scope changed on the scheduler's tablet: nothing is sent at all", async () => {
    const { server, josh, partner } = await pair("supervisor");
    josh.setStore(RULES, { rate: 1 }); await josh.sync(); await partner.sync();
    const before = server.pushes;
    partner.setStore(RULES, { rate: 7 });
    await partner.sync(); await partner.sync(); await partner.sync();
    expect(server.pushes).toBe(before);
    expect(partner.last()).toBe("synced");
  });

  it("shifts and settings changed on the scheduler's tablet are put back; department colors go through", async () => {
    const server = new PretendServer();
    const josh = tablet(server), partner = tablet(server, "supervisor");
    josh.seed(three());
    josh.change((d) => { d.shifts = [{ id: "sh1", start: "7:00 AM" }]; d.settings = { orgName: "Fairview", departmentColors: {} }; });
    await josh.sync(); await partner.sync();
    partner.change((d) => {
      d.shifts = [{ id: "sh1", start: "5:00 AM" }];
      d.settings = { orgName: "Mine now", departmentColors: { ICU: "#f00" } };
    });
    await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      const d = t.v7() as unknown as { shifts: { start: string }[]; settings: { orgName: string; departmentColors: Record<string, string> } };
      expect(d.shifts[0].start).toBe("7:00 AM");
      expect(d.settings.orgName).toBe("Fairview");
      expect(d.settings.departmentColors).toEqual({ ICU: "#f00" });
    }
    expect(partner.putBack).toHaveLength(1);
  });

  it("the admin's own tablet is never corrected", async () => {
    const { josh, partner } = await pair("supervisor");
    josh.remove("102"); josh.change((d) => { d.shifts = [{ id: "x" }]; });
    await josh.sync(); await partner.sync();
    expect(josh.putBack).toEqual([]);
    expect(partner.rooms().map((r) => r.id).sort()).toEqual(["101", "103"]);
  });
});

// ── back in signal after a long stretch offline ───────────────────────────────────────────────
import { renewSignInNow } from "./syncEngine";
describe("renewSignInNow — the connection is back", () => {
  it("forgets the sign-in library's wait after a failed renewal, so the upload starts at once", () => {
    const auth = { lastRefreshFailure: { refreshToken: "r", expiresAt: Date.now() + 60_000 } as unknown };
    renewSignInNow({ auth } as unknown as SupabaseClient);
    expect(auth.lastRefreshFailure).toBeNull();
  });
  it("does nothing — and never throws — when the library keeps no such note", () => {
    const auth: Record<string, unknown> = {};
    expect(() => renewSignInNow({ auth } as unknown as SupabaseClient)).not.toThrow();
    expect("lastRefreshFailure" in auth).toBe(false);
    expect(() => renewSignInNow({} as unknown as SupabaseClient)).not.toThrow();
  });
});

describe("a tablet with no last-agreed copy (2026-12-17)", () => {
  it("a store it has not touched is the organization's as it is — a room deleted there does not come back", async () => {
    const server = new PretendServer();
    const josh = tablet(server), partner = tablet(server);
    partner.flags.cutOff = true;                 // this tablet never manages to keep a copy
    josh.seed(three());
    await josh.sync(); await partner.sync();
    josh.remove("102"); await josh.sync();
    partner.setStore("opsmatrix_fusion_aliases", { lobby: "Lobby" });   // its own change is somewhere else entirely
    await partner.sync(); await partner.sync(); await josh.sync();
    for (const t of [josh, partner]) {
      expect(t.rooms().map((r) => r.id)).toEqual(["101", "103"]);
      expect(t.getStore("opsmatrix_fusion_aliases")).toEqual({ lobby: "Lobby" });
    }
  });
});
