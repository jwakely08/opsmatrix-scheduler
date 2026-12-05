// Rover Mode's ears, tested against how people actually talk on a walk.
import { describe, it, expect } from "vitest";
import { defaultRules } from "./rules";
import { parseRoverUtterance, mergeDraft, pickAlternative } from "./roverParse";

const rules = defaultRules();
const parse = (s: string) => parseRoverUtterance(s, rules);

describe("Josh's labeled form", () => {
  it("room number 101 room type office room name Dr. Smith's office floor type carpet zero fixtures", () => {
    const { draft, command } = parse(
      "room number 101 room type office room name Dr. Smith's office floor type carpet zero fixtures");
    expect(draft.roomNumber).toBe("101");
    expect(draft.roomType).toBe("Office");
    expect(draft.roomName).toBe("Dr Smith's Office");
    expect(draft.floorType).toBe("Carpet");
    expect(draft.fixtureCount).toBe(0);
    expect(command).toBeNull();
  });

  it("labels in any order still land", () => {
    const { draft } = parse("floor type carpet room type exam room room number 4E-210 two fixtures");
    expect(draft.roomNumber).toBe("4E-210");
    expect(draft.roomType).toBe("Exam Room");
    expect(draft.floorType).toBe("Carpet");
    expect(draft.fixtureCount).toBe(2);
  });
});

describe("Josh's terse form", () => {
  it("102 office Dr. Smith's office carpet zero fixtures", () => {
    const { draft } = parse("102 office Dr. Smith's office carpet zero fixtures");
    expect(draft.roomNumber).toBe("102");
    expect(draft.roomType).toBe("Office");     // the FIRST office is the type…
    expect(draft.roomName).toBe("Dr Smith's Office"); // …the second stays in the name
    expect(draft.floorType).toBe("Carpet");
    expect(draft.fixtureCount).toBe(0);
  });

  it("310 patient room hard floor 1 fixture", () => {
    const { draft } = parse("310 patient room hard floor 1 fixture");
    expect(draft.roomNumber).toBe("310");
    expect(draft.roomType).toBe("Patient Room");
    expect(draft.floorType).toBe("Hard floor — finished");
    expect(draft.fixtureCount).toBe(1);
  });

  it("multi-word types win over their pieces", () => {
    const { draft } = parse("205 waiting room east waiting tile no fixtures");
    expect(draft.roomType).toBe("Waiting Room");
    expect(draft.floorType).toBe("Hard floor — finished");
    expect(draft.fixtureCount).toBe(0);
  });
});

describe("what recognizers actually emit", () => {
  it("spelled digits: room number one oh two", () => {
    expect(parse("room number one oh two office").draft.roomNumber).toBe("102");
  });

  it("spoken aliases: OR room → Operating Room, bathroom → Restroom", () => {
    expect(parse("12 or room concrete 3 fixtures").draft.roomType).toBe("Operating Room");
    expect(parse("15 bathroom tile two sinks").draft.roomType).toBe("Restroom");
  });

  it("unfinished beats finished when both words appear", () => {
    expect(parse("hard floor unfinished").draft.floorType).toBe("Hard floor — unfinished");
    expect(parse("unfinished floor").draft.floorType).toBe("Hard floor — unfinished");
  });

  it("fixtures forms: 'fixtures 4', 'no fixtures', 'seventeen fixtures'", () => {
    expect(parse("fixtures 4").draft.fixtureCount).toBe(4);
    expect(parse("no fixtures").draft.fixtureCount).toBe(0);
    expect(parse("seventeen fixtures").draft.fixtureCount).toBe(17);
  });
});

describe("voice commands", () => {
  it("bare confirm / next / save it", () => {
    for (const w of ["confirm", "confirmed", "next", "next room", "save it", "looks good"]) {
      expect(parse(w).command).toBe("confirm");
    }
  });

  it("data + trailing confirm in one breath", () => {
    const { draft, command } = parse("102 office carpet zero fixtures confirm");
    expect(command).toBe("confirm");
    expect(draft.roomNumber).toBe("102");
    expect(draft.floorType).toBe("Carpet");
  });

  it("clear and cancel", () => {
    expect(parse("clear").command).toBe("clear");
    expect(parse("start over").command).toBe("clear");
    expect(parse("cancel").command).toBe("cancel");
  });

  it("'confirm' never leaks into the room name", () => {
    const { draft } = parse("102 office confirm");
    expect(draft.roomName ?? "").not.toMatch(/confirm/i);
  });
});

describe("piecewise corrections merge", () => {
  it("speak, then fix one field", () => {
    const first = parse("102 office carpet zero fixtures").draft;
    const fix = parse("room type exam room").draft;
    const merged = mergeDraft(first, fix);
    expect(merged.roomType).toBe("Exam Room");
    expect(merged.roomNumber).toBe("102");   // untouched fields survive
    expect(merged.floorType).toBe("Carpet");
  });

  it("an utterance only carries what it said", () => {
    const { draft } = parse("three fixtures");
    expect(draft.fixtureCount).toBe(3);
    expect(draft.roomNumber).toBeUndefined();
    expect(draft.roomType).toBeUndefined();
    expect(draft.roomName).toBeUndefined();
  });
});

