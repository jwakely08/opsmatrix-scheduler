import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { offlineList, stampWorker } = require("../../scripts/offline-list.cjs") as {
  offlineList: (files: string[]) => string[];
  stampWorker: (source: string, o: { build: string; home: string; list: string[] }) => string;
};
const WORKER = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");

describe("what the service worker saves for offline", () => {
  it("every file of the app — and none of the host's own, the worker itself or the retired first scheduler", () => {
    const list = offlineList([
      "maps.html", "classic.html", "index.html", "sw.js", "_headers", "_redirects", "manifest.webmanifest",
      "opsmatrix.webmanifest", "storage-room.js", "assets/mapsBoot-abc.js", "assets/mapsBoot-abc.js.map",
      "pdfjs/pdf.worker.min.mjs", "vendor/xlsx.full.min.js", "icon-192.png", ".DS_Store", "buildings/.keep"
    ]);
    expect(list).toEqual([
      "assets/mapsBoot-abc.js", "classic.html", "icon-192.png", "maps.html", "opsmatrix.webmanifest",
      "pdfjs/pdf.worker.min.mjs", "storage-room.js", "vendor/xlsx.full.min.js"
    ]);
  });

  it("the committed worker saves nothing ahead of time (dev), and the build fills in its three lines", () => {
    expect(WORKER).toMatch(/^const PRECACHE = \[\];$/m);
    const out = stampWorker(WORKER, { build: "abc123", home: "maps.html", list: ["maps.html", "assets/a-1.js"] });
    expect(out).toContain('const BUILD = "abc123";');
    expect(out).toContain('const HOME = "maps.html";');
    expect(out).toContain('const PRECACHE = ["maps.html","assets/a-1.js"];');
    expect(out.length).toBeGreaterThan(WORKER.length);
    // still a program
    expect(() => new Function("self", "caches", "fetch", out)).not.toThrow();
  });

  // Cloudflare Pages serves maps.html at /maps and answers the .html address with a redirect; a
  // browser will not open a page from an answer that arrived by a redirect.
  it("a host that serves maps.html at /maps: the page is looked for under both addresses", () => {
    const run = new Function("self", "caches", "fetch", WORKER + "\nreturn { pageKeys, plain };") as
      (self: unknown, caches: unknown, fetch: unknown) => {
        pageKeys: (u: URL) => string[]; plain: (r: Response) => Promise<Response>;
      };
    const w = run({ addEventListener: () => undefined, location: { origin: "https://x.test" }, registration: { scope: "https://x.test/" } }, {}, () => undefined);
    expect(w.pageKeys(new URL("https://x.test/maps.html?x=1#spaces"))).toEqual(["https://x.test/maps.html", "https://x.test/maps"]);
    expect(w.pageKeys(new URL("https://x.test/maps"))).toEqual(["https://x.test/maps", "https://x.test/maps.html"]);
    expect(w.pageKeys(new URL("https://x.test/app/classic?goto=Max%20Team"))).toEqual(["https://x.test/app/classic", "https://x.test/app/classic.html"]);
    expect(w.pageKeys(new URL("https://x.test/"))).toEqual(["https://x.test/"]);
  });

  it("an answer that came by a redirect is kept as a plain copy a page-load will accept", async () => {
    const run = new Function("self", "caches", "fetch", WORKER + "\nreturn { plain };") as
      (self: unknown, caches: unknown, fetch: unknown) => { plain: (r: Response) => Promise<Response> };
    const w = run({ addEventListener: () => undefined, location: { origin: "https://x.test" }, registration: { scope: "https://x.test/" } }, {}, () => undefined);
    const straight = new Response("<p>hub</p>", { headers: { "content-type": "text/html" } });
    expect(await w.plain(straight)).toBe(straight);
    const arrived = new Response("<p>hub</p>", { status: 200, headers: { "content-type": "text/html" } });
    Object.defineProperty(arrived, "redirected", { value: true });
    const copy = await w.plain(arrived);
    expect(copy).not.toBe(arrived);
    expect(copy.redirected).toBe(false);
    expect(copy.headers.get("content-type")).toBe("text/html");
    expect(await copy.text()).toBe("<p>hub</p>");
  });

  it("a file name with a $ in it is written as it is", () => {
    const out = stampWorker(WORKER, { build: "b", home: "classic.html", list: ["assets/a-$&-1.js"] });
    expect(out).toContain('"assets/a-$&-1.js"');
  });

  it("refuses to guess when the worker's build lines are gone", () => {
    expect(() => stampWorker("// nothing here", { build: "b", home: "classic.html", list: [] })).toThrow(/refusing to guess/);
  });

  it("the worker never answers a write, another site's request, or the sync", () => {
    expect(WORKER).toContain('if (req.method !== "GET") return;');
    expect(WORKER).toMatch(/url\.origin !== self\.location\.origin/);
  });
});
