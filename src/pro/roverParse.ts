// ROVER MODE's ears (Josh's spec, 2026-09-01): a walker taps a room and
// speaks its data points — room number, room name, room type, floor type,
// fixtures — either labeled ("room number 101 room type office…") or terse
// ("102 office Dr. Smith's office carpet zero fixtures"). Parsing is LOCAL
// and instant, on purpose: the vocabulary is tiny and known (Scope's room
// types, three floor types, a number), so a grammar fills the fields the
// moment a sentence lands. No AI round-trip, no network, no loading — a
// walk-and-talk pace survives hospital dead zones.
//
// This module is pure so every phrasing can be unit-tested.
import { FLOOR_TYPES } from "./classicStore";
import type { Rules } from "./rules";

export interface RoverDraft {
  roomNumber?: string;
  roomName?: string;
  roomType?: string;      // a Scope label
  floorType?: string;     // one of FLOOR_TYPES
  fixtureCount?: number;
  /** free text — departments are whatever the account calls them */
  department?: string;
}

/** spoken commands that drive the flow instead of filling fields */
export type RoverCommand = "confirm" | "clear" | "cancel" | "undo" | null;

/** the trigger words: say one, then its value ("room number … L123", "room name … elevator 3") */
export type RoverTrigger = "number" | "name" | "type" | "floor" | "department" | "fixtures";

export interface RoverParse {
  draft: RoverDraft;      // ONLY the fields this utterance mentioned
  command: RoverCommand;
  /** the name was said with a label ("room name …", "called …"), not left over */
  nameLabeled?: boolean;
  /**
   * The sentence ended on a trigger with nothing after it ("room name" … pause): the NEXT
   * sentence is that trigger's value. A tablet's recognizer ends a sentence at every pause, and
   * people pause right after the trigger.
   */
  pending?: RoverTrigger;
  /**
   * The type was only read out of a spoken NAME ("room name elevator three" → Elevator): a guess
   * for a room that has no type yet, never a reason to change one that has.
   */
  typeFromName?: boolean;
}

const TRIGGER_WORDS: Record<RoverTrigger, string> = {
  number: "room number", name: "room name", type: "room type", floor: "floor type", department: "department", fixtures: "fixtures"
};
const STARTS_WITH_TRIGGER = /^\s*(?:room (?:number|name|type)|number|name is|named|called|floor type|department|fixtures?)\b/;
const ENDS_ON_TRIGGER: [RegExp, RoverTrigger][] = [
  [/\b(?:room number|number)\s*$/, "number"], [/\b(?:room name|name is|named|called)\s*$/, "name"],
  [/\broom type\s*$/, "type"], [/\bfloor type\s*$/, "floor"], [/\bdepartment(?: is)?\s*$/, "department"],
  [/\bfixtures?\s*$/, "fixtures"]
];

/**
 * What the walker is standing in (Josh, 2026-10-28: Fairview's CAD numbers are "FV4-297" —
 * spoken "F V 4 297", or just "297"). A spoken number lands on the room number it means.
 */
export interface RoverContext {
  /** the open room's number as stored */
  currentNumber?: string;
  /** every room number on this floor */
  floorNumbers?: string[];
}

// ── number words the recognizer sometimes emits instead of digits ──────────
const NUM_WORDS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13,
  fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20
};

