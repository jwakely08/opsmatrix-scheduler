// SCHEDULES ARE NOT UNDONE BY SOMEBODY ELSE'S WORK (Josh, 2026-12-17).
//
// The day it happened: one person was building schedules (reordering 102, moving a room onto it,
// deleting "EAST WING") while a partner's tablet, which had been working in Max Space, connected
// and sent its changes. Schedule 102 "snapped back to its old order", the deleted schedule returned
// and rooms were back on schedules they had been taken off.
//
// Whole devices against a pretend server, using the app's own functions for every change.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { SyncEngine, SYNC_META_KEY } from "./syncEngine";
import { memoryBase, type BaseStore } from "./syncBase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { defaultRules } from "./rules";
import {
  createSchedule, addRoomsToSchedule, applyRoomPatch, deleteSchedule, moveInSchedule,
  loadClassic, saveClassic, draftOf, sealDraft, type ClassicData
} from "./classicStore";
import { settleAllDayPlans } from "./dayPlan";
import { mergeRooms } from "./mergeRooms";
import { drawRoomsPicture } from "../bridge/aiPlanImport";

class PretendServer {
  rev = 0; rows = new Map<string, string>();
  client(): SupabaseClient {
    const server = this;
    const query = (table: string, cols: string) => {
      const result = async () => {
        if (table === "organizations") return { data: { state_rev: server.rev }, error: null };
        if (table === "workspaces" && cols === "key") return { data: [...server.rows.keys()].slice(0, 1).map((key) => ({ key })), error: null };
        if (table === "workspaces") return { data: [...server.rows.entries()].map(([key, content]) => ({ key, content })), error: null };
        return { data: null, error: null };
      };
      const q: Record<string, unknown> = { eq: () => q, limit: () => q, single: () => result(), then: (ok: (v: unknown) => unknown, bad: (e: unknown) => unknown) => result().then(ok, bad) };
      return q;
    };
    return {
      from: (table: string) => ({ select: (cols: string) => query(table, cols), upsert: async () => ({ error: null }), insert: async () => ({ error: null }) }),
      rpc: async (name: string, args: { expected_rev: number; stores?: Record<string, string> }) => {
        if (name === "push_workspace") {
          if (args.expected_rev !== server.rev) return { data: -1, error: null };
          server.rev++; for (const [k, v] of Object.entries(args.stores ?? {})) server.rows.set(k, v);
          return { data: server.rev, error: null };
        }
        return { data: null, error: { message: "no such function" } };
      }
    } as unknown as SupabaseClient;
  }
}

const rules = defaultRules();
type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const shape = (i: number) => rect(100 + (i - 1) * 52.5, 100, 150 + (i - 1) * 52.5, 150);

// the clock moves a minute at every step, so "who changed it last" is never a tie
let clock = Date.parse("2026-12-17T09:00:00.000Z");
const tick = () => { clock += 60_000; vi.setSystemTime(clock); };
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); tick(); });
afterEach(() => { vi.useRealTimers(); });

function tablet(server: PretendServer, role: string) {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null), setItem: (k: string, v: string) => { mem.set(k, String(v)); }, removeItem: (k: string) => { mem.delete(k); } };
  const kept = memoryBase();
  const lost = { on: false };
  // `lost.on`: the device no longer holds its last-agreed copies (the tablet closed that storage)
  const base: BaseStore = {
    get: (k) => (lost.on ? Promise.resolve(null) : kept.get(k)),
    set: (k, v) => (lost.on ? Promise.resolve() : kept.set(k, v)),
    clear: kept.clear,
    keys: () => (lost.on ? Promise.resolve([]) : kept.keys())
  };
  const engine = new SyncEngine({ sb: server.client(), orgId: "org", userId: "u-" + role, role, storage, base, onApplied: () => true });
  const here = () => { (globalThis as unknown as { localStorage: unknown }).localStorage = storage; };
  const read = (): ClassicData => { here(); return loadClassic(); };
  const t = {
    engine, storage, kept, lost, read,
    /** one saved change, exactly the way the hub's screens make it (MapsApp.commit) */
    commit: (mut: (d: ClassicData) => void) => {
      tick();
      const next = draftOf(read());
      mut(next);
      sealDraft(next);
      settleAllDayPlans(next, rules);
      saveClassic(next);
    },
    sync: async () => { tick(); await engine.syncNow(); },
    sched: (name: string) => read().v7.schedules!.find((s) => s.name === name),
    order: (name: string) => (t.sched(name)?.spaceOrder ?? []).join(","),
    names: () => read().v7.schedules!.map((s) => s.name).join(","),
    room: (id: string) => read().v7.spaces!.find((r) => r.id === id),
    meta: () => JSON.parse(storage.getItem(SYNC_META_KEY) ?? "null")
  };
  return t;
}

