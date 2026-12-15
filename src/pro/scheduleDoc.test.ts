import { describe, it, expect } from "vitest";
import { buildScheduleDoc, parseClock, formatClock, shiftFor, shiftDutyPhrase, scheduleCapacity } from "./scheduleDoc";
import { setCoverage, moveInSchedule, spacePriority, scheduleMinutes, type ClassicData } from "./classicStore";
import {
  defaultRules, productiveFromScope, splitEndOfDay, computeMinutes, weeklyMinutes, taskRounds, setTaskRounds,
  tidyRounds, roundLabel, roundStepTypes, type TaskRule
} from "./rules";

/**
 * A tiny but realistic hospital floor: two patient rooms and a corridor,
 * wired through the real coverage model (no hand-built roomTasks).
 */
function fixture(): ClassicData {
  const data: ClassicData = {
    v7: {
      spaces: [
        {
          id: "sp-101", roomNumber: "101", roomName: "Patient Room 101",
          roomType: "Patient Room", floorType: "Hard floor — finished",
          squareFeet: 400, spaceTasks: [], priority: "High"
        },
        {
          id: "sp-102", roomNumber: "102", roomName: "Patient Room 102",
          roomType: "Patient Room", floorType: "Hard floor — finished",
          squareFeet: 400, spaceTasks: ["high-dusting"], priority: "Low"
        },
        {
          id: "sp-c1", roomNumber: "C-1", roomName: "Corridor",
          roomType: "Corridor", floorType: "Hard floor — finished",
          squareFeet: 600, spaceTasks: ["auto-scrub", "dust-mop"]
        }
      ],
      schedules: [{
        id: "sched-a", num: "101", name: "East Wing", shift: "1st Shift",
        color: "#22c55e", targetHours: 8, spaceOrder: [], roomTasks: {}
      }],
      employees: [],
      shifts: [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:00 PM", active: true }]
    },
    plans: [],
    nonSpace: []
  };
  return data;
}

/** rules with no breaks — most tests are about rooms, not the clock stopping */
const RULES: ReturnType<typeof defaultRules> = { ...defaultRules(), breaks: [] };
/** an account with three breaks for everyone (what every account started with before 2026-12-08) */
const RULES_BREAKS: ReturnType<typeof defaultRules> = {
  ...defaultRules(),
  breaks: [
    { id: "break-am", label: "Morning Break", minutes: 15, start: "9:30 AM", builtIn: true },
    { id: "lunch", label: "Lunch", minutes: 30, start: "12:30 PM", builtIn: true },
    { id: "break-pm", label: "Afternoon Break", minutes: 15, start: "2:00 PM", builtIn: true }
  ]
};
const DATE = new Date(2026, 3, 14); // April 14 2026 — fixed so the doc is deterministic

describe("clock helpers", () => {
  it("parses 12- and 24-hour times", () => {
    expect(parseClock("7:00 AM")).toBe(420);
    expect(parseClock("3:30 PM")).toBe(930);
    expect(parseClock("12:00 AM")).toBe(0);
    expect(parseClock("12:30 PM")).toBe(750);
    expect(parseClock("23:00")).toBe(1380);
  });

  it("rejects nonsense rather than guessing", () => {
    expect(parseClock("")).toBeNull();
    expect(parseClock("lunchtime")).toBeNull();
    expect(parseClock("25:00")).toBeNull();
  });

  it("formats back to the way EVS schedules are written", () => {
    expect(formatClock(420)).toBe("7:00 AM");
    expect(formatClock(750)).toBe("12:30 PM");
    expect(formatClock(0)).toBe("12:00 AM");
    expect(formatClock(1395)).toBe("11:15 PM");
  });

  it("reads the shift from Classic, with a fallback when it is missing", () => {
    const data = fixture();
    expect(shiftFor(data, data.v7.schedules![0])).toMatchObject({ start: 420, end: 900 });
    const noShifts: ClassicData = { ...data, v7: { ...data.v7, shifts: [] } };
    // nothing saved yet: the hours Admin Settings → Shifts shows by default (3:00 PM – 11:30 PM)
    expect(shiftFor(noShifts, { id: "x", shift: "2nd Shift" })).toMatchObject({ start: 900, end: 1410 });
    expect(shiftFor(noShifts, { id: "x", shift: "1st Shift" })).toMatchObject({ start: 420, end: 930 });
    expect(shiftFor(noShifts, { id: "x", shift: "3rd Shift" })).toMatchObject({ start: 1380, end: 450 });
  });
});

describe("buildScheduleDoc", () => {
  it("numbers rooms in the order they were tapped onto the schedule", () => {
    const data = fixture();
    // tapped corridor first, then 102, then 101
    setCoverage(data, "sp-c1", "sched-a", true, ["auto-scrub", "dust-mop"]);
    setCoverage(data, "sp-102", "sched-a", true, ["high-dusting"]);
    setCoverage(data, "sp-101", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows.map((r) => r.roomNumber)).toEqual(["C-1", "102", "101"]);
    expect(doc.rows.map((r) => r.order)).toEqual([1, 2, 3]);
  });

  it("follows a re-order, so a mis-tap can be fixed", () => {
    const data = fixture();
    setCoverage(data, "sp-c1", "sched-a", true, []);
    setCoverage(data, "sp-101", "sched-a", true, []);
    moveInSchedule(data, "sched-a", "sp-101", -1);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows.map((r) => r.roomNumber)).toEqual(["101", "C-1"]);
  });

  it("lists each room's tasks from the schedule's own coverage, base clean first", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, ["high-dusting"]);
    setCoverage(data, "sp-c1", "sched-a", true, ["auto-scrub", "dust-mop"]);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows[0].tasks).toEqual(["Trash Pull", "Mopping"]); // the General Clean prints as its steps
    expect(doc.rows[1].tasks).toEqual(["Trash Pull", "Mopping", "High Dusting"]);
    expect(doc.rows[2].tasks).toEqual(["Trash Pull", "Machine Scrubbing", "Dust Mopping"]); // no mopping on a corridor
  });

  it("prints only the tasks THIS schedule covers when a room is shared", () => {
    const data = fixture();
    data.v7.schedules!.push({
      id: "sched-b", num: "102", name: "Floor Care", shift: "1st Shift",
      color: "#3b82f6", spaceOrder: [], roomTasks: {}
    });
    // EVS takes the base clean, the floor tech takes only the high dusting
    setCoverage(data, "sp-102", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-b", false, ["high-dusting"]);

    const a = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    const b = buildScheduleDoc(data, RULES, data.v7.schedules![1], { date: DATE });
    expect(a.rows[0].tasks).toEqual(["Trash Pull", "Mopping"]);
    expect(b.rows[0].tasks).toEqual(["High Dusting"]);
    // and the minutes split the same way — no double-counting the base clean
    expect(a.rows[0].minutes).toBe(11);
    expect(b.rows[0].minutes).toBe(3);
  });

  it("walks the clock from the shift start through each room's minutes", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    // 400 sq ft at ISSA medical / clinical 2,150 sq ft/hr = 11.2 → 11 min
    expect(doc.rows[0]).toMatchObject({ startTime: "7:00 AM", minutes: 11 });
    expect(doc.rows[1]).toMatchObject({ startTime: "7:11 AM", minutes: 11 });
    expect(doc.totals.roomMinutes).toBe(22);
    // the sheet prints ONE General Clean line, worked out
    expect(doc.rows[0].tasks).toEqual(["Trash Pull", "Mopping"]); // the General Clean prints as its steps
    expect(doc.rows[0].generalClean).toBe("Patient Room: 400 sq ft ÷ 2,150 sq ft/hr = 11.2 min");
  });

  it("puts a break between rooms, never in the middle of one", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);
    const rules = { ...RULES, breaks: [{ id: "b", label: "Break", minutes: 15, start: "7:10 AM" }] };

    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    // room 1 runs 7:00–7:11, so the 7:10 break waits until the room is finished
    expect(doc.breaks).toHaveLength(1);
    expect(doc.breaks[0]).toMatchObject({ startTime: "7:11 AM", endTime: "7:26 AM", afterRow: 1 });
    expect(doc.rows[1].startTime).toBe("7:26 AM");
    expect(doc.totals.breakMinutes).toBe(15);
  });

  it("takes every account break, in order, across the day", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);
    setCoverage(data, "sp-c1", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES_BREAKS, data.v7.schedules![0], { date: DATE });
    expect(doc.breaks.map((b) => b.label)).toEqual(["Morning Break", "Lunch", "Afternoon Break"]);
    expect(doc.totals.breakMinutes).toBe(60);
    // the rooms finish early, so the breaks still print at their real times
    expect(doc.breaks.map((b) => b.startTime)).toEqual(["9:30 AM", "12:30 PM", "2:00 PM"]);
  });

  it("lets one schedule move, shorten or drop a break", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.v7.schedules![0].breaks = [
      { id: "break-am", off: true },
      { id: "lunch", start: "11:00 AM", minutes: 45 }
    ];

    const doc = buildScheduleDoc(data, RULES_BREAKS, data.v7.schedules![0], { date: DATE });
    expect(doc.breaks.map((b) => b.label)).toEqual(["Lunch", "Afternoon Break"]);
    expect(doc.breaks[0]).toMatchObject({ startTime: "11:00 AM", endTime: "11:45 AM", minutes: 45 });
  });

  it("only takes breaks that fall inside the schedule's own shift", () => {
    const data = fixture();
    // a 2nd-shift schedule must not inherit a 12:30 PM lunch meant for days
    data.v7.schedules![0].shift = "2nd Shift";
    data.v7.shifts = [{ id: "sh2", name: "2nd Shift", start: "3:00 PM", end: "11:00 PM", active: true }];
    setCoverage(data, "sp-101", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES_BREAKS, data.v7.schedules![0], { date: DATE });
    expect(doc.breaks).toEqual([]);
  });

  it("resolves breaks relative to a shift that crosses midnight", () => {
    const data = fixture();
    data.v7.schedules![0].shift = "3rd Shift";
    data.v7.shifts = [{ id: "sh3", name: "3rd Shift", start: "11:00 PM", end: "7:00 AM", active: true }];
    setCoverage(data, "sp-101", "sched-a", true, []);
    const rules = { ...RULES, breaks: [{ id: "n", label: "Lunch", minutes: 30, start: "3:00 AM" }] };

    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.breaks[0]).toMatchObject({ startTime: "3:00 AM", endTime: "3:30 AM" });
  });

  it("carries room priority through, defaulting to Medium when never set", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);
    setCoverage(data, "sp-c1", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows.map((r) => r.priority)).toEqual(["High", "Low", "Medium"]);
    expect(doc.totals.priority).toEqual({ High: 1, Medium: 1, Low: 1 });
    expect(spacePriority({ id: "x" })).toBe("Medium");
  });

  it("builds the as-needed section from the schedule's non-space tasks", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push({ id: "ns1", name: "Discharges", hours: 2, scheduleId: "sched-a", roomIds: ["sp-102"] });

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.nonSpace).toEqual([
      { id: "ns1", name: "Discharges", minutes: 120, linkedRooms: ["102"] }
    ]);
    expect(doc.nonSpaceWindow).toEqual({ start: "7:11 AM", end: "3:00 PM" });
    expect(doc.totals.nonSpaceMinutes).toBe(120);
  });

  it("omits the as-needed section entirely when there is none", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.nonSpace).toEqual([]);
    expect(doc.nonSpaceWindow).toBeNull();
  });

  it("flags a schedule that does not fit its shift", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push({ id: "ns1", name: "Day Porter", hours: 8, scheduleId: "sched-a", roomIds: [] });

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.totals.shiftMinutes).toBe(480);
    expect(doc.totals.overShift).toBe(true);
  });

  it("counts the tasks across the whole schedule for the summary strip", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, ["high-dusting"]);
    setCoverage(data, "sp-c1", "sched-a", true, ["auto-scrub", "dust-mop"]);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    // the General Clean counts as its steps: trash on all three, mopping on the two patient rooms (not the corridor)
    expect(doc.totals.taskCounts).toEqual([
      { label: "Trash Pull", count: 3 },
      { label: "Mopping", count: 2 },
      { label: "Dust Mopping", count: 1 },
      { label: "High Dusting", count: 1 },
      { label: "Machine Scrubbing", count: 1 }
    ]);
  });

  it("never carries an employee name — any worker can run any schedule", () => {
    const data = fixture();
    data.v7.schedules![0].employee = "J. Martinez";
    setCoverage(data, "sp-101", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(JSON.stringify(doc)).not.toContain("Martinez");
  });

  it("handles a 3rd shift that crosses midnight", () => {
    const data = fixture();
    data.v7.schedules![0].shift = "3rd Shift";
    data.v7.shifts = [{ id: "sh3", name: "3rd Shift", start: "11:00 PM", end: "7:00 AM", active: true }];
    setCoverage(data, "sp-101", "sched-a", true, []);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows[0].startTime).toBe("11:00 PM");
    expect(doc.totals.shiftMinutes).toBe(480);
    expect(doc.totals.overShift).toBe(false);
  });

  it("still prints a room whose tasks were never picked, rather than hiding it", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    // the one-tap add puts a room on a schedule before its tasks are chosen
    setCoverage(data, "sp-102", "sched-a", false, [], true);

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.rows.map((r) => r.roomNumber)).toEqual(["101", "102"]);
    expect(doc.rows[1].tasks).toEqual([]);
    expect(doc.rows[1].minutes).toBe(0);
  });
});

