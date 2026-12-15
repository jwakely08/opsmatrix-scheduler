// RECENTLY USED FIRST — the choices a person keeps picking come first in a drop-down.
//
// Josh, 2026-12-15: "when you do the drop down to select room types or fixture counts or any type
// of drop down, can the most used recently most used options be the first ones that pop up, and
// then we can go categorically down." On an iPad a list of 70 room types is a long scroll; a floor
// being validated uses the same five over and over.
//
// What is remembered: the last KEEP picks of each kind, on THIS device (localStorage; it is a
// habit of the person holding the tablet, not workspace data — it is never synced, exported or
// written to History). The first choices offered are the ones picked most often among those, the
// most recent first on a tie; the full list follows underneath exactly as before, so nothing moves
// or goes missing.

export type PickKind = "roomType" | "fixtures" | "department";

export const RECENT_PICKS_KEY = "opsmatrix_recent_picks";
/** how many of the latest picks of a kind are remembered */
export const RECENT_KEEP = 40;
/** how many are offered first */
export const RECENT_SHOWN = 5;

type Store = Pick<Storage, "getItem" | "setItem">;
type Saved = Partial<Record<PickKind, string[]>>;

const storeOrNull = (): Store | null => {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
};

function read(store: Store | null): Saved {
  try {
    const v = JSON.parse(store?.getItem(RECENT_PICKS_KEY) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v as Saved : {};
  } catch { return {}; }
}

/** the picks of a kind, oldest first */
export function pickHistory(kind: PickKind, store: Store | null = storeOrNull()): string[] {
  const list = read(store)[kind];
  return Array.isArray(list) ? list.filter((v) => typeof v === "string" && v !== "") : [];
}

/** remember that this value was just picked (a blank choice is not a pick) */
export function notePick(kind: PickKind, value: unknown, store: Store | null = storeOrNull()): void {
  const v = String(value ?? "").trim();
  if (!v || !store) return;
  try {
    const all = read(store);
    all[kind] = [...pickHistory(kind, store), v].slice(-RECENT_KEEP);
    store.setItem(RECENT_PICKS_KEY, JSON.stringify(all));
  } catch { /* a full or locked-down device simply does not remember */ }
}

/**
 * The values to offer first, from a pick history (oldest first): most picked first, the most
 * recently picked first on a tie. `valid` drops values that are no longer choices (a deleted type).
 */
export function rankPicks(history: string[], max = RECENT_SHOWN, valid?: (v: string) => boolean): string[] {
  const seen = new Map<string, { n: number; last: number }>();
  history.forEach((v, i) => {
    const e = seen.get(v);
    if (e) { e.n++; e.last = i; } else seen.set(v, { n: 1, last: i });
  });
  return [...seen.entries()]
    .filter(([v]) => !valid || valid(v))
    .sort((a, b) => b[1].n - a[1].n || b[1].last - a[1].last)
    .slice(0, Math.max(0, max))
    .map(([v]) => v);
}

/** the values of a kind to offer first on this device */
export function topPicks(kind: PickKind, valid?: (v: string) => boolean, max = RECENT_SHOWN, store: Store | null = storeOrNull()): string[] {
  return rankPicks(pickHistory(kind, store), max, valid);
}

let listening = false;
/**
 * Room-type pickers are plain <select>s all over the hub, filled by <RoomTypeOptions>. Rather than
 * thread a callback through every one of them, the options mark themselves (`data-pick` on their
 * groups) and ONE listener notes whatever is picked in a select that holds such a group.
 */
export function listenForPicks(doc: Document | undefined = typeof document === "undefined" ? undefined : document): void {
  if (!doc || listening) return;
  listening = true;
  doc.addEventListener("change", (e) => {
    const el = e.target;
    if (!(el instanceof HTMLSelectElement)) return;
    const kind = el.querySelector("optgroup[data-pick]")?.getAttribute("data-pick") as PickKind | null;
    if (kind) notePick(kind, el.value);
  }, true);
}
