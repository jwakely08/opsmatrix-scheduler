// The 2026-12-08 preload (Josh: "preload the app with these accepted values… break times,
// lunchtimes… room types"): the approved room-type list as the built-in types, each shift's own
// break and lunch, the shift hours — on a new workspace AND brought into a saved one, once,
// without undoing anything somebody set themselves. No tasks or processes come with any of it.
import { describe, it, expect, beforeEach } from "vitest";
import {
  defaultRules, loadRules, saveRules, applyPreload, breaksForShift, productiveFromScope, renamedTypeLabel,
  typeIdFromLabel, typeIdFromLabelStrict, computeMinutes, autoTasksFor, PRELOAD_ID, RULES_KEY, type Rules
} from "./rules";
import { APPROVED_ROOM_TYPES, ROOM_TYPE_CATEGORIES, groupRoomTypes, orderedRoomTypes, OWN_GROUP, UNLISTED_GROUP } from "./approvedTypes";
import { adoptRenamedTypes, preloadShifts, PRELOAD_SHIFTS, type ClassicData, type ClassicSchedule, type ClassicSpace } from "./classicStore";
import { resolveBreaks, scheduleCapacity } from "./scheduleDoc";
import { parseRoverUtterance } from "./roverParse";
import { normalizeRoomType } from "./roomListImport";

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); }
  };
});

/** the workbook's "Room Types" sheet, as written: category → accepted room types */
const WORKBOOK: Record<string, string[]> = {
  "Patient Care": ["Patient Room", "Patient Room Private", "Patient Room Semi-Private", "Critical Care Room", "Trauma Room",
    "Patient Room Restroom", "Shower Room"],
  "Clinical": ["Exam Room", "Procedure Room", "Delivery Room", "Post Partum Room", "Nursery Room", "Pre Op Room", "Post Op Room",
    "PACU Room", "Hyperbaric Spaces"],
  "Surgical": ["Operating Room", "IR Room / Scrub Sink"],
  "Imaging": ["Imaging Room", "Cat-Scan Room", "MRI Room", "PetScan Room"],
  "Laboratory": ["Lab Room", "Decontamination Room", "ER Decontamination Room", "Central Sterile: Clean", "Central Sterile: Dirty"],
  "Clinical Support": ["Nursing Station", "Med Room", "Chart Room", "Pharmacy Room"],
  "Administrative": ["Office", "Conference Room", "Meeting Room", "Meeting Room Setup", "Auditorium"],
  "Staff Amenities": ["Break Room", "Lounge", "Locker Room"],
  "Food Services": ["Kitchenette", "Pantry / Nourishment", "Kitchen", "Cafeteria"],
  "Circulation": ["Corridor", "Waiting Area", "Lobby", "Skyway", "Vestibule", "Open / Shared Areas", "Elevator", "Stairwell"],
  "Public / Spiritual": ["Chapel"],
  "Retail": ["Gift Shop", "Vending Area"],
  "Wellness": ["Fitness Room", "PT / OT Room"],
  "Storage & Supply": ["Linen Room", "Linen Room - Chute", "Supply Room", "Storage", "EVS Closet", "EVS Equipment Room"],
  "Restroom": ["Restroom"],
  "Waste & Utilities": ["Trash Room - Chute", "Compactor / Waste Area", "Hazardous Waste Room", "Electrical Room", "Mechanical", "Dock Area"],
  "Specialty": ["Morgue"],
  "General": ["Other"]
};
const WORKBOOK_LABELS = Object.values(WORKBOOK).flat();

