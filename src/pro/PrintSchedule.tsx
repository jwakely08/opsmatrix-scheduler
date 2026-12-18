// The printable daily schedule, exactly the format Josh uses:
//   page 1 — the cleaning procedure, then the whole shift in running order:
//            start-of-shift duties (cart setup), the rooms with the tasks
//            OpsMatrix says each needs on THIS schedule, breaks, and the
//            end-of-shift duties (cart teardown)
//   page 2 — the same schedule drawn on the real floor plan, zoomed to the
//            worker's section, with the running order numbered on the rooms
//
// A schedule planned by day (Josh, 2026-12-15: "generate a list of either five or seven sheets")
// prints as a STACK: page 1 once for each day it runs — that day's rooms and tasks only, the day's
// name in the title — then the floor-plan page once, since a room keeps its number on every day.
//
// EVERY PAGE IS A REAL, FULL-SIZE LETTER PAGE (Josh, 2026-12-18: "sometimes they'll be like 10 pages
// long and that's OK… but when I go to print them they are just really small and hard to read"). A
// day's sheet with more rooms than one page holds is cut between rows into as many pages as it needs
// (printPages.ts): the title bar and the column heads again on each, the totals on the last, "Page 3
// of 12" counted across the whole print-out. It is laid out once to be measured, then cut — so what
// is on screen is what prints, and the PDF never has to shrink a tall sheet to fit.
//
// No employee name appears anywhere: any worker can be handed any schedule.
// Paper says task NAMES only ("General Clean", "Mop") — the General Clean
// formula stays on screen, in exports and in Scope (Josh, 2026-10-12).
import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  rectifyForDisplay, pathFrom, centroidOf, boundsOf,
  type ClassicPlan, type ClassicSpace,
  schedName
} from "./classicStore";
import { shiftDutyPhrase, type ScheduleDoc, type DocDuty, type DocRow } from "./scheduleDoc";
import { paginate } from "./printPages";

// No priority on the printed sheet at all (Josh, 2026-11-02: "that's not a data point I'm collecting
// for this project") — it stays in the system and in the Excel exports.

export function PrintSchedule({ doc, days, plan, spaces, showMinutes = true, showTimes = true }: {
  /** the sheet — or, with `days`, the whole schedule, for the floor-plan page of the stack */
  doc: ScheduleDoc;
  /** a stack: one running-order page for each of these days' documents, in this order */
  days?: ScheduleDoc[];
  plan: ClassicPlan | null;
  spaces: ClassicSpace[];
  /** Josh, 2026-11-02: "I don't want to post how long it takes… toggle that on and off when I print" */
  showMinutes?: boolean;
  /** Josh, later that day: the clock times through the day stay off the sheet too, for proprietary
   *  reasons, until a contract is signed — the proprietary checkbox brings both back */
  showTimes?: boolean;
}) {
  // how many pages each day's sheet came to — it says so once it has been measured
  const sheets = days ?? [doc];
  const [counts, setCounts] = useState<Record<string, number>>({});
  const keyOf = (d: ScheduleDoc) => String(d.day ?? "all");
  const pagesOf = (d: ScheduleDoc) => counts[keyOf(d)] ?? 1;
  const total = sheets.reduce((a, d) => a + pagesOf(d), 0) + (plan ? 1 : 0);
  let before = 0;
  return (
    <div className={"printdoc" + (showMinutes ? "" : " nominutes") + (showTimes ? "" : " notimes")}>
      {sheets.map((d) => {
        const first = before + 1;
        before += pagesOf(d);
        return (
          <DaySheet key={keyOf(d)} doc={d} first={first} total={total} hasPlan={Boolean(plan)}
            look={(showMinutes ? "m" : "") + (showTimes ? "t" : "")}
            onCount={(n) => setCounts((c) => (c[keyOf(d)] === n ? c : { ...c, [keyOf(d)]: n }))} />
        );
      })}
      {plan && <PageTwo doc={doc} plan={plan} spaces={spaces} page={total} pages={total}
        stack={days ? days.map((d) => d.dayName ?? "") : undefined} />}
    </div>
  );
}

