// ROVER MODE's microphone (Josh, 2026-12-05: "voice to text in Rover is still very, very touchy" —
// it picks up everything, cuts out, and misses the first words).
//
// The browser's recognizer behaves differently on every device, and an iPad's is the hardest:
//   • it stops listening at every pause, so it has to be started again and again — and for a
//     moment in between it hears nothing;
//   • it can hand the same sentence over twice, or hand it over in growing pieces
//     ("one", "one oh two", "one oh two office"), each one marked finished;
//   • when it can't run at all it ends the instant it starts, forever.
// This class owns all of that, so the screen only ever hears: the mic's TRUE state, the words being
// said, and each finished sentence once.
//
// The mic is open on purpose and closes itself: after `quietMs` with nothing heard it turns off
// (unless the walker chose "keep listening"). A mic that is always open in a hospital corridor
// writes other people's conversations into the room's details.
//
// No DOM, no React — driven by a fake recognizer in roverVoice.test.ts.

export interface RecognizerLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((e: RecognizerEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
}
export interface RecognizerEvent {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; length?: number; [i: number]: { transcript: string } }>;
}

/**
 * off        — not listening; nothing said now is heard
 * starting   — being switched on (or back on after a pause); not hearing yet
 * listening  — hearing
 * denied     — the browser was told not to allow the microphone
 * unsupported— this browser has no speech recognizer
 * trouble    — it keeps failing (no connection, no microphone, or it won't stay on)
 */
export type VoiceState = "off" | "starting" | "listening" | "denied" | "unsupported" | "trouble";

export interface VoiceOptions {
  /** a fresh recognizer, or null where the browser has none */
  make: () => RecognizerLike | null;
  onState: (state: VoiceState, why?: string) => void;
  /** the words being said right now, not finished yet ("" when there are none) */
  onInterim: (text: string) => void;
  /**
   * A finished sentence, best guess first. `replacesLast` = this is the previous sentence again
   * with more on the end (the recognizer handed it over in pieces): undo what the previous one
   * did, then use this one.
   */
  onFinal: (alternatives: string[], replacesLast: boolean) => void;
  /** true = stay open until switched off; false = close after `quietMs` of nothing heard */
  keepOpen: () => boolean;
  quietMs?: number;
  now?: () => number;
}

/** how long the mic waits in silence before closing itself */
export const QUIET_MS = 7000;
/** a repeat or a longer version of the last sentence, this soon after it, is the same sentence */
const SAME_SENTENCE_MS = 2500;
/** a session that ends this fast didn't really run */
const FAST_END_MS = 700;
const MAX_FAST_ENDS = 4;
const RESTART_MS = 150;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

export class RoverVoice {
  private opts: VoiceOptions;
  private rec: RecognizerLike | null = null;
  private wanted = false;
  private state: VoiceState = "off";
  private lastHeardAt = 0;
  private sessionStartedAt = 0;
  private fastEnds = 0;
  private quietTimer: ReturnType<typeof setInterval> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFinal: { text: string; at: number } | null = null;

  constructor(opts: VoiceOptions) { this.opts = opts; }

  get isOpen(): boolean { return this.wanted; }
  get current(): VoiceState { return this.state; }

  private now(): number { return (this.opts.now ?? Date.now)(); }

  private setState(s: VoiceState, why?: string) {
    if (s === this.state && !why) return;
    this.state = s;
    this.opts.onState(s, why);
  }

  /** switch the mic on (a tap on a room, or on the mic button) */
  open(): void {
    if (this.wanted) { this.lastHeardAt = this.now(); return; }
    this.wanted = true;
    this.fastEnds = 0;
    this.lastFinal = null;
    this.lastHeardAt = this.now();
    this.startSession();
    if (this.quietTimer === null) {
      this.quietTimer = setInterval(() => this.checkQuiet(), 500);
    }
  }

  /** switch the mic off; nothing said after this is heard */
  close(): void {
    this.shut("off");
  }

  /** the room changed: the next sentence belongs to a new room, never to the last one */
  newRoom(): void {
    this.lastFinal = null;
    this.lastHeardAt = this.now();
  }

  private shut(state: VoiceState, why?: string) {
    this.wanted = false;
    if (this.quietTimer !== null) { clearInterval(this.quietTimer); this.quietTimer = null; }
    if (this.restartTimer !== null) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    const rec = this.rec;
    this.rec = null;
    if (rec) {
      rec.onstart = rec.onresult = rec.onend = rec.onerror = null;
      try { rec.stop(); } catch { /* already stopped */ }
    }
    this.opts.onInterim("");
    this.setState(state, why);
  }

  private checkQuiet() {
    if (!this.wanted || this.opts.keepOpen()) return;
    if (this.now() - this.lastHeardAt >= (this.opts.quietMs ?? QUIET_MS)) this.shut("off", "quiet");
  }

  private startSession() {
    const rec = this.opts.make();
    if (!rec) { this.shut("unsupported"); return; }
    this.rec = rec;
    this.sessionStartedAt = this.now();
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    try { rec.maxAlternatives = 3; } catch { /* not settable here */ }
    this.setState("starting");

    rec.onstart = () => {
      if (this.rec !== rec) return;
      this.setState("listening");
    };
    rec.onresult = (e) => {
      if (this.rec !== rec) return;
      this.lastHeardAt = this.now();
      this.fastEnds = 0;
      this.setState("listening"); // a recognizer that never said "started" is plainly hearing
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r.isFinal) { interim += r[0].transcript; continue; }
        const alts: string[] = [];
        const n = Math.max(1, Number(r.length) || 1);
        for (let k = 0; k < n; k++) {
          const text = String(r[k]?.transcript ?? "").trim();
          if (text && !alts.includes(text)) alts.push(text);
        }
        if (alts.length) this.final(alts);
      }
      this.opts.onInterim(interim.trim());
    };
    rec.onerror = (e) => {
      if (this.rec !== rec) return;
      const err = String(e?.error ?? "");
      if (err === "not-allowed" || err === "service-not-allowed") this.shut("denied");
      else if (err === "audio-capture") this.shut("trouble", "no-microphone");
      else if (err === "network") this.shut("trouble", "no-connection");
      // "no-speech" and "aborted" are ordinary — onend follows and decides
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.rec = null;
      this.opts.onInterim("");
      if (!this.wanted) return;
      // a recognizer that ends the moment it starts isn't working: stop, and say so
      if (this.now() - this.sessionStartedAt < FAST_END_MS) {
        this.fastEnds++;
        if (this.fastEnds >= MAX_FAST_ENDS) { this.shut("trouble", "wont-stay-on"); return; }
      } else {
        this.fastEnds = 0;
      }
      // the iPad ends at every pause — start again, and show "starting" until it's really back
      this.setState("starting");
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (this.wanted) this.startSession();
      }, RESTART_MS);
    };
    try { rec.start(); } catch { /* already started — its events will follow */ }
  }

  private final(alts: string[]) {
    const text = norm(alts[0]);
    if (!text) return;
    const at = this.now();
    const last = this.lastFinal;
    const recent = !!last && at - last.at < SAME_SENTENCE_MS;
    if (recent && last!.text === text) { last!.at = at; return; } // the same sentence, handed over twice
    // longer, and beginning the same way — even mid-word ("…two off" → "…two office carpet")
    const replacesLast = recent && text.length > last!.text.length && text.startsWith(last!.text);
    this.lastFinal = { text, at };
    this.opts.onFinal(alts, replacesLast);
  }
}