/** a rulebook as an account saved it before 2026-12-08: the 28 built-ins of the day, the three stock breaks */
function savedBefore(): Rules {
  const r = defaultRules();
  const OLD: [string, string][] = [
    ["office", "Office"], ["exam-room", "Exam Room"], ["emergency-room", "Emergency Room"], ["patient-room", "Patient Room"],
    ["lounge", "Lounge"], ["lobby", "Lobby"], ["waiting-room", "Waiting Room"], ["procedure-room", "Procedure Room"],
    ["restroom", "Restroom"], ["operating-room", "Operating Room"], ["corridor", "Corridor"], ["hallway", "Hallway"],
    ["stairwell", "Stairwell"], ["elevator", "Elevator"], ["storage", "Storage"], ["utility-room", "Utility Room"],
    ["locker-room", "Locker Room"], ["conference-room", "Conference Room"], ["nurses-station", "Nurses Station"],
    ["break-room", "Break Room / Kitchen"], ["lab", "Laboratory"], ["clean-utility", "Clean Supply / Med Room"],
    ["mechanical-room", "Mechanical Room"], ["electrical-room", "Electrical Room"], ["data-telecom", "Data / Telecom Room"],
    ["shaft", "Shaft"], ["shell-space", "Shell Space"], ["roof", "Roof"]
  ];
  r.roomTypes = OLD.map(([id, label]) => ({ ...r.roomTypes.find((x) => x.id === id)!, label }));
  r.breaks = [
    { id: "break-am", label: "Morning Break", minutes: 15, start: "9:30 AM", builtIn: true },
    { id: "lunch", label: "Lunch", minutes: 30, start: "12:30 PM", builtIn: true },
    { id: "break-pm", label: "Afternoon Break", minutes: 15, start: "2:00 PM", builtIn: true }
  ];
  r.breakSchedules = [{ id: "bs-a", label: "Break Schedule A", windows: [{ kind: "break", start: "09:00", minutes: 15 }, { kind: "lunch", start: "11:15", minutes: 45 }] }];
  delete r.preload;
  return r;
}
/** what saveRules would have written for it back then */
function storeSaved(r: Rules) {
  store.set(RULES_KEY, JSON.stringify({ ...r, deletedBuiltIns: { tasks: [], roomTypes: [], nonSpaceDefs: [], nonSpaceQualifiers: [] } }));
}
const labels = (r: Rules) => r.roomTypes.map((t) => t.label);

describe("the approved room types are the built-in room types", () => {
  it("every accepted value in the workbook is a room type, spelled as the workbook spells it", () => {
    expect(WORKBOOK_LABELS).toHaveLength(71);
    expect(APPROVED_ROOM_TYPES.map((t) => t.label)).toEqual(WORKBOOK_LABELS);
    const r = defaultRules();
    for (const label of WORKBOOK_LABELS) expect(labels(r), label).toContain(label);
    // no two types share a name or an id
    expect(new Set(labels(r)).size).toBe(r.roomTypes.length);
    expect(new Set(r.roomTypes.map((t) => t.id)).size).toBe(r.roomTypes.length);
  });

  it("the pickers group them by the workbook's categories, in its order", () => {
    const groups = groupRoomTypes(defaultRules().roomTypes);
    // (Elevator Lobby — 2026-12-16, broken out like a corridor — is not in the workbook; it sits after Lobby)
    expect(groups.slice(0, ROOM_TYPE_CATEGORIES.length).map((g) => [g.label, g.types.map((t) => t.label).filter((l) => l !== "Elevator Lobby")])).toEqual(Object.entries(WORKBOOK));
    const circ = groups.find((g) => g.label === "Circulation")!.types.map((t) => t.label);
    expect(circ[circ.indexOf("Lobby") + 1]).toBe("Elevator Lobby");
    // the older built-ins the workbook doesn't list stay, in a group that says so
    expect(groups[groups.length - 1].label).toBe(UNLISTED_GROUP);
    expect(groups[groups.length - 1].types.map((t) => t.label))
      .toEqual(["Emergency Room", "Hallway", "Utility Room", "Data / Telecom Room", "Shaft", "Shell Space", "Roof"]);
  });

  it("a type the account made itself sits between the approved list and the unlisted ones", () => {
    const r = defaultRules();
    r.roomTypes.unshift({ id: "rt-tele", label: "Telemetry Room", frequency: "7x / week" });
    const groups = groupRoomTypes(r.roomTypes);
    expect(groups.find((g) => g.label === OWN_GROUP)!.types.map((t) => t.label)).toEqual(["Telemetry Room"]);
    expect(groups.map((g) => g.label).slice(-2)).toEqual([OWN_GROUP, UNLISTED_GROUP]);
    // however the account's list is stored, the order shown is the approved one
    expect(orderedRoomTypes([...r.roomTypes].reverse()).slice(0, 3).map((t) => t.label))
      .toEqual(["Patient Room", "Patient Room Private", "Patient Room Semi-Private"]);
  });

  it("every type can time a room straight away, and none brings a task with it", () => {
    const r = defaultRules();
    for (const t of r.roomTypes) {
      expect(t.method, t.label).toBe("size");
      expect(Number(t.sqftPerHour), t.label).toBeGreaterThan(0);
      if (t.cleanability !== "non-cleanable") {
        expect(computeMinutes(r, { roomType: t.label, squareFeet: 300, floorType: "Hard floor — finished", spaceTasks: [] }).total, t.label).toBeGreaterThan(0);
      }
    }
    // no approved type that is new gets an automatic task (processes are not part of this preload)
    const before = new Set(savedBefore().roomTypes.map((t) => t.id));
    for (const t of APPROVED_ROOM_TYPES.filter((x) => !before.has(x.id))) {
      expect(autoTasksFor(r, t.id, "Hard floor — finished"), t.label).toEqual([]);
      expect(autoTasksFor(r, t.id, "Carpet"), t.label).toEqual([]);
    }
  });

  it("keeps the ids rooms and schedules already use", () => {
    const ids = new Set(defaultRules().roomTypes.map((t) => t.id));
    for (const t of savedBefore().roomTypes) expect(ids.has(t.id), t.id).toBe(true);
  });
});

