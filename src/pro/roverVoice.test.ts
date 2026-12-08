// Rover Mode's microphone, driven by pretend recognizers that misbehave the ways an iPad's does.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { RoverVoice, QUIET_MS, SETTLE_MS, undouble, type RecognizerLike, type RecognizerEvent, type VoiceState } from "./roverVoice";

type FakeResult = { texts: string[]; isFinal: boolean };

class FakeRec implements RecognizerLike {
  lang = ""; continuous = false; interimResults = false; maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: RecognizerEvent) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onaudioend: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onspeechend: (() => void) | null = null;
  starts = 0; stopped = false; aborted = false;
  refuseStart = false;
  results: FakeResult[] = [];
  start() {
    if (this.refuseStart) throw Object.assign(new Error("no"), { name: "InvalidStateError" });
    this.starts++; this.results = [];
  }
  stop() { this.stopped = true; }
  abort() { this.aborted = true; }
  // ── what the device does ──
  begin() { this.onstart?.(); }
  private fire(from: number) {
    const results = this.results.map((r) => Object.assign(r.texts.map((t) => ({ transcript: t })), { isFinal: r.isFinal }));
    this.onresult?.({ resultIndex: from, results } as unknown as RecognizerEvent);
  }
  /** the words so far of the sentence being said (not finished) */
  saying(text: string) {
    const last = this.results[this.results.length - 1];
    if (last && !last.isFinal) last.texts = [text]; else this.results.push({ texts: [text], isFinal: false });
    this.fire(this.results.length - 1);
  }
  /** the device finishes the sentence being said (or hands over a whole new one) */
  finish(text: string, ...others: string[]) {
    const last = this.results[this.results.length - 1];
    if (last && !last.isFinal) { last.texts = [text, ...others]; last.isFinal = true; }
    else this.results.push({ texts: [text, ...others], isFinal: true });
    this.fire(this.results.length - 1);
  }
  /** set one result outright — for the odd things devices do */
  put(idx: number, text: string, isFinal: boolean) {
    this.results[idx] = { texts: [text], isFinal };
    this.fire(idx);
  }
  end() { this.onend?.(); }
  fail(error: string) { this.onerror?.({ error }); }
}

function rig(opts: { keepOpen?: boolean; none?: boolean; alternatives?: number } = {}) {
  const recs: FakeRec[] = [];
  const states: VoiceState[] = [];
  const whys: string[] = [];
  const finals: { alts: string[]; replacesLast: boolean }[] = [];
  const interims: string[] = [];
  const log: string[] = [];
  let keepOpen = !!opts.keepOpen;
  let prepare: ((r: FakeRec) => void) | null = null;
  const voice = new RoverVoice({
    make: () => { if (opts.none) return null; const r = new FakeRec(); prepare?.(r); recs.push(r); return r; },
    onState: (s, why) => { states.push(s); whys.push(why ?? ""); },
    onInterim: (t) => interims.push(t),
    onFinal: (alts, replacesLast) => finals.push({ alts, replacesLast }),
    keepOpen: () => keepOpen,
    alternatives: opts.alternatives,
    onLog: (line) => log.push(line)
  });
  return {
    voice, recs, states, whys, finals, interims, log, last: () => recs[recs.length - 1],
    said: () => finals.map((f) => f.alts[0]),
    setKeep: (k: boolean) => { keepOpen = k; }, onMake: (f: (r: FakeRec) => void) => { prepare = f; }
  };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the mic says what it is really doing", () => {
  it("is 'starting' until the device says it's hearing, then 'listening'", () => {
    const r = rig();
    r.voice.open();
    expect(r.states).toEqual(["starting"]);
    expect(r.last().continuous).toBe(true);
    expect(r.last().interimResults).toBe(true);
    r.last().begin();
    expect(r.states).toEqual(["starting", "listening"]);
  });

  it("asks for extra guesses only where told to (an iPad's recognizer is left as it comes)", () => {
    const a = rig(); a.voice.open();
    expect(a.last().maxAlternatives).toBe(1);
    const b = rig({ alternatives: 3 }); b.voice.open();
    expect(b.last().maxAlternatives).toBe(3);
  });

  it("a device with no recognizer is 'unsupported'", () => {
    const r = rig({ none: true });
    r.voice.open();
    expect(r.voice.current).toBe("unsupported");
    expect(r.voice.isOpen).toBe(false);
  });

  it("a blocked microphone is 'denied' and is not tried again", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().fail("not-allowed");
    expect(r.voice.current).toBe("denied");
    vi.advanceTimersByTime(5000);
    expect(r.recs.length).toBe(1);
  });

  it("no connection / no microphone say so", () => {
    const a = rig(); a.voice.open(); a.last().fail("network");
    expect(a.voice.current).toBe("trouble"); expect(a.whys[a.whys.length - 1]).toBe("no-connection");
    const b = rig(); b.voice.open(); b.last().fail("audio-capture");
    expect(b.voice.current).toBe("trouble"); expect(b.whys[b.whys.length - 1]).toBe("no-microphone");
  });

  it("one that never starts hearing is replaced, and after three tries says so", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    vi.advanceTimersByTime(4300);
    expect(r.recs.length).toBe(2);
    expect(r.recs[0].aborted).toBe(true);
    expect(r.voice.current).toBe("starting");
    r.last().begin(); // the second one works
    expect(r.voice.current).toBe("listening");
    vi.advanceTimersByTime(60000);
    expect(r.recs.length).toBe(2);

    const dead = rig({ keepOpen: true });
    dead.voice.open();
    vi.advanceTimersByTime(20000);
    expect(dead.voice.current).toBe("trouble");
    expect(dead.whys[dead.whys.length - 1]).toBe("wont-stay-on");
    expect(dead.recs.length).toBe(3);
  });
});

