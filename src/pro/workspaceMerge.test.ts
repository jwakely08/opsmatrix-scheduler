// Two tablets editing one workspace: nothing either walker did is thrown away.
import { describe, it, expect } from "vitest";
import { mergeJson, mergeStore, deepEqual } from "./workspaceMerge";

const room = (id: string, extra: Record<string, unknown> = {}) => ({ id, roomNumber: id, roomType: "Office", floorType: "Carpet", fixtureCount: 0, ...extra });
const v7 = (spaces: unknown[], more: Record<string, unknown> = {}) => ({ spaces, schedules: [], settings: { org: "Fairview" }, ...more });

describe("rooms, record by record", () => {
  const base = v7([room("101"), room("102"), room("103")]);

  it("each walker's room survives", () => {
    const mine = v7([room("101", { roomType: "Exam Room" }), room("102"), room("103")]);
    const theirs = v7([room("101"), room("102"), room("103", { fixtureCount: 2 })]);
    const out = mergeJson(base, mine, theirs) as ReturnType<typeof v7>;
    expect(out.spaces).toEqual([room("101", { roomType: "Exam Room" }), room("102"), room("103", { fixtureCount: 2 })]);
  });

  it("the same room, different fields: both survive", () => {
    const mine = v7([room("101", { floorType: "Hard floor — finished" }), room("102"), room("103")]);
    const theirs = v7([room("101", { fixtureCount: 3 }), room("102"), room("103")]);
    const out = mergeJson(base, mine, theirs) as ReturnType<typeof v7>;
    expect(out.spaces[0]).toEqual(room("101", { floorType: "Hard floor — finished", fixtureCount: 3 }));
  });

  it("the same field on both: this device's", () => {
    const mine = v7([room("101", { roomName: "Mine" }), room("102"), room("103")]);
    const theirs = v7([room("101", { roomName: "Theirs" }), room("102"), room("103")]);
    expect(((mergeJson(base, mine, theirs) as ReturnType<typeof v7>).spaces[0] as { roomName: string }).roomName).toBe("Mine");
  });

  it("a room each added: both there", () => {
    const mine = v7([room("101"), room("102"), room("103"), room("A1")]);
    const theirs = v7([room("101"), room("102"), room("103"), room("B1")]);
    expect((mergeJson(base, mine, theirs) as ReturnType<typeof v7>).spaces.map((r) => (r as { id: string }).id))
      .toEqual(["101", "102", "103", "A1", "B1"]);
  });

  it("a room deleted there and untouched here goes; deleted there but changed here stays", () => {
    const theirs = v7([room("101")]);                                              // they deleted 102 and 103
    const mine = v7([room("101"), room("102"), room("103", { fixtureCount: 9 })]); // I changed 103
    expect((mergeJson(base, mine, theirs) as ReturnType<typeof v7>).spaces).toEqual([room("101"), room("103", { fixtureCount: 9 })]);
  });

  it("a room deleted here and untouched there goes; changed there stays", () => {
    const mine = v7([room("101")]);
    const theirs = v7([room("101"), room("102"), room("103", { roomType: "Lounge" })]);
    expect((mergeJson(base, mine, theirs) as ReturnType<typeof v7>).spaces).toEqual([room("101"), room("103", { roomType: "Lounge" })]);
  });

  it("merging is the same from either tablet, except for who wins a true tie", () => {
    const a = v7([room("101", { roomType: "Exam Room" }), room("102"), room("103")]);
    const b = v7([room("101"), room("102", { floorType: "Hard floor — finished" }), room("103"), room("B1")]);
    const ab = mergeJson(base, a, b) as ReturnType<typeof v7>;
    const ba = mergeJson(base, b, a) as ReturnType<typeof v7>;
    const byId = (x: ReturnType<typeof v7>) => [...x.spaces].sort((p, q) => String((p as { id: string }).id).localeCompare((q as { id: string }).id));
    expect(byId(ab)).toEqual(byId(ba));
  });
});

describe("the rest of a workspace", () => {
  it("settings: a field each", () => {
    const base = v7([], { settings: { org: "Fairview", shift: "7-3" } });
    const mine = v7([], { settings: { org: "Fairview Health", shift: "7-3" } });
    const theirs = v7([], { settings: { org: "Fairview", shift: "7-3:30" } });
    expect((mergeJson(base, mine, theirs) as { settings: unknown }).settings).toEqual({ org: "Fairview Health", shift: "7-3:30" });
  });

  it("a schedule's room order: mine, minus what they removed, plus what they added", () => {
    const base = { roomIds: ["a", "b", "c"] };
    const mine = { roomIds: ["c", "a", "b"] };
    const theirs = { roomIds: ["a", "c", "d"] };
    expect(mergeJson(base, mine, theirs)).toEqual({ roomIds: ["c", "a", "d"] });
  });

  it("a plan's outlines are records by spaceId", () => {
    const base = [{ id: "p1", rooms: [{ spaceId: "101", pts: [1] }, { spaceId: "102", pts: [2] }] }];
    const mine = [{ id: "p1", rooms: [{ spaceId: "101", pts: [9] }, { spaceId: "102", pts: [2] }] }];
    const theirs = [{ id: "p1", rooms: [{ spaceId: "101", pts: [1] }, { spaceId: "102", pts: [2] }, { spaceId: "103", pts: [3] }] }];
    expect(mergeJson(base, mine, theirs)).toEqual(
      [{ id: "p1", rooms: [{ spaceId: "101", pts: [9] }, { spaceId: "102", pts: [2] }, { spaceId: "103", pts: [3] }] }]);
  });

  it("a list that isn't records or ids is taken whole: this device's when both changed", () => {
    expect(mergeJson({ pts: [[0, 0], [1, 1]] }, { pts: [[0, 0], [2, 2]] }, { pts: [[0, 0], [3, 3]] })).toEqual({ pts: [[0, 0], [2, 2]] });
  });
});

