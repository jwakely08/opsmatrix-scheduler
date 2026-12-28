// Builds public/classic.html = the UNTOUCHED classic app (opsmatrix-v5) with
// the fusion bridge injected before </body>. The original archive file is
// read-only input — never modified.
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SRC = path.join(ROOT, "opsmatrix-v5-maxplans.html");
const CORE = path.join(ROOT, "scripts", "out", "fusion-core.iife.js");
const CORE_ALT = path.join(ROOT, "scripts", "out", "fusion-core.js");
const UI = path.join(ROOT, "scripts", "fusion-ui.js");
const OUT = path.join(ROOT, "public", "classic.html");

let html = fs.readFileSync(SRC, "utf8");

// The archive loads SheetJS, React, ReactDOM and Tailwind from a CDN.
// classic.html keeps the user's Anthropic API key in localStorage, and the
// hard rule is that no third-party script may run on a page that can read
// it — so the GENERATED page points at our vendored copies instead
// (scripts/copy-xlsx.cjs + scripts/copy-vendor.cjs). Build-time rewrites of
// the output only; the archive file is untouched. React ships as the
// production build — same 18.x API, no dev-only overhead.
const CDN_REWRITES = [
  [/<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/xlsx\/[^"]+"><\/script>/,
    '<script src="./vendor/xlsx.full.min.js"></script>', "xlsx"],
  [/<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/react\/[^"]+"><\/script>/,
    '<script src="./vendor/react.production.min.js"></script>', "react"],
  [/<script src="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/react-dom\/[^"]+"><\/script>/,
    '<script src="./vendor/react-dom.production.min.js"></script>', "react-dom"],
  [/<link rel="stylesheet" href="https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/tailwindcss\/[^"]+"\/>/,
    '<link rel="stylesheet" href="./vendor/tailwind.min.css"/>', "tailwind"]
];
for (const [pattern, replacement, name] of CDN_REWRITES) {
  if (!pattern.test(html)) {
    throw new Error("make-classic: expected the archive's CDN " + name + " tag — archive changed, refusing to guess");
  }
  html = html.replace(pattern, replacement);
}
if (/cdnjs\.cloudflare\.com/.test(html)) {
  throw new Error("make-classic: a CDN reference survived the rewrite — hard rule 7 forbids that on this page");
}
const corePath = fs.existsSync(CORE) ? CORE : CORE_ALT;
const core = fs.readFileSync(corePath, "utf8");
const seed = fs.readFileSync(path.join(ROOT, "scripts", "fusion-seed.js"), "utf8");
const ui = fs.readFileSync(UI, "utf8");

// core + demo seed go BEFORE the classic app's own script so seeded data is
// already in localStorage when the app first loads (no save-effect races);
// the UI layer goes at the end so the DOM exists.
const bodyOpen = html.search(/<body[^>]*>/);
if (bodyOpen === -1) throw new Error("classic app has no <body> — refusing to guess");
const bodyOpenEnd = html.indexOf(">", bodyOpen) + 1;
const endIdx = html.lastIndexOf("</body>");
if (endIdx === -1) throw new Error("classic app has no </body> — refusing to guess");

// The workspace lives in this device's IndexedDB (public/storage-room.js, inlined first in the
// head). Every body script reads it, so each one waits: they're written as
// type="text/x-opsmatrix-after-storage" and run, in their original order, once storage is ready
// and the page is parsed (the starter script in the head).
const WAIT = "text/x-opsmatrix-after-storage";
const preInjection =
  "\n<!-- ══ FUSION BRIDGE core + demo seed (injected at build; original archive untouched) ══ -->\n" +
  '<script type="' + WAIT + '">\n' + core + "\n</script>\n" +
  '<script type="' + WAIT + '">\n' + seed + "\n</script>\n";
// The motion system's press physics for the classic app — DELIBERATELY
// minimal. The archive has its own motion language (--om-ease, with
// !important-forced .18s durations on button/a/select/input), so we add
// only press DEPTH via the independent `scale` property and let the
// archive's own curve animate it; declaring transitions here would
// override the archive's per-element transition lists and kill its hover
// motion. Injected at the END of body so it out-cascades the archive's
// styles at equal specificity.
const motionInjection =
  "\n<style>\n" +
  "/* FUSION motion: presses have weight (injected at build) */\n" +
  "button:not(:disabled):active, .cursor-pointer:active { scale: .96; }\n" +
  "</style>\n";