/** a schedule's cart duty, the way Max Schedules stores a counted task */
function cart(defId: "cart-setup" | "cart-teardown", name: string) {
  return { id: "ns-" + defId, name, defId, count: 1, minutesPer: 15, hours: 0.25, scheduleId: "sched-a", roomIds: [] };
}

describe("start- and end-of-shift duties (Josh, 2026-10-12)", () => {
  it("runs cart setup first, the rooms after it, and cart teardown as the shift ends", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);
    data.nonSpace.push(cart("cart-teardown", "Cart Teardown"), cart("cart-setup", "Cart Setup"));
    const rules = { ...RULES, breaks: [{ id: "b", label: "Break", minutes: 15, start: "7:20 AM" }] };

    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.timeline.map((s) => s.kind)).toEqual(["duty", "room", "break", "room", "duty"]);
    expect(doc.startDuties).toEqual([{
      id: "ns-cart-setup", name: "Cart Setup", minutes: 15, linkedRooms: [],
      position: "start", startTime: "7:00 AM", endTime: "7:15 AM"
    }]);
    // the room clock begins after setup; the break still lands by clock time
    expect(doc.rows.map((r) => r.startTime)).toEqual(["7:15 AM", "7:41 AM"]);
    expect(doc.breaks[0]).toMatchObject({ startTime: "7:26 AM", endTime: "7:41 AM", afterRow: 1 });
    expect(doc.roomsEnd).toBe("7:52 AM");
    // teardown finishes as the shift does
    expect(doc.endDuties[0]).toMatchObject({ name: "Cart Teardown", startTime: "2:45 PM", endTime: "3:00 PM" });
    expect(doc.dayEnd).toBe("3:00 PM");
    // they are stops, not ongoing duties
    expect(doc.nonSpace).toEqual([]);
    expect(doc.nonSpaceWindow).toBeNull();
    expect(doc.totals.shiftDutyMinutes).toBe(30);
    expect(doc.totals.nonSpaceMinutes).toBe(30);
    expect(doc.totals.totalMinutes).toBe(22 + 30 + 15);
  });

  it("takes a break that falls during setup before the first room", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push(cart("cart-setup", "Cart Setup"));
    const rules = { ...RULES, breaks: [{ id: "b", label: "Break", minutes: 15, start: "7:05 AM" }] };

    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.timeline.map((s) => s.kind)).toEqual(["duty", "break", "room"]);
    expect(doc.breaks[0]).toMatchObject({ startTime: "7:15 AM", afterRow: 0 });
    expect(doc.rows[0].startTime).toBe("7:30 AM");
  });

  it("prints the account's breaks in their place across a full day of stops", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push(cart("cart-setup", "Cart Setup"), cart("cart-teardown", "Cart Teardown"));

    const doc = buildScheduleDoc(data, RULES_BREAKS, data.v7.schedules![0], { date: DATE });
    expect(doc.timeline.map((s) => s.kind === "break" ? s.brk.label : s.kind)).toEqual([
      "duty", "room", "Morning Break", "Lunch", "Afternoon Break", "duty"
    ]);
    expect(doc.endDuties[0].startTime).toBe("2:45 PM");
  });

  it("teardown follows the last room straight away when the rooms run long", () => {
    const data = fixture();
    data.v7.shifts = [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "7:30 AM", active: true }];
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-a", true, []);
    data.nonSpace.push(cart("cart-setup", "Cart Setup"), cart("cart-teardown", "Cart Teardown"));

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.endDuties[0]).toMatchObject({ startTime: "7:37 AM", endTime: "7:52 AM" });
    expect(doc.totals.overShift).toBe(true);
  });

  it("keeps anytime duties in the ongoing block, worked in before teardown", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push(
      { id: "ns1", name: "Discharges", defId: "discharge", count: 2, minutesPer: 45, hours: 1.5, scheduleId: "sched-a", roomIds: [] },
      cart("cart-teardown", "Cart Teardown")
    );

    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.nonSpace).toEqual([{ id: "ns1", name: "Discharges × 2", minutes: 90, linkedRooms: [] }]);
    expect(doc.nonSpaceWindow).toEqual({ start: "7:11 AM", end: "2:45 PM" });
    expect(doc.totals.shiftDutyMinutes).toBe(15);
    expect(doc.totals.nonSpaceMinutes).toBe(105);
  });

  it("follows the position set in Scope, and finds legacy entries by name", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, []);
    data.nonSpace.push({ id: "old", name: "Cart Setup", hours: 0.25, scheduleId: "sched-a", roomIds: [] });
    const rules = JSON.parse(JSON.stringify(RULES)) as typeof RULES;
    rules.nonSpaceDefs.find((d) => d.id === "discharge")!.position = "start";
    data.nonSpace.push({ id: "d", name: "Discharges", defId: "discharge", count: 1, minutesPer: 45, hours: 0.75, scheduleId: "sched-a", roomIds: [] });

    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.startDuties.map((d) => [d.name, d.startTime])).toEqual([["Cart Setup", "7:00 AM"], ["Discharges", "7:15 AM"]]);
    expect(doc.rows[0].startTime).toBe("8:00 AM");
  });

  it("says the duties the way a supervisor would on the summary strip", () => {
    expect(shiftDutyPhrase(["Cart Setup", "Cart Teardown"])).toBe("cart setup & teardown");
    expect(shiftDutyPhrase(["Cart Setup"])).toBe("cart setup");
    expect(shiftDutyPhrase(["Cart Setup", "Huddle"])).toBe("cart setup & huddle");
    expect(shiftDutyPhrase(["Huddle", "Cart Setup", "Cart Teardown"])).toBe("huddle, cart setup & cart teardown");
  });
});