describe("whole stores", () => {
  const s = (v: unknown) => JSON.stringify(v);
  const base = s(v7([room("101"), room("102")]));

  it("only one side changed → that side, untouched", () => {
    const theirs = s(v7([room("101", { fixtureCount: 4 }), room("102")]));
    expect(mergeStore(base, base, theirs)).toBe(theirs);
    expect(mergeStore(base, theirs, base)).toBe(theirs);
  });

  it("both changed → combined", () => {
    const mine = s(v7([room("101", { roomType: "Lounge" }), room("102")]));
    const theirs = s(v7([room("101"), room("102", { fixtureCount: 4 })]));
    expect(JSON.parse(mergeStore(base, mine, theirs)!).spaces).toEqual([room("101", { roomType: "Lounge" }), room("102", { fixtureCount: 4 })]);
  });

  it("no base kept on this device: no room is dropped, and where a detail differs the server's wins", () => {
    const mine = s(v7([room("101", { roomType: "Lounge" }), room("A1")]));
    const theirs = s(v7([room("101", { fixtureCount: 4 }), room("B1")]));
    const out = JSON.parse(mergeStore(null, mine, theirs)!);
    expect(out.spaces.map((r: { id: string }) => r.id)).toEqual(["101", "A1", "B1"]);
    // a stale tablet can't wipe out what the other one did…
    expect(out.spaces[0].fixtureCount).toBe(4);
    expect(out.spaces[0].roomType).toBe("Office");
  });

  it("the server has no such store → this device's; this device has none → the server's", () => {
    expect(mergeStore(null, base, null)).toBe(base);
    expect(mergeStore(null, null, base)).toBe(base);
  });

  it("text that isn't JSON (the demo stamp) → this device's", () => {
    expect(mergeStore("classic-demo-v3", "classic-demo-v4:a", "classic-demo-v4:b")).toBe("classic-demo-v4:a");
  });

  it("deepEqual ignores key order", () => {
    expect(deepEqual({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
  });
});

// ── schedules are not undone by somebody else's room work (2026-12-17) ──
describe("a schedule's room order", () => {
  const order = (base: string[], local: string[], server: string[]) =>
    (mergeJson({ o: base }, { o: local }, { o: server }) as { o: string[] }).o;

  it("one device reordered, the other took a room off: the new order, without that room", () => {
    expect(order(["a", "b", "c", "d"], ["a", "c", "d"], ["d", "c", "b", "a"])).toEqual(["d", "c", "a"]);
    expect(order(["a", "b", "c", "d"], ["d", "c", "b", "a"], ["a", "c", "d"])).toEqual(["d", "c", "a"]);
  });
  it("one device reordered, the other swapped a room for another (a merge): the new room sits beside the room it follows there", () => {
    // there: b went, X took its place after a
    expect(order(["a", "b", "c", "d"], ["a", "X", "c", "d"], ["d", "c", "b", "a"])).toEqual(["d", "c", "a", "X"]);
    expect(order(["a", "b", "c", "d"], ["d", "c", "b", "a"], ["a", "X", "c", "d"])).toEqual(["d", "c", "a", "X"]);
  });
  it("a room added at the end there is at the end here, whatever the order here", () => {
    expect(order(["a", "b", "c"], ["c", "b", "a"], ["a", "b", "c", "N"])).toEqual(["c", "b", "a", "N"]);
    expect(order(["a", "b", "c"], ["a", "b", "c", "N"], ["c", "b", "a"])).toEqual(["c", "b", "a", "N"]);
  });
  it("a room added at the very front there is at the front here", () => {
    expect(order(["a", "b", "c"], ["a", "c", "b"], ["N", "a", "b", "c"])).toEqual(["N", "a", "c", "b"]);
  });
  it("both reordered: this device's order stands, with the other's additions and removals", () => {
    expect(order(["a", "b", "c", "d"], ["b", "a", "c", "d"], ["a", "b", "d", "c", "N"])).toEqual(["b", "a", "c", "d", "N"]);
  });
  it("nobody reordered: each device's additions and removals both apply", () => {
    expect(order(["a", "b", "c"], ["a", "c", "L"], ["a", "b", "c", "S"])).toEqual(["a", "c", "L", "S"]);
  });
});

describe("a schedule one device deleted", () => {
  const sched = (over: Record<string, unknown> = {}) => ({ id: "s1", name: "101", shift: "1st", spaceOrder: ["a", "b"], roomTasks: { a: ["x"], b: ["x"] }, dayAuto: { "r:a": [1] }, ...over });
  const merge = (local: unknown[], server: unknown[]) =>
    JSON.parse(mergeStore(JSON.stringify({ schedules: [sched()] }), JSON.stringify({ schedules: local }), JSON.stringify({ schedules: server }), { main: true })!).schedules as { id: string }[];

  it("stays deleted when the other device only holds what the app re-worked on it (duties, days, a room gone)", () => {
    expect(merge([sched({ roomTasks: { a: ["x", "y"], b: ["x"] }, dayAuto: { "r:a": [2] }, updatedAt: "2026-12-17T10:00:00.000Z" })], [])).toEqual([]);
    expect(merge([sched({ spaceOrder: ["a"], roomTasks: { a: ["x"] } })], [])).toEqual([]);
    expect(merge([], [sched({ dayAuto: {} })])).toEqual([]);
  });
  it("comes back when the other device worked on it: renamed, a room added, reordered", () => {
    expect(merge([sched({ name: "101 East" })], [])).toHaveLength(1);
    expect(merge([sched({ spaceOrder: ["a", "b", "c"] })], [])).toHaveLength(1);
    expect(merge([sched({ spaceOrder: ["b", "a"] })], [])).toHaveLength(1);
    expect(merge([], [sched({ shift: "2nd" })])).toHaveLength(1);
  });
  it("outside the main store a record is judged as before: any change keeps it", () => {
    const base = JSON.stringify({ schedules: [sched()] });
    const out = JSON.parse(mergeStore(base, JSON.stringify({ schedules: [sched({ dayAuto: {} })] }), JSON.stringify({ schedules: [] }))!);
    expect(out.schedules).toHaveLength(1);
  });
});

describe("no last-agreed copy: the server's rooms and schedules are the truth", () => {
  const SINCE = "2026-12-17T09:00:00.000Z", BEFORE = "2026-12-16T09:00:00.000Z", AFTER = "2026-12-17T10:00:00.000Z", LATER = "2026-12-17T11:00:00.000Z";
  const merge = (local: unknown, server: unknown, since: string | undefined = SINCE) =>
    JSON.parse(mergeStore(null, JSON.stringify(local), JSON.stringify(server), { main: true, since })!) as { spaces: { id: string; n?: number }[]; schedules: { id: string; spaceOrder: string[] }[] };

  it("a schedule both hold is the server's — order and rooms — when this device has not stamped a change on it since", () => {
    const out = merge(
      { schedules: [{ id: "s", spaceOrder: ["a", "b", "c", "old"], updatedAt: BEFORE }] },
      { schedules: [{ id: "s", spaceOrder: ["c", "b", "a"], updatedAt: AFTER }] });
    expect(out.schedules[0].spaceOrder).toEqual(["c", "b", "a"]);
  });
  it("this device's is kept when it stamped a change after the two last agreed and the server's is no newer", () => {
    const mine = { id: "s", spaceOrder: ["b", "a"], updatedAt: LATER };
    expect(merge({ schedules: [mine] }, { schedules: [{ id: "s", spaceOrder: ["a", "b"], updatedAt: AFTER }] }).schedules[0].spaceOrder).toEqual(["b", "a"]);
    expect(merge({ schedules: [{ ...mine, updatedAt: AFTER }] }, { schedules: [{ id: "s", spaceOrder: ["a", "b"], updatedAt: LATER }] }).schedules[0].spaceOrder).toEqual(["a", "b"]);
  });
  it("only on this device: kept when made or changed since (or when nobody can say), gone when the server knew it and no longer has it", () => {
    const out = merge(
      { spaces: [{ id: "new", updatedAt: AFTER }, { id: "deleted-there", updatedAt: BEFORE }, { id: "no-stamp" }], schedules: [{ id: "old", spaceOrder: [], createdAt: BEFORE }, { id: "mine", spaceOrder: [], createdAt: AFTER }] },
      { spaces: [{ id: "theirs" }], schedules: [] });
    expect(out.spaces.map((r) => r.id).sort()).toEqual(["new", "no-stamp", "theirs"]);
    expect(out.schedules.map((s) => s.id)).toEqual(["mine"]);
  });
  it("with no such moment known, every record either side has is kept and the server's details win (as before)", () => {
    const out = JSON.parse(mergeStore(null, JSON.stringify({ spaces: [{ id: "a", n: 1 }, { id: "b" }] }), JSON.stringify({ spaces: [{ id: "a", n: 2 }, { id: "c" }] }), { main: true })!);
    expect(out.spaces).toEqual([{ id: "a", n: 2 }, { id: "b" }, { id: "c" }]);
  });
});
