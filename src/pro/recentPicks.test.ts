import { describe, expect, it } from "vitest";
import { notePick, pickHistory, rankPicks, topPicks, RECENT_KEEP, RECENT_PICKS_KEY } from "./recentPicks";

// Josh, 2026-12-15: "can the most used recently most used options be the first ones that pop up,
// and then we can go categorically down"

function memory() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
}

describe("recently used first", () => {
  it("offers the most picked first, the most recent first on a tie", () => {
    expect(rankPicks(["office", "exam", "office", "corridor", "exam", "office", "storage"]))
      .toEqual(["office", "exam", "storage", "corridor"]);
    expect(rankPicks([])).toEqual([]);
  });

  it("offers five at most, and never a value that is no longer a choice", () => {
    const h = ["a", "b", "c", "d", "e", "f", "g"];
    expect(rankPicks(h)).toEqual(["g", "f", "e", "d", "c"]);
    expect(rankPicks(h, 2)).toEqual(["g", "f"]);
    expect(rankPicks(["gone", "office", "gone"], 5, (v) => v !== "gone")).toEqual(["office"]);
  });

  it("remembers picks per kind on the device, and forgets the oldest past the limit", () => {
    const s = memory();
    notePick("roomType", "exam-room-5x", s);
    notePick("roomType", "office", s);
    notePick("roomType", "exam-room-5x", s);
    notePick("fixtures", 2, s);
    notePick("department", "  Clinic ", s);
    expect(topPicks("roomType", undefined, 5, s)).toEqual(["exam-room-5x", "office"]);
    expect(topPicks("fixtures", undefined, 5, s)).toEqual(["2"]);
    expect(topPicks("department", undefined, 5, s)).toEqual(["Clinic"]);
    for (let i = 0; i < RECENT_KEEP; i++) notePick("roomType", "corridor", s);
    expect(pickHistory("roomType", s)).toHaveLength(RECENT_KEEP);
    expect(topPicks("roomType", undefined, 5, s)).toEqual(["corridor"]);
  });

  it("a blank choice is not a pick, and a broken or missing store is simply empty", () => {
    const s = memory();
    notePick("roomType", "", s);
    notePick("fixtures", undefined, s);
    expect(s.m.size).toBe(0);
    s.m.set(RECENT_PICKS_KEY, "not json");
    expect(topPicks("roomType", undefined, 5, s)).toEqual([]);
    s.m.set(RECENT_PICKS_KEY, JSON.stringify({ roomType: "office" }));
    expect(topPicks("roomType", undefined, 5, s)).toEqual([]);
    expect(topPicks("roomType", undefined, 5, null)).toEqual([]);
    notePick("roomType", "office", null);   // nowhere to remember: no error
  });

  it("zero fixtures is a pick like any other", () => {
    const s = memory();
    notePick("fixtures", 0, s);
    expect(topPicks("fixtures", undefined, 5, s)).toEqual(["0"]);
  });
});
