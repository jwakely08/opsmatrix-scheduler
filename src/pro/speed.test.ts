import { describe, it, expect } from "vitest";
import {
  defaultRules, typeIdFromLabel, typeIdFromLabelStrict, renamedTypeLabel, roomTypeById, roomTypeOf, fmtNum,
  computeMinutes, type Rules
} from "./rules";
import { spaceIn, spaceById, draftOf, sealDraft, setCoverage, type ClassicData, type ClassicSpace } from "./classicStore";
import { planDays, setScheduleDays, FIVE_DAY } from "./dayPlan";
import { collectWorkspace, storeHash, snapshotFingerprint } from "./workspaceStore";

/**
 * THE SPEED-UP (2026-12-16) must not change one answer. These pin the fast look-ups to the plain
 * walk they replaced — above all after a change made IN PLACE, where a remembered answer would be
 * the easy thing to get wrong.
 */

// the look-up exactly as it was written before the index
const norm = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, "");
const plainFind = (rules: Rules, label: string) => {
  const n = norm(label);
  return rules.roomTypes.find((rt) => norm(rt.label) === n || norm(rt.id) === n)?.id;
};

describe("room-type look-up — same answers as the plain walk", () => {
  it("every type's label and id, in any letter case and with stray marks, finds its type", () => {
    const r = defaultRules();
    for (const rt of r.roomTypes) {
      for (const word of [rt.label, rt.id, rt.label.toUpperCase(), "  " + rt.label.replace(/ /g, "-") + " 2 "]) {
        expect(typeIdFromLabel(r, word)).toBe(plainFind(r, word));
        expect(typeIdFromLabelStrict(r, word)).toBe(plainFind(r, word));
      }
      expect(roomTypeById(r, rt.id)).toBe(r.roomTypes.find((x) => x.id === rt.id));
      expect(roomTypeOf(r, rt.label)).toBe(r.roomTypes.find((x) => x.id === plainFind(r, rt.label)));
    }
  });

  it("an unknown label prices as Office, and is honestly unknown to the strict look-up", () => {
    const r = defaultRules();
    expect(typeIdFromLabel(r, "Zeppelin Hangar")).toBe("office");
    expect(typeIdFromLabelStrict(r, "Zeppelin Hangar")).toBeNull();
    expect(typeIdFromLabelStrict(r, "   ")).toBeNull();
    expect(roomTypeById(r, "no-such-type")).toBeUndefined();
    expect(roomTypeById(r, null)).toBeUndefined();
  });

  it("a type renamed IN PLACE is seen at once — the old name stops matching, the new one starts", () => {
    const r = defaultRules();
    const exam = r.roomTypes.find((x) => x.id === "exam-room")!;
    const was = exam.label;
    expect(typeIdFromLabelStrict(r, "Checkup Bay")).toBeNull();          // remembered as unknown…
    exam.label = "Checkup Bay";                                           // …then the type takes that name
    expect(typeIdFromLabelStrict(r, "Checkup Bay")).toBe("exam-room");
    expect(typeIdFromLabel(r, "Checkup Bay")).toBe("exam-room");
    expect(typeIdFromLabelStrict(r, was)).toBe(plainFind(r, was) ?? typeIdFromLabelStrict(defaultRulesWithout(r, was), was));
  });

  it("a type added or removed IN PLACE is seen at once", () => {
    const r = defaultRules();
    expect(typeIdFromLabel(r, "Hyperbaric Suite")).toBe("office");
    r.roomTypes.push({ ...r.roomTypes[0], id: "hyperbaric", label: "Hyperbaric Suite" });
    expect(typeIdFromLabel(r, "Hyperbaric Suite")).toBe("hyperbaric");
    expect(roomTypeById(r, "hyperbaric")?.label).toBe("Hyperbaric Suite");
    r.roomTypes.pop();
    expect(typeIdFromLabel(r, "Hyperbaric Suite")).toBe("office");
    expect(roomTypeById(r, "hyperbaric")).toBeUndefined();
    // one swapped for another at the same place and length
    const i = r.roomTypes.findIndex((x) => x.id === "office");
    const office = r.roomTypes[i];
    r.roomTypes[i] = { ...office, id: "desk-room", label: "Desk Room" };
    expect(typeIdFromLabelStrict(r, "Desk Room")).toBe("desk-room");
    expect(roomTypeById(r, "office")).toBeUndefined();
  });

  it("two rulebooks never share an answer", () => {
    const a = defaultRules(), b = defaultRules();
    b.roomTypes = b.roomTypes.filter((x) => x.id !== "exam-room");
    expect(typeIdFromLabelStrict(a, "Exam Room")).toBe("exam-room");
    expect(typeIdFromLabelStrict(b, "Exam Room")).toBe(plainFind(b, "Exam Room") ?? null);
    expect(typeIdFromLabelStrict(a, "Exam Room")).toBe("exam-room");
  });

  it("a room under a built-in's old wording still reads as renamed; a current label does not", () => {
    const r = defaultRules();
    const lab = r.roomTypes.find((x) => x.id === typeIdFromLabelStrict(r, "Laboratory"));
    if (lab && lab.label !== "Laboratory") expect(renamedTypeLabel(r, "Laboratory")).toBe(lab.label);
    for (const rt of r.roomTypes) expect(renamedTypeLabel(r, rt.label)).toBeNull();
    expect(renamedTypeLabel(r, "")).toBeNull();
    expect(renamedTypeLabel(r, "Zeppelin Hangar")).toBeNull();
  });

  it("minutes follow a rate changed in place (nothing about the minutes is remembered)", () => {
    const r = defaultRules();
    const room = { id: "x", roomType: "Exam Room", floorType: "Hard floor — finished", squareFeet: 150 } as ClassicSpace;
    const before = computeMinutes(r, room).total;
    const exam = r.roomTypes.find((x) => x.id === "exam-room")!;
    exam.sqftPerHour = (exam.sqftPerHour ?? 4000) / 2;
    expect(computeMinutes(r, room).total).toBeGreaterThan(before);
  });
});

