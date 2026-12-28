// maps.html's entry. The workspace lives in this device's IndexedDB (public/storage-room.js, loaded
// first in maps.html); nothing in the app may read it before that copy is in memory, so the app
// itself — every module, every first read — loads only once storage is ready.
import { placeStart } from "./place";

// the page this device was last on (place.ts) — before anything reads the address
placeStart();

const storage = (window as unknown as { __opsmatrixStorage?: { ready?: Promise<unknown>; broken?: boolean; showBroken?: () => void } }).__opsmatrixStorage;
void Promise.resolve(storage?.ready)
  .catch(() => undefined)
  .then(() => {
    // this device's saved rooms can't be reached on this load (storage-room.js): the app does NOT
    // start — it would open empty, and an empty workspace must never be saved or sent (2026-12-28)
    if (storage?.broken) { storage.showBroken?.(); return undefined; }
    return import("./mapsBoot");
  });

// The app opens with no connection (public/sw.js saves every file of it on the device). Built
// sites only: under `npm run dev` the files change by the second and a saved copy would lie.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then((reg) => reg.update())
      .catch(() => { /* unsupported, or offline — the app still works */ });
  });
}
// ask the device to keep this site's data for good (a tablet may otherwise clear a site it thinks is
// unused; an app on the home screen is already exempt — this covers the rest)
try { void navigator.storage?.persist?.(); } catch { /* not offered here */ }
