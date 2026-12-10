// Josh, 2026-12-10: "a history log that I can revert back to in case there was a mistake made …
// go back and track one specific mistake and undo that one instead of like erasing everything
// that was done."
import { describe, it, expect, beforeEach } from "vitest";
import {
  diffWorkspace, logAfter, keepHistory, readLog, shortenLog, summary, headline, detailLines, cantUndo,
  HISTORY_KEY, MAX_ENTRIES, MAX_LOG_CHARS, RUN_TOGETHER_MS, type HistoryEntry, type LoggedStore
} from "./history";
import { undoEntry, undoWords, undoQuestion } from "./historyUndo";
import {
  saveClassic, loadClassic, deleteSpace, deleteSchedule, addRoomsToSchedule, applyRoomType,
  type ClassicData, type ClassicSpace, type ClassicSchedule
} from "./classicStore";
import { fileBuildingSystems, buildingSystemsPlan } from "./buildingSystems";
import { guardMainStore } from "./roleGuard";
import { mergeStore } from "./workspaceMerge";
import { defaultRules } from "./rules";

const rules = defaultRules();
const room = (id: string, over: Partial<ClassicSpace> = {}): ClassicSpace => ({
  id, roomNumber: id, roomName: "", building: "Main", floor: "5", department: "5 North",
  roomType: "Office", floorType: "Carpet", squareFeet: 120, fixtureCount: 0, spaceTasks: [], ...over
});
const sched = (id: string, over: Partial<ClassicSchedule> = {}): ClassicSchedule => ({
  id, num: id, name: "East", shift: "1st Shift", color: "#22c55e", targetHours: 8, spaceOrder: [], roomTasks: {}, ...over
});
const store = (spaces: ClassicSpace[], schedules: ClassicSchedule[] = [], settings: Record<string, unknown> = {}): LoggedStore =>
  ({ spaces, schedules, settings });
const copy = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const josh = { who: "Josh", role: "director" }, partner = { who: "Sam", role: "supervisor" };
const T0 = new Date("2026-12-10T15:00:00Z");
const later = (ms: number) => new Date(T0.getTime() + ms);

/** save `after` over `before` the way saveClassic does, and hand back the store as saved */
function saved(before: LoggedStore, after: LoggedStore, opts = {}): LoggedStore {
  const a = copy(after);
  keepHistory(before, a, { author: josh, now: T0, ...opts });
  return a;
}
const data = (v7: LoggedStore): ClassicData => ({ v7: copy(v7), plans: [], nonSpace: [] } as unknown as ClassicData);

describe("what a save changed", () => {
  it("is nothing when nothing changed — a minutes recalculation or a new updatedAt is not a change", () => {
    const a = store([room("501")]);
    const b = store([room("501", { updatedAt: "2026-12-10T00:00:00Z", estimatedCleaningMinutes: 9 })]);
    expect(diffWorkspace(a, b)).toEqual([]);
    expect(logAfter(a, b)).toBeNull();
  });
  it("names the room and each field with its value before and after", () => {
    const d = diffWorkspace(store([room("501")]), store([room("501", { roomType: "Storage", department: "" })]));
    expect(d).toEqual([{ k: "room", id: "501", label: "Room 501", op: "changed", f: { roomType: ["Office", "Storage"], department: ["5 North", ""] } }]);
  });
  it("sees a room added, and keeps a deleted room whole so it can come back", () => {
    const d = diffWorkspace(store([room("501"), room("502")]), store([room("501"), room("503")]));
    expect(d.map((c) => [c.id, c.op])).toEqual([["503", "added"], ["502", "removed"]]);
    expect(d[1].was).toEqual(room("502"));
  });
  it("splits a schedule's task picks into one line per room", () => {
    const d = diffWorkspace(
      store([], [sched("101", { spaceOrder: ["a"], roomTasks: { a: ["general-cleaning"] } })]),
      store([], [sched("101", { spaceOrder: ["a", "b"], roomTasks: { a: ["general-cleaning"], b: ["general-cleaning"] } })]));
    expect(d).toHaveLength(1);
    expect(Object.keys(d[0].f!)).toEqual(["spaceOrder", "roomTasks.b"]);
    expect(d[0].label).toBe("Schedule 101 East");
  });
  it("leaves out the schedules Max Notes makes for cleaning projects", () => {
    expect(diffWorkspace(store([], []), store([], [sched("p1", { projectNoteId: "n1" })]))).toEqual([]);
  });
  it("treats a missing field, null and an empty box as the same blank", () => {
    expect(diffWorkspace(store([room("1", { notes: "" })]), store([room("1", { notes: undefined })]))).toEqual([]);
    // …and so are an empty list and a list that was never there (a room read in before it had tasks)
    expect(diffWorkspace(store([room("1", { spaceTasks: undefined })]), store([room("1", { spaceTasks: [] })]))).toEqual([]);
    expect(diffWorkspace(store([], [sched("1", { roomTasks: undefined })]), store([], [sched("1", { roomTasks: {} })]))).toEqual([]);
  });
});

