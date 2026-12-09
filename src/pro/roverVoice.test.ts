// Rover Mode's microphone, driven by pretend recognizers that misbehave the ways an iPad's does.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { RoverVoice, QUIET_MS, SETTLE_MS, undouble, micHelp, type RecognizerLike, type RecognizerEvent, type VoiceState } from "./roverVoice";

type FakeResult = { texts: string[]; isFinal: boolean };

/**
 * The pretend iPad. It has ONE microphone session for the whole page, the way a real one does:
 * a recognizer switched on while another has not yet said "ended" comes on DEAF — it says it has
 * started and never hears a word (`overlaps` counts every time that happened; it must stay 0).
 */
class FakeDevice {
  running: FakeRec | null = null;
  overlaps = 0;
  /** how long a recognizer told to stop takes to say "ended" (null = it never says) */
  endAfterMs: number | null = 60;
}

class FakeRec implements RecognizerLike {
  lang = ""; continuous = false; interimResults = false; maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: RecognizerEvent) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string; message?: string }) => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onaudioend: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onspeechend: (() => void) | null = null;
  starts = 0; stopped = false; aborted = false;
  refuseStart = false;
  running = false; deaf = false;
  langs: string[] = [];
  results: FakeResult[] = [];
  constructor(private device: FakeDevice = new FakeDevice()) {}
  start() {
    // a real recognizer refuses to be switched on twice
    if (this.refuseStart || this.running) throw Object.assign(new Error("no"), { name: "InvalidStateError" });
    this.starts++; this.results = []; this.running = true; this.langs.push(this.lang);
    this.deaf = !!this.device.running && this.device.running !== this;
    if (this.deaf) this.device.overlaps++;
    this.device.running = this;
  }
  private told() {
    const after = this.device.endAfterMs;
    if (this.running && after !== null) setTimeout(() => this.end(), after);
  }
  stop() { this.stopped = true; this.told(); }
  abort() { this.aborted = true; this.told(); }
  // ── what the device does ──
  begin() { this.onstart?.(); }
  private fire(from: number) {
    if (this.deaf) return;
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
  /** the device says the session has ended (by itself, or because it was told to stop) */
  end() {
    if (!this.running) return;
    this.running = false;
    if (this.device.running === this) this.device.running = null;
    this.onend?.();
  }
  fail(error: string, message?: string) { this.onerror?.({ error, message }); }
}