/** durations the way a supervisor says them out loud */
function hours(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

// ── the running order: one day's sheet, on as many pages as it needs ─────────

/** a Letter page inside 0.4in margins — what .printpage is on screen and on paper */
const PAGE_W_IN = 7.7, PAGE_H_IN = 10.2;

function DaySheet({ doc, first, total, hasPlan, look, onCount }: {
  doc: ScheduleDoc;
  /** the number of this sheet's first page in the whole print-out, and how many pages that is */
  first: number;
  total: number;
  hasPlan: boolean;
  /** which columns are showing — a changed look changes the row heights, so the sheet is cut again */
  look: string;
  onCount: (pages: number) => void;
}) {
  const hasDuties = doc.startDuties.length + doc.endDuties.length > 0;
  // the run ends when its last stop does: the rooms, or a round / the end duties after them
  const lastStop = [...doc.timeline].reverse().find((i) => i.kind === "room");
  const runEnd = hasDuties || (lastStop?.kind === "room" && lastStop.row.round) ? doc.dayEnd : doc.roomsEnd;
  const runTitle = hasDuties ? "YOUR SHIFT — IN ORDER" : "ROOM CLEANING — IN ORDER";

  // rooms, breaks, the rounds and start/end duties in the order the day happens
  const rows: { node: React.ReactNode; heading: boolean }[] = doc.timeline.map((item, i) => item.kind === "room"
    ? { heading: false, node: <RoomRow key={(item.row.round ? "r" + item.row.roundKey + "-" : "") + item.row.spaceId} r={item.row} /> }
    : item.kind === "duty"
      ? { heading: false, node: <DutyRow key={"d" + item.duty.id} d={item.duty} /> }
      : item.kind === "round"
        ? {
          heading: true,
          node: (
            <tr className="pround" key={"round-" + item.round.key}>
              <td colSpan={8}>
                ↻ {item.round.label.toUpperCase()} — {item.round.note.toUpperCase()}<span className="ptime"> · {item.round.startTime} – {item.round.endTime}</span><span className="pmin"> · {item.round.minutes} MIN</span>
              </td>
            </tr>
          )
        }
        : {
          heading: false,
          node: (
            <tr className="plunch" key={"b" + item.brk.id + i}>
              <td colSpan={8}>
                {item.brk.label.toUpperCase()} · {item.brk.startTime} – {item.brk.endTime}<span className="pmin"> · {item.brk.minutes} MIN</span>{item.brk.unpaid ? " · UNPAID" : ""}
              </td>
            </tr>
          )
        });
  if (!doc.rows.length) {
    rows.push({
      heading: false,
      node: (
        <tr key="empty"><td colSpan={8} className="pempty">
          {doc.dayName ? `No rooms on ${doc.dayName}.` : "No rooms on this schedule yet — add them on the map in OpsMatrix."}
        </td></tr>
      )
    });
  }

  // WHERE THE PAGES TURN. The sheet is laid out whole once (nothing is painted in between), its parts
  // are measured, and it is then drawn again as pages. What is on the sheet — not which object it
  // came in — decides when to measure again, so a redraw of the screen never re-cuts a sheet.
  const sig = useMemo(
    () => look + JSON.stringify([doc.timeline, doc.procedure, doc.nonSpace, doc.name, doc.dayName, doc.totals]),
    [doc, look]
  );
  const whole = useRef<HTMLElement>(null);
  const [cut, setCut] = useState<{ sig: string; pages: [number, number][] } | null>(null);
  const pages = cut && cut.sig === sig ? cut.pages : null;
  useLayoutEffect(() => {
    if (pages) return;
    const el = whole.current;
    const table = el?.querySelector<HTMLElement>("table.prooms");
    const head = table?.querySelector<HTMLElement>("thead");
    const bar = el?.querySelector<HTMLElement>(".pbar");
    const run = el?.querySelector<HTMLElement>(".psection.prun");
    const foot = el?.querySelector<HTMLElement>(".pfoot");
    if (!el || !table || !head || !bar || !run || !foot) return;
    const box = (e: Element) => e.getBoundingClientRect();
    const sheet = box(el), t = box(table), th = box(head).height, f = box(foot).height;
    const inch = sheet.width / PAGE_W_IN; // however the screen has scaled it
    const gap = parseFloat(getComputedStyle(run).marginTop) || 0;
    setCut({
      sig,
      pages: paginate({
        page: PAGE_H_IN * inch - f - inch / 16, // a hair under, so a rounding never spills a row
        top: t.top - sheet.top + th,
        contTop: box(bar).height + gap + box(run).height + th,
        tail: Math.max(0, sheet.bottom - t.bottom - f),
        rows: [...table.querySelectorAll<HTMLElement>("tbody > tr")].map((tr) => box(tr).height),
        heading: rows.map((r) => r.heading)
      })
    });
  }, [pages, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = pages ? pages.length : 1;
  useLayoutEffect(() => { onCount(count); }, [count]); // eslint-disable-line react-hooks/exhaustive-deps

  const titleBar = (
    <header className="pbar">
      <div>
        <h1>DAILY HOUSEKEEPING SCHEDULE{doc.dayName ? ` — ${doc.dayName.toUpperCase()}` : ""}</h1>
        <p>Environmental Services · {doc.name}{doc.dayName ? ` · ${doc.dayName}'s sheet` : ""}</p>
      </div>
      {/* no product branding on the printed sheet (Josh, 2026-11-02) — the schedule's name stands here
          (2026-12-17: its name only, never the number it was made under) */}
      <div className="pbrand">
        <b>{schedName(doc)}</b>
        <span>{doc.date}</span>
      </div>
    </header>
  );
  const opening = (
    <>
      <table className="pinfo">
        <thead>
          <tr><th>SHIFT</th><th>HOURS</th><th>{doc.dayName ? "DAY" : "DATE"}</th><th>UNIT</th><th>BUILDING</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>{doc.shift}</td>
            <td>{doc.shiftStart} – {doc.shiftEnd}</td>
            <td>{doc.dayName ?? doc.date}</td>
            <td>{doc.name}</td>
            <td>{doc.building || "—"}{doc.floor ? ` · ${doc.floor}` : ""}</td>
          </tr>
        </tbody>
      </table>

      {/* how every room is cleaned — the account's own steps, set in Scope */}
      {doc.procedure && (
        <>
          <SectionBar
            title={"CLEANING PROCEDURE" + (doc.procedure.example ? " — EXAMPLE" : "")}
            right={doc.procedure.example ? "Example — replace with your facility's own steps" : "Every room, in this order"}
          />
          <ol className="pproc">
            {doc.procedure.steps.map((s, i) => (
              <li key={i}><b>{s.title}</b>{s.detail ? `: ${s.detail}` : ""}</li>
            ))}
          </ol>
        </>
      )}
    </>
  );
  const roomTable = (from: number, to: number) => (
    <table className="prooms">
      <thead>
        <tr>
          <th className="c-ord">#</th>
          <th className="c-time">TIME</th>
          <th className="c-num">ROOM #</th>
          <th className="c-name">ROOM NAME</th>
          <th className="c-type">ROOM TYPE</th>
          <th className="c-task">TASKS FOR THIS CLEAN</th>
          <th className="c-min">EST. MIN</th>
          <th className="c-done">DONE</th>
        </tr>
      </thead>
      <tbody>{rows.slice(from, to).map((r) => r.node)}</tbody>
    </table>
  );
  const closing = (
    <>
      {/* The other kind of work: duties that are not tied to a room list, so
          they carry no running order, no clock time and no room columns.
          Deliberately a different shape on the page. */}
      {doc.nonSpace.length > 0 && doc.nonSpaceWindow && (
        <>
          <SectionBar
            duties
            title="ONGOING DUTIES — WORK THIS AROUND YOUR ROOMS"
            right={`${doc.nonSpaceWindow.start} – ${doc.nonSpaceWindow.end}`}
          />
          <div className="pduties">
            {doc.nonSpace.map((t) => (
              <div className="pduty" key={t.id}>
                <i />
                <div>
                  <b>{t.name}</b>
                  {t.linkedRooms.length > 0 && (
                    <span>Rooms: {t.linkedRooms.join(", ")}</span>
                  )}
                </div>
                <em className="pmin">{hours(t.minutes)}</em>
              </div>
            ))}
          </div>
        </>
      )}

      <SummaryStrip doc={doc} />
    </>
  );
  const footer = (n: number, last: boolean) => (
    <footer className={"pfoot" + (last ? "" : " push")}>
      <span>For Internal Use Only</span>
      <span>
        {!last ? "Continues on the next page"
          : !hasPlan ? "" : total === 2 ? "See reverse for your area on the floor plan" : "Your area on the floor plan is the last page"}
      </span>
      <span>Page {first + n} of {total} · {schedName(doc)} · {doc.shift}{doc.dayName ? ` · ${doc.dayName}` : ""}</span>
    </footer>
  );

  // not cut yet: the whole sheet, to be measured (this is never what is painted)
  if (!pages) {
    return (
      <section className="printpage pmeasure" ref={whole}>
        {titleBar}
        {opening}
        <SectionBar run title={runTitle} right={`${doc.shiftStart} – ${runEnd}`} time />
        {roomTable(0, rows.length)}
        {closing}
        {footer(0, true)}
      </section>
    );
  }
  return (
    <>
      {pages.map(([from, to], n) => {
        const last = n === pages.length - 1;
        return (
          <section className="printpage" key={n}>
            {titleBar}
            {n === 0 && opening}
            {n === 0
              ? <SectionBar run title={runTitle} right={`${doc.shiftStart} – ${runEnd}`} time />
              : <SectionBar run title={runTitle.replace("IN ORDER", "CONTINUED")} right={`Sheet ${n + 1} of ${pages.length}`} />}
            {roomTable(from, to)}
            {last && closing}
            {footer(n, last)}
          </section>
        );
      })}
    </>
  );
}

function RoomRow({ r }: { r: DocRow }) {
  return (
    <tr className={r.round ? "proundrow" : undefined}>
      {/* a return visit wears the room's own stop number, so it's found on the map */}
      <td className="c-ord"><b>{r.round ? "↻" : ""}{r.order}</b></td>
      <td className="c-time">{r.startTime}</td>
      <td className="c-num">{r.roomNumber || "—"}</td>
      <td className="c-name">{r.roomName}</td>
      <td className="c-type">{r.roomType || "—"}</td>
      <td className="c-task">
        {r.tasks.length
          ? r.tasks.map((t, i) => <span key={i} className="tchip">{t}</span>)
          : <span className="tnone">No tasks assigned yet — see supervisor</span>}
      </td>
      <td className="c-min">{r.minutes} min</td>
      <td className="c-done"><i /></td>
    </tr>
  );
}

/** cart setup / teardown: a real stop in the running order, highlighted */
function DutyRow({ d }: { d: DocDuty }) {
  return (
    <tr className="pdutyrow">
      <td className="c-ord">{d.position === "start" ? "▶" : "■"}</td>
      <td className="c-time">{d.startTime}</td>
      <td className="c-num">—</td>
      <td className="c-name"><b>{d.name}</b></td>
      <td className="c-type">{d.position === "start" ? "Start of shift" : "End of shift"}</td>
      <td className="c-task">
        {d.linkedRooms.length > 0 && <span className="tchip">Rooms: {d.linkedRooms.join(", ")}</span>}
      </td>
      <td className="c-min">{d.minutes} min</td>
      <td className="c-done"><i /></td>
    </tr>
  );
}

function SectionBar({ title, right, duties, time, run }: { title: string; right: string; duties?: boolean; time?: boolean; run?: boolean }) {
  return (
    <div className={"psection" + (duties ? " duties" : "") + (run ? " prun" : "")}>
      <span>{title}</span>
      {/* a clock range (how long the run takes) goes with the "Show times" switch */}
      <em className={time ? "ptime" : undefined}>{right}</em>
    </div>
  );
}

function SummaryStrip({ doc }: { doc: ScheduleDoc }) {
  const t = doc.totals;
  const shiftDuties = [...doc.startDuties, ...doc.endDuties];
  const unpaid = doc.breaks.filter((b) => b.unpaid);
  return (
    <div className="pstrip">
      <span><b>{t.rooms}</b> rooms</span>
      {shiftDuties.length > 0 && (
        <span className="pmin"><b>{hours(t.shiftDutyMinutes)}</b> {shiftDutyPhrase(shiftDuties.map((d) => d.name))}</span>
      )}
      {doc.nonSpace.length > 0 && <span><b>{doc.nonSpace.length}</b> ongoing duties</span>}
      {doc.rounds.length === 1 && doc.round && <span><b>{doc.round.rows.length}</b> end-of-day stops</span>}
      {doc.rounds.length > 0 && !(doc.rounds.length === 1 && doc.round) && (
        <span><b>{doc.rounds.reduce((a, r) => a + r.rows.length, 0)}</b> round stops in {doc.rounds.length} {doc.rounds.length === 1 ? "round" : "rounds"}</span>
      )}
      {unpaid.length ? (
        <>
          {t.paidBreakMinutes > 0 && <span className="pmin"><b>{t.paidBreakMinutes} min</b> paid breaks</span>}
          <span className="pmin"><b>{t.unpaidBreakMinutes} min</b> {unpaidPhrase(unpaid.map((b) => b.label))}</span>
        </>
      ) : t.breakMinutes > 0 && <span className="pmin"><b>{t.breakMinutes} min</b> breaks</span>}
      <span className="pmin"><b>{hours(t.roomMinutes)}</b> in rooms</span>
      {unpaid.length ? (
        <span className={"pmin" + (t.overShift ? " over" : "")}>
          <b>{hours(t.paidMinutes)}</b> paid of {hours(t.paidShiftMinutes)} shift ({doc.shiftStart} – {doc.shiftEnd})
        </span>
      ) : (
        <span className={"pmin" + (t.overShift ? " over" : "")}>
          <b>{hours(t.totalMinutes)}</b> of {hours(t.shiftMinutes)} shift
        </span>
      )}
      <span className="pnomin"><b>{doc.shiftStart} – {doc.shiftEnd}</b> shift</span>
    </div>
  );
}

/** "unpaid lunch" when the unpaid breaks are all one kind, else "unpaid breaks" */
function unpaidPhrase(labels: string[]): string {
  const kinds = [...new Set(labels.map((l) => l.trim().toLowerCase()))];
  return kinds.length === 1 && kinds[0] ? `unpaid ${kinds[0]}` : "unpaid breaks";
}

// ── page 2: this schedule drawn on the real floor plan ──────────────────────

/** margin around the worker's section, as a share of the section's size */
const ZOOM_PAD = 0.12;

function PageTwo({ doc, plan, spaces, page, pages, stack }: {
  doc: ScheduleDoc;
  plan: ClassicPlan;
  spaces: ClassicSpace[];
  page: number;
  pages: number;
  /** the days of the stack this page closes: the numbers are the same on every one of them */
  stack?: string[];
}) {
  // the running order, looked up by room, so the map and the list agree
  const orderOf = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of doc.rows) m.set(r.spaceId, r.order);
    // a room this schedule only visits on a round is numbered after the rest
    for (const rd of doc.rounds) for (const r of rd.rows) if (!m.has(r.spaceId)) m.set(r.spaceId, r.order);
    return m;
  }, [doc.rows, doc.rounds]);

  const shapes = useMemo(() => spaces
    .filter((sp) => (sp.visualPts?.length ?? 0) >= 3 &&
      (!sp.visualPlanId || sp.visualPlanId === plan.id))
    .map((sp) => {
      const pts = rectifyForDisplay(sp.visualPts!);
      return {
        id: sp.id, path: pathFrom(pts), c: centroidOf(pts), b: boundsOf(pts),
        order: orderOf.get(sp.id) ?? null
      };
    }), [spaces, plan.id, orderOf]);

  const mine = useMemo(() => shapes.filter((s) => s.order !== null), [shapes]);

  // zoom to this schedule's section — its rooms plus a margin — not the floor
  const view = useMemo(() => {
    if (!mine.length) return { x: 0, y: 0, w: plan.w, h: plan.h };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const s of mine) {
      x0 = Math.min(x0, s.b.minX); y0 = Math.min(y0, s.b.minY);
      x1 = Math.max(x1, s.b.maxX); y1 = Math.max(y1, s.b.maxY);
    }
    const pad = Math.max(x1 - x0, y1 - y0) * ZOOM_PAD;
    return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
  }, [mine, plan.w, plan.h]);

  // badges, strokes and numbers shrink with the zoom so they print the same
  // size on paper; badges a little smaller when zoomed, since rooms sit close
  const k = Math.max(view.w, view.h) / Math.max(plan.w, plan.h);
  const badge = (Math.max(plan.w, plan.h) / 34) * k * (k < 1 ? 0.7 : 1);

  return (
    <section className="printpage">
      <header className="pbar">
        <div>
          <h1>YOUR AREA — {doc.name.toUpperCase()}</h1>
          <p>Clean the rooms in the numbered order · {doc.shift}{doc.dayName ? ` · ${doc.dayName}` : ""}</p>
        </div>
        <div className="pbrand"><b>{schedName(doc)}</b><span>{doc.date}</span></div>
      </header>

      <div className="pmapbox">
        <div className="pmaphead">
          FLOOR PLAN{doc.building ? ` · ${doc.building.toUpperCase()}` : ""}
          {doc.floor ? ` · ${doc.floor.toUpperCase()}` : ""}
        </div>
        <svg className="pmap" viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet">
          {/* every room on the floor, so the worker can place themselves */}
          {shapes.map((s) => (
            <path key={s.id} d={s.path}
              fill={s.order !== null ? doc.color : "#e9eef3"}
              fillOpacity={s.order !== null ? 0.55 : 1}
              stroke={s.order !== null ? doc.color : "#c2ced9"}
              strokeWidth={(s.order !== null ? 9 : 5) * k} strokeLinejoin="round" />
          ))}
          <image href={plan.img} width={plan.w} height={plan.h}
            style={{ mixBlendMode: "multiply" }} />
          {/* the running order, numbered right on the rooms */}
          {mine.map((s) => (
            <g key={"n" + s.id}>
              <circle cx={s.c.x} cy={s.c.y} r={badge} fill={doc.color} stroke="#fff" strokeWidth={badge * 0.16} />
              <text x={s.c.x} y={s.c.y} className="pmapnum"
                style={{ fontSize: badge * 1.25 }}>{s.order}</text>
            </g>
          ))}
        </svg>
      </div>

      <div className="pmaplegend">
        <span><i style={{ background: doc.color }} />Your rooms — {mine.length} {doc.dayName ? `on ${doc.dayName}` : "on this schedule"}</span>
        <span><i style={{ background: "#e9eef3", border: "1px solid #c2ced9" }} />Not on your schedule</span>
        <span><i className="num" style={{ background: doc.color }}>1</i>Clean in this order</span>
        {stack && <span>A room keeps its number every day — a number missing from a day's sheet is a room not done that day</span>}
      </div>

      {/* a stack's floor plan is every day's: the totals belong to each day's own sheet */}
      {!stack && <SummaryStrip doc={doc} />}

      <footer className="pfoot">
        <span>For Internal Use Only</span>
        <span>Page {page} of {pages} · {schedName(doc)}</span>
      </footer>
    </section>
  );
}
