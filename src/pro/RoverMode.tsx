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
//     opens with the room and CLOSES ITSELF after a few quiet seconds (Josh,
//     2026-12-05: "very, very touchy" — an always-open mic wrote the corridor's
//     conversations into the rooms). 🎤 opens it again; "Keep listening" is the
//     old hands-free way. Every sentence heard is shown, with ↩ Undo.
//   • Parsing: roverParse.ts — a local grammar over Scope's own vocabulary.
//     Zero network per room; the fields fill the moment a sentence lands.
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
import { pickAlternative, mergeDraft, type RoverDraft } from "./roverParse";
import { RoverVoice, type RecognizerLike, type VoiceState } from "./roverVoice";
import { readFlag, writeFlag } from "./flags";
import { useCloneMode, CloneBar } from "./CloneMode";

type Shapes = Map<string, { pts: { x: number; y: number }[]; path: string; c: { x: number; y: number } }>;

// the browser's own recognizer, if this device has one
function getRecognizer(): (new () => RecognizerLike) | null {
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null) as (new () => RecognizerLike) | null;
}

/** this device's choice: the mic stays open until switched off (off by default — it closes itself) */
const KEEP_MIC_KEY = "om_rover_keepmic";

/** what the room's card held before the last sentence was heard — what ↩ Undo puts back */
interface Before { draft: RoverDraft; touched: Set<keyof RoverDraft>; nameSpoken: boolean }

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
  const [keepMic, setKeepMic] = useState(() => readFlag(KEEP_MIC_KEY));
  const keepMicRef = useRef(keepMic);
  keepMicRef.current = keepMic;
  const undoRef = useRef<Before | null>(null);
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
    if (!id) return false;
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

  /** close the open room's card — saving it, unless the walker said "cancel" */
  const closeRoom = useCallback((save = true) => {
    if (save) saveOpen();
    setSelId(null);
    setDraft({});
    setHeard("");
    setLastHeard("");
    undoRef.current = null;
    setCanUndo(false);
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
  }, []);
  const undoHeardRef = useRef(undoHeard);
  undoHeardRef.current = undoHeard;

  // ── the mic (roverVoice.ts): opens with the room, closes itself when it's quiet ─────
  const voiceRef = useRef<RoverVoice | null>(null);
  useEffect(() => {
    const RC = getRecognizer();
    const voice = new RoverVoice({
      make: () => (RC ? new RC() : null),
      keepOpen: () => keepMicRef.current,
      onState: (st, why) => { setMicState(st); setMicWhy(why ?? ""); },
      onInterim: setHeard,
      onFinal: (alternatives, replacesLast) => {
        const open = spacesRef.current.find((s) => s.id === selRef.current);
        if (!open) return;
        // the same sentence again with more on the end: start from the card as it was before it
        const before: Before = replacesLast && undoRef.current ? undoRef.current : {
          draft: draftRef.current, touched: new Set(touchedRef.current), nameSpoken: nameSpokenRef.current
        };
        // the open room's own number and this floor's: "297" and "F V 4 297" mean FV4-297
        const { text, parse } = pickAlternative(alternatives, rulesRef.current, {
          currentNumber: String(open.roomNumber ?? ""),
          floorNumbers: spacesRef.current.map((s) => String(s.roomNumber ?? "")).filter(Boolean)
        });
        const { draft: said, command, nameLabeled } = parse;
        if (command === "undo") { undoHeardRef.current(); return; }
        if (command === "cancel") { closeRef.current(false); return; }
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
      }
    });
    voiceRef.current = voice;
    if (!RC) { setMicState("unsupported"); }
    // the iPad stops the mic when it locks or another app comes forward — show it as off
    const onHide = () => { if (document.visibilityState === "hidden") voice.close(); };
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      voice.close();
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

  const toggleMic = () => {
    const voice = voiceRef.current;
    if (!voice) return;
    if (voice.isOpen) voice.close(); else voice.open();
  };
  const toggleKeepMic = (on: boolean) => {
    writeFlag(KEEP_MIC_KEY, on);
    keepMicRef.current = on;
    setKeepMic(on);
    if (on && selRef.current) voiceRef.current?.open();
  };

  const openRoom = (sp: ClassicSpace) => {
    nameSpokenRef.current = false;
    touchedRef.current = new Set();
    undoRef.current = null;
    setCanUndo(false);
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

  return createPortal(
    <div className="rover">
      <header className="rover-head">
        <b className="rover-brand">🚙 Rover <span>Mode</span></b>
        <span className={"rover-mic " + micState}>
          {micState === "listening" ? "● LISTENING" :
            micState === "starting" ? "ONE MOMENT…" :
              micState === "denied" ? "MIC BLOCKED — allow the microphone in your browser settings" :
                micState === "unsupported" ? "VOICE NEEDS SAFARI/CHROME — typing still works" :
                  micState === "trouble" ? (
                    micWhy === "no-connection" ? "VOICE NEEDS A CONNECTION HERE — typing still works" :
                      micWhy === "no-microphone" ? "NO MICROPHONE FOUND — typing still works" :
                        "VOICE STOPPED — tap 🎤 to try again, typing still works") :
                    selected ? "MIC OFF — TAP 🎤 TO TALK" : "TAP A ROOM TO START"}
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
              : spaceIncomplete(sp).length ? "#b45309"
                : "#0d9488"}
          flagFor={(sp) => (!confirmedIds.has(sp.id) && spaceIncomplete(sp).length ? "⚠" : null)}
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
                    "🎤 Tap to talk"}
              </button>
              <span className={"rover-heard" + (heard ? " live" : "")}>
                {heard ? heard :
                  lastHeard ? "Heard: “" + lastHeard + "”" :
                    micState === "listening" ? "speak the room's details…" : ""}
              </span>
              {canUndo && <button className="pbtn small rover-undo" onClick={undoHeard}>↩ Undo</button>}
              <label className="rover-keep">
                <input type="checkbox" checked={keepMic} onChange={(e) => toggleKeepMic(e.target.checked)} />
                Keep listening
              </label>
            </div>
          )}
          <div className="rover-fields">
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
                {rules.roomTypes.map((rt) => <option key={rt.id} value={rt.id}>{rt.label}</option>)}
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
              <input type="number" min={0} value={draft.fixtureCount ?? ""}
                placeholder="0"
                onChange={(e) => edit({ fixtureCount: e.target.value === "" ? undefined : Number(e.target.value) })} />
            </label>
            <label>Department
              <input list="rover-depts" value={draft.department ?? ""}
                placeholder='say "department imaging"'
                onChange={(e) => edit({ department: e.target.value || undefined })} />
              <datalist id="rover-depts">
                {deptOptions.map((d) => <option key={d} value={d} />)}
              </datalist>
            </label>
          </div>
          <button className="pbtn primary rover-confirm" onClick={confirmRoom}>
            ✓ Confirm — save this room
          </button>
          <small className="rover-say">Say it plainly: “102, office, Dr Smith's office, carpet, zero fixtures, department imaging”. {keepMic
            ? "The mic stays on until you tap it."
            : "The mic turns itself off after a few quiet seconds — tap 🎤 to talk again."} Got it wrong? Tap ↩ Undo or say “undo”. Changes save when you tap the next room, ✕, or Save &amp; Exit — say “cancel” to throw them away. The department sticks for every room after, until you say a new one.</small>
        </div>
      )}
    </div>,
    document.body
  );
}