function rig(opts: { keepOpen?: boolean; none?: boolean; alternatives?: number; languages?: string[] } = {}) {
  const recs: FakeRec[] = [];
  const device = new FakeDevice();
  const states: VoiceState[] = [];
  const whys: string[] = [];
  const finals: { alts: string[]; replacesLast: boolean }[] = [];
  const interims: string[] = [];
  const log: string[] = [];
  let keepOpen = !!opts.keepOpen;
  let prepare: ((r: FakeRec) => void) | null = null;
  const voice = new RoverVoice({
    make: () => { if (opts.none) return null; const r = new FakeRec(device); prepare?.(r); recs.push(r); return r; },
    onState: (s, why) => { states.push(s); whys.push(why ?? ""); },
    onInterim: (t) => interims.push(t),
    onFinal: (alts, replacesLast) => finals.push({ alts, replacesLast }),
    keepOpen: () => keepOpen,
    alternatives: opts.alternatives,
    languages: opts.languages,
    onLog: (line) => log.push(line)
  });
  return {
    voice, recs, device, states, whys, finals, interims, log, last: () => recs[recs.length - 1],
    said: () => finals.map((f) => f.alts[0]),
    why: () => whys[whys.length - 1],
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
    expect(r.why()).toBe("microphone");
    vi.advanceTimersByTime(5000);
    expect(r.recs.length).toBe(1);
    expect(r.last().starts).toBe(1);
  });

  // an iPad with Dictation / Siri switched off allows the microphone and still refuses to listen
  it("the device's speech service being switched off is told apart from a blocked microphone", () => {
    const r = rig();
    r.voice.open();
    r.last().fail("service-not-allowed", "Speech recognition service permission check has failed");
    expect(r.voice.current).toBe("denied");
    expect(r.why()).toBe("dictation");
    expect(r.voice.deviceError).toBe("service-not-allowed");
    expect(r.log.join("\n")).toContain("device error: service-not-allowed — Speech recognition service permission check has failed");
    vi.advanceTimersByTime(5000);
    expect(r.last().starts).toBe(1);
  });

  it("no connection / no microphone say so", () => {
    const a = rig(); a.voice.open(); a.last().fail("network");
    expect(a.voice.current).toBe("trouble"); expect(a.whys[a.whys.length - 1]).toBe("no-connection");
    const b = rig(); b.voice.open(); b.last().fail("audio-capture");
    expect(b.voice.current).toBe("trouble"); expect(b.whys[b.whys.length - 1]).toBe("no-microphone");
  });

  it("one that never starts hearing is replaced after a pause, and after three tries says so", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    vi.advanceTimersByTime(4300);
    expect(r.recs.length).toBe(1);          // told to stop; the next one waits its turn
    expect(r.recs[0].aborted).toBe(true);
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(500);
    expect(r.recs.length).toBe(2);
    r.last().begin(); // the second one works
    expect(r.voice.current).toBe("listening");
    vi.advanceTimersByTime(60000);
    expect(r.recs.length).toBe(2);
    expect(r.device.overlaps).toBe(0);

    const dead = rig({ keepOpen: true });
    dead.voice.open();
    vi.advanceTimersByTime(20000);
    expect(dead.voice.current).toBe("trouble");
    expect(dead.why()).toBe("wont-stay-on");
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
    vi.advanceTimersByTime(700);
    expect(r.recs.length).toBe(2);
    r.last().begin(); r.last().finish("carpet");
    expect(r.said()).toEqual(["carpet"]);
  });

  it("a recognizer that ends the moment it starts is stopped, not retried forever", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 40 && r.voice.isOpen; i++) { r.last().end(); vi.advanceTimersByTime(250); }
    expect(r.voice.isOpen).toBe(false);
    expect(r.voice.current).toBe("trouble");
    expect(r.why()).toBe("wont-stay-on");
    // the same one again, then a new one, then one more: four tries in all, each after a longer pause
    expect(r.recs.map((x) => x.starts)).toEqual([2, 1, 1]);
    expect(r.device.overlaps).toBe(0);
    // …and a tap on the mic tries again from the start
    r.voice.open();
    expect(r.voice.current).toBe("starting");
    r.last().begin();
    vi.advanceTimersByTime(1000);
    expect(r.voice.current).toBe("listening");
  });

  // Josh's partner's iPad, 2026-12-09: "it turns on for a split second and then it goes red"
  it("says what the device itself gave as the reason", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 40 && r.voice.isOpen; i++) {
      r.last().begin(); r.last().fail("aborted", "Speech recognition task failed"); r.last().end();
      vi.advanceTimersByTime(250);
    }
    expect(r.voice.current).toBe("trouble");
    expect(r.voice.deviceError).toBe("aborted");
    expect(r.log.join("\n")).toContain("device error: aborted — Speech recognition task failed");
  });

  it("a device with no US English is tried in its own English before giving up", () => {
    const r = rig({ keepOpen: true, languages: ["en-US", "en-GB"] });
    // this device only runs in en-GB
    const act = () => { const x = r.last(); if (x.running && x.lang !== "en-GB") { x.fail("language-not-supported"); x.end(); } else if (x.running) x.begin(); };
    r.voice.open();
    for (let i = 0; i < 40 && r.voice.current !== "listening" && r.voice.isOpen; i++) { act(); vi.advanceTimersByTime(250); }
    expect(r.voice.current).toBe("listening");
    expect(r.last().lang).toBe("en-GB");
    r.last().finish("room number 12");
    // …and it stays with the one that works
    r.voice.close(); vi.advanceTimersByTime(1000); r.voice.open();
    expect(r.last().lang).toBe("en-GB");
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
// Josh, 2026-12-09: "if you pause and you hit the stop capturing, or … you hit a button to go back,
// or you hit a different room, or anytime really it's interrupted, it kind of stops working. It
// like doesn't turn back on, and then it will randomly."
describe("it comes back after every interruption", () => {
  it("off and on again is a new recognizer every time — made only after the old one said it had ended", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().finish("room number 12");
    for (let i = 0; i < 5; i++) {
      r.voice.close();
      expect(r.voice.current).toBe("off");
      expect(r.last().aborted).toBe(true);
      expect(r.recs.length).toBe(i + 1);
      vi.advanceTimersByTime(3000);       // the walker looks around, then taps 🎤
      expect(r.last().running).toBe(false);
      r.voice.open();
      expect(r.recs.length).toBe(i + 2);  // switched on inside the tap: nothing was in the way
      expect(r.last().starts).toBe(1);
      expect(r.voice.current).toBe("starting");
      r.last().begin();
      expect(r.voice.current).toBe("listening");
      r.last().finish("floor type carpet");
    }
    expect(r.finals.length).toBe(6);
    expect(r.device.overlaps).toBe(0);
  });

  it("the same after it turned itself off in the quiet", () => {
    const q = rig();
    q.voice.open(); q.last().begin();
    vi.advanceTimersByTime(QUIET_MS + 3000);
    expect(q.voice.current).toBe("off");
    expect(q.last().running).toBe(false);
    q.voice.open();
    expect(q.recs.length).toBe(2);
    q.last().begin(); q.last().finish("floor type carpet");
    expect(q.said()).toEqual(["floor type carpet"]);
    expect(q.device.overlaps).toBe(0);
  });

  it("off and straight back on waits for the device to finish stopping — never two at once", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); const rec = r.last(); rec.begin();
    r.voice.close(); r.voice.open();       // a double tap on 🎤
    expect(r.recs.length).toBe(1);         // NOTHING switched on yet: the old one is still stopping
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(50);
    expect(r.recs.length).toBe(1);
    vi.advanceTimersByTime(400);           // it said "ended" — and the device is given two seconds before the next
    expect(r.recs.length).toBe(1);
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(1800);          // …now a new one is on
    expect(r.recs.length).toBe(2);
    expect(rec.starts).toBe(1);
    expect(rec.running).toBe(false);
    expect(r.last().deaf).toBe(false);
    r.last().begin(); r.last().finish("floor type carpet");
    expect(r.said()).toEqual(["floor type carpet"]);
    expect(r.device.overlaps).toBe(0);
  });

  it("any mash of taps ends with ONE recognizer, on, and hearing", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin(); r.last().finish("room number 12");
    r.voice.close(); r.voice.open(); r.voice.newRoom(); r.voice.close(); r.voice.open();
    r.voice.newRoom(); r.voice.rest(); r.voice.close(); r.voice.open();
    vi.advanceTimersByTime(3000);
    expect(r.device.overlaps).toBe(0);
    expect(r.recs.filter((x) => x.running).length).toBe(1);
    expect(r.last().running).toBe(true);
    r.last().begin(); r.last().finish("floor type tile");
    expect(r.said()).toEqual(["room number 12", "floor type tile"]);
  });

  it("switched off while a start was waiting its turn: it stays off", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.voice.close(); r.voice.open(); r.voice.close();
    vi.advanceTimersByTime(3000);
    expect(r.voice.current).toBe("off");
    expect(r.recs.length).toBe(1);
    expect(r.last().starts).toBe(1);
    expect(r.last().running).toBe(false);
  });

  it("a recognizer that never says it stopped is replaced — after a pause, not on top of it", () => {
    const r = rig({ keepOpen: true });
    r.device.endAfterMs = null;            // this one never answers
    r.voice.open(); r.last().begin();
    r.voice.close(); r.voice.open();
    vi.advanceTimersByTime(1400);
    expect(r.recs.length).toBe(1);
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(900);           // 1.5 s unanswered, then the pause
    expect(r.recs.length).toBe(2);
    r.last().begin();
    expect(r.voice.current).toBe("listening");
  });

  it("a hundred random interruptions never switch one on over another, and it always comes back", () => {
    let seed = 20261209;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
    for (let run = 0; run < 25; run++) {
      const r = rig({ keepOpen: true });
      for (let step = 0; step < 100; step++) {
        const x = r.last();
        switch (rnd(9)) {
          case 0: r.voice.open(); break;
          case 1: r.voice.close(); break;
          case 2: r.voice.newRoom(); r.voice.open(); break;
          case 3: if (step % 2) r.voice.newRoom(); else r.voice.rest(); break;
          case 4: if (x?.running) x.begin(); break;
          case 5: if (x?.running) { x.begin(); x.finish("room number " + step); } break;
          case 6: if (x?.running) x.end(); break;            // the iPad's own pause
          case 7: r.voice.flush(); r.voice.close(); break;   // a field took the cursor
          default: break;
        }
        vi.advanceTimersByTime([0, 10, 80, 250, 900, 3000][rnd(6)]);
        expect(r.device.overlaps).toBe(0);
        expect(r.recs.filter((y) => y.running).length).toBeLessThanOrEqual(1);
      }
      // however it was left: a tap on 🎤 brings it back, and it hears
      r.voice.close(); vi.advanceTimersByTime(rnd(3) * 200); r.voice.open();
      // a new one is on as soon as the device has had its pause (longest after a long silence)
      vi.advanceTimersByTime(100);       // the one just switched off says it has ended
      for (let w = 0; w < 12 && !r.last().running; w++) vi.advanceTimersByTime(500);
      const before = r.finals.length;
      expect(r.last().running).toBe(true);
      expect(r.last().deaf).toBe(false);
      r.last().begin(); r.last().finish("the last word " + run);
      expect(r.voice.current).toBe("listening");
      expect(r.finals.length).toBe(before + 1);
    }
  });
});

