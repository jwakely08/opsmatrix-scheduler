// React's side of place.ts: state that is still there after the page starts over, and the stores
// another device changed, read again without the page starting over.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeRead, placeWrite } from "./place";
import { WORKSPACE_APPLIED_EVENT } from "./syncEvents";
import { scrollNudge } from "./heldList";

/**
 * useState that is remembered under `key` (place.ts). `ok` can turn down a remembered value that
 * no longer makes sense (a floor that is gone) — the start value is used instead. `nothing` says
 * when a value is not worth remembering (an empty set of edits); null never is.
 */
export function usePlace<T>(
  key: string, initial: T | (() => T), ok?: (v: T) => boolean, nothing?: (v: T) => boolean
): [T, (v: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const start = typeof initial === "function" ? (initial as () => T)() : initial;
    const kept = placeRead<T>(key, start);
    return ok && !ok(kept) ? start : kept;
  });
  // the value the moment it is set — so a change made from the one before it is worked out (and
  // remembered) right away, outside React's updater
  const now = useRef(value);
  const keyRef = useRef(key);
  keyRef.current = key;
  const nothingRef = useRef(nothing);
  nothingRef.current = nothing;
  const set = useCallback((v: T | ((prev: T) => T)) => {
    const next = typeof v === "function" ? (v as (p: T) => T)(now.current) : v;
    now.current = next;
    placeWrite(keyRef.current, next === null || nothingRef.current?.(next) ? undefined : next);
    setValue(next);
  }, []);
  return [value, set];
}

/**
 * The place in a list: the scrolling box found by `selector` inside the element `ref` points at
 * goes back to where it was under `key`, and its position is remembered as it moves. `ready`
 * changes when the list's content has arrived (a list that fills in later is put back then).
 */
export function usePlaceScroll(ref: React.RefObject<HTMLElement | null>, selector: string, key: string, ready: unknown = 0): void {
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const want = placeRead<number>("scroll:" + key, 0);
    const box = root.querySelector<HTMLElement>(selector);
    if (box && want > 0) {
      box.scrollTop = want;
      // content that is laid out a frame later (pictures, a long table) gets a second go
      const again = requestAnimationFrame(() => { if (Math.abs(box.scrollTop - want) > 2) box.scrollTop = want; });
      return () => cancelAnimationFrame(again);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (!t || typeof t.matches !== "function" || !t.matches(selector)) return;
      placeWrite("scroll:" + key, Math.round(t.scrollTop) || undefined);
    };
    root.addEventListener("scroll", onScroll, true);
    return () => root.removeEventListener("scroll", onScroll, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

/**
 * Another device's changes to one of `keys` were written into this device: `read` runs, so the
 * screen shows them without the page starting over (syncEvents.ts).
 */
export function useStoreArrived(keys: readonly string[], read: () => void): void {
  const readRef = useRef(read);
  readRef.current = read;
  const list = keys.join("|");
  useEffect(() => {
    const on = (e: Event) => {
      const got: string[] = (e as CustomEvent<{ keys?: string[] }>).detail?.keys ?? [];
      if (got.some((k) => list.split("|").includes(k))) readRef.current();
    };
    window.addEventListener(WORKSPACE_APPLIED_EVENT, on);
    return () => window.removeEventListener(WORKSPACE_APPLIED_EVENT, on);
  }, [list]);
}

/**
 * THE ROW BEING WORKED ON STAYS WHERE IT IS ON THE SCREEN when rows above it come or go (the other
 * tablet adds a room, a merge takes two away). Chrome does that by itself; Safari on an iPad does
 * not. `ref` holds the table's rows (`tr[data-room]`); the scrolling box is the nearest
 * `scroller` above it. The row watched is the one with the cursor in it, else the first in sight.
 * `list` names the list being shown (the filters, the sort): another list is another question —
 * it is not dragged to wherever the old row went.
 */
export function useRowStaysPut(ref: React.RefObject<HTMLElement | null>, scroller: string, list: string): void {
  const anchor = useRef<{ id: string; top: number; list: string } | null>(null);
  const listRef = useRef(list);
  listRef.current = list;
  const note = useCallback(() => {
    const root = ref.current;
    const box = root?.closest<HTMLElement>(scroller);
    anchor.current = null;
    if (!root || !box || box.scrollTop <= 0) return; // at the top there is nothing above to move it
    const boxTop = box.getBoundingClientRect().top;
    const act = document.activeElement;
    let row = act instanceof HTMLElement && root.contains(act) ? act.closest<HTMLElement>("tr[data-room]") : null;
    if (!row) {
      // the first row whose bottom is below the top of the box — the rows are in order, so halve the way there
      const rows = root.querySelectorAll<HTMLElement>("tr[data-room]");
      let lo = 0, hi = rows.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (rows[mid].getBoundingClientRect().bottom > boxTop + 1) { row = rows[mid]; hi = mid - 1; } else lo = mid + 1;
      }
    }
    if (row?.dataset.room) anchor.current = { id: row.dataset.room, top: row.getBoundingClientRect().top - boxTop, list: listRef.current };
  }, [ref, scroller]);
  // after every redraw: put the watched row back where it was, then watch from here
  useLayoutEffect(() => {
    const root = ref.current;
    const box = root?.closest<HTMLElement>(scroller);
    const a = anchor.current;
    if (root && box && a && a.list === list) {
      const row = [...root.querySelectorAll<HTMLElement>("tr[data-room]")].find((r) => r.dataset.room === a.id);
      if (row) {
        const d = scrollNudge(a.top, row.getBoundingClientRect().top - box.getBoundingClientRect().top);
        if (d) box.scrollTop += d;
      }
    }
    note();
  });
  useEffect(() => {
    const box = ref.current?.closest<HTMLElement>(scroller);
    if (!box) return;
    let raf = 0;
    const later = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; note(); }); };
    box.addEventListener("scroll", later, { passive: true });
    box.addEventListener("focusin", later);
    return () => { cancelAnimationFrame(raf); box.removeEventListener("scroll", later); box.removeEventListener("focusin", later); };
  }, [ref, scroller, note]);
}
