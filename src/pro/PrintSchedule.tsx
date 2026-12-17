// The printable daily schedule. Two pages, exactly the format Josh uses:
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
// No employee name appears anywhere: any worker can be handed any schedule.
// Paper says task NAMES only ("General Clean", "Mop") — the General Clean
// formula stays on screen, in exports and in Scope (Josh, 2026-10-12).
import React, { useMemo } from "react";
import {
  rectifyForDisplay, pathFrom, centroidOf, boundsOf,
  type ClassicPlan, type ClassicSpace,
  schedName
} from "./classicStore";
import { shiftDutyPhrase, type ScheduleDoc, type DocDuty, type DocRow } from "./scheduleDoc";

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
  return (
    <div className={"printdoc" + (showMinutes ? "" : " nominutes") + (showTimes ? "" : " notimes")}>
      {(days ?? [doc]).map((d, i) => (
        <PageOne key={d.day ?? "all"} doc={d} page={i + 1} pages={(days?.length ?? 1) + (plan ? 1 : 0)} />
      ))}
      {plan && <PageTwo doc={doc} plan={plan} spaces={spaces} page={(days?.length ?? 1) + 1} pages={(days?.length ?? 1) + 1}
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

// ── page 1: the running order ───────────────────────────────────────────────

function PageOne({ doc, page, pages }: { doc: ScheduleDoc; page: number; pages: number }) {
  const hasDuties = doc.startDuties.length + doc.endDuties.length > 0;
  // the run ends when its last stop does: the rooms, or a round / the end duties after them
  const lastStop = [...doc.timeline].reverse().find((i) => i.kind === "room");
  const runEnd = hasDuties || (lastStop?.kind === "room" && lastStop.row.round) ? doc.dayEnd : doc.roomsEnd;

  return (
    <section className="printpage">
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

      <SectionBar
        title={hasDuties ? "YOUR SHIFT — IN ORDER" : "ROOM CLEANING — IN ORDER"}
        right={`${doc.shiftStart} – ${runEnd}`}
        time
      />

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
        <tbody>
          {/* rooms, breaks, the rounds and start/end duties in the order the day happens */}
          {doc.timeline.map((item, i) => item.kind === "room"
            ? <RoomRow key={(item.row.round ? "r" + item.row.roundKey + "-" : "") + item.row.spaceId} r={item.row} />
            : item.kind === "duty"
              ? <DutyRow key={"d" + item.duty.id} d={item.duty} />
              : item.kind === "round"
                ? (
                  <tr className="pround" key={"round-" + item.round.key}>
                    <td colSpan={8}>
                      ↻ {item.round.label.toUpperCase()} — {item.round.note.toUpperCase()}<span className="ptime"> · {item.round.startTime} – {item.round.endTime}</span><span className="pmin"> · {item.round.minutes} MIN</span>
                    </td>
                  </tr>
                )
              : (
                <tr className="plunch" key={"b" + item.brk.id + i}>
                  <td colSpan={8}>
                    {item.brk.label.toUpperCase()} · {item.brk.startTime} – {item.brk.endTime}<span className="pmin"> · {item.brk.minutes} MIN</span>{item.brk.unpaid ? " · UNPAID" : ""}
                  </td>
                </tr>
              ))}
          {!doc.rows.length && (
            <tr><td colSpan={8} className="pempty">
              {doc.dayName ? `No rooms on ${doc.dayName}.` : "No rooms on this schedule yet — add them on the map in OpsMatrix."}
            </td></tr>
          )}
        </tbody>
      </table>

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

      <footer className="pfoot">
        <span>For Internal Use Only</span>
        <span>{pages > 2 ? "Your area on the floor plan is the last page" : pages === 2 ? "See reverse for your area on the floor plan" : ""}</span>
        <span>Page {page} of {pages} · {schedName(doc)} · {doc.shift}{doc.dayName ? ` · ${doc.dayName}` : ""}</span>
      </footer>
    </section>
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

function SectionBar({ title, right, duties, time }: { title: string; right: string; duties?: boolean; time?: boolean }) {
  return (
    <div className={"psection" + (duties ? " duties" : "")}>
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