const postInjection =
  "\n<!-- ══ FUSION BRIDGE UI ══ -->\n" +
  '<script type="' + WAIT + '">\n' + ui + "\n</script>\n" +
  motionInjection;

// Make Classic installable as a real app (its own icon on the taskbar/home
// screen) and keep it self-updating. The service worker is network-first, so
// an installed OpsMatrix always shows the newest deploy — see public/sw.js.
// The motion system's press physics, scoped to what is safely universal in
// the classic app: buttons and Tailwind's cursor-pointer tiles sink on press
// and spring back on release. Uses the independent `scale` property so it
// COMPOSES with any Tailwind transform utilities instead of overriding them.
// The storage room-maker runs before anything else can save (public/storage-room.js;
// maps.html loads the same file).
const storageRoom = fs.readFileSync(path.join(ROOT, "public", "storage-room.js"), "utf8");
// runs the waiting body scripts, in order, once storage is ready and the page is parsed
const starter =
  "(function () {\n" +
  "  function run() {\n" +
  "    var list = document.querySelectorAll('script[type=\"" + WAIT + "\"]');\n" +
  "    for (var i = 0; i < list.length; i++) {\n" +
  "      var s = document.createElement('script');\n" +
  "      s.text = list[i].text;\n" +
  "      list[i].parentNode.replaceChild(s, list[i]);\n" +
  "    }\n" +
  "  }\n" +
  "  var storage = window.__opsmatrixStorage;\n" +
  "  var ready = storage && storage.ready ? storage.ready['catch'](function () {}) : Promise.resolve();\n" +
  "  var parsed = new Promise(function (done) {\n" +
  "    if (document.readyState !== 'loading') done(); else document.addEventListener('DOMContentLoaded', function () { done(); });\n" +
  "  });\n" +
  // this device's saved rooms can't be reached on this load: the page does not start (it would
  // open on blank data and save it) — it shows the notice instead
  "  Promise.all([ready, parsed]).then(function () {\n" +
  "    if (storage && storage.broken) { if (storage.showBroken) storage.showBroken(); return; }\n" +
  "    run();\n" +
  "  });\n" +
  "})();\n";
const headInjection =
  "\n<script>\n" + storageRoom + "\n</script>" +
  "\n<script>\n" + starter + "</script>" +
  '\n<link rel="manifest" href="./opsmatrix.webmanifest"/>\n' +
  '<link rel="apple-touch-icon" href="./apple-touch-icon.png"/>\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes"/>\n' +
  '<meta name="apple-mobile-web-app-title" content="OpsMatrix"/>\n' +
  "<script>\n" +
  'if ("serviceWorker" in navigator) {\n' +
  '  window.addEventListener("load", function () {\n' +
  '    navigator.serviceWorker.register("./sw.js").then(function (reg) { return reg.update(); })\n' +
  '      .catch(function () { /* offline or unsupported — the app still works */ });\n' +
  "  });\n" +
  "}\n" +
  "</script>\n";

const headEnd = html.indexOf("</head>");
if (headEnd === -1) throw new Error("classic app has no </head> — refusing to guess");

// the archive's own app script waits too (exactly one, or refuse to guess)
const archiveBody = html.slice(bodyOpenEnd, endIdx);
const APP_TAG = '<script type="text/javascript">';
if (archiveBody.split(APP_TAG).length !== 2 || /<script>/.test(archiveBody)) {
  throw new Error("make-classic: expected exactly one inline app script in the archive's body — archive changed, refusing to guess");
}
const out =
  html.slice(0, headEnd) + headInjection +
  html.slice(headEnd, bodyOpenEnd) + preInjection +
  archiveBody.replace(APP_TAG, '<script type="' + WAIT + '">') + postInjection +
  html.slice(endIdx);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, out, "utf8");
console.log("wrote", OUT, "(", Math.round(out.length / 1024), "KB )");
