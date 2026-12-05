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
  const engine = new SyncEngine({
    sb: server.client(), orgId: "org", userId: "user-" + role, role, storage, base: memoryBase(),
    onState: (s, d) => states.push([s, d ?? ""]),
    onApplied: (keys) => { applied.push(keys); return true; }
  });
  const v7 = () => JSON.parse(storage.getItem("opsmatrix_v7") ?? '{"spaces":[]}') as { spaces: Room[]; settings?: Record<string, unknown> };
  const write = (data: unknown) => storage.setItem("opsmatrix_v7", JSON.stringify(data));
  return {
    engine, storage, states, applied, v7,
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

async function pair() {
  const server = new PretendServer();
  const josh = tablet(server), partner = tablet(server, "supervisor");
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