describe("getting a deaf mic back", () => {
  // Josh, 2026-12-09 (night): "It's on green and it's listening" and deaf — "always after either I
  // take a long time to say anything or whenever I click to the next room". Both were moments this
  // class ended the session itself and started another. It no longer does.
  it("however long it has been quiet, and whatever is tapped, a running session is never ended to start another", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    for (let i = 0; i < 6; i++) { vi.advanceTimersByTime(20000); r.voice.newRoom(); r.voice.open(); }
    expect(r.recs.length).toBe(1);
    expect(rec.aborted).toBe(false);
    expect(rec.stopped).toBe(false);
    expect(rec.starts).toBe(1);
    expect(r.voice.current).toBe("listening");
    rec.finish("floor type carpet");
    expect(r.said()).toEqual(["room number 12", "floor type carpet"]);
  });

  it("a mic that is green and deaf comes back with 🎤 off, then on — a new recognizer", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    rec.deaf = true;                       // no error, no end: it just stops hearing
    rec.finish("floor type carpet");
    expect(r.finals.length).toBe(1);
    r.voice.close();
    vi.advanceTimersByTime(3000);
    r.voice.open();
    expect(r.recs.length).toBe(2);         // made at once, inside the tap: the old one ended a while ago
    r.last().begin(); r.last().finish("floor type carpet");
    expect(r.said()).toEqual(["room number 12", "floor type carpet"]);
    expect(r.device.overlaps).toBe(0);
  });

  it("sound that ends while the session says it is still running: started over", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().onaudiostart?.();
    r.last().finish("room number 12");
    r.last().onaudioend?.();
    vi.advanceTimersByTime(1000);
    expect(r.last().aborted).toBe(false);
    vi.advanceTimersByTime(800);
    expect(r.last().aborted).toBe(true);
    vi.advanceTimersByTime(2400);          // it answers, the device gets its two seconds: a new one comes on
    expect(r.recs.length).toBe(2);
    expect(r.recs[0].running).toBe(false);
    // one that doesn't answer is replaced all the same, after waiting for it
    r.device.endAfterMs = null;
    r.last().begin(); r.last().onaudioend?.();
    vi.advanceTimersByTime(1800 + 1800 + 800 + 2000);
    expect(r.recs.length).toBe(3);
  });

  it("'on' with no sound reaching it is caught — on a device that has always said when sound arrives", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    // two ordinary sessions: this device says "sound on" before its first words
    for (let i = 0; i < 2; i++) {
      r.last().begin(); r.last().onaudiostart?.(); r.last().finish("room number " + i);
      vi.advanceTimersByTime(2000); r.last().end();
    }
    // now it comes on and no sound arrives
    r.last().begin();
    vi.advanceTimersByTime(3300);
    expect(r.log.join("\n")).toContain("on, but no sound is reaching it");
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(700);
    expect(r.recs.length).toBe(2);         // a new recognizer, after a pause
    r.last().begin(); r.last().onaudiostart?.();
    vi.advanceTimersByTime(10000);
    expect(r.voice.current).toBe("listening");
    expect(r.recs.length).toBe(2);
    expect(r.device.overlaps).toBe(0);
    // …and when it keeps happening, the screen is told the truth instead of a green light
    r.last().end();
    for (let i = 0; i < 6 && r.voice.isOpen; i++) { r.last().begin(); vi.advanceTimersByTime(7000); }
    expect(r.voice.current).toBe("trouble");
    expect(r.why()).toBe("no-sound");
  });

  it("…and never guessed at on a device that doesn't say when sound arrives", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 3; i++) {
      r.last().begin(); r.last().finish("room number " + i);
      vi.advanceTimersByTime(2000); r.last().end();
    }
    r.last().begin();
    vi.advanceTimersByTime(60000);
    expect(r.voice.current).toBe("listening");
    expect(r.recs.length).toBe(1);
    expect(r.last().aborted).toBe(false);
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