describe("the log", () => {
  it("gets one entry per save, with who and when", () => {
    const a = store([room("501")]);
    const b = saved(a, store([room("501", { roomType: "Storage" })]));
    const log = readLog(b);
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ who: "Josh", role: "director", at: T0.toISOString() });
    expect(summary(log[0])).toBe("Room 501 — Room type: Office → Storage");
  });
  it("is the device's log plus the new entry — never the screen's stale copy", () => {
    const a = saved(store([room("501")]), store([room("501", { roomType: "Storage" })]));
    // the screen still holds a copy from before that entry existed
    const stale = store([room("501", { roomType: "Storage", floorType: "Tile" })], [], { [HISTORY_KEY]: [] });
    const b = saved(a, stale, { now: later(60_000) });
    expect(readLog(b)).toHaveLength(2);
  });
  it("puts the log back when a save changed no room and the screen's copy had lost it", () => {
    const a = saved(store([room("501")]), store([room("501", { roomType: "Storage" })]));
    const b = saved(a, store([room("501", { roomType: "Storage" })], [], { orgName: "X" }));
    expect(readLog(b)).toHaveLength(1);
    expect(b.settings!.orgName).toBe("X");
  });
  it("leaves a workspace with no log and no change exactly as it was", () => {
    const a = store([room("501")]);
    const b = saved(a, store([room("501")]));
    expect(b.settings).toEqual({});
    expect(HISTORY_KEY in b.settings!).toBe(false);
  });
  it("does not call a first save a change", () => {
    const b = copy(store([room("501")]));
    keepHistory(null, b, {});
    expect(readLog(b)).toEqual([]);
  });
  it("folds typing into one entry: same person, same room, within half a minute", () => {
    let s = store([room("501", { roomName: "" })]);
    for (const [i, name] of ["S", "St", "Sto", "Stor"].entries()) {
      s = saved(s, store([room("501", { roomName: name })], [], s.settings), { now: later(i * 1000) });
    }
    const log = readLog(s);
    expect(log).toHaveLength(1);
    expect(log[0].changes[0].f).toEqual({ roomName: ["", "Stor"] });
    expect(log[0].to).toBe(later(3000).toISOString());
  });
  it("drops the entry when the typing ended where it began", () => {
    let s = store([room("501", { roomName: "" })]);
    s = saved(s, store([room("501", { roomName: "X" })], [], s.settings));
    s = saved(s, store([room("501", { roomName: "" })], [], s.settings), { now: later(2000) });
    expect(readLog(s)).toEqual([]);
  });
  it("keeps entries apart for another person, another room, or a pause", () => {
    let s = store([room("501"), room("502")]);
    s = saved(s, store([room("501", { roomName: "A" }), room("502")], [], s.settings));
    s = saved(s, store([room("501", { roomName: "AB" }), room("502")], [], s.settings), { author: partner, now: later(1000) });
    s = saved(s, store([room("501", { roomName: "AB" }), room("502", { roomName: "C" })], [], s.settings), { author: partner, now: later(2000) });
    s = saved(s, store([room("501", { roomName: "AB" }), room("502", { roomName: "CD" })], [], s.settings), { author: partner, now: later(2000 + RUN_TOGETHER_MS + 1) });
    expect(readLog(s)).toHaveLength(4);
  });
  it("never folds an entry that has the screen's own words, or an undo", () => {
    let s = store([room("501")]);
    s = saved(s, store([room("501", { roomName: "A" })], [], s.settings), { note: "Done by the app" });
    s = saved(s, store([room("501", { roomName: "AB" })], [], s.settings), { now: later(500) });
    expect(readLog(s)).toHaveLength(2);
    expect(headline(readLog(s)[0])).toEqual({ title: "Done by the app", sub: "Room 501 — Room name: (blank) → A" });
  });
  it("keeps a line but no undo for a change too large to carry", () => {
    const before = store(Array.from({ length: 900 }, (_, i) => room(`r${i}`)));
    const after = store(before.spaces!.map((sp) => ({ ...sp, spaceTasks: Array.from({ length: 12 }, (_, j) => `task-number-${j}`) })));
    const log = readLog(saved(before, after));
    expect(log[0].big).toBe(900);
    expect(log[0].changes.length).toBe(40);
    expect(log[0].changes[0].f).toBeUndefined();
    expect(cantUndo(log[0])).toMatch(/too large/i);
    expect(summary(log[0])).toBe("900 rooms and schedules changed at once");
  });
  it("lets go of the oldest entries past its size", () => {
    let s = store([room("501")]);
    for (let i = 0; i < MAX_ENTRIES + 25; i++) {
      s = saved(s, store([room("501", { roomName: `n${i}` })], [], s.settings), { now: later(i * (RUN_TOGETHER_MS + 1)) });
    }
    const log = readLog(s);
    expect(log).toHaveLength(MAX_ENTRIES);
    expect(log[log.length - 1].changes[0].f!.roomName[1]).toBe(`n${MAX_ENTRIES + 24}`);
    expect(JSON.stringify(log).length).toBeLessThan(MAX_LOG_CHARS);
  });
  it("can give way when the device is out of room: only the newest few stay", () => {
    let s = store([room("501")]);
    for (let i = 0; i < 30; i++) s = saved(s, store([room("501", { roomName: `n${i}` })], [], s.settings), { now: later(i * 60_000) });
    expect(shortenLog(s)).toBe(true);
    expect(readLog(s)).toHaveLength(20);
    expect(shortenLog(s)).toBe(false);
  });
});

