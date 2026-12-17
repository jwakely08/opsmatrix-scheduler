// Max Space — Explorer + Room List (hub edition, 2026-08-28).
// Josh's staging punch list moved the archive's Explorer/Table screens here so
// every room surface finally shows the data the calculations run on: floor
// type (the three real ones), fixtures, priority 1/2/3, cleanability — with
// duplicate/edit/delete on every row and NO scheduling controls (scheduling
// lives in Max Schedules, full stop). Writes go through classicStore on this
// separate document, so Classic's save effect can never clobber them.
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { usePlace, useRowStaysPut } from "./usePlace";
import { holdIds, holdOrder, type Held } from "./heldList";
import {
  syncSpaceMinutes, refreshScheduleCoverage, spaceIncomplete, spacePriority, deleteSpace, duplicateSpace,
  deleteBuilding, buildingFootprint, applyRoomPatch, fixtureChoices, notCleaned,
  FLOOR_TYPES, PRIORITIES, PRIORITY_NUM, PRIORITY_WORD,
  type ClassicData, type ClassicSpace, type Priority
} from "./classicStore";
import { loadRoutes, saveRoutes } from "./routes";
import {
  BUILDING_PRESETS, buildingArtMap, buildingArtUrl, setBuildingArt, fileToBuildingArt
} from "./buildingArt";
import {
  autoTasksFor, tasksAfterFloorChange, typeIdFromLabel, typeIdFromLabelStrict, requiredTasks, isCarpet,
  spaceCleanability, includedTasksFor, type Rules
} from "./rules";
import { hasGeneralClean, taskRounds } from "./rules";
import { useCan } from "./roleContext";
import { RoomTypeOptions } from "./RoomTypeOptions";
import { typeBreakdown } from "./bulkRoomType";
import { DeptSelect, FixtureOptions, FixtureSelect, LazySelect, VacuumDaysSelect } from "./fieldSelects";
import { notePick } from "./recentPicks";
import { whereOf, shapesKey, readWhereList, writeWhere, WHERE_LIST_KEY, type RoomWhere } from "./whereOnFloor";
import { cantListMerge } from "./listMerge";

const fmt = (n: number) => Math.round(n).toLocaleString();

export type SpacesView = "explorer" | "list" | "map" | "studio";

// ── shared helpers ──────────────────────────────────────────────────────────

interface ManagerNote { id: string; title?: string; body?: string; linkedSpaceId?: string; }

/** the room's own note + any manager notes linked to it (Max Notes) */
export function notesForSpace(data: ClassicData, sp: ClassicSpace): { own: string; linked: ManagerNote[] } {
  const own = String(sp.notes ?? "").trim();
  const linked = ((data.v7.notes as ManagerNote[] | undefined) ?? [])
    .filter((n) => n.linkedSpaceId && n.linkedSpaceId === sp.id);
  return { own, linked };
}

export function hasNote(data: ClassicData, sp: ClassicSpace): boolean {
  const n = notesForSpace(data, sp);
  return Boolean(n.own) || n.linked.length > 0;
}

/** the red "!" that marks a room or a schedule with a note on it */
export function NoteBang({ label }: { label?: string }) {
  return <span className="notebang" role="img" aria-label={label ?? "Has a note"}>!</span>;
}

/**
 * A note, wherever one is written (a room's, a schedule's): a red "!" while there is one, the box to
 * write it in, and ✕ Clear note (Josh, 2026-12-15: "add notes… with an ! red thing whenever there's
 * a note… and then the ability to clear the note").
 */
export function NoteBox({ label, value, onChange, onClear, placeholder, rows = 2, hint }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  onClear: () => void;
  placeholder?: string;
  rows?: number;
  hint?: string;
}) {
  const has = Boolean(value.trim());
  return (
    <div className={"notebox" + (has ? " has" : "")}>
      <div className="notehead">
        {has && <NoteBang />}
        <span>{label}</span>
        {has && <button type="button" className="pbtn small" onClick={onClear}>✕ Clear note</button>}
      </div>
      <textarea rows={rows} value={value} placeholder={placeholder} aria-label={label}
        onChange={(e) => onChange(e.target.value)} />
      {hint && <small>{hint}</small>}
    </div>
  );
}

/** "Hard floor — finished" is a mouthful in a table cell */
function shortFloor(v: string | undefined): string {
  const s = String(v ?? "");
  if (/finished$/i.test(s) && /—\s*finished/i.test(s)) return "Hard — finished";
  if (/unfinished/i.test(s)) return "Hard — unfinished";
  return s || "—";
}

export function PriorityChip({ p }: { p: Priority }) {
  return <span className={"priochip " + p.toLowerCase()} aria-label={PRIORITY_WORD[p]}>{PRIORITY_NUM[p]}</span>;
}

// ── the room editor (add + edit) ────────────────────────────────────────────
// Basic: room number, room name, room type, priority, fixtures, floor type.
// Metrics: square footage only — minutes are Max Schedules' business.
// Campus/building/floor are NOT editable on an existing room: the import (or
// the tree the room was created in) owns them. A brand-new room needs to be
// told where it lives, so the add flow shows those three — once.

