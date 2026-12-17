// Josh, 2026-12-11: "for scheduling, can we toggle on showing the room type instead of the room
// number on the map view".
import { describe, it, expect } from "vitest";
import { roomLabelText, fitLabel, readRoomLabel, writeRoomLabel, LABEL_SIZES, ROOM_LABEL_MODES } from "./mapLabel";

describe("what a room says on the Max Schedules map", () => {
  const room = { roomNumber: "1104", roomName: "1104 Office", roomType: "Office" };
  it("its number, its room type or its name", () => {
    expect(roomLabelText(room, "number")).toBe("1104");
    expect(roomLabelText(room, "type")).toBe("Office");
    expect(roomLabelText(room, "name")).toBe("1104 Office");
  });
  it("no room goes blank: with no type or no name it says its number", () => {
    expect(roomLabelText({ roomNumber: "1105", roomName: "", roomType: "" }, "type")).toBe("1105");
    expect(roomLabelText({ roomNumber: "1105" }, "name")).toBe("1105");
    expect(roomLabelText({ roomName: "LOBBY" }, "number")).toBe("LOBBY");
    expect(roomLabelText({ roomNumber: "  12 ", roomType: " Patient   Room " }, "type")).toBe("Patient Room");
  });
});

describe("fitting words to the room", () => {
  it("a short word in a wide room is drawn at full size on one line", () => {
    expect(fitLabel("Office", 120)).toEqual({ lines: ["Office"], size: 13 });
  });
  it("two words go on two lines before the letters get small", () => {
    expect(fitLabel("Patient Room", 70)).toEqual({ lines: ["Patient", "Room"], size: 13 });
    expect(fitLabel("Nursing Station", 76)).toEqual({ lines: ["Nursing", "Station"], size: 13 });
  });
  it("the split balances the two lines", () => {
    expect(fitLabel("Patient Room Semi-Private", 110).lines).toEqual(["Patient Room", "Semi-Private"]);
  });
  it("a narrow room gets smaller letters, and at the smallest the words are cut short", () => {
    const small = fitLabel("Restroom", 50);
    expect(small.lines).toEqual(["Restroom"]);
    expect(small.size).toBeLessThan(13);
    const tiny = fitLabel("Decontamination Room", 44);
    expect(tiny.size).toBe(LABEL_SIZES[LABEL_SIZES.length - 1]);
    expect(tiny.lines).toHaveLength(2);
    expect(tiny.lines[0]).toMatch(/…$/);
    for (const ln of tiny.lines) expect(ln.length * tiny.size * 0.58).toBeLessThanOrEqual(44);
  });
  it("never draws wider than the room", () => {
    for (const text of ["Office", "Patient Room Semi-Private", "Central Sterile: Clean", "Open / Shared Areas", "EVS"]) {
      for (const w of [44, 60, 90, 140, 300]) {
        const f = fitLabel(text, w);
        for (const ln of f.lines) expect(ln.length * f.size * 0.58).toBeLessThanOrEqual(w);
      }
    }
  });
});

describe("the device remembers the choice", () => {
  it("room number until somebody picks otherwise", () => {
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    expect(readRoomLabel(s)).toBe("number");
    writeRoomLabel("type", s);
    expect(readRoomLabel(s)).toBe("type");
    m.set("om_sched_room_label", "nonsense");
    expect(readRoomLabel(s)).toBe("number");
    expect(readRoomLabel(null)).toBe("number");
  });
  it("Schedule is one of the choices, and is remembered too", () => {
    expect(ROOM_LABEL_MODES.map((m) => m.label)).toEqual(["Room number", "Room type", "Room name", "Schedule"]);
    const m = new Map<string, string>();
    const s = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } };
    writeRoomLabel("schedule", s);
    expect(readRoomLabel(s)).toBe("schedule");
  });
});
