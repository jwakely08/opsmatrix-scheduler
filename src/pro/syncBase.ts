// The BASE: each workspace store exactly as this device and the server last agreed on it.
// workspaceMerge.ts needs it to tell "the other tablet changed this" from "I changed this" when
// both saved since. It is kept apart from the workspace itself (never synced, never in a backup),
// in its own small IndexedDB database — whole buildings are too big for localStorage.
//
// A device without IndexedDB keeps the base in memory only: after a restart there is none, and
// the merge falls back to treating the server's copy as the truth (workspaceMerge.ts).
//
// The sync engine keeps each copy under the store's name AND the copy's own hash ("store#hash"),
// so a copy can never be mistaken for the one that belongs to another moment (2026-12-17).
//
// A tablet closes a page's IndexedDB connection when the page sits in the background; the next
// read or write then fails. Each failure opens the database again and tries once more before
// giving up to memory.

export interface BaseStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>;
  clear(): Promise<void>;
  /** every name something is kept under */
  keys(): Promise<string[]>;
}

export function memoryBase(): BaseStore {
  const m = new Map<string, string>();
  return {
    get: async (k) => (m.has(k) ? m.get(k)! : null),
    set: async (k, v) => { if (v === null) m.delete(k); else m.set(k, v); },
    clear: async () => { m.clear(); },
    keys: async () => [...m.keys()]
  };
}

const DB = "opsmatrix-sync-base", STORE = "kv";

export function deviceBase(): BaseStore {
  const fallback = memoryBase();
  let db: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    if (!db) {
      db = new Promise<IDBDatabase>((resolve, reject) => {
        let req: IDBOpenDBRequest;
        try { req = window.indexedDB.open(DB, 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
        req.onsuccess = () => {
          const d = req.result;
          // closed under the page (a tablet does that), or another page wants a newer layout: start over next time
          d.onclose = () => { db = null; };
          d.onversionchange = () => { try { d.close(); } catch { /* already closed */ } db = null; };
          resolve(d);
        };
        req.onerror = () => reject(req.error ?? new Error("IndexedDB would not open"));
        req.onblocked = () => reject(new Error("IndexedDB is blocked"));
      });
    }
    return db;
  };
  const once = <T,>(mode: IDBTransactionMode, work: (os: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> =>
    open().then((d) => new Promise<T | undefined>((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const req = work(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? (req as IDBRequest<T>).result : undefined);
      t.onerror = () => reject(t.error ?? new Error("IndexedDB failed"));
      t.onabort = () => reject(t.error ?? new Error("IndexedDB was stopped"));
    }));
  // the connection may have been closed under the page: open it again and try once more
  const run = <T,>(mode: IDBTransactionMode, work: (os: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> =>
    once(mode, work).catch(() => { db = null; return once(mode, work); });
  return {
    get: (k) => run<unknown>("readonly", (os) => os.get(k))
      .then((v) => (typeof v === "string" ? v : fallback.get(k)))
      .catch(() => fallback.get(k)),
    set: (k, v) => run("readwrite", (os) => { if (v === null) os.delete(k); else os.put(v, k); })
      .then(() => fallback.set(k, null))
      .catch(() => fallback.set(k, v)),
    clear: () => run("readwrite", (os) => { os.clear(); })
      .then(() => fallback.clear())
      .catch(() => fallback.clear()),
    keys: async () => {
      const kept = await run<IDBValidKey[]>("readonly", (os) => os.getAllKeys()).catch(() => undefined);
      return [...new Set([...(kept ?? []).map(String), ...(await fallback.keys())])];
    }
  };
}
