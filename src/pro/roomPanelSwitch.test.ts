// Josh, 2026-12-11: the room panel beside the map "able to be toggled on and off from popping up",
// "in both space and scheduling".
import { describe, it, expect } from "vitest";
import { readRoomPanel, writeRoomPanel, ROOM_PANEL_KEYS } from "./roomPanelSwitch";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, m };
};

describe("▤ Room details — on / off", () => {
  it("is on until somebody switches it off", () => {
    const s = mem();
    expect(readRoomPanel("spaces", s)).toBe(true);
    expect(readRoomPanel("map", s)).toBe(true);
  });
  it("each map remembers its own switch", () => {
    const s = mem();
    writeRoomPanel("map", false, s);
    expect(readRoomPanel("map", s)).toBe(false);
    expect(readRoomPanel("spaces", s)).toBe(true);
    writeRoomPanel("spaces", false, s);
    writeRoomPanel("map", true, s);
    expect([readRoomPanel("spaces", s), readRoomPanel("map", s)]).toEqual([false, true]);
    expect(ROOM_PANEL_KEYS.spaces).not.toBe(ROOM_PANEL_KEYS.map);
  });
  it("a device with storage switched off just leaves the panel on", () => {
    const broken = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    expect(readRoomPanel("spaces", broken)).toBe(true);
    expect(() => writeRoomPanel("spaces", false, broken)).not.toThrow();
    expect(readRoomPanel("map", null)).toBe(true);
  });
});