// Josh, 2026-12-09 (night): the mic is deaf "after I take a long time to say anything".
describe("the iPad ends the session in a long silence", () => {
  it("it is NOT switched straight back on: the mic says it is off, and a tap starts a new one", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    vi.advanceTimersByTime(8000);          // looking at the room, saying nothing
    rec.end();
    expect(rec.starts).toBe(1);            // not back on by itself
    expect(r.voice.current).toBe("off");
    expect(r.why()).toBe("quiet");
    r.voice.open();                        // 🎤, or the next room
    expect(r.recs.length).toBe(2);         // a NEW recognizer, started by that tap
    r.last().begin(); r.last().finish("floor type carpet");
    expect(r.said()).toEqual(["room number 12", "floor type carpet"]);
    expect(r.device.overlaps).toBe(0);
  });

  it("with 'keep listening' a new one comes on after a pause — 'starting' shows until it has", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    vi.advanceTimersByTime(8000);
    rec.end();
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(3500);
    expect(r.recs.length).toBe(1);
    vi.advanceTimersByTime(700);
    expect(r.recs.length).toBe(2);
    expect(rec.starts).toBe(1);
    r.last().begin();
    expect(r.voice.current).toBe("listening");
  });

  it("a pause in the middle of talking is still the same recognizer straight back on", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    vi.advanceTimersByTime(3000);
    rec.end();
    expect(rec.starts).toBe(2);
    expect(r.recs.length).toBe(1);
  });
});

