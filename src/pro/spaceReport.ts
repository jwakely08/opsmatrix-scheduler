// THE SPACE REPORT (Josh, 2026-12-18: "is there a finalized space report we can do that prints out
// room number, room name, room type, fixtures and square footage?").
//
// A finished list of the rooms in a selection — everything, a building, a floor, a department — to
// print or hand over: five columns, grouped by building and floor, each group and the whole report
// totalled. This file is the report itself and where its pages turn (pure, tested); SpaceReport.tsx
// shows it, spaceReportPdf.ts writes it as a PDF of real text.
import { notCleaned, type ClassicData } from "./classicStore";
import type { Rules } from "./rules";
import { scopeSpaces, scopeLabel, type ExportScope, type Cell } from "./exportData";
import { paginate } from "./printPages";

const txt = (v: unknown) => String(v ?? "").trim();

export interface SpaceReportRow {
  number: string;
  name: string;
  type: string;
  fixtures: number;
  /** null: no square footage on file */
  squareFeet: number | null;
}
export interface SpaceReportGroup {
  building: string;
  floor: string;
  rows: SpaceReportRow[];
  rooms: number;
  squareFeet: number;
  fixtures: number;
}
export interface SpaceReport {
  /** what was picked: "Everything", "Main · 4", … */
  label: string;
  groups: SpaceReportGroup[];
  totals: { rooms: number; squareFeet: number; fixtures: number; buildings: number; floors: number };
  /** rooms the report cannot call finished: no room type, no square footage, no number */
  missing: { type: number; squareFeet: number; number: number };
  /** true: only the rooms EVS cleans are on it (the usual report) */
  cleanableOnly: boolean;
  /** rooms in the selection that EVS does not clean — on the report only when asked for */
  notCleaned: number;
}

/**
 * CLEANABLE SPACE ONLY, unless asked (Josh, 2026-12-18: "those reports are cleanable space only,
 * correct?"). A room EVS does not clean — a non-cleanable room type (Shell Space, Mechanical,
 * Electrical Room…) or "Cleanable" unticked on the room — is left off and counted, so the report's
 * square feet are the square feet that get cleaned. `everyRoom` puts them back.
 */
export interface SpaceReportOpts { rules: Rules; everyRoom?: boolean }

export const SPACE_REPORT_HEADERS = ["Room #", "Room Name", "Room Type", "Fixtures", "Sq Ft"] as const;

export function buildSpaceReport(data: ClassicData, scope: ExportScope, opts: SpaceReportOpts): SpaceReport {
  const cmp = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
  const picked = scopeSpaces(data, scope);
  const cleaned = picked.filter((sp) => !notCleaned(opts.rules, sp));
  const spaces = (opts.everyRoom ? picked : cleaned).slice().sort((a, b) =>
    cmp(txt(a.building), txt(b.building)) || cmp(txt(a.floor), txt(b.floor)) ||
    cmp(txt(a.roomNumber), txt(b.roomNumber)) || cmp(txt(a.roomName), txt(b.roomName)));
  const groups: SpaceReportGroup[] = [];
  const missing = { type: 0, squareFeet: 0, number: 0 };
  for (const sp of spaces) {
    const building = txt(sp.building), floor = txt(sp.floor);
    let g = groups[groups.length - 1];
    if (!g || g.building !== building || g.floor !== floor) {
      g = { building, floor, rows: [], rooms: 0, squareFeet: 0, fixtures: 0 };
      groups.push(g);
    }
    const sq = Number(sp.squareFeet) > 0 ? Number(sp.squareFeet) : null;
    const fixtures = Math.max(0, Number(sp.fixtureCount) || 0);
    g.rows.push({ number: txt(sp.roomNumber), name: txt(sp.roomName), type: txt(sp.roomType), fixtures, squareFeet: sq });
    g.rooms += 1; g.squareFeet += sq ?? 0; g.fixtures += fixtures;
    if (!txt(sp.roomType)) missing.type += 1;
    if (sq === null) missing.squareFeet += 1;
    if (!txt(sp.roomNumber)) missing.number += 1;
  }
  return {
    label: scopeLabel(data, scope),
    groups,
    totals: {
      rooms: spaces.length,
      squareFeet: groups.reduce((a, g) => a + g.squareFeet, 0),
      fixtures: groups.reduce((a, g) => a + g.fixtures, 0),
      buildings: new Set(groups.map((g) => g.building)).size,
      floors: groups.length
    },
    missing,
    cleanableOnly: !opts.everyRoom,
    notCleaned: picked.length - cleaned.length
  };
}

