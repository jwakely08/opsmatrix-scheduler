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
    indexedDB: {
      open() {
        const req: Record<string, unknown> = {};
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
  const api = window.__opsmatrixStorage as { ready: Promise<unknown>; flush: () => Promise<unknown>; mode: string; error: string };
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