// "I get one room in and I click on another room to continue talking and the mic just doesn't do anything."
describe("between rooms (✓ Confirm, then the next room)", () => {
  it("the session rests — nothing switched off — and the next room carries on with it", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    r.voice.rest();                        // the room closed
    expect(r.voice.current).toBe("off");   // the screen says off: nothing said now is heard
    expect(r.voice.isOpen).toBe(false);
    expect(rec.aborted).toBe(false);
    rec.finish("okay let's go down the hall");
    rec.saying("where is the next one");
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(1);
    r.voice.newRoom(); r.voice.open();     // the next room is tapped
    expect(r.voice.current).toBe("listening");
    expect(r.recs.length).toBe(1);
    expect(rec.starts).toBe(1);
    rec.finish("Where is the next one?");  // the corridor talk, finished late: nobody's
    rec.finish("room number 14");
    expect(r.said()).toEqual(["room number 12", "room number 14"]);
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("one long run of words: what was said between rooms never reaches the next room", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number 12 confirm");
    r.voice.rest();
    run("room number 12 confirm okay next one");
    r.voice.newRoom(); r.voice.open();
    const room2 = r.finals.length;
    run("room number 12 confirm okay next one room number 14");
    expect(r.said().slice(room2)).toEqual(["room number 14"]);
  });

  it("left resting for the quiet time, it is switched off for real — and the next room gets a new one", () => {
    const r = rig({ keepOpen: true });     // 'keep listening' is about an OPEN room
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    r.voice.rest();
    vi.advanceTimersByTime(QUIET_MS - 1000);
    expect(rec.aborted).toBe(false);
    vi.advanceTimersByTime(1500);
    expect(rec.aborted).toBe(true);
    expect(r.voice.current).toBe("off");
    vi.advanceTimersByTime(5000);
    r.voice.newRoom(); r.voice.open();
    expect(r.recs.length).toBe(2);
    r.last().begin(); r.last().finish("room number 14");
    expect(r.said()).toEqual(["room number 12", "room number 14"]);
    expect(r.device.overlaps).toBe(0);
  });

  it("the iPad ending it while it rests: off, and nothing is switched back on", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    r.voice.rest();
    vi.advanceTimersByTime(2000);
    rec.end();
    vi.advanceTimersByTime(5000);
    expect(rec.starts).toBe(1);
    expect(r.recs.length).toBe(1);
    expect(r.voice.current).toBe("off");
    r.voice.newRoom(); r.voice.open();
    expect(r.recs.length).toBe(2);
  });

  it("a mic that was off, or not yet hearing, when the room closed is simply off", () => {
    const r = rig();
    r.voice.rest();
    expect(r.recs.length).toBe(0);
    r.voice.open();                        // switched on, the device has not answered yet
    r.voice.rest();
    expect(r.last().aborted).toBe(true);
    expect(r.voice.current).toBe("off");
  });
});