describe("a workspace saved before the approved list", () => {
  it("gains every approved type on its next load", () => {
    storeSaved(savedBefore());
    const r = loadRules();
    for (const label of WORKBOOK_LABELS) expect(labels(r), label).toContain(label);
    expect(r.roomTypes).toHaveLength(71 + 7 + 1);   // + Elevator Lobby (2026-12-16)
  });

  it("built-ins nobody renamed take the approved wording; a name somebody chose stays", () => {
    const saved = savedBefore();
    saved.roomTypes.find((t) => t.id === "nurses-station")!.label = "Nurse Desk";
    storeSaved(saved);
    const r = loadRules();
    const label = (id: string) => r.roomTypes.find((t) => t.id === id)!.label;
    expect([label("lab"), label("clean-utility"), label("break-room"), label("waiting-room"), label("mechanical-room")])
      .toEqual(["Lab Room", "Med Room", "Break Room", "Waiting Area", "Mechanical"]);
    expect(label("nurses-station")).toBe("Nurse Desk");
    expect(labels(r)).not.toContain("Nursing Station");
  });

  it("a type the account deleted on purpose stays deleted; the approved ones still arrive", () => {
    const saved = savedBefore();
    saved.roomTypes = saved.roomTypes.filter((t) => t.id !== "roof");
    store.set(RULES_KEY, JSON.stringify({ ...saved, deletedBuiltIns: { roomTypes: ["roof"] } }));
    const r = loadRules();
    expect(labels(r)).not.toContain("Roof");
    expect(labels(r)).toContain("Critical Care Room");
    // …and deleting an approved type later sticks too
    r.roomTypes = r.roomTypes.filter((t) => t.id !== "morgue");
    saveRules(r);
    expect(labels(loadRules())).not.toContain("Morgue");
  });

  it("rooms saved under an old wording are still the same type, and take the approved wording", () => {
    storeSaved(savedBefore());
    const r = loadRules();
    expect(typeIdFromLabel(r, "Laboratory")).toBe("lab");
    expect(typeIdFromLabelStrict(r, "Clean Supply / Med Room")).toBe("clean-utility");
    expect(typeIdFromLabelStrict(r, "Break Room / Kitchen")).toBe("break-room");
    expect(typeIdFromLabelStrict(r, "Nurses Station")).toBe("nurses-station");
    expect(renamedTypeLabel(r, "Laboratory")).toBe("Lab Room");
    expect(renamedTypeLabel(r, "Lab Room")).toBeNull();
    expect(renamedTypeLabel(r, "Kitchen")).toBeNull();
    const spaces: ClassicSpace[] = [
      { id: "a", roomType: "Laboratory", squareFeet: 400 }, { id: "b", roomType: "Nurses Station", squareFeet: 120 },
      { id: "c", roomType: "Office", squareFeet: 150 }, { id: "d", roomType: "", squareFeet: 90 },
      { id: "e", roomType: "Mechanical Room", squareFeet: 800 }
    ] as ClassicSpace[];
    const minutes = spaces.map((sp) => computeMinutes(r, sp).total);
    expect(adoptRenamedTypes(spaces, r)).toBe(3);
    expect(spaces.map((sp) => sp.roomType)).toEqual(["Lab Room", "Nursing Station", "Office", "", "Mechanical"]);
    // same type, same time
    expect(spaces.map((sp) => computeMinutes(r, sp).total)).toEqual(minutes);
    expect(adoptRenamedTypes(spaces, r)).toBe(0);
  });

  it("an account that kept the old name on purpose keeps its rooms under it", () => {
    const saved = savedBefore();
    saved.roomTypes.push({ id: "rt-own-lab", label: "Laboratory", frequency: "7x / week" });
    storeSaved(saved);
    const r = loadRules();
    // its own "Laboratory" is a real type, so the built-in keeps… the approved name, and rooms keep theirs
    expect(typeIdFromLabelStrict(r, "Laboratory")).toBe("rt-own-lab");
    expect(renamedTypeLabel(r, "Laboratory")).toBeNull();
  });
});