describe("one mention serves both fields (Josh, 2026-09-01)", () => {
  it("'101 Dr Smith's office carpet zero fixtures' — office is the type AND stays in the name", () => {
    const { draft } = parse("101 Dr Smith's office carpet zero fixtures");
    expect(draft.roomNumber).toBe("101");
    expect(draft.roomType).toBe("Office");
    expect(draft.roomName).toBe("Dr Smith's Office");
    expect(draft.floorType).toBe("Carpet");
    expect(draft.fixtureCount).toBe(0);
  });

  it("'12 exam room one tile one fixture' — Exam Room is the type, Exam Room One is the name", () => {
    const { draft } = parse("12 exam room one tile one fixture");
    expect(draft.roomNumber).toBe("12");
    expect(draft.roomType).toBe("Exam Room");
    expect(draft.roomName).toBe("Exam Room One");
    expect(draft.floorType).toBe("Hard floor — finished");
    expect(draft.fixtureCount).toBe(1);
  });

  it("'exam room b' keeps the letter tag in the name", () => {
    const { draft } = parse("14 exam room b carpet");
    expect(draft.roomType).toBe("Exam Room");
    expect(draft.roomName).toBe("Exam Room B");
  });

  it("a bare type mention still leaves the name empty", () => {
    const { draft } = parse("102 office carpet zero fixtures");
    expect(draft.roomType).toBe("Office");
    expect(draft.roomName).toBeUndefined();
  });

  it("two mentions still split cleanly: type from the first, name keeps the second", () => {
    const { draft } = parse("102 office Dr Smith's office carpet zero fixtures");
    expect(draft.roomType).toBe("Office");
    expect(draft.roomName).toBe("Dr Smith's Office");
  });

  it("'102 office dr smith's clinic' — clinic name, office type consumed alone", () => {
    const { draft } = parse("102 office dr smith's clinic carpet");
    expect(draft.roomType).toBe("Office");
    expect(draft.roomName).toBe("Dr Smith's Clinic");
  });
});

// ── department (Josh, 2026-09-13): spoken once, applied to the room; the
// sticky carry-across-rooms behavior lives in RoverMode, the PARSE is here ──
describe("department", () => {
  it("labeled department fills the field, Title Cased", () => {
    const { draft } = parse("department environmental services");
    expect(draft.department).toBe("Environmental Services");
    expect(draft.roomName).toBeUndefined();
  });

  it("a department with digits never donates them to the room number", () => {
    const { draft } = parse("department 4 east room number 102");
    expect(draft.department).toBe("4 East");
    expect(draft.roomNumber).toBe("102");
  });

  it("rides along in a full utterance and survives a trailing confirm", () => {
    const { draft, command } = parse("102 office carpet zero fixtures department imaging confirm");
    expect(draft.roomNumber).toBe("102");
    expect(draft.roomType).toBe("Office");
    expect(draft.department).toBe("Imaging");
    expect(command).toBe("confirm");
  });

  it("department before the other fields leaves them intact", () => {
    const { draft } = parse("department med surg room type patient room room number 214");
    expect(draft.department).toBe("Med Surg");
    expect(draft.roomType).toBe("Patient Room");
    expect(draft.roomNumber).toBe("214");
  });

  it("mergeDraft keeps the last spoken department", () => {
    expect(mergeDraft({ department: "Imaging" }, { department: "Surgery" }).department).toBe("Surgery");
    expect(mergeDraft({ department: "Imaging" }, {}).department).toBe("Imaging");
  });
});

// Josh, 2026-10-28: on Fairview's floors the CAD numbers read "FV4-297" — spoken "F V 4 297", or
// just "297" — and the old ears took the "4" as the number and dumped the rest into the name.
describe("numbers the facility writes, spoken the way people say them", () => {
  const ctx = { currentNumber: "FV4-297", floorNumbers: ["FV4-296", "FV4-297", "FV4-298", "FV4-152B", "FV4-152G", "FV4-001A"] };
  const say = (s: string) => parseRoverUtterance(s, rules, ctx);

  it("'F V 4 297 patient room carpet two fixtures' — the room's own number, nothing in the name", () => {
    const { draft } = say("F V 4 297 patient room carpet two fixtures");
    expect(draft).toEqual({ roomNumber: "FV4-297", roomType: "Patient Room", floorType: "Carpet", fixtureCount: 2 });
  });

  it("just the last digits land on the room's number", () => {
    expect(say("297 patient room").draft.roomNumber).toBe("FV4-297");
    expect(say("room number two ninety seven").draft.roomNumber).toBe("FV4-297");
    expect(say("fv4 297 office").draft).toMatchObject({ roomNumber: "FV4-297", roomType: "Office" });
  });

  it("another number on this floor, said first or labeled, is that room's number", () => {
    expect(say("298 office").draft.roomNumber).toBe("FV4-298");
    expect(say("room number 152 b").draft.roomNumber).toBe("FV4-152B");
  });

  it("the room's number said again later in the breath is not a name", () => {
    const { draft } = say("patient room 297");
    expect(draft.roomNumber).toBe("FV4-297");
    expect(draft.roomName).toBeUndefined();
  });

  it("digits further in belong to the name, never the room number", () => {
    expect(say("exam room 2").draft).toEqual({ roomType: "Exam Room", roomName: "Exam Room 2" });
    expect(say("med room 4 carpet").draft).toEqual({ floorType: "Carpet", roomName: "Med Room 4" });
  });

  it("a number that isn't on this floor is kept as said", () => {
    expect(say("room number F V 4 3 1 0").draft.roomNumber).toBe("FV4-310");
  });
});