describe("in plain words", () => {
  const one = (before: LoggedStore, after: LoggedStore) => readLog(saved(before, after))[0];
  it("says what many rooms were set to when it is one thing", () => {
    const e = one(store([room("1"), room("2"), room("3")]), store([room("1", { department: "ICU" }), room("2", { department: "ICU" }), room("3", { department: "ICU" })]));
    expect(summary(e)).toBe("3 rooms — Department set to ICU");
  });
  it("names the fields when the rooms went different ways", () => {
    const e = one(store([room("1"), room("2")]), store([room("1", { department: "ICU" }), room("2", { roomType: "Storage" })]));
    expect(summary(e)).toBe("2 rooms — Department, Room type changed");
  });
  it("says rooms were added or deleted", () => {
    expect(summary(one(store([room("1")]), store([room("1"), room("2"), room("3")])))).toBe("2 rooms added (2, 3)");
    expect(summary(one(store([room("1"), room("2")]), store([room("1")])))).toBe("Room 2 deleted");
  });
  it("says what happened to a schedule", () => {
    const a = store([room("1"), room("2")], [sched("101", { spaceOrder: ["1"], roomTasks: { 1: ["general-cleaning"] } })]);
    const b = store([room("1"), room("2")], [sched("101", { name: "West", spaceOrder: ["2"], roomTasks: { 2: ["general-cleaning"] } })]);
    expect(summary(one(a, b))).toBe("Schedule 101 West — 1 room put on, 1 room taken off, Name: East → West");
    expect(summary(one(store([], []), store([], [sched("102")])))).toBe("Schedule 102 East created");
    expect(summary(one(store([], [sched("102")]), store([], [])))).toBe("Schedule 102 East deleted");
  });
  it("never shows the app's own stamps as somebody's change", () => {
    const e = one(store([room("1")]), store([room("1", { sysFix: "x", department: "Mechanical" })]));
    expect(summary(e)).toBe("Room 1 — Department: 5 North → Mechanical");
    expect(detailLines(e, (id) => id)).toEqual(["Room 1 — Department: 5 North → Mechanical"]);
  });
  it("lists every change, with room numbers for a schedule's rooms", () => {
    const a = store([room("1"), room("2")], [sched("101", { spaceOrder: ["1"] })]);
    const b = store([room("1", { floorType: "Tile" }), room("2")], [sched("101", { spaceOrder: ["1", "2"] })]);
    expect(detailLines(one(a, b), (id) => "#" + id)).toEqual([
      "Room 1 — Floor type: Carpet → Tile",
      "Schedule 101 East — put on: #2"
    ]);
  });
});

