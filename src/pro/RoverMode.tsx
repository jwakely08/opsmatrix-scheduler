// ROVER MODE (Josh's final launch feature, 2026-09-01): full-screen,
// voice-first space validation for walking the hospital with an iPad or
// iPhone. Tap a room on the matrix → the mic opens → speak the data points
// plainly ("102 office Dr. Smith's office carpet zero fixtures") → the card
// fills instantly → say "confirm" (or thumb the big button) → the room SAVES
// on the spot → tap the next room.
//
// Speed decisions (Josh: "seamless and quick, no loading"):
//   • Speech: the device's OWN recognizer (Web Speech API) — on-device,
//     streaming, free, works in dead zones. roverVoice.ts runs it: the mic
//     opens with the room and CLOSES ITSELF after a quiet while (Josh,
//     2026-12-05: "very, very touchy" — an always-open mic wrote the corridor's
//     conversations into the rooms). 🎤 opens it again; "Keep listening" is the
//     old hands-free way. Every sentence heard is shown, with ↩ Undo.
//   • Parsing: roverParse.ts — a local grammar over Scope's own vocabulary.
//     Zero network per room; the fields fill the moment a sentence lands.
//     THE TRIGGER WORD IS THE FIELD (Josh, 2026-12-08): "room number L 123",
//     "room name elevator three", "room type office", "floor type carpet",
//     "two fixtures". A pause after the trigger is fine — the next words are
//     its value.
//   • 📋 "Copy what the mic heard" copies the device's own account of the last
//     few minutes (what it heard, when it stopped and started) so a bad day
//     with the mic can be sent to whoever is fixing it.
//   • Saving: every ✓ Confirm commits immediately — and so does every way out of
//     a room (Josh, 2026-10-28: "I hit save and exit and nothing happens"):
//     tapping the next room, ✕, tapping the plan, another floor, Save & Exit,
//     the iPad locking or switching apps. Only "cancel" throws the changes away.
//   • 📍 My location drops a YOU pin where you tap. Automatic dead-reckoning
//     was deliberately dropped: phone motion sensors drift metres in the
//     first corridor, and a dot that lies is worse than no dot.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  applyRoomType, applyFloorType, spaceIncomplete, syncSpaceMinutes, refreshScheduleCoverage, FLOOR_TYPES,
  type ClassicData, type ClassicPlan, type ClassicSpace
} from "./classicStore";
import { typeIdFromLabelStrict, type Rules } from "./rules";
import { MapCanvas, BuildingBadge } from "./MapCanvas";
import { pickAlternative, mergeDraft, type RoverDraft, type RoverTrigger } from "./roverParse";
import { RoverVoice, micHelp, type RecognizerLike, type VoiceState } from "./roverVoice";
import { readFlag, writeFlag } from "./flags";
import { useCloneMode, CloneBar } from "./CloneMode";
import { RoomTypeOptions } from "./RoomTypeOptions";
import { DeptSelect, FixtureSelect } from "./fieldSelects";

type Shapes = Map<string, { pts: { x: number; y: number }[]; path: string; c: { x: number; y: number } }>;

// the browser's own recognizer, if this device has one
function getRecognizer(): (new () => RecognizerLike) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => RecognizerLike) | null;
}

/** this device's choice: the mic stays open until switched off (off by default — it closes itself) */
const KEEP_MIC_KEY = "om_rover_keepmic";

/** Apple's recognizer (every browser on an iPad or iPhone, and Safari on a Mac) — the one that needs the most care */
function appleRecognizer(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || String(navigator.vendor ?? "").includes("Apple");
}

