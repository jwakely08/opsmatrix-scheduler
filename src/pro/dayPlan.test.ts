import { describe, it, expect } from "vitest";
import {
  planDays, settleDayPlan, settleAllDayPlans, setScheduleDays, setWeekendSame, setItemDays, evenOutDays, busiestDay,
  runningDays, daysWords, weekWords, FIVE_DAY, SEVEN_DAY, type DayPlan
} from "./dayPlan";
import { buildScheduleDoc } from "./scheduleDoc";
import { setCoverage, scheduleMinutes, type ClassicData, type ClassicSchedule } from "./classicStore";
import { defaultRules, setTaskRounds, type Rules } from "./rules";
import { logAfter } from "./history";

/**
 * A small outpatient floor: exam rooms cleaned 5 days a week, restrooms and a patient room cleaned
 * every day, an office cleaned 3 days a week — with a once-a-week task and a twice-a-week task.
 */
function rulesFor(): Rules {
  const r: Rules = { ...defaultRules(), breaks: [] };
  const type = (id: string) => r.roomTypes.find((x) => x.id === id)!;
  type("exam-room").frequency = "5x / week";
  type("office").frequency = "3x / week";
  type("patient-room").frequency = "7x / week";
  type("restroom").frequency = "7x / week";
  r.tasks.find((t) => t.id === "high-dusting")!.frequency = "1x / week";
  r.tasks.push({ id: "wk-twice", label: "Disinfect High Touch", flatMin: 6, sqftPerMin: 0, autoFor: [], addable: true, frequency: "2x / week" });
  r.tasks.push({ id: "mo-vents", label: "Vent Cleaning", flatMin: 10, sqftPerMin: 0, autoFor: [], addable: true, frequency: "Monthly" });
  return r;
}