describe("only the room's name goes in the name", () => {
  it("talk around the data never becomes the name", () => {
    expect(parse("okay carpet").draft).toEqual({ floorType: "Carpet" });
    expect(parse("so it's hard floor yeah").draft).toEqual({ floorType: "Hard floor — finished" });
    expect(parse("okay").draft).toEqual({});
  });

  it("a lone number is never a name", () => {
    expect(parse("two").draft.roomName).toBeUndefined();
  });

  it("'the name is …' / 'called …' label the name", () => {
    const r = parse("the name is nurse manager office");
    expect(r.draft.roomName).toBe("Nurse Manager Office");
    expect(r.nameLabeled).toBe(true);
    expect(parse("called clean supply").draft.roomName).toBe("Clean Supply");
  });

  it("a stray word can't replace a name already said for this room — a real name can", () => {
    expect(mergeDraft({ roomName: "Nurse Office" }, { roomName: "Hello" }, { keepName: true }).roomName).toBe("Nurse Office");
    expect(mergeDraft({ roomName: "Nurse Office" }, { roomName: "Charge Nurse Office" }, { keepName: true }).roomName).toBe("Charge Nurse Office");
    expect(mergeDraft({ roomName: "Nurse Office" }, { roomName: "Pantry" }, { keepName: true, nameLabeled: true }).roomName).toBe("Pantry");
    expect(mergeDraft({ roomName: "Office" }, { roomName: "Pantry" }).roomName).toBe("Pantry");
  });
});

// Josh, 2026-12-05: "voice to text in Rover is still very, very touchy"
describe("everyday talk is not a command", () => {
  it("'who's next' overheard does not save the room", () => {
    expect(parse("who's next").command).toBeNull();
    expect(parse("that looks good").command).toBeNull();
    expect(parse("who's next").draft).toEqual({}); // …and never names it "Who's"
  });
  it("'next' after the room's details still saves", () => {
    expect(parse("102 office carpet next").command).toBe("confirm");
    expect(parse("exam room looks good").command).toBe("confirm");
  });
  it("'confirm' and 'save it' always count", () => {
    expect(parse("nurse manager confirm").command).toBe("confirm");
    expect(parse("nurse manager save it").command).toBe("confirm");
  });
  it("undo, said alone", () => {
    for (const w of ["undo", "undo that", "scratch that"]) expect(parse(w).command).toBe("undo");
    expect(parse("undo the office").command).toBeNull();
  });
});

describe("counts written as the word they sound like", () => {
  it("to / too / for / a fixtures", () => {
    expect(parse("102 office to fixtures").draft.fixtureCount).toBe(2);
    expect(parse("restroom for sinks").draft.fixtureCount).toBe(4);
    expect(parse("office with a sink").draft.fixtureCount).toBe(1);
    expect(parse("fixtures none").draft.fixtureCount).toBe(0);
  });
  it("a real count wins over a sound-alike", () => {
    const { draft } = parse("3 fixtures for the office");
    expect(draft.fixtureCount).toBe(3);
  });
  it("the sound-alike never lands in the name", () => {
    expect(parse("102 office to fixtures").draft.roomName ?? "").toBe("");
  });
});

describe("plurals are the same room type", () => {
  it("offices, exam rooms, restrooms", () => {
    expect(parse("102 offices carpet").draft.roomType).toBe("Office");
    expect(parse("12 exam rooms").draft.roomType).toBe("Exam Room");
    expect(parse("restrooms tile").draft.roomType).toBe("Restroom");
  });
});

describe("the recognizer's other guesses", () => {
  const ctx = { currentNumber: "101", floorNumbers: ["101", "102", "103"] };
  it("a guess with a real room type beats one that leaves loose words", () => {
    const { text, parse: p } = pickAlternative(["102 offers carpet", "102 office carpet"], rules, ctx);
    expect(text).toBe("102 office carpet");
    expect(p.draft.roomType).toBe("Office");
    expect(p.draft.roomName).toBeUndefined();
  });
  it("a guess that names a room on this floor beats one that doesn't", () => {
    const { parse: p } = pickAlternative(["1 oh 9 office", "103 office"], rules, ctx);
    expect(p.draft.roomNumber).toBe("103");
  });
  it("ties go to the recognizer's first choice", () => {
    expect(pickAlternative(["102 office", "102 lounge"], rules, ctx).text).toBe("102 office");
  });
  it("one guess is just that guess", () => {
    expect(pickAlternative(["carpet"], rules, ctx).parse.draft.floorType).toBe("Carpet");
  });
});