describe("it closes itself when it's quiet", () => {
  it("turns off after the quiet time with nothing heard", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(QUIET_MS - 600);
    expect(r.voice.isOpen).toBe(true);
    vi.advanceTimersByTime(1200);
    expect(r.voice.isOpen).toBe(false);
    expect(r.voice.current).toBe("off");
    expect(r.whys[r.whys.length - 1]).toBe("quiet");
    expect(r.last().aborted).toBe(true);
  });

  it("gives the walker time to look at the room first — 15 seconds, not 7", () => {
    expect(QUIET_MS).toBeGreaterThanOrEqual(15000);
  });

  it("talking keeps it open — the quiet time counts from the last word", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(QUIET_MS - 1000);
    r.last().finish("room number 12");
    vi.advanceTimersByTime(QUIET_MS - 1000);
    expect(r.voice.isOpen).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(r.voice.isOpen).toBe(false);
  });

  it("'keep listening' never closes it", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(QUIET_MS * 10);
    expect(r.voice.isOpen).toBe(true);
  });

  it("nothing said after it closes is heard", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    r.voice.close();
    rec.finish("who's next");
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(0);
  });
});

describe("the iPad ends at every pause", () => {
  it("the same recognizer goes straight back on, showing 'starting' in the gap", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(2000);
    r.last().finish("102 office");
    r.last().end();
    expect(r.voice.current).toBe("starting");
    expect(r.recs.length).toBe(1);
    expect(r.last().starts).toBe(2); // no waiting: the first words of the next sentence are not lost
    r.last().begin();
    expect(r.voice.current).toBe("listening");
    r.last().finish("carpet");
    expect(r.said()).toEqual(["102 office", "carpet"]);
  });

  it("one that refuses to go back on is replaced by a new one", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(2000);
    r.last().refuseStart = true;
    r.last().end();
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(200);
    expect(r.recs.length).toBe(2);
    r.last().begin(); r.last().finish("carpet");
    expect(r.said()).toEqual(["carpet"]);
  });

  it("a recognizer that ends the moment it starts is stopped, not retried forever", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 10 && r.voice.isOpen; i++) { r.last().end(); vi.advanceTimersByTime(700); }
    expect(r.voice.isOpen).toBe(false);
    expect(r.voice.current).toBe("trouble");
    expect(r.whys[r.whys.length - 1]).toBe("wont-stay-on");
    expect(r.recs.length).toBe(4);
  });

  it("quick silent ends between real sentences don't count against it", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 12; i++) {
      r.last().begin(); r.last().finish("room number " + i); r.last().end(); vi.advanceTimersByTime(700);
    }
    expect(r.voice.isOpen).toBe(true);
    expect(r.finals.length).toBe(12);
  });

  it("words it heard but never finished before stopping are still handed over — once", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room name elevator three");
    r.last().end();
    expect(r.said()).toEqual(["room name elevator three"]);
    r.last().begin();
    vi.advanceTimersByTime(3000);
    expect(r.finals.length).toBe(1);
  });
});

