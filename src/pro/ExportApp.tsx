// Admin Settings → Exporting (§12g). Pick a slice of the inventory — the
// whole account, a building, a floor, a department, or one room — then take
// it out of OpsMatrix in one of two shapes:
//   📄 a clean Excel report (Summary + every room with all of its data), or
//   🔁 a re-import file that ⬆ Import accepts back losslessly.
// Rows are built by exportData.ts (pure, round-trip proven by test); this
// component only drives the pickers and hands rows to the vendored SheetJS.
import React, { useMemo, useRef, useState } from "react";
import { aiEnabled } from "./edition";
import {
  scopeSpaces, scopeLabel, exportFilename,
  reimportRows, dataExportRows, schedulesWorkbookSheets,
  type ExportScope, type Cell
} from "./exportData";
import { loadSheetJs, fileToSheets } from "./sheetFile";
import { SpaceReportPreview } from "./SpaceReport";
import {
  parseClientValues, loadClientValues, writeClientValues, carryPicks, resolverFor, setClientPick, clientTaskKeys, HOW_WORDS,
  type ClientValues, type How
} from "./clientValues";
import { loadApiKey, type ClassicData, type ClassicSpace } from "./classicStore";
import type { Rules } from "./rules";
import { aiProxy } from "./aiTransport";
import { planFileToImage, isPdf } from "./planFile";
import { mapXlsxTemplate, recreatePdfTemplate } from "./templateRead";
import {
  loadTemplates, writeTemplates, bytesToB64, TEMPLATE_MAX_BYTES,
  type ClientTemplate, type TemplateMap
} from "./templateStore";

const uid = (p: string) => p + "-" + Math.random().toString(36).slice(2, 9);

/** plain words for what Max found, so the manager can sanity-check the read */
function mapSummary(map: TemplateMap): string {
  const found = [
    map.positionCell && "position", map.orgCell && "facility name", map.daysCell && "days",
    map.hoursCell && "hours", map.breakCell && "break", map.lunchCell && "lunch"
  ].filter(Boolean).join(", ");
  return `${map.assignmentCells.length} assignment rows${found ? " · " + found : ""}`;
}

/**
 * Schedule templates (Josh, 2026-09-03): upload a client's sheet (Excel or
 * PDF), Max reads which cells take OpsMatrix data, name it — and the name
 * becomes an export button on every schedule card in Max Schedules.
 */
