import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const SRC = fs.readFileSync(path.join(__dirname, "..", "..", "public", "storage-room.js"), "utf8");
const EDITABLE = "opsmatrix_fusion_planstudio";

/** a localStorage that holds `limit` characters (keys + values), like a browser's */
function makeStorage(limit: number) {
  class TestStorage {
    m = new Map<string, string>();
    getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
    setItem(k: string, v: string) {
      let total = k.length + String(v).length;
      for (const [key, val] of this.m) if (key !== k) total += key.length + val.length;
      if (total > limit) { const e = new Error("The quota has been exceeded."); e.name = "QuotaExceededError"; throw e; }
      this.m.set(k, String(v));
    }
  }
  const store = new TestStorage();
  vm.runInNewContext(SRC, { window: { localStorage: store }, console: { warn() { /* quiet */ } } });
  return store;
}

const set = (id: string, at: string, size: number) => ({ id, updatedAt: at, picture: { dataUrl: "x".repeat(size) } });

describe("storage room-maker", () => {
  it("makes room by dropping the oldest editable floor copy, and the save goes through", () => {
    const s = makeStorage(4000);
    s.setItem(EDITABLE, JSON.stringify([set("new", "2026-10-20", 1000), set("old", "2026-09-01", 1000)]));
    s.setItem("opsmatrix_v7", "y".repeat(2000)); // doesn't fit beside both copies
    expect(s.getItem("opsmatrix_v7")).toHaveLength(2000);
    expect(JSON.parse(s.getItem(EDITABLE)!).map((x: { id: string }) => x.id)).toEqual(["new"]);
  });

  it("still fails plainly when there's nothing optional left to give up", () => {
    const s = makeStorage(1000);
    expect(() => s.setItem("opsmatrix_v7", "y".repeat(2000))).toThrow(/quota/);
    s.setItem(EDITABLE, "[]");
    expect(() => s.setItem("opsmatrix_v7", "y".repeat(2000))).toThrow(/quota/);
  });

  it("never sacrifices other copies to save an editable copy itself", () => {
    const s = makeStorage(2500);
    s.setItem(EDITABLE, JSON.stringify([set("a", "2026-10-01", 1000)]));
    expect(() => s.setItem(EDITABLE, JSON.stringify([set("a", "2026-10-01", 1000), set("b", "2026-10-02", 2000)]))).toThrow(/quota/);
    expect(JSON.parse(s.getItem(EDITABLE)!)).toHaveLength(1);
  });

  it("passes other errors through untouched", () => {
    const s = makeStorage(100000);
    s.setItem(EDITABLE, JSON.stringify([set("a", "2026-10-01", 10)]));
    const broken = { toString() { throw new TypeError("bad value"); } };
    expect(() => s.setItem("opsmatrix_v7", broken as unknown as string)).toThrow(TypeError);
    expect(JSON.parse(s.getItem(EDITABLE)!)).toHaveLength(1);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════
// THE SYNC BOOKKEEPING IS STORED WITH THE DATA, AND NEVER AHEAD OF IT (2026-12-17). A pretend
// IndexedDB whose writes land a moment later — and can be cut off, fail, or find the connection
// closed — the way a tablet's does.
// ═════════════════════════════════════════════════════════════════════════════════════════════
const META = "opsmatrix_sync_meta";

function makeDisk() {
  const disk = {
    kept: new Map<string, string>(),
    /** the page was closed: nothing still on its way is stored */
    cutOff: false,
    /** the tablet closed the connection under the page: the next write finds it gone */
    closeNext: 0,
    /** this key's next write fails (the device is out of room) */
    failKey: "",
    opened: 0,
    /** the device refuses to open its storage this many times (an iPad just woken) */
    failOpen: 0,
    indexedDB: {
      open() {
        const req: Record<string, unknown> = {};
        if (disk.failOpen > 0) {
          disk.failOpen--;
          setTimeout(() => { req.error = new Error("Connection to Indexed Database server lost. Refresh the page to try again"); (req.onerror as () => void)?.(); }, 0);
          return req;
        }
        const connection = { n: ++disk.opened, objectStoreNames: { contains: () => true }, createObjectStore() { /* there */ },
          transaction(_store: string, mode: string) {
            if (mode === "readwrite" && disk.closeNext > 0) { disk.closeNext--; const e = new Error("The database connection is closing."); e.name = "InvalidStateError"; throw e; }
            const ops: (() => void)[] = [];
            let fail = false;
            const t: Record<string, unknown> = {
              error: null,
              objectStore: () => ({
                get(k: string) { const r: Record<string, unknown> = {}; setTimeout(() => { r.result = disk.kept.get(k); (r.onsuccess as () => void)?.(); }, 0); return r; },
                put(v: string, k: string) { if (k === disk.failKey) { fail = true; disk.failKey = ""; } ops.push(() => disk.kept.set(k, v)); },
                delete(k: string) { ops.push(() => disk.kept.delete(k)); }
              })
            };
            setTimeout(() => {
              if (disk.cutOff) return;
              if (fail) { const e = new Error("out of room"); e.name = "QuotaExceededError"; t.error = e; (t.onabort as () => void)?.(); return; }
              for (const op of ops) op();
              (t.oncomplete as () => void)?.();
            }, 4);
            return t;
          }
        };
        setTimeout(() => { req.result = connection; (req.onsuccess as () => void)?.(); }, 0);
        return req;
      }
    }
  };
  return disk;
}

/** one page of the app starting on a device: its localStorage, as the page's code sees it */
async function openPage(local: Map<string, string>, disk: ReturnType<typeof makeDisk>) {
  class PageStorage {
    getItem(k: string) { return local.has(k) ? local.get(k)! : null; }
    setItem(k: string, v: string) { local.set(k, String(v)); }
    removeItem(k: string) { local.delete(k); }
    key(i: number) { return [...local.keys()][i] ?? null; }
    get length() { return local.size; }
  }
  const store = new PageStorage();
  const alerts: string[] = [];
  const heard: string[] = [];
  const window: Record<string, unknown> = {
    localStorage: store, indexedDB: disk.indexedDB,
    alert: (m: string) => { alerts.push(m); },
    dispatchEvent: (e: { detail?: { key?: string } }) => { heard.push(String(e.detail?.key)); return true; }
  };
  vm.runInNewContext(SRC, { window, setTimeout, console: { warn() { /* quiet */ } } });
  const api = window.__opsmatrixStorage as { ready: Promise<unknown>; flush: () => Promise<unknown>; mode: string; error: string; broken?: boolean };
  await api.ready;
  return { store, api, alerts, heard };
}
const later = (ms = 25) => new Promise((r) => setTimeout(r, ms));

describe("the sync bookkeeping is stored with the data, never ahead of it", () => {
  it("it lives in the device's big storage, and a copy left in localStorage by an older version moves over", async () => {
    const local = new Map([[META, '{"rev":4}'], ["opsmatrix_v7", "rooms@4"]]);
    const disk = makeDisk();
    const page = await openPage(local, disk);
    expect(page.api.mode).toBe("indexeddb");
    expect(page.store.getItem(META)).toBe('{"rev":4}');
    expect(disk.kept.get(META)).toBe('{"rev":4}');
    expect(local.has(META)).toBe(false);
    page.store.setItem(META, '{"rev":5}');
    await page.api.flush();
    expect(disk.kept.get(META)).toBe('{"rev":5}');
    expect(local.has(META)).toBe(false);
  });

  it("the page is closed in the middle of taking in another tablet's changes: it comes back with the OLD bookkeeping beside the old rooms", async () => {
    const disk = makeDisk();
    let page = await openPage(new Map(), disk);
    page.store.setItem("opsmatrix_v7", "rooms@4"); page.store.setItem(META, '{"rev":4}');
    await page.api.flush();
    // the sync writes the newer rooms, then its bookkeeping — and the tablet closes the page
    page.store.setItem("opsmatrix_v7", "rooms@5"); page.store.setItem(META, '{"rev":5}');
    disk.cutOff = true;
    await later();
    disk.cutOff = false;
    page = await openPage(new Map(), disk);
    // (before: the bookkeeping sat in localStorage and said rev 5 beside rooms@4 — and the old
    // rooms were then sent to everyone as this device's changes)
    expect(page.store.getItem("opsmatrix_v7")).toBe("rooms@4");
    expect(page.store.getItem(META)).toBe('{"rev":4}');
  });

  it("the rooms could not be stored (out of room): the bookkeeping that describes them is not stored either", async () => {
    const disk = makeDisk();
    let page = await openPage(new Map(), disk);
    page.store.setItem("opsmatrix_v7", "rooms@4"); page.store.setItem(META, '{"rev":4}');
    await page.api.flush();
    disk.failKey = "opsmatrix_v7";
    page.store.setItem("opsmatrix_v7", "rooms@5"); page.store.setItem(META, '{"rev":5}');
    await page.api.flush();
    expect(page.alerts).toHaveLength(1);                     // the person is told the save did not keep
    // …and nothing after it claims otherwise, for as long as this page is open
    page.store.setItem(META, '{"rev":6}');
    await page.api.flush();
    page = await openPage(new Map(), disk);
    expect(page.store.getItem("opsmatrix_v7")).toBe("rooms@4");
    expect(page.store.getItem(META)).toBe('{"rev":4}');
  });

  it("the tablet closed the storage connection under the page: the save opens it again and is kept, in order, with no alarm", async () => {
    const disk = makeDisk();
    let page = await openPage(new Map(), disk);
    page.store.setItem("opsmatrix_v7", "rooms@4");
    await page.api.flush();
    const opened = disk.opened;
    disk.closeNext = 2;
    page.store.setItem("opsmatrix_v7", "rooms@5");
    page.store.setItem("opsmatrix_v7", "rooms@6");
    page.store.setItem(META, '{"rev":6}');
    await page.api.flush();
    expect(page.alerts).toEqual([]);
    expect(disk.opened).toBe(opened + 1);
    expect(disk.kept.get("opsmatrix_v7")).toBe("rooms@6");
    expect(disk.kept.get(META)).toBe('{"rev":6}');
    // and the page goes on saving on the new connection
    page.store.setItem("opsmatrix_v7", "rooms@7");
    await page.api.flush();
    page = await openPage(new Map(), disk);
    expect(page.store.getItem("opsmatrix_v7")).toBe("rooms@7");
  });
});

// ═════════════════════════════════════════════════════════════════════
// THE DEVICE CAN'T REACH ITS SAVED ROOMS ON ONE PAGE LOAD (2026-12-28). That morning an iPad
// refused to open IndexedDB once; the page carried on "in localStorage", where a moved device
// holds no rooms; it came up empty, saved the emptiness, and the next start put that over the real
// rooms — which the sync then sent to everyone. 2,521 rooms and 51 schedules.
// ═════════════════════════════════════════════════════════════════════
const HOME = "opsmatrix_storage_home";
const BLANK = JSON.stringify({ shifts: [1, 2, 3], settings: { campus: "Main Campus" } });

describe("a device that can't reach its saved rooms stops — it never starts empty", () => {
  it("a start that cannot open the storage reads nothing, WRITES NOTHING, and says it is broken; the next start has every room", async () => {
    const local = new Map<string, string>();
    const disk = makeDisk();
    // an ordinary day first: the rooms are in the device's big storage, and the device is marked
    const day1 = await openPage(local, disk);
    day1.store.setItem("opsmatrix_v7", "2521 rooms");
    day1.store.setItem(META, '{"rev":4191}');
    await day1.api.flush();
    expect(local.get(HOME)).toBe("indexeddb");
    expect(local.has("opsmatrix_v7")).toBe(false);

    // the morning: the storage will not open, however often it is asked
    disk.failOpen = 99;
    const bad = await openPage(local, disk);
    expect(bad.api.broken).toBe(true);
    expect(bad.api.mode).toBe("unavailable");
    expect(bad.store.getItem("opsmatrix_v7")).toBeNull();
    // the page (had it started) saving its blank data, and the sync its bookkeeping: neither lands anywhere
    bad.store.setItem("opsmatrix_v7", BLANK);
    bad.store.setItem(META, '{"rev":4192}');
    bad.store.removeItem("opsmatrix_v7_plans");
    await later();
    expect(local.has("opsmatrix_v7")).toBe(false);
    expect(local.has(META)).toBe(false);
    expect(bad.store.getItem("opsmatrix_v7")).toBeNull();
    expect(disk.kept.get("opsmatrix_v7")).toBe("2521 rooms");

    // the next start, storage back: everything as it was left the night before
    disk.failOpen = 0;
    const next = await openPage(local, disk);
    expect(next.api.broken).toBeFalsy();
    expect(next.store.getItem("opsmatrix_v7")).toBe("2521 rooms");
    expect(next.store.getItem(META)).toBe('{"rev":4191}');
  });

  it("a storage that refuses twice and then opens is simply waited for", async () => {
    const local = new Map<string, string>([[HOME, "indexeddb"]]);
    const disk = makeDisk();
    disk.kept.set("opsmatrix_v7", "2521 rooms");
    disk.failOpen = 2;
    const page = await openPage(local, disk);
    expect(page.api.broken).toBeFalsy();
    expect(page.api.mode).toBe("indexeddb");
    expect(page.store.getItem("opsmatrix_v7")).toBe("2521 rooms");
  });

  it("a blank copy left in localStorage by a broken start never replaces the real one", async () => {
    // exactly what the old code left behind that morning
    const local = new Map<string, string>([[HOME, "indexeddb"], ["opsmatrix_v7", BLANK]]);
    const disk = makeDisk();
    disk.kept.set("opsmatrix_v7", "2521 rooms");
    const page = await openPage(local, disk);
    expect(page.store.getItem("opsmatrix_v7")).toBe("2521 rooms");
    await page.api.flush();
    expect(disk.kept.get("opsmatrix_v7")).toBe("2521 rooms");
    expect(local.has("opsmatrix_v7")).toBe(false); // the stray copy is gone
  });

  it("a device from before the mark is known by what it holds: settings but none of the big stores", async () => {
    const local = new Map<string, string>([["opsmatrix_fusion_rules", "{}"], ["om_map_label", "number"]]);
    const disk = makeDisk();
    disk.kept.set("opsmatrix_v7", "2521 rooms");
    disk.failOpen = 99;
    const bad = await openPage(local, disk);
    expect(bad.api.broken).toBe(true);
    bad.store.setItem("opsmatrix_v7", BLANK);
    expect(local.has("opsmatrix_v7")).toBe(false);
  });

  it("a device that never moved (no IndexedDB data of its own) still works in localStorage, as before", async () => {
    const fresh = new Map<string, string>();
    const disk = makeDisk();
    disk.failOpen = 99;
    const page = await openPage(fresh, disk);
    expect(page.api.broken).toBeFalsy();
    expect(page.api.mode).toBe("local");
    page.store.setItem("opsmatrix_v7", "first rooms");
    expect(fresh.get("opsmatrix_v7")).toBe("first rooms");
    // and one still holding its rooms in localStorage (an old version) keeps reading them there
    const old = new Map<string, string>([["opsmatrix_v7", "old rooms"], ["opsmatrix_fusion_rules", "{}"]]);
    const page2 = await openPage(old, disk);
    expect(page2.api.broken).toBeFalsy();
    expect(page2.store.getItem("opsmatrix_v7")).toBe("old rooms");
  });
});
