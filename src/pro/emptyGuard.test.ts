// A DEVICE NEVER SENDS AN EMPTIED WORKSPACE (2026-12-28): the day one device came up without its
// rooms and the sync sent that to the organization. Whole devices against the pretend server.
import { describe, it, expect } from "vitest";
import { ALLOW_SHRINK_KEY, lostMostOfIt, mainCounts } from "./emptyGuard";
import { SyncEngine, type SyncState } from "./syncEngine";
import { memoryBase } from "./syncBase";
import type { SupabaseClient } from "@supabase/supabase-js";

const main = (rooms: number, schedules: number, extra: Record<string, unknown> = {}) => JSON.stringify({
  spaces: Array.from({ length: rooms }, (_, i) => ({ id: "r" + i, roomNumber: "E-" + (200 + i) })),
  schedules: Array.from({ length: schedules }, (_, i) => ({ id: "s" + i, name: String(101 + i), spaceOrder: ["r" + i] })),
  settings: {}, ...extra
});
/** what a classic page writes when it starts on nothing: three shifts and blank settings */
const BLANK = JSON.stringify({ shifts: [{ id: 1 }, { id: 2 }, { id: 3 }], settings: { campus: "Main Campus", orgName: "" } });

describe("which copies may not be sent", () => {
  it("counts rooms and schedules, whatever the text", () => {
    expect(mainCounts(main(30, 8))).toEqual({ rooms: 30, schedules: 8 });
    expect(mainCounts(BLANK)).toEqual({ rooms: 0, schedules: 0 });
    expect(mainCounts("not json")).toEqual({ rooms: 0, schedules: 0 });
    expect(mainCounts(null)).toBeNull();
  });
  it("most of the rooms gone, or most of the schedules: not sent. Ordinary work: sent", () => {
    expect(lostMostOfIt(main(2521, 51), BLANK)).toBe(true);
    expect(lostMostOfIt(main(2521, 51), null)).toBe(true);
    expect(lostMostOfIt(main(2521, 51), main(1200, 51))).toBe(true);
    expect(lostMostOfIt(main(2521, 51), main(2521, 20))).toBe(true);
    expect(lostMostOfIt(main(2521, 51), main(2400, 50))).toBe(false); // a merge session, a deleted schedule
    expect(lostMostOfIt(main(2521, 51), main(2600, 60))).toBe(false);
    // nothing to protect: a new workspace, a practice building, an organization with no copy yet
    expect(lostMostOfIt(main(5, 2), BLANK)).toBe(false);
    expect(lostMostOfIt(null, BLANK)).toBe(false);
    // 51 schedules built, then every room still there but the schedules list missing
    expect(lostMostOfIt(main(30, 8), main(30, 0))).toBe(true);
  });
});

class Server {
  rev = 0; rows = new Map<string, string>(); pushes = 0; log: { action: string; detail: unknown }[] = [];
  client(): SupabaseClient {
    const server = this;
    const query = (table: string, cols: string) => {
      const result = async () => {
        if (table === "organizations") return { data: { state_rev: server.rev }, error: null };
        if (table === "workspaces" && cols === "key") return { data: [...server.rows.keys()].slice(0, 1).map((key) => ({ key })), error: null };
        if (table === "workspaces") return { data: [...server.rows.entries()].map(([key, content]) => ({ key, content })), error: null };
        return { data: null, error: null };
      };
      const q: Record<string, unknown> = { eq: () => q, limit: () => q, single: () => result(),
        then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result().then(ok, bad) };
      return q;
    };
    return {
      from: (table: string) => ({
        select: (cols: string) => query(table, cols),
        upsert: async () => ({ error: null }),
        insert: async (row: { action: string; detail: unknown }) => { if (table === "audit_log") server.log.push({ action: row.action, detail: row.detail }); return { error: null }; }
      }),
      rpc: async (name: string, args: { expected_rev: number; stores?: Record<string, string> }) => {
        if (name !== "push_workspace") return { data: null, error: { message: "no such function" } };
        if (args.expected_rev !== server.rev) return { data: -1, error: null };
        server.rev++; server.pushes++;
        for (const [k, v] of Object.entries(args.stores ?? {})) server.rows.set(k, v);
        return { data: server.rev, error: null };
      }
    } as unknown as SupabaseClient;
  }
}