export function RoomEditor({ data, rules, space, onClose, commit }: {
  data: ClassicData;
  rules: Rules;
  /** null = add a new room */
  space: ClassicSpace | null;
  onClose: () => void;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const isNew = !space;
  const [draft, setDraft] = useState<ClassicSpace>(() => space
    ? JSON.parse(JSON.stringify(space))
    : {
      id: "sp-" + Math.random().toString(36).slice(2, 9),
      roomNumber: "", roomName: "", building: "", floor: "", department: "",
      roomType: "", floorType: "", squareFeet: 0, fixtureCount: 0,
      spaceTasks: [], updatedAt: new Date().toISOString()
    });
  const [err, setErr] = useState("");

  const spaces = data.v7.spaces ?? [];
  const opts = (f: (sp: ClassicSpace) => unknown) =>
    [...new Set(spaces.map((sp) => String(f(sp) ?? "").trim()).filter(Boolean))].sort();

  const typeId = typeIdFromLabel(rules, draft.roomType ?? "");
  const clean = spaceCleanability(rules, draft);
  const req = Array.isArray(draft.spaceTasks) ? draft.spaceTasks : [];
  // tasks this type's General Clean already covers — never extras here
  const included = includedTasksFor(rules, typeId);
  const autoTasks = autoTasksFor(rules, typeId, draft.floorType);
  const linked = space ? notesForSpace(data, space).linked : [];

  const set = (patch: Partial<ClassicSpace>) => setDraft((d) => ({ ...d, ...patch }));
  const setType = (id: string) => {
    const rt = rules.roomTypes.find((x) => x.id === id);
    set({ roomType: rt?.label ?? "", spaceTasks: autoTasksFor(rules, id, draft.floorType) });
  };
  // a new floor swaps the floor's automatic tasks (carpet → hard: Vacuuming
  // out, Mopping in) — worked from the LATEST draft, so a task tapped a
  // moment earlier is never lost
  const setFloor = (floorType: string) => setDraft((d) => ({
    ...d, floorType,
    spaceTasks: tasksAfterFloorChange(rules, { ...d, spaceTasks: Array.isArray(d.spaceTasks) ? d.spaceTasks : [] }, floorType)
  }));

  const save = () => {
    if (!String(draft.roomNumber ?? "").trim() && !String(draft.roomName ?? "").trim()) {
      setErr("Give the room a number or a name first.");
      return;
    }
    commit((d) => {
      const list = d.v7.spaces ?? (d.v7.spaces = []);
      const at = list.findIndex((s) => s.id === draft.id);
      const next = { ...draft, squareFeet: Number(draft.squareFeet) || 0, fixtureCount: Number(draft.fixtureCount) || 0 };
      syncSpaceMinutes(next, rules);
      if (at >= 0) list[at] = { ...list[at], ...next };
      else list.push(next);
      // a schedule that has this room follows its new tasks (Josh, 2026-11-02: "the cleaning time should have changed")
      refreshScheduleCoverage(d, rules, [next.id]);
    });
    onClose();
  };

  return (
    <div className="pro-modalback" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pro-modal roomedit">
        <div className="pshead">
          <h2>{isNew ? "＋ Add a room" : `✏ ${draft.roomNumber || draft.roomName || "Room"}`}</h2>
          <button className="pbtn ghost" onClick={onClose}>✕</button>
        </div>

        {!isNew && (
          <p className="pnote">
            {[draft.building, draft.floor, draft.department].map((v) => String(v ?? "").trim()).filter(Boolean).join(" · ")
              || "No building/floor recorded"} — set by the import, edited there, not here.
          </p>
        )}

        {isNew && (
          <div className="prow">
            <label className="pfield">Building
              <input list="re-bldgs" value={String(draft.building ?? "")}
                onChange={(e) => set({ building: e.target.value })} />
              <datalist id="re-bldgs">{opts((s) => s.building).map((b) => <option key={b} value={b} />)}</datalist>
            </label>
            <label className="pfield">Floor
              <input list="re-floors" value={String(draft.floor ?? "")}
                onChange={(e) => set({ floor: e.target.value })} />
              <datalist id="re-floors">{opts((s) => s.floor).map((b) => <option key={b} value={b} />)}</datalist>
            </label>
            <label className="pfield">Department
              <DeptSelect value={draft.department} options={opts((s) => s.department)}
                onChange={(v) => set({ department: v })} />
            </label>
          </div>
        )}

        <div className="prow">
          <label className="pfield">Room number
            <input value={String(draft.roomNumber ?? "")} placeholder="e.g. 4E-102"
              onChange={(e) => { setErr(""); set({ roomNumber: e.target.value }); }} />
          </label>
          <label className="pfield">Room name
            <input value={String(draft.roomName ?? "")} placeholder="e.g. Med Room"
              onChange={(e) => { setErr(""); set({ roomName: e.target.value }); }} />
          </label>
        </div>

        <div className="prow">
          <label className="pfield grow">Room type
            <select value={typeId} onChange={(e) => setType(e.target.value)}>
              <option value="">— pick room type —</option>
              <RoomTypeOptions rules={rules} withFrequency />
            </select>
          </label>
          <label className="pfield">Floor type
            <select value={draft.floorType || ""} onChange={(e) => setFloor(e.target.value)}>
              <option value="">— pick floor type —</option>
              {FLOOR_TYPES.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
        </div>

        <div className="prow">
          <label className="pfield">Fixtures <small>sinks, toilets…</small>
            <FixtureSelect value={draft.fixtureCount} onChange={(n) => set({ fixtureCount: n ?? 0 })} />
          </label>
          <label className="pfield">Square feet
            <input type="number" min={0} value={Number(draft.squareFeet) || 0}
              onChange={(e) => set({ squareFeet: Number(e.target.value) || 0 })} />
          </label>
          {isCarpet(draft.floorType) && (
            <label className="pfield accent">Vacuum days/week
              <VacuumDaysSelect value={draft.vacuumDaysPerWeek} onChange={(n) => set({ vacuumDaysPerWeek: n })} />
            </label>
          )}
        </div>

        <div className="pfield"><span>Priority</span>
          <div className="prio">
            {PRIORITIES.map((p) => (
              <button key={p} className={"priobtn " + p.toLowerCase() + (spacePriority(draft) === p ? " on" : "")}
                onClick={() => set({ priority: p })}>{PRIORITY_WORD[p]}</button>
            ))}
          </div>
          <small>Prints on every schedule this room appears on, so the worker knows what cannot wait.</small>
        </div>

        <label className="pfield checkline">
          <input type="checkbox" checked={clean !== "Non-cleanable"}
            onChange={(e) => set({ cleanability: e.target.checked ? "Cleanable" : "Non-cleanable" })} />
          <span>Cleanable — counts toward EVS workload{clean === "Needs review" ? " (needs review until the room type is set)" : ""}</span>
        </label>

        <NoteBox label="Note" value={String(draft.notes ?? "")} placeholder="keys, access, isolation, something to fix…"
          hint="Shows as a red ! on the map and in the Room List, and while scheduling."
          onChange={(v) => set({ notes: v })} onClear={() => set({ notes: "" })} />
        {linked.length > 0 && (
          <p className="pnote">📝 Manager notes linked to this room: {linked.map((n) => n.title || (n.body ?? "").slice(0, 40)).join(" · ")}</p>
        )}


        <div className="pfield"><span>Tasks this room needs {hasGeneralClean(rules, draft) ? "(General Clean is always included)" : "(this type has no General Clean — its tasks make up its time)"}</span>
          <div className="ptasks">
            {hasGeneralClean(rules, draft) && <span className="ptask locked">General Clean</span>}
            {rules.tasks.filter((t) => t.addable).map((t) => {
              const on = req.includes(t.id);
              const auto = autoTasks.includes(t.id);
              if (included.includes(t.id)) {
                return on ? (
                  <button key={t.id} className="ptask warn"
                    onClick={() => set({ spaceTasks: req.filter((x) => x !== t.id) })}>
                    ⚠ {t.label} is in General Clean — tap to remove
                  </button>
                ) : <span key={t.id} className="ptask incl">{t.label} ✓ in General Clean</span>;
              }
              return (
                <button key={t.id} className={"ptask" + (on ? " on" : "")}
                  onClick={() => set({ spaceTasks: on ? req.filter((x) => x !== t.id) : [...req, t.id] })}>
                  {t.floorCare ? "🧽 " : ""}{t.label}{taskRounds(t).length ? " ↻" : ""}{auto ? " •" : ""}
                </button>
              );
            })}
          </div>
          <small>• = automatic for this room type or floor type. ↻ = done on a round (start of shift, a set time or end of day) instead of with the room's clean. Who does each task is decided in Max Schedules.</small>
        </div>

        {err && <p className="warntext">⚠ {err}</p>}
        <div className="prow endrow">
          <button className="pbtn primary" onClick={save}>{isNew ? "Add room" : "Save"}</button>
          <button className="pbtn" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

// ── the room table (shared by Room List and Explorer's room level) ─────────
// EVERY FIELD IS EDITED RIGHT IN THE ROW (Josh, 2026-12-09: "in the list views I want all fields
// editable … fixtures, room type, all drop-down selections instead of typing values in"). What can
// be picked is a drop-down; only the number, the name and the measured square feet are typed, and
// they save on Enter or on leaving the box. ✏ still opens the full editor (tasks, notes).

type SortField = "roomNumber" | "roomName" | "department" | "roomType" | "floorType" | "fixtureCount" | "squareFeet" | "priority" | "where";

/** how many neighbours a row names before "+N more" */
const NEXT_TO_SHOWN = 8;

/**
 * 📍 Where a room is, in a cell (whereOnFloor.ts): its map square, then the rooms it shares a wall
 * with — the ones of its OWN room type first and in bold (the next piece of a corridor is the
 * thing being looked for). The whole list is in the cell's label for anything that reads the page.
 */
function WhereCell({ sp, where, byId, open, onOpen }: {
  sp: ClassicSpace; where: RoomWhere | undefined; byId: Map<string, ClassicSpace>; open: boolean; onOpen: () => void;
}) {
  if (!where) return <td className="c-where"><em className="dim">not on a map</em></td>;
  const word = (r: ClassicSpace) => String(r.roomNumber ?? "").trim() || String(r.roomName ?? "").trim() || "(no number)";
  const mine = String(sp.roomType ?? "").trim().toLowerCase();
  const near = where.nextTo.map((id) => byId.get(id)).filter((r): r is ClassicSpace => Boolean(r));
  const same = near.filter((r) => mine && String(r.roomType ?? "").trim().toLowerCase() === mine);
  const rest = near.filter((r) => !same.includes(r));
  const all = [...same, ...rest];
  const shown = open ? all : all.slice(0, NEXT_TO_SHOWN);
  const said = `Map square ${where.square}. ` + (all.length
    ? `Next to: ${all.map((r) => word(r) + (same.includes(r) ? ` (${String(r.roomType)})` : "")).join(", ")}.` : "Next to no other room.");
  return (
    <td className="c-where" aria-label={said}>
      <b className="wheresq">{where.square}</b>
      <span className="wherenear">
        {all.length ? "next to " : "next to no other room"}
        {shown.map((r, i) => (
          <React.Fragment key={r.id}>{i > 0 && ", "}{same.includes(r) ? <b>{word(r)}</b> : word(r)}</React.Fragment>
        ))}
        {all.length > shown.length && (
          <> <button className="plink" onClick={onOpen} aria-label={`Show all ${all.length} rooms next to it`}>+{all.length - shown.length} more</button></>
        )}
      </span>
    </td>
  );
}

/** rows drawn at a time — a hospital has thousands of rooms, and an iPad should not carry them all at once */
const ROWS_AT_A_TIME = 200;

/** a typed cell: it keeps what is being typed to itself, and saves on Enter or on leaving the box */
function CellText({ value, onCommit, label, placeholder, numeric }: {
  value: string;
  onCommit: (v: string) => void;
  label: string;
  placeholder?: string;
  numeric?: boolean;
}) {
  const [text, setText] = useState<string | null>(null); // null = not being edited
  const cancel = useRef(false);
  return (
    <input className={"cellin" + (numeric ? " num" : "")} aria-label={label} placeholder={placeholder}
      inputMode={numeric ? "decimal" : undefined} enterKeyHint="done" autoCapitalize="off" autoCorrect="off"
      value={text ?? value}
      onFocus={(e) => { setText(value); if (numeric) e.currentTarget.select(); }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        const v = (text ?? value).trim();
        if (!cancel.current && text !== null && v !== value.trim()) onCommit(v);
        cancel.current = false;
        setText(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") { cancel.current = true; e.currentTarget.blur(); }
      }} />
  );
}

/** ⧉ the Room List's merge: which rows are ticked (the first one is the room that stays) */
interface MergePick {
  ids: string[];
  toggle: (sp: ClassicSpace) => void;
  /** ticked rooms the last try found not touching the others */
  apart: Set<string>;
}

function RoomTable({ data, rules, rows, listKey, showDept, commit, onEdit, where, pick }: {
  data: ClassicData;
  rules: Rules;
  rows: ClassicSpace[];
  /** WHAT THE PERSON ASKED FOR (the filters, the search, the folder): while it is the same, the list stays put */
  listKey: string;
  showDept: boolean;
  /** 📍 each room's map square and neighbours — given, the table shows a "Where" column */
  where?: Map<string, RoomWhere> | null;
  /** ⧉ merging from the list — given, the table shows a tick box at the start of every row */
  pick?: MergePick | null;
  commit: (mut: (d: ClassicData) => void) => void;
  onEdit: (sp: ClassicSpace) => void;
}) {
  const [sortF, setSortF] = usePlace<SortField>("listSortBy", "roomNumber");
  const [sortD, setSortD] = usePlace<1 | -1>("listSortDir", 1, (d) => d === 1 || d === -1);
  const [showing, setShowing] = usePlace<number>("listShowing", ROWS_AT_A_TIME, (n) => n >= ROWS_AT_A_TIME);
  const mayDelete = useCan("delete-spaces"); // deleting rooms is the admin's (accountRole.ts)
  const mayEdit = useCan("rooms");           // a view-only login reads the list, changes nothing
  const [nearOpen, setNearOpen] = useState<Set<string>>(new Set());
  const allById = useMemo(() => new Map((data.v7.spaces ?? []).map((s) => [s.id, s] as const)), [data.v7.spaces]);

  // The ORDER is worked out when the person asks for another list or another sort — not on every
  // edit, so a row does not jump away from under the finger the moment its name or type is changed;
  // and not when a room is added or taken away (on this tablet or the other one): the rows that are
  // there keep their places, and a new room slots in where the sort puts it (heldList.ts).
  const idsKey = rows.map((r) => r.id).join("|");
  const question = listKey + "|" + sortF + "|" + sortD;
  const orderHeld = useRef<{ question: string; order: string[] } | null>(null);
  const order = useMemo(() => {
    const val = (sp: ClassicSpace): string | number => {
      if (sortF === "priority") return PRIORITIES.indexOf(spacePriority(sp));
      if (sortF === "where") return where?.get(sp.id)?.order ?? Number.MAX_SAFE_INTEGER;
      if (sortF === "fixtureCount" || sortF === "squareFeet") return Number(sp[sortF]) || 0;
      return String(sp[sortF] ?? "");
    };
    const fresh = [...rows].sort((a, b) => {
      const av = val(a), bv = val(b);
      if (typeof av === "number" && typeof bv === "number") return (av - bv) * sortD;
      return String(av).localeCompare(String(bv), undefined, { numeric: true }) * sortD;
    }).map((r) => r.id);
    const was = orderHeld.current;
    const next = holdOrder(was && was.question === question ? was.order : null, fresh);
    orderHeld.current = { question, order: next };
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey, question]);
  // another list or another order starts at the top again — but not the list the page opened with,
  // and NOT a list that only gained or lost a room (2026-12-17: that cut a list the person was far
  // down back to its first rows, and took the row they were typing in with it)
  const listSeen = useRef("");
  useEffect(() => {
    if (listSeen.current && listSeen.current !== question) setShowing(ROWS_AT_A_TIME);
    listSeen.current = question;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question]);
  // rows that come or go ABOVE the one being worked on do not push it up or down the screen
  const wrapRef = useRef<HTMLDivElement>(null);
  useRowStaysPut(wrapRef, ".pro-list", question);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const sorted = order.map((id) => byId.get(id)).filter((r): r is ClassicSpace => Boolean(r));
  const page = sorted.slice(0, showing);

  const deptOptions = useMemo(
    () => [...new Set((data.v7.spaces ?? []).map((s) => String(s.department ?? "").trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
    [data.v7.spaces]);

  const th = (f: SortField, label: string, cls = "") => (
    <th className={cls + " sortable"} onClick={() => {
      if (sortF === f) setSortD((d) => (d === 1 ? -1 : 1));
      else { setSortF(f); setSortD(1); }
    }}>{label}{sortF === f ? (sortD === 1 ? " ↑" : " ↓") : ""}</th>
  );

  const act = (sp: ClassicSpace, mut: (d: ClassicData) => void) => commit(mut);
  const patch = (sp: ClassicSpace, p: Partial<ClassicSpace>) => commit((d) => { applyRoomPatch(d, rules, sp.id, p); });
  // ! a room's note, read and written right under its row (Josh, 2026-12-15)
  const [noteOpen, setNoteOpen] = useState<string | null>(null);
  const [noteText, setNoteText] = useState("");
  const openNote = (sp: ClassicSpace) => {
    if (noteOpen === sp.id) { setNoteOpen(null); return; }
    setNoteText(String(sp.notes ?? "")); setNoteOpen(sp.id);
  };
  const cols = (showDept ? 10 : 9) + (where ? 1 : 0) + (pick ? 1 : 0);

  return (
    <>
      <div className="wi-tablewrap" ref={wrapRef}>
        <table className={"wi-table rooms" + (mayEdit ? " editable" : "")}>
          <thead>
            <tr>
              {pick && <th className="c-pick">Merge</th>}
              {th("roomNumber", "Room")}
              {th("roomName", "Name")}
              {where && th("where", "Where")}
              {showDept && th("department", "Department")}
              {th("roomType", "Room type")}
              {th("floorType", "Floor type")}
              {th("fixtureCount", "Fixtures", "num")}
              {th("squareFeet", "Sq ft", "num")}
              {th("priority", "Priority")}
              <th>Cleanable</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {page.map((sp) => {
              const issues = spaceIncomplete(sp, rules);
              const clean = spaceCleanability(rules, sp);
              const typeId = typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) ?? "";
              const typeShown = typeId ? (rules.roomTypes.find((rt) => rt.id === typeId)?.label ?? String(sp.roomType))
                : String(sp.roomType ?? "").trim() ? String(sp.roomType) + " (?)" : "— pick room type —";
              const fixtures = Math.round(Number(sp.fixtureCount) || 0);
              const floorMissing = !sp.floorType && issues.includes("floor type");
              const noted = hasNote(data, sp);
              const note = noted && (
                <button type="button" className="notebtn" aria-expanded={noteOpen === sp.id}
                  aria-label={`${String(sp.roomNumber ?? "").trim() || "This room"} has a note — tap to read it`}
                  onClick={() => openNote(sp)}><NoteBang /></button>
              );
              const at = pick ? pick.ids.indexOf(sp.id) : -1;
              const noPick = pick ? cantListMerge(sp) : "";
              const word = String(sp.roomNumber ?? "").trim() || String(sp.roomName ?? "").trim() || "this room";
              return (
                <React.Fragment key={sp.id}>
                <tr data-room={sp.id} className={(issues.length ? "warn" : "") + (at >= 0 ? " picked" : "") + (pick?.apart.has(sp.id) ? " apart" : "") + (noted ? " noted" : "")}>
                  {pick && (
                    <td className="c-pick">
                      {noPick ? <em className="dim" aria-label={`${word} can't be merged from the list: ${noPick}`}>no map</em> : (
                        <label>
                          <input type="checkbox" checked={at >= 0} onChange={() => pick.toggle(sp)}
                            aria-label={at === 0 ? `${word} stays — untick to start over` : at > 0 ? `${word} will be added — untick to leave it out`
                              : pick.ids.length ? `Add ${word} to the merge` : `${word} is the room that stays`} />
                          {at === 0 && <b className="staytag">stays</b>}
                          {at > 0 && <span className="addtag">add</span>}
                        </label>
                      )}
                    </td>
                  )}
                  {mayEdit ? (
                    <>
                      <td className="c-num"><span className="cellrow">
                        <CellText label="Room number" placeholder="number" value={String(sp.roomNumber ?? "")}
                          onCommit={(v) => patch(sp, { roomNumber: v })} />{note}
                      </span></td>
                      <td className="c-name"><CellText label="Room name" placeholder="name" value={String(sp.roomName ?? "")}
                        onCommit={(v) => patch(sp, { roomName: v })} /></td>
                      {where && <WhereCell sp={sp} where={where.get(sp.id)} byId={allById} open={nearOpen.has(sp.id)}
                        onOpen={() => setNearOpen((s) => new Set(s).add(sp.id))} />}
                      {showDept && (
                        <td className="c-dept"><DeptSelect lazy value={sp.department} options={deptOptions}
                          onChange={(v) => patch(sp, { department: v })} /></td>
                      )}
                      <td className="c-type">
                        <LazySelect label="Room type" value={typeId} shown={typeShown}
                          className={typeId ? "" : "miss"}
                          onChange={(v) => {
                            if (v === typeId) return;
                            patch(sp, { roomType: rules.roomTypes.find((rt) => rt.id === v)?.label ?? "" });
                          }}>
                          {() => (<>
                            <option value="">{typeId ? "— no room type —" : typeShown}</option>
                            <RoomTypeOptions rules={rules} />
                          </>)}
                        </LazySelect>
                      </td>
                      <td className="c-floor">
                        <select aria-label="Floor type" className={floorMissing ? "miss" : ""} value={String(sp.floorType ?? "")}
                          onChange={(e) => patch(sp, { floorType: e.target.value })}>
                          <option value="">— pick —</option>
                          {FLOOR_TYPES.map((f) => <option key={f} value={f}>{shortFloor(f)}</option>)}
                          {sp.floorType && !FLOOR_TYPES.includes(String(sp.floorType)) &&
                            <option value={String(sp.floorType)}>{String(sp.floorType)}</option>}
                        </select>
                      </td>
                      <td className="c-fix">
                        <LazySelect label="Fixtures" value={String(fixtures)} shown={String(fixtures)}
                          onChange={(v) => { notePick("fixtures", v); patch(sp, { fixtureCount: Number(v) || 0 }); }}>
                          {() => <FixtureOptions value={fixtures} />}
                        </LazySelect>
                      </td>
                      <td className="c-sq"><CellText numeric label="Square feet" value={String(Number(sp.squareFeet) || 0)}
                        onCommit={(v) => {
                          const n = Number(v.replace(/,/g, ""));
                          if (Number.isFinite(n) && n >= 0) patch(sp, { squareFeet: n });
                        }} /></td>
                      <td className="c-pri">
                        <select aria-label="Priority" value={spacePriority(sp)}
                          onChange={(e) => patch(sp, { priority: e.target.value as Priority })}>
                          {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_WORD[p].replace(" priority", "").replace(" — ", " · ")}</option>)}
                        </select>
                      </td>
                    </>
                  ) : (
                    <>
                      <td><b>{String(sp.roomNumber ?? "") || "—"}</b>{note}</td>
                      <td>{String(sp.roomName ?? "") || <em className="dim">—</em>}</td>
                      {where && <WhereCell sp={sp} where={where.get(sp.id)} byId={allById} open={nearOpen.has(sp.id)}
                        onOpen={() => setNearOpen((s) => new Set(s).add(sp.id))} />}
                      {showDept && <td>{String(sp.department ?? "") || <em className="dim">—</em>}</td>}
                      <td>{String(sp.roomType ?? "") || <em className="dim">—</em>}</td>
                      <td className={floorMissing ? "misscell" : ""}>{shortFloor(sp.floorType)}</td>
                      <td className="num">{fixtures}</td>
                      <td className="num">{fmt(Number(sp.squareFeet) || 0)}</td>
                      <td><PriorityChip p={spacePriority(sp)} /></td>
                    </>
                  )}
                  <td className="cleancell">
                    <input type="checkbox" checked={clean !== "Non-cleanable"} disabled={!mayEdit}
                      aria-label={"Cleanable" + (clean === "Needs review" ? " — needs review until the room type is set" : "")}
                      onChange={(e) => patch(sp, { cleanability: e.target.checked ? "Cleanable" : "Non-cleanable" })} />
                  </td>
                  <td className="rowacts">
                    {mayEdit && <button className={"pbtn small" + (noteOpen === sp.id ? " primary" : "")} aria-expanded={noteOpen === sp.id}
                      aria-label={noted ? "Read, change or clear this room's note" : "Add a note to this room"} onClick={() => openNote(sp)}>📝</button>}
                    {mayEdit && <button className="pbtn small" aria-label="Open the full editor — tasks and notes" onClick={() => onEdit(sp)}>✏</button>}
                    {mayEdit && <button className="pbtn small" aria-label="Duplicate this room" onClick={() => act(sp, (d) => { duplicateSpace(d, sp.id); })}>⧉</button>}
                    {mayDelete && (
                      <button className="pbtn small danger" aria-label="Delete this room" onClick={() => {
                        if (confirm(`Delete ${sp.roomNumber || sp.roomName || "this room"}? It comes off every schedule too.`)) {
                          act(sp, (d) => deleteSpace(d, sp.id));
                        }
                      }}>✕</button>
                    )}
                  </td>
                </tr>
                {noteOpen === sp.id && (() => {
                  const n = notesForSpace(data, sp);
                  const saved = n.own;
                  return (
                    <tr className="noterow">
                      <td colSpan={cols}>
                        {mayEdit ? (
                          <div className="noteedit">
                            <NoteBox label={`Note for ${word === "this room" ? word : "Room " + word}`} value={noteText}
                              placeholder="keys, access, isolation, something to fix…"
                              onChange={setNoteText}
                              onClear={() => { setNoteText(""); if (saved) patch(sp, { notes: "" }); }} />
                            <span className="noteacts">
                              <button className="pbtn small primary" disabled={noteText.trim() === saved}
                                onClick={() => patch(sp, { notes: noteText.trim() })}>
                                {noteText.trim() === saved ? (saved ? "✓ Saved" : "Save note") : "Save note"}
                              </button>
                              <button className="pbtn small" onClick={() => setNoteOpen(null)}>Close</button>
                            </span>
                          </div>
                        ) : saved && <p className="noteread"><NoteBang /> {saved}</p>}
                        {n.linked.map((m) => (
                          <p key={m.id} className="noteread linked"><NoteBang /> {m.title || ""}{m.title && m.body ? " — " : ""}{m.body ?? ""} <em className="dim">(from Max Notes — cleared there)</em></p>
                        ))}
                      </td>
                    </tr>
                  );
                })()}
                </React.Fragment>
              );
            })}
            {!sorted.length && <tr><td colSpan={cols}><p className="pnote">No rooms match.</p></td></tr>}
          </tbody>
        </table>
      </div>
      {sorted.length > page.length && (
        <div className="morerows">
          <span>Showing the first {fmt(page.length)} of {fmt(sorted.length)} rooms.</span>
          <button className="pbtn small" onClick={() => setShowing(showing + ROWS_AT_A_TIME)}>Show {Math.min(ROWS_AT_A_TIME, sorted.length - page.length)} more</button>
          <button className="pbtn small" onClick={() => setShowing(sorted.length)}>Show all</button>
        </div>
      )}
    </>
  );
}

// ── Room List: every room, filterable, sortable ─────────────────────────────

/** the filter choice "this field is empty" */
const NOT_SET = "\u0000none";
const NO_FILTERS = { building: "", floor: "", dept: "", rtype: "", ftype: "", pri: "", show: "", task: "" };
export type RoomListFilters = typeof NO_FILTERS;

/** does this room pass the Room List's filters? (the search box is separate) */
export function roomMatchesFilters(sp: ClassicSpace, f: RoomListFilters, rules: Rules): boolean {
  const is = (v: unknown, want: string) => (want === NOT_SET ? !String(v ?? "").trim() : String(v ?? "").trim() === want);
  if (f.building && !is(sp.building, f.building)) return false;
  if (f.floor && !is(sp.floor, f.floor)) return false;
  if (f.dept && !is(sp.department, f.dept)) return false;
  if (f.rtype && !is(sp.roomType, f.rtype)) {
    // the same type under an older wording still counts
    const want = f.rtype === NOT_SET ? null : typeIdFromLabelStrict(rules, f.rtype);
    if (!want || typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) !== want) return false;
  }
  if (f.ftype && !is(sp.floorType, f.ftype)) return false;
  if (f.pri && spacePriority(sp) !== f.pri) return false;
  if (f.task && !requiredTasks(rules, sp).includes(f.task)) return false;
  if (f.show === "noted" && !String(sp.notes ?? "").trim()) return false;
  if (f.show === "attention" && !spaceIncomplete(sp, rules).length) return false;
  if (f.show === "complete" && spaceIncomplete(sp, rules).length) return false;
  if (f.show === "notcleaned" && !notCleaned(rules, sp)) return false;
  if (f.show === "cleaned" && notCleaned(rules, sp)) return false;
  return true;
}

/** ⧉ what the Room List needs to merge rooms — the hub does the saving (MapsApp `mergeListNow`) */
export interface ListMergeTools {
  /** merge `otherIds` into `keepId`; refused (the rooms don't touch on the map) → nothing changed */
  run: (keepId: string, otherIds: string[]) => { ok: boolean; text: string; apart?: string[] };
  /** take the last list merge back — null when there is nothing to take back */
  undo: (() => { ok: boolean; text: string }) | null;
}

/** ⇄ Change room type — the Room List's mass change (bulkRoomType.ts): every listed room takes one type */
export interface ListRetypeTools {
  run: (ids: string[], typeId: string) => { ok: boolean; text: string };
  /** put the last mass change back — null when there is none, or something has changed since */
  undo: (() => { ok: boolean; text: string }) | null;
}

export function RoomListView({ data, rules, commit, onEdit, preset, onPresetTaken, merge, retype }: {
  data: ClassicData;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
  onEdit: (sp: ClassicSpace) => void;
  /** filters handed over by the Map View's "☰ List these rooms" */
  preset?: Partial<RoomListFilters> | null;
  onPresetTaken?: () => void;
  /** ⧉ Merge rooms — given only to a login that may merge */
  merge?: ListMergeTools | null;
  /** ⇄ Change room type — given only to a login that may edit rooms */
  retype?: ListRetypeTools | null;
}) {
  const spaces = data.v7.spaces ?? [];
  // WHERE THE PERSON WAS (place.ts): the filters, the search, the sort and how far down the list
  // had been opened are still there after the page starts over. A list asked for from the Map View
  // ("☰ List these rooms") is its own question and starts from that.
  const [f, setF] = usePlace<RoomListFilters>("listFilters", () => ({ ...NO_FILTERS, ...(preset ?? {}) }),
    (v) => !preset && Object.keys(NO_FILTERS).every((k) => typeof (v as Record<string, unknown>)[k] === "string"));
  // ⇄ Change room type (Josh, 2026-12-15: "on first floor, change all exam rooms to Exam Room 5X, and
  // then do it again for a different room type"): filter the list to the rooms wanted, pick the type,
  // and every listed room takes it — one save, one Undo
  const [retypeOn, setRetypeOn] = useState(false);
  const [toType, setToType] = useState("");
  const [retypeSaid, setRetypeSaid] = useState<{ ok: boolean; text: string } | null>(null);
  // the list (filters + search) as it was when the last change was made: until it changes, the bar
  // says what happened and how to do the next room type, instead of offering the same rooms again
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const stopRetype = () => { setRetypeOn(false); setToType(""); setRetypeSaid(null); setDoneKey(null); };
  // The box shows each letter at once; the LIST follows a beat behind (useDeferredValue), so fast
  // typing redraws the rows once for the whole word instead of once per letter.
  const [qNow, setQ] = usePlace<string>("listSearch", "", () => !preset);
  const q = useDeferredValue(qNow);
  const mayEdit = useCan("rooms");
  // ⧉ Merge rooms (Josh, 2026-12-15): tick the room that stays, then each room to add to it — the
  // ticks are kept while the filters and the search change, so pieces can be found one search at a
  // time. Only rooms that touch on the floor map merge here (listMerge.ts); the rest are named.
  const [mergeOn, setMergeOn] = useState(false);
  const [ticked, setTicked] = useState<string[]>([]);
  const [mergeSaid, setMergeSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [apart, setApart] = useState<Set<string>>(new Set());
  const stopMerge = () => { setMergeOn(false); setTicked([]); setMergeSaid(null); setApart(new Set()); };
  useEffect(() => {
    if (!preset) return;
    // the list that was asked for is now the one remembered
    setF({ ...NO_FILTERS, ...preset }); setQ("");
    onPresetTaken?.();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 📍 Where (whereOnFloor.ts): each room's map square and the rooms next to it — worked out from
  // the shapes, and again only when a shape changes
  const [showWhere, setShowWhere] = useState(readWhereList);
  const whereKey = showWhere ? shapesKey(spaces, data.plans) : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const where = useMemo(() => (showWhere ? whereOf(spaces, data.plans).rooms : null), [whereKey]);

  const opts = (get: (sp: ClassicSpace) => unknown, pred?: (sp: ClassicSpace) => boolean) =>
    [...new Set(spaces.filter(pred ?? (() => true)).map((sp) => String(get(sp) ?? "").trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const anyBlank = (get: (sp: ClassicSpace) => unknown) => spaces.some((sp) => !String(get(sp) ?? "").trim());

  // WHICH rooms are listed is worked out when a filter (or the search) changes — not on every
  // edit: a room being fixed stays in front of you until you change the filter, even once it no
  // longer matches (filter "Needs attention", pick the floor type, and the row is still there for
  // its fixtures). A room added or taken away — here or on the other tablet — is not a new question
  // either: the list keeps its rooms, loses the ones that are gone, gains the new one (heldList.ts).
  const fKey = JSON.stringify(f);
  const listKey = fKey + "|" + q;
  const allIds = useMemo(() => spaces.map((sp) => sp.id).join("|"), [spaces]);
  const held = useRef<Held | null>(null);
  const ids = useMemo(() => {
    const ql = q.toLowerCase();
    held.current = holdIds(held.current, listKey, spaces, (sp) => {
      if (!roomMatchesFilters(sp, f, rules)) return false;
      return !ql || `${sp.roomNumber} ${sp.roomName} ${sp.department} ${sp.roomType}`.toLowerCase().includes(ql);
    });
    return held.current.ids;
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [listKey, allIds]);
  const byId = new Map(spaces.map((sp) => [sp.id, sp]));
  const rows = ids.map((id) => byId.get(id)).filter((sp): sp is ClassicSpace => Boolean(sp));
  const sqft = rows.reduce((a, sp) => a + (Number(sp.squareFeet) || 0), 0);
  // a new list is a new question: the last change's message goes (↶ Undo stays while it can)
  useEffect(() => {
    if (doneKey !== null && doneKey !== listKey) { setDoneKey(null); setRetypeSaid(null); }
  }, [listKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = (label: string, key: keyof RoomListFilters, values: string[], blank = false) => (
    <label className="psel">
      <span>{label}</span>
      <select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <option value="">All</option>
        {values.map((v) => <option key={v} value={v}>{v}</option>)}
        {f[key] && f[key] !== NOT_SET && !values.includes(f[key]) && <option value={f[key]}>{f[key]}</option>}
        {blank && <option value={NOT_SET}>(not set)</option>}
      </select>
    </label>
  );

  const anyF = Object.values(f).some(Boolean) || qNow;

  return (
    <div className="pro-list spaces">
      <div className="pro-filters wrap">
        {sel("Building", "building", opts((s) => s.building))}
        {sel("Floor", "floor", opts((s) => s.floor, (s) => !f.building || String(s.building ?? "").trim() === f.building))}
        {sel("Department", "dept", opts((s) => s.department, (s) => !f.building || String(s.building ?? "").trim() === f.building), anyBlank((s) => s.department))}
        {sel("Room type", "rtype", opts((s) => s.roomType), anyBlank((s) => s.roomType))}
        {sel("Floor type", "ftype", [...FLOOR_TYPES], anyBlank((s) => s.floorType))}
        <label className="psel"><span>Priority</span>
          <select value={f.pri} onChange={(e) => setF({ ...f, pri: e.target.value })}>
            <option value="">All</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_WORD[p]}</option>)}
          </select>
        </label>
        <label className="psel"><span>Task</span>
          <select value={f.task} onChange={(e) => setF({ ...f, task: e.target.value })}>
            <option value="">All</option>
            {rules.tasks.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <label className="psel"><span>Show</span>
          <select value={f.show} onChange={(e) => setF({ ...f, show: e.target.value })}>
            <option value="">All rooms</option>
            <option value="attention">Needs attention</option>
            <option value="complete">Room data complete</option>
            <option value="cleaned">Cleaned by EVS</option>
            <option value="notcleaned">Not cleaned by EVS</option>
            <option value="noted">! Has a note</option>
          </select>
        </label>
        {anyF && <button className="pbtn small" onClick={() => { setF(NO_FILTERS); setQ(""); }}>Clear</button>}
      </div>
      {/* the search gets its own full row — big enough to see what you type */}
      <input className="wi-search wide" placeholder="🔎 Search rooms — number, name, department or type…"
        value={qNow} onChange={(e) => setQ(e.target.value)} />
      <p className="pnote counts">
        {fmt(rows.length)} of {fmt(spaces.length)} rooms · {fmt(sqft)} ft²
        {mayEdit ? " — change anything right in its row; it saves as you go." : ""}
        {" "}
        <button className={"pbtn small" + (showWhere ? " primary" : "")} aria-pressed={showWhere}
          aria-label="Show where each room is: its map square and the rooms next to it"
          onClick={() => { writeWhere(WHERE_LIST_KEY, !showWhere); setShowWhere(!showWhere); }}>
          📍 Where — {showWhere ? "on" : "off"}
        </button>
        {merge && (
          <>
            {" "}
            <button className={"pbtn small" + (mergeOn ? " primary" : "")} aria-pressed={mergeOn}
              aria-label="Merge rooms from this list: tick the room that stays, then each room to add to it"
              onClick={() => { if (mergeOn) stopMerge(); else { stopRetype(); setMergeOn(true); } }}>
              ⧉ Merge rooms
            </button>
          </>
        )}
        {retype && (
          <>
            {" "}
            <button className={"pbtn small" + (retypeOn ? " primary" : "")} aria-pressed={retypeOn}
              aria-label="Change the room type of every room in this list at once"
              onClick={() => { if (retypeOn) stopRetype(); else { stopMerge(); setRetypeOn(true); } }}>
              ⇄ Change room type
            </button>
          </>
        )}
      </p>
      {retype && retypeOn && (() => {
        const n = rows.length;
        const mix = typeBreakdown(rows);
        const to = rules.roomTypes.find((rt) => rt.id === toType);
        const justDone = doneKey === listKey;
        const ready = Boolean(anyF) && n > 0 && !justDone;
        return (
          <div className="listmerge listretype" role="group" aria-label="Change room type">
            {retypeSaid && <em className={retypeSaid.ok ? "mergeok" : "mergewarn"}>{retypeSaid.ok ? "✓ " : "⚠ "}{retypeSaid.text}</em>}
            {!anyF && (
              <span>
                ⇄ Every room is listed right now. First list only the rooms you want with the filters above — for example{" "}
                <b>Floor</b> 1 and <b>Room type</b> Exam Room. Then pick their new room type here.
              </span>
            )}
            {Boolean(anyF) && !n && <span>⇄ No rooms are listed. Change the filters above.</span>}
            {justDone && (
              <span>
                ⇄ To change another room type, pick it in the <b>Room type</b> filter above (or another floor) — the list
                changes, and you can do it again here.
              </span>
            )}
            {ready && (
              <span>
                ⇄ Change the room type of <b>all {fmt(n)} room{n === 1 ? "" : "s"} in this list</b> — now:{" "}
                {mix.slice(0, 4).map((m) => `${fmt(m.count)} ${m.label}`).join(" · ")}{mix.length > 4 ? ` · and ${mix.length - 4} more types` : ""}.
                {mix.length > 1 && <b className="mergewarn"> ⚠ More than one room type is listed — add the Room type filter above if you only want one of them.</b>}
              </span>
            )}
            {ready && (
              <label className="psel">
                <span>Change them to</span>
                <select aria-label="New room type for the listed rooms" value={toType}
                  onChange={(e) => { setToType(e.target.value); setRetypeSaid(null); }}>
                  <option value="">— pick the new room type —</option>
                  <RoomTypeOptions rules={rules} withFrequency />
                </select>
              </label>
            )}
            {ready && to && (
              <button className="pbtn small primary" onClick={() => {
                const res = retype.run(rows.map((sp) => sp.id), to.id);
                setRetypeSaid(res);
                if (res.ok) { setToType(""); setDoneKey(listKey); }
              }}>
                ✓ Change {fmt(n)} room{n === 1 ? "" : "s"} to {to.label}
              </button>
            )}
            {retype.undo && (
              <button className="pbtn small" onClick={() => { setRetypeSaid(retype.undo!()); setDoneKey(null); }}>↶ Undo the last change</button>
            )}
            <button className="pbtn small" onClick={stopRetype}>Done</button>
          </div>
        );
      })()}
      {merge && mergeOn && (() => {
        const all = new Map(spaces.map((sp) => [sp.id, sp]));
        const picked = ticked.map((id) => all.get(id)).filter((sp): sp is ClassicSpace => Boolean(sp));
        const word = (sp: ClassicSpace) => String(sp.roomNumber ?? "").trim() || String(sp.roomName ?? "").trim() || "(no number)";
        const keep = picked[0], adds = picked.slice(1);
        const total = picked.reduce((a, sp) => a + (Number(sp.squareFeet) || 0), 0);
        return (
          <div className="listmerge" role="group" aria-label="Merge rooms">
            {mergeSaid && <em className={mergeSaid.ok ? "mergeok" : "mergewarn"}>{mergeSaid.ok ? "✓ " : "⚠ "}{mergeSaid.text}</em>}
            {!keep && <span>⧉ Tick the room that <b>stays</b> — it keeps its number, name and type. Then tick each room to add to it. Only rooms that touch on the floor map can be merged here.</span>}
            {keep && !adds.length && <span>⧉ <b>Room {word(keep)}</b> stays — now tick each room to add to it. They must touch it, or touch each other, on the floor map.</span>}
            {keep && adds.length > 0 && (
              <span>
                ⧉ <b>Room {word(keep)}</b> stays · adding {adds.slice(0, 12).map(word).join(", ")}{adds.length > 12 ? ` and ${adds.length - 12} more` : ""} — {fmt(Math.round(total))} sq ft together
              </span>
            )}
            {keep && adds.length > 0 && (
              <button className="pbtn small primary" onClick={() => {
                const res = merge.run(keep.id, adds.map((sp) => sp.id));
                setMergeSaid({ ok: res.ok, text: res.text });
                setApart(new Set(res.ok ? [] : res.apart ?? []));
                if (res.ok) setTicked([]);
              }}>
                ✓ Merge {adds.length} room{adds.length === 1 ? "" : "s"} into Room {word(keep)}
              </button>
            )}
            {merge.undo && !ticked.length && (
              <button className="pbtn small" onClick={() => { const res = merge.undo!(); setMergeSaid(res); }}>↶ Undo</button>
            )}
            {ticked.length > 0 && (
              <button className="pbtn small" onClick={() => { setTicked([]); setMergeSaid(null); setApart(new Set()); }}>✕ Start over</button>
            )}
            <button className="pbtn small" onClick={stopMerge}>Done</button>
          </div>
        );
      })()}
      {showWhere && (
        <p className="pnote wherehelp">
          📍 <b>Where</b> is the room's square on the floor map — letters across, numbers down, the same squares the Map View
          shows with <b>📍 Grid</b> — and the rooms it shares a wall with. Rooms of its own type come first, in bold.
        </p>
      )}
      <RoomTable data={data} rules={rules} rows={rows} listKey={listKey} showDept commit={commit} onEdit={onEdit} where={where}
        pick={merge && mergeOn ? {
          ids: ticked, apart,
          toggle: (sp) => {
            setMergeSaid(null);
            setApart((a) => { if (!a.has(sp.id)) return a; const n = new Set(a); n.delete(sp.id); return n; });
            // unticking the room that stays starts over: which room stays is never left to chance
            setTicked((t) => (t[0] === sp.id ? [] : t.includes(sp.id) ? t.filter((id) => id !== sp.id) : [...t, sp.id]));
          }
        } : null} />
    </div>
  );
}

// ── Explorer: buildings → floors → departments → rooms ─────────────────────

export function SpaceExplorerView({ data, rules, commit, onEdit }: {
  data: ClassicData;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
  onEdit: (sp: ClassicSpace) => void;
}) {
  const spaces = data.v7.spaces ?? [];
  const [path, setPath] = usePlace<{ building: string | null; floor: string | null; dept: string | null }>(
    "explorerPath", { building: null, floor: null, dept: null });
  const [q, setQ] = usePlace<string>("explorerSearch", "");
  // which building's PICTURE is being chosen (Josh, 2026-09-01: every
  // building tile carries a picture — 8 preloaded renders, or your own photo)
  const [artFor, setArtFor] = useState<string | null>(null);
  // deleting a building, and its picture (a setting), are the admin's (accountRole.ts)
  const mayDelete = useCan("delete-spaces");
  const maySettings = useCan("settings");
  const art = buildingArtMap(data);

  const level = path.dept !== null ? "rooms" : path.floor !== null ? "depts" : path.building !== null ? "floors" : "buildings";

  const scoped = spaces.filter((s) =>
    (path.building === null || String(s.building ?? "").trim() === path.building) &&
    (path.floor === null || String(s.floor ?? "").trim() === path.floor) &&
    (path.dept === null || String(s.department ?? "").trim() === path.dept));

  const goBackLevel = () => {
    if (path.dept !== null) setPath({ ...path, dept: null });
    else if (path.floor !== null) setPath({ ...path, floor: null, dept: null });
    else setPath({ building: null, floor: null, dept: null });
    setQ("");
  };

  const searched = q
    ? spaces.filter((s) =>
      `${s.roomNumber} ${s.roomName} ${s.department} ${s.building} ${s.floor} ${s.roomType}`
        .toLowerCase().includes(q.toLowerCase()))
    : [];

  // The table's rows stay put while the person is in the same folder (or the same search): a room
  // whose department was just changed here stays in front of them until they leave (heldList.ts)
  const tableKey = q ? "q|" + q : "p|" + JSON.stringify(path);
  const tableHeld = useRef<Held | null>(null);
  const inTable = new Set(q ? searched.map((s) => s.id) : level === "rooms" ? scoped.map((s) => s.id) : []);
  tableHeld.current = holdIds(tableHeld.current, tableKey, spaces, (s) => inTable.has(s.id));
  const spaceById = new Map(spaces.map((s) => [s.id, s]));
  const tableRows = tableHeld.current.ids.map((id) => spaceById.get(id)).filter((s): s is ClassicSpace => Boolean(s));

  const tileData = (get: (sp: ClassicSpace) => string) => {
    const names = [...new Set(scoped.map((sp) => String(get(sp) ?? "").trim()))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    return names.map((name) => {
      const rs = scoped.filter((sp) => String(get(sp) ?? "").trim() === name);
      return {
        name,
        label: name || "(not set)",
        rooms: rs.length,
        sqft: rs.reduce((a, s) => a + (Number(s.squareFeet) || 0), 0),
        missing: rs.filter((s) => spaceIncomplete(s, rules).length > 0).length
      };
    });
  };

  const tiles = level === "buildings" ? tileData((s) => String(s.building ?? ""))
    : level === "floors" ? tileData((s) => String(s.floor ?? ""))
      : level === "depts" ? tileData((s) => String(s.department ?? ""))
        : [];

  const drill = (name: string) => {
    if (level === "buildings") setPath({ building: name, floor: null, dept: null });
    else if (level === "floors") setPath({ ...path, floor: name, dept: null });
    else if (level === "depts") setPath({ ...path, dept: name });
    setQ("");
  };

  // the ✕ on a building tile (Josh, 2026-09-03): the whole building goes —
  // plans, rooms, schedule references, routes — behind a two-step are-you-sure
  const askDeleteBuilding = (name: string, label: string) => {
    const fp = buildingFootprint(data, name);
    const what = `${fp.plans} floor plan${fp.plans === 1 ? "" : "s"} and ${fp.rooms} room${fp.rooms === 1 ? "" : "s"}`;
    if (!confirm(`Are you sure you want to delete ${label}?\n\nThat removes ${what}, and takes every one of those rooms off every schedule and route.`)) return;
    if (!confirm(`Last check — really delete ${label}?\n\nThis cannot be undone.`)) return;
    commit((d) => {
      deleteBuilding(d, name);
      // saveClassic never writes plans (they're heavyweight) — the flows
      // that change them persist the key themselves, same as Plan Studio
      try { localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(d.plans)); } catch { /* quota */ }
    });
    // sanitation/policing rounds built for this building point at its plans —
    // they go with it (their shipped schedules were already scrubbed above)
    const store = loadRoutes();
    saveRoutes({
      ...store,
      sanitation: store.sanitation.filter((r) => r.building !== name),
      policing: store.policing.filter((r) => r.building !== name)
    });
    setPath({ building: null, floor: null, dept: null });
  };

  const crumb = [
    { label: "All buildings", at: { building: null, floor: null, dept: null } },
    ...(path.building !== null ? [{ label: path.building || "(no building)", at: { building: path.building, floor: null, dept: null } }] : []),
    ...(path.floor !== null ? [{ label: path.floor || "(no floor)", at: { building: path.building, floor: path.floor, dept: null } }] : []),
    ...(path.dept !== null ? [{ label: path.dept || "(no department)", at: path }] : [])
  ];

  return (
    <div className="pro-list spaces">
      <div className="explbar">
        {level !== "buildings" && (
          <button className="pbtn primary backbtn" onClick={goBackLevel}>‹ Back</button>
        )}
        <nav className="crumbs">
          {crumb.map((c, i) => (
            <span key={i}>
              {i > 0 && <em>›</em>}
              <button className={"plink" + (i === crumb.length - 1 ? " here" : "")}
                onClick={() => { setPath(c.at as typeof path); setQ(""); }}>{c.label}</button>
            </span>
          ))}
        </nav>
      </div>
      <input className="wi-search wide" placeholder="🔎 Search every room — number, name, department…"
        value={q} onChange={(e) => setQ(e.target.value)} />

      {q ? (
        <>
          <p className="pnote counts">{tableRows.length} room{tableRows.length === 1 ? "" : "s"} match “{q}”</p>
          <RoomTable data={data} rules={rules} rows={tableRows} listKey={tableKey} showDept commit={commit} onEdit={onEdit} />
        </>
      ) : level === "rooms" ? (
        <>
          <p className="pnote counts">{tableRows.length} room{tableRows.length === 1 ? "" : "s"}</p>
          <RoomTable data={data} rules={rules} rows={tableRows} listKey={tableKey} showDept={false} commit={commit} onEdit={onEdit} />
        </>
      ) : level === "buildings" ? (
        <>
          <div className="bldgtiles">
            {tiles.map((t) => {
              const floors = new Set(spaces
                .filter((sp) => String(sp.building ?? "").trim() === t.name)
                .map((sp) => String(sp.floor ?? "").trim()).values()).size;
              return (
                <div key={t.label} className="bldgtile" role="button" tabIndex={0}
                  onClick={() => drill(t.name)}
                  onKeyDown={(e) => { if (e.key === "Enter") drill(t.name); }}>
                  <div className="bldgimg" style={{ backgroundImage: `url(${buildingArtUrl(t.name, art)})` }}>
                    {maySettings && (
                      <button className="bldgart" aria-label="Change this building's picture"
                        onClick={(e) => { e.stopPropagation(); setArtFor(t.name); }}>🖼 Picture</button>
                    )}
                    {mayDelete && (
                      <button className="bldgdel" aria-label={`Delete ${t.label}`}
                        title={`Delete ${t.label} — asks first`}
                        onClick={(e) => { e.stopPropagation(); askDeleteBuilding(t.name, t.label); }}>✕</button>
                    )}
                  </div>
                  <div className="bldgbody">
                    <b>{t.label}</b>
                    <div className="bldgstats">
                      <span><i>Floors</i><b>{floors}</b></span>
                      <span><i>Rooms</i><b>{t.rooms}</b></span>
                      <span><i>Area</i><b>{fmt(t.sqft)} ft²</b></span>
                    </div>
                    {t.missing > 0
                      ? <em className="bldgchip warn">⚠ {t.missing} room{t.missing === 1 ? "" : "s"} missing details</em>
                      : <em className="bldgchip ok">✓ Room data complete</em>}
                  </div>
                </div>
              );
            })}
            {!tiles.length && <p className="pnote">Nothing here yet — use ⬆ Import to bring rooms in.</p>}
          </div>
          {tiles.length > 0 && (
            <div className="bldgtotals">
              <span><b>{tiles.length}</b> building{tiles.length === 1 ? "" : "s"}</span>
              <span><b>{spaces.length}</b> rooms</span>
              <span><b>{new Set(spaces.map((sp) => String(sp.department ?? "").trim()).values()).size}</b> departments</span>
              <span><b>{fmt(spaces.reduce((a, sp) => a + (Number(sp.squareFeet) || 0), 0))}</b> ft² total</span>
            </div>
          )}
          {artFor !== null && (
            <BuildingArtModal building={artFor} current={art[artFor] ?? ""}
              onPick={(v) => {
                commit((d) => setBuildingArt(d, artFor, v));
                setArtFor(null);
              }}
              onClose={() => setArtFor(null)} />
          )}
        </>
      ) : (
        <div className="expltiles">
          {tiles.map((t) => (
            <button key={t.label} className="expltile" onClick={() => drill(t.name)}>
              <b>{t.label}</b>
              <span>{t.rooms} room{t.rooms === 1 ? "" : "s"} · {fmt(t.sqft)} sq ft</span>
              {t.missing > 0 && <em className="warn">⚠ {t.missing} missing details</em>}
            </button>
          ))}
          {!tiles.length && <p className="pnote">Nothing here yet — use ⬆ Import to bring rooms in.</p>}
        </div>
      )}
    </div>
  );
}

// ── the building-picture chooser: 8 preloaded renders, or your own photo ────

function BuildingArtModal({ building, current, onPick, onClose }: {
  building: string;
  current: string;
  onPick: (value: string) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState("");
  return (
    <div className="pro-modalback" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pro-modal artmodal">
        <div className="pshead"><h2>Picture for {building || "this building"}</h2>
          <button className="pbtn ghost" onClick={onClose}>✕</button></div>
        <p className="pnote">Pick one of the preloaded looks, or upload a photo of the real building.</p>
        <div className="artgrid">
          {BUILDING_PRESETS.map((p) => (
            <button key={p.id} className={"artopt" + (current === "preset:" + p.id ? " on" : "")}
              onClick={() => onPick("preset:" + p.id)}>
              <img src={p.url} alt={p.label} loading="lazy" />
              <span>{p.label}</span>
            </button>
          ))}
        </div>
        <div className="prow">
          <button className="pbtn" onClick={() => fileRef.current?.click()}>📷 Upload a photo…</button>
          {current && <button className="pbtn ghost" onClick={() => onPick("")}>Back to automatic</button>}
        </div>
        {err && <p className="warntext">⚠ {err}</p>}
        <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try { onPick(await fileToBuildingArt(f)); } catch (x) { setErr(String((x as Error)?.message ?? x)); }
          }} />
      </div>
    </div>
  );
}
