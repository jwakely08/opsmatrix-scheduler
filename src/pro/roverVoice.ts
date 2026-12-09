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
// changed for a moment HAVE been said.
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
// (2026-12-09, Josh: "the word commands are actually fine" — but the mic "doesn't turn back on"
// after any interruption: 🎤 off and on, back, another room; "then it will randomly"; and on his
// partner's newer iPad it "turns on for a split second and then it goes red", every time.
// Until today every room, every 🎤 tap and every quiet tap on the screen threw the recognizer away
// and switched a brand-new one on IN THE SAME INSTANT — while the old one was still shutting down.
// An iPad has one microphone session for the whole page: the old recognizer's shutdown takes it
// away from the new one, which then says "started" and hears nothing. WebKit's own engineer names
// it ("the AudioSession being deactivated while speech recognition is running",
// github.com/WebAudio/web-speech-api/issues/96), and the people who fixed the same "stops after a
// few uses on an iPad" all ended in the same place: one recognizer at a time; the next session only
// after the last one has said it ENDED; a watchdog for a start that never answers.
// So, now:
//   • there is only ever ONE recognizer, and nothing is switched on while a session is still
//     shutting down — the start waits for the device's "ended" (or, when that never comes, a pause);
//   • the two ways of switching on that have worked on Josh's iPads since September are kept
//     exactly: a NEW recognizer after a tap (a room, 🎤, a rescue tap) — but now made only once the
//     old one has ended — and the SAME recognizer straight back on when the iPad ends it at a pause;
//   • a room change leaves a session that has heard nothing exactly as it is;
//   • every failure carries the device's own reason out to the screen and the log.
// take() and everything about sentences is untouched.)
//
// (2026-12-09, that night, Josh: "It just stops working. I get one room in and I click on another
// room to continue talking and the mic just doesn't do anything. It's on green and it's listening
// … it's always after either I take a long time to say anything or whenever I click to the next
// room." Those are exactly the two moments this file ENDED A RUNNING SESSION ITSELF and started
// another: a room change (a session that had heard the last room was aborted and replaced), and a
// tap on the screen after five quiet seconds (`rearm()`, there to rescue a deaf mic). The reading
// — NOT measured, no device log has ever been seen — is that on his iPad the session that follows
// one WE ended comes on green and deaf: in every version of this file the deafness he described
// has followed a restart of ours, whatever its timing. So, now:
//   • a session that is running is NEVER ended to make room for another. A room change keeps it
//     and draws a line under what it has heard: those words were the last room's (`old`), and only
//     words said after the line reach the new room;
//   • rearm() is gone. A mic that is green and deaf has one cure, and it is the walker's: 🎤 off,
//     then on — a new recognizer started by that tap.
//   • closing a room (✓ Confirm, ✕) does not end it either: the session RESTS — hearing nothing,
//     for the quiet time — so the next room, tapped soon, carries straight on with it;
//   • when the iPad itself ends a session in a long silence, it is NOT switched straight back on:
//     the mic says it is off (or, with "keep listening", comes back after a pause it can be seen
//     waiting through). The same recognizer straight back on is kept only where it has always
//     worked — a pause in the middle of talking;
//   • after any session WE ended, the next one waits two seconds, not a third of one.
// The only sessions this file still ends are the ones the walker (🎤, a text box) or the quiet
// timer switches OFF.)
//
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
  onerror: ((e: { error: string; message?: string }) => void) | null;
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
 * denied     — not allowed: why = "microphone" (the browser was told no) or "dictation" (the
 *              device's own speech service is switched off — on an iPad, Dictation / Siri)
 * unsupported— this browser has no speech recognizer
 * trouble    — it keeps failing: why = "no-connection", "no-microphone", "no-sound" (it says it is
 *              on but no sound reaches it) or "wont-stay-on" (it ends the moment it starts)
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
  /**
   * languages to ask the recognizer for, best first (default just "en-US"). A device whose speech
   * service has no US English ends every session at once; the next one here is tried before giving up.
   */
  languages?: string[];
}