describe("a new room", () => {
  it("the session carries on — nothing is switched off and on — and the next sentence is the new room's", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("carpet");
    r.voice.newRoom(); r.voice.open();
    expect(rec.aborted).toBe(false);
    expect(rec.stopped).toBe(false);
    expect(r.recs.length).toBe(1);
    expect(r.voice.current).toBe("listening");
    rec.finish("tile");
    expect(r.said()).toEqual(["carpet", "tile"]);
    expect(r.finals[1].replacesLast).toBe(false);
    expect(r.log.some((l) => l.includes("new room — the same session carries on"))).toBe(true);
  });

  it("the same words in the next room are heard there too", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("floor type carpet");
    r.voice.newRoom();                     // straight away — inside the "same sentence twice" window
    rec.finish("floor type carpet");
    expect(r.finals.length).toBe(2);
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("a longer version of the last room's sentence never undoes anything in the new room", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    r.voice.newRoom();
    rec.finish("room number 12 4");
    expect(r.finals[1]).toEqual({ alts: ["room number 12 4"], replacesLast: false });
  });

  it("a session that has heard nothing is left exactly as it is", () => {
    const r = rig();
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.finish("room number 12");
    vi.advanceTimersByTime(2000);
    rec.end(); rec.begin();                // the iPad's own pause: it is back on and has heard nothing
    r.voice.newRoom();
    expect(rec.aborted).toBe(false);
    expect(r.voice.current).toBe("listening");
    rec.finish("room number 14");
    expect(r.said()).toEqual(["room number 12", "room number 14"]);
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("half-said words from the last room are dropped, not written into the next", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room name storage");
    r.voice.newRoom();
    expect(r.interims[r.interims.length - 1]).toBe("");
    r.last().saying("room name storage");            // the device says them again: still the last room's
    vi.advanceTimersByTime(5000);
    r.last().finish("Room name storage.");           // …and finishes them
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(0);
  });

  it("…and what is said after them, in the same breath, is the new room's alone", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().saying("room name storage");
    r.voice.newRoom();
    r.last().saying("room name storage room number 14");
    vi.advanceTimersByTime(SETTLE_MS + 300);
    expect(r.said()).toEqual(["room number 14"]);
  });

  it("unless the walker is leaving on purpose: flush() takes them first", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().saying("room name storage");
    r.voice.flush();
    expect(r.said()).toEqual(["room name storage"]);
    r.voice.flush();
    r.voice.newRoom();
    vi.advanceTimersByTime(5000);
    expect(r.finals.length).toBe(1);
  });

  it("the device finishing or correcting the last room's sentence after the tap changes nothing in the new room", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); const rec = r.last(); rec.begin();
    rec.saying("room number L one two three floor type carpet");
    r.voice.flush(); r.voice.newRoom();
    rec.put(0, "Room number L123 floor type carpet.", true);     // finished, rewritten
    rec.put(0, "Room number L123 floor type carpets", true);     // corrected
    vi.advanceTimersByTime(3000);
    expect(r.said()).toEqual(["room number L one two three floor type carpet"]);
    rec.finish("room number L 124");
    expect(r.said()[1]).toBe("room number L 124");
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("one long run of words that never ends, through three rooms: each room gets only its own", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number 102 floor type carpet");
    r.voice.newRoom();
    const room2 = r.finals.length;
    run("room number 102 floor type carpet room number 103");
    run("room number 102 floor type carpet room number 103 floor type tile");
    expect(r.said().slice(room2)).toEqual(["room number 103", "floor type tile"]);
    vi.advanceTimersByTime(9000);
    r.voice.newRoom();
    const room3 = r.finals.length;
    run("room number 102 floor type carpet room number 103 floor type tile room number 104");
    expect(r.said().slice(room3)).toEqual(["room number 104"]);
    expect(r.finals.every((f) => !f.replacesLast)).toBe(true);
  });

  it("…even when the device goes back and changes a word of the LAST room's while the new one is being said", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number 102 room name soiled utility floor type carpet");
    vi.advanceTimersByTime(6000);
    r.voice.newRoom();
    const room2 = r.finals.length;
    // "soiled" becomes "soil" in what was the last room's — and the new room's words follow it
    run("room number 102 room name soil utility floor type carpet room number 103");
    run("room number 102 room name soil utility floor type carpet room number 103 floor type tile");
    expect(r.said().slice(room2)).toEqual(["room number 103", "floor type tile"]);
    // …and a rewrite of them with nothing new after it is nobody's
    run("room number 102 room name soil utility floor type carpet room number 103 floor type tile");
    expect(r.finals.length).toBe(room2 + 2);
  });

  it("the last room's words rewritten past finding, long after: nothing of them reaches the new room", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    const run = (text: string) => { r.last().saying(text); vi.advanceTimersByTime(SETTLE_MS + 300); };
    run("room number 102 floor type carpet");
    vi.advanceTimersByTime(6000);
    r.voice.newRoom();
    const room2 = r.finals.length;
    run("room number 102 floor type car pit okay");
    expect(r.finals.length).toBe(room2);
    run("room number 102 floor type car pit okay room number 103");
    expect(r.said().slice(room2)).toEqual(["room number 103"]);
  });

  it("a device that re-uses one result for every sentence: the new room's sentence is heard whole, even the same words", () => {
    const talk = (r: ReturnType<typeof rig>, text: string) => {
      const words = text.split(" ");
      for (let i = 1; i <= words.length; i++) { r.last().put(0, words.slice(0, i).join(" "), false); vi.advanceTimersByTime(120); }
      vi.advanceTimersByTime(SETTLE_MS + 300);
    };
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    talk(r, "room number 102 floor type carpet");
    r.voice.newRoom();
    const room2 = r.finals.length;
    talk(r, "room number 103 floor type carpet");
    vi.advanceTimersByTime(7000);
    r.voice.newRoom();
    const room3 = r.finals.length;
    talk(r, "room number 103 floor type carpet");    // the very same words, in the third room
    expect(r.said().slice(room2, room3).join(" ")).toBe("room number 103 floor type carpet");
    expect(r.said().slice(room3).join(" ")).toBe("room number 103 floor type carpet");
    expect(r.finals.slice(room2).every((f) => !f.replacesLast)).toBe(true);
  });

  it("opening the first room doesn't make two recognizers", () => {
    const r = rig();
    r.voice.newRoom(); r.voice.open();
    expect(r.recs.length).toBe(1);
  });
});

