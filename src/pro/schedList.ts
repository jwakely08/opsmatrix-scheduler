// THE SCHEDULES TAB, LOOKED AT BETTER (Josh, 2026-12-17: "I have to look at all these schedules at
// once and I have to scroll for like ever. I'd like a filter option too"). Each schedule is a
// short row until it is opened; this file is what the tab finds, filters and sorts by.
// Pure. schedList.test.ts.
import { scheduleMinutes, schedName, spaceIn, type ClassicData, type ClassicSchedule, type ClassicSpace } from "./classicStore";
import { planDays, busiestDay } from "./dayPlan";
import { scheduleCapacity } from "./scheduleDoc";
import type { Rules } from "./rules";

export type SchedKind = "cleaning" | "floorcare" | "sanitation" | "policing" | "project";
export const SCHED_KINDS: { id: SchedKind; label: string }[] = [
  { id: "cleaning", label: "Cleaning schedules" },
  { id: "floorcare", label: "Floor Care" },
  { id: "sanitation", label: "Sanitation routes" },
  { id: "policing", label: "Policing routes" },
  { id: "project", label: "Projects" }
];

export function scheduleKind(s: ClassicSchedule): SchedKind {
  if (s.projectNoteId) return "project";
  if (s.floorCareId) return "floorcare";
  if (s.sanitationId) return "sanitation";
  if (s.policingId) return "policing";
  return "cleaning";
}

export interface SchedInfo {
  id: string;
  kind: SchedKind;
  /** its rooms, in cleaning order (a room that no longer exists is left out) */
  members: ClassicSpace[];
  /** the buildings it has rooms in, and each building's floors — in the order its rooms come */
  buildings: string[];
  floors: { building: string; floor: string }[];
  /** "Tower A · 3, 4" — where its rooms are, in a few words ("" with no rooms) */
  where: string;
  /** its fullest day's minutes (or its minutes, where it is not planned by day) and which day that is */
  minutes: number;
  busyDay: number | null;
  /** minutes it has for rooms: the paid shift less its breaks */
  target: number;
  over: boolean;
  /** lower-case words a search looks through: its name, shift, worker and note */
  head: string;
}

const word = (v: unknown) => String(v ?? "").trim();
const low = (v: unknown) => word(v).toLowerCase();

/** everything the tab needs to know about one schedule */
export function schedInfo(data: ClassicData, rules: Rules, s: ClassicSchedule): SchedInfo {
  const members = (s.spaceOrder ?? []).map((id) => spaceIn(data.v7.spaces, id)).filter(Boolean) as ClassicSpace[];
  const buildings: string[] = [];
  const floors: { building: string; floor: string }[] = [];
  for (const sp of members) {
    const b = word(sp.building), f = word(sp.floor);
    if (b && !buildings.includes(b)) buildings.push(b);
    if ((b || f) && !floors.some((x) => x.building === b && x.floor === f)) floors.push({ building: b, floor: f });
  }
  const where = buildings.length
    ? buildings.map((b) => {
      const fl = floors.filter((x) => x.building === b && x.floor).map((x) => x.floor);
      return fl.length ? `${b} · ${fl.join(", ")}` : b;
    }).join("  ·  ")
    : floors.map((x) => x.floor).filter(Boolean).join(", ");
  const week = planDays(data, rules, s);
  const busy = week ? busiestDay(week) : null;
  const minutes = busy ? busy.minutes : Math.round(scheduleMinutes(data, rules, s));
  const target = scheduleCapacity(data, rules, s).workMinutes;
  return {
    id: s.id, kind: scheduleKind(s), members, buildings, floors, where,
    minutes, busyDay: busy ? busy.day : null, target, over: minutes > target,
    head: [schedName(s), s.shift, s.employee || "unassigned", s.notes].map(low).join(" ")
  };
}

export type SchedShow = "" | "over" | "room" | "empty" | "noworker";
export type SchedSort = "num" | "name" | "full" | "light" | "rooms";
export interface SchedFilter {
  q?: string;
  shift?: string;
  building?: string;
  floor?: string;
  kind?: SchedKind | "";
  show?: SchedShow;
  sort?: SchedSort;
}
export const SCHED_SHOWS: { id: SchedShow; label: string }[] = [
  { id: "", label: "All" },
  { id: "over", label: "Over their hours" },
  { id: "room", label: "With time left" },
  { id: "empty", label: "No rooms yet" },
  { id: "noworker", label: "No worker yet" }
];
export const SCHED_SORTS: { id: SchedSort; label: string }[] = [
  { id: "num", label: "Order they were made" },
  { id: "name", label: "Name, A to Z" },
  { id: "full", label: "Fullest first" },
  { id: "light", label: "Lightest first" },
  { id: "rooms", label: "Most rooms first" }
];

/** is anything narrowing the list? (the sort alone is not a filter) */
export function filterOn(f: SchedFilter): boolean {
  return Boolean(word(f.q) || f.shift || f.building || f.floor || f.kind || f.show);
}

