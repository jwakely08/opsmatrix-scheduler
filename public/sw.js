// OpsMatrix service worker — the app opens with NO connection, and is still always the newest build.
//
// Josh, 2026-12-07: "I want the ability to work offline without losing information… there may be
// periods of time where I work offline for a long period of time."
//
// The DATA was always on the device (storage-room.js; the sync engine uploads it when it can).
// What was missing was the APP: this worker used to keep only the pages someone had happened to
// open, so a screen never visited online — Save as PDF, an export, a whole page — simply wasn't
// there in a basement. Now:
//
//   • INSTALL: every file the app is made of is saved on the device (the build writes the list
//     below — scripts/offline-list.mjs). One visit online is enough for all of it.
//   • PAGES are network-first, as before — a launch with a connection always gets the newest build
//     (a cache-first page is how an installed app ends up showing last month's version). But the
//     network gets four seconds, not forever: on a weak signal the saved copy opens instead.
//   • The app's own script and style files carry their contents in their names; one that is saved
//     is used as is and never fetched twice.
//   • Everything else on this site: network first, the saved copy when that fails.
//
// Never touches a POST, or any other site (the sign-in server, the sync) — those go straight to
// the network, uncached. The two font hosts are the one exception: their files are kept so the
// lettering doesn't change offline.
//
// The three lines below are rewritten at build time. As committed (and under `npm run dev`) the
// list is empty: nothing is saved ahead of time, and the worker still does the rest.
const BUILD = "dev";
const HOME = "classic.html";
const PRECACHE = [];

const SHELL = "opsmatrix-shell-" + BUILD;
const ASSETS = "opsmatrix-assets";
const FONTS = "opsmatrix-fonts";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
const PAGE_WAIT_MS = 4000;

const here = (path) => new URL(path, self.registration.scope).href;
const isAsset = (path) => path.indexOf("assets/") === 0;

/** the same answer without the "arrived by a redirect" mark (see saveApp) */
async function plain(res) {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

/** the addresses one page may be saved under: /maps.html and /maps are the same page */
function pageKeys(url) {
  const key = url.origin + url.pathname; // classic.html?goto=… and classic.html are one page
  if (/\.html$/.test(key)) return [key, key.slice(0, -5)];
  if (/\/$/.test(key)) return [key];
  return [key, key + ".html"];
}

/** save every file of the app that isn't saved yet; how many could not be fetched */
async function saveApp() {
  const shell = await caches.open(SHELL);
  const assets = await caches.open(ASSETS);
  let missing = 0;
  // a few at a time: a tablet on hospital wifi, not a server
  const queue = PRECACHE.slice();
  const worker = async () => {
    for (let path = queue.shift(); path !== undefined; path = queue.shift()) {
      const cache = isAsset(path) ? assets : shell;
      const url = here(path);
      try {
        if (await cache.match(url)) continue; // this build's copy is already here
        const res = await fetch(new Request(url, { cache: "no-cache" }));
        if (!res.ok || res.type !== "basic") { missing++; continue; }
        // Some hosts serve maps.html at /maps and answer the .html address with a redirect
        // (Cloudflare Pages does). The page is kept under BOTH addresses, as a plain copy — a
        // browser refuses to open a page from an answer that came by way of a redirect.
        const copy = await plain(res);
        const landed = res.redirected && res.url ? new URL(res.url) : null;
        if (landed && landed.origin === self.location.origin) await cache.put(landed.origin + landed.pathname, copy.clone());
        await cache.put(url, copy);
      } catch (e) { missing++; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return missing;
}

/** is every file of the app on this device? */
async function offlineStatus() {
  const shell = await caches.open(SHELL);
  const assets = await caches.open(ASSETS);
  let have = 0;
  for (const path of PRECACHE) {
    if (await (isAsset(path) ? assets : shell).match(here(path))) have++;
  }
  return { build: BUILD, total: PRECACHE.length, have: have, ready: PRECACHE.length > 0 && have === PRECACHE.length };
}

self.addEventListener("install", (event) => {
  // take over immediately rather than waiting for every tab to close
  self.skipWaiting();
  event.waitUntil(saveApp().catch(() => undefined));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // older builds' pages go; this build's stay
    const keep = [SHELL, ASSETS, FONTS];
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => keep.indexOf(k) < 0).map((k) => caches.delete(k)));
    // script and style files no build uses any more
    if (PRECACHE.length) {
      const wanted = new Set(PRECACHE.filter(isAsset).map(here));
      const assets = await caches.open(ASSETS);
      const held = await assets.keys();
      await Promise.all(held.filter((r) => !wanted.has(r.url)).map((r) => assets.delete(r)));
    }
    await self.clients.claim();
    // anything the install couldn't fetch (the connection dropped half-way): try again now
    await saveApp().catch(() => undefined);
  })());
});

