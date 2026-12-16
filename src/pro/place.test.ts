import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  startingPlace, placeRead, placeWrite, placeForget, placeFlush, placeClear, placeStart, placeResetForTests, PLACE_FRESH_MS
} from "./place";
import { keptView, type KeptView } from "./MapCanvas";
import { LIVE_STORES, DATA_STORES } from "./syncEvents";
import { WORKSPACE_KEYS } from "./workspaceStore";

/**
 * WHERE THE PERSON WAS (2026-12-16): a page that starts over comes back to the same place, and
 * nothing another device does makes it start over.
 */

function fakeStore(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    m
  };
}
function fakeWindow(hash = "", session: Record<string, string> = {}, local: Record<string, string> = {}) {
  const listeners: Record<string, (() => void)[]> = {};
  const win = {
    sessionStorage: fakeStore(session), localStorage: fakeStore(local),
    location: { hash, pathname: "/maps.html", search: "" },
    history: { replaceState: (_s: unknown, _t: string, url: string) => { win.location.hash = url.includes("#") ? url.slice(url.indexOf("#")) : ""; } },
    addEventListener: (n: string, f: () => void) => { (listeners[n] ??= []).push(f); },
    document: { visibilityState: "visible", addEventListener: (n: string, f: () => void) => { (listeners["doc:" + n] ??= []).push(f); } },
    fire: (n: string) => { for (const f of listeners[n] ?? []) f(); }
  };
  return win;
}
type Win = ReturnType<typeof fakeWindow>;
const use = (w: Win) => { (globalThis as unknown as { window: unknown }).window = w; placeResetForTests(); return w; };

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-16T15:00:00Z")); });
afterEach(() => { vi.useRealTimers(); delete (globalThis as unknown as { window?: unknown }).window; placeResetForTests(); });

describe("what a launch starts from", () => {
  const now = Date.parse("2026-12-16T15:00:00Z");
  it("this tab's own place, when it has one (a reload)", () => {
    const s = startingPlace(JSON.stringify({ room: "r1" }), JSON.stringify({ room: "other", "@at": now }), now);
    expect(s).toEqual({ bag: { room: "r1" }, fresh: false });
  });
  it("the device's last place when the tab has none, while it is from the same working day", () => {
    expect(startingPlace(null, JSON.stringify({ room: "r9", "@at": now - 60_000 }), now)).toEqual({ bag: { room: "r9", "@at": now - 60_000 }, fresh: true });
    expect(startingPlace(null, JSON.stringify({ room: "r9", "@at": now - PLACE_FRESH_MS - 1 }), now)).toEqual({ bag: {}, fresh: true });
    expect(startingPlace(null, JSON.stringify({ room: "r9", "@at": now + 5_000 }), now).bag).toEqual({}); // a clock that went backwards
    expect(startingPlace(null, JSON.stringify({ room: "r9" }), now).bag).toEqual({});                     // no time on it
  });
  it("nothing, from nothing or from rubbish — never a crash", () => {
    for (const junk of [null, "", "not json", "[1,2]", "42", "null"]) {
      expect(startingPlace(junk, junk, now)).toEqual({ bag: {}, fresh: true });
    }
  });
});

describe("remembering values", () => {
  it("a value written is read back, at once and after the page starts over", () => {
    const w = use(fakeWindow());
    expect(placeRead("room", null)).toBeNull();
    placeWrite("room", "r7"); placeWrite("mapFilters", { shift: "1st Shift" }); placeWrite("listShowing", 400);
    expect(placeRead<string | null>("room", null)).toBe("r7");
    expect(w.sessionStorage.m.size).toBe(0);                 // not written on every keystroke…
    vi.advanceTimersByTime(300);                               // …but a moment later
    const kept = JSON.parse(w.sessionStorage.getItem("opsmatrix_place")!);
    expect(kept).toMatchObject({ room: "r7", mapFilters: { shift: "1st Shift" }, listShowing: 400 });
    expect(JSON.parse(w.localStorage.getItem("opsmatrix_place_last")!)).toMatchObject({ room: "r7" });

    // the page starts over: same tab
    use(fakeWindow("", { opsmatrix_place: w.sessionStorage.getItem("opsmatrix_place")! }));
    expect(placeRead<string | null>("room", null)).toBe("r7");
    expect(placeRead("mapFilters", {})).toEqual({ shift: "1st Shift" });
    expect(placeRead("listShowing", 200)).toBe(400);
  });

  it("the page being put away writes at once", () => {
    const w = use(fakeWindow());
    placeStart(w as unknown as Window);
    placeWrite("room", "r1");
    w.fire("pagehide");
    expect(JSON.parse(w.sessionStorage.getItem("opsmatrix_place")!).room).toBe("r1");
    placeWrite("room", "r2");
    w.document.visibilityState = "hidden"; w.fire("doc:visibilitychange");
    expect(JSON.parse(w.sessionStorage.getItem("opsmatrix_place")!).room).toBe("r2");
  });

  it("a remembered value of the wrong kind is not handed back", () => {
    use(fakeWindow("", { opsmatrix_place: JSON.stringify({ deptOutline: "yes", listShowing: "many", mapFilters: [1], listSearch: 5 }) }));
    expect(placeRead("deptOutline", false)).toBe(false);
    expect(placeRead("listShowing", 200)).toBe(200);
    expect(placeRead("mapFilters", {})).toEqual({});
    expect(placeRead("listSearch", "")).toBe("");
  });

  it("forgetting: one value, a room's unsaved edits, everything", () => {
    const w = use(fakeWindow());
    placeWrite("room", "r1"); placeWrite("roomDraft:r1", { roomName: "typed" }); placeWrite("roomDraft:r2", { roomName: "other" });
    placeForget("roomDraft:r1");
    expect(placeRead("roomDraft:r1", {})).toEqual({});
    expect(placeRead("roomDraft:r2", {})).toEqual({ roomName: "other" });
    placeWrite("room", undefined);
    expect(placeRead<string | null>("room", null)).toBeNull();
    placeFlush();
    expect(w.localStorage.getItem("opsmatrix_place_last")).toContain("roomDraft:r2");
    placeClear();                                             // a sign-out
    expect(w.sessionStorage.getItem("opsmatrix_place")).toBeNull();
    expect(w.localStorage.getItem("opsmatrix_place_last")).toBeNull();
    expect(placeRead("roomDraft:r2", {})).toEqual({});
    vi.advanceTimersByTime(1000);
    expect(w.localStorage.getItem("opsmatrix_place_last")).toBeNull(); // nothing comes back after it
  });

  it("storage that refuses (private mode, full) costs nothing but the memory", () => {
    const w = fakeWindow();
    w.sessionStorage.setItem = () => { throw new Error("full"); };
    w.localStorage.setItem = () => { throw new Error("full"); };
    use(w);
    placeWrite("room", "r1");
    expect(() => placeFlush()).not.toThrow();
    expect(placeRead<string | null>("room", null)).toBe("r1");
  });
});