/** how long the mic waits in silence before closing itself */
export const QUIET_MS = 15000;
/** words that have not changed for this long have been said, whether or not the device says "finished" */
export const SETTLE_MS = 1100;
/** a repeat or a longer version of the last sentence, this soon after it, is the same sentence */
const SAME_SENTENCE_MS = 1200;
/** a device correcting a sentence does it this soon after; later, different words are a new sentence */
const CORRECTION_MS = 4000;
/** told to stop, it has this long to say it has — then it is replaced */
const STOP_WAIT_MS = 1500;
/** after a session WE stopped has ended, the device gets this long before the next one is switched on */
const COOL_MS = 2000;
/** the iPad ending a session this long after the last word is a silence, not a pause in talking */
const LONG_QUIET_MS = 6000;
/** …and with "keep listening" the next session waits this long (it shows "starting" meanwhile) */
const AFTER_SILENCE_MS = 4000;
/** …and this long after a recognizer had to be thrown away without saying it ended */
const REPLACE_MS = 600;
/** a session that ends this fast didn't really run */
const FAST_END_MS = 700;
const MAX_FAST_ENDS = 4;
const RESTART_MS = 300;
/** a recognizer that hasn't started hearing this long after being switched on is replaced */
const START_WAIT_MS = 4000;
const MAX_START_FAILS = 3;
/** waits before the 2nd and 3rd try at a start that never answered */
const START_RETRY_MS = [600, 1500, 3500];
/** "on", but no sound has reached it for this long — on a device that always says when sound arrives */
const NO_SOUND_MS = 3000;
const MAX_NO_SOUND = 2;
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
  /** THE recognizer — only ever one; null until the next start makes one */
  private rec: RecognizerLike | null = null;
  /**
   * What the recognizer is doing, as far as the device has told us:
   *   idle     — no session; it may be switched on
   *   on       — switched on, and it has not said "ended" yet
   *   stopping — WE told it to stop, and it has not said "ended" yet (nothing may be switched on)
   */
  private phase: "idle" | "on" | "stopping" = "idle";
  private wanted = false;
  /** no room is open: the session is kept, nothing it hears counts, and it ends at `restUntil` */
  private resting = false;
  private restUntil = 0;
  private state: VoiceState = "off";
  private lastHeardAt = 0;
  private fastEnds = 0;
  private startFails = 0;
  private noSounds = 0;
  private ticker: ReturnType<typeof setInterval> | null = null;
  /** a start that is waiting its turn */
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  /** how long a stop may go unanswered */
  private stopTimer: ReturnType<typeof setTimeout> | null = null;
  /** nothing is switched on before this time */
  private freeAt = 0;
  private lastFinal: { text: string; at: number } | null = null;
  private openedAt = 0;
  private langIdx = 0;
  /** the device's last own word on why it failed (shown with "won't stay on") */
  private lastError = "";
  /** …and its word in THIS session ("" = none) */
  private sessionError = "";
  /** sessions that said "sound on" before their first words / one that heard words without saying it */
  private soundSaid = 0;
  private soundUnsaid = false;
  // ── this session (one run of the recognizer) ──
  private sessionStartedAt = 0;
  private started = false;
  private startedAt = 0;
  private soundOn = false;
  /**
   * per result of this session: the words already handed over (as written, and squashed), where
   * its current sentence starts, when — and whether the result has shown other words since
   * (`moved`: the same words coming back after that were SAID again, not handed over twice).
   * `oldSq` = the words of this result that were said in an EARLIER room (the session is kept
   * through a room change): the device rewriting them is not this room's sentence; only words
   * after them are.
   */
  private said = new Map<number, { text: string; sq: string; from: number; at: number; moved: boolean; oldSq?: string }>();
  private lastIdx: number | null = null;
  /** words heard but not handed over yet, and since when they have not changed */
  private live: { idx: number; raw: string; text: string; since: number } | null = null;
  private lastResultAt = 0;
  private heardInSession = false;
  /** when the device said its sound ended (0 = it hasn't) — a session should end right after */
  private audioEndedAt = 0;

  constructor(opts: VoiceOptions) { this.opts = opts; }

  get isOpen(): boolean { return this.wanted && !this.resting; }
  get current(): VoiceState { return this.state; }
  /** the device's own last error word ("" when it gave none) — for the screen, beside "won't stay on" */
  get deviceError(): string { return this.lastError; }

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
    if (this.wanted && this.resting) {
      // the session that was resting between rooms carries straight on — nothing is switched on
      this.resting = false;
      this.lastHeardAt = this.now();
      this.log("a room opened — the resting session carries on");
      this.setState(this.phase === "on" && this.started ? "listening" : "starting");
      this.want();
      return;
    }
    if (this.wanted) { this.lastHeardAt = this.now(); return; }
    this.wanted = true;
    this.fastEnds = 0;
    this.startFails = 0;
    this.noSounds = 0;
    this.lastError = "";
    this.lastFinal = null;
    this.lastHeardAt = this.openedAt = this.now();
    this.setState("starting");
    this.want();
    if (this.wanted && this.ticker === null) this.ticker = setInterval(() => this.tick(), TICK_MS);
  }

  /**
   * Switch the mic off; nothing said after this is heard. `forget` also lets go of the recognizer
   * (the page is going to the background — the one it comes back to may not be alive).
   */
  close(forget = false): void {
    this.shut("off");
    if (forget && this.rec) { this.log("recognizer let go"); this.replace(COOL_MS); }
  }

  /**
   * The room was closed and no other is open. A session that is running is NOT ended (ending one
   * and starting another is what leaves an iPad's mic green and deaf): it rests — nothing it hears
   * counts — so a room tapped soon carries on with it. Left resting for the quiet time, it is
   * switched off for real.
   */
  rest(): void {
    if (!this.wanted || this.resting) return;
    if (this.phase !== "on" || !this.started) { this.close(); return; }
    this.newRoom();
    this.resting = true;
    this.restUntil = this.now() + (this.opts.quietMs ?? QUIET_MS);
    this.log("no room open — the session rests");
    this.setState("off");
  }

  /**
   * The room changed: the next sentence belongs to a new room, never to the last one. The session
   * is KEPT — ending it and starting another is what left the mic green and deaf on an iPad — and a
   * line is drawn under everything it has heard: those words were the last room's.
   */
  newRoom(): void {
    const now = this.now();
    this.lastFinal = null;
    this.lastHeardAt = now;
    // words still being said as the room changed were the last room's (flush() hands them over
    // first when the walker leaves on purpose): heard, and never written into the next one
    if (this.live) {
      const l = this.live;
      this.said.set(l.idx, { text: l.text, sq: squash(l.text), from: this.said.get(l.idx)?.from ?? 0, at: now, moved: false });
    }
    this.live = null;
    this.lastIdx = null;
    for (const was of this.said.values()) was.oldSq = was.sq;
    if (!this.wanted) return;
    this.opts.onInterim("");
    if (this.phase === "on") this.log("new room — the same session carries on");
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

  /** this session is still the one that counts: same recognizer, on, and the mic is wanted */
  private hearing(rec: RecognizerLike): boolean {
    return this.rec === rec && this.phase === "on" && this.wanted;
  }

  private clearTimers(start: boolean, stop: boolean) {
    if (start && this.startTimer !== null) { clearTimeout(this.startTimer); this.startTimer = null; }
    if (stop && this.stopTimer !== null) { clearTimeout(this.stopTimer); this.stopTimer = null; }
  }

  /**
   * Get a session running — IN TURN. One that is on stays on; while one is stopping nothing
   * happens here (its "ended" calls this again); otherwise the recognizer is switched on as soon
   * as the device has had its pause (at once, inside the tap, when it has).
   */
  private want() {
    if (!this.wanted || this.phase !== "idle" || this.startTimer !== null) return;
    const wait = this.freeAt - this.now();
    if (wait <= 0) { this.begin(); return; }
    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      if (this.wanted && this.phase === "idle") this.begin();
    }, wait);
  }

  /** tell the running session to end; nothing may be switched on until it answers (or runs out of time) */
  private halt() {
    if (this.phase !== "on" || !this.rec) return;
    const rec = this.rec;
    this.phase = "stopping";
    this.live = null;
    try { if (rec.abort) rec.abort(); else rec.stop(); } catch { /* already stopped — its "ended" may never come */ }
    if (this.phase !== "stopping") return; // it answered on the spot
    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      if (this.phase !== "stopping") return;
      this.log("it never said it stopped — a new recognizer");
      this.replace(REPLACE_MS);
      this.want();
    }, STOP_WAIT_MS);
  }

  /** throw the recognizer away (it broke, or cannot be trusted); the next start makes a new one, after `wait` */
  private replace(wait: number) {
    const rec = this.rec;
    this.rec = null;
    this.clearTimers(false, true);
    if (rec) {
      rec.onstart = rec.onresult = rec.onend = rec.onerror = null;
      try { rec.onaudiostart = rec.onaudioend = rec.onspeechstart = rec.onspeechend = null; } catch { /* not there */ }
      try { if (rec.abort) rec.abort(); else rec.stop(); } catch { /* already stopped */ }
    }
    this.phase = "idle";
    this.live = null;
    this.freeAt = Math.max(this.freeAt, this.now() + wait);
  }

  /** end this session and bring the mic back on — in turn */
  private restart() {
    this.live = null;
    this.opts.onInterim("");
    if (this.phase === "on") this.halt();
    if (!this.wanted) return;
    this.setState("starting");
    this.want();
  }

  private shut(state: VoiceState, why?: string) {
    this.wanted = false;
    this.resting = false;
    if (this.ticker !== null) { clearInterval(this.ticker); this.ticker = null; }
    this.clearTimers(true, false);
    this.live = null;
    this.halt();
    this.opts.onInterim("");
    this.setState(state, why);
  }

  private tick() {
    if (!this.wanted) return;
    const now = this.now();
    if (this.resting) {
      if (now >= this.restUntil) { this.log("rested long enough — switching off"); this.shut("off"); }
      return;
    }
    // words that have stopped changing have been said — the device doesn't have to agree
    if (this.live && now - this.live.since >= SETTLE_MS) {
      const l = this.live;
      this.live = null;
      this.log("settled: “" + l.raw + "”");
      this.take(l.idx, [l.raw]);
      this.opts.onInterim("");
      if (!this.wanted) return;
    }
    if (this.phase === "on") {
      // switched on, and it never answered: a new recognizer after a pause that grows, then say so
      if (!this.started && now - this.sessionStartedAt >= START_WAIT_MS) {
        this.startFails++;
        this.log("never started");
        if (this.startFails >= MAX_START_FAILS) { this.replace(REPLACE_MS); this.shut("trouble", "wont-stay-on"); return; }
        this.replace(START_RETRY_MS[this.startFails - 1] ?? REPLACE_MS);
        this.setState("starting");
        this.want();
        return;
      }
      // It says it is on, but the sound never arrived — on a device that has ALWAYS said "sound on"
      // before its first words (learned here, never assumed): the session is deaf.
      if (this.started && !this.soundOn && !this.heardInSession && this.soundSaid >= 2 && !this.soundUnsaid &&
        now - this.startedAt >= NO_SOUND_MS) {
        this.noSounds++;
        this.log("on, but no sound is reaching it");
        if (this.noSounds > MAX_NO_SOUND) { this.replace(REPLACE_MS); this.shut("trouble", "no-sound"); return; }
        this.replace(START_RETRY_MS[this.noSounds - 1] ?? REPLACE_MS);
        this.setState("starting");
        this.want();
        return;
      }
      // The device said its sound ended, but not that the session did: the session is dead.
      if (this.audioEndedAt && now - this.audioEndedAt >= STOP_WAIT_MS) {
        this.log("the sound ended but the session didn't — starting it over");
        this.audioEndedAt = 0;
        this.restart();
      }
    }
    if (!this.opts.keepOpen() && now - this.lastHeardAt >= (this.opts.quietMs ?? QUIET_MS)) this.shut("off", "quiet");
  }

  private language(): string {
    const langs = this.opts.languages?.length ? this.opts.languages : ["en-US"];
    return langs[this.langIdx % langs.length];
  }

  /** a recognizer of our own: set up once, its events answered for as long as it is THE recognizer */
  private wire(rec: RecognizerLike) {
    rec.continuous = true;
    rec.interimResults = true;
    if (this.opts.alternatives) { try { rec.maxAlternatives = this.opts.alternatives; } catch { /* not settable here */ } }

    rec.onstart = () => {
      if (this.rec !== rec || this.phase !== "on") return;
      this.started = true;
      this.startedAt = this.now();
      this.startFails = 0;
      if (this.wanted && !this.resting) this.setState("listening");
    };
    try {
      rec.onaudiostart = () => { if (this.rec === rec && this.phase === "on") { this.audioEndedAt = 0; this.soundOn = true; this.noSounds = 0; this.log("device: sound on"); } };
      rec.onaudioend = () => { if (this.rec === rec && this.phase === "on") { this.audioEndedAt = this.now(); this.log("device: sound off"); } };
      rec.onspeechstart = () => { if (this.rec === rec && this.phase === "on") this.log("device: speech"); };
      rec.onspeechend = () => { if (this.rec === rec && this.phase === "on") this.log("device: speech over"); };
    } catch { /* a recognizer without them */ }
    rec.onresult = (e) => {
      // nothing said while it is off, or being stopped, is heard
      if (!this.hearing(rec)) return;
      const now = this.now();
      if (this.resting) {
        // between rooms: heard by nobody — and marked, so none of it reaches the next room
        const open: string[] = [];
        let firstOpen = -1;
        for (let i = 0; i < e.results.length; i++) {
          const r = e.results[i];
          const words = String(r?.[0]?.transcript ?? "").trim();
          if (!r || !words) continue;
          if (!r.isFinal) { open.push(words); if (firstOpen < 0) firstOpen = i; continue; }
          const q = squash(norm(words));
          this.said.set(i, { text: norm(words), sq: q, from: q.length, at: now, moved: false, oldSq: q });
        }
        if (firstOpen >= 0) {
          const t = norm(open.join(" ")), q = squash(t);
          this.said.set(firstOpen, { text: t, sq: q, from: q.length, at: now, moved: false, oldSq: q });
        }
        this.heardInSession = true;
        this.lastResultAt = now;
        return;
      }
      this.audioEndedAt = 0;
      this.lastHeardAt = this.lastResultAt = now;
      this.fastEnds = 0;
      this.startFails = 0;
      this.noSounds = 0;
      if (!this.started) { this.started = true; this.startedAt = now; }
      if (!this.heardInSession) { if (this.soundOn) this.soundSaid++; else this.soundUnsaid = true; }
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
        if (!this.hearing(rec)) return; // that sentence closed the mic or the room
      }
      const raw = open.join(" ").replace(/\s+/g, " ").trim();
      const text = norm(raw);
      // the same words as were handed over from this result: nothing new — unless the result has
      // shown other words in between, and then they were SAID again
      const was = text ? this.said.get(firstOpen) : undefined;
      const same = !!was && (was.text === text || was.sq === squash(text));
      if (was && !same && !squash(text).startsWith(was.sq)) was.moved = true;
      // a result that held the last room's words and now holds far fewer was started again from
      // nothing: what it holds is this room's (a run that only ever grows never does that)
      if (was?.oldSq !== undefined && !same && !squash(text).startsWith(was.oldSq) && squash(text).length < 0.6 * was.oldSq.length) was.oldSq = undefined;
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
      const words = String(e?.message ?? "").replace(/\s+/g, " ").trim().slice(0, 140);
      this.log("device error: " + err + (words ? " — " + words : ""));
      if (!this.hearing(rec)) return; // our own stop, answered
      if (err && err !== "no-speech") this.lastError = this.sessionError = err;
      if (err === "not-allowed") this.shut("denied", "microphone");
      else if (err === "service-not-allowed") this.shut("denied", "dictation");
      else if (err === "audio-capture") this.shut("trouble", "no-microphone");
      else if (err === "network") this.shut("trouble", "no-connection");
      // "no-speech", "aborted" and the rest: onend follows and decides
    };
    rec.onend = () => {
      if (this.rec !== rec) return;
      const was = this.phase;
      this.clearTimers(false, true);
      this.phase = "idle";
      this.log("device stopped listening");
      if (was !== "on") {
        // WE stopped it, and now it HAS stopped: it is done with (a recognizer can go deaf without
        // saying so, and a new one after a tap is what has always worked on an iPad). The device
        // gets a breath, then whatever is wanted now gets a new one.
        this.replace(COOL_MS);
        this.want();
        return;
      }
      // it ended by itself. Words it heard but never finished are still words that were said
      if (this.live) {
        const l = this.live;
        this.live = null;
        this.take(l.idx, [l.raw]);
      }
      this.opts.onInterim("");
      if (this.rec !== rec || !this.wanted || this.phase !== "idle") return;
      // it ended while resting between rooms: off, and the next room gets a new one from its tap
      if (this.resting) { this.replace(0); this.shut("off"); return; }
      // a recognizer that ends the moment it starts isn't working: a longer pause each time, a new
      // recognizer the second time, the next language the third — then stop, and say so
      if (this.now() - this.sessionStartedAt < FAST_END_MS) {
        this.fastEnds++;
        if (this.fastEnds >= MAX_FAST_ENDS) { this.shut("trouble", "wont-stay-on"); return; }
        this.setState("starting");
        if (this.fastEnds >= 2) this.replace(0);
        if (this.fastEnds === 3 || this.sessionError === "language-not-supported") {
          this.langIdx++;
          this.log("trying language " + this.language());
        }
        this.freeAt = Math.max(this.freeAt, this.now() + RESTART_MS * this.fastEnds);
        this.want();
        return;
      }
      this.fastEnds = 0;
      // It ended in a long SILENCE (not a pause in the middle of talking). Switched straight back
      // on here it has come up green and deaf on an iPad — so it is not: the mic says it is off,
      // and the walker's tap starts a new one; with "keep listening" a new one comes on after a
      // pause, showing "starting" until it has.
      if (this.started && this.now() - this.lastResultAt >= LONG_QUIET_MS) {
        this.log("it ended in a long silence — not switching it straight back on");
        if (!this.opts.keepOpen()) { this.replace(0); this.shut("off", "quiet"); return; }
        this.replace(AFTER_SILENCE_MS);
        this.setState("starting");
        this.want();
        return;
      }
      // the iPad ends at every pause — the SAME recognizer straight back on is the fastest way to
      // hear the next words; "starting" shows until it's really back
      this.begin();
    };
  }

  /** switch the recognizer on (making one first when there is none) — only ever from `idle` */
  private begin() {
    if (this.phase !== "idle") return;
    let rec = this.rec;
    const made = !rec;
    if (!rec) {
      rec = this.opts.make();
      if (!rec) { this.shut("unsupported"); return; }
      this.rec = rec;
      this.wire(rec);
    }
    this.sessionStartedAt = this.now();
    this.started = false;
    this.startedAt = 0;
    this.soundOn = false;
    this.sessionError = "";
    this.said.clear();
    this.lastIdx = null;
    this.live = null;
    this.heardInSession = false;
    this.audioEndedAt = 0;
    this.lastResultAt = this.sessionStartedAt;
    this.setState("starting");
    this.phase = "on";
    try {
      rec.lang = this.language();
      rec.start();
      this.log(made ? "switched on (a new recognizer)" : "switched back on");
    } catch (err) {
      // it says it is still running, or it is broken: this one is finished with
      this.log("would not switch on: " + String((err as { name?: string })?.name ?? err).slice(0, 60));
      this.startFails++;
      this.replace(START_RETRY_MS[this.startFails - 1] ?? REPLACE_MS);
      if (this.startFails >= MAX_START_FAILS) { this.shut("trouble", "wont-stay-on"); return; }
      this.want();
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
    let prev = this.said.get(idx);
    let out = alts;
    let replacesLast = false;
    let from = 0;
    // The line under the LAST room's words (the session is kept through a room change): nothing
    // before `cut` is ever handed to this room.
    let cut = 0;
    let oldSq: string | undefined;
    if (prev && prev.oldSq !== undefined) {
      const line = this.lastRoomLine(prev, sq, at);
      if (line === "theirs") {
        // the last room's sentence, finished or rewritten by the device after the walker moved on
        this.log("the last room's words, changed by the device — not this room's");
        this.said.set(idx, { text, sq, from: sq.length, at: prev.at, moved: false, oldSq: sq });
        return;
      }
      if (line !== "new") {
        cut = line.cut;
        oldSq = line.oldSq;
        // the device rewrote some of them: what was handed over since is measured from the new line
        if (line.oldSq !== prev.oldSq) {
          const since = prev.sq.startsWith(prev.oldSq) ? prev.sq.slice(prev.oldSq.length) : "";
          prev = { ...prev, sq: line.oldSq + since, from: Math.max(cut, prev.from - prev.oldSq.length + cut), oldSq: line.oldSq };
        }
      }
    }
    if (prev && (prev.text === text || prev.sq === sq)) {
      // handed over already (settled, then the device finished it) — unless the result showed
      // other words in between: then the walker said the same thing again ("floor type … floor type")
      if (!prev.moved) { if (oldSq !== prev.oldSq || prev.sq !== this.said.get(idx)?.sq) this.said.set(idx, { ...prev, text, oldSq }); return; }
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
      if (!norm(out[0])) { this.said.set(idx, { text, sq, from, at, moved: false, oldSq }); return; }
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
    if (cut > from) {
      // whatever this is, it starts in the last room's words: only what comes after the line counts
      const after = wordsFrom(alts[0], cut);
      if (after === null || !norm(after)) { this.said.set(idx, { text, sq, from: cut, at: prev?.at ?? at, moved: false, oldSq }); return; }
      out = [after];
      from = cut;
    }
    this.said.set(idx, { text, sq, from, at, moved: false, oldSq });
    this.lastIdx = idx;
    this.lastFinal = { text: norm(out[0]), at };
    this.opts.onFinal(out, replacesLast);
  }

  /**
   * A result that held the LAST room's words has changed. Where do those words end now?
   *   • { cut, oldSq } — they are still at the front (as they were, or rewritten a little by the
   *     device): this room's words start after `cut` squashed characters;
   *   • "theirs" — it is the last room's sentence again, corrected: none of it is this room's;
   *   • "new"    — the result was re-used for a sentence of this room.
   */
  private lastRoomLine(prev: { sq: string; at: number; oldSq?: string }, sq: string, at: number): { cut: number; oldSq: string } | "theirs" | "new" {
    const old = prev.oldSq ?? "";
    if (sq.startsWith(old)) return { cut: old.length, oldSq: old };
    // the device changed a word in them: their last sounds, about where they were, mark the line
    const tail = old.slice(-Math.min(10, old.length));
    const slack = 3 + Math.floor(old.length * 0.3);
    const q = tail.length >= 4 ? sq.indexOf(tail, Math.max(0, old.length - tail.length - slack)) : -1;
    if (q >= 0 && q <= old.length - tail.length + slack) return { cut: q + tail.length, oldSq: sq.slice(0, q + tail.length) };
    let alike = 0;
    while (alike < old.length && alike < sq.length && old[alike] === sq[alike]) alike++;
    if (at - prev.at < CORRECTION_MS && alike >= 0.6 * Math.max(old.length, sq.length)) return "theirs";
    // as long as they were and beginning the way they did, with an ending that can't be found: theirs
    if (sq.length >= old.length && alike >= 0.5 * old.length) return "theirs";
    return "new";
  }
}

/**
 * The mic has stopped for a reason the walker can do something about: what happened, and what to
 * do, in order, in plain words (Josh, 2026-12-09: on his partner's iPad the mic "turns on for a
 * split second and then it goes red" — and the screen never said why). null = nothing to explain.
 */
export function micHelp(state: VoiceState, why: string, o: { apple: boolean; homeScreen: boolean }): { title: string; steps: string[] } | null {
  const pad = o.apple ? "the iPad" : "this device";
  if (state === "denied" && why === "dictation") {
    return {
      title: o.apple ? "This iPad's Dictation is switched off — voice needs it." : "This device's speech service is switched off — voice needs it.",
      steps: o.apple ? [
        "Open the iPad's Settings › General › Keyboard and switch on Enable Dictation.",
        "If it still won't listen, also switch Siri on (Settings › Siri).",
        "A switch that is greyed out is being held off by Screen Time or a work profile.",
        "Come back here and tap 🎤."
      ] : ["Switch on voice typing / speech recognition in this device's settings, then tap 🎤."]
    };
  }
  if (state === "denied") {
    return {
      title: "The microphone is blocked for OpsMatrix.",
      steps: o.apple ? [
        "Open the iPad's Settings, find Safari (on newer iPads it is under Apps), then Microphone, and choose Ask or Allow.",
        "Come back here, tap 🎤, and tap Allow when the iPad asks."
      ] : ["Tap the 🔒 beside the web address, find Microphone and choose Allow.", "Then tap 🎤."]
    };
  }
  if (state !== "trouble") return null;
  if (why === "no-connection") {
    return { title: "Voice needs the internet here, and this spot has none.", steps: ["Move to where " + pad + " has Wi-Fi or signal, then tap 🎤."] };
  }
  if (why === "no-microphone") {
    return {
      title: (o.apple ? "The iPad" : "This device") + " would not hand over its microphone.",
      steps: ["Another app may be using it — a call, FaceTime, a recording. Close it.", "Then tap 🎤."]
    };
  }
  if (why === "no-sound") {
    return {
      title: "The mic says it is on, but no sound is reaching it.",
      steps: [
        "Headphones or a Bluetooth speaker connected? Disconnect them.",
        "Wait five seconds, then tap 🎤.",
        "Still nothing: close OpsMatrix completely (swipe it away) and open it again."
      ]
    };
  }
  return {
    title: (o.apple ? "The iPad" : "This device") + " switches the mic off the moment it comes on.",
    steps: o.apple ? [
      "Open the iPad's Settings › General › Keyboard and make sure Enable Dictation is on.",
      "Open Notes, tap the 🎤 on the iPad's keyboard and say a few words. The first time, the iPad may need Wi-Fi to fetch its voice file. If Notes can't hear you either, it is the iPad — not OpsMatrix.",
      ...(o.homeScreen ? ["You opened OpsMatrix from its home-screen icon. Try it in Safari instead — some iPads only allow voice there."] : []),
      "Close other apps that use the microphone, then tap 🎤."
    ] : ["Close other apps that use the microphone, then tap 🎤.", "Still nothing: close this page and open it again."]
  };
}