// the page asks "can I go offline?" (src/pro/InstallHelp.tsx) — and may ask for another try
self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  const port = event.ports && event.ports[0];
  if (type !== "offline-status" && type !== "offline-fetch") return;
  event.waitUntil((async () => {
    if (type === "offline-fetch") await saveApp().catch(() => undefined);
    const status = await offlineStatus();
    if (port) port.postMessage(status);
  })());
});

/** the answer, unless it takes longer than `ms` */
function withinMs(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("slow")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

/** a page: the network's copy when it comes in time, otherwise the one saved on this device */
async function page(req) {
  const url = new URL(req.url);
  const shell = await caches.open(SHELL);
  const keys = pageKeys(url);
  const key = keys[0];
  let saved = null;
  for (const k of keys) { saved = (await shell.match(k)) || null; if (saved) break; }
  if (!saved) saved = (await caches.match(key)) || null;
  const home = saved ? null : ((await shell.match(here(HOME))) || null);
  try {
    const fetching = fetch(req);
    const res = await (saved || home ? withinMs(fetching, PAGE_WAIT_MS) : fetching);
    if (res && res.ok && res.type === "basic" && !res.redirected) {
      shell.put(key, res.clone()).catch(() => undefined);
    }
    // a page that isn't there (a typed address) while the app is: the app
    if (res && res.status === 404 && home) return home;
    return res;
  } catch (e) {
    if (saved) return saved;
    if (home) return home;
    throw e;
  }
}

/** a script or style file of the app: the saved one is the right one, always */
async function asset(req) {
  const assets = await caches.open(ASSETS);
  const hit = await assets.match(req.url);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && res.ok && res.type === "basic") assets.put(req.url, res.clone()).catch(() => undefined);
  return res;
}

/** anything else on this site: fresh when possible, saved when not */
async function fresh(req) {
  const shell = await caches.open(SHELL);
  const saved = (await shell.match(req.url)) || null;
  try {
    const fetching = fetch(req);
    const res = await (saved ? withinMs(fetching, PAGE_WAIT_MS) : fetching);
    if (res && res.ok && res.type === "basic") shell.put(req.url, res.clone()).catch(() => undefined);
    return res;
  } catch (e) {
    if (saved) return saved;
    throw e;
  }
}

/** the lettering: the saved copy at once, refreshed behind it */
async function font(req) {
  const fonts = await caches.open(FONTS);
  const saved = await fonts.match(req.url);
  const refresh = fetch(req).then((res) => {
    if (res && (res.ok || res.type === "opaque")) fonts.put(req.url, res.clone()).catch(() => undefined);
    return res;
  });
  if (saved) { refresh.catch(() => undefined); return saved; }
  return refresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;                       // never cache writes
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (FONT_HOSTS.indexOf(url.hostname) >= 0) event.respondWith(font(req));
    return;                                               // the sign-in server, the sync: untouched
  }
  if (req.mode === "navigate") event.respondWith(page(req));
  else if (url.pathname.indexOf("/assets/") >= 0) event.respondWith(asset(req));
  else event.respondWith(fresh(req));
});
