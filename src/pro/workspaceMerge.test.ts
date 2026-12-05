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
