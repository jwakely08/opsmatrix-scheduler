import { describe, it, expect } from "vitest";
import {
  schedInfo, scheduleKind, listSchedules, matchesSchedFilter, roomsMatching, schedFilterChoices, filterOn, paidClock, hoursTone,
  SCHED_SHOWS, SCHED_SORTS, type SchedFilter, type SchedInfo
} from "./schedList";
import { setCoverage, schedName, type ClassicData, type ClassicSchedule } from "./classicStore";
import { defaultRules, type Rules } from "./rules";
import { scheduleCapacity } from "./scheduleDoc";

/**
 * Two buildings. Tower floors 2 and 3, Annex floor 1.
 *  101 Tower East   1st Shift  Maria   — 4 Tower rooms on floor 2
 *  102 Tower West   2nd Shift  nobody  — 2 Tower rooms on floor 3 + 1 Annex room
 *  103 Annex Nights 3rd Shift  Dev     — no rooms yet
 *  104 Big One      1st Shift  nobody  — 40 big rooms on Tower floor 3 (over its hours)
 *  F1  Floor crew   2nd Shift           — a Floor Care schedule, no rooms
 */
function fixture(): { data: ClassicData; rules: Rules } {
  const rules: Rules = { ...defaultRules(), breaks: [] };
  const spaces: any[] = [];
  const room = (id: string, num: string, name: string, building: string, floor: string, sf = 120) =>
    spaces.push({ id, roomNumber: num, roomName: name, building, floor, roomType: "Office", floorType: "Carpet", squareFeet: sf, spaceTasks: [] });
  for (let i = 1; i <= 4; i++) room("t2-" + i, "20" + i, "Office " + i, "Tower", "2");
  room("t3-1", "301", "Records", "Tower", "3");
  room("t3-2", "302", "Pharmacy Store", "Tower", "3");
  room("a1-1", "A101", "Annex Lobby Desk", "Annex", "1");
  for (let i = 1; i <= 40; i++) room("big-" + i, "39" + String(i).padStart(2, "0"), "Hall " + i, "Tower", "3", 3000);
  const sched = (id: string, num: string, name: string, shift: string, more: Partial<ClassicSchedule> = {}): ClassicSchedule =>
    ({ id, num, name, shift, color: "#22c55e", spaceOrder: [], roomTasks: {}, ...more });
  const data: ClassicData = {
    v7: {
      spaces,
      schedules: [
        sched("s1", "101", "Tower East", "1st Shift", { employee: "Maria Lopez", employeeId: "e1", notes: "badge door on 2" }),
        sched("s2", "102", "Tower West", "2nd Shift"),
        sched("s3", "103", "Annex Nights", "3rd Shift", { employee: "Dev", employeeId: "e2" }),
        sched("s4", "104", "Big One", "1st Shift"),
        sched("f1", "F1", "Floor crew", "2nd Shift", { floorCareId: "fc-1" })
      ],
      employees: [],
      shifts: [
        { id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:30 PM", active: true },
        { id: "sh2", name: "2nd Shift", start: "3:00 PM", end: "11:30 PM", active: true },
        { id: "sh3", name: "3rd Shift", start: "11:00 PM", end: "7:30 AM", active: true }
      ]
    },
    plans: [], nonSpace: []
  };
  const put = (schedId: string, ids: string[]) => ids.forEach((id) => setCoverage(data, id, schedId, true, []));
  put("s1", ["t2-1", "t2-2", "t2-3", "t2-4"]);
  put("s2", ["t3-1", "t3-2", "a1-1"]);
  put("s4", Array.from({ length: 40 }, (_, i) => "big-" + (i + 1)));
  return { data, rules };
}

function setup() {
  const { data, rules } = fixture();
  const schedules = data.v7.schedules!;
  const infos = new Map<string, SchedInfo>(schedules.map((s) => [s.id, schedInfo(data, rules, s)]));
  const nums = (f: SchedFilter) => listSchedules(schedules, infos, f).map((s) => s.num);
  return { data, rules, schedules, infos, nums };
}

describe("the Schedules tab — what it knows about each schedule", () => {
  it("its rooms, where they are, and how full it is", () => {
    const { infos } = setup();
    const a = infos.get("s1")!;
    expect(a.members.map((m) => m.roomNumber)).toEqual(["201", "202", "203", "204"]);
    expect(a.buildings).toEqual(["Tower"]);
    expect(a.where).toBe("Tower · 2");
    expect(a.minutes).toBeGreaterThan(0);
    expect(a.target).toBeGreaterThan(0);
    expect(a.over).toBe(false);
    const b = infos.get("s2")!;
    expect(b.buildings).toEqual(["Tower", "Annex"]);
    expect(b.where).toBe("Tower · 3  ·  Annex · 1");
    expect(infos.get("s3")!.where).toBe("");
    expect(infos.get("s3")!.minutes).toBe(0);
    expect(infos.get("s4")!.over).toBe(true);
  });
  it("leaves out a room that no longer exists", () => {
    const { data, rules, schedules } = setup();
    schedules[0].spaceOrder = [...schedules[0].spaceOrder!, "gone"];
    expect(schedInfo(data, rules, schedules[0]).members).toHaveLength(4);
  });
  it("its kind", () => {
    const { infos, schedules } = setup();
    expect(infos.get("s1")!.kind).toBe("cleaning");
    expect(infos.get("f1")!.kind).toBe("floorcare");
    expect(scheduleKind({ ...schedules[0], sanitationId: "x" } as ClassicSchedule)).toBe("sanitation");
    expect(scheduleKind({ ...schedules[0], policingId: "x" } as ClassicSchedule)).toBe("policing");
    expect(scheduleKind({ ...schedules[0], projectNoteId: "x", floorCareId: "y" } as ClassicSchedule)).toBe("project");
  });
});

describe("the Schedules tab — filters", () => {
  it("no filter: every schedule, in schedule-number order", () => {
    const { nums } = setup();
    expect(nums({})).toEqual(["101", "102", "103", "104", "F1"]);
    expect(filterOn({})).toBe(false);
    expect(filterOn({ sort: "full" })).toBe(false);
    expect(filterOn({ q: "  " })).toBe(false);
    expect(filterOn({ shift: "1st Shift" })).toBe(true);
  });
  it("by shift, building, floor and kind", () => {
    const { nums } = setup();
    expect(nums({ shift: "1st Shift" })).toEqual(["101", "104"]);
    expect(nums({ building: "Annex" })).toEqual(["102"]);
    expect(nums({ building: "Tower" })).toEqual(["101", "102", "104"]);
    expect(nums({ floor: "3" })).toEqual(["102", "104"]);
    expect(nums({ building: "Annex", floor: "3" })).toEqual([]);
    expect(nums({ building: "Annex", floor: "1" })).toEqual(["102"]);
    expect(nums({ kind: "floorcare" })).toEqual(["F1"]);
    expect(nums({ kind: "cleaning", shift: "2nd Shift" })).toEqual(["102"]);
  });
  it("Show: over their hours, with time left, no rooms yet, no worker yet", () => {
    const { nums } = setup();
    expect(nums({ show: "over" })).toEqual(["104"]);
    expect(nums({ show: "room" })).toEqual(["101", "102", "103", "F1"]);
    expect(nums({ show: "empty" })).toEqual(["103", "F1"]);
    expect(nums({ show: "noworker" })).toEqual(["102", "104", "F1"]);
    expect(SCHED_SHOWS.map((x) => x.id)).toEqual(["", "over", "room", "empty", "noworker"]);
  });
  it("search: by name, shift, worker, note — every word must be found", () => {
    const { nums } = setup();
    // the number a schedule was made under is not shown anywhere, so it is not something to search by…
    expect(nums({ q: "102" })).toEqual([]);
    expect(nums({ q: "tower" })).toEqual(["101", "102"]);
    expect(nums({ q: "TOWER west" })).toEqual(["102"]);
    expect(nums({ q: "maria" })).toEqual(["101"]);
    expect(nums({ q: "badge" })).toEqual(["101"]);
    expect(nums({ q: "unassigned" })).toEqual(["102", "104", "F1"]);
    expect(nums({ q: "3rd" })).toEqual(["103"]);
    expect(nums({ q: "zzz" })).toEqual([]);
  });
  it("search: by a room the schedule holds, and says which room", () => {
    const { nums, infos } = setup();
    expect(nums({ q: "A101" })).toEqual(["102"]);
    expect(nums({ q: "pharmacy" })).toEqual(["102"]);
    expect(nums({ q: "203" })).toEqual(["101"]);
    expect(roomsMatching(infos.get("s2")!, "pharmacy").map((r) => r.roomNumber)).toEqual(["302"]);
    expect(roomsMatching(infos.get("s2")!, "")).toEqual([]);
    expect(roomsMatching(infos.get("s1")!, "pharmacy")).toEqual([]);
  });
  it("a search and a filter together both have to pass", () => {
    const { nums, schedules, infos } = setup();
    expect(nums({ q: "tower", shift: "2nd Shift" })).toEqual(["102"]);
    expect(matchesSchedFilter(schedules[0], infos.get("s1")!, { q: "tower", shift: "2nd Shift" })).toBe(false);
  });
});

describe("the Schedules tab — sorting and the pickers", () => {
  it("sorts by name, fullest, lightest and most rooms; ties stay in schedule-number order", () => {
    const { nums } = setup();
    expect(nums({ sort: "name" })).toEqual(["103", "104", "F1", "101", "102"]);
    expect(nums({ sort: "full" })[0]).toBe("104");
    expect(nums({ sort: "full" }).slice(-2)).toEqual(["103", "F1"]);
    expect(nums({ sort: "light" }).slice(0, 2)).toEqual(["103", "F1"]);
    expect(nums({ sort: "light" }).slice(-1)).toEqual(["104"]);
    expect(nums({ sort: "rooms" })).toEqual(["104", "101", "102", "103", "F1"]);
    expect(SCHED_SORTS.map((x) => x.id)).toEqual(["num", "name", "full", "light", "rooms"]);
  });
  it("sorting never changes the list it was given", () => {
    const { schedules, infos } = setup();
    const before = schedules.map((s) => s.id);
    listSchedules(schedules, infos, { sort: "rooms" });
    expect(schedules.map((s) => s.id)).toEqual(before);
  });
  it("the pickers offer only what the schedules have", () => {
    const { schedules, infos } = setup();
    const c = schedFilterChoices(schedules, infos);
    expect(c.shifts).toEqual(["1st Shift", "2nd Shift", "3rd Shift"]);
    expect(c.buildings).toEqual(["Annex", "Tower"]);
    expect(c.floors).toEqual(["1", "2", "3"]);
    expect(c.kinds).toEqual(["cleaning", "floorcare"]);
    expect(schedFilterChoices(schedules, infos, "Annex").floors).toEqual(["1"]);
  });
});

describe("the hours on a schedule's row — the paid clock", () => {
  // Josh's first shift: 7:00 AM – 3:30 PM (510 min) with a 30-minute unpaid lunch and a 20-minute paid break
  const cap = { paidMinutes: 480, paidBreakMinutes: 20 };

  it("rooms + the paid break, out of the eight paid hours — the unpaid lunch is in neither", () => {
    expect(paidClock(446, cap)).toEqual({ minutes: 466, of: 480 });
    expect(paidClock(0, cap)).toEqual({ minutes: 20, of: 480 });
    expect(paidClock(460, cap)).toEqual({ minutes: 480, of: 480 });
  });
  it("a day of 446 minutes of rooms is NOT over (it used to read 8.3h, red)", () => {
    const c = paidClock(446, cap);
    expect((c.minutes / 60).toFixed(1)).toBe("7.8");
    expect(hoursTone(c.minutes, c.of)).toBe("full");
  });
  it("goes red exactly when the rooms no longer fit — the same moment 'Xm of 460m' does", () => {
    const tone = (rooms: number) => { const c = paidClock(rooms, cap); return hoursTone(c.minutes, c.of); };
    expect(tone(460)).toBe("full");
    expect(tone(461)).toBe("over");
    expect(tone(430)).toBe("full");
    expect(tone(429)).toBe("filling");
    expect(tone(0)).toBe("filling");
  });
  it("with the real shift record and breaks: 510-minute shift, lunch unpaid, break paid", () => {
    const { data, rules: r0 } = fixture();
    const rules: Rules = { ...r0, breaks: [
      { id: "lunch", label: "Lunch", minutes: 30, start: "11:00 AM", unpaid: true },
      { id: "brk", label: "Break", minutes: 20, start: "9:00 AM" }
    ] };
    const c = scheduleCapacity(data, rules, data.v7.schedules![0]);
    expect(c.shiftMinutes).toBe(510);
    expect(c.workMinutes).toBe(460);
    expect(paidClock(446, c)).toEqual({ minutes: 466, of: 480 });
  });
  it("the other apps' plain 8-hour bar is as it was", () => {
    expect(hoursTone(449)).toBe("filling");
    expect(hoursTone(450)).toBe("full");
    expect(hoursTone(486)).toBe("full");
    expect(hoursTone(487)).toBe("over");
  });
});

describe("a schedule is called by its name — never by the number it was made under", () => {
  it("the name as typed, and nothing in front of it", () => {
    expect(schedName({ num: "101", name: "104" })).toBe("104");
    expect(schedName({ num: "103", name: "  East Wing —  Daily " })).toBe("East Wing — Daily");
  });
  it("only a schedule with no name falls back to its number", () => {
    expect(schedName({ num: "107", name: "" })).toBe("Schedule 107");
    expect(schedName({ num: "107" })).toBe("Schedule 107");
    expect(schedName({})).toBe("Schedule");
    expect(schedName(null)).toBe("Schedule");
  });
  it("a search finds a schedule named with a number by that number — not by the hidden one", () => {
    const { data, rules, schedules } = setup();
    schedules[0].name = "204";            // made first (kept as 101), named 204
    const infos = new Map<string, SchedInfo>(schedules.map((s) => [s.id, schedInfo(data, rules, s)]));
    expect(listSchedules(schedules, infos, { q: "204" }).map((s) => s.id)).toEqual(["s1"]);
    // "302" is s2's room 302 — name s4 "302" and it is listed first, the schedule holding the room after it
    schedules[3].name = "302";
    const again = new Map<string, SchedInfo>(schedules.map((s) => [s.id, schedInfo(data, rules, s)]));
    expect(listSchedules(schedules, again, { q: "302" }).map((s) => s.id)).toEqual(["s4", "s2"]);
    expect(listSchedules(schedules, again, { q: "302", sort: "light" }).map((s) => s.id)).toEqual(["s4", "s2"]);
    expect(infos.get("s1")!.head).not.toContain("101");
    expect(listSchedules(schedules, infos, { q: "101" }).map((s) => s.id)).not.toContain("s1");   // (s2 holds room A101)
  });
});