describe("undoing ONE change", () => {
  const entryOf = (before: LoggedStore, after: LoggedStore) => readLog(saved(before, after))[0];

  it("puts the field back and leaves a later change to another field alone", () => {
    const a = store([room("501")]);
    const b = store([room("501", { roomType: "Storage" })]);
    const mistake = entryOf(a, b);
    const now = data(store([room("501", { roomType: "Storage", department: "ICU" })])); // changed since: the department
    const rep = undoEntry(now, mistake, rules);
    expect(rep).toMatchObject({ done: 1, back: ["Room 501"], skipped: [] });
    expect(undoWords(rep)).toEqual({ ok: true, text: "Undone — Room 501 is back the way it was." });
    expect(undoQuestion(rep)).toEqual({ ok: true, text: "This will put Room 501 back the way it was." });
    expect(now.v7.spaces![0]).toMatchObject({ roomType: "Office", department: "ICU" });
  });
  it("leaves a field alone when it has been changed again since, and says so", () => {
    const mistake = entryOf(store([room("501")]), store([room("501", { roomType: "Storage", floorType: "Tile" })]));
    const now = data(store([room("501", { roomType: "Exam Room", floorType: "Tile" })]));
    const rep = undoEntry(now, mistake, rules);
    expect(now.v7.spaces![0]).toMatchObject({ roomType: "Exam Room", floorType: "Carpet" });
    expect(rep.skipped).toEqual([{ label: "Room 501", what: "Room type", why: "it has been changed again since" }]);
    expect(undoWords(rep).text).toBe("Undone — Room 501 is back the way it was. Left alone: Room 501 (Room type) — it has been changed again since.");
    expect(undoQuestion(rep).text).toBe("This will put Room 501 back the way it was. Left alone: Room 501 (Room type) — it has been changed again since.");
  });
  it("says nothing was undone when everything has moved on", () => {
    const mistake = entryOf(store([room("501")]), store([room("501", { roomType: "Storage" })]));
    const now = data(store([room("501", { roomType: "Exam Room" })]));
    const words = undoWords(undoEntry(now, mistake, rules));
    expect(words.ok).toBe(false);
    expect(words.text).toMatch(/^Nothing was undone: Room 501 \(Room type\)/);
  });
  it("is quiet about a field that is already back", () => {
    const mistake = entryOf(store([room("501")]), store([room("501", { roomType: "Storage" })]));
    const words = undoWords(undoEntry(data(store([room("501")])), mistake, rules));
    expect(words).toEqual({ ok: false, text: "Nothing was undone — everything in this change is already back the way it was." });
  });
  it("brings back a deleted room, on the schedule it was on", () => {
    const before = data(store([room("1"), room("2")], [sched("101", { spaceOrder: ["1", "2"], roomTasks: { 1: ["general-cleaning"], 2: ["general-cleaning"] } })]));
    const after = copy(before); deleteSpace(after, "2");
    const mistake = entryOf(before.v7, after.v7);
    expect(summary(mistake)).toBe("Room 2 deleted · Schedule 101 East — 1 room taken off");
    // since then: room 3 was added to the schedule
    const now = copy(after);
    now.v7.spaces!.push(room("3")); now.v7.schedules![0].spaceOrder!.push("3");
    const rep = undoEntry(now, mistake, rules);
    expect(rep.done).toBe(2);
    expect(undoWords(rep).text).toBe("Undone — Room 2 and Schedule 101 East are back the way they were.");
    expect(now.v7.spaces!.map((s) => s.id)).toEqual(["1", "3", "2"]);
    expect(now.v7.schedules![0].spaceOrder).toEqual(["1", "3", "2"]);
    expect(now.v7.schedules![0].roomTasks!["2"]).toEqual(["general-cleaning"]);
  });
  it("takes away a room that was added, and every mention of it", () => {
    const before = store([room("1")], [sched("101")]);
    const mistake = entryOf(before, store([room("1"), room("9")], [sched("101")]));
    const now = data(store([room("1"), room("9")], [sched("101", { spaceOrder: ["9"], roomTasks: { 9: ["general-cleaning"] } })]));
    undoEntry(now, mistake, rules);
    expect(now.v7.spaces!.map((s) => s.id)).toEqual(["1"]);
    expect(now.v7.schedules![0].spaceOrder).toEqual([]);
    expect(now.v7.schedules![0].roomTasks).toEqual({});
  });
  it("takes a box of rooms back off a schedule without touching the ones put on since", () => {
    const before = data(store([room("1"), room("2"), room("3")], [sched("101")]));
    const after = copy(before);
    addRoomsToSchedule(after, rules, "101", ["1", "2"]);
    const mistake = entryOf(before.v7, after.v7);
    const now = copy(after);
    addRoomsToSchedule(now, rules, "101", ["3"]);
    undoEntry(now, mistake, rules);
    expect(now.v7.schedules![0].spaceOrder).toEqual(["3"]);
    expect(Object.keys(now.v7.schedules![0].roomTasks!)).toEqual(["3"]);
  });
  it("brings back a deleted schedule, minus rooms that are gone", () => {
    const before = data(store([room("1"), room("2")], [sched("101", { spaceOrder: ["1", "2"], roomTasks: { 1: ["general-cleaning"], 2: ["general-cleaning"] } })]));
    const after = copy(before); deleteSchedule(after, "101");
    const mistake = entryOf(before.v7, after.v7);
    const now = copy(after); deleteSpace(now, "2");
    expect(undoEntry(now, mistake, rules).done).toBe(1);
    expect(now.v7.schedules![0]).toMatchObject({ id: "101", spaceOrder: ["1"], roomTasks: { 1: ["general-cleaning"] } });
  });
  it("removes a schedule that was created", () => {
    const mistake = entryOf(store([room("1")], []), store([room("1")], [sched("101")]));
    const now = data(store([room("1")], [sched("101")]));
    undoEntry(now, mistake, rules);
    expect(now.v7.schedules).toEqual([]);
  });
  it("works the room's minutes out again after a type goes back", () => {
    const before = data(store([room("1", { roomType: "Office", squareFeet: 400 })]));
    const office = rules.roomTypes.find((t) => t.label === "Office")!;
    const other = rules.roomTypes.find((t) => t.id !== office.id && t.id !== "mechanical-room" && t.label !== "Office")!;
    applyRoomType(before.v7.spaces![0], office.id, rules);
    const after = copy(before);
    applyRoomType(after.v7.spaces![0], other.id, rules);
    const mistake = entryOf(before.v7, after.v7);
    const now = copy(after);
    undoEntry(now, mistake, rules);
    expect(now.v7.spaces![0].roomType).toBe("Office");
    expect(now.v7.spaces![0].estimatedCleaningMinutes).toBe(before.v7.spaces![0].estimatedCleaningMinutes);
  });
  it("undoing the app's Mechanical filing sticks — the app does not file the room again", () => {
    const before = data(store([room("1", { roomName: "PLUMBING", roomType: "Storage" })]));
    const after = copy(before);
    expect(fileBuildingSystems(after, rules)).toBe(1);
    const mistake = entryOf(before.v7, after.v7);
    const now = copy(after);
    undoEntry(now, mistake, rules);
    expect(now.v7.spaces![0]).toMatchObject({ roomType: "Storage", department: "5 North" });
    expect(buildingSystemsPlan(now.v7.spaces!, rules)).toEqual([]);
  });
  it("undoes a merge: the room merged away comes back and the kept room is its old size", () => {
    const before = store([room("1"), room("2")]);
    const after = store([room("1", { squareFeet: 240, mergedFrom: ["2"], mergeParts: [room("1"), room("2")] })]);
    const mistake = entryOf(before, after);
    expect(cantUndo(mistake)).toBe("");
    expect(summary(mistake)).toBe("Room 2 deleted · Room 1 — Square feet: 120 → 240; Merged rooms: (blank) → 1 item");
    const now = data(after);
    expect(undoEntry(now, mistake, rules).done).toBe(2);
    expect(now.v7.spaces!.map((s) => [s.id, s.squareFeet])).toEqual([["1", 120], ["2", 120]]);
    expect(now.v7.spaces![0].mergedFrom).toBeUndefined();
    expect(now.v7.spaces![0].mergeParts).toBeUndefined();
  });
  it("marks the entry undone and writes the undo as an entry of its own — which can be undone too", () => {
    const a = store([room("501")]);
    const b = saved(a, store([room("501", { roomType: "Storage" })]));
    const mistake = readLog(b)[0];
    const d = data(b);
    undoEntry(d, mistake, rules);
    const c = saved(b, d.v7, { undoOf: mistake.id, note: "Undid: x", now: later(60_000) });
    const log = readLog(c);
    expect(log).toHaveLength(2);
    expect(log[0].undone).toEqual({ at: later(60_000).toISOString(), who: "Josh" });
    expect(cantUndo(log[0])).toBe("Already undone");
    expect(log[1]).toMatchObject({ undoOf: mistake.id, note: "Undid: x" });
    expect(cantUndo(log[1])).toBe("");
    const again = data(c);
    undoEntry(again, log[1], rules);
    expect(again.v7.spaces![0].roomType).toBe("Storage");
  });
});

