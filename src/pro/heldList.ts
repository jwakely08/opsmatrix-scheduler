// A LIST THAT STAYS PUT WHILE YOU WORK IN IT (Josh, 2026-12-17: "my partner was entering and editing
// information inside of Max Space and he said the screen jumping was really bad today").
//
// What was happening: the Room List works out WHICH rooms it shows, and in WHAT order, when the
// person asks a new question (a filter, the search, a sort) — a row being fixed stays where it is.
// But a change in the NUMBER of rooms (the other tablet adding one in Rover, a merge, a split, a
// clone, a delete — on either device) counted as a new question too: the list was filtered and
// sorted again from nothing and cut back to its first 200 rows. Far down the list, the row under
// the finger was gone, the page was somewhere else, and what was being typed was lost.
//
// The rule now: THE QUESTION is only what the person asked. While it is the same —
//   • a room already listed stays listed, in the place it had (even once an edit means it no
//     longer matches — as before);
//   • a room that is gone (deleted, merged away) leaves, and nothing else moves;
//   • a room that is NEW to the workspace and matches is put in where the sort would put it,
//     between the rows already there.
// Pure — no React, no DOM — so it can be tested.

export interface Held {
  /** what the person asked: the filters and the search, as one string */
  question: string;
  /** the rooms listed, in the order worked out */
  ids: string[];
  /** every room the workspace had when that was worked out */
  known: Set<string>;
}

/**
 * Which rooms a list shows. A new question is answered from nothing; the same question keeps its
 * rooms, drops the ones that no longer exist, and adds only rooms that are new to the workspace.
 */
export function holdIds<T extends { id: string }>(
  prev: Held | null, question: string, all: readonly T[], matches: (room: T) => boolean
): Held {
  const known = new Set(all.map((r) => r.id));
  if (!prev || prev.question !== question) {
    return { question, ids: all.filter(matches).map((r) => r.id), known };
  }
  const have = new Set(prev.ids);
  const ids = prev.ids.filter((id) => known.has(id));
  for (const r of all) if (!prev.known.has(r.id) && !have.has(r.id) && matches(r)) ids.push(r.id);
  return { question, ids, known };
}

/**
 * The order of a list that is being worked in: the rows that were there keep the order they had;
 * a new row goes where `fresh` (everything sorted again) puts it — right after the nearest row
 * before it that is already placed, or at the top.
 */
export function holdOrder(prev: readonly string[] | null, fresh: readonly string[]): string[] {
  if (!prev) return [...fresh];
  const now = new Set(fresh);
  const out = prev.filter((id) => now.has(id));
  if (out.length === fresh.length) return out;
  const placed = new Set(out);
  let after: string | null = null; // the last row of `fresh` that is in `out`, as we walk down it
  for (const id of fresh) {
    if (!placed.has(id)) {
      const at = after === null ? 0 : out.indexOf(after) + 1;
      out.splice(at, 0, id);
      placed.add(id);
    }
    after = id;
  }
  return out;
}

/**
 * KEEPING A ROW WHERE IT IS ON THE SCREEN when rows above it come or go. Chrome does this by
 * itself (scroll anchoring); Safari on an iPad does not, so the list is nudged by hand: `before`
 * is where the row sat (pixels from the top of the scrolling box), `after` where it sits now.
 * Returns how far to scroll — 0 for a move too small to see.
 */
export function scrollNudge(before: number, after: number): number {
  const d = Math.round(after - before);
  return Math.abs(d) < 1 ? 0 : d;
}