// Josh, 2026-12-08: "it just kept listening … it didn't really work at all"
describe("an iPad that never says a sentence is finished", () => {
  it("words that stop changing are taken as said", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("room");
    vi.advanceTimersByTime(300);
    r.last().saying("room number L");
    vi.advanceTimersByTime(300);
    r.last().saying("room number L 123");
    expect(r.finals.length).toBe(0); // still talking
    vi.advanceTimersByTime(SETTLE_MS - 300);
    expect(r.finals.length).toBe(0);
    vi.advanceTimersByTime(500);
    expect(r.finals).toEqual([{ alts: ["room number L 123"], replacesLast: false }]);
    expect(r.interims[r.interims.length - 1]).toBe("");
    vi.advanceTimersByTime(1000);
    expect(r.finals.length).toBe(1);
  });

  it("words said after a pause are their own sentence — never glued onto the last one", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("room name");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.said()).toEqual(["room name"]);
    r.last().saying("room name elevator three");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().saying("room name elevator three okay let's head down the hall");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.finals).toEqual([
      { alts: ["room name"], replacesLast: false },
      { alts: ["elevator three"], replacesLast: false },   // the screen knows "room name" was waiting
      { alts: ["okay let's head down the hall"], replacesLast: false }
    ]);
  });

  it("the device finishing it afterwards is not a second sentence — however it rewrites the words", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("room number l one two three");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().finish("Room number L123.");
    expect(r.finals.length).toBe(1);
    r.last().saying("floor type carpet");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().finish("Floor type: carpet, 2 fixtures"); // …and what it added is the next sentence
    r.last().saying("room type offers");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().finish("Room type office."); // a real correction: the same sentence again
    expect(r.finals.map((f) => [f.alts[0], f.replacesLast])).toEqual([
      ["room number l one two three", false],
      ["floor type carpet", false],
      ["2 fixtures", false],
      ["room type offers", false],
      ["Room type office.", true]
    ]);
  });

  it("nothing restarts it on a timer — a quiet recognizer is left alone", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("floor type carpet");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    vi.advanceTimersByTime(60000);
    expect(r.recs.length).toBe(1);
    expect(r.last().stopped).toBe(false);
    expect(r.last().starts).toBe(1);
    r.last().put(0, "two fixtures", false);
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.said()).toEqual(["floor type carpet", "two fixtures"]);
  });

  it("one long run of words: each addition is handed over once, on its own", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number L 1 2 3");
    run("room number L 1 2 3 room name soiled utility");
    run("Room number L123 room name soiled utility floor type carpet");  // rewritten on the way
    run("Room number L123 room name soiled utility floor type carpet floor type tile");
    run("Room number L123 room name soiled utility floor type carpet floor type tile confirm");
    expect(r.finals.map((f) => [f.alts[0], f.replacesLast])).toEqual([
      ["room number L 1 2 3", false],
      ["room name soiled utility", false],
      ["floor type carpet", false],
      ["floor type tile", false],
      ["confirm", false]
    ]);
  });

  it("…and when the device changes a word it already gave, only that sentence is said again", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number L 1 2 3");
    run("room number L 1 2 3 room name elevator tree");
    run("room number L 1 2 3 room name elevator three");
    expect(r.finals.map((f) => [f.alts[0], f.replacesLast])).toEqual([
      ["room number L 1 2 3", false],
      ["room name elevator tree", false],
      ["room name elevator three", true]
    ]);
  });

  it("one long run of words that never ends: later words are a new sentence, the old ones are not said again", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().put(0, "Room number 12", true);
    vi.advanceTimersByTime(8000);
    r.last().put(0, "Room number 12 floor type carpet", true);
    expect(r.finals.map((f) => [f.alts[0], f.replacesLast])).toEqual([
      ["Room number 12", false],
      ["floor type carpet", false]
    ]);
  });
});

