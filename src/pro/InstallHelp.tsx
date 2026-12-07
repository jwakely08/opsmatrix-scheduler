// "PUT OPSMATRIX ON THIS IPAD" (Josh, 2026-12-07: "I want this installed on my iPad, and another
// on another iPad"). There is no app-store step and nothing to download: the site itself becomes
// an app when it is added to the home screen, and from then on it opens full-screen, works
// offline and keeps its data on the device. An iPad gives a web page no way to offer that with a
// button — the person has to tap Share → Add to Home Screen themselves — so this says how, in the
// place they will be looking: under the sign-in, and in the status pill's menu.
//
// Not shown once the app IS running from the home screen.
import React, { useEffect, useState } from "react";

function runningAsApp(): boolean {
  const nav = navigator as Navigator & { standalone?: boolean };
  return Boolean(window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true);
}

function appleDevice(): boolean {
  const nav = navigator as Navigator & { maxTouchPoints?: number };
  return /iPad|iPhone|iPod/i.test(nav.userAgent) || (/Macintosh/i.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1);
}

export function InstallHelp({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  if (runningAsApp()) return null;
  return (
    <div className={"installhelp" + (compact ? " compact" : "")}>
      <button className="plink" onClick={() => setOpen(!open)}>
        📲 Put OpsMatrix on this {appleDevice() ? "iPad" : "device"}
      </button>
      {open && (appleDevice() ? (
        <ol>
          <li>Open this page in <b>Safari</b> (not inside another app).</li>
          <li>Tap the <b>Share</b> button — the square with the arrow pointing up.</li>
          <li>Tap <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          <li>Open <b>OpsMatrix</b> from its new icon and sign in <b>there</b>. Always use the icon from now on —
            that is the copy that works offline and keeps your work.</li>
        </ol>
      ) : (
        <ol>
          <li>Open this page in <b>Chrome</b> or <b>Edge</b>.</li>
          <li>Open the browser's menu and choose <b>Install OpsMatrix</b> (or <b>Add to Home screen</b>).</li>
          <li>Open <b>OpsMatrix</b> from its new icon and sign in there.</li>
        </ol>
      ))}
    </div>
  );
}

// ── "CAN I GO OFFLINE?" ──────────────────────────────────────────────────────
// The service worker saves every file of the app on the device (public/sw.js). Until it has them
// all, a screen never opened before might not be there without a connection — so the app says
// which it is, in the status pill's menu, instead of leaving the person to find out in a basement.
interface OfflineStatus { ready: boolean; have: number; total: number }

function askWorker(type: "offline-status" | "offline-fetch"): Promise<OfflineStatus | null> {
  if (!("serviceWorker" in navigator)) return Promise.resolve(null);
  return new Promise((done) => {
    const giveUp = setTimeout(() => done(null), type === "offline-fetch" ? 120000 : 4000);
    navigator.serviceWorker.ready.then((reg) => {
      if (!reg.active) { clearTimeout(giveUp); done(null); return; }
      const ch = new MessageChannel();
      ch.port1.onmessage = (e) => { clearTimeout(giveUp); done(e.data as OfflineStatus); };
      reg.active.postMessage({ type }, [ch.port2]);
    }).catch(() => { clearTimeout(giveUp); done(null); });
  });
}

export function OfflineReady() {
  const [st, setSt] = useState<OfflineStatus | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true, tries = 0;
    const look = () => {
      void askWorker("offline-status").then((s) => {
        if (!live) return;
        setSt(s);
        if ((!s || !s.ready) && ++tries < 20) setTimeout(look, 3000); // it is still saving files
      });
    };
    look();
    return () => { live = false; };
  }, []);
  if (!st || st.total === 0) return null; // no worker here (the dev server, an old browser): say nothing
  if (st.ready) return <p className="offlineready ok">✓ Ready to work offline on this device</p>;
  return (
    <p className="offlineready">
      Getting ready to work offline… {st.have} of {st.total} files saved.{" "}
      <button className="plink" disabled={busy} onClick={() => {
        setBusy(true);
        void askWorker("offline-fetch").then((s) => { if (s) setSt(s); setBusy(false); });
      }}>{busy ? "Saving…" : "Finish now"}</button>
    </p>
  );
}