/** the rulebook with nothing carrying this label — to ask what an orphaned label means */
function defaultRulesWithout(r: Rules, label: string): Rules {
  return { ...r, roomTypes: r.roomTypes.filter((x) => norm(x.label) !== norm(label)) };
}

describe("numbers print as before", () => {
  it("fmtNum matches toLocaleString for every digit count the app uses", () => {
    for (const n of [0, 1, 12.5, 999.94, 999.95, 1000, 1234.567, 1234567.891, -42.42, 0.004]) {
      for (const d of [0, 1, 2, 4]) {
        expect(fmtNum(n, d)).toBe((Math.round(n * 10 ** d) / 10 ** d).toLocaleString("en-US", { maximumFractionDigits: d }));
      }
    }
  });
});

function ws(rooms = 5): ClassicData {
  const spaces: ClassicSpace[] = [];
  for (let i = 1; i <= rooms; i++) {
    spaces.push({ id: "r" + i, roomNumber: String(100 + i), roomName: "Exam " + i, roomType: "Exam Room", floorType: "Hard floor — finished", squareFeet: 120, spaceTasks: [] } as ClassicSpace);
  }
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

describe("one room by its id — same answer as walking the list", () => {
  it("finds rooms, and says nothing for an id that is not there", () => {
    const d = ws();
    for (const sp of d.v7.spaces!) expect(spaceById(d, sp.id)).toBe(sp);
    expect(spaceById(d, "gone")).toBeUndefined();
    expect(spaceIn(undefined, "r1")).toBeUndefined();
    expect(spaceIn(d.v7.spaces, null)).toBeUndefined();
  });

  it("keeps up with a list changed in place: added, removed, moved, swapped", () => {
    const d = ws();
    const list = d.v7.spaces!;
    const check = () => { for (const id of ["r1", "r2", "r3", "r4", "r5", "r6", "new", "gone"]) expect(spaceIn(list, id)).toBe(list.find((s) => s.id === id)); };
    check();
    list.push({ ...list[0], id: "r6" }); check();
    list.splice(1, 1); check();                                   // r2 gone, everything after it moved up
    list.reverse(); check();                                      // same length, every place different
    list[0] = { ...list[0], id: "new" }; check();                 // same length, one room swapped for another
    list.length = 0; check();
  });

  it("the first of two rooms sharing an id answers, as find would", () => {
    const d = ws(3);
    d.v7.spaces!.push({ ...d.v7.spaces![0], roomName: "the copy" });
    expect(spaceById(d, "r1")).toBe(d.v7.spaces![0]);
  });
});

describe("a draft of the workspace for one change", () => {
  const withPlans = (): ClassicData => ({ ...ws(), plans: [{ id: "p1", name: "Level 1", image: "data:big", rooms: [] }] as unknown as ClassicData["plans"] });

  it("copies the rooms and schedules, and shares the floor plans when the change leaves them alone", () => {
    const d = withPlans();
    const next = draftOf(d);
    next.v7.spaces![0].roomName = "Changed";
    sealDraft(next);
    expect(d.v7.spaces![0].roomName).toBe("Exam 1");            // the screen's copy is untouched
    expect(next.v7.spaces![0].roomName).toBe("Changed");
    expect(next.plans).toBe(d.plans);                            // not copied: nothing touched them
    expect(Object.getOwnPropertyDescriptor(next, "plans")?.get).toBeUndefined(); // a plain object again
    expect(JSON.parse(JSON.stringify(next)).plans).toEqual(d.plans);
  });

  it("a change that touches the floor plans gets its own copy — the original is never changed", () => {
    const d = withPlans();
    const next = draftOf(d);
    (next.plans[0] as unknown as { name: string }).name = "Renamed";
    sealDraft(next);
    expect((d.plans[0] as unknown as { name: string }).name).toBe("Level 1");
    expect((next.plans[0] as unknown as { name: string }).name).toBe("Renamed");
    expect(next.plans).not.toBe(d.plans);
  });

  it("a change that replaces the floor plans keeps the replacement", () => {
    const d = withPlans();
    const next = draftOf(d);
    next.plans = [];
    sealDraft(next);
    expect(next.plans).toEqual([]);
    expect(d.plans).toHaveLength(1);
  });
});

describe("a schedule's week is remembered only while nothing behind it changes", () => {
  const set = () => {
    const d = ws(6);
    const r: Rules = { ...defaultRules(), breaks: [] };
    r.roomTypes.find((x) => x.id === "exam-room")!.frequency = "3x / week";
    const s = d.v7.schedules![0];
    for (const sp of d.v7.spaces!) setCoverage(d, sp.id, s.id, true, []);
    setScheduleDays(d, r, s.id, FIVE_DAY);
    return { d, r, s: d.v7.schedules![0] };
  };
  const total = (p: ReturnType<typeof planDays>) => Object.values(p!.minutes).reduce((a, b) => a + b, 0);

  it("asked twice with nothing changed, the same week comes back", () => {
    const { d, r, s } = set();
    const a = planDays(d, r, s);
    expect(a).not.toBeNull();
    expect(planDays(d, r, s)).toBe(a);
    // …and a copy of the whole workspace (what every save makes) still gets it
    const copy = JSON.parse(JSON.stringify(d)) as ClassicData;
    expect(planDays(copy, r, copy.v7.schedules![0])).toBe(a);
  });

  it("a room's size, a rate in Scope, a room taken off, a task added: each one is worked out again", () => {
    const { d, r, s } = set();
    const a = planDays(d, r, s);
    d.v7.spaces![0].squareFeet = 900;
    const b = planDays(d, r, s);
    expect(b).not.toBe(a);
    expect(total(b)).toBeGreaterThan(total(a));

    const exam = r.roomTypes.find((x) => x.id === "exam-room")!;
    exam.frequency = "5x / week";
    const c = planDays(d, r, s);
    expect(total(c)).toBeGreaterThan(total(b));

    setCoverage(d, "r6", s.id, false, []);
    const e = planDays(d, r, d.v7.schedules![0]);
    expect(total(e)).toBeLessThan(total(c));

    d.nonSpace.push({ id: "n1", name: "Trash run", hours: 0.5, scheduleId: s.id, roomIds: [], defId: "x", count: 1, minutesPer: 30 });
    expect(total(planDays(d, r, d.v7.schedules![0]))).toBeGreaterThan(total(e));
  });

  it("a schedule with no days picked has no week, remembered or not", () => {
    const d = ws(2);
    const r = defaultRules();
    expect(planDays(d, r, d.v7.schedules![0])).toBeNull();
  });
});

describe("the sync check remembers stores nobody touched", () => {
  const big = (seed: string) => JSON.stringify({ spaces: Array.from({ length: 2000 }, (_, i) => ({ id: seed + i, roomName: "Room " + i })) });

  it("the same content always gets the same hash, and one changed letter gets another", () => {
    const a = big("a");
    const h = storeHash(a);
    expect(storeHash(a)).toBe(h);
    expect(storeHash(JSON.parse(JSON.stringify({ x: a })).x)).toBe(h);   // an equal string that is another object
    const b = a.replace("Room 1999", "Room 199X");
    expect(b.length).toBe(a.length);
    expect(storeHash(b)).not.toBe(h);
    expect(storeHash(a)).toBe(h);
    for (let i = 0; i < 12; i++) storeHash(big("z" + i));                // push it out of the short memory
    expect(storeHash(a)).toBe(h);
  });

  it("the collected workspace follows every save, and never carries the API key", () => {
    const v7 = (name: string) => JSON.stringify({ spaces: [{ id: "r1", roomName: name }], settings: { maxApiKey: "sk-secret", theme: "dark" } });
    const store: Record<string, string> = { opsmatrix_v7: v7("One") };
    const get = (k: string) => store[k] ?? null;
    const a = collectWorkspace(get);
    expect(a.stores.opsmatrix_v7).not.toContain("sk-secret");
    expect(a.stores.opsmatrix_v7).toContain("One");
    expect(collectWorkspace(get).stores.opsmatrix_v7).toBe(a.stores.opsmatrix_v7);
    store.opsmatrix_v7 = v7("Two");
    const b = collectWorkspace(get);
    expect(b.stores.opsmatrix_v7).toContain("Two");
    expect(b.stores.opsmatrix_v7).not.toContain("sk-secret");
    expect(snapshotFingerprint(b.stores)).not.toBe(snapshotFingerprint(a.stores));
    store.opsmatrix_v7 = v7("One");
    expect(snapshotFingerprint(collectWorkspace(get).stores)).toBe(snapshotFingerprint(a.stores));
  });
});