describe("on the device, and between two iPads", () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    (globalThis as unknown as { localStorage: unknown }).localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => { mem.set(k, v); },
      removeItem: (k: string) => { mem.delete(k); }
    };
  });
  const write = (v7: LoggedStore) => mem.set("opsmatrix_v7", JSON.stringify(v7));

  it("saveClassic writes the entry, and saving the same thing twice writes it once", () => {
    write(store([room("501")]));
    const d = loadClassic();
    d.v7.spaces![0].roomType = "Storage";
    saveClassic(d);
    const again = loadClassic(); // the screen's second run of the same change (React runs it twice)
    again.v7.spaces![0].roomType = "Storage";
    saveClassic(again);
    const log = readLog(loadClassic().v7 as LoggedStore);
    expect(log).toHaveLength(1);
    expect(summary(log[0])).toBe("Room 501 — Room type: Office → Storage");
    expect(log[0].role).toBe("owner"); // a device with no sign-in
  });
  it("a first save on an empty device records nothing", () => {
    saveClassic({ v7: store([room("501")]), plans: [], nonSpace: [] } as unknown as ClassicData);
    expect(readLog(loadClassic().v7 as LoggedStore)).toEqual([]);
  });
  it("reading an old room (legacy task field) and saving it back is not a change", () => {
    write(store([{ ...room("501"), spaceTasks: undefined, fusionTasks: ["high-dust"] } as ClassicSpace]));
    saveClassic(loadClassic());
    expect(readLog(loadClassic().v7 as LoggedStore)).toEqual([]);
  });
  it("a device out of room keeps the work and shortens the log", () => {
    let s = store([room("501")]);
    for (let i = 0; i < 40; i++) s = saved(s, store([room("501", { roomName: `n${i}` })], [], s.settings), { now: later(i * 60_000) });
    write(s);
    const d = loadClassic();
    d.v7.spaces![0].roomName = "final";
    let refused = 0;
    const real = localStorage.setItem.bind(localStorage);
    (localStorage as unknown as { setItem: (k: string, v: string) => void }).setItem = (k, v) => {
      if (k === "opsmatrix_v7" && readLog(JSON.parse(v)).length > 20) { refused++; throw new Error("QuotaExceededError"); }
      real(k, v);
    };
    saveClassic(d);
    expect(refused).toBe(1);
    const back = loadClassic();
    expect(back.v7.spaces![0].roomName).toBe("final");
    expect(readLog(back.v7 as LoggedStore)).toHaveLength(20);
  });
  it("both iPads' entries end up in one log", () => {
    const base = saved(store([room("1"), room("2")]), store([room("1", { roomName: "A" }), room("2")]));
    const mine = saved(base, store([room("1", { roomName: "A", floorType: "Tile" }), room("2")], [], base.settings), { now: later(60_000) });
    const theirs = saved(base, store([room("1", { roomName: "A" }), room("2", { department: "ICU" })], [], base.settings), { author: partner, now: later(90_000) });
    const merged = JSON.parse(mergeStore(JSON.stringify(base), JSON.stringify(mine), JSON.stringify(theirs))!);
    const log = readLog(merged);
    expect(log.map((e: HistoryEntry) => e.who)).toEqual(["Josh", "Josh", "Sam"]);
    expect(merged.spaces[0].floorType).toBe("Tile");
    expect(merged.spaces[1].department).toBe("ICU");
  });
  it("a Scheduler's device may add to the log (its other settings are still put back)", () => {
    const base = store([room("1")], [], { orgName: "Fairview", [HISTORY_KEY]: [] });
    const local = saved(base, store([room("1", { roomName: "A" })], [], { orgName: "Mine", [HISTORY_KEY]: [] }), { author: partner });
    const out = JSON.parse(guardMainStore(JSON.stringify(local), JSON.stringify(base)).content);
    expect(out.settings.orgName).toBe("Fairview");
    expect(readLog(out)).toHaveLength(1);
  });
});