describe("break and lunch times, per shift", () => {
  const sched = (shift: string): ClassicSchedule => ({ id: "s-" + shift, num: "1", name: shift, shift, spaceOrder: [], roomTasks: {} } as unknown as ClassicSchedule);
  const hours: Record<string, { start: number; end: number }> = {
    "1st Shift": { start: 7 * 60, end: 15 * 60 + 30 }, "2nd Shift": { start: 16 * 60, end: 30 }, "3rd Shift": { start: 23 * 60, end: 7 * 60 + 30 }
  };

  it("a new workspace starts with each shift's 20-minute paid break and 30-minute unpaid lunch", () => {
    const r = defaultRules();
    expect(r.breaks.map((b) => [b.shift, b.label, b.start, b.minutes, Boolean(b.unpaid)])).toEqual([
      ["1st Shift", "Break", "9:00 AM", 20, false], ["1st Shift", "Lunch", "11:00 AM", 30, true],
      ["2nd Shift", "Break", "6:00 PM", 20, false], ["2nd Shift", "Lunch", "8:00 PM", 30, true],
      ["3rd Shift", "Break", "1:00 AM", 20, false], ["3rd Shift", "Lunch", "3:00 AM", 30, true]
    ]);
    expect(r.breakSchedules.map((b) => [b.label, b.windows.map((w) => `${w.kind} ${w.start} ${w.minutes}${w.unpaid ? " unpaid" : ""}`)])).toEqual([
      ["1st Shift", ["break 09:00 20", "lunch 11:00 30 unpaid"]],
      ["2nd Shift", ["break 18:00 20", "lunch 20:00 30 unpaid"]],
      ["3rd Shift", ["break 01:00 20", "lunch 03:00 30 unpaid"]]
    ]);
  });

  it("a schedule takes its own shift's break and lunch — never another shift's", () => {
    const r = defaultRules();
    for (const [shift, times] of [["1st Shift", [120, 240]], ["2nd Shift", [120, 240]], ["3rd Shift", [120, 240]]] as const) {
      const got = resolveBreaks(r, sched(shift), hours[shift]);
      expect(got.map((b) => b.label), shift).toEqual(["Break", "Lunch"]);
      expect(got.map((b) => b.offset), shift).toEqual([...times]); // two and four hours into the shift
      expect(got.map((b) => b.unpaid), shift).toEqual([false, true]);
      expect(breaksForShift(r, shift).map((b) => b.shift)).toEqual([shift, shift]);
    }
    // a break for everyone still reaches every shift
    r.breaks.push({ id: "huddle", label: "Huddle", minutes: 5, start: "7:05 AM" });
    expect(breaksForShift(r, "1st Shift").map((b) => b.label)).toEqual(["Break", "Lunch", "Huddle"]);
    expect(breaksForShift(r, "2nd Shift").map((b) => b.label)).toEqual(["Break", "Lunch", "Huddle"]);
  });

  it("a schedule's room for work is its shift less ITS breaks — 510 − 20 − 30", () => {
    const r = defaultRules();
    const data = { v7: { spaces: [], schedules: [sched("2nd Shift")], shifts: PRELOAD_SHIFTS }, plans: [], nonSpace: [] } as unknown as ClassicData;
    expect(scheduleCapacity(data, r, data.v7.schedules![0])).toEqual({
      shiftMinutes: 510, paidMinutes: 480, paidBreakMinutes: 20, unpaidBreakMinutes: 30, workMinutes: 460
    });
  });

  it("productive minutes count one shift's paid breaks, not all three shifts'", () => {
    // 480 − one 20-minute paid break − cart setup 15 − teardown 15
    expect(productiveFromScope(defaultRules())).toBe(430);
  });

  it("a saved workspace still on the three stock breaks moves to them; the break schedules are added", () => {
    storeSaved(savedBefore());
    const r = loadRules();
    expect(r.breaks.map((b) => b.id)).toEqual(["shift1-break", "shift1-lunch", "shift2-break", "shift2-lunch", "shift3-break", "shift3-lunch"]);
    expect(r.breakSchedules.map((b) => b.label)).toEqual(["Break Schedule A", "1st Shift", "2nd Shift", "3rd Shift"]);
    expect(r.preload).toBe(PRELOAD_ID);
  });

  it("break times somebody already changed are theirs — left exactly as they are", () => {
    const saved = savedBefore();
    saved.breaks[1].start = "12:00 PM";
    storeSaved(saved);
    expect(loadRules().breaks.map((b) => [b.id, b.start])).toEqual([["break-am", "9:30 AM"], ["lunch", "12:00 PM"], ["break-pm", "2:00 PM"]]);
  });

  it("is brought in ONCE: what is deleted afterwards stays deleted", () => {
    storeSaved(savedBefore());
    const r = loadRules();
    r.breakSchedules = r.breakSchedules.filter((b) => b.label !== "3rd Shift");
    r.breaks = r.breaks.filter((b) => b.shift !== "3rd Shift");
    saveRules(r);
    const again = loadRules();
    expect(again.breakSchedules.map((b) => b.label)).toEqual(["Break Schedule A", "1st Shift", "2nd Shift"]);
    expect(again.breaks).toHaveLength(4);
    // and a stamped rulebook is never touched again, whatever its breaks look like
    const stamped = { ...savedBefore(), preload: PRELOAD_ID };
    expect(applyPreload(stamped).breaks.map((b) => b.id)).toEqual(["break-am", "lunch", "break-pm"]);
  });

  it("a shift's break schedule the account already has is not added twice", () => {
    const saved = savedBefore();
    saved.breakSchedules.push({ id: "bs-intake-2nd-shift", label: "2nd shift", windows: [{ kind: "lunch", start: "19:00", minutes: 30 }] });
    storeSaved(saved);
    expect(loadRules().breakSchedules.map((b) => b.label)).toEqual(["Break Schedule A", "2nd shift", "1st Shift", "3rd Shift"]);
  });
});

