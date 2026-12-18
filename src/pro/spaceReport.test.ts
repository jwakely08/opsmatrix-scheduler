// The space report: five columns, grouped by building and floor, totalled — and where its pages turn.
import { describe, it, expect } from "vitest";
import { buildSpaceReport, spaceReportRows, layoutSpaceReport, groupTitle, groupTotals, missingWords, pdfText, reportKind, SR } from "./spaceReport";
import type { ClassicData, ClassicSpace } from "./classicStore";
import { defaultRules } from "./rules";

const rules = defaultRules();
const opts = { rules };

const room = (id: string, building: string, floor: string, roomNumber: string, roomName: string, roomType: string, squareFeet: number | "", fixtureCount: number | "" = 0, department = "") =>
  ({ id, building, floor, roomNumber, roomName, roomType, squareFeet, fixtureCount, department }) as unknown as ClassicSpace;
const data = (spaces: ClassicSpace[]): ClassicData => ({ v7: { spaces, schedules: [], settings: {} }, plans: [], nonSpace: [] });

const d = data([
  room("a", "EAST WING", "2", "210", "OFFICE", "Office", 120.4, 0, "Admin"),
  room("b", "EAST WING", "10", "1001", "RESTROOM", "Restroom", 80, 3, "Public"),
  room("c", "EAST WING", "2", "22", "EXAM", "Exam Room", 150, 1, "Clinic"),
  room("d", "ANNEX", "1", "A-3", "", "", "", ""),
  room("e", "EAST WING", "2", "", "CORRIDOR", "Corridor", 600, 0, "Clinic")
]);

describe("the space report", () => {
  it("groups by building then floor, in reading order; rooms by number within a floor", () => {
    const r = buildSpaceReport(d, {}, opts);
    expect(r.label).toBe("Everything");
    expect(r.groups.map((g) => [g.building, g.floor, g.rows.map((x) => x.number)])).toEqual([
      ["ANNEX", "1", ["A-3"]], ["EAST WING", "2", ["", "22", "210"]], ["EAST WING", "10", ["1001"]]
    ]);
    // floor 2 before floor 10, room 22 before room 210: numbers are read as numbers
    expect(r.groups[1]).toMatchObject({ rooms: 3, fixtures: 1 });
    expect(r.groups[1].squareFeet).toBeCloseTo(870.4, 5);
    expect(r.totals).toMatchObject({ rooms: 5, fixtures: 4, buildings: 2, floors: 3 });
    expect(r.totals.squareFeet).toBeCloseTo(950.4, 5);
  });
  it("says what is not finished, and counts nothing it does not have", () => {
    const r = buildSpaceReport(d, {}, opts);
    expect(r.missing).toEqual({ type: 1, squareFeet: 1, number: 1 });
    expect(missingWords(r.missing)).toBe("Not finished yet: 1 with no room type, 1 with no square footage, 1 with no room number — they print with a dash.");
    expect(r.groups[0].rows[0]).toEqual({ number: "A-3", name: "", type: "", fixtures: 0, squareFeet: null });
    expect(missingWords(buildSpaceReport(d, { building: "EAST WING", floor: "10" }, opts).missing)).toBe("");
  });
  it("is the selection only", () => {
    const r = buildSpaceReport(d, { building: "EAST WING", floor: "2" }, opts);
    expect(r.label).toBe("EAST WING · 2");
    expect(r.totals).toMatchObject({ rooms: 3, buildings: 1, floors: 1 });
    expect(buildSpaceReport(d, { department: "Clinic" }, opts).totals.rooms).toBe(2);
  });
  it("the words on a group's bar", () => {
    expect(groupTitle({ building: "EAST WING", floor: "2" })).toBe("EAST WING · Floor 2");
    expect(groupTitle({ building: "EAST WING", floor: "Basement" })).toBe("EAST WING · Basement");
    expect(groupTitle({ building: "", floor: "" })).toBe("No building or floor on file");
    expect(groupTotals({ rooms: 1, squareFeet: 12340.6, fixtures: 1 })).toBe("1 room · 12,341 sq ft · 1 fixture");
    expect(groupTotals({ rooms: 42, squareFeet: 900, fixtures: 0 })).toBe("42 rooms · 900 sq ft · 0 fixtures");
  });
  it("the same report as rows", () => {
    const rows = spaceReportRows(buildSpaceReport(d, { building: "EAST WING", floor: "10" }, opts));
    expect(rows).toEqual([["Building", "Floor", "Room Number", "Room Name", "Room Type", "Fixtures", "Square Feet"], ["EAST WING", "10", "1001", "RESTROOM", "Restroom", 3, 80]]);
  });
});