/** opened from the home-screen icon (its own window, no Safari bars) rather than in a Safari tab */
function homeScreenApp(): boolean {
  try {
    return (navigator as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
  } catch { return false; }
}

/** US English first; then this device's own English (a device with no US English voice ends every session at once) */
function voiceLanguages(): string[] {
  const own = String(navigator.language ?? "");
  return /^en-[A-Za-z]{2}$/.test(own) && own.toLowerCase() !== "en-us" ? ["en-US", own] : ["en-US"];
}

/** what the room's card held before the last sentence was heard — what ↩ Undo puts back */
interface Before { draft: RoverDraft; touched: Set<keyof RoverDraft>; nameSpoken: boolean; waiting: RoverTrigger | null }

/** a trigger said with nothing after it waits this long for its value */
const WAITING_MS = 12000;
const WAITING_FOR: Record<RoverTrigger, string> = {
  number: "Room number — say it now", name: "Room name — say it now", type: "Room type — say it now",
  floor: "Floor type — carpet, tile or concrete?", department: "Department — say it now", fixtures: "Fixtures — how many?"
};
const FIELD_WORDS: Record<keyof RoverDraft, string> = {
  roomNumber: "number", roomName: "name", roomType: "type", floorType: "floor", fixtureCount: "fixtures", department: "department"
};

export function RoverMode({ plan, plans, onPlan, spaces, shapes, rules, commit, building, onExit }: {
  plan: ClassicPlan;
  plans: ClassicPlan[];
  onPlan: (id: string) => void;
  spaces: ClassicSpace[];
  shapes: Shapes;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
  building: string;
  onExit: () => void;
}) {
  const [selId, setSelId] = useState<string | null>(null);
  const [draft, setDraft] = useState<RoverDraft>({});
  const [heard, setHeard] = useState("");           // the words being said right now
  const [lastHeard, setLastHeard] = useState("");   // the last finished sentence, as it was read
  const [canUndo, setCanUndo] = useState(false);
  const [micState, setMicState] = useState<VoiceState>("off");
  const [micWhy, setMicWhy] = useState("");
  const [micError, setMicError] = useState("");     // the device's own word for why it failed
  // the same sentences, said with the keyboard's own microphone or typed — for a device whose
  // browser will not listen at all
  const [typedOpen, setTypedOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const hearRef = useRef<(alternatives: string[], replacesLast: boolean) => void>(() => {});
  const [keepMic, setKeepMic] = useState(() => readFlag(KEEP_MIC_KEY));
  const keepMicRef = useRef(keepMic);
  keepMicRef.current = keepMic;
  const undoRef = useRef<Before | null>(null);
  // "room name" … pause: the trigger waits for the next words (and when it was said)
  const waitingRef = useRef<{ kind: RoverTrigger; at: number } | null>(null);
  const [waiting, setWaiting] = useState<RoverTrigger | null>(null);
  const setWaitingNow = (kind: RoverTrigger | null) => {
    waitingRef.current = kind ? { kind, at: Date.now() } : null;
    setWaiting(kind);
  };
  // what the device's recognizer really did, most recent last — for 📋 Copy what the mic heard
  const micLogRef = useRef<string[]>([]);
  const logMic = (line: string) => {
    const log = micLogRef.current;
    log.push(line);
    if (log.length > 400) log.splice(0, log.length - 400);
  };
  const voiceRef = useRef<RoverVoice | null>(null);
  const [confirmedIds, setConfirmedIds] = useState<Set<string>>(new Set());
  const [placingMe, setPlacingMe] = useState(false);
  const [mePin, setMePin] = useState<{ x: number; y: number } | null>(null);
  const [flash, setFlash] = useState("");

  const selected = spaces.find((s) => s.id === selId) ?? null;
  // the rooms as saved, for the voice's numbers and for saving only what changed
  const spacesRef = useRef(spaces);
  spacesRef.current = spaces;
  // a name was already said for the open room: a stray word can't replace it
  const nameSpokenRef = useRef(false);
  // ⎘ Clone, the same as Max Space's: copy one room's details onto every room tapped
  const clone = useCloneMode(spaces, commit, rules);
  // the fields the walker typed or said in the open room — what leaving it saves
  const touchedRef = useRef(new Set<keyof RoverDraft>());
  const lastSavedRef = useRef("");
  /** a typed change: the card shows it, and leaving the room saves it */
  const edit = (patch: RoverDraft) => {
    for (const k of Object.keys(patch) as (keyof RoverDraft)[]) touchedRef.current.add(k);
    // typing settles the card as it stands: Undo no longer reaches back past it
    undoRef.current = null;
    setCanUndo(false);
    setDraft((prev) => ({ ...prev, ...patch }));
  };
  // department is STICKY across the walk (Josh, 2026-09-13): a walker
  // validates a wing at a time — say "department imaging" once and every
  // room after carries it until a different department is spoken or typed
  const lastDeptRef = useRef<string>("");
  const deptOptions = [...new Set(spaces
    .map((s) => String(s.department ?? "").trim()).filter(Boolean))].sort();
  // the confirm path reads these from voice callbacks — refs keep them live
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  /** the card changes NOW — a "…confirm" in the same breath saves what was just said */
  const setDraftNow = (d: RoverDraft) => { draftRef.current = d; setDraft(d); };
  const selRef = useRef<string | null>(null);
  selRef.current = selId;

  // ── native fullscreen where it exists (Android/desktop; iOS uses our
  // fixed overlay, which is the real fullscreen there) ─────────────────────
  useEffect(() => {
    document.documentElement.requestFullscreen?.().catch(() => { /* iOS — overlay is enough */ });
    return () => { document.exitFullscreen?.().catch(() => { /* not fullscreen */ }); };
  }, []);

  /**
   * Save what the open room's card holds — only when it differs from the room as saved. Every
   * way out of a room comes through here; `force` marks the room validated even unchanged
   * (✓ Confirm: "it's right as it is").
   */
  const saveOpen = useCallback((force = false): boolean => {
    const id = selRef.current;
    if (!id || leavingUnsavedRef.current) return false; // ✕ Cancel & Exit: the open room is left as it was
    // words said a moment ago that the mic hasn't handed over yet belong to this room
    voiceRef.current?.flush();
    // leaving a room saves what the walker typed or said there; ✓ Confirm saves the whole card
    // (the sticky department rides only on a confirm, never on a room tapped just to look)
    const full = draftRef.current;
    const d: RoverDraft = force ? full : {};
    if (!force) for (const k of touchedRef.current) (d as Record<string, unknown>)[k] = full[k];
    const was = spacesRef.current.find((s) => s.id === id);
    if (!was) return false;
    const stamp = JSON.stringify([id, d]);
    if (!force && stamp === lastSavedRef.current) return false; // already saved, just now
    const same = (a: unknown, b: unknown) => String(a ?? "").trim() === String(b ?? "").trim();
    const typeOf = (label: unknown) => typeIdFromLabelStrict(rules, String(label ?? "")) ?? String(label ?? "").trim();
    const changed =
      (d.roomNumber !== undefined && !same(d.roomNumber, was.roomNumber)) ||
      (d.roomName !== undefined && !same(d.roomName, was.roomName)) ||
      (d.floorType !== undefined && !same(d.floorType, was.floorType)) ||
      (d.fixtureCount !== undefined && Number(d.fixtureCount) !== (Number(was.fixtureCount) || 0)) ||
      (d.department !== undefined && !same(d.department, was.department)) ||
      (d.roomType !== undefined && typeOf(d.roomType) !== typeOf(was.roomType));
    if (!changed && !force) return false;
    if (changed) {
      commit((data) => {
        const sp = (data.v7.spaces ?? []).find((s) => s.id === id);
        if (!sp) return;
        if (d.roomNumber !== undefined) sp.roomNumber = d.roomNumber;
        if (d.roomName !== undefined) sp.roomName = d.roomName;
        // floor before type, so a re-typed room gets the NEW floor's tasks
        if (d.floorType !== undefined) applyFloorType(sp, d.floorType, rules);
        if (d.fixtureCount !== undefined) sp.fixtureCount = d.fixtureCount;
        if (d.department !== undefined) sp.department = d.department;
        if (d.roomType !== undefined && typeOf(d.roomType) !== typeOf(sp.roomType)) {
          const tid = typeIdFromLabelStrict(rules, d.roomType);
          if (tid) applyRoomType(sp, tid, rules); // label + auto tasks + minutes
          else sp.roomType = d.roomType;
        }
        syncSpaceMinutes(sp, rules);
        refreshScheduleCoverage(data, rules, [sp.id]); // a schedule that has the room follows its new tasks
      });
      lastSavedRef.current = stamp;
    }
    if (d.department) lastDeptRef.current = d.department; // carries to the next rooms
    setConfirmedIds((prev) => new Set(prev).add(id));
    setFlash("✓ Saved " + (d.roomNumber || was.roomNumber || ""));
    setTimeout(() => setFlash(""), 1400);
    return true;
  }, [commit, rules]);

  /**
   * ✕ Cancel & Exit (Josh, 2026-12-09: "the availability to cancel and exit without having to save
   * and exit"): leave Rover and throw away what is on the open room's card. Rooms already saved on
   * this walk (✓ Confirm, or left by tapping the next room) stay saved — they were saved then.
   */
  const leavingUnsavedRef = useRef(false);
  const cancelAndExit = () => {
    leavingUnsavedRef.current = true; // every way out saves (unmount, the page hiding) — not this one
    voiceRef.current?.close(); // nothing said from here on is heard
    onExit();
  };

  /** close the open room's card — saving it, unless the walker said "cancel" */
  const closeRoom = useCallback((save = true) => {
    if (save) saveOpen();
    setSelId(null);
    setDraft({});
    setHeard("");
    setLastHeard("");
    undoRef.current = null;
    setCanUndo(false);
    setWaitingNow(null);
  }, [saveOpen]);

  const confirmRoom = useCallback(() => {
    saveOpen(true);
    closeRoom(false);
  }, [saveOpen, closeRoom]);

  // the iPad locking, or switching to another app, never loses the open room
  const saveRef = useRef(saveOpen);
  saveRef.current = saveOpen;
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") saveRef.current(); };
    const onPageHide = () => saveRef.current();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      saveRef.current(); // leaving Rover any other way saves too
    };
  }, []);

  const confirmRef = useRef(confirmRoom);
  confirmRef.current = confirmRoom;
  const closeRef = useRef(closeRoom);
  closeRef.current = closeRoom;

  /** ↩ Undo: the card goes back to how it was before the last sentence was heard */
  const undoHeard = useCallback(() => {
    const was = undoRef.current;
    if (!was) return;
    undoRef.current = null;
    touchedRef.current = new Set(was.touched);
    nameSpokenRef.current = was.nameSpoken;
    setDraftNow(was.draft);
    setCanUndo(false);
    setLastHeard("");
    setWaitingNow(was.waiting);
  }, []);
  const undoHeardRef = useRef(undoHeard);
  undoHeardRef.current = undoHeard;

  // ── the mic (roverVoice.ts): opens with the room, closes itself when it's quiet ─────
  useEffect(() => {
    const RC = getRecognizer();
    const apple = appleRecognizer();
    logMic("— Rover opened · mic v3 (one recognizer, starts in turn) · " +
      (RC ? (apple ? "Apple recognizer" : "browser recognizer") : "no recognizer") + " · " +
      (homeScreenApp() ? "home-screen app" : "browser tab") + " · " + String(navigator.language ?? "") + " · " + navigator.userAgent.slice(0, 120));
    const hear = (alternatives: string[], replacesLast: boolean) => {
      const open = spacesRef.current.find((s) => s.id === selRef.current);
      if (!open) return;
      // the same sentence again with more on the end: start from the card as it was before it
      const held = waitingRef.current;
      const before: Before = replacesLast && undoRef.current ? undoRef.current : {
        draft: draftRef.current, touched: new Set(touchedRef.current), nameSpoken: nameSpokenRef.current,
        waiting: held && Date.now() - held.at < WAITING_MS ? held.kind : null
      };
      // the open room's own number and this floor's: "297" and "F V 4 297" mean FV4-297
      const { text, parse } = pickAlternative(alternatives, rulesRef.current, {
        currentNumber: String(open.roomNumber ?? ""),
        floorNumbers: spacesRef.current.map((s) => String(s.roomNumber ?? "")).filter(Boolean)
      }, before.waiting ?? undefined);
      const { command, nameLabeled } = parse;
      const said = { ...parse.draft };
      // "room name elevator three" names the room; it only sets the type of a room that has none
      if (parse.typeFromName && String(before.draft.roomType ?? "").trim()) delete said.roomType;
      logMic("   → " + (command ? "“" + command + "” " : "") +
        ((Object.keys(said) as (keyof RoverDraft)[]).map((k) => FIELD_WORDS[k] + " = " + String(said[k])).join(" · ") ||
          (parse.pending ? "waiting for the " + parse.pending : command ? "" : "nothing for the card")) +
        (replacesLast ? " (the last sentence again, longer)" : "") + (before.waiting ? " (after “" + before.waiting + "”)" : ""));
      if (command === "undo") { undoHeardRef.current(); return; }
      if (command === "cancel") { closeRef.current(false); return; }
      setWaitingNow(parse.pending ?? null);
      const keepName = before.nameSpoken;
      const nameTaken = said.roomName !== undefined &&
        (!!nameLabeled || !keepName || said.roomName.trim().split(/\s+/).length >= 2);
      const touched = new Set(before.touched);
      for (const k of Object.keys(said) as (keyof RoverDraft)[]) {
        if (k !== "roomName" || nameTaken) touched.add(k);
      }
      touchedRef.current = touched;
      nameSpokenRef.current = before.nameSpoken || nameTaken;
      undoRef.current = before;
      setDraftNow(command === "clear" ? {} : mergeDraft(before.draft, said, { keepName, nameLabeled }));
      setLastHeard(text);
      setCanUndo(true);
      if (command === "confirm") confirmRef.current();
    };
    hearRef.current = hear;
    const voice = new RoverVoice({
      make: () => (RC ? new RC() : null),
      keepOpen: () => keepMicRef.current,
      // an iPad's recognizer is left exactly as it comes; others offer their other guesses
      alternatives: apple ? undefined : 3,
      languages: voiceLanguages(),
      onLog: logMic,
      onState: (st, why) => { setMicState(st); setMicWhy(why ?? ""); setMicError(voiceRef.current?.deviceError ?? ""); },
      onInterim: setHeard,
      onFinal: hear
    });
    voiceRef.current = voice;
    if (!RC) { setMicState("unsupported"); }
    // the iPad stops the mic when it locks or another app comes forward — show it as off, and let
    // the recognizer go: the one the page comes back to may not be alive
    const onHide = () => { if (document.visibilityState === "hidden") { logMic("— the page went to the background"); voice.close(true); } };
    const onLeave = () => voice.close(true);
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onLeave);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onLeave);
      voice.close(true);
      voiceRef.current = null;
    };
  }, []);

  // a room opens → the mic opens for it; no room → the mic is off
  useEffect(() => {
    const voice = voiceRef.current;
    if (!voice) return;
    if (selected?.id) { voice.newRoom(); voice.open(); }
    else voice.close();
  }, [selected?.id]);

  // ── typing and the mic (Josh, 2026-12-08: "when I click on something … it just stops listening
  // altogether, even though it's on", and only closing the room brought it back). On an iPad a
  // field that has the cursor keeps it — tapping a button doesn't take it away — and while the
  // keyboard owns the microphone the recognizer hears nothing and says nothing. So: a field with
  // the cursor PAUSES the mic and says so; leaving the field brings it back (once the device has
  // said the paused session ended — roverVoice.ts); and the 🎤 button always takes the cursor out
  // of the field first.
  const [typing, setTyping] = useState(false);
  const resumeAfterTyping = useRef(false);
  const isField = (el: EventTarget | null): el is HTMLElement =>
    el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement ||
    (el instanceof HTMLInputElement && el.type !== "checkbox" && el.type !== "radio" && el.type !== "button");
  const fieldFocus = (e: React.FocusEvent) => {
    if (!isField(e.target)) return;
    const voice = voiceRef.current;
    if (!typing) resumeAfterTyping.current = !!voice?.isOpen;
    setTyping(true);
    if (voice?.isOpen) { logMic("— a field has the cursor: mic paused"); voice.flush(); voice.close(); }
  };
  const fieldBlur = (e: React.FocusEvent) => {
    if (!isField(e.target)) return;
    // moving straight to another field is still typing
    setTimeout(() => {
      if (isField(document.activeElement)) return;
      setTyping(false);
      if (resumeAfterTyping.current && selRef.current && !voiceRef.current?.isOpen) {
        logMic("— out of the field: mic back on");
        voiceRef.current?.open();
      }
      resumeAfterTyping.current = false;
    }, 0);
  };
  /** the cursor leaves whatever field has it (the keyboard goes away) */
  const dropCursor = () => {
    const el = document.activeElement;
    if (isField(el)) el.blur();
  };

  /** 🎤: off → on is a new recognizer started by this tap (at once, when nothing is still shutting down), with no field holding the cursor */
  const toggleMic = () => {
    const voice = voiceRef.current;
    if (!voice) return;
    if (voice.isOpen) { logMic("— 🎤 tapped: off"); voice.close(); return; }
    logMic("— 🎤 tapped: on");
    resumeAfterTyping.current = false;
    dropCursor();
    setTyping(false);
    voice.open();
  };

  // a tap anywhere else on the screen (the map, a button) while the mic is on and has been quiet a
  // good while starts its session over — see RoverVoice.rearm(). Not a drag, not a field, not 🎤.
  const tapRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const tapDown = (e: React.PointerEvent) => { tapRef.current = { x: e.clientX, y: e.clientY, at: Date.now() }; };
  const tapUp = (e: React.PointerEvent) => {
    const d = tapRef.current;
    tapRef.current = null;
    if (!d || Date.now() - d.at > 700 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
    const el = e.target instanceof Element ? e.target : null;
    if (!el || el.closest(".rover-talk, .rover-fields, .rover-keep, .rover-typed, .rover-michelp, .rover-miclog")) return;
    voiceRef.current?.rearm();
  };
  const toggleKeepMic = (on: boolean) => {
    writeFlag(KEEP_MIC_KEY, on);
    keepMicRef.current = on;
    setKeepMic(on);
    if (on && selRef.current) voiceRef.current?.open();
  };

  /** a sentence said with the keyboard's own microphone (or typed): read exactly as a spoken one */
  const takeTyped = () => {
    const text = typed.replace(/\s+/g, " ").trim();
    if (!text || !selRef.current) return;
    logMic("— typed or keyboard-dictated: “" + text + "”");
    setTyped("");
    hearRef.current([text], false);
  };

  /** 📋 the device's own account of the mic, onto the clipboard */
  const copyMicLog = () => {
    const text = "OpsMatrix Rover — what the mic heard\n" + micLogRef.current.join("\n");
    const done = () => { setFlash("📋 Copied — paste it into a message"); setTimeout(() => setFlash(""), 2200); };
    const byHand = () => {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand("copy"); done(); } catch { /* nothing more to try */ }
      ta.remove();
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, byHand); else byHand();
  };

  const openRoom = (sp: ClassicSpace) => {
    nameSpokenRef.current = false;
    touchedRef.current = new Set();
    undoRef.current = null;
    setCanUndo(false);
    setWaitingNow(null);
    logMic("— room " + (String(sp.roomNumber ?? "") || "(no number)") + " opened");
    setLastHeard("");
    setSelId(sp.id);
    // start from what the room already knows — speak only what changes
    setDraft({
      roomNumber: String(sp.roomNumber ?? "") || undefined,
      roomName: String(sp.roomName ?? "") || undefined,
      roomType: String(sp.roomType ?? "") || undefined,
      floorType: String(sp.floorType ?? "") || undefined,
      fixtureCount: Number(sp.fixtureCount) || undefined,
      // the room's own department wins; otherwise this walk's sticky one
      department: String(sp.department ?? "") || lastDeptRef.current || undefined
    });
    setHeard("");
  };

  const typeId = draft.roomType ? typeIdFromLabelStrict(rules, draft.roomType) : null;
  const help = micHelp(micState, micWhy, { apple: appleRecognizer(), homeScreen: homeScreenApp() });

  return createPortal(
    <div className="rover" onPointerDown={tapDown} onPointerUp={tapUp}>
      <header className="rover-head">
        <b className="rover-brand">🚙 Rover <span>Mode</span></b>
        <span className={"rover-mic " + micState}>
          {micState === "listening" ? "● LISTENING" :
            micState === "starting" ? "ONE MOMENT…" :
              micState === "denied" ? (micWhy === "dictation" ? "DICTATION IS OFF ON THIS DEVICE — see the steps below" : "MIC BLOCKED — see the steps below") :
                micState === "unsupported" ? "VOICE NEEDS SAFARI/CHROME — typing still works" :
                  micState === "trouble" ? (
                    micWhy === "no-connection" ? "VOICE NEEDS A CONNECTION HERE — typing still works" :
                      micWhy === "no-microphone" ? "MICROPHONE NOT AVAILABLE — see the steps below" :
                        micWhy === "no-sound" ? "MIC IS ON BUT HEARS NOTHING — see the steps below" :
                          "VOICE WON'T STAY ON — see the steps below") :
                    selected ? (typing ? "MIC PAUSED WHILE YOU TYPE — TAP 🎤 TO TALK" : "MIC OFF — TAP 🎤 TO TALK") : "TAP A ROOM TO START"}
        </span>
        <span className="grow" />
        <button className={"pbtn small" + (clone.on ? " on" : "")}
          onClick={() => {
            if (clone.on) { clone.stop(); return; }
            closeRoom(); // the open room is saved before cloning starts
            clone.start();
          }}>⎘ Clone</button>
        <button className={"pbtn small" + (placingMe ? " on" : "")}
          onClick={() => setPlacingMe(!placingMe)}>📍 My location</button>
        <button className="pbtn" onClick={cancelAndExit}>✕ Cancel &amp; Exit</button>
        <button className="pbtn primary" onClick={() => { saveOpen(); onExit(); }}>✓ Save &amp; Exit</button>
      </header>
      {clone.on && <div className="rover-clone"><CloneBar clone={clone} rules={rules} /></div>}

      <div className="rover-map">
        <MapCanvas
          plan={plan} plans={plans}
          onPlan={(id) => { closeRoom(); onPlan(id); }}
          badge={<BuildingBadge building={building} />}
          spaces={spaces} shapes={shapes}
          mode="rover"
          // the zoom is the walker's: opening a room's card never refits the floor, and the
          // room just tapped slides into view above the card
          keepView follow={selId}
          // north up, or turning with the walker — pivoting on the open room or the YOU pin
          compass
          marker={mePin ? { x: mePin.x, y: mePin.y, label: "YOU" } : null}
          onCanvas={placingMe ? (pt) => { setMePin(pt); setPlacingMe(false); } : undefined}
          fillFor={(sp) =>
            confirmedIds.has(sp.id) ? "#16a34a"
              : spaceIncomplete(sp, rules).length ? "#b45309"
                : "#0d9488"}
          flagFor={(sp) => (!confirmedIds.has(sp.id) && spaceIncomplete(sp, rules).length ? "⚠" : null)}
          overlayFor={clone.on ? (sp) => (sp.id === clone.source?.id ? "#ffffff" : clone.pasted.has(sp.id) ? "#22c55e" : null) : undefined}
          selectedId={selId}
          onRoom={(sp) => {
            if (placingMe) return; // the location tap wins
            // cloning: the first tap picks the room to copy from, every tap after copies it
            if (clone.on) { if (sp) clone.tap(sp); return; }
            if (sp && sp.id === selRef.current) return; // the open room, tapped again
            // the room being left is saved first, then the next one opens
            if (!sp) { closeRoom(); return; }
            saveOpen();
            openRoom(sp);
          }}
          legend={
            <div className="pro-legend rover-legend">
              <span><i style={{ background: "#16a34a" }} />Validated this walk</span>
              <span><i style={{ background: "#0d9488" }} />Data complete</span>
              <span><i style={{ background: "#b45309" }} />Still needs details</span>
            </div>
          }
        />
        {placingMe && <div className="rover-hint">Tap the plan where you're standing</div>}
        {flash && <div className="rover-flash">{flash}</div>}
      </div>

      {selected && (
        <div className="rover-sheet">
          <div className="rover-sheethead">
            <b>{draft.roomNumber || selected.roomNumber || "Room"}</b>
            <span className="grow" />
            <button className="pbtn ghost" aria-label="Save and close this room" onClick={() => closeRoom()}>✕</button>
          </div>
          {micState !== "unsupported" && (
            <div className="rover-voice">
              <button className={"rover-talk " + micState} onClick={toggleMic}>
                {micState === "listening" ? "🎤 Listening — tap to stop" :
                  micState === "starting" ? "🎤 One moment…" :
                    typing ? "🎤 Paused while you type — tap to talk" :
                      micState === "denied" || micState === "trouble" ? "🎤 Voice stopped — tap to try again" :
                        "🎤 Mic is off — tap to talk"}
              </button>
              <span className={"rover-heard" + (heard ? " live" : waiting && micState === "listening" ? " waiting" : "")}>
                {heard ? heard :
                  waiting && micState === "listening" ? WAITING_FOR[waiting] :
                    lastHeard ? "Heard: “" + lastHeard + "”" :
                      micState === "listening" ? "say “room number…”, “room name…”, “floor type…”" : ""}
              </span>
              {canUndo && <button className="pbtn small rover-undo" onClick={undoHeard}>↩ Undo</button>}
              <label className="rover-keep">
                <input type="checkbox" checked={keepMic} onChange={(e) => toggleKeepMic(e.target.checked)} />
                Keep listening
              </label>
            </div>
          )}
          {help && !typing && (
            <div className="rover-michelp">
              <b>{help.title}</b>
              <ol>{help.steps.map((step) => <li key={step}>{step}</li>)}</ol>
              {micError && <small>The device's own word for it: “{micError}”.</small>}
              <small>Until it's fixed you can still say it: tap the box below, then the 🎤 on the keyboard — or type.</small>
            </div>
          )}
          {(typedOpen || !!help || micState === "unsupported") && (
            <div className="rover-typed" onFocus={fieldFocus} onBlur={fieldBlur}>
              <input value={typed} aria-label="Say it with the keyboard's microphone, or type it"
                placeholder="tap here, then the keyboard's 🎤 — “room number 102 floor type carpet”"
                autoCapitalize="off" autoCorrect="off" enterKeyHint="done"
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); takeTyped(); } }} />
              <button className="pbtn small" onClick={takeTyped} disabled={!typed.trim()}>✓ Use it</button>
            </div>
          )}
          <div className="rover-fields" onFocus={fieldFocus} onBlur={fieldBlur}
            onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.target.blur(); }}
            // a choice made in a dropdown is done: the cursor leaves it, and the mic comes back
            onChange={(e) => { if (e.target instanceof HTMLSelectElement) { const el = e.target; setTimeout(() => el.blur(), 0); } }}>
            <label>Room number
              <input value={draft.roomNumber ?? ""} placeholder="e.g. 102"
                onChange={(e) => edit({ roomNumber: e.target.value })} />
            </label>
            <label>Room name
              <input value={draft.roomName ?? ""} placeholder="e.g. Dr Smith's Office"
                onChange={(e) => edit({ roomName: e.target.value })} />
            </label>
            <label>Room type
              <select value={typeId ?? ""} onChange={(e) => {
                const rt = rules.roomTypes.find((x) => x.id === e.target.value);
                edit({ roomType: rt?.label });
              }}>
                <option value="">{draft.roomType ? draft.roomType + " (?)" : "— say or pick —"}</option>
                <RoomTypeOptions rules={rules} />
              </select>
            </label>
            <label>Floor type
              <select value={draft.floorType ?? ""}
                onChange={(e) => edit({ floorType: e.target.value })}>
                <option value="">— say or pick —</option>
                {FLOOR_TYPES.map((f) => <option key={f}>{f}</option>)}
              </select>
            </label>
            <label>Fixtures
              <FixtureSelect value={draft.fixtureCount} blank="— say or pick —"
                onChange={(n) => edit({ fixtureCount: n })} />
            </label>
            <label>Department
              <DeptSelect value={draft.department} options={deptOptions} blank="— say or pick —"
                onChange={(v) => edit({ department: v || undefined })} />
            </label>
          </div>
          <div className="rover-endrow">
            <button className="pbtn primary rover-confirm" onClick={confirmRoom}>
              ✓ Confirm — save this room
            </button>
            <button className="pbtn rover-cancel" onClick={() => closeRoom(false)}>
              ✕ Cancel — don't save
            </button>
          </div>
          <small className="rover-say">Say what it is, then the answer: <b>“room number L 123”</b> · <b>“room name elevator 3”</b> · <b>“room type office”</b> · <b>“floor type carpet”</b> · <b>“2 fixtures”</b> · <b>“department imaging”</b> — then <b>“confirm”</b>. {keepMic
            ? "The mic stays on until you tap it."
            : "The mic turns itself off after 15 quiet seconds — tap 🎤 to talk again."} Typing in a box pauses the mic; tap 🎤 (or anywhere off the box) and it's back. Got it wrong? Tap ↩ Undo or say “undo”. Changes save when you tap the next room, the ✕ at the top of this card, or Save &amp; Exit. To throw them away: tap <b>✕ Cancel — don't save</b> (or say “cancel”) for this room, or <b>✕ Cancel &amp; Exit</b> to leave Rover without saving it — rooms you already saved on this walk stay saved. The department sticks for every room after, until you say a new one.</small>
          {micState !== "unsupported" && (
            <div className="rover-micfoot">
              <button className="rover-miclog" onClick={copyMicLog}>📋 Mic acting up? Copy what the mic heard</button>
              {!help && (
                <button className="rover-miclog" onClick={() => setTypedOpen(!typedOpen)}>
                  {typedOpen ? "⌨️ Hide the keyboard-mic box" : "⌨️ Or say it with the keyboard's mic"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
}