describe("shift hours", () => {
  const stock = () => [
    { id: "sh1", name: "1st Shift", code: "1st", start: "7:00 AM", end: "3:30 PM", active: true },
    { id: "sh2", name: "2nd Shift", code: "2nd", start: "3:00 PM", end: "11:30 PM", active: true },
    { id: "sh3", name: "3rd Shift", code: "3rd", start: "11:00 PM", end: "7:30 AM", active: true }
  ];
  const hoursOf = (v7: ClassicData["v7"]) => ((v7 as { shifts?: { start?: string; end?: string }[] }).shifts ?? []).map((s) => `${s.start}–${s.end}`);

  it("a workspace that never saved its shifts gets 7:00–3:30, 4:00–12:30 and 11:00–7:30", () => {
    const v7: ClassicData["v7"] = {};
    expect(preloadShifts(v7, false)).toBe(true);
    expect(hoursOf(v7)).toEqual(["7:00 AM–3:30 PM", "4:00 PM–12:30 AM", "11:00 PM–7:30 AM"]);
    expect(preloadShifts(v7, false)).toBe(false);
  });

  it("the one-time bring-in moves a 2nd shift still on the old stock hours — and only that", () => {
    const v7 = { shifts: stock() } as unknown as ClassicData["v7"];
    expect(preloadShifts(v7, false)).toBe(false); // not the first run: saved shifts are left alone
    expect(preloadShifts(v7, true)).toBe(true);
    expect(hoursOf(v7)).toEqual(["7:00 AM–3:30 PM", "4:00 PM–12:30 AM", "11:00 PM–7:30 AM"]);
  });

  it("hours somebody set are never touched", () => {
    const mine = stock();
    mine[1].start = "2:30 PM"; mine[1].end = "11:00 PM";
    mine[0].start = "6:00 AM"; mine[0].end = "2:30 PM";
    const v7 = { shifts: mine } as unknown as ClassicData["v7"];
    expect(preloadShifts(v7, true)).toBe(false);
    expect(hoursOf(v7)).toEqual(["6:00 AM–2:30 PM", "2:30 PM–11:00 PM", "11:00 PM–7:30 AM"]);
  });
});