/** the account's standard breaks with lunch unpaid, the way Josh runs it */
function unpaidLunch() {
  const r = JSON.parse(JSON.stringify(RULES_BREAKS)) as typeof RULES_BREAKS;
  r.breaks.find((b) => b.id === "lunch")!.unpaid = true;
  return r;
}

describe("breaks come out of the shift's hours (Josh, 2026-11-02 — supersedes the 2026-10-12 'unpaid adds on' rule)", () => {
  it("an unpaid lunch no longer lengthens the day: the shift record's end is the end", () => {
    const data = fixture();
    const sched = data.v7.schedules![0];
    // the fixture's 1st Shift is 7:00 AM – 3:00 PM: 480 min, of which 450 are paid with an unpaid lunch
    expect(shiftFor(data, sched, unpaidLunch())).toMatchObject({
      start: 420, end: 900, spanMinutes: 480, paidMinutes: 450, unpaidMinutes: 30
    });
    // all paid: the whole shift is paid
    expect(shiftFor(data, sched, RULES_BREAKS)).toMatchObject({ end: 900, spanMinutes: 480, paidMinutes: 480, unpaidMinutes: 0 });
    // a schedule that makes lunch paid, or skips it: still 3:00, all paid
    sched.breaks = [{ id: "lunch", unpaid: false }];
    expect(shiftFor(data, sched, unpaidLunch())).toMatchObject({ end: 900, paidMinutes: 480 });
    sched.breaks = [{ id: "lunch", off: true }];
    expect(shiftFor(data, sched, unpaidLunch())).toMatchObject({ end: 900, paidMinutes: 480 });
  });

  it("a 3rd shift crossing midnight ends when its record says, unpaid lunch or not", () => {
    const data = fixture();
    data.v7.schedules![0].shift = "3rd Shift";
    data.v7.shifts = [{ id: "sh3", name: "3rd Shift", start: "11:00 PM", end: "7:00 AM", active: true }];
    const rules = { ...RULES, breaks: [{ id: "n", label: "Lunch", minutes: 30, start: "3:00 AM", unpaid: true }] };
    const s = shiftFor(data, data.v7.schedules![0], rules);
    expect(formatClock(s.end)).toBe("7:00 AM");
    expect(s).toMatchObject({ spanMinutes: 480, paidMinutes: 450, unpaidMinutes: 30 });
  });

  it("runs Josh's day: the shift set 7:00 AM – 3:30 PM holds the rooms, the duties and every break — and ends at 3:30", () => {
    const data = fixture();
    const sched = data.v7.schedules![0];
    data.v7.shifts = [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:30 PM", active: true }];
    // 420 room minutes, as a route carries them
    Object.assign(sched, { routeOnly: true, spaceOrder: ["sp-101", "sp-102", "sp-c1"],
      routeStopMinutes: { "sp-101": 140, "sp-102": 140, "sp-c1": 140 } });
    data.nonSpace.push(cart("cart-setup", "Cart Setup"), cart("cart-teardown", "Cart Teardown"));

    const doc = buildScheduleDoc(data, unpaidLunch(), sched, { date: DATE });
    expect([doc.shiftStart, doc.shiftEnd]).toEqual(["7:00 AM", "3:30 PM"]);
    expect(doc.timeline.map((s) => s.kind === "break" ? s.brk.label : s.kind)).toEqual([
      "duty", "room", "Morning Break", "room", "room", "Lunch", "Afternoon Break", "duty"
    ]);
    expect(doc.breaks.find((b) => b.label === "Lunch")).toMatchObject({ unpaid: true });
    expect(doc.endDuties[0]).toMatchObject({ startTime: "3:15 PM", endTime: "3:30 PM" });
    expect(doc.dayEnd).toBe("3:30 PM");
    expect(doc.totals).toMatchObject({
      roomMinutes: 420, shiftDutyMinutes: 30, paidBreakMinutes: 30, unpaidBreakMinutes: 30,
      paidMinutes: 480, paidShiftMinutes: 480, shiftMinutes: 510, totalMinutes: 510, overShift: false
    });
    // the same day with lunch paid: nothing moves on the clock, only the paid figure changes
    const paid = buildScheduleDoc(data, RULES_BREAKS, sched, { date: DATE });
    expect([paid.shiftStart, paid.shiftEnd, paid.dayEnd]).toEqual(["7:00 AM", "3:30 PM", "3:30 PM"]);
    expect(paid.totals).toMatchObject({ paidMinutes: 510, paidShiftMinutes: 510, shiftMinutes: 510 });
  });

  it("sizes a schedule's room work as the shift's hours less every break, paid or unpaid", () => {
    const data = fixture();
    const sched = data.v7.schedules![0];
    expect(scheduleCapacity(data, RULES_BREAKS, sched)).toEqual({
      shiftMinutes: 480, paidMinutes: 480, paidBreakMinutes: 60, unpaidBreakMinutes: 0, workMinutes: 420
    });
    expect(scheduleCapacity(data, unpaidLunch(), sched)).toEqual({
      shiftMinutes: 480, paidMinutes: 450, paidBreakMinutes: 30, unpaidBreakMinutes: 30, workMinutes: 420
    });
    // Josh's real shift record, 7:00 – 3:30: 510 min, 60 of breaks, 450 for the rooms
    data.v7.shifts = [{ id: "sh1", name: "1st Shift", start: "7:00 AM", end: "3:30 PM", active: true }];
    expect(scheduleCapacity(data, unpaidLunch(), sched)).toMatchObject({ shiftMinutes: 510, paidMinutes: 480, workMinutes: 450 });
  });

  it("works out productive minutes from Scope: 480 − paid breaks − start/end duties", () => {
    // cart setup 15 + teardown 15 are built in
    expect(productiveFromScope(RULES_BREAKS)).toBe(480 - 60 - 30);
    expect(productiveFromScope(unpaidLunch())).toBe(480 - 30 - 30);
  });
});

describe("the cleaning procedure on the sheet", () => {
  it("prints the packaged example, flagged as an example", () => {
    const data = fixture();
    const doc = buildScheduleDoc(data, RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.procedure?.example).toBe(true);
    expect(doc.procedure?.steps).toHaveLength(7);
    expect(doc.procedure?.steps[0].title).toBe("Empty trash");
  });

  it("prints the facility's own steps unflagged, and nothing when hidden", () => {
    const data = fixture();
    const own = { ...RULES, procedure: { steps: [{ title: "Knock and announce" }, { title: "  " }], show: true, example: false } };
    expect(buildScheduleDoc(data, own, data.v7.schedules![0], { date: DATE }).procedure)
      .toEqual({ steps: [{ title: "Knock and announce" }], example: false });
    const hidden = { ...own, procedure: { ...own.procedure, show: false } };
    expect(buildScheduleDoc(data, hidden, data.v7.schedules![0], { date: DATE }).procedure).toBeNull();
  });
});

// ── the end-of-day round (Josh, 2026-11-02: "the second trash pick up is supposed to happen at
// the end of the day") — a task Scope times that way leaves the room's own stop and prints as
// one return round after every room, timed to finish as the shift ends
const TRASH2 = { id: "trash-2", label: "2nd Trash Pull", sqftPerMin: null, flatMin: 2, autoFor: [], addable: true, when: "end-of-day" as const };
const ROUND_RULES = { ...RULES, tasks: [...RULES.tasks, TRASH2] };

describe("the end-of-day round", () => {
  it("splits a room's tasks by when they happen", () => {
    expect(splitEndOfDay(ROUND_RULES, ["high-dusting", "trash-2"])).toEqual({ now: ["high-dusting"], later: ["trash-2"] });
    expect(splitEndOfDay(RULES, ["trash-pull"])).toEqual({ now: ["trash-pull"], later: [] });
  });

  it("takes the end-of-day task off the room's own stop and prints it as a round that ends with the shift", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, ["trash-2"]);
    setCoverage(data, "sp-102", "sched-a", true, ["trash-2", "high-dusting"]);
    const doc = buildScheduleDoc(data, ROUND_RULES, data.v7.schedules![0], { date: DATE });

    // the run itself: the rooms, without the round's task
    expect(doc.rows.map((r) => r.tasks)).toEqual([["Trash Pull", "Mopping"], ["Trash Pull", "Mopping", "High Dusting"]]);
    expect(doc.rows.map((r) => r.minutes)).toEqual([11, 14]);
    expect(doc.roomsEnd).toBe("7:25 AM");
    // the round: the same rooms in the same order, wearing their own stop numbers, ending at 3:00
    expect(doc.round).toMatchObject({ label: "End-of-day round", startTime: "2:56 PM", endTime: "3:00 PM", minutes: 4 });
    expect(doc.round!.rows.map((r) => [r.order, r.roomNumber, r.tasks, r.minutes, r.round]))
      .toEqual([[1, "101", ["2nd Trash Pull"], 2, true], [2, "102", ["2nd Trash Pull"], 2, true]]);
    expect(doc.timeline.map((s) => s.kind)).toEqual(["room", "room", "round", "room", "room"]);
    expect(doc.dayEnd).toBe("3:00 PM");
    // still two rooms, and the minutes add up to what the schedule card shows
    expect(doc.totals.rooms).toBe(2);
    expect(doc.totals.roomMinutes).toBe(Math.round(scheduleMinutes(data, ROUND_RULES, data.v7.schedules![0])));
    expect(doc.totals.taskCounts).toContainEqual({ label: "2nd Trash Pull", count: 2 });
  });

  it("a schedule that only comes back for the round lists the room there, numbered after its own rooms", () => {
    const data = fixture();
    data.v7.schedules!.push({
      id: "sched-b", num: "102", name: "West Wing", shift: "1st Shift",
      color: "#3b82f6", spaceOrder: [], roomTasks: {}
    });
    setCoverage(data, "sp-101", "sched-a", true, []);            // EVS 101 cleans it
    setCoverage(data, "sp-102", "sched-b", true, []);            // EVS 102's own room
    setCoverage(data, "sp-101", "sched-b", false, ["trash-2"]);  // and EVS 102 comes back to 101 at the end of the day
    const b = buildScheduleDoc(data, ROUND_RULES, data.v7.schedules![1], { date: DATE });
    expect(b.rows.map((r) => r.roomNumber)).toEqual(["102"]);
    expect(b.round!.rows.map((r) => [r.order, r.roomNumber, r.minutes])).toEqual([[2, "101", 2]]);
    expect(b.totals.rooms).toBe(2);
    // EVS 101's sheet knows nothing of it
    const a = buildScheduleDoc(data, ROUND_RULES, data.v7.schedules![0], { date: DATE });
    expect(a.round).toBeNull();
    expect(a.rows[0].tasks).toEqual(["Trash Pull", "Mopping"]);
  });

  it("comes after the breaks that fall before it, and before the end-of-shift duties", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, ["trash-2"]);
    setCoverage(data, "sp-102", "sched-a", true, ["trash-2"]);
    data.nonSpace.push({
      id: "ns-end", name: "Cart Teardown", hours: 0.25, scheduleId: "sched-a", roomIds: [],
      defId: "cart-teardown", count: 1, minutesPer: 15
    });
    const rules = { ...RULES_BREAKS, tasks: [...RULES_BREAKS.tasks, TRASH2] };
    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.breaks.map((b) => b.startTime)).toEqual(["9:30 AM", "12:30 PM", "2:00 PM"]);
    expect(doc.round).toMatchObject({ startTime: "2:41 PM", endTime: "2:45 PM" });
    expect(doc.endDuties[0]).toMatchObject({ startTime: "2:45 PM", endTime: "3:00 PM" });
    expect(doc.dayEnd).toBe("3:00 PM");
    expect(doc.timeline.map((s) => s.kind))
      .toEqual(["room", "room", "break", "break", "break", "round", "room", "room", "duty"]);
  });

  it("starts earlier when a break would land inside it, so it still ends on time", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, ["trash-2"]);
    setCoverage(data, "sp-102", "sched-a", true, ["trash-2"]);
    setCoverage(data, "sp-c1", "sched-a", true, ["trash-2"]);
    const rules = { ...ROUND_RULES, breaks: [{ id: "late", label: "Break", minutes: 10, start: "2:46 PM" }] };
    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    // 6 minutes of round with a 10-minute break inside it: it starts at 2:44, not 2:54
    expect(doc.round).toMatchObject({ startTime: "2:44 PM", endTime: "3:00 PM", minutes: 6 });
    expect(doc.breaks[0]).toMatchObject({ startTime: "2:46 PM", endTime: "2:56 PM" });
    expect(doc.dayEnd).toBe("3:00 PM");
  });

  it("the ongoing-duties window closes when the round begins", () => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, ["trash-2"]);
    data.nonSpace.push({ id: "ns1", name: "Discharges", hours: 2, scheduleId: "sched-a", roomIds: [] });
    const doc = buildScheduleDoc(data, ROUND_RULES, data.v7.schedules![0], { date: DATE });
    expect(doc.nonSpaceWindow).toEqual({ start: "7:11 AM", end: "2:58 PM" });
  });
});

