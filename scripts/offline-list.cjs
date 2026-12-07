// The last step of `npm run build`: tell the service worker (dist/sw.js) every file the app is
// made of, so it can save them all on the device and the app opens with no connection
// (Josh, 2026-12-07: "work offline… for a long period of time"). See public/sw.js.
//
//   • PRECACHE — every file in dist/ the app can ask for;
//   • BUILD    — a fingerprint of those files' contents: a new build is a new name, so the
//                worker knows to fetch the pages again; the same build is never fetched twice;
//   • HOME     — the page the app opens on with no connection and no saved copy of the address
//                asked for: Max Schedules in the schedules edition (VITE_FOCUS=schedules — it
//                has no Dashboard), the Dashboard otherwise.
//
// The schedules edition's home-screen icon opens on Max Schedules too: the manifest's start
// address is rewritten here, for that edition only.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

/** files in dist/ that are never fetched by the app itself */
const NOT_THE_APP = [
  "sw.js",                 // the worker itself
  "_headers", "_redirects",// the host's own files
  "index.html",            // the retired first scheduler at the site's root
  "manifest.webmanifest"   // …and its manifest
];

/** which of a build's files the worker should save (relative paths, forward slashes), sorted */
function offlineList(files) {
  return files
    .filter((f) => NOT_THE_APP.indexOf(f) < 0 && !/\.map$/.test(f) && !/(^|\/)\./.test(f))
    .sort();
}

/** public/sw.js with its three build lines filled in — refuses to guess if they aren't there */
function stampWorker(source, { build, home, list }) {
  const lines = [
    [/^const BUILD = "dev";$/m, "const BUILD = " + JSON.stringify(build) + ";"],
    [/^const HOME = "classic\.html";$/m, "const HOME = " + JSON.stringify(home) + ";"],
    [/^const PRECACHE = \[\];$/m, "const PRECACHE = " + JSON.stringify(list) + ";"]
  ];
  let out = source;
  for (const [find, put] of lines) {
    if (!find.test(out)) throw new Error("sw.js has no line matching " + find + " — refusing to guess");
    out = out.replace(find, () => put);
  }
  return out;
}

function walk(dir, base = dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, base));
    else out.push(path.relative(base, full).split(path.sep).join("/"));
  }
  return out;
}

function main() {
  const dist = path.join(__dirname, "..", "dist");
  const list = offlineList(walk(dist));
  const hash = crypto.createHash("sha1");
  for (const f of list) { hash.update(f); hash.update(fs.readFileSync(path.join(dist, f))); }
  const build = hash.digest("hex").slice(0, 12);
  const schedules = String(process.env.VITE_FOCUS || "").trim().toLowerCase() === "schedules";
  const home = schedules ? "maps.html" : "classic.html";

  const swPath = path.join(dist, "sw.js");
  fs.writeFileSync(swPath, stampWorker(fs.readFileSync(swPath, "utf8"), { build, home, list }));

  if (schedules) {
    const mPath = path.join(dist, "opsmatrix.webmanifest");
    const m = JSON.parse(fs.readFileSync(mPath, "utf8"));
    m.start_url = "./maps.html";
    m.description = "Hospital EVS — space inventory and daily schedules";
    fs.writeFileSync(mPath, JSON.stringify(m, null, 2) + "\n");
  }
  const bytes = list.reduce((n, f) => n + fs.statSync(path.join(dist, f)).size, 0);
  console.log("offline: " + list.length + " files, " + (bytes / 1048576).toFixed(1) + " MB, build " + build + ", opens on " + home);
}

if (require.main === module) main();
module.exports = { offlineList, stampWorker, NOT_THE_APP };