const TYPES = ["Office", "Exam Room", "Patient Room", "Restroom", "Conference Room", "Office"];
function seed(): { v7: ClassicData["v7"]; plans: ClassicData["plans"] } {
  const d: ClassicData = { v7: { spaces: [], schedules: [], settings: {} }, plans: [], nonSpace: [] };
  const shapes: P[][] = [];
  for (let i = 1; i <= 18; i++) {
    shapes.push(shape(i));
    d.v7.spaces!.push({
      id: "r" + i, roomNumber: "N-" + (100 + i), roomName: "ROOM", roomType: TYPES[i % TYPES.length], floorType: "Carpet",
      squareFeet: 100, fixtureCount: 1, building: "B", floor: "1", spaceTasks: [], updatedAt: new Date().toISOString(),
      visualPlanId: "p1", visualW: 2000, visualH: 600, visualPts: shape(i)
    } as ClassicData["v7"]["spaces"] extends (infer S)[] | undefined ? S : never);
  }
  d.plans = [{ id: "p1", building: "B", floor: "1", w: 2000, h: 600, ratio: 5, source: "ai-plan-read", img: drawRoomsPicture(shapes, 2000, 600, 5), rooms: shapes.map((pts, i) => ({ spaceId: "r" + (i + 1), pts })) }] as ClassicData["plans"];
  const mk = (name: string, ids: string[]) => { const s = createSchedule(d, name, "1st Shift", ""); s.days = [1, 2, 3, 4, 5, 6, 0]; addRoomsToSchedule(d, rules, s.id, ids); };
  mk("101", ["r1", "r2", "r3", "r4", "r5", "r6"]);
  mk("102", ["r7", "r8", "r9", "r10", "r11", "r12"]);
  mk("EAST WING", ["r13", "r14", "r15"]);
  settleAllDayPlans(d, rules);
  return { v7: d.v7, plans: d.plans };
}

/** the organization with three schedules, on both devices */
async function start() {
  const server = new PretendServer();
  const agent = tablet(server, "director"), partner = tablet(server, "supervisor");
  const s = seed();
  agent.storage.setItem("opsmatrix_v7", JSON.stringify(s.v7));
  agent.storage.setItem("opsmatrix_v7_plans", JSON.stringify(s.plans));
  await agent.sync(); await partner.sync();
  return { server, agent, partner };
}

/** the schedule builder's morning: 102 reordered, r6 moved from 101 onto 102, EAST WING deleted */
async function buildSchedules(agent: ReturnType<typeof tablet>) {
  const id = (name: string) => agent.sched(name)!.id;
  // 102 turned end for end, one move at a time
  for (let pass = 0; pass < 5; pass++) for (let i = 0; i < 5 - pass; i++) {
    const at = agent.sched("102")!.spaceOrder![i];
    agent.commit((d) => moveInSchedule(d, id("102"), at, 1));
  }
  await agent.sync();
  agent.commit((d) => {
    const a = d.v7.schedules!.find((x) => x.name === "101")!, b = d.v7.schedules!.find((x) => x.name === "102")!;
    b.roomTasks = { ...(b.roomTasks ?? {}), r6: a.roomTasks!.r6 }; delete a.roomTasks!.r6;
    a.spaceOrder = a.spaceOrder!.filter((x) => x !== "r6"); b.spaceOrder = ["r6", ...b.spaceOrder!];
  });
  await agent.sync();
  agent.commit((d) => { deleteSchedule(d, id("EAST WING")); });
  await agent.sync();
}
const BUILT_102 = "r6,r12,r11,r10,r9,r8,r7";

/** everything settles on both devices */
async function connect(partner: ReturnType<typeof tablet>, agent: ReturnType<typeof tablet>) {
  await partner.sync(); await partner.sync(); await agent.sync(); await agent.sync(); await partner.sync();
}

