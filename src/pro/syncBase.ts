// The BASE: each workspace store exactly as this device and the server last agreed on it.
// workspaceMerge.ts needs it to tell "the other tablet changed this" from "I changed this" when
// both saved since. It is kept apart from the workspace itself (never synced, never in a backup),
// in its own small IndexedDB database — whole buildings are too big for localStorage.
//
// A device without IndexedDB keeps the base in memory only: after a restart there is none, and
// the merge falls back to keeping both sides' records (nothing is lost; a deletion made on the
// other tablet in that window can come back).

export interface BaseStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string | null): Promise<void>;
  clear(): Promise<void>;
}

export function memoryBase(): BaseStore {
  const m = new Map<string, string>();
  return {
    get: async (k) => (m.has(k) ? m.get(k)! : null),
    set: async (k, v) => { if (v === null) m.delete(k); else m.set(k, v); },
    clear: async () => { m.clear(); }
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
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB would not open"));
        req.onblocked = () => reject(new Error("IndexedDB is blocked"));
      });
    }
    return db;
  };
  const run = <T,>(mode: IDBTransactionMode, work: (os: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> =>
    open().then((d) => new Promise<T | undefined>((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const req = work(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? (req as IDBRequest<T>).result : undefined);
      t.onerror = () => reject(t.error ?? new Error("IndexedDB failed"));
      t.onabort = () => reject(t.error ?? new Error("IndexedDB was stopped"));
    }));
  return {
    get: (k) => run<unknown>("readonly", (os) => os.get(k))
      .then((v) => (typeof v === "string" ? v : null))
      .catch(() => fallback.get(k)),
    set: (k, v) => run("readwrite", (os) => { if (v === null) os.delete(k); else os.put(v, k); })
      .then(() => undefined)
      .catch(() => fallback.set(k, v)),
    clear: () => run("readwrite", (os) => { os.clear(); })
      .then(() => undefined)
      .catch(() => fallback.clear())
  };
}
