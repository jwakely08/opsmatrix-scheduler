// The hub's start (loaded by mapsMain.tsx once this device's storage is ready).
import React from "react";
import ReactDOM from "react-dom/client";
import { MapsApp } from "./MapsApp";
import { AuthGate } from "./AuthGate";
import { buildClassicDemo, demoStamp } from "../bridge/fusionEntry";
import { healApiKey, loadApiKey } from "./classicStore";
import { repairPlaceNames } from "./placeNames";
import { healMissingPlans } from "./planHeal";
import { followMergesOnDevice } from "./mergeRooms";
import { followRoomsOnDevice } from "./planFollow";
import { initMonitoring } from "../lib/logger";
import { WORKSPACE_APPLIED_EVENT, LIVE_STORES } from "./syncEvents";
import "./pro.css";
import "../motion.css"; // the motion system — must load after pro.css to win the cascade
import "./print.css";

// error tracking — a no-op unless the build carries VITE_SENTRY_DSN
initMonitoring();

// Any entrance can restore the demo: ?demo=1 seeds when the saved data is a
// stale/absent demo (stamped — never touches real imported work).
// CLOUD builds never seed: demo data must not sync itself into a customer's
// organization (the demo is the public LOCAL deployment's job).
import { cloudConfigured } from "./cloudConfig";
const DEMO_STAMP_KEY = "opsmatrix_v7_demo_stamp";
if (!cloudConfigured && /[?&]demo=1/.test(window.location.search)) {
  try {
    const stamp = demoStamp();
    let isDemo = true;
    try {
      const v7 = JSON.parse(localStorage.getItem("opsmatrix_v7") ?? "null");
      if (v7 && Array.isArray(v7.spaces) && v7.spaces.length > 0) {
        isDemo = v7.spaces.every((s: { importSource?: string }) => s.importSource === "magicplan-scan") &&
          localStorage.getItem(DEMO_STAMP_KEY) !== null;
      }
    } catch { /* unreadable → reseed */ }
    if (isDemo && localStorage.getItem(DEMO_STAMP_KEY) !== stamp) {
      const demo = buildClassicDemo();
      // a reseed refreshes the demo DATA — it never takes the user's API key
      const savedKey = loadApiKey();
      if (savedKey) {
        (demo.v7 as { settings?: Record<string, unknown> }).settings = {
          ...((demo.v7 as { settings?: Record<string, unknown> }).settings ?? {}),
          maxApiKey: savedKey
        };
      }
      localStorage.setItem("opsmatrix_v7", JSON.stringify(demo.v7));
      localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(demo.plans));
      localStorage.setItem(DEMO_STAMP_KEY, stamp);
    }
  } catch (e) {
    console.warn("demo seed failed", e);
  }
}

// every entrance: if the classic app's save effect (or anything else) dropped
// the saved API key out of opsmatrix_v7, put it back from the backup slot
healApiKey();

// one place, one name: "fairview" and "Fairview" are the same building
try { repairPlaceNames(); } catch { /* never block the app */ }

// a floor whose rooms are in but whose map isn't gets its map drawn again from those rooms
healMissingPlans();
// …and a merge made on another device that arrived as rooms only is finished on this one's maps
followMergesOnDevice();
// …and so is a room split or unmerged there (planFollow.ts)
followRoomsOnDevice();

// ANOTHER OPEN PAGE OF THE APP ON THIS DEVICE SAVED (a second tab, the installed app beside the
// browser): this page's storage already holds it (public/storage-room.js) — its screens, which
// each hold a copy in memory, are told the same way they are told of another tablet's changes, so
// nobody goes on working on (and later saving) the copy from before.
window.addEventListener("opsmatrix:storage-elsewhere", (e) => {
  const key = (e as CustomEvent<{ key?: string }>).detail?.key;
  if (!key || !LIVE_STORES.includes(key)) return;
  window.dispatchEvent(new CustomEvent(WORKSPACE_APPLIED_EVENT, { detail: { keys: [key] }, cancelable: true }));
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    {/* AuthGate is transparent in local/demo builds (no Supabase env) —
        it only fronts the app in cloud-configured builds */}
    <AuthGate>
      <MapsApp />
    </AuthGate>
  </React.StrictMode>
);
