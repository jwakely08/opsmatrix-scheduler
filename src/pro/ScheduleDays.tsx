// A schedule's WEEK on its card (Josh, 2026-12-15): the days it runs (5-day / 7-day), the weekend
// check-off, a time bar for every day — "being able to monitor each day of the 7 or 5 day schedule
// timing wise as we add things" — and the list of what is not done every day, with its days to tap.
// The numbers are dayPlan.ts's; nothing is worked out here.
import React, { useState } from "react";
import type { ClassicData, ClassicSchedule } from "./classicStore";
import type { Rules } from "./rules";
import {
  planDays, setScheduleDays, setWeekendSame, setItemDays, evenOutDays, daysWords, weekWords,
  DAY_NAME, DAY_SHORT, FIVE_DAY, SEVEN_DAY, WEEK, type DayItem, type DayPlan
} from "./dayPlan";
import { scheduleCapacity } from "./scheduleDoc";

type Commit = (mut: (d: ClassicData) => void, note?: string) => void;

const hrs = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${Math.round(m % 60)} min` : ""}` : `${Math.round(m)} min`);
const same = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d));

/**
 * One bar per running day: that day's work minutes against what the shift can hold. `compact` is
 * the one-line version for the strip above the map, live while rooms are tapped on.
 */
export function DayBars({ plan, target, compact }: { plan: DayPlan; target: number; compact?: boolean }) {
  return (
    <div className={"daybars" + (compact ? " compact" : "")} role="list" aria-label="Minutes each day">
      {plan.days.map((d) => {
        const m = plan.minutes[d] ?? 0;
        const over = m > target;
        const pct = target > 0 ? Math.min(100, (m / target) * 100) : 0;
        return (
          <div key={d} role="listitem" className={"daybar" + (over ? " over" : m >= target * 0.94 ? " full" : "")}
            aria-label={`${DAY_NAME[d]}: ${m} minutes of ${target}${over ? `, ${m - target} over` : ""}`}>
            <b>{DAY_SHORT[d]}</b>
            <em>{m}m{compact ? "" : ` of ${target}m`}</em>
            <span className="daytrack"><i style={{ width: pct + "%" }} /></span>
            {!compact && <small>{over ? `${m - target}m over` : `${plan.rooms[d] ?? 0} room${plan.rooms[d] === 1 ? "" : "s"}`}</small>}
          </div>
        );
      })}
    </div>
  );
}

/** the days, the weekend check-off, the bars and the day picks — the block on a schedule's card */
export function ScheduleDays({ sched, data, rules, commit }: {
  sched: ClassicSchedule;
  data: ClassicData;
  rules: Rules;
  commit: Commit;
}) {
  const [open, setOpen] = useState(false);
  const plan = planDays(data, rules, sched);
  const days = plan?.days ?? [];
  const name = `${sched.num ?? ""} · ${sched.name ?? ""}`.trim();
  const id = String(sched.id);
  const setDays = (next: number[]) => commit((d) => { setScheduleDays(d, rules, id, next); },
    next.length ? `Schedule ${name} now runs ${daysWords(next)} (${weekWords(next)})` : `Schedule ${name}: days cleared — one sheet again`);
  const target = scheduleCapacity(data, rules, sched).workMinutes;

  return (
    <div className="scheddays">
      <div className="sdrow">
        <b className="sdlabel">Days it runs</b>
        <button className={"pbtn small" + (same(days, FIVE_DAY) ? " primary" : "")} onClick={() => setDays(FIVE_DAY)}>5-day · Mon–Fri</button>
        <button className={"pbtn small" + (same(days, SEVEN_DAY) ? " primary" : "")} onClick={() => setDays(SEVEN_DAY)}>7-day · every day</button>
        <span className="daypills">
          {WEEK.map((d) => (
            <button key={d} className={"daypill word" + (days.includes(d) ? " on" : "")} aria-label={DAY_NAME[d]} aria-pressed={days.includes(d)}
              onClick={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}>{DAY_SHORT[d]}</button>
          ))}
        </span>
        {!plan && <small className="sdhint">Pick the days and you get a sheet and a time bar for each one. With none picked it stays one sheet with everything on it.</small>}
      </div>

      {plan?.canDiffer && (
        <label className="checkline sdweekend">
          <input type="checkbox" checked={plan.weekendSame}
            onChange={(e) => {
              const on = e.target.checked;
              commit((d) => { setWeekendSame(d, rules, id, on); },
                `Schedule ${name}: weekends ${on ? "are now exactly the same as weekdays" : "now follow the room types"}`);
            }} />
          <span>Weekends are exactly the same as weekdays</span>
          <small>{plan.weekendSame
            ? "ticked — Saturday and Sunday carry the same rooms and tasks as a weekday."
            : `not ticked — the weekend changes: rooms and tasks done 5 times a week stay on Monday to Friday.${plan.weekendOff ? ` ${plan.weekendOff} room${plan.weekendOff === 1 ? " is" : "s are"} left off the weekend.` : ""}`}</small>
        </label>
      )}

      {plan && <DayBars plan={plan} target={target} />}

      {plan?.weekendGap && (
        <p className="pnote sdgap">
          ⚠ {plan.weekendGap.rooms} room{plan.weekendGap.rooms === 1 ? " here is" : "s here are"} cleaned 6 or 7 days a week, but this schedule
          does not run on the weekend — about {hrs(plan.weekendGap.minutes)} of work each weekend day is not on it.
        </p>
      )}

      {plan && plan.items.length > 0 && (
        <div className="sdpicks">
          <button className="plink" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "▾" : "▸"} What is done on which days — {plan.items.length} thing{plan.items.length === 1 ? " is" : "s are"} not done every day
          </button>
          {open && <DayPicks plan={plan} sched={sched} rules={rules} commit={commit} name={name} />}
        </div>
      )}
    </div>
  );
}