describe("cleanable space only, unless asked", () => {
  const mixed = data([
    room("a", "EAST WING", "2", "210", "OFFICE", "Office", 120),
    room("m", "EAST WING", "2", "M2", "MECHANICAL", "Mechanical", 900),
    room("s", "EAST WING", "2", "S2", "SHELL", "Shell Space", 4000),
    { ...room("x", "EAST WING", "2", "211", "OFFICE", "Office", 150), cleanability: "Non-cleanable" } as unknown as ClassicSpace
  ]);
  it("a room EVS does not clean — by its type, or unticked — is left off and counted", () => {
    const r = buildSpaceReport(mixed, {}, opts);
    expect(r.cleanableOnly).toBe(true);
    expect(r.groups[0].rows.map((x) => x.number)).toEqual(["210"]);
    expect(r.totals).toMatchObject({ rooms: 1, squareFeet: 120 });
    expect(r.notCleaned).toBe(3);
    expect(reportKind(r)).toBe("Cleanable space");
  });
  it("…and is back, in its place, when every room is asked for", () => {
    const r = buildSpaceReport(mixed, {}, { rules, everyRoom: true });
    expect(r.cleanableOnly).toBe(false);
    expect(r.groups[0].rows.map((x) => x.number)).toEqual(["210", "211", "M2", "S2"]);
    expect(r.totals).toMatchObject({ rooms: 4, squareFeet: 5170 });
    expect(r.notCleaned).toBe(3);
    expect(reportKind(r)).toBe("Every room, cleaned or not");
  });
});

describe("the space report's pages", () => {
  // a writer whose letters are 5pt wide: text breaks every (width / 5) characters
  const wrap = (s: string, w: number) => { const n = Math.max(1, Math.floor(w / 5)); const out: string[] = []; for (let i = 0; i < s.length; i += n) out.push(s.slice(i, i + n)); return out; };
  const big = data(Array.from({ length: 400 }, (_, i) => room("r" + i, "EAST WING", String(1 + Math.floor(i / 50)), String(100 + i), "ROOM", "Office", 100, 1)));

  it("a whole building runs over as many pages as it needs — every line on exactly one, none over-full", () => {
    const r = buildSpaceReport(big, {}, opts);
    const { lines, pages } = layoutSpaceReport(r, wrap);
    expect(lines).toHaveLength(400 + 8); // the rooms and a bar for each of the eight floors
    expect(pages.length).toBeGreaterThan(10);
    expect(pages[0][0]).toBe(0);
    expect(pages[pages.length - 1][1]).toBe(lines.length);
    const room = SR.H - 2 * SR.M - SR.FOOT;
    pages.forEach(([a, b], p) => {
      if (p) expect(a).toBe(pages[p - 1][1]);
      const used = (p ? SR.HEAD + SR.COLHEAD : SR.HEAD + SR.SUMMARY + SR.COLHEAD) + lines.slice(a, b).reduce((s, l) => s + l.h, 0) + (p === pages.length - 1 ? SR.TOTAL : 0);
      expect(used).toBeLessThanOrEqual(room);
      // a floor's bar is never the last thing on a page
      expect(lines[b - 1].kind).toBe("row");
    });
  });
  it("a long name makes its row deeper, and nothing is cut off", () => {
    const one = data([room("x", "EAST WING", "1", "101", "A VERY LONG ROOM NAME THAT GOES ON AND ON AND ON AND ON PAST THE COLUMN", "Office", 100)]);
    const { lines } = layoutSpaceReport(buildSpaceReport(one, {}, opts), wrap);
    const row = lines[1];
    expect(row.kind === "row" && row.name.length).toBeGreaterThan(1);
    expect(row.kind === "row" && row.name.join("")).toBe("A VERY LONG ROOM NAME THAT GOES ON AND ON AND ON AND ON PAST THE COLUMN");
    expect(row.h).toBeGreaterThan(SR.LINE + 2 * SR.PAD);
    // a blank reads as a dash, a missing square footage too
    const blank = layoutSpaceReport(buildSpaceReport(data([room("y", "EAST WING", "1", "", "", "", "")]), {}, opts), wrap).lines[1];
    expect(blank).toMatchObject({ number: ["—"], name: ["—"], type: ["—"], fixtures: "0", squareFeet: "—" });
  });
  it("letters the PDF's type does not have are not printed as garbage", () => {
    expect(pdfText("Café – “Staff” lounge…")).toBe('Café – "Staff" lounge...');
    expect(pdfText("Room ✓ 北")).toBe("Room ? ?");
  });
});