// Josh, 2026-12-08 (evening): "it can't take the same command twice … I make a mistake talking
// about floor type and then I say floor type again and it doesn't reengage"
describe("a device that re-uses one result for every sentence", () => {
  const talk = (r: ReturnType<typeof rig>, text: string) => {
    const words = text.split(" ");
    for (let i = 1; i <= words.length; i++) { r.last().put(0, words.slice(0, i).join(" "), false); vi.advanceTimersByTime(120); }
    vi.advanceTimersByTime(SETTLE_MS + 300);
  };

  it("a new sentence is a new sentence — it never undoes the one before", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    talk(r, "room number 12");
    talk(r, "room name lobby");
    talk(r, "floor type carpet");
    expect(r.finals).toEqual([
      { alts: ["room number 12"], replacesLast: false },
      { alts: ["room name lobby"], replacesLast: false },
      { alts: ["floor type carpet"], replacesLast: false }
    ]);
  });

  it("the same words said again are heard again", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    talk(r, "floor type");
    talk(r, "floor type");
    talk(r, "floor type carpet");
    vi.advanceTimersByTime(5000);
    talk(r, "floor type carpet");
    expect(r.said()).toEqual(["floor type", "floor type", "floor type carpet", "floor type carpet"]);
    expect(r.finals[1].replacesLast).toBe(false);
    expect(r.finals[3].replacesLast).toBe(false);
  });

  it("…and with finished sentences too, in one session or across the iPad's stop-and-start", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("floor type carpet");
    vi.advanceTimersByTime(2500);
    r.last().finish("floor type carpet");                 // a new result, same words
    vi.advanceTimersByTime(2500);
    r.last().end(); r.last().begin();
    r.last().finish("floor type carpet");                 // a new session, same words
    expect(r.finals.length).toBe(3);
  });

  it("one long run: the same words added again are heard again", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("floor type carpet");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().saying("floor type carpet floor type carpet");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.said()).toEqual(["floor type carpet", "floor type carpet"]);
  });

  it("the device only repeating itself is still one sentence", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().put(0, "floor type carpet", false);
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.last().put(0, "floor type carpet", false);
    r.last().put(0, "Floor type carpet.", true);
    vi.advanceTimersByTime(3000);
    expect(r.finals.length).toBe(1);
  });
});

// Josh, 2026-12-08 (evening): "it just stops listening altogether, even though it's on … I tap it
// to turn it off and then tap it back on and it doesn't listen anymore"
describe("getting a deaf mic back", () => {
  it("off and on again is a brand-new recognizer every time, and it hears", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("room number 12");
    for (let i = 0; i < 5; i++) {
      r.voice.close();
      expect(r.voice.current).toBe("off");
      expect(r.last().aborted).toBe(true);
      r.voice.open();
      expect(r.recs.length).toBe(i + 2);
      expect(r.voice.current).toBe("starting");
      r.last().begin();
      expect(r.voice.current).toBe("listening");
      r.last().finish("floor type carpet");
    }
    expect(r.finals.length).toBe(6);
    // the old ones can say what they like
    r.recs[0].onresult?.({ resultIndex: 0, results: [] } as unknown as RecognizerEvent);
    r.recs[0].onend?.();
    expect(r.voice.current).toBe("listening");
  });

  it("a tap on the screen while it's on and quiet gives it a new recognizer", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("room number 12");
    vi.advanceTimersByTime(3000);
    r.voice.rearm();
    expect(r.recs.length).toBe(2);
    expect(r.recs[0].aborted).toBe(true);
    expect(r.voice.current).toBe("starting");
    r.last().begin(); r.last().finish("floor type carpet");
    expect(r.said()).toEqual(["room number 12", "floor type carpet"]);
  });

  it("…but never while it is plainly hearing, never twice in a row, and never when it's off", () => {
    const r = rig({ keepOpen: true });
    r.voice.rearm();
    expect(r.recs.length).toBe(0);
    r.voice.open(); r.last().begin();
    r.voice.rearm();                       // it only just came on
    expect(r.recs.length).toBe(1);
    vi.advanceTimersByTime(3000);
    r.last().saying("room name");
    r.voice.rearm();                       // mid-sentence
    vi.advanceTimersByTime(SETTLE_MS + 300);
    r.voice.rearm();                       // heard a moment ago
    expect(r.recs.length).toBe(1);
    vi.advanceTimersByTime(3000);
    r.voice.rearm(); r.voice.rearm();
    r.voice.newRoom();                     // the same tap opened another room: still one new recognizer
    expect(r.recs.length).toBe(2);
  });

  it("sound that ends while the session says it is still running: started over", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().onaudiostart?.();
    r.last().finish("room number 12");
    r.last().onaudioend?.();
    vi.advanceTimersByTime(1000);
    expect(r.last().stopped).toBe(false);
    vi.advanceTimersByTime(800);
    expect(r.last().stopped).toBe(true);
    r.last().end();                        // it answers: the same one straight back on
    expect(r.recs.length).toBe(1);
    expect(r.last().starts).toBe(2);
    // one that doesn't answer is replaced
    r.last().begin(); r.last().onaudioend?.();
    vi.advanceTimersByTime(1800 + 1800);
    expect(r.recs.length).toBe(2);
  });

  it("sound off followed by the session ending is just the iPad's pause", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("room number 12");
    vi.advanceTimersByTime(900);
    r.last().onaudioend?.();
    r.last().end();
    r.last().begin();
    vi.advanceTimersByTime(10000);
    expect(r.recs.length).toBe(1);
    expect(r.last().stopped).toBe(false);
  });
});

