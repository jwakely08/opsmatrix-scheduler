// PICK, DON'T TYPE (Josh, 2026-12-09: "I also would like fixtures, room type, all drop-down
// selections instead of typing values in"). The pickers every room screen shares — the Map View
// panel, the full editor, the Room List's cells, Rover, the Calibration Editor — so a value is
// chosen the same way everywhere. Only what cannot be a list is still typed: a room's number, its
// name, and its measured square feet.
import React, { useState } from "react";
import { flushSync } from "react-dom";
import { fixtureChoices } from "./classicStore";
import { notePick, topPicks } from "./recentPicks";

/**
 * The fixture counts for a picker: the counts picked most on this device first ("★ Recently used"),
 * then 0 … 40 as always (Josh, 2026-12-15: "the most used options be the first ones that pop up").
 */
export function FixtureOptions({ value }: { value: unknown }) {
  const all = fixtureChoices(value);
  const recent = topPicks("fixtures", (v) => all.includes(Number(v)));
  if (!recent.length) return <>{all.map((n) => <option key={n} value={n}>{n}</option>)}</>;
  return (
    <>
      <optgroup label="★ Recently used">
        {recent.map((n) => <option key={"recent-" + n} value={n}>{n}</option>)}
      </optgroup>
      <optgroup label="All — 0 and up">
        {all.map((n) => <option key={n} value={n}>{n}</option>)}
      </optgroup>
    </>
  );
}

/** Fixtures: 0 … 40 (a room that already holds more keeps its own number in the list). */
export function FixtureSelect({ value, onChange, blank, className, disabled }: {
  value: unknown;
  /** undefined = the blank choice (only offered when `blank` is given) */
  onChange: (n: number | undefined) => void;
  /** wording for "nothing picked yet" — leave out where a room always has a count */
  blank?: string;
  className?: string;
  disabled?: boolean;
}) {
  const none = blank !== undefined && (value === undefined || value === null || value === "");
  return (
    <select className={className} disabled={disabled} aria-label="Fixtures"
      value={none ? "" : String(Math.round(Number(value) || 0))}
      onChange={(e) => {
        notePick("fixtures", e.target.value);
        onChange(e.target.value === "" ? undefined : Number(e.target.value));
      }}>
      {blank !== undefined && <option value="">{blank}</option>}
      <FixtureOptions value={value} />
    </select>
  );
}

/** Vacuum days a week: 1 … 7. */
export function VacuumDaysSelect({ value, onChange }: { value: unknown; onChange: (n: number) => void }) {
  const cur = Math.max(1, Math.min(7, Math.round(Number(value) || 5)));
  return (
    <select value={cur} aria-label="Vacuum days a week" onChange={(e) => onChange(Number(e.target.value))}>
      {[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}
    </select>
  );
}

const NEW_DEPT = "\u0000new";

/**
 * Department: pick one the account already uses. The last choice, "＋ New department…", turns the
 * picker into a box to name a new one (Enter or tapping away keeps it; an empty box changes nothing).
 */
export function DeptSelect({ value, options, onChange, blank = "— none —", className, disabled, lazy }: {
  value: unknown;
  options: string[];
  onChange: (dept: string) => void;
  blank?: string;
  className?: string;
  disabled?: boolean;
  /** in a long table: hold only the current value until touched (see LazySelect) */
  lazy?: boolean;
}) {
  const [live, setLive] = useState(!lazy);
  const wake = () => { if (!live) flushSync(() => setLive(true)); };
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const cur = String(value ?? "").trim();
  // a department heard by Rover's mic, or typed long ago, is offered even before any room is saved with it
  const list = cur && !options.includes(cur) ? [cur, ...options] : options;
  const done = () => {
    const v = text.trim();
    setAdding(false);
    if (v && v !== cur) { notePick("department", v); onChange(v); }
  };
  // the departments picked most on this device lead the list; the full list follows as before
  const recent = live ? topPicks("department", (d) => list.includes(d)) : [];
  if (adding) {
    return (
      <input className={className} autoFocus value={text} placeholder="name the new department"
        aria-label="New department name" enterKeyHint="done"
        onChange={(e) => setText(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); done(); }
          if (e.key === "Escape") { setAdding(false); }
        }} />
    );
  }
  return (
    <select className={className} disabled={disabled} aria-label="Department" value={cur}
      onPointerDown={wake} onTouchStart={wake} onMouseDown={wake} onKeyDown={wake}
      onFocus={() => setLive(true)}
      onChange={(e) => {
        if (e.target.value === NEW_DEPT) { setText(""); setAdding(true); } else { notePick("department", e.target.value); onChange(e.target.value); }
      }}>
      {live ? (<>
        <option value="">{blank}</option>
        {recent.length > 0 ? (<>
          <optgroup label="★ Recently used">
            {recent.map((d) => <option key={"recent-" + d} value={d}>{d}</option>)}
          </optgroup>
          <optgroup label="All departments">
            {list.map((d) => <option key={d} value={d}>{d}</option>)}
          </optgroup>
        </>) : list.map((d) => <option key={d} value={d}>{d}</option>)}
        <option value={NEW_DEPT}>＋ New department…</option>
      </>) : <option value={cur}>{cur || blank}</option>}
    </select>
  );
}

/**
 * A drop-down for a long table: until it is touched it holds only its own value (one option), so
 * a list of two thousand rooms does not carry two thousand copies of every room type. The first
 * touch fills in the choices — before the device opens the list, so it opens complete.
 */
export function LazySelect({ value, shown, onChange, children, className, label, disabled }: {
  value: string;
  /** the words for the current value, shown while the choices are not loaded */
  shown: string;
  onChange: (v: string) => void;
  /** the full list of <option>s, built only once the picker is touched */
  children: () => React.ReactNode;
  className?: string;
  label: string;
  disabled?: boolean;
}) {
  const [live, setLive] = useState(false);
  const wake = () => { if (!live) flushSync(() => setLive(true)); };
  return (
    <select className={className} aria-label={label} disabled={disabled} value={value}
      onPointerDown={wake} onTouchStart={wake} onMouseDown={wake} onKeyDown={wake}
      onFocus={() => setLive(true)}
      onChange={(e) => onChange(e.target.value)}>
      {live ? children() : <option value={value}>{shown}</option>}
    </select>
  );
}
