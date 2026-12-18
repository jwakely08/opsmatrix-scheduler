// The space report on screen, with Print and Save as PDF (Josh, 2026-12-18). The same overlay the
// printed schedule uses: ← Back, what it is, the buttons — and under them the report as it reads.
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { ClassicData } from "./classicStore";
import type { ExportScope } from "./exportData";
import { buildSpaceReport, groupTitle, groupTotals, missingWords, reportKind, sqft, SPACE_REPORT_HEADERS } from "./spaceReport";
import type { Rules } from "./rules";
import { spaceReportPdf } from "./spaceReportPdf";
import { handOffPdf, inStandaloneApp, preferShareSheet } from "./pdfExport";

export function SpaceReportPreview({ data, rules, scope, onClose }: { data: ClassicData; rules: Rules; scope: ExportScope; onClose: () => void }) {
  // cleanable space only, until the box is ticked
  const [everyRoom, setEveryRoom] = useState(false);
  const report = useMemo(() => buildSpaceReport(data, scope, { rules, everyRoom }), [data, rules, scope, everyRoom]);
  useEffect(() => { setPdf(null); setMsg(""); }, [everyRoom]); // a changed report needs a fresh PDF
  const date = useMemo(() => new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }), []);
  const [pdf, setPdf] = useState<{ blob: Blob; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const standalone = inStandaloneApp();
  const sharing = preferShareSheet();
  // two taps on purpose, as on the schedule: build, then hand over (the share sheet opens only straight from a tap)
  const makePdf = async () => {
    setBusy(true); setMsg("Making the PDF…"); setPdf(null);
    try {
      const blob = await spaceReportPdf(report, date);
      setPdf({ blob, name: `Space report — ${report.label}${everyRoom ? " — every room" : ""}.pdf`.replace(/[\\/?*[\]:]/g, " ") });
      setMsg(sharing ? "PDF ready — tap again to print it or save it" : "PDF ready");
    } catch (e) {
      setMsg("The PDF hit a snag: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const givePdf = async () => {
    if (!pdf) return;
    const how = await handOffPdf(pdf.blob, pdf.name);
    setMsg(how === "downloaded" ? `✓ ${pdf.name} downloaded` : "");
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const t = report.totals;
  const unfinished = missingWords(report.missing);
  // straight into <body>, like the printed schedule: printing hides the whole app shell
  return createPortal(
    <div className="printwrap">
      <div className="printbar noprint">
        <button className="pbtn ghost" onClick={onClose}>← Back</button>
        <h2>Space report — {report.label}</h2>
        <span className="hint">
          {everyRoom
            ? `Every room: ${t.rooms.toLocaleString("en-US")}, cleaned or not.`
            : `Cleanable space only: ${t.rooms.toLocaleString("en-US")} room${t.rooms === 1 ? "" : "s"} EVS cleans.`}
          {!everyRoom && report.notCleaned > 0 ? ` ${report.notCleaned.toLocaleString("en-US")} room${report.notCleaned === 1 ? "" : "s"} EVS does not clean ${report.notCleaned === 1 ? "is" : "are"} left off.` : ""}
          {unfinished ? " " + unfinished : ""}
        </span>
        <span className="grow" />
        {report.notCleaned > 0 && (
          <label className="checkline printopt">
            <input type="checkbox" checked={everyRoom} onChange={(e) => setEveryRoom(e.target.checked)} />
            <span>Include the {report.notCleaned.toLocaleString("en-US")} room{report.notCleaned === 1 ? "" : "s"} EVS does not clean</span>
          </label>
        )}
        {!standalone && <button className="pbtn" onClick={() => window.print()}>🖨 Print</button>}
        {pdf
          ? <button className="pbtn primary pdfready" onClick={() => { void givePdf(); }}>
              {sharing ? "📤 Print or save the PDF" : "⬇ Download the PDF"}
            </button>
          : <button className="pbtn primary" disabled={busy} onClick={() => { void makePdf(); }}>
              {busy ? "Making the PDF…" : "⬇ Save as PDF"}
            </button>}
        {msg && <span className="hint pdfmsg">{msg}</span>}
      </div>
      <div className="printdoc">
        <section className="printpage sreport">
          <header className="pbar">
            <div>
              <h1>SPACE REPORT</h1>
              <p>Environmental Services · {reportKind(report)} · {report.label}</p>
            </div>
            <div className="pbrand"><b>{report.label}</b><span>{date}</span></div>
          </header>
          <table className="pinfo">
            <thead><tr><th>ROOMS</th><th>SQUARE FEET</th><th>FIXTURES</th><th>BUILDINGS</th><th>FLOORS</th></tr></thead>
            <tbody>
              <tr>
                <td>{t.rooms.toLocaleString("en-US")}</td><td>{sqft(t.squareFeet)}</td><td>{t.fixtures.toLocaleString("en-US")}</td>
                <td>{t.buildings}</td><td>{t.floors}</td>
              </tr>
            </tbody>
          </table>
          <table className="prooms">
            <thead>
              <tr>
                <th className="s-num">{SPACE_REPORT_HEADERS[0].toUpperCase()}</th>
                <th>{SPACE_REPORT_HEADERS[1].toUpperCase()}</th>
                <th className="s-type">{SPACE_REPORT_HEADERS[2].toUpperCase()}</th>
                <th className="s-fig">{SPACE_REPORT_HEADERS[3].toUpperCase()}</th>
                <th className="s-fig">{SPACE_REPORT_HEADERS[4].toUpperCase()}</th>
              </tr>
            </thead>
            {report.groups.map((g, gi) => (
              <tbody key={gi}>
                <tr className="sgroup">
                  <td colSpan={5}><b>{groupTitle(g).toUpperCase()}</b><span>{groupTotals(g)}</span></td>
                </tr>
                {g.rows.map((r, i) => (
                  <tr key={i}>
                    <td className="s-num">{r.number || "—"}</td>
                    <td>{r.name || "—"}</td>
                    <td className="s-type">{r.type || "—"}</td>
                    <td className="s-fig">{r.fixtures}</td>
                    <td className="s-fig"><b>{r.squareFeet === null ? "—" : sqft(r.squareFeet)}</b></td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot>
              <tr className="stotal">
                <td colSpan={3}>TOTAL · {t.rooms.toLocaleString("en-US")} ROOM{t.rooms === 1 ? "" : "S"}</td>
                <td className="s-fig">{t.fixtures.toLocaleString("en-US")}</td>
                <td className="s-fig">{sqft(t.squareFeet)}</td>
              </tr>
            </tfoot>
          </table>
        </section>
      </div>
    </div>,
    document.body
  );
}