// ── rounds (Josh, 2026-12-15: "an initial trash pull right away, before they actually do the cleaning…
// and then another refresh later on" · "a specific time or at the beginning or end of shift… that task
// would take precedence when it's given a direct time") — a task can be on a start-of-shift round,
// rounds at set times and the end-of-day round; each is its own visit and counts its minutes again
const task = (id: string, label: string, flatMin: number, rounds: TaskRule["rounds"]): TaskRule =>
  ({ id, label, sqftPerMin: null, flatMin, autoFor: [], addable: true, rounds });
const PULL = task("pull", "Initial Trash Pull", 2, [{ at: "start" }]);
const REFRESH = task("refresh", "Refresh", 3, [{ at: "time", time: "13:00" }]);
const withTasks = (base: typeof RULES, ...tasks: TaskRule[]) => ({ ...base, tasks: [...base.tasks, ...tasks] });

describe("rounds — the settings", () => {
  it("tidies what is stored: one of each, start → the times in order → end, and times as HH:MM", () => {
    expect(tidyRounds([{ at: "end" }, { at: "time", time: "13:00" }, { at: "start" }, { at: "time", time: "9:30" }, { at: "time", time: "13:00" }, { at: "time", time: "soon" }]))
      .toEqual([{ at: "start" }, { at: "time", time: "09:30" }, { at: "time", time: "13:00" }, { at: "end" }]);
    expect(tidyRounds(undefined)).toEqual([]);
  });

  it("a task saved before rounds existed ('end of day') is on the end-of-day round; floor care is never on one", () => {
    expect(taskRounds(TRASH2)).toEqual([{ at: "end" }]);
    expect(taskRounds({ ...PULL, floorCare: true })).toEqual([]);
    expect(taskRounds(RULES.tasks.find((t) => t.id === "high-dusting"))).toEqual([]);
  });

  it("setting and clearing rounds keeps the older setting in step", () => {
    const t: TaskRule = task("x", "X", 1, undefined);
    setTaskRounds(t, [{ at: "time", time: "14:00" }, { at: "start" }]);
    expect(t.rounds).toEqual([{ at: "start" }, { at: "time", time: "14:00" }]);
    expect(taskRounds(t).map(roundLabel)).toEqual(["Start-of-shift round", "2:00 PM round"]);
    setTaskRounds(t, []);
    expect(t.rounds).toBeUndefined();
    expect(t.when).toBeUndefined();
    expect(taskRounds(t)).toEqual([]);
  });

  it("counts the task's minutes once for every round, in the room's total and in the week's", () => {
    const check = task("check", "Room Check", 2, [{ at: "start" }, { at: "time", time: "13:00" }, { at: "end" }]);
    const rules = withTasks(RULES, check);
    const sp = { roomType: "Patient Room", floorType: "Hard floor — finished", squareFeet: 400, spaceTasks: ["check"] };
    const plain = computeMinutes(RULES, { ...sp, spaceTasks: [] }).total;
    const all = computeMinutes(rules, sp);
    expect(all.total).toBe(plain + 6);
    expect(all.lines[all.lines.length - 1]).toEqual({ label: "Room Check — 2 min × 3 rounds a day", minutes: 6 });
    // one visit on its own, for a round's row
    expect(computeMinutes(rules, sp, { tasks: ["check"], includeBase: false, perVisit: true }).total).toBe(2);
    expect(weeklyMinutes(rules, sp)! - weeklyMinutes(RULES, { ...sp, spaceTasks: [] })!).toBeCloseTo(6 * 7, 5);
  });

  it("says which room types already have the task as a General Clean step — there it is not put on a round", () => {
    const rules = JSON.parse(JSON.stringify(RULES)) as typeof RULES;
    expect(roundStepTypes(rules, "trash-pull")).toEqual([]);          // not on a round: nothing to say
    setTaskRounds(rules.tasks.find((t) => t.id === "trash-pull")!, [{ at: "start" }]);
    expect(roundStepTypes(rules, "trash-pull")).toContain("Patient Room");
    expect(roundStepTypes(withTasks(RULES, PULL), "pull")).toEqual([]); // a task of its own is on no General Clean list
  });
});