describe("the page the app opens on", () => {
  const last = (page: string, ago = 60_000) => ({ opsmatrix_place_last: JSON.stringify({ "@page": page, "@at": Date.now() - ago, room: "r3" }) });

  it("an app the tablet closed and opened again goes back to the page it was on, with its place", () => {
    const w = use(fakeWindow("", {}, last("#spaces?view=list")));
    placeStart(w as unknown as Window);
    expect(w.location.hash).toBe("#spaces?view=list");
    expect(placeRead<string | null>("room", null)).toBe("r3");
  });
  it("a page asked for in the address always wins", () => {
    const w = use(fakeWindow("#tab-schedules", {}, last("#spaces?view=list")));
    placeStart(w as unknown as Window);
    expect(w.location.hash).toBe("#tab-schedules");
  });
  it("a tab that is already going (a reload, a move between pages) is never sent anywhere", () => {
    const w = use(fakeWindow("", { opsmatrix_place: JSON.stringify({ "@page": "#scope" }) }, last("#spaces?view=list")));
    placeStart(w as unknown as Window);
    expect(w.location.hash).toBe("");                         // the address said Max Schedules; it stays
  });
  it("yesterday's page is not brought back", () => {
    const w = use(fakeWindow("", {}, last("#spaces?view=list", PLACE_FRESH_MS + 1000)));
    placeStart(w as unknown as Window);
    expect(w.location.hash).toBe("");
  });
  it("the page is kept current as the person moves about", () => {
    const w = use(fakeWindow("#tab-rooms"));
    placeStart(w as unknown as Window);
    w.location.hash = "#floorcare"; w.fire("hashchange");
    placeFlush();
    expect(JSON.parse(w.localStorage.getItem("opsmatrix_place_last")!)["@page"]).toBe("#floorcare");
  });
});

describe("a floor's remembered zoom", () => {
  const v: KeptView = { k: 2, tx: -300, ty: -120, pw: 1000, ph: 800, w: 900, h: 600 };
  it("comes back exactly on the same canvas (give or take a page still settling)", () => {
    expect(keptView(v, { w: 1000, h: 800 }, 900, 600)).toEqual({ k: 2, tx: -300, ty: -120 });
    expect(keptView(v, { w: 1000, h: 800 }, 900, 566)).toEqual({ k: 2, tx: -300, ty: -120 });
  });
  it("keeps the same spot of the floor in the middle when the tablet was turned", () => {
    const turned = keptView(v, { w: 1000, h: 800 }, 600, 900)!;
    const centre = (view: { k: number; tx: number; ty: number }, w: number, h: number) => ({ x: (w / 2 - view.tx) / view.k, y: (h / 2 - view.ty) / view.k });
    expect(centre(turned, 600, 900)).toEqual(centre(v, 900, 600));
    expect(turned.k).toBe(2);
  });
  it("is dropped for a floor that was re-shipped at another size, and for rubbish", () => {
    expect(keptView(v, { w: 1200, h: 800 }, 900, 600)).toBeNull();
    expect(keptView(null, { w: 1000, h: 800 }, 900, 600)).toBeNull();
    expect(keptView({ ...v, k: 0 }, { w: 1000, h: 800 }, 900, 600)).toBeNull();
    expect(keptView({ ...v, tx: Number.NaN }, { w: 1000, h: 800 }, 900, 600)).toBeNull();
    expect(keptView("zoomed" as unknown as KeptView, { w: 1000, h: 800 }, 900, 600)).toBeNull();
  });
});

describe("nothing another device does restarts the page", () => {
  it("every store of the workspace is one the screens re-read in place", () => {
    // a store added to the workspace and not to this list would bring the reloads back
    for (const key of WORKSPACE_KEYS) expect(LIVE_STORES).toContain(key);
  });
  it("the stores MapsApp's copy of the workspace is read from are all live", () => {
    for (const key of DATA_STORES) expect(LIVE_STORES).toContain(key);
    expect(DATA_STORES).toContain("opsmatrix_fusion_nonspace"); // duties are part of loadClassic()
  });
});