describe("each sentence arrives once", () => {
  it("finished sentences, one after another in one session", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room number");
    r.last().finish("room number 12");
    vi.advanceTimersByTime(600);
    r.last().saying("floor");
    r.last().finish("floor type carpet");
    vi.advanceTimersByTime(3000);
    expect(r.finals).toEqual([
      { alts: ["room number 12"], replacesLast: false },
      { alts: ["floor type carpet"], replacesLast: false }
    ]);
  });

  it("the same sentence handed over twice is one sentence", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().finish("102 office carpet");
    vi.advanceTimersByTime(300);
    r.last().put(1, "102 Office, carpet.", true);
    expect(r.finals.length).toBe(1);
    // …also across the iPad's stop-and-start
    r.last().end(); r.last().begin();
    r.last().finish("102 office carpet");
    expect(r.finals.length).toBe(1);
  });

  it("the words doubled inside it are said once", () => {
    expect(undouble("room number 12 room number 12")).toBe("room number 12");
    expect(undouble("Room name elevator three. Room name elevator three.")).toBe("Room name elevator three.");
    expect(undouble("room number 12 room name lobby")).toBe("room number 12 room name lobby");
    expect(undouble("2 2")).toBe("2 2"); // a number really said twice
    expect(undouble("room number 1 1")).toBe("room number 1 1");
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().finish("floor type carpet floor type carpet");
    expect(r.said()).toEqual(["floor type carpet"]);
  });

  it("a sentence handed over in growing pieces replaces itself", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().put(0, "one oh two off", true);
    vi.advanceTimersByTime(400);
    r.last().put(1, "one oh two office carpet", true);
    expect(r.finals.map((f) => f.replacesLast)).toEqual([false, true]);
  });

  it("a new sentence after a pause is its own sentence", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("102 office");
    vi.advanceTimersByTime(3000);
    r.last().finish("102 office carpet");
    expect(r.finals.map((f) => f.replacesLast)).toEqual([false, false]);
  });

  it("two unfinished pieces at once (a steady part and a guess) are one run of words", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().put(0, "room number", false);
    r.last().put(1, "L 123", false);
    expect(r.interims[r.interims.length - 1]).toBe("room number L 123");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.said()).toEqual(["room number L 123"]);
  });

  it("hands over the recognizer's other guesses, best first", () => {
    const r = rig({ alternatives: 3 });
    r.voice.open(); r.last().begin();
    r.last().finish("102 offers", "102 office", "102 offers");
    expect(r.finals[0].alts).toEqual(["102 offers", "102 office"]);
  });

  it("words still being said are passed along, and cleared when it stops", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("one oh");
    expect(r.interims[r.interims.length - 1]).toBe("one oh");
    r.voice.close();
    expect(r.interims[r.interims.length - 1]).toBe("");
  });
});

describe("a new room", () => {
  it("gets a new recognizer — the last room's words can't follow the walker in", () => {
    const r = rig();
    r.voice.open(); const first = r.last(); first.begin();
    first.finish("carpet");
    r.voice.newRoom();
    expect(r.recs.length).toBe(2);
    expect(first.aborted).toBe(true);
    expect(r.voice.current).toBe("starting");
    first.onresult?.({ resultIndex: 0, results: [] } as unknown as RecognizerEvent);
    r.last().begin();
    r.last().finish("carpet");
    expect(r.finals.length).toBe(2);
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("half-said words from the last room are dropped, not written into the next", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room name storage");
    r.voice.newRoom();
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(0);
  });

  it("unless the walker is leaving on purpose: flush() takes them first", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room name storage");
    r.voice.flush();
    expect(r.said()).toEqual(["room name storage"]);
    r.voice.flush();
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(1);
  });

  it("opening the first room doesn't make two recognizers", () => {
    const r = rig();
    r.voice.newRoom(); r.voice.open();
    expect(r.recs.length).toBe(1);
  });
});

describe("the log of what the device did", () => {
  it("records switching on, what was heard and what was taken", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("room number 12");
    r.last().saying("floor type carpet");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    const text = r.log.join("\n");
    expect(text).toContain("switched on");
    expect(text).toContain("mic listening");
    expect(text).toContain("heard [0]: “room number 12”");
    expect(text).toContain("settled: “floor type carpet”");
  });
});
