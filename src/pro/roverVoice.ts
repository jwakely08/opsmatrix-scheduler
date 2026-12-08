// ROVER MODE's microphone (Josh, 2026-12-05: "voice to text in Rover is still very, very touchy";
// 2026-12-08, after a demo: "it just kept listening … it didn't really work at all").
//
// The browser's recognizer behaves differently on every device, and an iPad's is the hardest. What
// iPads are known to do (Apple's own forums, WebKit's tracker), all of it handled here:
//   • stop listening at every pause, so it has to be started again and again;
//   • NEVER mark a sentence finished — the words just sit there, "listening" forever;
//   • hand the same sentence over twice, or in growing pieces ("one", "one oh two", "one oh two
//     office"), or with the words doubled inside it ("room number 12 room number 12");
//   • go silently deaf after a sentence — no error, no end, the mic light still on;
//   • end the instant it starts, forever, when it can't run at all.
// So this class does not wait for the device to say a sentence is finished: words that have not
// changed for a moment HAVE been said. And it never trusts one recognizer for long: each room gets
// a new one, and so does every tap on the mic button and every tap on the screen while it's quiet.
//
// (2026-12-08, later the same day, Josh on the iPad: "it's listening better", but after tapping
// something it "just stops listening altogether, even though it's on" until the room is closed
// and opened again — and "it can't take the same command twice". The first version of this file
// told a quiet session to stop and start over every 2.5 s, which was a guess and is GONE: nothing
// here restarts a recognizer on a timer any more. The second complaint was real and was in
// take(): a device that re-uses one result for every sentence had each new sentence treated as a
// correction of the last one, and the same words said again treated as the device repeating
// itself.)
//
// Two ways of switching on are known to work on Josh's iPads (they ran from September to December):
// a NEW recognizer when a room is tapped, and the SAME recognizer switched straight back on when
// it ends. Everything here goes through those two first; a new recognizer away from a tap is the
// last resort only (the 2026-12-05 version did that at every pause, and that is the version that
// "starts capturing … then didn't really work at all").
// The screen only ever hears: the mic's TRUE state, the words being said, and each sentence once.
//
// The mic is open on purpose and closes itself: after `quietMs` with nothing heard it turns off
// (unless the walker chose "keep listening").
//
// No DOM, no React — driven by pretend recognizers in roverVoice.test.ts.

export interface RecognizerLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives?: number;
  onstart: (() => void) | null;
  onresult: ((e: RecognizerEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  // the device's own account of the microphone, where it gives one (only ever logged, and watched
  // for sound that ends while the session says it is still running)
  onaudiostart?: (() => void) | null;
  onaudioend?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onspeechend?: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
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
   * (longer, or corrected by the recognizer): undo what the previous one did, then use this one.
   */
  onFinal: (alternatives: string[], replacesLast: boolean) => void;
  /** true = stay open until switched off; false = close after `quietMs` of nothing heard */
  keepOpen: () => boolean;
  quietMs?: number;
  now?: () => number;
  /** ask the recognizer for this many guesses per sentence; unset leaves it alone (an iPad's is steadier that way) */
  alternatives?: number;
  /** a line for the "what the mic heard" log — what the device really did, in order */
  onLog?: (line: string) => void;
}

/** how long the mic waits in silence before closing itself */
export const QUIET_MS = 15000;
/** words that have not changed for this long have been said, whether or not the device says "finished" */
export const SETTLE_MS = 1100;
/** a repeat or a longer version of the last sentence, this soon after it, is the same sentence */
const SAME_SENTENCE_MS = 1200;
/** a device correcting a sentence does it this soon after; later, different words are a new sentence */
const CORRECTION_MS = 4000;
/** a tap gives the mic a new recognizer only when nothing has been heard for this long (one that is hearing is left alone) */
const REARM_QUIET_MS = 2500;
/** told to stop, it has this long to say it has — then it is replaced */
const STOP_WAIT_MS = 1500;
/** a session that ends this fast didn't really run */
const FAST_END_MS = 700;
const MAX_FAST_ENDS = 4;
const RESTART_MS = 150;
/** a recognizer that hasn't started hearing this long after being switched on is replaced */
const START_WAIT_MS = 4000;
const MAX_START_FAILS = 3;
const TICK_MS = 200;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

/** "room number 12 room number 12" is "room number 12" — an iPad sometimes says everything twice */
export function undouble(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2 || words.length % 2) return text.trim();
  const half = words.length / 2;
  const a = norm(words.slice(0, half).join(" ")), b = norm(words.slice(half).join(" "));
  // a number said twice on purpose ("2 2", "one one") stays; so does anything that isn't a true repeat
  if (!a || a !== b || /^[0-9 ]+$/.test(a) || (half === 1 && a.length < 3)) return text.trim();
  return words.slice(0, half).join(" ");
}