describe("rounds — in the day's running order", () => {
  const two = (rules: typeof RULES, tasks: string[]) => {
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, tasks);
    setCoverage(data, "sp-102", "sched-a", true, tasks);
    return { data, doc: buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE }) };
  };
  const adds = (data: ClassicData, rules: typeof RULES, doc: ReturnType<typeof buildScheduleDoc>) =>
    expect(doc.totals.roomMinutes).toBe(Math.round(scheduleMinutes(data, rules, data.v7.schedules![0])));

  it("the start-of-shift round goes through the rooms before the cleaning starts", () => {
    const rules = withTasks(RULES, PULL);
    const { data, doc } = two(rules, ["pull"]);
    expect(doc.timeline.map((s) => s.kind)).toEqual(["round", "room", "room", "room", "room"]);
    expect(doc.rounds).toHaveLength(1);
    expect(doc.rounds[0]).toMatchObject({ key: "start", at: "start", label: "Start-of-shift round", startTime: "7:00 AM", endTime: "7:04 AM", minutes: 4 });
    expect(doc.rounds[0].rows.map((r) => [r.order, r.roomNumber, r.tasks, r.minutes, r.startTime, r.roundLabel]))
      .toEqual([[1, "101", ["Initial Trash Pull"], 2, "7:00 AM", "Start-of-shift round"], [2, "102", ["Initial Trash Pull"], 2, "7:02 AM", "Start-of-shift round"]]);
    // then the rooms, without the round's task
    expect(doc.rows.map((r) => [r.startTime, r.minutes])).toEqual([["7:04 AM", 11], ["7:15 AM", 11]]);
    expect(doc.rows[0].tasks).toEqual(["Trash Pull", "Mopping"]);
    expect(doc.roomsEnd).toBe("7:26 AM");
    expect(doc.round).toBeNull();     // no end-of-day round on this one
    adds(data, rules, doc);
  });

  it("a round at a set time waits for its time when the rooms are done early", () => {
    const rules = withTasks(RULES, REFRESH);
    const { data, doc } = two(rules, ["refresh"]);
    expect(doc.timeline.map((s) => s.kind)).toEqual(["room", "room", "round", "room", "room"]);
    expect(doc.roomsEnd).toBe("7:22 AM");
    expect(doc.rounds[0]).toMatchObject({ key: "t:13:00", label: "1:00 PM round", startTime: "1:00 PM", endTime: "1:06 PM", minutes: 6 });
    expect(doc.rounds[0].setFor).toBe("1:00 PM");
    expect(doc.rounds[0].lateBy).toBeUndefined();   // on time: nothing was in its way
    expect(doc.rounds[0].offHours).toBeUndefined();
    adds(data, rules, doc);
  });

  it("a round at a set time takes its place in the run: the rooms stop for it, then carry on", () => {
    const early = task("early", "Refresh", 3, [{ at: "time", time: "07:10" }]);
    const rules = withTasks(RULES, early);
    const { data, doc } = two(rules, ["early"]);
    // 101 runs 7:00–7:11 — never cut in half — the round follows at once, then 102
    expect(doc.timeline.map((s) => (s.kind === "room" ? (s.row.round ? "↻" : "") + s.row.roomNumber : s.kind)))
      .toEqual(["101", "round", "↻101", "↻102", "102"]);
    expect(doc.rounds[0]).toMatchObject({ startTime: "7:11 AM", endTime: "7:17 AM" });
    expect(doc.rows.map((r) => r.startTime)).toEqual(["7:00 AM", "7:17 AM"]);
    expect(doc.roomsEnd).toBe("7:28 AM");
    adds(data, rules, doc);
  });

  it("a room that runs past the set time is finished first: a 1:00 PM round starts at 1:03, and says so", () => {
    // Josh, 2026-12-15: "let them finish that task… let's say the task goes three minutes past 1 PM,
    // then it's set to start at 1:03 PM"
    const rules = withTasks(RULES, REFRESH);
    const data = fixture();
    data.v7.shifts = [{ id: "sh1", name: "1st Shift", start: "12:41 PM", end: "8:41 PM", active: true }];
    setCoverage(data, "sp-101", "sched-a", true, ["refresh"]);   // 12:41 – 12:52
    setCoverage(data, "sp-102", "sched-a", true, ["refresh"]);   // 12:52 – 1:03, three minutes past
    setCoverage(data, "sp-c1", "sched-a", true, []);             // still waiting when the round comes
    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.rows.slice(0, 2).map((r) => [r.roomNumber, r.startTime, r.minutes])).toEqual([["101", "12:41 PM", 11], ["102", "12:52 PM", 11]]);
    expect(doc.timeline.map((s) => (s.kind === "room" ? (s.row.round ? "↻" : "") + s.row.roomNumber : s.kind)))
      .toEqual(["101", "102", "round", "↻101", "↻102", "C-1"]);
    expect(doc.rounds[0]).toMatchObject({ label: "1:00 PM round", setFor: "1:00 PM", lateBy: 3, startTime: "1:03 PM", endTime: "1:09 PM" });
    expect(doc.rounds[0].rows[0].startTime).toBe("1:03 PM");
    // and the run carries on straight after the round
    expect(doc.rows[2]).toMatchObject({ roomNumber: "C-1", startTime: "1:09 PM" });
  });

  it("a time outside the schedule's shift hours is not dropped: done after the rooms, and flagged", () => {
    const night = task("night", "Night Check", 1, [{ at: "time", time: "22:00" }]);
    const rules = withTasks(RULES, night);
    const { data, doc } = two(rules, ["night"]);
    expect(doc.rounds[0]).toMatchObject({ label: "10:00 PM round", offHours: true, startTime: "7:22 AM", endTime: "7:24 AM" });
    expect(doc.rounds[0].note).toMatch(/outside this shift's hours/);
    adds(data, rules, doc);
  });

  it("a whole day: start round, rooms, a 1:00 round, the end-of-day round — breaks at their own times", () => {
    const rules = withTasks(RULES_BREAKS, PULL, REFRESH, TRASH2);
    const { data, doc } = two(rules, ["pull", "refresh", "trash-2"]);
    expect(doc.rounds.map((r) => [r.label, r.startTime, r.endTime])).toEqual([
      ["Start-of-shift round", "7:00 AM", "7:04 AM"],
      ["1:00 PM round", "1:00 PM", "1:06 PM"],
      ["End-of-day round", "2:56 PM", "3:00 PM"]
    ]);
    expect(doc.round).toBe(doc.rounds[2]);
    expect(doc.timeline.map((s) => s.kind)).toEqual([
      "round", "room", "room", "room", "room", "break", "break", "round", "room", "room", "break", "round", "room", "room"
    ]);
    expect(doc.breaks.map((b) => b.startTime)).toEqual(["9:30 AM", "12:30 PM", "2:00 PM"]);
    expect(doc.dayEnd).toBe("3:00 PM");
    expect(doc.totals.rooms).toBe(2);
    adds(data, rules, doc);
  });

  it("one task on several rounds is on each of them, and the minutes still add up", () => {
    // a rate, so one visit is a fraction of a minute: 400 sq ft ÷ 300 = 1.33 a visit, three visits = 4
    const wipe: TaskRule = { id: "wipe", label: "Touch-point Wipe", sqftPerMin: 300, flatMin: 0, autoFor: [], addable: true,
      rounds: [{ at: "start" }, { at: "time", time: "12:00" }, { at: "end" }] };
    const rules = withTasks(RULES, wipe);
    const { data, doc } = two(rules, ["wipe"]);
    expect(doc.rounds.map((r) => r.label)).toEqual(["Start-of-shift round", "12:00 PM round", "End-of-day round"]);
    for (const r of doc.rounds) expect(r.rows.map((x) => x.tasks)).toEqual([["Touch-point Wipe"], ["Touch-point Wipe"]]);
    // whole minutes per visit that sum to the room's four
    const mine = doc.rounds.flatMap((r) => r.rows).filter((r) => r.roomNumber === "101").map((r) => r.minutes);
    expect(mine.reduce((a, b) => a + b, 0)).toBe(4);
    expect(Math.max(...mine) - Math.min(...mine)).toBeLessThanOrEqual(1);
    expect(doc.totals.taskCounts).toContainEqual({ label: "Touch-point Wipe", count: 6 });
    adds(data, rules, doc);
  });

  it("a schedule that only does rounds in a room numbers it once, after its own rooms, on every round", () => {
    const data = fixture();
    data.v7.schedules!.push({ id: "sched-b", num: "102", name: "West Wing", shift: "1st Shift", color: "#3b82f6", spaceOrder: [], roomTasks: {} });
    const check = task("check", "Room Check", 2, [{ at: "start" }, { at: "end" }]);
    const rules = withTasks(RULES, check);
    setCoverage(data, "sp-101", "sched-a", true, []);
    setCoverage(data, "sp-102", "sched-b", true, []);
    setCoverage(data, "sp-101", "sched-b", false, ["check"]);
    const b = buildScheduleDoc(data, rules, data.v7.schedules![1], { date: DATE });
    expect(b.rows.map((r) => r.roomNumber)).toEqual(["102"]);
    expect(b.rounds.map((r) => r.rows.map((x) => [x.order, x.roomNumber, x.minutes]))).toEqual([[[2, "101", 2]], [[2, "101", 2]]]);
    expect(b.totals.rooms).toBe(2);
    expect(b.totals.roomMinutes).toBe(Math.round(scheduleMinutes(data, rules, data.v7.schedules![1])));
  });

  it("the ongoing-duties window still closes at the end-of-day round, not at a round in the middle of the day", () => {
    const rules = withTasks(RULES, REFRESH, TRASH2);
    const data = fixture();
    setCoverage(data, "sp-101", "sched-a", true, ["refresh", "trash-2"]);
    data.nonSpace.push({ id: "ns1", name: "Discharges", hours: 2, scheduleId: "sched-a", roomIds: [] });
    const doc = buildScheduleDoc(data, rules, data.v7.schedules![0], { date: DATE });
    expect(doc.nonSpaceWindow).toEqual({ start: "7:11 AM", end: "2:58 PM" });
  });
});