describe("the page goes to the background", () => {
  it("the recognizer is let go, and coming back makes a new one", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin(); r.last().finish("room number 12");
    r.voice.close(true);
    expect(r.recs[0].aborted).toBe(true);
    vi.advanceTimersByTime(30000);
    r.recs[0].onresult?.({ resultIndex: 0, results: [] } as unknown as RecognizerEvent);
    r.voice.open();
    expect(r.recs.length).toBe(2);
    r.last().begin(); r.last().finish("floor type carpet");
    expect(r.said()).toEqual(["room number 12", "floor type carpet"]);
    expect(r.device.overlaps).toBe(0);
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

// Josh, 2026-12-09, his partner's iPad: "it does ask for permission. I give it, but it just does
// not pick up his commands at all" — and the screen only ever said "MIC BLOCKED" or "VOICE STOPPED".
describe("when the mic stops, the screen says why and what to do", () => {
  const ipad = { apple: true, homeScreen: true };
  it("nothing to explain while it is off, starting or listening", () => {
    for (const st of ["off", "starting", "listening", "unsupported"] as VoiceState[]) expect(micHelp(st, "", ipad)).toBeNull();
    expect(micHelp("off", "quiet", ipad)).toBeNull();
  });

  it("Dictation switched off is its own answer — not 'allow the microphone'", () => {
    const h = micHelp("denied", "dictation", ipad)!;
    expect(h.title).toContain("Dictation is switched off");
    expect(h.steps[0]).toContain("Settings › General › Keyboard");
    expect(h.steps[0]).toContain("Enable Dictation");
    expect(micHelp("denied", "microphone", ipad)!.title).toContain("microphone is blocked");
    expect(micHelp("denied", "microphone", ipad)!.steps.join(" ")).not.toContain("Dictation");
  });

  it("'on for a split second, then red': Dictation, the Notes check, and Safari for a home-screen app", () => {
    const h = micHelp("trouble", "wont-stay-on", ipad)!;
    const all = h.steps.join(" ");
    expect(all).toContain("Enable Dictation");
    expect(all).toContain("Notes");
    expect(all).toContain("Try it in Safari");
    expect(micHelp("trouble", "wont-stay-on", { apple: true, homeScreen: false })!.steps.join(" ")).not.toContain("Try it in Safari");
  });

  it("every reason the mic can give has plain steps, on an iPad and off one", () => {
    const reasons: [VoiceState, string][] = [["denied", "microphone"], ["denied", "dictation"], ["trouble", "no-connection"],
      ["trouble", "no-microphone"], ["trouble", "no-sound"], ["trouble", "wont-stay-on"], ["trouble", ""]];
    for (const [st, why] of reasons) for (const apple of [true, false]) {
      const h = micHelp(st, why, { apple, homeScreen: false })!;
      expect(h.title.length).toBeGreaterThan(10);
      expect(h.steps.length).toBeGreaterThan(0);
      if (!apple) expect(h.title + h.steps.join(" ")).not.toMatch(/iPad/);
    }
  });
});