function device(server: Server, opts: { loseBase?: boolean } = {}) {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => { mem.set(k, String(v)); },
    removeItem: (k: string) => { mem.delete(k); }
  };
  const kept = memoryBase();
  const base = opts.loseBase ? { get: async () => null, set: async () => undefined, clear: kept.clear, keys: async () => [] as string[] } : kept;
  const refused: string[] = [];
  const states: SyncState[] = [];
  const engine = new SyncEngine({
    sb: server.client(), orgId: "org", userId: "admin", role: "director", storage, base,
    onState: (s) => states.push(s), onApplied: () => true,
    onRefused: (was, now) => refused.push(`${now.rooms}/${was.rooms} rooms, ${now.schedules}/${was.schedules} schedules`)
  });
  return { storage, mem, refused, states, sync: () => engine.syncNow(), main: () => storage.getItem("opsmatrix_v7") };
}

async function hospital() {
  const server = new Server();
  const office = device(server);
  office.storage.setItem("opsmatrix_v7", main(30, 8));
  office.storage.setItem("opsmatrix_v7_plans", JSON.stringify([{ id: "p1" }]));
  await office.sync();
  return { server, office, full: main(30, 8) };
}

describe("a device that has lost its rooms does not send that to the organization", () => {
  it("the morning of 2026-12-28: the tablet opens on blank data — the organization keeps every room, and the tablet gets them back", async () => {
    const { server, full } = await hospital();
    const tablet = device(server);
    await tablet.sync();
    expect(tablet.main()).toBe(full);
    const pushes = server.pushes;

    tablet.storage.setItem("opsmatrix_v7", BLANK); // the page started empty and saved
    tablet.storage.setItem("opsmatrix_v7_plans", JSON.stringify([])); // and its floor plans with it
    await tablet.sync();

    expect(server.rows.get("opsmatrix_v7")).toBe(full);
    expect(server.pushes).toBe(pushes);
    expect(tablet.main()).toBe(full);
    expect(JSON.parse(tablet.storage.getItem("opsmatrix_v7_plans")!)).toEqual([{ id: "p1" }]);
    expect(tablet.refused).toEqual(["0/30 rooms, 0/8 schedules"]);
    expect(server.log.some((l) => l.action === "push_refused")).toBe(true);
    expect(tablet.states[tablet.states.length - 1]).toBe("synced");
    // and it settles: the next look sends nothing and refuses nothing
    await tablet.sync();
    expect(server.pushes).toBe(pushes);
    expect(tablet.refused).toHaveLength(1);
  });

  it("the main store gone from the device altogether: the same", async () => {
    const { server, full } = await hospital();
    const tablet = device(server);
    await tablet.sync();
    tablet.storage.removeItem("opsmatrix_v7");
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(full);
    expect(tablet.main()).toBe(full);
    expect(tablet.refused).toHaveLength(1);
  });

  it("somebody else saved in the meantime: the blank copy is still not combined in and sent", async () => {
    const { server, office } = await hospital();
    const tablet = device(server);
    await tablet.sync();
    office.storage.setItem("opsmatrix_v7", main(30, 8, { note: "the office kept working" }));
    await office.sync();
    const now = server.rows.get("opsmatrix_v7")!;
    tablet.storage.setItem("opsmatrix_v7", BLANK);
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(now);
    expect(tablet.main()).toBe(now);
  });

  it("the device no longer holds the last-agreed copy: it asks the organization's, and still refuses", async () => {
    const { server, full } = await hospital();
    const tablet = device(server, { loseBase: true });
    await tablet.sync();
    tablet.storage.setItem("opsmatrix_v7", BLANK);
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(full);
    expect(tablet.main()).toBe(full);
  });

  it("ordinary work is sent as always: a few rooms merged away, a schedule deleted", async () => {
    const { server } = await hospital();
    const tablet = device(server);
    await tablet.sync();
    tablet.storage.setItem("opsmatrix_v7", main(27, 7));
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(main(27, 7));
    expect(tablet.refused).toEqual([]);
  });

  it("Restore from a backup may make the workspace much smaller — once", async () => {
    const { server, full } = await hospital();
    const tablet = device(server);
    await tablet.sync();
    tablet.storage.setItem(ALLOW_SHRINK_KEY, "1");   // what the Restore button sets
    tablet.storage.setItem("opsmatrix_v7", main(10, 2));
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(main(10, 2));
    expect(tablet.storage.getItem(ALLOW_SHRINK_KEY)).toBeNull(); // used up
    // …and putting the big one back is never a question
    tablet.storage.setItem("opsmatrix_v7", full);
    await tablet.sync();
    expect(server.rows.get("opsmatrix_v7")).toBe(full);
  });
});
