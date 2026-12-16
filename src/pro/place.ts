// WHERE THE PERSON WAS (Josh, 2026-12-16: "somebody will be working on something and then the app
// just randomly refreshes or reloads and it takes them out of what they were doing… no matter what,
// a refresh or reload shouldn't affect where the person was").
//
// A page can start over for reasons nobody chose: the tablet put the app away while another app
// was in front and opens it afresh, somebody pulls to refresh, a backup is restored, a new version
// arrives. Whatever the reason, the app comes back to the same page, floor, zoom, room, schedule
// being edited, filters, search and place in a list.
//
// Each of those is ONE named value kept here as it changes:
//   • in sessionStorage — this tab's own place, read back on a reload;
//   • mirrored to localStorage — the device's last place, for a launch that starts with nothing
//     (an app the tablet closed and opened again), used only while it is recent.
// Nothing here is part of the workspace: it never syncs, and it is small (ids, numbers, short text).

const SESSION_KEY = "opsmatrix_place";
const DEVICE_KEY = "opsmatrix_place_last";
/** a device's last place is offered to a fresh launch for this long — the same working day */
export const PLACE_FRESH_MS = 12 * 60 * 60 * 1000;
const WRITE_WAIT_MS = 250;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Bag = Record<string, unknown>;

function storeOf(kind: "session" | "local"): Store | null {
  try { return kind === "session" ? window.sessionStorage : window.localStorage; } catch { return null; }
}

function parseBag(raw: string | null): Bag | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Bag) : null;
  } catch { return null; }
}

/**
 * What a launch starts from: this tab's own place if it has one; otherwise the device's last place
 * while it is recent. `fresh` = the tab had none (a new launch, not a reload).
 */
export function startingPlace(session: string | null, device: string | null, now: number): { bag: Bag; fresh: boolean } {
  const own = parseBag(session);
  if (own) return { bag: own, fresh: false };
  const last = parseBag(device);
  const at = Number(last?.["@at"]);
  if (last && Number.isFinite(at) && now - at >= 0 && now - at < PLACE_FRESH_MS) return { bag: { ...last }, fresh: true };
  return { bag: {}, fresh: true };
}

let bag: Bag | null = null;
let freshLaunch = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function load(): Bag {
  if (bag) return bag;
  const s = startingPlace(storeOf("session")?.getItem(SESSION_KEY) ?? null, storeOf("local")?.getItem(DEVICE_KEY) ?? null, Date.now());
  bag = s.bag;
  freshLaunch = s.fresh;
  return bag;
}

/** write what is held now — at once (the page is going away) */
export function placeFlush(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  if (!bag) return;
  bag["@at"] = Date.now();
  let text: string;
  try { text = JSON.stringify(bag); } catch { return; }
  try { storeOf("session")?.setItem(SESSION_KEY, text); } catch { /* storage off or full: the place is a courtesy */ }
  try { storeOf("local")?.setItem(DEVICE_KEY, text); } catch { /* the same */ }
}

function later() {
  if (timer !== null) return;
  timer = setTimeout(() => { timer = null; placeFlush(); }, WRITE_WAIT_MS);
}

/** one remembered value, or `fallback` when there is none (or it is not the kind of thing asked for) */
export function placeRead<T>(key: string, fallback: T): T {
  const v = load()[key];
  if (v === undefined) return fallback;
  if (fallback !== null && fallback !== undefined && typeof v !== typeof fallback) return fallback;
  if (Array.isArray(fallback) !== Array.isArray(v) && fallback !== null) return fallback;
  return v as T;
}

/** remember one value (undefined forgets it) */
export function placeWrite(key: string, value: unknown): void {
  const b = load();
  if (value === undefined) { if (!(key in b)) return; delete b[key]; }
  else { if (b[key] === value) return; b[key] = value; }
  later();
}

/** forget every value whose name starts with `prefix` (a room's unsaved edits once they are saved) */
export function placeForget(prefix: string): void {
  const b = load();
  let any = false;
  for (const k of Object.keys(b)) if (k.indexOf(prefix) === 0) { delete b[k]; any = true; }
  if (any) later();
}

/** this device's place, gone — a sign-out leaves nothing of the last person's work behind */
export function placeClear(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  bag = {};
  try { storeOf("session")?.removeItem(SESSION_KEY); } catch { /* nothing to do */ }
  try { storeOf("local")?.removeItem(DEVICE_KEY); } catch { /* nothing to do */ }
}

/**
 * Called once, before the app draws. A launch that starts with nothing — no page asked for in the
 * address, no place of its own (the tablet closed the app and opened it again) — goes back to the
 * page the device was last on. The page is then kept current as the person moves about, and
 * everything is written out when the page is put away.
 */
export function placeStart(win: Window = window): void {
  const b = load();
  try {
    const page = typeof b["@page"] === "string" ? (b["@page"] as string) : "";
    if (freshLaunch && !win.location.hash && page && page.charAt(0) === "#") {
      win.history.replaceState(null, "", win.location.pathname + win.location.search + page);
    }
  } catch { /* the address stays as it is */ }
  const keepPage = () => { placeWrite("@page", win.location.hash || ""); };
  keepPage();
  win.addEventListener("hashchange", keepPage);
  win.addEventListener("pagehide", placeFlush);
  win.document.addEventListener("visibilitychange", () => { if (win.document.visibilityState === "hidden") placeFlush(); });
}

/** tests only: start from nothing */
export function placeResetForTests(): void {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  bag = null; freshLaunch = false;
}