function TemplatesSection({ data, commit }: {
  data: ClassicData;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const templates = loadTemplates(data);
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");

  async function readUpload(file: File) {
    setNote("");
    const label = name.trim() || file.name.replace(/\.(xlsx|pdf)$/i, "");
    try {
      const key = loadApiKey();
      const proxy = await aiProxy();
      if (!key && !proxy) {
        setNote("⚠ Max needs to read the template — sign in, or save an API key under Admin Settings → Max AI.");
        return;
      }
      let bytes: Uint8Array;
      let map: TemplateMap;
      let source: ClientTemplate["source"];
      if (isPdf(file)) {
        source = "pdf";
        setBusy("Max is reading the PDF and recreating it as an Excel sheet…");
        const pic = await planFileToImage(file);
        const out = await recreatePdfTemplate(pic.dataUrl, { apiKey: key, proxy });
        bytes = out.bytes; map = out.map;
      } else {
        source = "xlsx";
        if (file.size > TEMPLATE_MAX_BYTES) {
          setNote("⚠ That file is over 500 KB — schedule templates are small; export a lighter copy and try again.");
          return;
        }
        setBusy("Max is reading the template…");
        bytes = new Uint8Array(await file.arrayBuffer());
        map = await mapXlsxTemplate(bytes, { apiKey: key, proxy });
      }
      const tpl: ClientTemplate = {
        id: uid("tpl"), label, source, dataB64: bytesToB64(bytes), map,
        createdAt: new Date().toISOString()
      };
      commit((d) => writeTemplates(d, [...loadTemplates(d), tpl]));
      setName("");
      setNote(`✓ "${label}" saved — Max found ${mapSummary(map)}. It's now an export button on every schedule in Max Schedules.` +
        (source === "pdf" ? " It was recreated from a PDF — export one schedule and open it to check the layout once." : ""));
    } catch (e) {
      setNote("⚠ " + String((e as Error)?.message ?? e));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  // AI off (edition.ts): reading a new client sheet took Max, so there is no upload here. Templates
  // already saved keep working; the plain client export on each schedule never needed AI.
  if (!aiEnabled && !templates.length) return null;
  return (
    <>
      <h3>Schedule templates</h3>
      <p className="pnote">
        {aiEnabled
          ? "Upload a client's schedule sheet — Excel or PDF. Max reads where the position, days, hours, break, lunch and assignment rows live; everything else on the sheet stays exactly as the client made it. Each template becomes its own export button on the schedules in Max Schedules."
          : "Each template below is its own export button on the schedules in Max Schedules."}
      </p>
      {templates.map((t) => (
        <div key={t.id} className="prule">
          <input value={t.label} style={{ minWidth: 200, fontWeight: 700 }}
            onChange={(e) => commit((d) => writeTemplates(d,
              loadTemplates(d).map((x) => x.id === t.id ? { ...x, label: e.target.value } : x)))} />
          <span>{t.source === "pdf" ? "recreated from PDF" : "client's Excel file"} · {mapSummary(t.map)}</span>
          <button className="pbtn small danger" onClick={() => {
            if (!confirm(`Remove the "${t.label}" template? Schedules lose its export button.`)) return;
            commit((d) => writeTemplates(d, loadTemplates(d).filter((x) => x.id !== t.id)));
          }}>✕</button>
        </div>
      ))}
      {aiEnabled && <div className="prule add">
        <input placeholder="Template name (becomes the export button)" value={name}
          onChange={(e) => setName(e.target.value)} />
        <input ref={fileRef} type="file" accept=".xlsx,.pdf" style={{ display: "none" }}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void readUpload(f); }} />
        <button className="pbtn small primary" disabled={!!busy}
          onClick={() => fileRef.current?.click()}>⬆ Upload template</button>
        {busy && <em>{busy}</em>}
      </div>}
      {note && <p className={note.startsWith("⚠") ? "warntext" : "pnote keysaved"}>{note}</p>}
    </>
  );
}

const txt = (v: unknown) => String(v ?? "").trim();

/**
 * THE CLIENT'S OWN VALUES (Josh, 2026-12-17). The client's project team sends a workbook of the
 * values THEIR system uses — campuses, buildings, area types, floor types, priorities, activities.
 * It is loaded here once and kept with the workspace; each thing OpsMatrix has is then shown beside
 * what it will be sent as, with a picker to change it. The exports add those values in their own
 * columns (exportData.ts) — the columns that were always there are untouched.
 */
function ClientValuesSection({ data, rules, commit }: {
  data: ClassicData;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const values = loadClientValues(data);
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  const [open, setOpen] = useState<string>("");
  const [allTypes, setAllTypes] = useState(false);
  const cv = useMemo(() => (values ? resolverFor(values) : null), [values]);
  const spaces = data.v7.spaces ?? [];
  const inUse = (get: (sp: ClassicSpace) => unknown) => [...new Set(spaces.map((sp) => txt(get(sp))).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const save = (next: ClientValues) => commit((d) => writeClientValues(d, next));

  async function readUpload(file: File) {
    setNote("");
    try {
      const fresh = carryPicks(parseClientValues(await fileToSheets(file), file.name), loadClientValues(data));
      commit((d) => writeClientValues(d, fresh));
      const kinds = Object.keys(fresh.lookups).length;
      setNote(`✓ ${file.name} loaded — ${fresh.campuses.length} campuses, ${fresh.buildings.length} buildings, ${fresh.activities.length} activities, ${kinds} kind${kinds === 1 ? "" : "s"} of lookup value. Check the matches below.`);
    } catch (e) {
      setNote("⚠ " + String((e as Error)?.message ?? e));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const upload = (
    <>
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) void readUpload(f); }} />
      <button className="pbtn small primary" onClick={() => fileRef.current?.click()}>
        {values ? "⬆ Load a newer list" : "⬆ Load the client's value list"}
      </button>
    </>
  );

  if (!values || !cv) {
    return (
      <>
        <h3>The client's own values</h3>
        <p className="pnote">
          When a client sends the list of values their system uses — campuses, buildings, area types, floor types,
          priorities, activities — load it here. The schedule exports then say each thing the way the client says it,
          in extra columns beside your own. Nothing you export today changes.
        </p>
        <div className="prule add">{upload}</div>
        {note && <p className={note.startsWith("⚠") ? "warntext" : "pnote keysaved"}>{note}</p>}
      </>
    );
  }

  // one row of the match table: what it is here, what it goes out as, a picker to change that
  const row = (key: string, ours: string, sent: string, how: How, options: [string, string][], onPick: (v: string) => void, picked: string) => (
    <div key={key} className={"cvrow" + (how === "other" || how === "none" ? " miss" : how === "guess" ? " guess" : "")}>
      <span className="cvours">{ours}</span>
      <span className="cvarrow" aria-hidden="true">→</span>
      <select value={picked} aria-label={`What the client calls ${ours}`} onChange={(e) => onPick(e.target.value)}>
        <option value="">{how === "picked" ? "— go back to automatic —" : sent ? `${sent} — ${HOW_WORDS[how]}` : `(blank) — ${HOW_WORDS[how]}`}</option>
        {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
    </div>
  );
  const lookupOptions = (type: string): [string, string][] => (values.lookups[type] ?? []).map((l) => [l.value, l.title === l.value ? l.title : `${l.title} (${l.value})`]);

  const buildings = inUse((sp) => sp.building).map((b) => ({ ours: b, m: cv.building(b) }));
  const floors = inUse((sp) => sp.floorType).map((f) => ({ ours: f, m: cv.floorType(f) }));
  const types = inUse((sp) => sp.roomType).map((t) => ({ ours: t, m: cv.areaType(t) }));
  const tasks = clientTaskKeys(rules).map((k) => ({ ours: k, m: cv.activity(k) }));
  const needs = (how: How) => how === "other" || how === "none" || how === "guess";
  const count = (list: { m: { how: How } }[]) => list.filter((x) => needs(x.m.how)).length;
  const group = (id: string, title: string, list: { m: { how: How } }[], body: () => React.ReactNode) => {
    const n = count(list);
    return (
      <div className="cvgroup" key={id}>
        <button className="cvhead" aria-expanded={open === id} onClick={() => setOpen(open === id ? "" : id)}>
          <b>{open === id ? "▾" : "▸"} {title}</b>
          <span className={n ? "cvneeds" : "cvok"}>{n ? `${n} of ${list.length} to check` : `all ${list.length} matched`}</span>
        </button>
        {open === id && <div className="cvbody">{body()}</div>}
      </div>
    );
  };
  const shownTypes = allTypes ? types : types.filter((x) => needs(x.m.how) || x.m.how === "picked");

  return (
    <>
      <h3>The client's own values</h3>
      <p className="pnote">
        Loaded from <b>{values.fileName || "the client's list"}</b> on {new Date(values.loadedAt).toLocaleDateString()}:{" "}
        {values.campuses.length} campuses · {values.buildings.length} buildings · {(values.lookups.area_type ?? []).length} area types ·{" "}
        {(values.lookups.floor_type ?? []).length} floor types · {values.activities.length} activities.
        The <b>Schedules export</b> above and the <b>Client schedule export</b> on each schedule now add the client's own
        words in extra columns. Your own columns are unchanged.
      </p>
      <div className="prule add">
        {upload}
        <button className="pbtn small danger" onClick={() => {
          if (!confirm("Take the client's value list off? The exports go back to your own columns only. Your picks are forgotten.")) return;
          commit((d) => writeClientValues(d, null));
          setNote("The client's value list was taken off.");
        }}>✕ Take the list off</button>
      </div>
      {note && <p className={note.startsWith("⚠") ? "warntext" : "pnote keysaved"}>{note}</p>}

      <div className="cvrow campus">
        <span className="cvours">Campus — every room in this workspace</span>
        <span className="cvarrow" aria-hidden="true">→</span>
        <select value={values.map.campus ?? ""} aria-label="The client's campus" onChange={(e) => save({ ...values, map: { ...values.map, campus: e.target.value || undefined } })}>
          <option value="">— pick the campus —</option>
          {values.campuses.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {group("b", "Buildings", buildings, () => buildings.map((x) => row("b" + x.ours, x.ours, x.m.name, x.m.how,
        values.buildings.map((b) => [b.name, b.name]), (v) => save(setClientPick(values, "buildings", x.ours, v)), values.map.buildings?.[x.ours] ?? "")))}
      {group("f", "Floor types", floors, () => floors.map((x) => row("f" + x.ours, x.ours, x.m.value, x.m.how,
        lookupOptions("floor_type"), (v) => save(setClientPick(values, "floorTypes", x.ours, v)), values.map.floorTypes?.[x.ours] ?? "")))}
      {group("a", "Room types", types, () => (
        <>
          {shownTypes.length === 0 && <p className="pnote">Every room type in this workspace has the same name on the client's list.</p>}
          {shownTypes.map((x) => row("a" + x.ours, x.ours, x.m.title || x.m.value, x.m.how,
            lookupOptions("area_type"), (v) => save(setClientPick(values, "roomTypes", x.ours, v)), values.map.roomTypes?.[x.ours] ?? ""))}
          <button className="plink" onClick={() => setAllTypes(!allTypes)}>
            {allTypes ? "show only the ones to check" : `show all ${types.length} room types`}
          </button>
        </>
      ))}
      {group("t", "Tasks → the client's activities", tasks, () => tasks.map((x) => row("t" + x.ours, x.ours, x.m.value, x.m.how,
        values.activities.map((a) => [a, a]), (v) => save(setClientPick(values, "tasks", x.ours, v)), values.map.tasks?.[x.ours] ?? "")))}

      <div className="cvrow campus">
        <span className="cvours">Task priority — sent with every task</span>
        <span className="cvarrow" aria-hidden="true">→</span>
        <select value={values.map.taskPriority ?? ""} aria-label="The client's task priority" onChange={(e) => save({ ...values, map: { ...values.map, taskPriority: e.target.value || undefined } })}>
          <option value="">{cv.taskPriority ? `${cv.taskPriority} — automatic` : "— pick one —"}</option>
          {lookupOptions("task_priority").map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>
      <p className="pnote">
        Room priority goes out as the client's own words (1 → High, 2 → Medium, 3 → Low). A room type or floor type the client's list
        has no name for is sent as "Other" until you pick one. The Schedules export has a sheet, <b>Client Values</b>, that lists
        every match so the client can check it too.
      </p>
    </>
  );
}

/** column widths that fit the content — the "neat" part of a neat export */
function fitColumns(rows: Cell[][]): { wch: number }[] {
  const w: number[] = [];
  for (const row of rows) {
    row.forEach((c, i) => { w[i] = Math.max(w[i] ?? 8, Math.min(46, String(c ?? "").length + 2)); });
  }
  return w.map((wch) => ({ wch }));
}

export function ExportApp({ data, rules, commit }: {
  data: ClassicData;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const spaces = data.v7.spaces ?? [];
  const [building, setBuilding] = useState("");
  const [floor, setFloor] = useState("");
  const [department, setDepartment] = useState("");
  const [roomId, setRoomId] = useState("");
  const [msg, setMsg] = useState("");
  const [report, setReport] = useState(false);

  const scope: ExportScope = roomId
    ? { roomId }
    : {
      building: building || undefined,
      floor: floor || undefined,
      department: department || undefined
    };
  const selected = useMemo(() => scopeSpaces(data, scope), [data, scope]);

  const opts = (get: (sp: ClassicSpace) => unknown, pred: (sp: ClassicSpace) => boolean) =>
    [...new Set(spaces.filter(pred).map((sp) => txt(get(sp))).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const inB = (sp: ClassicSpace) => !building || txt(sp.building) === building;
  const inF = (sp: ClassicSpace) => inB(sp) && (!floor || txt(sp.floor) === floor);
  const inD = (sp: ClassicSpace) => inF(sp) && (!department || txt(sp.department) === department);

  async function download(kind: "data" | "reimport" | "schedules") {
    if (kind === "schedules") {
      if (!(data.v7.schedules ?? []).length) { setMsg("⚠ No schedules yet — build one in Max Schedules first."); return; }
    } else if (!selected.length) { setMsg("⚠ Nothing to export — this selection has no rooms."); return; }
    setMsg("Building the file…");
    try {
      const XLSX = await loadSheetJs();
      const wb = XLSX.utils.book_new();
      if (kind === "schedules") {
        const sheets = schedulesWorkbookSheets(data, rules);
        for (const sh of sheets) {
          const ws = XLSX.utils.aoa_to_sheet(sh.rows);
          ws["!cols"] = fitColumns(sh.rows);
          XLSX.utils.book_append_sheet(wb, ws, sh.name);
        }
        const name = exportFilename(data, scope, kind);
        XLSX.writeFile(wb, name);
        const nSched = (data.v7.schedules ?? []).length;
        const nStops = (sheets.find((x) => x.name === "Room Stops")?.rows.length ?? 1) - 1;
        const nDaily = (sheets.find((x) => x.name === "Daily List")?.rows.length ?? 1) - 1;
        setMsg(`✓ ${name} downloaded — ${nSched} schedule${nSched === 1 ? "" : "s"}, ${nStops} room stop${nStops === 1 ? "" : "s"}, ${nDaily} row${nDaily === 1 ? "" : "s"} on the daily list, ${sheets.length} sheets.`);
        return;
      }
      const rows = kind === "data" ? dataExportRows(data, scope) : reimportRows(data, scope);
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = fitColumns(rows);
      XLSX.utils.book_append_sheet(wb, ws, "Rooms");
      const name = exportFilename(data, scope, kind);
      XLSX.writeFile(wb, name);
      setMsg(`✓ ${name} downloaded — ${selected.length} room${selected.length === 1 ? "" : "s"}.`);
    } catch (e) {
      setMsg("⚠ " + String((e as Error)?.message ?? e));
    }
  }

  return (
    <div className="pro-list spaces">
      <h3>What do you want to export?</h3>
      <p className="pnote">
        Pick as much or as little as you need — everything, one building, one floor,
        one department, or a single room.
      </p>
      <div className="pro-filters wrap">
        <label className="psel"><span>Building</span>
          <select value={building} onChange={(e) => { setBuilding(e.target.value); setFloor(""); setDepartment(""); setRoomId(""); }}>
            <option value="">All buildings</option>
            {opts((s) => s.building, () => true).map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="psel"><span>Floor</span>
          <select value={floor} onChange={(e) => { setFloor(e.target.value); setDepartment(""); setRoomId(""); }}>
            <option value="">All floors</option>
            {opts((s) => s.floor, inB).map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <label className="psel"><span>Department</span>
          <select value={department} onChange={(e) => { setDepartment(e.target.value); setRoomId(""); }}>
            <option value="">All departments</option>
            {opts((s) => s.department, inF).map((d) => <option key={d}>{d}</option>)}
          </select>
        </label>
        <label className="psel"><span>Room</span>
          <select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
            <option value="">All rooms in the selection</option>
            {spaces.filter(inD).slice(0, 800).map((sp) => (
              <option key={sp.id} value={sp.id}>
                {txt(sp.roomNumber) || "(no number)"} {txt(sp.roomName)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="pnote counts">
        Exporting: <b>{scopeLabel(data, scope)}</b> — {selected.length} room{selected.length === 1 ? "" : "s"},{" "}
        {Math.round(selected.reduce((a, s) => a + (Number(s.squareFeet) || 0), 0)).toLocaleString()} sq ft
      </p>

      <h3>Pick the format</h3>
      {/* Josh, 2026-12-18: "a finalized space report… room number, room name, room type, fixtures and square footage" */}
      <button className="upltile" onClick={() => { if (!selected.length) { setMsg("⚠ Nothing to report — this selection has no rooms."); return; } setMsg(""); setReport(true); }}>
        <b>🖨 Space report — print or PDF</b>
        <span>
          The finished room list for the selection above, ready to print or hand over: Room Number,
          Room Name, Room Type, Fixtures and Square Feet. Cleanable space only — rooms EVS does not
          clean are left off unless you tick the box on the report. Grouped by building and floor,
          with the totals for each floor and for the whole report.
        </span>
      </button>
      <button className="upltile" onClick={() => download("data")}>
        <b>📄 Data export — Excel</b>
        <span>
          The whole dataset, one row per room: Building, Floor, Department, Room Number,
          Room Name, Room Type, Floor Type, Fixtures, Square Feet, Priority. Everything
          Max Space knows about the selection — no totals, no summary pages.
        </span>
      </button>
      <button className="upltile" onClick={() => download("reimport")}>
        <b>🔁 Re-import file — Excel</b>
        <span>
          Columns in OpsMatrix's own import format. Upload it back through ⬆ Import (here or in
          another OpsMatrix) and every row lands on the right room — updated, never duplicated,
          and never overwriting a manager's newer edits.
        </span>
      </button>
      <button className="upltile" onClick={() => download("schedules")}>
        <b>🗓 Schedules export — Excel</b>
        <span>
          Everything another system needs to re-create your schedules, as raw rows. First the
          <b> Daily List</b>: every schedule a day at a time — Monday's rooms and tasks, then
          Tuesday's — with start and end times. Then five sheets: each schedule's shift hours,
          days and worker; every room stop in cleaning order; how long EACH task takes in each room;
          discharges and other schedule-level work; and the breaks. Made for handing to a
          client's facilities database or their digitization partner — no formatting, just data.
        </span>
      </button>
      {msg && <p className={msg.startsWith("⚠") ? "warntext" : "pnote keysaved"}>{msg}</p>}
      <p className="pnote">
        Task lists aren't columns in the re-import file — they follow the room type's rules in
        Scope wherever the file is imported. For a full same-device backup (plans, schedules,
        floor care and all), use Scope → Data backup.
      </p>

      <ClientValuesSection data={data} rules={rules} commit={commit} />

      <TemplatesSection data={data} commit={commit} />
      {report && <SpaceReportPreview data={data} rules={rules} scope={scope} onClose={() => setReport(false)} />}
    </div>
  );
}