function fixture(rooms = 6): ClassicData {
  const spaces = [];
  for (let i = 1; i <= rooms; i++) {
    spaces.push({ id: "ex-" + i, roomNumber: "1" + String(i).padStart(2, "0"), roomName: "Exam " + i, roomType: "Exam Room", floorType: "Hard floor — finished", squareFeet: 120, spaceTasks: [] });
  }
  spaces.push({ id: "pt-1", roomNumber: "201", roomName: "Patient 201", roomType: "Patient Room", floorType: "Hard floor — finished", squareFeet: 300, spaceTasks: [] });
  spaces.push({ id: "rr-1", roomNumber: "R1", roomName: "Restroom", roomType: "Restroom", floorType: "Hard floor — finished", squareFeet: 80, spaceTasks: [] });
  spaces.push({ id: "of-1", roomNumber: "301", roomName: "Office A", roomType: "Office", floorType: "Carpet", squareFeet: 150, spaceTasks: [] });
  spaces.push({ id: "of-2", roomNumber: "302", roomName: "Office B", roomType: "Office", floorType: "Carpet", squareFeet: 150, spaceTasks: [] });
  return {
    v7: {
      spaces,
      schedules: [{ id: "s1", num: "101", name: "Clinic", shift: "1st Shift", color: "#22c55e", spaceOrder: [], roomTasks: {} }],
      employees: [],
      shifts: [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:30 PM", active: true }]
    },
    plans: [], nonSpace: []
  };
}
const sched = (d: ClassicData) => d.v7.schedules![0] as ClassicSchedule;
const put = (d: ClassicData, id: string, tasks: string[] = [], primary = true) => setCoverage(d, id, "s1", primary, tasks);
const plan = (d: ClassicData, r: Rules) => planDays(d, r, sched(d)) as DayPlan;

describe("which days a schedule runs", () => {
  it("is not planned by day until days are picked", () => {
    const d = fixture(), r = rulesFor();
    put(d, "ex-1");
    expect(planDays(d, r, sched(d))).toBeNull();
    expect(runningDays(sched(d))).toEqual([]);
  });

  it("reads the days Monday first and says them the way a supervisor would", () => {
    expect(runningDays({ days: [0, 1, 2, 3, 4, 5, 6] })).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(daysWords(FIVE_DAY)).toBe("Mon–Fri");
    expect(daysWords(SEVEN_DAY)).toBe("Mon–Sun");
    expect(daysWords([1, 3, 5])).toBe("Mon, Wed, Fri");
    expect(daysWords([6, 0])).toBe("Sat, Sun");
    expect(weekWords(FIVE_DAY)).toBe("5-day");
    expect(weekWords(SEVEN_DAY)).toBe("7-day");
    expect(weekWords([0, 6])).toBe("weekend");
  });
});

describe("a 5-day schedule", () => {
  it("puts 5x and 7x rooms on every weekday, and says which rooms nobody has on the weekend", () => {
    const d = fixture(), r = rulesFor();
    put(d, "ex-1"); put(d, "pt-1"); put(d, "rr-1");
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const p = plan(d, r);
    expect(p.days).toEqual([1, 2, 3, 4, 5]);
    expect(p.canDiffer).toBe(false);
    expect(p.items).toEqual([]);
    for (const day of FIVE_DAY) expect(p.rooms[day]).toBe(3);
    // every day the same: each day is the whole schedule
    for (const day of FIVE_DAY) expect(p.minutes[day]).toBe(Math.round(scheduleMinutes(d, r, sched(d))));
    expect(p.weekendGap?.rooms).toBe(2); // the patient room and the restroom
  });

  it("gives a 3x room three weekdays, spaced out", () => {
    const d = fixture(), r = rulesFor();
    put(d, "ex-1"); put(d, "of-1");
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const p = plan(d, r);
    const office = p.items.find((i) => i.key === "r:of-1")!;
    expect(office.want).toBe(3);
    expect(office.days).toEqual([1, 3, 5]); // Mon, Wed, Fri
    expect(p.rooms[1]).toBe(2);
    expect(p.rooms[2]).toBe(1);
    // a second 3x room takes the lighter days first, so the week stays even
    put(d, "of-2");
    settleDayPlan(d, r, sched(d));
    const b = plan(d, r).items.find((i) => i.key === "r:of-2")!;
    expect(b.days).toContain(2);
    expect(b.days).toContain(4);
    expect(b.days.length).toBe(3);
  });

  it("spreads a once-a-week task over the week, one room a day", () => {
    const d = fixture(5), r = rulesFor();
    for (let i = 1; i <= 5; i++) put(d, "ex-" + i, ["high-dusting"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const p = plan(d, r);
    expect(p.items.length).toBe(5);
    expect(p.items.map((i) => i.days[0])).toEqual([1, 2, 3, 4, 5]);
    // …so every day carries the same minutes
    expect(new Set(FIVE_DAY.map((day) => p.minutes[day])).size).toBe(1);
    // and less than a sheet with the task in every room every day
    expect(p.minutes[1]).toBeLessThan(Math.round(scheduleMinutes(d, r, sched(d))));
  });

  it("each day's printed sheet adds up to that day's minutes, and lists only that day's work", () => {
    const d = fixture(5), r = rulesFor();
    for (let i = 1; i <= 5; i++) put(d, "ex-" + i, ["high-dusting", "wk-twice"]);
    put(d, "of-1"); put(d, "pt-1", ["mo-vents"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const p = plan(d, r);
    for (const day of FIVE_DAY) {
      const doc = buildScheduleDoc(d, r, sched(d), { day });
      expect(doc.dayName).toBe(["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][day]);
      expect(doc.totals.roomMinutes).toBe(p.minutes[day]);
      expect(doc.rows.length).toBe(p.rooms[day]);
      for (const row of doc.rows) {
        const dusting = row.tasks.includes("High Dusting");
        expect(dusting).toBe(p.daysOf(row.spaceId, "high-dusting").includes(day));
      }
    }
    // the monthly task is on one day's sheet, and says so
    const vents = p.items.find((i) => i.taskId === "mo-vents")!;
    expect(vents.days.length).toBe(1);
    expect(vents.cadence).toBe("monthly");
    const ventDoc = buildScheduleDoc(d, r, sched(d), { day: vents.days[0] });
    expect(ventDoc.rows.find((x) => x.spaceId === "pt-1")!.tasks).toContain("Vent Cleaning (monthly)");
    // the sheet with no day asked for still carries everything, as before
    expect(buildScheduleDoc(d, r, sched(d)).totals.roomMinutes).toBe(Math.round(scheduleMinutes(d, r, sched(d))));
  });

  it("keeps a room's stop number the same on every day's sheet", () => {
    const d = fixture(2), r = rulesFor();
    put(d, "ex-1"); put(d, "of-1"); put(d, "ex-2");
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const mon = buildScheduleDoc(d, r, sched(d), { day: 1 }), tue = buildScheduleDoc(d, r, sched(d), { day: 2 });
    expect(mon.rows.map((x) => [x.roomNumber, x.order])).toEqual([["101", 1], ["301", 2], ["102", 3]]);
    // the office is not done on Tuesday: its number is simply not on the sheet
    expect(tue.rows.map((x) => [x.roomNumber, x.order])).toEqual([["101", 1], ["102", 3]]);
  });

  it("a task on a round follows its days too", () => {
    const d = fixture(1), r = rulesFor();
    const t = r.tasks.find((x) => x.id === "wk-twice")!;
    setTaskRounds(t, [{ at: "end" }]);
    put(d, "ex-1", ["wk-twice"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const p = plan(d, r);
    const days = p.items[0].days;
    expect(days.length).toBe(2);
    for (const day of FIVE_DAY) {
      const doc = buildScheduleDoc(d, r, sched(d), { day });
      expect(doc.rounds.length).toBe(days.includes(day) ? 1 : 0);
      expect(doc.totals.roomMinutes).toBe(p.minutes[day]);
    }
  });
});

describe("a 7-day schedule and the weekend check-off", () => {
  it("unticked: the weekend follows the room types — 5x rooms stay on the weekdays", () => {
    const d = fixture(3), r = rulesFor();
    for (const id of ["ex-1", "ex-2", "ex-3", "pt-1", "rr-1"]) put(d, id);
    setScheduleDays(d, r, "s1", SEVEN_DAY);
    const p = plan(d, r);
    expect(p.canDiffer).toBe(true);
    expect(p.weekendSame).toBe(false);
    expect(p.rooms[1]).toBe(5);
    expect(p.rooms[6]).toBe(2);
    expect(p.rooms[0]).toBe(2);
    expect(p.weekendOff).toBe(3);
    expect(p.minutes[6]).toBeLessThan(p.minutes[1]);
    expect(p.weekendGap).toBeNull();
    expect(buildScheduleDoc(d, r, sched(d), { day: 6 }).rows.map((x) => x.roomNumber)).toEqual(["201", "R1"]);
  });

  it("ticked: Saturday and Sunday are exactly the same as a weekday", () => {
    const d = fixture(3), r = rulesFor();
    for (const id of ["ex-1", "ex-2", "ex-3", "pt-1", "rr-1"]) put(d, id);
    setScheduleDays(d, r, "s1", SEVEN_DAY);
    expect(setWeekendSame(d, r, "s1", true)).toBe(true);
    const p = plan(d, r);
    expect(p.weekendSame).toBe(true);
    expect(p.weekendOff).toBe(0);
    for (const day of SEVEN_DAY) { expect(p.rooms[day]).toBe(5); expect(p.minutes[day]).toBe(p.minutes[1]); }
    expect(setWeekendSame(d, r, "s1", true)).toBe(false);
  });

  it("unticked: a 5x task in a 7x room is left off the weekend", () => {
    const d = fixture(0), r = rulesFor();
    r.tasks.find((t) => t.id === "wk-twice")!.frequency = "5x / week";
    put(d, "pt-1", ["wk-twice"]);
    setScheduleDays(d, r, "s1", SEVEN_DAY);
    const p = plan(d, r);
    expect(p.daysOf("pt-1")).toEqual(SEVEN_DAY);
    expect(p.daysOf("pt-1", "wk-twice")).toEqual(FIVE_DAY);
    expect(p.items).toEqual([]); // no choice to make: it is simply the weekdays
    expect(p.minutes[6]).toBe(p.minutes[1] - 6);
  });
});

describe("picks stay put", () => {
  it("remembers the app's picks, so adding a room does not reshuffle the week", () => {
    const d = fixture(6), r = rulesFor();
    for (let i = 1; i <= 4; i++) put(d, "ex-" + i, ["high-dusting"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    const before = Object.fromEntries(plan(d, r).items.map((i) => [i.key, i.days]));
    expect(plan(d, r).unsettled).toBe(0);
    put(d, "ex-5", ["high-dusting"]);
    expect(plan(d, r).unsettled).toBe(1);
    expect(settleAllDayPlans(d, r)).toBe(true);
    const after = plan(d, r);
    for (const [key, days] of Object.entries(before)) expect(after.items.find((i) => i.key === key)!.days).toEqual(days);
    expect(after.items.find((i) => i.key === "t:ex-5:high-dusting")!.days).toEqual([5]);
    expect(settleAllDayPlans(d, r)).toBe(false);
  });

  it("a pick made by hand wins, is never moved, and can be given back", () => {
    const d = fixture(5), r = rulesFor();
    for (let i = 1; i <= 5; i++) put(d, "ex-" + i, ["high-dusting"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    expect(setItemDays(d, r, "s1", "t:ex-1:high-dusting", [5])).toBe(true);
    let p = plan(d, r);
    const mine = () => p.items.find((i) => i.key === "t:ex-1:high-dusting")!;
    expect(mine().days).toEqual([5]);
    expect(mine().hand).toBe(true);
    expect(busiestDay(p).day).toBe(5); // Friday now has two
    evenOutDays(d, r, "s1");
    p = plan(d, r);
    expect(mine().days).toEqual([5]); // still where it was put
    // …and the rest were worked out around it: no day is heavier than it has to be
    const perDay = FIVE_DAY.map((day) => p.items.filter((i) => i.days.includes(day)).length);
    expect(perDay).toEqual([1, 1, 1, 1, 1]);
    expect(setItemDays(d, r, "s1", "t:ex-1:high-dusting", null)).toBe(true);
    expect(plan(d, r).items.find((i) => i.key === "t:ex-1:high-dusting")!.hand).toBe(false);
  });

  it("drops picks for rooms taken off, and works a pick out again when it no longer fits", () => {
    const d = fixture(2), r = rulesFor();
    put(d, "ex-1", ["high-dusting"]); put(d, "ex-2", ["high-dusting"]);
    setScheduleDays(d, r, "s1", SEVEN_DAY);
    setItemDays(d, r, "s1", "t:ex-2:high-dusting", [3]);
    setCoverage(d, "ex-2", "s1", false, []);
    settleAllDayPlans(d, r);
    expect((sched(d).dayPicks as Record<string, unknown> | undefined)?.["t:ex-2:high-dusting"]).toBeUndefined();
    // the task goes to twice a week: one remembered day no longer fits, so two are picked
    r.tasks.find((t) => t.id === "high-dusting")!.frequency = "2x / week";
    expect(plan(d, r).items[0].days.length).toBe(2);
  });

  it("the app's own picks stay out of History; a change of days is in it", () => {
    const d = fixture(2), r = rulesFor();
    put(d, "ex-1", ["high-dusting"]);
    const before = JSON.parse(JSON.stringify(d)) as ClassicData;
    setScheduleDays(d, r, "s1", FIVE_DAY);
    expect(sched(d).dayAuto).toBeTruthy();
    const log = logAfter(before.v7, d.v7, {})!;
    const fields = Object.keys(log[0].changes[0].f ?? {});
    expect(fields).toContain("days");
    expect(fields).not.toContain("dayAuto");
  });

  it("taking the days away puts the schedule back to one sheet with everything on it", () => {
    const d = fixture(2), r = rulesFor();
    put(d, "ex-1", ["high-dusting"]);
    setScheduleDays(d, r, "s1", FIVE_DAY);
    setScheduleDays(d, r, "s1", []);
    expect(planDays(d, r, sched(d))).toBeNull();
    expect(sched(d).dayAuto).toBeUndefined();
    expect(buildScheduleDoc(d, r, sched(d), { day: 1 }).rows.length).toBe(1);
  });
});
