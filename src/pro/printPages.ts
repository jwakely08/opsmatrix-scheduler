// Where a long printed schedule turns the page.
//
// Josh, 2026-12-18: "they print out like half on the page the long way and they don't fill up the
// entire page… sometimes they'll be like 10 pages long and that's OK — I want all 10 pages printed,
// but when I go to print them they are just really small and hard to read." A day's sheet used to be
// ONE sheet however many rooms it had, and the PDF shrank that whole tall sheet onto one page. Now a
// sheet is cut into real Letter pages, at full size, between rows.
//
// Pure arithmetic on measured heights (any unit, as long as it is one unit) — PrintSchedule measures.

export interface SheetHeights {
  /** what one page holds above its footer */
  page: number;
  /** above the rows on the first page: title bar, the shift strip, the procedure, the column heads */
  top: number;
  /** above the rows on a page after the first: title bar, the "continued" bar, the column heads */
  contTop: number;
  /** below the rows on the last page: the ongoing duties and the totals strip */
  tail: number;
  /** each row of the running order, in order */
  rows: number[];
  /** rows that are a heading for what follows (a round's title bar) — never left last on a page */
  heading?: boolean[];
}

/** the rows of each page as [from, to) — always at least one page, every row on exactly one */
export function paginate(m: SheetHeights): [number, number][] {
  const n = m.rows.length;
  const head = (i: number) => Boolean(m.heading?.[i]);
  const out: [number, number][] = [];
  let from = 0;
  let used = m.top;
  // a cut never strands a heading at the foot of a page, and never leaves a page with no rows
  const cutAt = (i: number) => { let c = i; while (c - 1 > from && head(c - 1)) c--; return c; };
  for (let i = 0; i < n; i++) {
    if (used + m.rows[i] > m.page && i > from) {
      const c = cutAt(i);
      out.push([from, c]);
      from = c;
      used = m.contTop;
      for (let k = from; k < i; k++) used += m.rows[k];
    }
    used += m.rows[i];
  }
  // the totals belong with the last rows: when they do not fit, the last row goes over with them
  if (used + m.tail > m.page && n - from > 1) {
    const c = cutAt(n - 1);
    out.push([from, c]);
    from = c;
  }
  out.push([from, n]);
  return out;
}
