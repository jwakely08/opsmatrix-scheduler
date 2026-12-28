// OpsMatrix storage (Josh, 2026-10-20: "I can't get all the floors onto the platform").
//
// The workspace's big stores — the rooms (opsmatrix_v7), the floor plans and their pictures
// (opsmatrix_v7_plans) and the Calibration Editor's copies (opsmatrix_fusion_planstudio) — live in
// this browser's IndexedDB, which holds hundreds of MB on an iPad or a computer, instead of
// localStorage, which holds only about 5 MB per site. Every page's code keeps using localStorage
// exactly as before: for those keys, localStorage.getItem / setItem / removeItem work on an
// in-memory copy that this script fills from IndexedDB before the page's own code starts
// (pages wait for window.__opsmatrixStorage.ready), and every write is saved to IndexedDB at once.
// Data still in localStorage from an earlier version moves over on the first start. If IndexedDB
// can't be used, everything simply stays in localStorage, as before.
//
// The sync bookkeeping (opsmatrix_sync_meta — "this device holds the organization's copy as of…")
// is kept in the same place, and is only ever stored AFTER the data it describes is safely stored
// (2026-12-17). It used to sit in localStorage, which is written at once while a whole building's
// rooms take a moment: a tablet that closed the page in between came back with the OLD rooms and
// schedules and bookkeeping that called them current — and the sync then sent that old copy to
// everyone as this device's edits. Now a page cut off mid-save comes back with bookkeeping that is
// older than its data at worst, which the sync simply combines.
//
// A tablet also closes a page's IndexedDB connection when the page sits in the background; a save
// that finds it closed opens it again and saves again, in order.
//
// Also the room-maker for whatever stays in localStorage: when a save doesn't fit, the oldest
// editable floor copies give up room and the save is tried again.
//
// WHEN THE DEVICE CAN'T REACH ITS SAVED DATA (2026-12-28 — the day a whole organization's rooms
// and schedules were emptied): an iPad sometimes refuses to open IndexedDB on one page load. This
// script used to carry on "in localStorage, as before" — where a device that moved long ago holds
// NONE of its rooms. The page came up empty, saved that emptiness into localStorage, and the next
// start read "a copy in localStorage" as the newer one, put it over the real rooms and schedules,
// and the sync sent it to everyone. Now:
//   • a device whose data lives in IndexedDB is marked (HOME, in localStorage). On such a device a
//     start that cannot read IndexedDB tries again, then STOPS: api.broken is true, the big keys
//     read as nothing and CANNOT BE WRITTEN anywhere, and the page shows a notice instead of the
//     app (api.showBroken — maps.html and classic.html both call it). Nothing is changed.
//   • on such a device a copy found in localStorage never replaces the one in IndexedDB.
//
// Loaded first on every page that reads the workspace: maps.html, classic.html (inlined by
// scripts/make-classic.cjs) and, in the desktop suite, its home and research pages.
(function () {
  "use strict";
  if (window.__opsmatrixStorage) return;
  var api = { ready: Promise.resolve(), mode: "local", error: "" };
  window.__opsmatrixStorage = api;

  var store;
  try { store = window.localStorage; } catch (e) { return; }
  if (!store) return;
  var proto = Object.getPrototypeOf(store);
  var nativeGet = proto.getItem, nativeSet = proto.setItem, nativeRemove = proto.removeItem;
  var nativeKey = proto.key, nativeClear = proto.clear;
  var lengthOf = Object.getOwnPropertyDescriptor(proto, "length");

  var META = "opsmatrix_sync_meta";
  var BIG = ["opsmatrix_v7", "opsmatrix_v7_plans", "opsmatrix_fusion_planstudio", META];
  var EDITABLE = "opsmatrix_fusion_planstudio";
  var isBig = function (k) { return BIG.indexOf(String(k)) >= 0; };
  var cache = {};            // key → string, for the big keys once loaded
  var loaded = false;        // true once the big keys are served from IndexedDB
  var blocked = false;       // true when this device's data is in IndexedDB and it can't be reached
  // "this device keeps its workspace in IndexedDB" — set at the first start that read it
  var HOME = "opsmatrix_storage_home";
  var RETRY = "opsmatrix_storage_retry";
  function movedBefore() {
    try {
      if (nativeGet.call(store, HOME) === "indexeddb") return true;
      // a device from before the mark: it moved if it holds OpsMatrix settings but none of the big stores
      var n = lengthOf && lengthOf.get ? lengthOf.get.call(store) : 0, any = false;
      for (var i = 0; i < n; i++) {
        var k = String(nativeKey.call(store, i));
        if (k === META) continue;
        if (isBig(k)) return false;
        if (k.indexOf("opsmatrix_") === 0 || k.indexOf("om_") === 0) any = true;
      }
      return any;
    } catch (e) { return false; }
  }

  function isQuota(e) {
    return !!e && (e.name === "QuotaExceededError" || e.name === "NS_ERROR_DOM_QUOTA_REACHED" || e.code === 22 || e.code === 1014);
  }

  // ── IndexedDB ────────────────────────────────────────────────────────────
  var DB = "opsmatrix-storage", STORE = "kv";
  var dbPromise = null;
  function openDb() {
    if (!dbPromise) {
      dbPromise = new Promise(function (resolve, reject) {
        var req;
        try { req = window.indexedDB.open(DB, 1); } catch (e) { reject(e); return; }
        req.onupgradeneeded = function () { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error || new Error("IndexedDB would not open")); };
        req.onblocked = function () { reject(new Error("IndexedDB is blocked")); };
      });
    }
    return dbPromise;
  }
  function tx(mode, work) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(STORE, mode);
        var out = work(t.objectStore(STORE));
        t.oncomplete = function () { resolve(out && "result" in out ? out.result : undefined); };
        t.onerror = function () { reject(t.error || new Error("IndexedDB write failed")); };
        t.onabort = function () { reject(t.error || new Error("IndexedDB write was stopped")); };
      });
    });
  }
  function readBig() {
    return tx("readonly", function (os) {
      var got = {};
      BIG.forEach(function (k) { var r = os.get(k); r.onsuccess = function () { if (typeof r.result === "string") got[k] = r.result; }; });
      return { get result() { return got; } };
    });
  }

  // Every write goes to IndexedDB AT ONCE — its transaction is created inside setItem itself, so a
  // page that navigates away right after saving has already handed the write over. IndexedDB runs
  // read-write transactions on the same store in the order they're created, so writes land in
  // order. flush() resolves when everything written so far is safely stored.
  var openedDb = null;
  var pending = [];
  var warned = false;
  function failed(e) {
    api.error = String(e && e.message || e);
    if (!warned) {
      warned = true;
      try { window.alert("OpsMatrix couldn't save to this device's storage (" + api.error + "). Your last change may not be kept — make a backup (Scope → Data backup)."); } catch (x) { /* no alerts */ }
    }
  }
  // one write, on one connection. `closed` marks a failure that means the connection itself is gone.
  function putOn(db, k, v) {
    return new Promise(function (resolve, reject) {
      var t;
      try {
        t = db.transaction(STORE, "readwrite");
        if (v === null) t.objectStore(STORE)["delete"](k); else t.objectStore(STORE).put(v, k);
      } catch (e) {
        reject({ closed: true, error: e });
        return;
      }
      var gone = function (e) { return !!e && (e.name === "InvalidStateError" || e.name === "UnknownError"); };
      t.oncomplete = function () { resolve(); };
      t.onerror = function () { var e = t.error || new Error("IndexedDB write failed"); reject(gone(e) ? { closed: true, error: e } : e); };
      t.onabort = function () { var e = t.error || new Error("IndexedDB write was stopped"); reject(gone(e) ? { closed: true, error: e } : e); };
    });
  }
  // the connection was closed under the page: every write from the first failed one on waits for
  // the new connection and is made again there, in the order it was asked for
  var reopening = null;
  function reopen() {
    if (!reopening) {
      dbPromise = null;
      reopening = openDb().then(function (db) {
        openedDb = db;
        // let the writes already waiting go first, then new writes use the connection directly
        setTimeout(function () { reopening = null; }, 0);
        return db;
      }, function (e) { reopening = null; throw e; });
    }
    return reopening;
  }
  // made again after a lost connection, a write stores what the page holds NOW (so a write that is
  // repeated late can never put an older copy over a newer one); the bookkeeping repeats as it was
  function again(db, k, v) {
    if (k === META) return putOn(db, k, v);
    return putOn(db, k, Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null);
  }
  function put(k, v) {
    var done = reopening
      ? reopening.then(function (db) { return again(db, k, v); })
      : putOn(openedDb, k, v)["catch"](function (e) {
        if (!e || !e.closed) throw e;
        return reopen().then(function (db) { return again(db, k, v); }, function () { throw e.error; });
      });
    return done["catch"](function (e) { throw e && e.closed ? e.error : e; });
  }
  function track(done) {
    done = done["catch"](failed);
    pending.push(done);
    done.then(function () { var i = pending.indexOf(done); if (i >= 0) pending.splice(i, 1); });
    return done;
  }
  function persist(k, v) {
    if (k !== META) return track(put(k, v));
    // the sync bookkeeping: stored only once everything written before it is safely stored, and
    // never after a save has failed — it must not describe data this device did not keep.
    // (Taking it away is always safe: a device with none takes the organization's copy as it is.)
    return track(Promise.all(pending.slice()).then(function () {
      if (v !== null && api.error) return undefined;
      return put(k, v);
    }));
  }
  api.flush = function () { return Promise.all(pending.slice()).then(function () { return undefined; }); };

  // ── localStorage, as every page's code sees it ───────────────────────────
  function allKeys(self) {
    var out = [], n = lengthOf.get.call(self);
    for (var i = 0; i < n; i++) { var k = nativeKey.call(self, i); if (!(loaded && isBig(k))) out.push(k); }
    if (loaded) for (var key in cache) if (Object.prototype.hasOwnProperty.call(cache, key)) out.push(key);
    return out;
  }
  function nativeSetWithRoom(self, k, v) {
    try {
      return nativeSet.call(self, k, v);
    } catch (e) {
      if (self !== store || String(k) === EDITABLE || !isQuota(e)) throw e;
      // still in localStorage (no IndexedDB here): the oldest editable floor copies give up room
      var sets;
      try { sets = JSON.parse(nativeGet.call(self, EDITABLE) || "[]"); } catch (x) { sets = []; }
      if (!Array.isArray(sets) || !sets.length) throw e;
      while (sets.length) {
        var oldest = 0;
        for (var i = 1; i < sets.length; i++) {
          var a = String((sets[i] && (sets[i].updatedAt || sets[i].createdAt)) || "");
          var b = String((sets[oldest] && (sets[oldest].updatedAt || sets[oldest].createdAt)) || "");
          if (a < b) oldest = i;
        }
        sets.splice(oldest, 1);
        try { nativeSet.call(self, EDITABLE, JSON.stringify(sets)); } catch (x) { continue; }
        try { return nativeSet.call(self, k, v); } catch (e2) { if (!isQuota(e2)) throw e2; }
      }
      throw e;
    }
  }
  proto.getItem = function (k) {
    if (this === store && blocked && isBig(k)) return null;
    if (this === store && loaded && isBig(k)) return Object.prototype.hasOwnProperty.call(cache, String(k)) ? cache[String(k)] : null;
    return nativeGet.call(this, k);
  };
  proto.setItem = function (k, v) {
    // the device's real copy can't be reached: nothing may be written in its place, anywhere
    if (this === store && blocked && isBig(k)) return;
    if (this === store && loaded && isBig(k)) {
      var s = String(v);
      cache[String(k)] = s;
      persist(String(k), s);
      return;
    }
    return nativeSetWithRoom(this, k, v);
  };
  proto.removeItem = function (k) {
    if (this === store && blocked && isBig(k)) return;
    if (this === store && loaded && isBig(k)) {
      delete cache[String(k)];
      persist(String(k), null);
    }
    return nativeRemove.call(this, k);
  };
  proto.key = function (i) {
    if (this !== store || !loaded) return nativeKey.call(this, i);
    var all = allKeys(this);
    return i >= 0 && i < all.length ? all[i] : null;
  };
  proto.clear = function () {
    if (this === store && blocked) return;
    if (this === store && loaded) {
      for (var k in cache) if (Object.prototype.hasOwnProperty.call(cache, k)) persist(k, null);
      cache = {};
    }
    return nativeClear.call(this);
  };
  if (lengthOf && lengthOf.get) {
    Object.defineProperty(proto, "length", {
      configurable: true,
      enumerable: lengthOf.enumerable,
      get: function () { return this !== store || !loaded ? lengthOf.get.call(this) : allKeys(this).length; }
    });
  }

  // another open OpsMatrix page (a second tab) sees this page's writes
  var channel = null;
  try { channel = new BroadcastChannel("opsmatrix-storage"); } catch (e) { channel = null; }
  if (channel) {
    channel.onmessage = function (ev) {
      var m = ev && ev.data;
      if (!loaded || !m || !isBig(m.k)) return;
      if (m.v === null) delete cache[m.k]; else cache[m.k] = String(m.v);
      // the page holds its own copy of the data in memory: it is told, so that it reads it again
      // (MapsApp does) rather than keep working on — and later save — the copy from before
      if (m.k !== META) {
        try { window.dispatchEvent(new CustomEvent("opsmatrix:storage-elsewhere", { detail: { key: m.k } })); } catch (e) { /* no events here */ }
      }
    };
    var announce = persist;
    persist = function (k, v) { try { channel.postMessage({ k: k, v: v }); } catch (e) { /* alone */ } return announce(k, v); };
  }

  // The notice a page shows instead of the app when this device's data can't be reached. The first
  // two times it simply loads the page again (an iPad that lost its storage connection gets it back
  // on a fresh load); after that it says so and waits for a tap.
  api.broken = false;
  api.showBroken = function () {
    var tries = 0;
    try { tries = Number(window.sessionStorage.getItem(RETRY)) || 0; } catch (e) { tries = 0; }
    var again = function () { try { window.location.reload(); } catch (e) { /* stays */ } };
    var auto = tries < 2;
    if (auto) { try { window.sessionStorage.setItem(RETRY, String(tries + 1)); } catch (e) { auto = false; } }
    try {
      var doc = window.document;
      var box = doc.createElement("div");
      box.setAttribute("role", "alert");
      box.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#0b1220;color:#e2e8f0;font:17px/1.5 system-ui,-apple-system,sans-serif;padding:24px;text-align:center";
      var inner = doc.createElement("div");
      inner.style.cssText = "max-width:520px";
      var h = doc.createElement("h1");
      h.style.cssText = "font-size:22px;margin:0 0 12px";
      h.textContent = auto ? "Opening your saved rooms\u2026" : "This device can't reach its saved rooms right now";
      var p = doc.createElement("p");
      p.style.cssText = "margin:0 0 18px;color:#cbd5e1";
      p.textContent = auto
        ? "One moment."
        : "Nothing has been changed or lost. Close this page and open OpsMatrix again. If you see this again, restart the device.";
      inner.appendChild(h); inner.appendChild(p);
      if (!auto) {
        var b = doc.createElement("button");
        b.textContent = "Try again";
        b.style.cssText = "font:inherit;font-weight:700;padding:12px 22px;border-radius:12px;border:0;background:#0d9488;color:#fff;cursor:pointer";
        b.onclick = again;
        inner.appendChild(b);
      }
      box.appendChild(inner);
      (doc.body || doc.documentElement).appendChild(box);
    } catch (e) { /* no page to write on */ }
    if (auto) setTimeout(again, 900);
  };

  // ── start: fill the in-memory copy, move anything left in localStorage over ─
  if (!window.indexedDB) {
    // no IndexedDB at all on a device whose data lives there: the same stop
    if (movedBefore()) { blocked = true; api.broken = true; api.mode = "unavailable"; api.error = "IndexedDB is not available"; }
    return;
  }
  // an iPad that has just woken can refuse the first try: a few more, a moment apart
  function readBigPatiently(left) {
    return readBig()["catch"](function (e) {
      if (left <= 0 || typeof setTimeout !== "function") throw e;
      dbPromise = null;
      return new Promise(function (resolve) { setTimeout(resolve, 300); }).then(function () { return readBigPatiently(left - 1); });
    });
  }
  api.ready = readBigPatiently(3).then(function (fromDb) {
    var home = false;
    try { home = nativeGet.call(store, HOME) === "indexeddb"; } catch (e) { home = false; }
    var fresh = {}, moving = [], stray = [];
    BIG.forEach(function (k) {
      var inLocal = nativeGet.call(store, k);
      var inDb = typeof fromDb[k] === "string" ? fromDb[k] : null;
      // On a device that already keeps its data in IndexedDB, a copy in localStorage was written by
      // a page that could not reach IndexedDB: it is NOT newer, and never replaces the real one.
      if (inLocal !== null && home && inDb !== null) { fresh[k] = inDb; stray.push(k); }
      // otherwise the big keys are never written to localStorage once moved, so a copy there is
      // newer (an earlier version of OpsMatrix, or the very first start)
      else if (inLocal !== null) { fresh[k] = inLocal; moving.push(k); }
      else if (inDb !== null) fresh[k] = inDb;
    });
    // all of it moves in ONE transaction, and localStorage lets go only after it's safely in
    var moved = moving.length
      ? tx("readwrite", function (os) { moving.forEach(function (k) { os.put(fresh[k], k); }); })
      : Promise.resolve();
    return Promise.all([moved, openDb()]).then(function (got) {
      moving.concat(stray).forEach(function (k) { try { nativeRemove.call(store, k); } catch (x) { /* freed next start */ } });
      openedDb = got[1];
      cache = fresh;
      loaded = true;
      api.mode = "indexeddb";
      try { nativeSet.call(store, HOME, "indexeddb"); } catch (x) { /* marked next start */ }
      try { window.sessionStorage.removeItem(RETRY); } catch (x) { /* none kept */ }
    });
  })["catch"](function (e) {
    api.error = String(e && e.message || e);
    if (movedBefore()) {
      // this device's rooms are in IndexedDB and it can't be read: STOP. Nothing is read as empty
      // and nothing can be written over the real copy; the page shows api.showBroken() instead.
      loaded = false; cache = {}; blocked = true; api.broken = true; api.mode = "unavailable";
      return;
    }
    // IndexedDB can't be used here and never held this device's data: everything stays in localStorage, as before
    loaded = false; cache = {}; api.mode = "local";
  });
})();