/** what the report is of, under its title: "Cleanable space" or "Every room" */
export const reportKind = (r: { cleanableOnly: boolean }) => (r.cleanableOnly ? "Cleanable space" : "Every room, cleaned or not");

/** "12,340" — whole square feet, the way a report reads */
export const sqft = (n: number) => Math.round(n).toLocaleString("en-US");
/** a group's place in words: "Main · Floor 4" */
export function groupTitle(g: { building: string; floor: string }): string {
  const floor = g.floor ? (/^(floor|level|basement|ground|roof|mezz)/i.test(g.floor) ? g.floor : `Floor ${g.floor}`) : "";
  return [g.building, floor].filter(Boolean).join(" · ") || "No building or floor on file";
}
export const groupTotals = (g: { rooms: number; squareFeet: number; fixtures: number }) =>
  `${g.rooms.toLocaleString("en-US")} room${g.rooms === 1 ? "" : "s"} · ${sqft(g.squareFeet)} sq ft · ${g.fixtures.toLocaleString("en-US")} fixture${g.fixtures === 1 ? "" : "s"}`;
/** the plain sentence for what is not finished, or "" */
export function missingWords(m: SpaceReport["missing"]): string {
  const parts = [
    m.type ? `${m.type} with no room type` : "", m.squareFeet ? `${m.squareFeet} with no square footage` : "",
    m.number ? `${m.number} with no room number` : ""
  ].filter(Boolean);
  return parts.length ? `Not finished yet: ${parts.join(", ")} — they print with a dash.` : "";
}

/** the same report as rows (the console's export, a spreadsheet) */
export function spaceReportRows(report: SpaceReport): Cell[][] {
  const rows: Cell[][] = [["Building", "Floor", "Room Number", "Room Name", "Room Type", "Fixtures", "Square Feet"]];
  for (const g of report.groups) for (const r of g.rows) rows.push([g.building, g.floor, r.number, r.name, r.type, r.fixtures, r.squareFeet ?? ""]);
  return rows;
}

// ── the PDF's pages ─────────────────────────────────────────────────────────
// Letter, in points. Type is 10pt — this is read on paper, by tired eyes.

export const SR = {
  W: 612, H: 792, M: 36,
  HEAD: 46, SUMMARY: 40, COLHEAD: 20, FOOT: 18, GROUP: 28, TOTAL: 26,
  SIZE: 10, LINE: 12.5, PAD: 4,
  /** column widths: room #, name, type, fixtures, sq ft — they add up to the width between the margins */
  COLS: [92, 196, 142, 50, 60] as const
};

export type ReportLine =
  | { kind: "group"; title: string; totals: string; h: number }
  | { kind: "row"; number: string[]; name: string[]; type: string[]; fixtures: string; squareFeet: string; h: number; shade: boolean };

/** how wide text runs is the PDF writer's business: it says where a cell's text breaks */
export type Wrap = (text: string, width: number) => string[];

/** every line of the report, measured, and the lines of each page as [from, to) */
export function layoutSpaceReport(report: SpaceReport, wrap: Wrap): { lines: ReportLine[]; pages: [number, number][] } {
  const lines: ReportLine[] = [];
  const cell = (s: string, col: number) => (s ? wrap(s, SR.COLS[col] - 12) : ["—"]);
  for (const g of report.groups) {
    lines.push({ kind: "group", title: groupTitle(g).toUpperCase(), totals: groupTotals(g), h: SR.GROUP });
    g.rows.forEach((r, i) => {
      const number = cell(r.number, 0), name = cell(r.name, 1), type = cell(r.type, 2);
      const deep = Math.max(number.length, name.length, type.length);
      lines.push({
        kind: "row", number, name, type, fixtures: String(r.fixtures), squareFeet: r.squareFeet === null ? "—" : sqft(r.squareFeet),
        h: deep * SR.LINE + 2 * SR.PAD, shade: i % 2 === 1
      });
    });
  }
  const pages = paginate({
    page: SR.H - 2 * SR.M - SR.FOOT,
    top: SR.HEAD + SR.SUMMARY + SR.COLHEAD,
    contTop: SR.HEAD + SR.COLHEAD,
    tail: SR.TOTAL,
    rows: lines.map((l) => l.h),
    heading: lines.map((l) => l.kind === "group")
  });
  return { lines, pages };
}

/** the PDF's built-in type has Western letters only: anything else would print as garbage */
export function pdfText(s: string): string {
  return s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2026/g, "...")
    .replace(/[^\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2022]/g, "?");
}
