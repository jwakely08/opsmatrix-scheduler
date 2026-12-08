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
// changed for a moment HAVE been said. And it never trusts one session for long: each room gets a
// new recognizer, and one that has gone quiet after speech is told to stop and start over.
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
  /**
   * Start a recognizer over when it has heard speech and then nothing for this long (an iPad's can
   * go deaf without saying so). Unset = only one that failed to finish its own sentence is.
   */
  freshAfterMs?: number;
  /** a line for the "what the mic heard" log — what the device really did, in order */
  onLog?: (line: string) => void;
}

/** how long the mic waits in silence before closing itself */
export const QUIET_MS = 15000;
/** words that have not changed for this long have been said, whether or not the device says "finished" */
export const SETTLE_MS = 1100;
/** a repeat or a longer version of the last sentence, this soon after it, is the same sentence */
const SAME_SENTENCE_MS = 2500;
/** a recognizer that left a sentence unfinished, then heard nothing this long, is started over */
const UNFINISHED_FRESH_MS = 2500;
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
  /** per result of this session: the words already handed over (as written, and squashed), and where its current sentence starts */
  private said = new Map<number, { text: string; sq: string; from: number }>();
  private lastIdx: number | null = null;
  /** words heard but not handed over yet, and since when they have not changed */
  private live: { idx: number; raw: string; text: string; since: number } | null = null;
  private lastResultAt = 0;
  private heardInSession = false;
  private unfinished = false;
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
    if (this.wanted) { this.log("new room"); this.fresh(); }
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
      this.unfinished = true;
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
    // heard speech, then nothing: an iPad's recognizer can go deaf without a word — start it over
    // while nobody is talking (one that left its own sentence unfinished always is). It is told to
    // stop, and comes straight back on when it says it has; one that doesn't answer is replaced.
    if (this.rec && this.stopAskedAt) {
      if (now - this.stopAskedAt >= STOP_WAIT_MS) { this.log("it did not stop — a new recognizer"); this.fresh(); }
    } else if (this.rec && this.heardInSession && !this.live) {
      const after = this.unfinished ? UNFINISHED_FRESH_MS : this.opts.freshAfterMs;
      if (after !== undefined && now - this.lastResultAt >= after) {
        this.log("quiet after speech — starting the recognizer over");
        this.stopAskedAt = now;
        try { this.rec.stop(); } catch { /* it will be replaced */ }
      }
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
    rec.onresult = (e) => {
      if (this.rec !== rec) return;
      const now = this.now();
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
          const text = undouble(String(r[k]?.transcript ?? ""));
          if (text && !alts.includes(text)) alts.push(text);
        }
        if (!alts.length) continue;
        if (this.said.get(i)?.text !== norm(alts[0])) this.log("heard [" + i + "]: “" + alts[0] + "”");
        if (this.live?.idx === i) this.live = null;
        this.take(i, alts);
        if (this.rec !== rec) return; // that sentence closed the mic or the room
      }
      const raw = undouble(open.join(" "));
      const text = norm(raw);
      if (!text || this.said.get(firstOpen)?.text === text) {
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
    this.unfinished = false;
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
   * A result can change after its words were handed over: the device finishes a sentence that had
   * settled, rewrites it, or — a recognizer that never ends its sentences — keeps adding to one
   * long run. Words ADDED after a hand-over are a new sentence (they came after a pause; gluing
   * them on would write "…elevator 3 okay let's go" into the room name). Words CHANGED are the
   * same sentence again, corrected.
   */
  private take(idx: number, alts: string[]) {
    const text = norm(alts[0]);
    if (!text) return;
    const at = this.now();
    const sq = squash(text);
    const prev = this.said.get(idx);
    if (prev && (prev.text === text || prev.sq === sq)) return; // already handed over (settled, then the device finished it)
    let out = alts;
    let replacesLast = false;
    let from = 0;
    if (prev) {
      const added = sq.startsWith(prev.sq) ? wordsFrom(alts[0], prev.sq.length) : null;
      if (added !== null) {
        from = prev.sq.length;
        out = [added];
      } else {
        // changed, or longer from the middle of a word ("…two off" → "…two office carpet")
        const kept = sq.startsWith(prev.sq.slice(0, prev.from)) ? wordsFrom(alts[0], prev.from) : null;
        from = kept === null ? 0 : prev.from;
        if (kept !== null) out = [kept];
        replacesLast = this.lastIdx === idx;
      }
      if (!norm(out[0])) { this.said.set(idx, { text, sq, from }); return; }
    } else {
      const last = this.lastFinal;
      const recent = !!last && at - last.at < SAME_SENTENCE_MS;
      if (recent && last!.text === text) { // handed over twice
        last!.at = at;
        this.said.set(idx, { text, sq, from: 0 });
        this.lastIdx = idx;
        return;
      }
      // longer, and beginning the same way — even mid-word ("…two off" → "…two office carpet")
      replacesLast = recent && text.length > last!.text.length && text.startsWith(last!.text);
    }
    this.said.set(idx, { text, sq, from });
    this.lastIdx = idx;
    this.lastFinal = { text: norm(out[0]), at };
    this.opts.onFinal(out, replacesLast);
  }
}
