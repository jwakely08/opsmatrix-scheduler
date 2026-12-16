// React's side of place.ts: state that is still there after the page starts over, and the stores
// another device changed, read again without the page starting over.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { placeRead, placeWrite } from "./place";
import { WORKSPACE_APPLIED_EVENT } from "./syncEvents";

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