describe("a tablet that worked in Max Space with no connection comes back", () => {
  it("information-only edits: every schedule stays the way the other person built it, and the edits arrive", async () => {
    const { agent, partner } = await start();
    partner.commit((d) => { applyRoomPatch(d, rules, "r8", { floorType: "Hard floor — finished" }); });
    partner.commit((d) => { applyRoomPatch(d, rules, "r9", { fixtureCount: 4 }); });
    partner.commit((d) => { applyRoomPatch(d, rules, "r14", { roomName: "LOUNGE" }); });
    partner.commit((d) => { applyRoomPatch(d, rules, "r3", { roomType: "Storage" }); });
    await buildSchedules(agent);
    expect(agent.order("102")).toBe(BUILT_102);
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.order("102")).toBe(BUILT_102);
      expect(t.order("101")).toBe("r1,r2,r3,r4,r5");
      expect(t.names()).toBe("101,102");
      expect(t.room("r8")!.floorType).toBe("Hard floor — finished");
      expect(t.room("r9")!.fixtureCount).toBe(4);
      expect(t.room("r14")!.roomName).toBe("LOUNGE");
      expect(t.room("r3")!.roomType).toBe("Storage");
    }
  });

  it("a deleted schedule does not come back because a room on it was re-typed (the app re-worked its duties there)", async () => {
    const { agent, partner } = await start();
    const before = JSON.stringify(partner.sched("EAST WING"));
    partner.commit((d) => { applyRoomPatch(d, rules, "r14", { roomType: "Storage" }); });
    partner.commit((d) => { applyRoomPatch(d, rules, "r13", { floorType: "Hard floor — finished" }); });
    // the tablet's copy of the schedule IS different now — the app re-worked it, nobody worked on it
    expect(JSON.stringify(partner.sched("EAST WING"))).not.toBe(before);
    await buildSchedules(agent);
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.names()).toBe("101,102");
      expect(t.room("r14")!.roomType).toBe("Storage");
    }
  });

  it("a deleted schedule DOES come back when the other person worked on it — nobody's work is lost to a delete", async () => {
    const { agent, partner } = await start();
    partner.commit((d) => { addRoomsToSchedule(d, rules, d.v7.schedules!.find((s) => s.name === "EAST WING")!.id, ["r16", "r17"]); });
    await buildSchedules(agent);
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.names().split(",").sort()).toEqual(["101", "102", "EAST WING"]);
      expect(t.order("EAST WING")).toBe("r13,r14,r15,r16,r17");
    }
  });

  it("a room merge (something physical) takes the merged room off the schedule — and the new order stays", async () => {
    const { agent, partner } = await start();
    partner.commit((d) => {
      const res = mergeRooms({ data: d, routes: { sanitation: [], policing: [] }, floorCare: { schedules: [], projects: [] }, sets: [] }, "r7", ["r8"], rules);
      expect(res.ok).toBe(true);
    });
    expect(partner.order("102")).toBe("r7,r9,r10,r11,r12");
    await buildSchedules(agent);
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.order("102")).toBe("r6,r12,r11,r10,r9,r7");
      expect(t.room("r8")).toBeUndefined();
      expect(t.names()).toBe("101,102");
    }
  });

  it("both people reordered different schedules: each keeps their own", async () => {
    const { agent, partner } = await start();
    partner.commit((d) => moveInSchedule(d, d.v7.schedules!.find((s) => s.name === "101")!.id, "r1", 1));
    await buildSchedules(agent);
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.order("101")).toBe("r2,r1,r3,r4,r5");
      expect(t.order("102")).toBe(BUILT_102);
    }
  });
});

