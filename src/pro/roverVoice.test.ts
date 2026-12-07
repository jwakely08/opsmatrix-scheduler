// Rover Mode's microphone, driven by a pretend recognizer that misbehaves the way an iPad's does.
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { RoverVoice, QUIET_MS, type RecognizerLike, type RecognizerEvent, type VoiceState } from "./roverVoice";

class FakeRec implements RecognizerLike {
  lang = ""; continuous = false; interimResults = false; maxAlternatives = 1;
  onstart: (() => void) | null = null;
  onresult: ((e: RecognizerEvent) => void) | null = null;
  onend: (() => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  started = false; stopped = false;
  start() { this.started = true; }
  stop() { this.stopped = true; }
  // what the device does
  begin() { this.onstart?.(); }
  hear(text: string, isFinal = true, ...others: string[]) {
    const r = Object.assign([{ transcript: text }, ...others.map((t) => ({ transcript: t }))], { isFinal });
    this.onresult?.({ resultIndex: 0, results: [r] } as unknown as RecognizerEvent);
  }
  end() { this.onend?.(); }
  fail(error: string) { this.onerror?.({ error }); }
}

function rig(opts: { keepOpen?: boolean; none?: boolean } = {}) {
  const recs: FakeRec[] = [];
  const states: VoiceState[] = [];
  const whys: string[] = [];
  const finals: { alts: string[]; replacesLast: boolean }[] = [];
  const interims: string[] = [];
  let keepOpen = !!opts.keepOpen;
  const voice = new RoverVoice({
    make: () => { if (opts.none) return null; const r = new FakeRec(); recs.push(r); return r; },
    onState: (s, why) => { states.push(s); whys.push(why ?? ""); },
    onInterim: (t) => interims.push(t),
    onFinal: (alts, replacesLast) => finals.push({ alts, replacesLast }),
    keepOpen: () => keepOpen
  });
  return { voice, recs, states, whys, finals, interims, last: () => recs[recs.length - 1], setKeep: (k: boolean) => { keepOpen = k; } };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("the mic says what it is really doing", () => {
  it("is 'starting' until the device says it's hearing, then 'listening'", () => {
    const r = rig();
    r.voice.open();
    expect(r.states).toEqual(["starting"]);
    expect(r.last().continuous).toBe(true);
    expect(r.last().maxAlternatives).toBe(3);
    r.last().begin();
    expect(r.states).toEqual(["starting", "listening"]);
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
    expect(r.last().stopped).toBe(true);
  });

  it("talking keeps it open — the quiet time counts from the last word", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(QUIET_MS - 1000);
    r.last().hear("one oh", false);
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
    rec.hear("who's next");
    expect(r.finals.length).toBe(0);
  });
});

describe("the iPad ends at every pause", () => {
  it("starts again by itself, showing 'starting' in the gap", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    vi.advanceTimersByTime(2000);
    r.last().hear("102 office");
    r.last().end();
    expect(r.voice.current).toBe("starting");
    vi.advanceTimersByTime(200);
    expect(r.recs.length).toBe(2);
    r.last().begin();
    expect(r.voice.current).toBe("listening");
  });

  it("a recognizer that ends the moment it starts is stopped, not retried forever", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 10 && r.voice.isOpen; i++) { r.last().end(); vi.advanceTimersByTime(200); }
    expect(r.voice.isOpen).toBe(false);
    expect(r.voice.current).toBe("trouble");
    expect(r.whys[r.whys.length - 1]).toBe("wont-stay-on");
    expect(r.recs.length).toBe(4);
  });

  it("quick silent ends between real sentences don't count against it", () => {
    const r = rig({ keepOpen: true });
    r.voice.open();
    for (let i = 0; i < 12; i++) {
      r.last().begin(); r.last().hear("room " + i); r.last().end(); vi.advanceTimersByTime(200);
    }
    expect(r.voice.isOpen).toBe(true);
  });
});

describe("each sentence arrives once", () => {
  it("the same sentence handed over twice is one sentence", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().hear("102 office carpet");
    vi.advanceTimersByTime(300);
    r.last().hear("102 Office, carpet.");
    expect(r.finals.length).toBe(1);
  });

  it("a sentence handed over in growing pieces replaces itself", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().hear("one oh two off");
    vi.advanceTimersByTime(400);
    r.last().hear("one oh two office carpet");
    expect(r.finals.map((f) => f.replacesLast)).toEqual([false, true]);
  });

  it("a new sentence after a pause is its own sentence", () => {
    const r = rig({ keepOpen: true });
    r.voice.open(); r.last().begin();
    r.last().hear("102 office");
    vi.advanceTimersByTime(3000);
    r.last().hear("102 office carpet");
    expect(r.finals.map((f) => f.replacesLast)).toEqual([false, false]);
  });

  it("the next room never inherits the last room's sentence", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().hear("carpet");
    r.voice.newRoom();
    vi.advanceTimersByTime(200);
    r.last().hear("carpet");
    expect(r.finals.length).toBe(2);
    expect(r.finals[1].replacesLast).toBe(false);
  });

  it("hands over the recognizer's other guesses, best first", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().hear("102 offers", true, "102 office", "102 offers");
    expect(r.finals[0].alts).toEqual(["102 offers", "102 office"]);
  });

  it("words still being said are passed along, and cleared when it stops", () => {
    const r = rig();
    r.voice.open(); r.last().begin();
    r.last().hear("one oh", false);
    expect(r.interims[r.interims.length - 1]).toBe("one oh");
    r.voice.close();
    expect(r.interims[r.interims.length - 1]).toBe("");
  });
});