function DayPicks({ plan, sched, rules, commit, name }: {
  plan: DayPlan; sched: ClassicSchedule; rules: Rules; commit: Commit; name: string;
}) {
  const id = String(sched.id);
  // one block per task (or "whole room") and how often — the rooms under it, in cleaning order
  const groups = new Map<string, DayItem[]>();
  for (const it of plan.items) {
    const key = `${it.kind === "room" ? "Whole room" : it.what} · ${it.freq}`;
    groups.set(key, [...(groups.get(key) ?? []), it]);
  }
  const pick = (it: DayItem, d: number) => {
    const has = it.days.includes(d);
    // something done once a week MOVES to the day tapped; anything else gains or loses the day
    const next = has ? it.days.filter((x) => x !== d) : it.want === 1 ? [d] : [...it.days, d];
    commit((x) => { setItemDays(x, rules, id, it.key, next); },
      `Schedule ${name}: ${it.kind === "room" ? "room" : it.what + " in"} ${it.room} moved to ${daysWords(next)} by hand`);
  };
  const handed = plan.items.filter((i) => i.hand).length;
  /** the days the item's room is on (for a task: the days it could be done) */
  const roomDays = (it: DayItem) => plan.daysOf(it.spaceId);
  return (
    <div className="sdlist">
      <div className="sdtools">
        <button className="pbtn small" onClick={() => commit((x) => { evenOutDays(x, rules, id); }, `Schedule ${name}: days evened out`)}>⚖ Even out the days</button>
        <small>The app picks the days again so no day is heavier than it has to be.{handed ? ` The ${handed} you moved by hand stay${handed === 1 ? "s" : ""} put.` : ""} Tap a day to move something yourself.</small>
      </div>
      {[...groups.entries()].map(([title, list]) => (
        <div className="sdgroup" key={title}>
          <p className="sdgrouphead">
            <b>{title}</b>
            <span>{list.length} room{list.length === 1 ? "" : "s"} — {plan.days.map((d) => `${DAY_SHORT[d]} ${list.filter((i) => i.days.includes(d)).length}`).join(" · ")}</span>
          </p>
          {list.map((it) => (
            <div className="sditem" key={it.key}>
              <span className="sdroom">{it.room}</span>
              <span className="sdchips">
                {plan.days.map((d) => {
                  // a task can only go on a day its room is cleaned (move the room's own days to change that)
                  const open = it.kind === "room" || roomDays(it).includes(d);
                  return (
                    <button key={d} className={"daypill word" + (it.days.includes(d) ? " on" : "")} aria-pressed={it.days.includes(d)}
                      disabled={!open && !it.days.includes(d)}
                      aria-label={`${it.kind === "room" ? "Room" : it.what} ${it.room}: ${DAY_NAME[d]}${open ? "" : " — the room is not cleaned that day"}`}
                      onClick={() => pick(it, d)}>{DAY_SHORT[d]}</button>
                  );
                })}
              </span>
              <span className="sdmeta">
                {it.cadence ? `${it.cadence} · ` : ""}{Math.round(it.minutes)}m
                {it.hand && <em className="sdhand">moved by hand</em>}
                {it.want > 0 && it.days.length !== it.want && (
                  <em className="sdwarn">set for {it.want} day{it.want === 1 ? "" : "s"} a week — {it.days.length} picked</em>
                )}
                {it.want === 0 && !it.days.length && <em className="sdwarn">as needed — on no day's sheet</em>}
              </span>
              {it.hand && (
                <button className="plink" onClick={() => commit((x) => { setItemDays(x, rules, id, it.key, null); },
                  `Schedule ${name}: ${it.kind === "room" ? "room" : it.what + " in"} ${it.room} — the app picks the day again`)}>↺ let the app pick</button>
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
