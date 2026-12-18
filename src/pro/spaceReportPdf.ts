// The space report as a PDF of REAL TEXT (not pictures of pages): sharp at any size, a few hundred
// kilobytes for a whole hospital, written in a moment. Letter pages, 10pt type, the column heads on
// every page, each building · floor under its own bar with its totals, "Page 3 of 41" at the foot.
import { loadPdfLibs } from "./pdfExport";
import { layoutSpaceReport, pdfText, reportKind, sqft, SR, SPACE_REPORT_HEADERS, type SpaceReport } from "./spaceReport";

interface TextPdf {
  addPage(): void;
  setPage(n: number): void;
  getNumberOfPages(): number;
  setFont(family: string, style: string): void;
  setFontSize(n: number): void;
  setTextColor(r: number, g: number, b: number): void;
  setFillColor(r: number, g: number, b: number): void;
  rect(x: number, y: number, w: number, h: number, style: string): void;
  text(text: string | string[], x: number, y: number, opts?: { align?: "left" | "right" | "center" }): void;
  splitTextToSize(text: string, width: number): string[];
  output(type: "blob"): Blob;
}

const TEAL: [number, number, number] = [26, 122, 122], BAR: [number, number, number] = [42, 168, 168];
const INK: [number, number, number] = [31, 41, 51], SOFT: [number, number, number] = [82, 96, 109];

export async function spaceReportPdf(report: SpaceReport, date: string): Promise<Blob> {
  const { jsPDF } = await loadPdfLibs();
  const pdf = new jsPDF({ unit: "pt", format: "letter", orientation: "portrait" }) as unknown as TextPdf;
  const { W, M, COLS } = SR;
  const CW = W - 2 * M;
  const x = COLS.map((_, i) => M + COLS.slice(0, i).reduce((a, b) => a + b, 0));
  const font = (style: "normal" | "bold", size: number, color: [number, number, number]) => {
    pdf.setFont("helvetica", style); pdf.setFontSize(size); pdf.setTextColor(...color);
  };
  const fill = (c: [number, number, number], px: number, py: number, w: number, h: number) => { pdf.setFillColor(...c); pdf.rect(px, py, w, h, "F"); };

  font("normal", SR.SIZE, INK); // the size the cells are measured at
  const { lines, pages } = layoutSpaceReport(report, (s, w) => pdf.splitTextToSize(pdfText(s), w));
  const label = pdfText(report.label);

  pages.forEach(([from, to], p) => {
    if (p > 0) pdf.addPage();
    let y = M;
    // the title bar, on every page
    fill(TEAL, M, y, CW, SR.HEAD - 6);
    font("bold", 15, [255, 255, 255]); pdf.text("SPACE REPORT", M + 12, y + 18);
    font("normal", 9, [255, 255, 255]); pdf.text(`Environmental Services · ${reportKind(report)} · ${label}`, M + 12, y + 31);
    font("bold", 11, [255, 255, 255]); pdf.text(label, M + CW - 12, y + 17, { align: "right" });
    font("normal", 9, [255, 255, 255]); pdf.text(date, M + CW - 12, y + 31, { align: "right" });
    y += SR.HEAD;
    if (p === 0) {
      // the whole report in five figures
      const t = report.totals;
      const figures: [string, string][] = [
        ["ROOMS", t.rooms.toLocaleString("en-US")], ["SQUARE FEET", sqft(t.squareFeet)], ["FIXTURES", t.fixtures.toLocaleString("en-US")],
        ["BUILDINGS", String(t.buildings)], ["FLOORS", String(t.floors)]
      ];
      fill([232, 240, 240], M, y, CW, SR.SUMMARY - 8);
      figures.forEach(([k, v], i) => {
        const fx = M + 12 + i * (CW / figures.length);
        font("bold", 7, TEAL); pdf.text(k, fx, y + 11);
        font("bold", 12, INK); pdf.text(v, fx, y + 25);
      });
      y += SR.SUMMARY;
    }
    // the column heads
    fill([234, 248, 248], M, y, CW, SR.COLHEAD - 2);
    font("bold", 7.5, [18, 101, 106]);
    SPACE_REPORT_HEADERS.forEach((h, i) => {
      if (i >= 3) pdf.text(h.toUpperCase(), x[i] + COLS[i] - 6, y + 12, { align: "right" });
      else pdf.text(h.toUpperCase(), x[i] + 6, y + 12);
    });
    y += SR.COLHEAD;
    for (const l of lines.slice(from, to)) {
      if (l.kind === "group") {
        fill(BAR, M, y + 6, CW, l.h - 8);
        font("bold", 9, [255, 255, 255]); pdf.text(pdfText(l.title), M + 8, y + 20);
        font("normal", 8.5, [255, 255, 255]); pdf.text(l.totals, M + CW - 8, y + 20, { align: "right" });
      } else {
        if (l.shade) fill([244, 251, 251], M, y, CW, l.h);
        const base = y + SR.PAD + SR.SIZE - 1;
        font("bold", SR.SIZE, INK); pdf.text(l.number, x[0] + 6, base);
        font("normal", SR.SIZE, INK); pdf.text(l.name, x[1] + 6, base);
        font("normal", SR.SIZE, SOFT); pdf.text(l.type, x[2] + 6, base);
        font("normal", SR.SIZE, INK); pdf.text(l.fixtures, x[3] + COLS[3] - 6, base, { align: "right" });
        font("bold", SR.SIZE, INK); pdf.text(l.squareFeet, x[4] + COLS[4] - 6, base, { align: "right" });
      }
      y += l.h;
    }
    if (p === pages.length - 1) {
      // the last line of the report: everything, added up
      const t = report.totals;
      fill(TEAL, M, y + 4, CW, SR.TOTAL - 6);
      font("bold", 10, [255, 255, 255]);
      pdf.text(`TOTAL · ${t.rooms.toLocaleString("en-US")} ROOM${t.rooms === 1 ? "" : "S"}`, M + 8, y + 18);
      pdf.text(String(t.fixtures.toLocaleString("en-US")), x[3] + COLS[3] - 6, y + 18, { align: "right" });
      pdf.text(sqft(t.squareFeet), x[4] + COLS[4] - 6, y + 18, { align: "right" });
    }
  });
  // the foot of every page, now that the number of pages is known
  const n = pdf.getNumberOfPages();
  for (let p = 1; p <= n; p++) {
    pdf.setPage(p);
    font("normal", 8, SOFT);
    pdf.text(`Space report · ${reportKind(report)} · ${label} · ${date}`, M, SR.H - M - 2);
    pdf.text(`Page ${p} of ${n}`, M + CW, SR.H - M - 2, { align: "right" });
  }
  return pdf.output("blob");
}
