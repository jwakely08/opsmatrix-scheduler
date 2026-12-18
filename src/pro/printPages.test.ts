import { describe, it, expect } from "vitest";
import { paginate } from "./printPages";

const rows = (n: number, h = 30) => Array.from({ length: n }, () => h);

describe("a long printed schedule is cut into full pages between rows", () => {
  it("a short sheet is one page", () => {
    expect(paginate({ page: 900, top: 200, contTop: 100, tail: 60, rows: rows(10) })).toEqual([[0, 10]]);
    expect(paginate({ page: 900, top: 200, contTop: 100, tail: 60, rows: [] })).toEqual([[0, 0]]);
  });
  it("every row is on exactly one page, in order, and no page holds more than it can", () => {
    const m = { page: 900, top: 260, contTop: 110, tail: 70, rows: rows(137, 31) };
    const pages = paginate(m);
    expect(pages.length).toBeGreaterThan(4);
    expect(pages[0][0]).toBe(0);
    expect(pages[pages.length - 1][1]).toBe(137);
    pages.forEach(([a, b], p) => {
      if (p) expect(a).toBe(pages[p - 1][1]);
      expect(b).toBeGreaterThan(a);
      const last = p === pages.length - 1;
      expect((p ? m.contTop : m.top) + (b - a) * 31 + (last ? m.tail : 0)).toBeLessThanOrEqual(m.page);
    });
    // the pages after the first hold more rows: they carry no procedure
    expect(pages[1][1] - pages[1][0]).toBeGreaterThan(pages[0][1] - pages[0][0]);
  });
  it("rows of different heights are counted as they are", () => {
    expect(paginate({ page: 300, top: 100, contTop: 50, tail: 0, rows: [100, 90, 120, 100, 40] })).toEqual([[0, 2], [2, 4], [4, 5]]);
  });
  it("a round's title is never left at the foot of a page — it goes over with its rooms", () => {
    // five rows fit; the fifth is a round's title
    const pages = paginate({ page: 250, top: 100, contTop: 50, tail: 0, rows: rows(8), heading: [false, false, false, false, true, false, false, false] });
    expect(pages).toEqual([[0, 4], [4, 8]]);
  });
  it("when the totals do not fit under the last rows, the last row goes over with them", () => {
    // ten rows fill the page exactly; the totals need 60 more
    expect(paginate({ page: 500, top: 200, contTop: 100, tail: 60, rows: rows(10) })).toEqual([[0, 9], [9, 10]]);
    // …and a title above that last row goes with it
    expect(paginate({ page: 500, top: 200, contTop: 100, tail: 60, rows: rows(10), heading: rows(10).map((_, i) => i === 8) })).toEqual([[0, 8], [8, 10]]);
  });
});

import { pageFit } from "./pdfExport";

describe("a page drawn into the PDF", () => {
  it("a real page (7.7 × 10.2) fills the paper inside a quarter-inch edge, centred", () => {
    const f = pageFit(1478, 1958, 612, 792); // drawn at 2×, onto Letter in points
    expect(f.h).toBeCloseTo(792 - 36, 0);          // as tall as the paper allows
    expect(f.w).toBeGreaterThan(560);              // …which is nearly its full width too
    expect(f.x).toBeCloseTo((612 - f.w) / 2, 5);
    expect(f.y).toBe(18);
  });
  it("it is never drawn wider or taller than the paper", () => {
    const f = pageFit(1478, 6000, 612, 792);
    expect(f.h).toBeLessThanOrEqual(792 - 36 + 0.001);
    expect(f.w).toBeLessThanOrEqual(612 - 36);
  });
});