describe("the tablet no longer holds its last-agreed copy (its storage was closed or cleared)", () => {
  for (const how of ["lost", "an older one is all it has"] as const) {
    it(how + ": the organization's schedules stand, the tablet's own room edits still arrive", async () => {
      const { agent, partner } = await start();
      // one more agreed round, so the copy from the first round is an OLDER one
      agent.commit((d) => { applyRoomPatch(d, rules, "r1", { roomName: "LOBBY" }); });
      await agent.sync(); await partner.sync();
      const older = [...(await partner.kept.keys())];
      expect(older.every((k) => k.includes("#"))).toBe(true); // each copy is kept under its own hash
      if (how === "lost") partner.lost.on = true;
      else {
        // the way the app kept it before: one copy under the store's name — here, one from an earlier moment
        const stale = JSON.stringify(seed().v7);
        for (const k of older) await partner.kept.set(k, null);
        await partner.kept.set("opsmatrix_v7", stale);
      }
      partner.commit((d) => { applyRoomPatch(d, rules, "r8", { floorType: "Hard floor — finished" }); });
      partner.commit((d) => { applyRoomPatch(d, rules, "r14", { roomName: "LOUNGE" }); });
      partner.commit((d) => { applyRoomPatch(d, rules, "r3", { roomType: "Storage" }); });
      await buildSchedules(agent);
      await connect(partner, agent);
      for (const t of [agent, partner]) {
        expect(t.order("102")).toBe(BUILT_102);          // not the old order
        expect(t.order("101")).toBe("r1,r2,r3,r4,r5");   // r6 is on 102 only
        expect(t.names()).toBe("101,102");               // the deleted schedule stays deleted
        expect(t.room("r8")!.floorType).toBe("Hard floor — finished");
        expect(t.room("r14")!.roomName).toBe("LOUNGE");
        expect(t.room("r3")!.roomType).toBe("Storage");
        expect(t.room("r1")!.roomName).toBe("LOBBY");
      }
    });
  }

  it("a schedule and a room made on the tablet since it last agreed are kept; ones the organization deleted are not", async () => {
    const { agent, partner } = await start();
    partner.lost.on = true;
    partner.commit((d) => { const s = createSchedule(d, "NIGHTS", "3rd Shift", ""); addRoomsToSchedule(d, rules, s.id, ["r16", "r17"]); });
    partner.commit((d) => { d.v7.spaces!.push({ ...d.v7.spaces![17], id: "new1", roomNumber: "N-900", updatedAt: new Date().toISOString() }); });
    agent.commit((d) => { deleteSchedule(d, d.v7.schedules!.find((s) => s.name === "EAST WING")!.id); });
    agent.commit((d) => { d.v7.spaces = d.v7.spaces!.filter((r) => r.id !== "r18"); });
    await agent.sync();
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.names().split(",").sort()).toEqual(["101", "102", "NIGHTS"]);
      expect(t.order("NIGHTS")).toBe("r16,r17");
      expect(t.room("new1")).toBeDefined();
      expect(t.room("r18")).toBeUndefined();
    }
  });

  it("the moment the two agree is written down, and the copy kept is the one the bookkeeping names", async () => {
    const { partner } = await start();
    const meta = partner.meta();
    expect(typeof meta.cleanAt).toBe("string");
    const keys = await partner.kept.keys();
    expect(keys).toContain("opsmatrix_v7#" + meta.hashes.opsmatrix_v7);
    partner.commit((d) => { applyRoomPatch(d, rules, "r8", { fixtureCount: 2 }); });
    await partner.sync();
    const after = partner.meta();
    expect(after.cleanAt > meta.cleanAt).toBe(true);
    // one copy per store: the older one was let go
    expect((await partner.kept.keys()).filter((k) => k.startsWith("opsmatrix_v7#"))).toEqual(["opsmatrix_v7#" + after.hashes.opsmatrix_v7]);
  });
});

describe("an open page holding an older copy in memory", () => {
  it("its next save joins what the device holds now — it does not put the old schedules back", async () => {
    const { agent, partner } = await start();
    // The partner's page reads the workspace…
    const page = partner.read();
    // …then the device takes in the builder's morning WITHOUT this page hearing of it (another
    // open page of the app did the sync)
    await buildSchedules(agent);
    await partner.sync();
    expect(partner.order("102")).toBe(BUILT_102);
    // …and that other page saves a change of its own
    const there = JSON.parse(partner.storage.getItem("opsmatrix_v7")!);
    there.spaces.find((r: { id: string }) => r.id === "r2").roomName = "OTHER PAGE";
    partner.storage.setItem("opsmatrix_v7", JSON.stringify(there));
    // the page, still showing the old copy, saves one room edit
    tick();
    const next = draftOf(page);
    applyRoomPatch(next, rules, "r9", { fixtureCount: 4 });
    sealDraft(next);
    settleAllDayPlans(next, rules);
    (globalThis as unknown as { localStorage: unknown }).localStorage = partner.storage;
    saveClassic(next);
    // the page's own copy caught up with the device
    expect(next.v7.schedules!.map((s) => s.name).join(",")).toBe("101,102");
    await connect(partner, agent);
    for (const t of [agent, partner]) {
      expect(t.order("102")).toBe(BUILT_102);
      expect(t.order("101")).toBe("r1,r2,r3,r4,r5");
      expect(t.names()).toBe("101,102");
      expect(t.room("r9")!.fixtureCount).toBe(4);
      expect(t.room("r2")!.roomName).toBe("OTHER PAGE");
    }
  });

  it("taking back a change that could not be finished still works: the page's own last save is not 'newer storage'", async () => {
    const { partner } = await start();
    const before = partner.read();
    tick();
    const next = draftOf(before);
    deleteSchedule(next, next.v7.schedules!.find((s) => s.name === "EAST WING")!.id);
    sealDraft(next);
    saveClassic(next);
    expect(partner.names()).toBe("101,102");
    saveClassic(before);   // the rest of the change failed: the copy from before goes back
    expect(partner.names()).toBe("101,102,EAST WING");
  });

  it("a page that is up to date saves exactly what it holds (nothing is combined)", async () => {
    const { partner } = await start();
    partner.commit((d) => { deleteSchedule(d, d.v7.schedules!.find((s) => s.name === "EAST WING")!.id); });
    expect(partner.names()).toBe("101,102");
    partner.commit((d) => moveInSchedule(d, d.v7.schedules!.find((s) => s.name === "101")!.id, "r1", 1));
    expect(partner.order("101")).toBe("r2,r1,r3,r4,r5,r6");
  });
});