describe("the approved names, said out loud and read off a drawing", () => {
  const rules = defaultRules();
  const said = (s: string) => parseRoverUtterance(s, rules).draft;

  it("Rover hears the approved types after 'room type'", () => {
    expect(said("room type critical care room").roomType).toBe("Critical Care Room");
    expect(said("room type patient room private").roomType).toBe("Patient Room Private");
    expect(said("room type patient room").roomType).toBe("Patient Room");
    expect(said("room type patient room restroom").roomType).toBe("Patient Room Restroom");
    expect(said("room type nursing station").roomType).toBe("Nursing Station");
    expect(said("room type nurses station").roomType).toBe("Nursing Station");
    expect(said("room type med room").roomType).toBe("Med Room");
    expect(said("room type ct room").roomType).toBe("Cat-Scan Room");
    expect(said("room type pet scan room").roomType).toBe("PetScan Room");
    expect(said("room type evs closet").roomType).toBe("EVS Closet");
    expect(said("room type janitor closet").roomType).toBe("EVS Closet");
    expect(said("room type waiting area").roomType).toBe("Waiting Area");
    expect(said("room type lab").roomType).toBe("Lab Room");
    expect(said("room type other").roomType).toBe("Other");
  });

  it("…and in the quick form, without 'the other one' turning a room into type Other", () => {
    expect(said("204 pacu room tile").roomType).toBe("PACU Room");
    expect(said("118 kitchenette carpet").roomType).toBe("Kitchenette");
    expect(said("the other exam room 12").roomType).toBe("Exam Room");
    expect(said("room number 12 the other one").roomType).toBeUndefined();
  });

  it("a drawing's shorthand lands on the approved type where the list has one", () => {
    const n = (name: string) => normalizeRoomType(rules, { roomTypes: {}, floorTypes: {} }, name);
    expect(n("CT RM.")).toBe("Cat-Scan Room");   // not Chart Room
    expect(n("CT")).toBe("Cat-Scan Room");       // not Cafeteria
    expect(n("OR")).toBe("Operating Room");      // not Other
    expect(n("MRI")).toBe("MRI Room");
    expect(n("PACU")).toBe("PACU Room");
    expect(n("ICU RM. 4")).toBe("Critical Care Room");
    expect(n("ICU WAITING")).toBe("Waiting Area");
    expect(n("PHARMACY")).toBe("Pharmacy Room");
    expect(n("CHART RM.")).toBe("Chart Room");
    expect(n("SHOWER")).toBe("Shower Room");
    expect(n("LINEN")).toBe("Linen Room");
    expect(n("SOILED LINEN")).toBe("Utility Room"); // soiled stays with soiled
    expect(n("CLEAN UTIL.")).toBe("Supply Room");
    expect(n("HSKPG. CLOS.")).toBe("EVS Closet");
    expect(n("NOURISH.")).toBe("Pantry / Nourishment");
    expect(n("VENDING")).toBe("Vending Area");
    // a room the workbook has no name for is still never guessed
    expect(n("P/R #4")).toBeNull();
  });
});
