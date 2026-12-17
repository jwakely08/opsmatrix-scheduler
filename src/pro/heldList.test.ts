// A list that stays put while you work in it (heldList.ts) — Josh, 2026-12-17: "my partner was
// entering and editing information inside of Max Space and he said the screen jumping was really bad".
import { describe, it, expect } from "vitest";
import { holdIds, holdOrder, scrollNudge } from "./heldList";

const room = (id: string, type = "Office") => ({ id, type });
const isOffice = (r: { type: string }) => r.type === "Office";

describe("which rooms a list shows", () => {
  it("a new question is answered from nothing", () => {
    const all = [room("a"), room("b", "Exam"), room("c")];
    const h = holdIds(null, "type=Office", all, isOffice);
    expect(h.ids).toEqual(["a", "c"]);
    expect([...h.known]).toEqual(["a", "b", "c"]);
    // another question: worked out again
    expect(holdIds(h, "type=Exam", all, (r) => r.type === "Exam").ids).toEqual(["b"]);
  });
  it("the same question keeps a room that was edited out of it — it is still being fixed", () => {
    const h = holdIds(null, "q", [room("a"), room("b"), room("c")], isOffice);
    const edited = [room("a"), room("b", "Exam"), room("c")];
    expect(holdIds(h, "q", edited, isOffice).ids).toEqual(["a", "b", "c"]);
  });
  it("…and STILL keeps it when a room is added somewhere — the count changing is not a new question", () => {
    const h = holdIds(null, "q", [room("a"), room("b"), room("c")], isOffice);
    const next = holdIds(h, "q", [room("a"), room("b", "Exam"), room("c"), room("z", "Exam")], isOffice);
    expect(next.ids).toEqual(["a", "b", "c"]);     // b stays; z does not match, so it is not listed
  });
  it("a room that is new to the workspace and matches joins the list", () => {
    const h = holdIds(null, "q", [room("a"), room("b")], isOffice);
    expect(holdIds(h, "q", [room("n"), room("a"), room("b")], isOffice).ids).toEqual(["a", "b", "n"]);
  });
  it("a room that is gone leaves, and nothing else moves", () => {
    const h = holdIds(null, "q", [room("a"), room("b"), room("c")], isOffice);
    expect(holdIds(h, "q", [room("a"), room("c")], isOffice).ids).toEqual(["a", "c"]);
  });
  it("a room that was there all along and only now matches waits for the next question", () => {
    const h = holdIds(null, "q", [room("a"), room("b", "Exam")], isOffice);
    const next = holdIds(h, "q", [room("a"), room("b", "Office"), room("n")], isOffice);
    expect(next.ids).toEqual(["a", "n"]);
    expect(holdIds(next, "q2", [room("a"), room("b", "Office"), room("n")], isOffice).ids).toEqual(["a", "b", "n"]);
  });
  it("one room added and one taken away in the same breath (the count is the same)", () => {
    const h = holdIds(null, "q", [room("a"), room("b"), room("c")], isOffice);
    expect(holdIds(h, "q", [room("a"), room("c"), room("n")], isOffice).ids).toEqual(["a", "c", "n"]);
  });
});

describe("the order of a list being worked in", () => {
  it("with nothing before, the order is the sort's", () => {
    expect(holdOrder(null, ["a", "b", "c"])).toEqual(["a", "b", "c"]);
  });
  it("the rows that were there keep their places, whatever a fresh sort would say", () => {
    // c was renumbered and would now sort first — it stays third
    expect(holdOrder(["a", "b", "c"], ["c", "a", "b"])).toEqual(["a", "b", "c"]);
  });
  it("a row that is gone leaves", () => {
    expect(holdOrder(["a", "b", "c", "d"], ["a", "c", "d"])).toEqual(["a", "c", "d"]);
  });
  it("a new row goes where the sort puts it, between the rows already there", () => {
    expect(holdOrder(["a", "c", "d"], ["a", "b", "c", "d"])).toEqual(["a", "b", "c", "d"]);
    expect(holdOrder(["b", "c"], ["a", "b", "c"])).toEqual(["a", "b", "c"]);          // at the top
    expect(holdOrder(["a", "b"], ["a", "b", "z"])).toEqual(["a", "b", "z"]);          // at the end
  });
  it("…even when the held rows are no longer in sorted order", () => {
    // held: c, a, b (c was edited). A new row n sorts right after a.
    expect(holdOrder(["c", "a", "b"], ["a", "n", "b", "c"])).toEqual(["c", "a", "n", "b"]);
  });
  it("several new rows keep the sort's order among themselves", () => {
    expect(holdOrder(["a", "d"], ["a", "b", "c", "d", "e"])).toEqual(["a", "b", "c", "d", "e"]);
  });
  it("every row is there exactly once", () => {
    const out = holdOrder(["x", "a", "gone", "b"], ["n1", "a", "n2", "b", "x", "n3"]);
    expect([...out].sort()).toEqual(["a", "b", "n1", "n2", "n3", "x"]);
    expect(new Set(out).size).toBe(out.length);
  });
});

describe("keeping a row where it is on the screen", () => {
  it("says how far to scroll when rows above it came or went", () => {
    expect(scrollNudge(440, 508)).toBe(68);     // a row was added above: scroll down by its height
    expect(scrollNudge(440, 372)).toBe(-68);    // one was taken away
  });
  it("leaves a move too small to see alone", () => {
    expect(scrollNudge(440, 440)).toBe(0);
    expect(scrollNudge(440, 440.4)).toBe(0);
  });
});