const DIGIT_WORDS = new Set(["zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19
};
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

/**
 * Spoken number runs → digits, for runs of 2+ number words: "one oh two" → 102, "two ninety
 * seven" → 297, "four twenty one" → 421, "one hundred two" → 102. A single number word stays a
 * word ("exam room one", "two fixtures" read on their own).
 */
function spokenNumbers(t: string): string {
  const words = t.trim().split(/\s+/);
  const isNum = (w: string) => DIGIT_WORDS.has(w) || w in TEENS || w in TENS || w === "hundred";
  const out: string[] = [];
  for (let i = 0; i < words.length;) {
    let j = i;
    while (j < words.length && isNum(words[j])) j++;
    if (j - i >= 2) {
      let digits = "";
      for (let k = i; k < j;) {
        const w = words[k];
        if (w === "hundred") {
          // "one hundred" → 1·00; "one hundred two" → 102
          const rest = k + 1 < j ? words[k + 1] : "";
          digits += rest && (DIGIT_WORDS.has(rest) && rest !== "oh") ? "0" : rest ? "" : "00";
          k++;
        } else if (w in TENS) {
          const unit = k + 1 < j && DIGIT_WORDS.has(words[k + 1]) && words[k + 1] !== "oh" && words[k + 1] !== "zero" ? NUM_WORDS[words[k + 1]] : null;
          digits += String(TENS[w] + (unit ?? 0));
          k += unit === null ? 1 : 2;
        } else if (w in TEENS) {
          digits += String(TEENS[w]);
          k++;
        } else {
          digits += String(NUM_WORDS[w]);
          k++;
        }
      }
      out.push(digits);
      i = j;
    } else {
      out.push(words[i]);
      i++;
    }
  }
  return " " + out.join(" ") + " ";
}

/** the trigger words as a recognizer sometimes writes them */
const TRIGGER_FIXES: [RegExp, string][] = [
  [/\broom ?(?:numbers?|no|num)\b/g, "room number"],
  [/\broom ?(?:names?)\b/g, "room name"],
  [/\broom ?(?:types?|typed|tight)\b/g, "room type"],
  [/\b(?:floor ?(?:types?|typed|tight)|flooring type|flor type|for type)\b/g, "floor type"]
];

function normalize(text: string): string {
  let t = " " + text.toLowerCase().replace(/#/g, " number ").replace(/[.,!?;:()"']/g, " ")
    // "twenty-three", "one-two-three", "l-one": the words, not one hyphenated lump (codes like 4e-210 keep theirs)
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    // "L-123" is L123: one letter, a dash, digits (a code like 4E-210 starts with a digit and keeps its dash)
    .replace(/(^|\s)([a-z])-(?=\d)/g, "$1$2 ")
    .replace(/\s+/g, " ").trim() + " ";
  for (const [re, to] of TRIGGER_FIXES) t = t.replace(re, to);
  // "one hundred and two" is 102; "M as in Mary" is M
  t = t.replace(/\bhundred and (?=(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b)/g, "hundred ")
    .replace(/\b([a-z]) as in [a-z]+\b/g, "$1");
  return spokenNumbers(t);
}

// ── room numbers as the facility writes them ────────────────────────────────

const alnum = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const digitsOf = (s: string) => s.replace(/\D/g, "");

/**
 * The room number a spoken code means: one on this floor, the open room's own, or as said.
 * Letters that were SAID are part of the number (Josh, 2026-12-08: "if I say a letter, then it
 * includes letters — L123"): "L 123" never lands on a room "123", and "123" never gains an L.
 */
function resolveNumber(letters: string, groups: string[], tail: string, ctx: RoverContext, anyRoom: boolean, asSaid?: string): string | null {
  const said = alnum(letters + groups.join("") + tail);
  const d = digitsOf(groups.join(""));
  const lead = /^[A-Z]+/.exec(said)?.[0] ?? "";
  const cur = String(ctx.currentNumber ?? "").trim();
  // a room matches when the digits said are its digits (or its last ones) and every letter said is its own
  const fits = (n: string, minTail: number) => {
    const an = alnum(n), dn = digitsOf(n);
    if (an === said) return true;
    return !!d && (dn === d || (d.length >= minTail && dn.endsWith(d))) && (!tail || an.endsWith(tail)) && (!lead || an.startsWith(lead));
  };
  // the open room's own number, said in full or by its last digits
  if (cur && fits(cur, 2)) return cur;
  if (!anyRoom) return null;
  const nums = (ctx.floorNumbers ?? []).map((n) => String(n ?? "").trim()).filter(Boolean);
  const exact = nums.filter((n) => alnum(n) === said);
  if (exact.length === 1) return exact[0];
  const hits = nums.filter((n) => fits(n, 3));
  if (hits.length === 1) return hits[0];
  // not on this floor: written the way this floor writes its numbers ("F V 4 3 1 0" → FV4-310)
  const styled = inFloorStyle(letters, d, tail, nums);
  if (styled) return styled;
  if (asSaid) return asSaid;
  // …or as said: "F V 4 297" → FV4-297, "102" → 102, "12 b" → 12B
  const parts = groups.every((g) => /^\d$/.test(g)) ? [groups.join("")] : groups;
  return letters + parts.join("-") + tail;
}

/** the floor's usual number shape ("FV4-297" → letters, 1 digit, dash, 3 digits), filled in */
function inFloorStyle(letters: string, digits: string, tail: string, nums: string[]): string | null {
  if (!nums.length || !digits) return null;
  const shape = (n: string) => n.toUpperCase().replace(/[A-Z]/g, "L").replace(/\d/g, "D");
  const count = new Map<string, number>();
  for (const n of nums) count.set(shape(n), (count.get(shape(n)) ?? 0) + 1);
  const [best] = [...count.entries()].sort((a, b) => b[1] - a[1])[0];
  const m = /^(L*)(D+)-(D+)$/.exec(best);
  if (!m || m[2].length + m[3].length !== digits.length || tail) return null;
  // the letters said, or the ones this floor's numbers of that shape use
  const own = letters || (() => {
    const lead = new Map<string, number>();
    for (const n of nums) if (shape(n) === best) { const l = /^[A-Z]*/.exec(n.toUpperCase())![0]; lead.set(l, (lead.get(l) ?? 0) + 1); }
    return [...lead.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  })();
  if (own.length !== m[1].length) return null;
  return `${own}${digits.slice(0, m[2].length)}-${digits.slice(m[2].length)}`;
}

/**
 * Find the spoken room numbers: a run of number pieces — letters the floor's numbers start with
 * ("f v", "fv"), digit groups, an optional letter tag — that holds a digit.
 */
function codeRuns(t: string, ctx: RoverContext): { start: number; end: number; letters: string; groups: string[]; tail: string }[] {
  const prefixes = new Set<string>();
  for (const n of ctx.floorNumbers ?? []) {
    const m = /^[A-Z]+/.exec(alnum(String(n ?? "")));
    if (m) for (let i = 1; i <= m[0].length; i++) prefixes.add(m[0].slice(0, i));
  }
  const words = t.trim().split(/\s+/);
  const runs: { start: number; end: number; letters: string; groups: string[]; tail: string }[] = [];
  for (let i = 0; i < words.length; i++) {
    let j = i, letters = "";
    // letters in front: single letters ("f v"), or the start of the floor's own prefixes ("fv")
    while (j < words.length && /^[a-z]{1,3}$/.test(words[j]) && prefixes.has((letters + words[j]).toUpperCase())) {
      letters += words[j].toUpperCase();
      j++;
    }
    // one letter said right before the digits belongs to the number too: "L 123" → L123
    if (!letters && j + 1 < words.length && /^[b-hj-z]$/.test(words[j]) && /^\d/.test(words[j + 1])) {
      letters = words[j].toUpperCase();
      j++;
    }
    // then the pieces that carry digits: "4", "297", "4-297", "fv4", "4e-210", "12b"
    const groups: string[] = [];
    while (j < words.length && /^[a-z]{0,3}\d[a-z0-9]*(?:-[a-z0-9]+)*$/.test(words[j])) {
      groups.push(...(/^\d+(?:-\d+)+$/.test(words[j]) ? words[j].split("-") : [words[j].toUpperCase()]));
      j++;
    }
    if (!groups.length) continue;
    let tail = "";
    if (j < words.length && /^[a-z]$/.test(words[j]) && words[j] !== "a" && words[j] !== "i") { tail = words[j].toUpperCase(); j++; }
    runs.push({ start: i, end: j, letters, groups, tail });
    i = j - 1;
  }
  return runs;
}

/** a letter's name as a recognizer writes it ("el 123" = L123) — only ever read right after "room number" */
const LETTER_SOUNDS: Record<string, string> = {
  ay: "A", bee: "B", cee: "C", see: "C", sea: "C", dee: "D", ee: "E", eff: "F", ef: "F", gee: "G", aitch: "H",
  jay: "J", kay: "K", el: "L", ell: "L", em: "M", en: "N", pee: "P", cue: "Q", queue: "Q", ar: "R", are: "R",
  ess: "S", tee: "T", tea: "T", vee: "V", ex: "X", why: "Y", zee: "Z", zed: "Z"
};
/** sounds that are also everyday words: a letter only when a digit follows straight after */
const WEAK_SOUNDS = new Set(["see", "sea", "are", "why", "tea", "ee", "ay", "en", "em", "ex", "be"]);
const SMALL_NUMBERS: Record<string, number> = {
  ...NUM_WORDS, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
};

/**
 * "room number …": the letters and numbers said straight after the trigger, as ONE code — numbers
 * as digits, letters as letters, nothing else ("L one two three" → L123, "one oh two B" → 102B,
 * "4E-210" stays). Stops at the first word that is neither. Returns null when no digit was said.
 */
function labeledCode(words: string[], from: number): { end: number; pieces: string[] } | null {
  const pieces: string[] = [];
  let j = from;
  while (j < words.length && (words[j] === "is" || words[j] === "it's" || words[j] === "its" || words[j] === "the")) j++;
  const digitish = (w: string | undefined) => !!w && (/^\d/.test(w) || /^[a-z]{1,3}\d/.test(w) || (w in SMALL_NUMBERS && w !== "oh"));
  for (; j < words.length; j++) {
    const w = words[j], next = words[j + 1];
    if (/^\d+(?:-\d+)*$/.test(w)) pieces.push(w);
    else if (/^[a-z]{0,3}\d[a-z0-9]*(?:-[a-z0-9]+)*$/.test(w)) pieces.push(w.toUpperCase());
    else if (w in SMALL_NUMBERS && (w !== "oh" || pieces.length > 0)) pieces.push(String(SMALL_NUMBERS[w]));
    else if ((w === "dash" || w === "hyphen") && pieces.length > 0 && digitish(next)) pieces.push("-");
    else if (/^[a-z]$/.test(w)) {
      // "a" and "i" are words unless a number follows ("a 12" = A12) or they close the number
      // ("room number 304 a", "…304 a, room name…"); "12 a big closet" is not 12A
      const closes = pieces.some((x) => /\d/.test(x)) && (next === undefined || next === MARK || next === "room" || next === "floor" || next === "department" || next === "number");
      if ((w === "a" || w === "i") && !digitish(next) && !closes) break;
      pieces.push(w.toUpperCase());
    }
    else if (w in LETTER_SOUNDS && (digitish(next) || (!WEAK_SOUNDS.has(w) && pieces.length > 0))) pieces.push(LETTER_SOUNDS[w]);
    else break;
  }
  while (pieces.length && pieces[pieces.length - 1] === "-") pieces.pop();
  if (!pieces.some((x) => /\d/.test(x))) return null;
  return { end: j, pieces };
}

/** what a count sounds like when the recognizer writes a word instead ("to fixtures" = two) */
const SOUNDS_LIKE: Record<string, number> = { a: 1, won: 1, to: 2, too: 2, tree: 3, free: 3, for: 4, fore: 4, ate: 8 };

/** "seventeen" → 17 for a single count word */
function wordToCount(w: string): number | null {
  if (/^\d+$/.test(w)) return Number(w);
  return w in NUM_WORDS ? NUM_WORDS[w] : null;
}

// ── floor-type vocabulary: what people actually say on a walk ──────────────
const FLOOR_PATTERNS: [RegExp, string][] = [
  [/\bcarpet(ed)?\b/, "Carpet"],
  [/\b(hard floors? unfinished|unfinished(?: hard)? floors?|concrete|bare floors?)\b/, "Hard floor — unfinished"],
  [/\b(hard floors?(?: finished)?|finished(?: hard)? floors?|tiled?|vct|vinyl|linoleum|terrazzo|waxed floors?)\b/, "Hard floor — finished"]
];
/** read only straight after "floor type" */
const FLOOR_AFTER_TRIGGER: [RegExp, string][] = [
  [/\b(carpeting|carpets|rug)\b/, "Carpet"],
  [/\b(cement|unsealed|unfinished|unwaxed|raw|bare)\b/, "Hard floor — unfinished"],
  [/\b(hard(?: ?wood| surface)?|wood|laminate|lvt|lvp|ceramic|porcelain|marble|granite|stone|epoxy|rubber|sheet|resilient|finished)\b/, "Hard floor — finished"]
];
void FLOOR_TYPES; // documented source of the three labels above

// aliases the strict mapper knows, spoken forms included
const TYPE_ALIASES: [string, string][] = [
  ["or room", "Operating Room"], ["operating room", "Operating Room"],
  ["er room", "Emergency Room"], ["emergency room", "Emergency Room"],
  ["patient room", "Patient Room"], ["exam room", "Exam Room"],
  ["isolation room", "Patient Room"],
  ["bathroom", "Restroom"], ["rest room", "Restroom"],
  ["utility room", "Utility Room"],
  ["locker room", "Locker Room"], ["procedure room", "Procedure Room"],
  ["electrical room", "Electrical Room"],
  // the approved list (2026-12-08): the other ways people say its types
  ["waiting room", "Waiting Area"], ["mechanical room", "Mechanical"],
  ["nurses station", "Nursing Station"], ["nurse station", "Nursing Station"], ["nurse s station", "Nursing Station"],
  ["laboratory", "Lab Room"], ["lab", "Lab Room"],
  ["medication room", "Med Room"], ["meds room", "Med Room"],
  ["private patient room", "Patient Room Private"], ["private room", "Patient Room Private"],
  ["semi private patient room", "Patient Room Semi-Private"], ["semi private room", "Patient Room Semi-Private"],
  ["semiprivate room", "Patient Room Semi-Private"],
  ["icu room", "Critical Care Room"], ["i c u room", "Critical Care Room"], ["intensive care room", "Critical Care Room"],
  ["patient restroom", "Patient Room Restroom"], ["patient bathroom", "Patient Room Restroom"],
  ["patient room bathroom", "Patient Room Restroom"],
  ["postpartum room", "Post Partum Room"], ["nursery", "Nursery Room"],
  ["pre op", "Pre Op Room"], ["preop room", "Pre Op Room"], ["pre operative room", "Pre Op Room"],
  ["post op", "Post Op Room"], ["postop room", "Post Op Room"], ["recovery room", "Post Op Room"],
  ["pacu", "PACU Room"], ["hyperbaric room", "Hyperbaric Spaces"], ["hyperbaric space", "Hyperbaric Spaces"],
  ["ir room", "IR Room / Scrub Sink"], ["i r room", "IR Room / Scrub Sink"], ["scrub sink", "IR Room / Scrub Sink"],
  ["interventional radiology room", "IR Room / Scrub Sink"],
  ["ct room", "Cat-Scan Room"], ["c t room", "Cat-Scan Room"], ["ct scan room", "Cat-Scan Room"],
  ["cat scan", "Cat-Scan Room"], ["catscan room", "Cat-Scan Room"],
  ["m r i room", "MRI Room"], ["pet scan room", "PetScan Room"], ["pet scan", "PetScan Room"],
  ["x ray room", "Imaging Room"], ["xray room", "Imaging Room"], ["radiology room", "Imaging Room"],
  ["decon room", "Decontamination Room"], ["er decon room", "ER Decontamination Room"],
  ["emergency decontamination room", "ER Decontamination Room"],
  ["clean central sterile", "Central Sterile: Clean"], ["dirty central sterile", "Central Sterile: Dirty"],
  ["pharmacy", "Pharmacy Room"], ["meeting room set up", "Meeting Room Setup"],
  ["pantry", "Pantry / Nourishment"], ["nourishment room", "Pantry / Nourishment"], ["nourishment", "Pantry / Nourishment"],
  ["open area", "Open / Shared Areas"], ["shared area", "Open / Shared Areas"], ["open shared area", "Open / Shared Areas"],
  ["stairs", "Stairwell"], ["stairway", "Stairwell"], ["stair well", "Stairwell"],
  ["vending", "Vending Area"], ["vending room", "Vending Area"],
  ["gym", "Fitness Room"], ["fitness center", "Fitness Room"],
  ["pt room", "PT / OT Room"], ["ot room", "PT / OT Room"], ["p t o t room", "PT / OT Room"],
  ["physical therapy room", "PT / OT Room"], ["occupational therapy room", "PT / OT Room"], ["therapy room", "PT / OT Room"],
  ["linen chute", "Linen Room - Chute"], ["linen chute room", "Linen Room - Chute"],
  ["supply closet", "Supply Room"], ["storage room", "Storage"],
  ["e v s closet", "EVS Closet"], ["janitor closet", "EVS Closet"], ["janitors closet", "EVS Closet"],
  ["housekeeping closet", "EVS Closet"], ["e v s equipment room", "EVS Equipment Room"],
  ["trash room", "Trash Room - Chute"], ["trash chute", "Trash Room - Chute"], ["trash chute room", "Trash Room - Chute"],
  ["compactor", "Compactor / Waste Area"], ["compactor room", "Compactor / Waste Area"], ["waste area", "Compactor / Waste Area"],
  ["hazardous waste", "Hazardous Waste Room"], ["biohazard room", "Hazardous Waste Room"],
  ["loading dock", "Dock Area"], ["dock", "Dock Area"]
];

/** labels too ordinary a word to be heard as a type in passing — said after "room type" they still count */
const LABELED_ONLY = new Set(["Other"]);

/** every way a room type can be said, longest phrasing first */
function typeVocabulary(rules: Rules): [string, string][] {
  const out: [string, string][] = [];
  for (const rt of rules.roomTypes) {
    const label = rt.label;
    out.push([label.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim(), label]);
  }
  for (const [spoken, label] of TYPE_ALIASES) {
    if (rules.roomTypes.some((rt) => rt.label === label)) out.push([spoken, label]);
  }
  // the recognizer often hears the plural ("offices", "exam rooms") — the same type
  const known = new Set(out.map(([spoken]) => spoken));
  for (const [spoken, label] of [...out]) {
    if (!spoken || spoken.endsWith("s")) continue;
    const plural = spoken + "s";
    if (!known.has(plural)) { known.add(plural); out.push([plural, label]); }
  }
  return out.sort((a, b) => b[0].length - a[0].length);
}

/** left where a floor type or a fixture count was said — so what came BEFORE it can be told from what came after */
const MARK = "¦";

const FILLERS = new Set([
  MARK, "room", "name", "number", "type", "floor", "department", "the", "is", "a", "an", "it",
  "its", "it's", "this", "that", "with", "and", "uh", "um", "of", "for", "has"
]);

/**
 * Parse one utterance. Returns only what was said (merge onto the running
 * draft yourself), plus any spoken command. Handles both the labeled form
 * and the terse form, including "…zero fixtures confirm" in one breath.
 */
export function parseRoverUtterance(text: string, rules: Rules, ctx: RoverContext = {}, carried?: RoverTrigger): RoverParse {
  const draft: RoverDraft = {};
  let command: RoverCommand = null;
  let t = normalize(text);
  // the last sentence ended on a trigger ("room name" … pause): this one is its value
  if (carried && t.trim() && !STARTS_WITH_TRIGGER.test(t) && !/^\s*(confirm(ed)?|save it|clear|start over|reset|cancel|never mind|nevermind|close|undo|undo that|scratch that|take that back)\s*$/.test(t)) {
    t = normalize(TRIGGER_WORDS[carried] + " " + t.trim());
  }
  // a trigger was said: this is dictation, and only "room name" names the room (no loose words)
  const triggered = /\b(?:room (?:number|name|type)|number|name is|named|called|floor type|department)\b/.test(t);
  // …and a sentence that ENDS on a trigger is waiting for its value in the next one
  let pending: RoverTrigger | undefined;

  // spoken commands — alone, or trailing after the data. "confirm" and "save it" always count.
  // "next" and "looks good" are everyday talk too ("who's next?"), so at the end of a sentence
  // they count only when the sentence also carried a detail of the room (decided at the end).
  const cmd = /\b(confirm(ed)?|save it)\s*$/;
  const softCmd = /\b(looks good|next room|next)\s*$/;
  let soft = false;
  if (cmd.test(t)) { command = "confirm"; t = t.replace(cmd, " "); }
  else if (softCmd.test(t)) {
    t = t.replace(softCmd, " ");
    if (!t.trim()) return { draft, command: "confirm" };
    soft = true;
  }
  else if (/^\s*(clear|start over|reset)\s*$/.test(t)) return { draft, command: "clear" };
  else if (/^\s*(cancel|never mind|nevermind|close)\s*$/.test(t)) return { draft, command: "cancel" };
  else if (/^\s*(undo|undo that|scratch that|take that back)\s*$/.test(t)) return { draft, command: "undo" };

  // 0 · department — labeled, BEFORE the room-number step: departments carry
  // digits ("4 east", "med surg 2") and must not donate them to the number.
  // Capture runs to the next labeled section or the end of the utterance.
  const labeledDept = /\bdepartment (?:is )?(.+?)(?= \broom (?:number|name|type)\b| \bfloor type\b| \bnumber\b| \bfixtures?\b|$)/;
  const mDept = labeledDept.exec(t);
  if (mDept) {
    const words = mDept[1].trim().replace(/\s+/g, " ");
    if (words) {
      draft.department = words.split(" ")
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
    }
    t = t.replace(labeledDept, " ");
  }

  // 1 · fixtures — "<n> fixtures", "fixtures <n>", "no fixtures"
  t = t.replace(/\b(no|\d+|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty) (fixtures?|sinks?)\b/,
    (_m, n: string) => {
      draft.fixtureCount = n === "no" ? 0 : wordToCount(n) ?? 0;
      return " ¦ ";
    });
  t = t.replace(/\bfixtures? (?:count )?(?:is |are )?(\d+|zero|none|one|two|three|four|five|six|seven|eight|nine|ten)\b/, (_m, n: string) => {
    draft.fixtureCount = n === "none" ? 0 : wordToCount(n) ?? 0;
    return " ¦ ";
  });
  // a count the recognizer wrote as the word it sounds like: "to fixtures" (two), "for sinks" (four)
  if (draft.fixtureCount === undefined) {
    t = t.replace(/\b(a|won|to|too|tree|free|for|fore|ate) (fixtures?|sinks?)\b/, (_m, n: string) => {
      draft.fixtureCount = SOUNDS_LIKE[n];
      return " ¦ ";
    });
  }

  // a trigger left hanging at the end ("…room name") waits for the next sentence
  for (const [re, kind] of ENDS_ON_TRIGGER) {
    if (re.test(t)) { pending = kind; t = t.replace(re, " "); break; }
  }

  // "room name …" — everything up to the next trigger is the name, taken out BEFORE the other
  // steps so none of them can take its words ("room name elevator three" is not a type and a 3)
  // Said twice in one breath ("room name lobby — no, room name front lobby"), the LAST one counts;
  // that goes for every trigger below too.
  const NAME_TRIGGER = /\b(?:room name|name is|named|called)\b (?:is |it's |its )?(.+?)(?= room (?:type|number|name)\b| number\b| floor type\b| department\b| ¦|\s*$)/g;
  let labeledName = false;
  let nameRaw = "";
  for (const m of [...t.matchAll(NAME_TRIGGER)]) {
    const said = m[1].trim().split(/\s+/).filter((w) => w !== "um" && w !== "uh" && w !== MARK);
    while (said.length && NAME_EDGES.has(said[said.length - 1])) said.pop();
    while (said.length && NAME_EDGES.has(said[0])) said.shift();
    if (!said.length) continue;
    nameRaw = said.join(" ");
    labeledName = true;
  }
  t = t.replace(NAME_TRIGGER, " ");

  // 2 · floor type — keyworded, with or without the "floor type" label. Straight after the
  // trigger more words count ("floor type wood", "floor type LVT") than anywhere else, where
  // "wood" or "stone" is as likely part of a name.
  {
    const parts = t.split(/\bfloor type\b/);
    for (let k = 1; k < parts.length; k++) {
      const said = /^\s*(?:is |it's |its )?((?:[a-z]+ ?){1,3})/.exec(parts[k]);
      if (!said) continue;
      for (const [re, label] of [...FLOOR_PATTERNS, ...FLOOR_AFTER_TRIGGER]) {
        const hit = re.exec(said[1]);
        if (!hit) continue;
        draft.floorType = label; // a later "floor type …" in the same breath replaces this
        parts[k] = " " + said[1].replace(hit[0], " ¦ ") + " " + parts[k].slice(said[0].length);
        break;
      }
    }
    t = parts.join(" ");
  }
  for (const [re, label] of draft.floorType === undefined ? FLOOR_PATTERNS : []) {
    if (re.test(t)) {
      draft.floorType = label;
      t = t.replace(re, " ¦ ");
      break;
    }
  }
  // the floor said at the very end of a name with no trigger of its own ("room name elevator three carpet")
  for (const [re, label] of draft.floorType === undefined && nameRaw.includes(" ") ? FLOOR_PATTERNS : []) {
    const end = new RegExp(re.source + "\\s*$").exec(nameRaw);
    if (!end || !nameRaw.slice(0, end.index).trim()) continue;
    draft.floorType = label;
    nameRaw = nameRaw.slice(0, end.index).trim();
    break;
  }

  // 3 · room number — said after "number", or first thing in the breath ("102 office…",
  // "F V 4 297 patient room…"), matched to this floor's own numbers. Digits further in are the
  // name's ("exam room 2", "med room 4") unless they're the open room's own number said again.
  {
    const words = t.trim().split(/\s+/);
    const runs = codeRuns(t, ctx);
    const lead = (() => { let i = 0; while (i < words.length && FILLERS.has(words[i])) i++; return i; })();
    let taken: { start: number; end: number; value: string } | null = null;
    // the trigger first: "room number" / "number", then the code — letters and digits as said
    const gone = new Set<number>();
    for (let k = 0; k < words.length; k++) {
      if (words[k] !== "number") continue;
      const code = labeledCode(words, k + 1);
      if (!code) continue;
      const said = code.pieces.join("");
      const letters = /^[A-Z]+/.exec(said)?.[0] ?? "";
      const tail = /\d([A-Z])$/.exec(said)?.[1] ?? "";
      const body = said.slice(letters.length, said.length - tail.length);
      const value = resolveNumber(letters, [body], tail, ctx, true, said) ?? said;
      taken = { start: k > 0 && words[k - 1] === "room" ? k - 1 : k, end: code.end, value }; // the last one said counts
      for (let x = taken.start; x < taken.end; x++) gone.add(x);
      k = code.end - 1;
    }
    for (const r of taken ? [] : runs) {
      const labeled = r.start > 0 && words[r.start - 1] === "number";
      const first = r.start === lead || (labeled && words.slice(0, r.start - 1).every((w) => FILLERS.has(w)));
      const value = resolveNumber(r.letters, r.groups, r.tail, ctx, labeled || first);
      if (value === null) continue;
      taken = { start: labeled ? r.start - 1 : r.start, end: r.end, value };
      if (labeled && words[r.start - 2] === "room") taken.start = r.start - 2;
      break;
    }
    if (taken) {
      draft.roomNumber = taken.value;
      for (let x = taken.start; x < taken.end; x++) gone.add(x);
      t = " " + words.filter((_w, x) => !gone.has(x)).join(" ") + " ";
    }
  }

  // 4 · room type — labeled, else the EARLIEST vocabulary hit. Only that
  // first occurrence is consumed, so "office … dr smith's office" keeps the
  // second "office" for the room's NAME.
  const allVocab = typeVocabulary(rules);
  const vocab = allVocab.filter(([, label]) => !LABELED_ONLY.has(label));
  let typed = false;
  let tagged = "";
  let typeFromName = false;
  for (const m of [...t.matchAll(/\broom type (?:is |it's |its )?([a-z][a-z /-]*?)(?=\broom (?:number|name|type)\b|\bnumber\b|¦|$)/g)]) {
    const said = m[1].trim();
    const hit = allVocab.find(([spoken]) => said.startsWith(spoken)) ??
      vocab.find(([spoken]) => said.includes(spoken));
    if (!hit) continue;
    draft.roomType = hit[1]; // the last "room type …" said counts
    const at = m[0].indexOf(hit[0]);
    t = t.replace(m[0].slice(0, at + hit[0].length), " ");
    typed = true;
  }
  if (!typed) {
    let best: { at: number; spoken: string; label: string } | null = null;
    let hits = 0;
    for (const [spoken, label] of vocab) {
      const at = t.indexOf(" " + spoken + " ");
      if (at < 0) continue;
      // count every occurrence of the winning phrase later; here pick earliest
      if (best === null || at < best.at || (at === best.at && spoken.length > best.spoken.length)) {
        best = { at, spoken, label };
      }
    }
    if (best) {
      draft.roomType = best.label;
      const needle = " " + best.spoken + " ";
      for (let i = t.indexOf(needle); i >= 0; i = t.indexOf(needle, i + 1)) hits++;
      // Josh's rule (2026-09-01): one mention can serve BOTH fields. "Dr
      // Smith's office" or "exam room one" names the room WITH its type in
      // the phrase — so when the type phrase appears once and has a real
      // word right before it (…smith's OFFICE) or a short tag right after
      // it (exam room ONE / exam room B), it stays in the room NAME too.
      // Said twice ("office dr smith's office"), the first is the type and
      // only the second belongs to the name — exactly as before.
      const before = t.slice(0, best.at).trim().split(/\s+/).filter(Boolean).pop() ?? "";
      const after = t.slice(best.at + best.spoken.length + 2).trim().split(/\s+/)[0] ?? "";
      const beforeIsWord = !!before && !FILLERS.has(before) && !/^\d/.test(before);
      const afterIsTag = !!after && (/^\d+$/.test(after) || after in NUM_WORDS || /^[a-z]$/.test(after));
      const keepInName = hits === 1 && (beforeIsWord || afterIsTag);
      // "room number L 123, elevator three": a type and its tag name the room even in a trigger sentence
      if (hits === 1 && afterIsTag && !beforeIsWord) tagged = best.spoken + " " + after;
      if (!keepInName) {
        t = t.slice(0, best.at) + " " + t.slice(best.at + best.spoken.length + 1);
      } else {
        // bind the kept phrase into one token so the filler strip below
        // can't eat its "room" ("exam~room" survives, then unbinds)
        t = t.slice(0, best.at + 1) + best.spoken.replace(/ /g, "~") +
          t.slice(best.at + 1 + best.spoken.length);
      }
    }
  }

  // …and a room named for what it is says its type too ("room name elevator three" is an Elevator)
  if (draft.roomType === undefined && nameRaw) {
    const hay = " " + nameRaw + " ";
    let best: { at: number; spoken: string; label: string } | null = null;
    for (const [spoken, label] of vocab) {
      const at = hay.indexOf(" " + spoken + " ");
      if (at < 0) continue;
      if (best === null || at < best.at || (at === best.at && spoken.length > best.spoken.length)) best = { at, spoken, label };
    }
    if (best) { draft.roomType = best.label; typeFromName = true; }
  }

  // 5 · room name — the labeled phrase wins ("room name …", "name is …", "called …", taken above);
  // otherwise the meaningful words left over ("dr smith s office"), minus the talk around them
  if (!nameRaw && triggered && tagged) nameRaw = tagged;
  // Loose words name the room only in the quick form ("102 office dr smith's clinic carpet"):
  // never when a trigger was said, and never from talk that carried no detail of the room.
  // The quick form says the number or the type, or names the room BEFORE its floor or fixtures
  // ("med room 4, carpet"); words after those are talk ("two fixtures, okay let's head down the hall").
  const led = draft.roomNumber !== undefined || draft.roomType !== undefined;
  const carriedDetail = led || draft.floorType !== undefined || draft.fixtureCount !== undefined;
  if (!nameRaw && !triggered && carriedDetail) {
    // "room" after a name word is the name's ("Med Room", "Clean Room"); on its own it's talk
    const left: string[] = [];
    for (const w of t.split(/\s+/)) {
      if (!w) continue;
      if (w === MARK && !led) break;
      if (!FILLERS.has(w) || (w === "room" && left.length > 0 && !TALK.has(left[left.length - 1]))) left.push(w);
    }
    while (left.length && TALK.has(left[0])) left.shift();
    while (left.length && TALK.has(left[left.length - 1])) left.pop();
    // a lone number or number word is never a name
    if (!(left.length === 1 && (/^\d+$/.test(left[0]) || left[0] in NUM_WORDS))) nameRaw = left.join(" ");
  }
  nameRaw = nameRaw.replace(/[~¦]/g, " ").replace(/\s+s\b/g, "'s").replace(/\s+/g, " ").trim();
  // numbers in a name are digits (Josh, 2026-12-08: "elevator three" is Elevator 3)
  nameRaw = nameRaw.split(" ").map((w) => (w in SMALL_NUMBERS && w !== "oh" ? String(SMALL_NUMBERS[w]) : w)).join(" ");
  if (nameRaw) {
    // Title Case, keeping possessives ("dr smith's office" → "Dr Smith's Office")
    draft.roomName = nameRaw.split(" ")
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
  }

  // "…next" / "…looks good" saved the room only if the sentence said something about the room
  if (soft && (draft.roomNumber !== undefined || draft.roomType !== undefined || draft.floorType !== undefined ||
    draft.fixtureCount !== undefined || draft.department !== undefined || labeledName)) {
    command = "confirm";
  } else if (soft) {
    // "who's next?" — a sentence that ends that way and says nothing about the room is someone
    // talking, not a name for it
    return { draft: {}, command: null };
  }

  return { draft, command, ...(labeledName ? { nameLabeled: true } : {}), ...(pending && !command ? { pending } : {}),
    ...(typeFromName ? { typeFromName: true } : {}) };
}

/**
 * The recognizer's guesses for one sentence, best first → the one that reads most like a room's
 * details. A guess that names a room on this floor, a known room type, a floor type or a fixture
 * count beats one that leaves the same sounds over as loose words ("102 offers" vs "102 office").
 * Ties go to the recognizer's own first choice.
 */
export function pickAlternative(alternatives: string[], rules: Rules, ctx: RoverContext = {}, carried?: RoverTrigger): { text: string; parse: RoverParse } {
  const onFloor = new Set((ctx.floorNumbers ?? []).map((n) => alnum(String(n ?? ""))));
  if (ctx.currentNumber) onFloor.add(alnum(ctx.currentNumber));
  let best: { text: string; parse: RoverParse; score: number } | null = null;
  for (const text of alternatives) {
    const parse = parseRoverUtterance(text, rules, ctx, carried);
    const d = parse.draft;
    let score = 0;
    if (d.roomNumber !== undefined) score += onFloor.has(alnum(d.roomNumber)) ? 2 : 1;
    if (d.roomType !== undefined) score += 2;
    if (d.floorType !== undefined) score += 1;
    if (d.fixtureCount !== undefined) score += 1;
    if (d.department !== undefined) score += 1;
    if (parse.command) score += 1;
    // loose words left over as a name count against a guess, unless the name was labeled
    if (d.roomName !== undefined && !parse.nameLabeled) score -= 0.3 * d.roomName.trim().split(/\s+/).length;
    if (best === null || score > best.score) best = { text, parse, score };
  }
  return best ? { text: best.text, parse: best.parse } : { text: "", parse: { draft: {}, command: null } };
}

/** joining words left at either end of a spoken name ("room name lobby and floor type…") */
const NAME_EDGES = new Set(["and", "with", "then", "also", "the", "is", "a", "an", "um", "uh", "plus", "comma", "period"]);

/** talk around the data that never belongs in a room name, at either end of what's left */
const TALK = new Set([
  "okay", "ok", "so", "yeah", "yes", "yep", "alright", "like", "just", "well", "actually", "then",
  "also", "now", "please", "sure", "let's", "lets", "see", "put", "change", "set", "make", "here",
  "there", "um", "uh", "hmm", "oh", "right", "go", "got", "i", "i'm", "im", "we", "you", "to", "be",
  // the "s" of "it's" once its apostrophe is gone
  "s"
]);

/**
 * Merge an utterance's fields onto the running draft (spoken-last wins). With `keepName` (a name
 * was already said for this room), a one-word leftover — a stray word the recognizer caught —
 * doesn't replace it; a labeled name or a longer one does.
 */
export function mergeDraft(base: RoverDraft, add: RoverDraft, opts?: { keepName?: boolean; nameLabeled?: boolean }): RoverDraft {
  const out = { ...base };
  if (add.roomNumber !== undefined) out.roomNumber = add.roomNumber;
  const strayWord = opts?.keepName && !opts.nameLabeled && String(add.roomName ?? "").trim().split(/\s+/).length < 2;
  if (add.roomName !== undefined && !strayWord) out.roomName = add.roomName;
  if (add.roomType !== undefined) out.roomType = add.roomType;
  if (add.floorType !== undefined) out.floorType = add.floorType;
  if (add.fixtureCount !== undefined) out.fixtureCount = add.fixtureCount;
  if (add.department !== undefined) out.department = add.department;
  return out;
}