/** the rooms of a schedule that a search's words name (number or name) — to say WHY a schedule is listed */
export function roomsMatching(info: SchedInfo, q: string | undefined): ClassicSpace[] {
  const words = low(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return info.members.filter((sp) => {
    const text = low(sp.roomNumber) + " " + low(sp.roomName);
    return words.every((w) => text.includes(w));
  });
}

/** does this schedule pass the filter? A search finds it by its own words, or by a room it holds. */
export function matchesSchedFilter(s: ClassicSchedule, info: SchedInfo, f: SchedFilter): boolean {
  if (f.shift && word(s.shift) !== f.shift) return false;
  if (f.kind && info.kind !== f.kind) return false;
  if (f.building && !info.buildings.includes(f.building)) return false;
  if (f.floor && !info.floors.some((x) => x.floor === f.floor && (!f.building || x.building === f.building))) return false;
  if (f.show === "over" && !info.over) return false;
  if (f.show === "room" && (info.over || info.minutes >= info.target)) return false;
  if (f.show === "empty" && info.members.length > 0) return false;
  if (f.show === "noworker" && word(s.employee)) return false;
  const words = low(f.q).split(/\s+/).filter(Boolean);
  if (words.length && !words.every((w) => info.head.includes(w)) && !roomsMatching(info, f.q).length) return false;
  return true;
}

/** how full a schedule is, 0…: its minutes against the minutes it has */
const fullness = (i: SchedInfo) => (i.target > 0 ? i.minutes / i.target : i.minutes > 0 ? Infinity : 0);

/** the schedules that pass, in the order asked for ("num" = the order they were made, which is the order they are kept in) */
export function listSchedules(schedules: ClassicSchedule[], infos: Map<string, SchedInfo>, f: SchedFilter): ClassicSchedule[] {
  const kept = schedules.filter((s) => { const i = infos.get(s.id); return i ? matchesSchedFilter(s, i, f) : false; });
  // a search lists the schedules it found by their OWN words first, then the ones found by a room they hold
  // (type "205": schedule 205 comes before the schedules that clean a room 1205)
  const words = low(f.q).split(/\s+/).filter(Boolean);
  const own = (s: ClassicSchedule) => words.every((w) => infos.get(s.id)!.head.includes(w));
  const ownFirst = (list: ClassicSchedule[]) => (words.length ? [...list.filter(own), ...list.filter((s) => !own(s))] : list);
  const by = f.sort ?? "num";
  if (by === "num") return ownFirst(kept);
  const at = new Map(kept.map((s, i) => [s.id, i]));
  const info = (s: ClassicSchedule) => infos.get(s.id)!;
  const cmp: Record<Exclude<SchedSort, "num">, (a: ClassicSchedule, b: ClassicSchedule) => number> = {
    name: (a, b) => word(a.name).localeCompare(word(b.name), undefined, { numeric: true, sensitivity: "base" }),
    full: (a, b) => fullness(info(b)) - fullness(info(a)),
    light: (a, b) => fullness(info(a)) - fullness(info(b)),
    rooms: (a, b) => info(b).members.length - info(a).members.length
  };
  return ownFirst([...kept].sort((a, b) => cmp[by](a, b) || at.get(a.id)! - at.get(b.id)!));
}

/** what the pickers offer: the shifts, buildings, floors and kinds the schedules actually have */
export function schedFilterChoices(schedules: ClassicSchedule[], infos: Map<string, SchedInfo>, building?: string): {
  shifts: string[]; buildings: string[]; floors: string[]; kinds: SchedKind[];
} {
  const shifts: string[] = [], buildings: string[] = [], floors: string[] = [], kinds: SchedKind[] = [];
  const add = <T,>(list: T[], v: T) => { if (v && !list.includes(v)) list.push(v); };
  for (const s of schedules) {
    const i = infos.get(s.id);
    add(shifts, word(s.shift));
    if (!i) continue;
    add(kinds, i.kind);
    for (const b of i.buildings) add(buildings, b);
    for (const x of i.floors) if (!building || x.building === building) add(floors, x.floor);
  }
  const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  return { shifts: shifts.sort(natural), buildings: buildings.sort(natural), floors: floors.sort(natural), kinds };
}

// ── THE HOURS ON A SCHEDULE'S ROW (Josh, 2026-12-17: "I just want the totals to match actual hours
// for the schedule… that's eight hours of work, they add the half an hour for lunch… the paid break
// can be included in the calculations because that's paid"). The hours are the PAID clock: room
// work + the paid breaks, out of the paid hours of the shift. The unpaid lunch is in neither number
// (it makes the shift 7:00–3:30, it is not part of the eight hours). So "446m of 460m" and
// "7.8h of 8h" always say the same thing, and go red together. Before this the hours also added
// the unpaid lunch and were judged against 8 — every schedule read about half an hour heavy.

/** what the hours bar shows for `workMinutes` of room work: paid minutes used, out of the shift's paid minutes */
export function paidClock(workMinutes: number, cap: { paidMinutes: number; paidBreakMinutes: number }): { minutes: number; of: number } {
  return { minutes: Math.max(0, workMinutes) + cap.paidBreakMinutes, of: cap.paidMinutes };
}

/**
 * The bar's color. Judged against `of` (a schedule's paid minutes): "over" only when it really is
 * over, "full" within the last half hour, "filling" below that. Without `of`: the plain 8-hour bar
 * (Floor Care, Sanitation, Policing) with its old six minutes of grace.
 */
export function hoursTone(minutes: number, of?: number): "filling" | "full" | "over" {
  if (of && of > 0) return minutes > of ? "over" : minutes >= of - 30 ? "full" : "filling";
  const hours = minutes / 60;
  return hours > 8.1 ? "over" : hours >= 7.5 ? "full" : "filling";
}