const DIGIT_OF: Record<string, string> = { zero: "0", oh: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9" };
/**
 * Words as their bare sounds, so the same words written two ways compare equal: a device rewrites
 * what it already gave ("room number L one two three" → "Room number L123.") while more is said.
 */
const squash = (s: string) => norm(s).split(" ").map((w) => DIGIT_OF[w] ?? w).join("");

/** the words of `raw` after its first `n` squashed characters — null when that point is mid-word */
function wordsFrom(raw: string, n: number): string | null {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  let seen = 0, k = 0;
  while (k < words.length && seen < n) { seen += squash(words[k]).length; k++; }
  return seen === n ? words.slice(k).join(" ") : null;
}

export class RoverVoice {
  private opts: VoiceOptions;
  private rec: RecognizerLike | null = null;
  private wanted = false;
  private state: VoiceState = "off";
  private lastHeardAt = 0;
  private fastEnds = 0;
  private startFails = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFinal: { text: string; at: number } | null = null;
  private openedAt = 0;
  // ── this session (one run of one recognizer) ──
  private sessionStartedAt = 0;
  private started = false;
  /**
   * per result of this session: the words already handed over (as written, and squashed), where
   * its current sentence starts, when — and whether the result has shown other words since
   * (`moved`: the same words coming back after that were SAID again, not handed over twice)
   */
  private said = new Map<number, { text: string; sq: string; from: number; at: number; moved: boolean }>();
  private lastIdx: number | null = null;
  /** words heard but not handed over yet, and since when they have not changed */
  private live: { idx: number; raw: string; text: string; since: number } | null = null;
  private lastResultAt = 0;
  private heardInSession = false;
  /** when the device said its sound ended (0 = it hasn't) — a session should end right after */
  private audioEndedAt = 0;
  /** when this session was told to stop so it can start over (0 = it wasn't) */
  private stopAskedAt = 0;

  constructor(opts: VoiceOptions) { this.opts = opts; }

  get isOpen(): boolean { return this.wanted; }
  get current(): VoiceState { return this.state; }

  private now(): number { return (this.opts.now ?? Date.now)(); }

  private log(what: string) {
    if (!this.opts.onLog) return;
    const t = this.openedAt ? ((this.now() - this.openedAt) / 1000).toFixed(1) : "0.0";
    this.opts.onLog(t + "s " + what);
  }

  private setState(s: VoiceState, why?: string) {
    if (s === this.state && !why) return;
    this.state = s;
    this.log("mic " + s + (why ? " (" + why + ")" : ""));
    this.opts.onState(s, why);
  }

  /** switch the mic on (a tap on a room, or on the mic button) */
  open(): void {
    if (this.wanted) { this.lastHeardAt = this.now(); return; }
    this.wanted = true;
    this.fastEnds = 0;
    this.startFails = 0;
    this.lastFinal = null;
    this.lastHeardAt = this.openedAt = this.now();
    this.startSession();
    if (this.wanted && this.ticker === null) this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  /** switch the mic off; nothing said after this is heard */
  close(): void {
    this.shut("off");
  }

  /**
   * The room changed: the next sentence belongs to a new room, never to the last one — so the new
   * room gets a new recognizer (one that has been running holds the last room's words).
   */
  newRoom(): void {
    this.lastFinal = null;
    this.live = null;
    this.lastHeardAt = this.now();
    if (!this.wanted) return;
    // a tap on the room has just given it one (rearm) — not two in a row
    if (this.rec && !this.heardInSession && this.now() - this.sessionStartedAt < 400) return;
    this.log("new room");
    this.fresh();
  }

  /**
   * The walker tapped the screen. If the mic is on and has heard nothing for a moment, it gets a
   * brand-new recognizer — the one way of switching on that has always worked on an iPad is a new
   * recognizer right after a tap, and a recognizer can go deaf without saying so. One that is
   * plainly hearing is left alone.
   */
  rearm(): void {
    if (!this.wanted) return;
    const now = this.now();
    if (this.live || (this.heardInSession && now - this.lastResultAt < REARM_QUIET_MS)) return;
    if (this.rec && now - this.sessionStartedAt < 1000) return; // it only just came on
    this.log("tap — a new recognizer");
    this.lastHeardAt = now;
    this.startFails = 0;
    this.fastEnds = 0;
    this.fresh();
  }

  /** words said but not handed over yet are handed over NOW (the walker is leaving the room) */
  flush(): void {
    if (!this.wanted || !this.live) return;
    const l = this.live;
    this.live = null;
    this.log("leaving: taking “" + l.raw + "”");
    this.take(l.idx, [l.raw]);
    this.opts.onInterim("");
  }

  private drop(rec: RecognizerLike | null) {
    if (!rec) return;
    rec.onstart = rec.onresult = rec.onend = rec.onerror = null;
    try { rec.onaudiostart = rec.onaudioend = rec.onspeechstart = rec.onspeechend = null; } catch { /* not there */ }
    try { if (rec.abort) rec.abort(); else rec.stop(); } catch { /* already stopped */ }
  }

  private shut(state: VoiceState, why?: string) {
    this.wanted = false;
    if (this.ticker !== null) { clearInterval(this.ticker); this.ticker = null; }
    if (this.restartTimer !== null) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    const rec = this.rec;
    this.rec = null;
    this.live = null;
    this.drop(rec);
    this.opts.onInterim("");
    this.setState(state, why);
  }

  /** throw the recognizer away and switch a new one on */
  private fresh() {
    if (this.restartTimer !== null) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    const rec = this.rec;
    this.rec = null;
    this.live = null;
    this.drop(rec);
    this.opts.onInterim("");
    this.startSession();
  }

  private tick() {
    if (!this.wanted) return;
    const now = this.now();
    // words that have stopped changing have been said — the device doesn't have to agree
    if (this.live && now - this.live.since >= SETTLE_MS) {
      const l = this.live;
      this.live = null;
      this.log("settled: “" + l.raw + "”");
      this.take(l.idx, [l.raw]);
      this.opts.onInterim("");
      if (!this.wanted) return;
    }
    // switched on, and still not hearing: try another one, then say so
    if (this.rec && !this.started && this.restartTimer === null && now - this.sessionStartedAt >= START_WAIT_MS) {
      this.startFails++;
      this.log("never started");
      if (this.startFails >= MAX_START_FAILS) { this.shut("trouble", "wont-stay-on"); return; }
      this.fresh();
      return;
    }
    // The device said its sound ended, but not that the session did: the session is dead. Tell it
    // to stop (it comes straight back on when it answers); one that doesn't answer is replaced.
    if (this.rec && this.stopAskedAt) {
      if (now - this.stopAskedAt >= STOP_WAIT_MS) { this.log("it did not stop — a new recognizer"); this.fresh(); }
    } else if (this.rec && this.audioEndedAt && now - this.audioEndedAt >= STOP_WAIT_MS) {
      this.log("the sound ended but the session didn't — starting it over");
      this.stopAskedAt = now;
      try { this.rec.stop(); } catch { /* it will be replaced */ }
    }
    if (!this.opts.keepOpen() && now - this.lastHeardAt >= (this.opts.quietMs ?? QUIET_MS)) this.shut("off", "quiet");
  }

  private startSession() {
    const rec = this.opts.make();
    if (!rec) { this.shut("unsupported"); return; }
    this.rec = rec;
    rec.lang = "en-US";
    rec.continuous = true;
    rec.interimResults = true;
    if (this.opts.alternatives) { try { rec.maxAlternatives = this.opts.alternatives; } catch { /* not settable here */ } }

    rec.onstart = () => {
      if (this.rec !== rec) return;
      this.started = true;
      this.startFails = 0;
      this.setState("listening");
    };
    try {
      rec.onaudiostart = () => { if (this.rec === rec) { this.audioEndedAt = 0; this.log("device: sound on"); } };
      rec.onaudioend = () => { if (this.rec === rec) { this.audioEndedAt = this.now(); this.log("device: sound off"); } };
      rec.onspeechstart = () => { if (this.rec === rec) this.log("device: speech"); };
      rec.onspeechend = () => { if (this.rec === rec) this.log("device: speech over"); };
    } catch { /* a recognizer without them */ }
    rec.onresult = (e) => {
      if (this.rec !== rec) return;
      const now = this.now();
      this.audioEndedAt = 0;
      this.lastHeardAt = this.lastResultAt = now;
      this.fastEnds = 0;
      this.startFails = 0;
      this.started = true;
      this.heardInSession = true;
      this.setState("listening"); // a recognizer that never said "started" is plainly hearing
      // finished sentences first, each handed over once; everything not finished is ONE run of words
      const open: string[] = [];
      let firstOpen = -1;
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i];
        if (!r) continue;
        if (!r.isFinal) {
          const text = String(r[0]?.transcript ?? "").trim();
          if (text) { open.push(text); if (firstOpen < 0) firstOpen = i; }
          continue;
        }
        const alts: string[] = [];
        const n = Math.max(1, Number(r.length) || 1);
        for (let k = 0; k < n; k++) {
          const text = String(r[k]?.transcript ?? "").trim();
          if (text && !alts.includes(text)) alts.push(text);
        }
        if (!alts.length) continue;
        if (this.said.get(i)?.text !== norm(alts[0])) this.log("heard [" + i + "]: “" + alts[0] + "”");
        if (this.live?.idx === i) this.live = null;
        this.take(i, alts);
        if (this.rec !== rec) return; // that sentence closed the mic or the room
      }
      const raw = open.join(" ").replace(/\s+/g, " ").trim();
      const text = norm(raw);
      // the same words as were handed over from this result: nothing new — unless the result has
      // shown other words in between, and then they were SAID again
      const was = text ? this.said.get(firstOpen) : undefined;
      const same = !!was && (was.text === text || was.sq === squash(text));
      if (was && !same && !squash(text).startsWith(was.sq)) was.moved = true;
      if (!text || (same && !was!.moved)) {
        this.live = null;
      } else if (!this.live || this.live.idx !== firstOpen || this.live.text !== text) {
        this.live = { idx: firstOpen, raw, text, since: now };
      }
      this.opts.onInterim(this.live ? raw : "");
    };
    rec.onerror = (e) => {
      if (this.rec !== rec) return;
      const err = String(e?.error ?? "");
      this.log("device error: " + err);
      if (err === "not-allowed" || err === "service-not-allowed") this.shut("denied");
      else if (err === "audio-capture") this.shut("trouble", "no-microphone");
      else if (err === "network") this.shut("trouble", "no-connection");
      // "no-speech" and "aborted" are ordinary — onend follows and decides
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      this.log("device stopped listening");
      // words it heard but never finished are still words that were said
      if (this.live) {
        const l = this.live;
        this.live = null;
        this.take(l.idx, [l.raw]);
        if (this.rec !== rec) return;
      }
      this.opts.onInterim("");
      if (!this.wanted) { this.rec = null; return; }
      // a recognizer that ends the moment it starts isn't working: stop, and say so
      if (this.now() - this.sessionStartedAt < FAST_END_MS) {
        this.fastEnds++;
        if (this.fastEnds >= MAX_FAST_ENDS) { this.shut("trouble", "wont-stay-on"); return; }
        // give it a moment, then a new one
        this.rec = null;
        this.drop(rec);
        this.setState("starting");
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (this.wanted && !this.rec) this.startSession();
        }, RESTART_MS * this.fastEnds);
        return;
      }
      this.fastEnds = 0;
      // the iPad ends at every pause — the SAME recognizer straight back on is the fastest way to
      // hear the next words (a new one is the fallback); "starting" shows until it's really back
      this.begin(rec, true);
    };
    this.begin(rec, false);
  }

  /** switch this recognizer on (again) */
  private begin(rec: RecognizerLike, again: boolean) {
    this.sessionStartedAt = this.now();
    this.started = false;
    this.said.clear();
    this.lastIdx = null;
    this.live = null;
    this.heardInSession = false;
    this.audioEndedAt = 0;
    this.stopAskedAt = 0;
    this.lastResultAt = this.sessionStartedAt;
    this.setState("starting");
    try {
      rec.start();
      this.log(again ? "switched back on" : "switched on");
    } catch (err) {
      this.log("would not switch on: " + String((err as { name?: string })?.name ?? err).slice(0, 60));
      // a brand-new one that says "already started" is on its way — its events follow; one being
      // switched back on that refuses is replaced
      if (!again) return;
      this.rec = null;
      this.drop(rec);
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (this.wanted && !this.rec) this.startSession();
      }, RESTART_MS);
    }
  }

  /**
   * A result's words, finished or settled → handed over once, as the sentence they belong to.
   *
   * A result can change after its words were handed over, and devices differ in why:
   *   • the device finishes or rewrites a sentence that had settled — the same sentence, corrected;
   *   • a recognizer that never ends its sentences keeps ADDING to one long run — the added words
   *     are a new sentence (gluing them on wrote "…elevator 3 okay let's go" into room names);
   *   • a recognizer re-uses the one result for every sentence — different words there are a NEW
   *     sentence, and must not undo the last one; the same words again were said again.
   */
  private take(idx: number, alts: string[]) {
    const text = norm(alts[0]);
    if (!text) return;
    const at = this.now();
    const sq = squash(text);
    const prev = this.said.get(idx);
    let out = alts;
    let replacesLast = false;
    let from = 0;
    if (prev && (prev.text === text || prev.sq === sq)) {
      // handed over already (settled, then the device finished it) — unless the result showed
      // other words in between: then the walker said the same thing again ("floor type … floor type")
      if (!prev.moved) return;
    } else if (prev) {
      const added = sq.startsWith(prev.sq) ? wordsFrom(alts[0], prev.sq.length) : null;
      const midWord = added === null && sq.startsWith(prev.sq);
      // the sentence being said, before and now — alike enough, and soon enough, to be a correction?
      const head = prev.sq.slice(0, prev.from);
      const kept = sq.startsWith(head) ? wordsFrom(alts[0], prev.from) : null;
      const a = prev.sq.slice(prev.from), b = kept === null ? sq : sq.slice(prev.from);
      let alike = 0;
      while (alike < a.length && alike < b.length && a[alike] === b[alike]) alike++;
      const correction = at - prev.at < CORRECTION_MS && alike >= 0.6 * Math.max(a.length, b.length);
      if (added !== null && !prev.moved) {
        from = prev.sq.length;
        out = [added];
      } else if (!prev.moved ? midWord || correction : correction) {
        // changed a little, or longer from the middle of a word ("…two off" → "…two office carpet")
        from = kept === null ? 0 : prev.from;
        if (kept !== null) out = [kept];
        replacesLast = this.lastIdx === idx;
      }
      // …anything else is a new sentence in a re-used result: all of it, replacing nothing. (A
      // result that showed other words in between — `moved` — was started again from nothing, so
      // even words that begin like the last sentence are a sentence of their own.)
      if (!norm(out[0])) { this.said.set(idx, { text, sq, from, at, moved: false }); return; }
    } else {
      // "room number 12 room number 12": an iPad sometimes says a sentence twice in one result
      out = alts.map(undouble);
      const fresh = norm(out[0]);
      const last = this.lastFinal;
      const recent = !!last && at - last.at < SAME_SENTENCE_MS;
      if (recent && last!.text === fresh) { // handed over twice
        last!.at = at;
        this.said.set(idx, { text, sq, from: 0, at, moved: false });
        this.lastIdx = idx;
        return;
      }
      // longer, and beginning the same way — even mid-word ("…two off" → "…two office carpet")
      replacesLast = recent && fresh.length > last!.text.length && fresh.startsWith(last!.text);
    }
    this.said.set(idx, { text, sq, from, at, moved: false });
    this.lastIdx = idx;
    this.lastFinal = { text: norm(out[0]), at };
    this.opts.onFinal(out, replacesLast);
  }
}
