import React, { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { nextScheduleColor, sharedColorSchedules, spreadScheduleColors, isHexColor } from "./schedColors";
import {
  schedInfo, listSchedules, schedFilterChoices, filterOn, roomsMatching, paidClock, SCHED_KINDS, SCHED_SHOWS, SCHED_SORTS,
  type SchedFilter, type SchedKind, type SchedShow, type SchedSort
} from "./schedList";
import { createPortal } from "react-dom";
import { reloadWhenSaved } from "./reloadWhenSaved";
import {
  loadClassic, saveClassic, syncSpaceMinutes, refreshAutoTasks, coverageForSpace, uncovered, setCoverage,
  addRoomsToSchedule, roomsForSchedule, removeRoomsFromSchedule, boxSummary,
  coverageMinutes, scheduleMinutes, createSchedule, deleteSchedule, scheduleColor, SCHED_COLORS,
  spaceIncomplete, notCleaned, applyRoomPatch, retypeUtilityClosets, FLOOR_TYPES, rectifyForDisplay, pathFrom, centroidOf, boundsOf, pointIn,
  moveInSchedule, spacePriority, PRIORITIES, PRIORITY_WORD, nonSpaceTaskMinutes, stripIncludedTasks, renameRoomTypes,
  refreshScheduleCoverage, adoptRenamedTypes, preloadShifts, setScheduleNote, draftOf, sealDraft, CLOSET_FIX, utilityClosetTypeId, elevatorLobbyDue, retypeElevatorLobbies,
  type ClassicData, type ClassicSpace, type ClassicSchedule, type NonSpaceTask,
  schedName
} from "./classicStore";
import {
  deptColorMap, colorForDept, assignDepartment, departmentsOf, departmentOutlineRunsKept, DEPT_PALETTE
} from "./departments";
import { navVisit, navBack, hubHashFor } from "./nav";
import {
  MapCanvas, BuildingPicker, BuildingBadge, planBuilding, planBuildings,
  loadMapBuilding, saveMapBuilding
} from "./MapCanvas";
import { buildingArtMap } from "./buildingArt";
import {
  SpaceExplorerView, RoomListView, RoomEditor, notesForSpace, hasNote, NoteBox, NoteBang, type SpacesView, type RoomListFilters
} from "./SpacesApp";
import { mergeRooms, type MergeStores } from "./mergeRooms";
import { mergeFromList, listWords } from "./listMerge";
import { changeRoomTypes } from "./bulkRoomType";
import { useCloneMode, CloneBar } from "./CloneMode";
import { useRenameMode, RenamePanel } from "./RenameMode";
import { EMPTY_CHECK, checkAllTypes, roomMinutes, type TypeCheck } from "./roomTypeCheck";
import { IntakeSetup, IntakeProfileCard } from "./IntakeSetup";
import { loadRoutes, saveRoutes, type RouteStore } from "./routes";
import { loadFloorCare, saveFloorCare, type FcStore } from "./floorcare";
import { loadStudioSets, saveStudioSet, type StudioSet } from "./studioSets";
import { ExportApp } from "./ExportApp";
import { CalibrationEditorHome } from "./PlanStudio";
import { sectionDirty, saveSection, roomTypeDirty, saveRoomType, type ScopeSection } from "./scopeDraft";
import { downloadClientSchedule, type ClientExportInput } from "./clientSchedule";
import { downloadTemplateExport } from "./templateExport";
import { clientScheduleRows } from "./exportData";
import { pagesToPdf, handOffPdf, inStandaloneApp, preferShareSheet } from "./pdfExport";
import { PROPRIETARY_KEY, readFlag, writeFlag } from "./flags";
import { loadTemplates, b64ToBytes, type ClientTemplate } from "./templateStore";
import { fetchAccountRole, currentRole, can, canEditFormula, ROLE_EVENT, type AccountRole } from "./accountRole";
import { RoleContext } from "./roleContext";
import { DeptSelect, FixtureSelect, VacuumDaysSelect } from "./fieldSelects";
import { readDragSelect, writeDragSelect } from "./boxSelect";
import { buildingSystemsPlan, fileBuildingSystems, NOT_CLEANED_GRAY } from "./buildingSystems";
import { HistoryApp } from "./HistoryApp";
import { AgentConsole } from "./AgentConsole";
import { noEffects, runConsole, type ConsoleResult, type ConsoleSide } from "./agentConsole";
import { useSplitMode, SplitBar, roomWord } from "./SplitMode";
import { gridForPlan, readWhereMap, writeWhere, WHERE_MAP_KEY } from "./whereOnFloor";
import { readRoomPanel, writeRoomPanel } from "./roomPanelSwitch";
import { ROOM_LABEL_MODES, readRoomLabel, roomLabelText, writeRoomLabel, type RoomLabelMode } from "./mapLabel";
import { applySplit, type SplitPiece } from "./splitRoom";
import { syncPlansToRooms } from "./planFollow";
import { unmergeRoom, mergeMemory, cantUnmerge } from "./mergeRooms";
import { cloudConfigured } from "./cloudConfig";
import { PrintSchedule } from "./PrintSchedule";
import { ScheduleDays, DayBars } from "./ScheduleDays";
import { RoomFinder } from "./RoomFinder";
import { MapLegend } from "./MapLegend";
import { splitByFloor } from "./mapLegend";
import { planOfRoom } from "./roomFinder";
import { planDays, busiestDay, settleAllDayPlans, daysWords, DAY_NAME, DAY_SHORT } from "./dayPlan";
import { AiPlanImport } from "./AiPlanImport";
import { RoverMode } from "./RoverMode";
import { aiEnabled, menuHidden } from "./edition";
import { WORKSPACE_APPLIED_EVENT, LIVE_STORES, DATA_STORES } from "./syncEvents";
import { usePlace, usePlaceScroll } from "./usePlace";
import { placeForget } from "./place";
import { WorkloadApp, ImportResult } from "./WorkloadApp";
import { FloorCareApp, HoursBar } from "./FloorCareApp";
import { SanitationApp } from "./SanitationApp";
import { PolicingApp } from "./PolicingApp";
import { buildScheduleDoc, parseClock, scheduleCapacity, type SchedBreak } from "./scheduleDoc";
import { importScan } from "../bridge/fusionEntry";
import {
  attachPlanToRooms, resolvePendingRoomTypes, loadAliases,
  importRoomListIntoStorage, type ImportSummary
} from "./roomListImport";
import { fileToSheets, isSpreadsheet, loadSheetJs } from "./sheetFile";
import { collectWorkspace, applyWorkspace, backupFilename } from "./workspaceStore";
import {
  loadRules, saveRules, defaultRules, requiredTasks, autoTasksFor, autoTasksForSpace, tasksAfterFloorChange,
  taskSourceLabel, FLOOR_KINDS, typeIdFromLabel, roomTypeOf, isCarpet, spaceCleanability, splitRequiredTasks, isFloorCareTask,
  isRoundTask, splitRounds, taskRounds, setTaskRounds, roundKey, roundShort, roundStepTypes, hasGeneralClean, nonSpaceOccurrenceMinutes, FREQUENCIES, ISSA_CATEGORIES, DEFAULT_INCLUDED_TASKS, RATE_UNITS, computeMinutes,
  ELEV_LOBBY_STAMP, NUMBERED_TYPES_STAMP, linkCopiedType, gcFormula, gcMinutesFor, gcBreakdown, fixtureMinFor, fixtureMinStandard, isRestroomType, generalCleanChoices, followsAccountGeneralClean, rateFromUnit, rateInUnit, includedTasksFor, includedConflicts, rawSpaceTasks,
  issaSourceLabel, categoryFor, resetToIssa, typeIdFromLabelStrict, RULES_KEY, exampleProcedure,
  PRELOAD_ID, SHIFT_NAMES, breaksForShift, renamedTypeLabel,
  type Rules, type RoomTypeRule, type GcMethod, type GcFormula, type RateUnit,
  type DutyPosition, type ProcedureStep, type TaskRule, type TaskRound
} from "./rules";
import { RoomTypeOptions } from "./RoomTypeOptions";
import { groupRoomTypes, orderedRoomTypes } from "./approvedTypes";

const WALL_STROKE = 13;
const GRAY = "#517299"; // unscheduled: holo slate-blue, not dead gray
/** a schedule's color toned down toward the map's resting grey — the OTHER schedules while one is being edited */
function dimColor(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim());
  if (!m) return hex;
  const rest = [0x33, 0x40, 0x4d]; // "#33404d", the unscheduled fill
  return "#" + m.slice(1).map((h, i) => Math.round((parseInt(h, 16) + rest[i]) / 2).toString(16).padStart(2, "0")).join("");
}
/** the print preview's "Show minutes" choice, remembered per device (Josh, 2026-11-02) */
// Josh, 2026-11-02: the clock times, the priority column and the estimated minutes are proprietary until
// a contract is signed. ONE checkbox ("include proprietary details") lets them out — on the printed sheet
// and in every schedule export alike; off by default, remembered per device (flags.ts).
const RED = "#dc2626";

function uid(p: string) { return p + "-" + Math.random().toString(36).slice(2, 9); }

type Tab = "map" | "rooms" | "schedules" | "spaces" | "scope" | "workload" | "floorcare" | "exporting" | "sanitation" | "policing" | "history" | "console";

/**
 * The hash is the hub's single source of truth for WHICH view is on screen:
 *   (none)          Max Schedules — Map
 *   #tab-rooms      Max Schedules — Rooms (list scheduling)
 *   #tab-schedules  Max Schedules — Schedules
 *   #spaces?view=explorer|list|map (&add=1)   Max Space
 *   #scope / #workload / #floorcare           the standalone admin pages
 * Keeping it in the hash (and re-reading it reactively) is what makes the
 * universal back button able to return to an EXACT view.
 */
function parseHash(h: string): { tab: Tab; spacesView: SpacesView; autoAdd: boolean; planCal?: boolean; planRead?: boolean; planCad?: boolean } {
  if (h === "#scope") return { tab: "scope", spacesView: "explorer", autoAdd: false };
  if (h === "#workload") return { tab: "workload", spacesView: "explorer", autoAdd: false };
  if (h === "#exporting") return { tab: "exporting", spacesView: "explorer", autoAdd: false };
  if (h === "#history") return { tab: "history", spacesView: "explorer", autoAdd: false };
  if (h === "#console") return { tab: "console", spacesView: "explorer", autoAdd: false };
  if (h.indexOf("#floorcare") === 0) return { tab: "floorcare", spacesView: "explorer", autoAdd: false };
  if (h.indexOf("#sanitation") === 0) return { tab: "sanitation", spacesView: "explorer", autoAdd: false };
  if (h.indexOf("#policing") === 0) return { tab: "policing", spacesView: "explorer", autoAdd: false };
  if (h.indexOf("#spaces") === 0) {
    const m = /view=(explorer|list|map|studio)/.exec(h);
    return {
      tab: "spaces", spacesView: (m?.[1] as SpacesView) ?? "explorer",
      autoAdd: /[?&]add=1/.test(h),
      planCal: /[?&]plancal=1/.test(h), planRead: /[?&]plan=1/.test(h), planCad: /[?&]plan=cad/.test(h)
    };
  }
  if (h === "#tab-schedules") return { tab: "schedules", spacesView: "explorer", autoAdd: false };
  if (h === "#tab-rooms") return { tab: "rooms", spacesView: "explorer", autoAdd: false };
  return { tab: "map", spacesView: "explorer", autoAdd: false };
}

export function MapsApp() {
  // The workspace on screen. `dataNow` is the same thing the moment it is set, so a change can be
  // worked out and SAVED exactly once — outside React's state updater, which React is free to run
  // more than once (and does, in the dev build). The history log needs that: a save that ran twice
  // out of order would be written down as a change and its reversal.
  const [data, setDataState] = useState<ClassicData>(() => loadClassic());
  const dataNow = useRef(data);
  const setData = useCallback((d: ClassicData) => { dataNow.current = d; setDataState(d); }, []);
  const [rules, setRules] = useState<Rules>(() => loadRules());
  const rulesNow = useRef(rules);
  rulesNow.current = rules;
  /** the Map View's filter, handed to the Room List by "☰ List these rooms" */
  const [listPreset, setListPreset] = useState<Partial<RoomListFilters> | null>(null);
  /** counts the times another device's rooms were read in — fix-ups that must hold for them run again */
  const [arrived, setArrived] = useState(0);
  // TWO TABLETS (Josh, 2026-12-05): when the sync engine writes the partner's changes into this
  // device, they are read again on the spot — no restart, so a walker in Rover stays in Rover, on
  // the same room. Since 2026-12-16 that holds for EVERY store (duties, floor care, routes, floor
  // plans in the Calibration Editor too): the screens that keep their own copy of one re-read it
  // themselves (useStoreArrived), and nothing another person does restarts this page any more.
  useEffect(() => {
    const onApplied = (e: Event) => {
      const keys: string[] = (e as CustomEvent<{ keys?: string[] }>).detail?.keys ?? [];
      if (!keys.every((k) => LIVE_STORES.includes(k))) return;
      e.preventDefault();
      if (keys.some((k) => DATA_STORES.includes(k))) { setData(loadClassic()); setArrived((n) => n + 1); }
      if (keys.includes("opsmatrix_fusion_rules")) setRules(loadRules());
    };
    window.addEventListener(WORKSPACE_APPLIED_EVENT, onApplied);
    return () => window.removeEventListener(WORKSPACE_APPLIED_EVENT, onApplied);
  }, []);
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // Who is signed in (accountRole.ts): the demo's owner and the admin do everything; the scheduler
  // does the day's work. Known at once from the device (it works offline), confirmed by the server
  // when it can be reached, and refreshed whenever the sign-in gate hears otherwise.
  const [role, setRole] = useState<AccountRole>(currentRole);
  useEffect(() => {
    void fetchAccountRole().then(setRole);
    const again = () => setRole(currentRole());
    window.addEventListener(ROLE_EVENT, again);
    return () => window.removeEventListener(ROLE_EVENT, again);
  }, []);
  const asked = parseHash(hash);
  // a page this login may not open (typed address, an old bookmark, Back) is Max Schedules instead
  const tab: Tab = !can(role, "settings") && (asked.tab === "scope" || asked.tab === "workload" || asked.tab === "exporting" || asked.tab === "history")
    ? "map" : asked.tab;
  const spacesView: SpacesView = !can(role, "floorplans") && asked.spacesView === "studio" ? "explorer" : asked.spacesView;
  const autoAdd = asked.autoAdd;
  const planCal = can(role, "floorplans") && asked.planCal;
  const planRead = can(role, "floorplans") && asked.planRead;
  const planCad = can(role, "floorplans") && asked.planCad;

  // every view registers itself on the shared back-trail
  const navToken = tab === "spaces" ? "hub:spaces/" + spacesView : "hub:" + tab;
  useEffect(() => { navVisit(navToken); }, [navToken]);
  // the place in a long page (the Schedules tab's cards, the Room List, Scope) is kept per page and
  // put back when the page is opened again or starts over (place.ts)
  const shellRef = useRef<HTMLDivElement>(null);
  usePlaceScroll(shellRef, ".pro-list", navToken);

  /** navigate the hub (or leave for classic) by nav token */
  const go = useCallback((token: string) => {
    if (token.indexOf("classic") === 0) {
      const page = token.split(":")[1];
      // a page this edition leaves out (the Dashboard): Max Schedules is home instead
      if (menuHidden(page ?? "Dashboard") || (page === "Admin Settings" && !can(role, "settings"))) {
        window.location.hash = hubHashFor("hub:map"); return;
      }
      if (page) sessionStorage.setItem("fusion-goto-page", page);
      window.location.href = "./classic.html";
      return;
    }
    window.location.hash = hubHashFor(token);
  }, [role]);

  const goBack = useCallback(() => {
    const t = navBack();
    if (!t || t.indexOf("classic") === 0) {
      const page = t ? t.split(":")[1] : "";
      if (menuHidden(page || "Dashboard") || (page === "Admin Settings" && !can(role, "settings"))) {
        window.location.hash = hubHashFor("hub:map"); return;
      }
      if (page) sessionStorage.setItem("fusion-goto-page", page);
      window.location.href = "./classic.html";
      return;
    }
    window.location.hash = hubHashFor(t);
  }, [role]);

  // room editor modal (add + edit) — Max Space's one editing surface
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorTarget, setEditorTarget] = useState<ClassicSpace | null>(null);
  useEffect(() => {
    if (autoAdd) {
      setEditorTarget(null);
      setEditorOpen(true);
      // one-shot: strip add=1 so back/refresh doesn't reopen it
      history.replaceState(null, "", window.location.pathname + "#spaces?view=" + spacesView);
    }
  }, [autoAdd]); // eslint-disable-line react-hooks/exhaustive-deps
  const openEditor = useCallback((sp: ClassicSpace | null) => {
    setEditorTarget(sp);
    setEditorOpen(true);
  }, []);

  // WHERE THE PERSON WAS (place.ts): the room that is open, the schedule being put together on the
  // map, the filters, the floor, the outlines and an open print preview are all still there after
  // the page starts over — whatever made it start over.
  const [roomSel, setRoomSel] = usePlace<string | null>("room", null);
  const [schedSel, setSchedSel] = usePlace<string | null>("schedOnMap", null);
  // department tooling (Josh, 2026-09-25): select rooms in Max Space, assign
  // a department + color; outline by department on the Schedules map
  const [deptMode, setDeptMode] = useState(false);
  const [deptPick, setDeptPick] = useState<Set<string>>(new Set());
  /** Departments: one finger dragged across the map boxes rooms in (this device remembers the choice) */
  // "Drag to select" — ONE switch for every mode that takes a box (Departments, Clone, Rename and a
  // schedule being edited). It starts on; this device remembers if somebody turned it off.
  const [dragSelect, setDragSelectState] = useState(readDragSelect);
  const setDragSelect = (on: boolean) => { setDragSelectState(on); writeDragSelect(on); };
  // what the last box did to the schedule being edited — said in its bar, with ↶ Undo for those rooms
  const [schedBox, setSchedBox] = useState<{ scheduleId: string; added: string[]; text: string } | null>(null);
  const [deptDraft, setDeptDraft] = useState({ name: "", color: "" });
  const [deptOutline, setDeptOutline] = usePlace<boolean>("deptOutline", false);
  // merge (Josh, 2026-10-22): ⧉ Merge in Max Space's Map View — tap the room that stays, then
  // the room right next to it, and they are one room in all the data (mergeRooms.ts). Undo is
  // there right after, until anything else changes.
  // (2026-12-09: the room that stays STAYS picked, so a floor's corridors go in one tap each; a
  // merge that wraps around other rooms is allowed; rooms that can't be drawn as one shape can be
  // merged anyway — `force` on the note is that offer.)
  const [mergeMode, setMergeMode] = useState(false);
  const [mergeFirst, setMergeFirst] = useState<string | null>(null);
  const [mergeNote, setMergeNote] = useState<{ ok: boolean; text: string; force?: { keep: string; other: string } } | null>(null);
  const [mergeUndo, setMergeUndo] = useState<{
    after: ClassicData; data: ClassicData; plans: boolean;
    routes: RouteStore | null; floorCare: FcStore | null; sets: StudioSet[];
  } | null>(null);
  useEffect(() => {
    setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null);
  }, [navToken]);
  const [filters, setFilters] = usePlace<Record<string, string>>("mapFilters", {});
  const [report, setReport] = useState(false);
  const [planId, setPlanId] = usePlace<string | null>("floor", null);
  const [printId, setPrintId] = usePlace<string | null>("printing", null);
  // ONE switch for the proprietary details (times, priority, minutes) — shown on the Schedules tab and
  // again in the print preview, both the same stored flag
  const [proprietary, setProprietaryState] = useState(() => readFlag(PROPRIETARY_KEY));
  const setProprietary = (on: boolean) => { setProprietaryState(on); writeFlag(PROPRIETARY_KEY, on); };
  // Rover Mode (Josh's final launch feature): full-screen voice validation
  const [roverOn, setRoverOn] = useState(false);

  const plans = data.plans;
  // building first (Josh, 2026-08-31): with plans in several buildings, the
  // map won't show a floor until the building is chosen — and the choice is
  // remembered across pages so every map opens where the manager works
  const buildings = useMemo(() => planBuildings(plans), [plans]);
  const [mapBuilding, setMapBuilding] = useState<string | null>(() => loadMapBuilding());
  const chooseBuilding = useCallback((b: string | null) => {
    setMapBuilding(b);
    saveMapBuilding(b);
    setPlanId(null);
    setRoomSel(null);
  }, []);
  const activeBuilding = buildings.length <= 1
    ? (buildings[0] ?? "")
    : (mapBuilding !== null && buildings.includes(mapBuilding) ? mapBuilding : null);
  const needsBuilding = buildings.length > 1 && activeBuilding === null;
  const buildingPlans = activeBuilding === null ? [] : plans.filter((p) => planBuilding(p) === activeBuilding);
  const plan = buildingPlans.find((p) => p.id === planId) ?? buildingPlans[0] ?? null;
  // a merge pairs two rooms on ONE floor — another floor starts over
  useEffect(() => { setMergeFirst(null); }, [plan?.id]);
  const spaces = useMemo(
    () => (data.v7.spaces ?? []).filter((s) => !plan || s.visualPlanId === plan.id || !s.visualPlanId),
    [data.v7.spaces, plan]
  );
  const schedules = (data.v7.schedules ?? []).filter((s) => !s.projectNoteId);
  const employees = data.v7.employees ?? [];

  // `note`: the screen's own words for the History page, for a change the log couldn't put well
  // itself (something the app does unasked, a Scope change) — history.ts writes the rest
  const commit = useCallback((mut: (d: ClassicData) => void, note?: string) => {
    // a copy to change — the floor plans' pictures are copied only if the change touches them
    const next: ClassicData = draftOf(dataNow.current);
    mut(next);
    sealDraft(next);
    // a schedule planned by day: the days the app picks for a new room or task are remembered with
    // the save, so a printed week does not reshuffle later (dayPlan.ts)
    settleAllDayPlans(next, rulesNow.current);
    saveClassic(next, note ? { note } : {});
    setData(next);
  }, [setData]);
  // THE AGENT CONSOLE (agentConsole.ts): a whole list of commands in one go. Worked out first on a
  // throwaway copy — a list is all or nothing — and only then made for real, as ONE saved change
  // (one History entry). Also on every hub page as window.opsmatrix.run(commands, { check }).
  const roleNow = useRef<AccountRole>(role);
  roleNow.current = role;
  const runBatch = useCallback((input: unknown, check = false): ConsoleResult => {
    if (!can(roleNow.current, "schedules")) return { ok: false, changes: 0, saved: false, checkOnly: check, results: [], error: "This login can only look — it cannot change schedules or rooms." };
    // a room merge also reaches the route and floor-care schedules and the traced floor maps: read only when asked for
    let sideWas: ConsoleSide | null = null;
    const side = () => (sideWas = { routes: loadRoutes(), floorCare: loadFloorCare(), sets: loadStudioSets() });
    const may = (what: "settings" | "rooms" | "schedules" | "merge-spaces") => can(roleNow.current, what);
    const pending = (list: ClassicSpace[], next: Rules) => { resolvePendingRoomTypes(list as never, next, loadAliases()); };
    // worked out first on a throwaway copy (its floor maps are copied only if a command reaches for them)
    const trial = runConsole(draftOf(dataNow.current), rulesNow.current, input, { check, side, may, pending });
    if (!trial.ok || trial.checkOnly || !trial.changes) return trial;
    const before = dataNow.current;
    const rulesBefore = rulesNow.current;
    const fx = noEffects();
    const next = draftOf(before);
    const done = runConsole(next, rulesBefore, input, { side, effects: fx, may, pending });
    if (!done.ok) return done;
    const after = fx.rules ?? rulesBefore;
    let plansSaved = false, rulesSaved = false;
    try {
      // a changed rulebook first, as Scope's Save does; an undo is saved the way the History page saves
      // one; everything else the way every tap is saved (commit)
      if (fx.rules) { saveRules(fx.rules); rulesSaved = true; }
      sealDraft(next);
      if (!fx.undo) settleAllDayPlans(next, after);
      saveClassic(next, fx.undo
        ? { undoOf: fx.undo.id, note: fx.undo.note }
        : { note: `Agent console: ${done.changes} change${done.changes === 1 ? "" : "s"}` });
      if (fx.plans) { plansSaved = true; localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(next.plans)); }
      if (fx.side && fx.routes) saveRoutes(fx.side.routes);
      if (fx.side && fx.floorCare) saveFloorCare(fx.side.floorCare);
    } catch {
      try {
        if (rulesSaved) saveRules(rulesBefore);
        saveClassic(before);
        if (plansSaved) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(before.plans));
        const was = sideWas as ConsoleSide | null;
        if (was && fx.routes) saveRoutes(was.routes);
        if (was && fx.floorCare) saveFloorCare(was.floorCare);
      } catch { /* nothing more to do */ }
      return { ...done, ok: false, saved: false, error: "This device couldn't save the changes (it's out of storage space), so nothing changed." };
    }
    for (const s of fx.sets) saveStudioSet(s);
    if (fx.rules) { rulesNow.current = fx.rules; setRules(fx.rules); }
    setData(next);
    return { ...done, saved: true };
  }, [setData]);
  useEffect(() => {
    const w = window as unknown as { opsmatrix?: unknown };
    w.opsmatrix = {
      run: (input: unknown, opts?: { check?: boolean }) => runBatch(input, !!opts?.check),
      check: (input: unknown) => runBatch(input, true),
      help: () => runBatch([{ do: "help" }], true).results[0]?.data
    };
    return () => { delete w.opsmatrix; };
  }, [runBatch]);
  // the History page's undo: already worked out on a copy — save it whole, then show it
  const applyUndo = useCallback((next: ClassicData, undoOf: string, note: string, roomIds: string[] = []): boolean => {
    try {
      saveClassic(next, { undoOf, note });
      // rooms that came back, went, or changed shape: the floor map's own copy follows (planFollow.ts)
      if (syncPlansToRooms(next.plans, next.v7.spaces ?? [], roomIds)) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(next.plans));
    } catch { return false; }
    setData(next);
    return true;
  }, [setData]);

  // ⎘ Clone (Josh, 2026-10-28): in Max Space's Map View, tap the room to copy from, tick what to
  // copy, then every room tapped gets it — until Done (CloneMode.tsx)
  const clone = useCloneMode(data.v7.spaces ?? [], commit, rules);
  const stopClone = clone.stop;
  useEffect(() => { stopClone(); }, [navToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // ✎ Rename (Josh, 2026-11-02): in Max Space's Map View, rename rooms by rule — this floor or the
  // whole building, one type or all — with the result shown before it happens (RenameMode.tsx)
  const buildingSpaces = useMemo(() => {
    const ids = new Set(activeBuilding === null ? [] : plans.filter((p) => planBuilding(p) === activeBuilding).map((p) => p.id));
    const name = String(activeBuilding ?? "").trim().toLowerCase();
    return (data.v7.spaces ?? []).filter((s) =>
      ids.has(String(s.visualPlanId ?? "")) || (Boolean(name) && String(s.building ?? "").trim().toLowerCase() === name));
  }, [data.v7.spaces, plans, activeBuilding]);
  const rename = useRenameMode({ floorSpaces: spaces, buildingSpaces, rules, commit });
  const stopRename = rename.stop;
  useEffect(() => { stopRename(); }, [navToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // ▦ Split (Josh, 2026-12-10): tap a room, it turns into squares, pick the squares that make each
  // new room (SplitMode.tsx / splitRoom.ts). Saved once, whole, with the floor map brought along —
  // or nothing changes and the bar says why.
  const [splitUndo, setSplitUndo] = useState<{ after: ClassicData; before: ClassicData; plans: boolean; what: string; roomId: string } | null>(null);
  const splitRoomNow = (roomId: string, pieces: SplitPiece[]): { ok: boolean; text: string } => {
    const before = dataNow.current;
    const next: ClassicData = JSON.parse(JSON.stringify(before));
    const res = applySplit(next, roomId, pieces, rules);
    if (!res.ok) return { ok: false, text: res.reason };
    const all = [res.stays, ...res.made];
    const plansChanged = syncPlansToRooms(next.plans, next.v7.spaces ?? [], all.map((r) => r.id));
    const what = roomWord(res.stays);
    try {
      saveClassic(next, { note: `Split ${what} into ${all.length} rooms` });
      if (plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(next.plans));
    } catch {
      try { saveClassic(before); localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(before.plans)); } catch { /* nothing more to do */ }
      return { ok: false, text: "This device couldn't save the split (it's out of storage space), so nothing changed." };
    }
    setData(next);
    setSplitUndo({ after: next, before, plans: plansChanged, what, roomId });
    return {
      ok: true,
      text: `${what} is now ${all.length} rooms — ${all.map((r) => `${roomWord(r)} (${Math.round(Number(r.squareFeet) || 0).toLocaleString()} sq ft)`).join(", ")}. ` +
        "The new rooms have the same type, floor, department and tasks, and are on the same schedules."
    };
  };
  const split = useSplitMode({ floorSpaces: spaces, allSpaces: data.v7.spaces ?? [], doSplit: splitRoomNow });
  const stopSplit = split.stop;
  useEffect(() => { stopSplit(); setSplitUndo(null); }, [navToken, plan?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const undoSplit = () => {
    const u = splitUndo;
    if (!u || u.after !== data) return;
    // the room as it was — stamped, so the other devices bring their floor maps back too (planFollow)
    const back: ClassicData = JSON.parse(JSON.stringify(u.before));
    const whole = (back.v7.spaces ?? []).find((s) => s.id === u.roomId);
    const now = new Date().toISOString();
    if (whole) { whole.reshapedAt = now; whole.visualUpdatedAt = now; }
    try {
      saveClassic(back, { note: `Undid the split of ${u.what}` });
      if (u.plans) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(back.plans));
    } catch {
      split.setNote({ ok: false, text: "This device couldn't save the undo (it's out of storage space)." });
      return;
    }
    setData(back);
    setSplitUndo(null);
    split.setNote({ ok: true, text: `Split undone — ${u.what} is one room again.` });
  };

  // ⤺ Unmerge (Josh, 2026-12-10: "undo feature for merging or unmerge and have it remember"): a
  // merged room remembers the rooms it was made from (mergeRooms.ts `mergeParts`), so they can all
  // be put back any time later — not only with the ↶ Undo right after the merge
  const [unmergeAsk, setUnmergeAsk] = useState<string | null>(null);
  const unmergeNow = (keepId: string) => {
    setUnmergeAsk(null);
    const next: ClassicData = JSON.parse(JSON.stringify(dataNow.current));
    const res = unmergeRoom(next, keepId, rules);
    if (!res.ok) { setMergeNote({ ok: false, text: res.reason }); return; }
    const plansChanged = syncPlansToRooms(next.plans, next.v7.spaces ?? [], res.rooms.map((r) => r.id));
    const names = res.rooms.map(roomWord);
    try {
      saveClassic(next, { note: `Unmerged ${names[0]} — ${listWords(names.slice(1))} ${names.length === 2 ? "is a room" : "are rooms"} again` });
      if (plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(next.plans));
    } catch {
      try { saveClassic(dataNow.current); localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(dataNow.current.plans)); } catch { /* nothing more to do */ }
      setMergeNote({ ok: false, text: "This device couldn't save the unmerge (it's out of storage space), so nothing changed." });
      return;
    }
    setData(next);
    setMergeFirst(null);
    setMergeUndo(null);
    setMergeNote({ ok: true, text: `Unmerged — ${listWords(names)} are separate rooms again, as they were before the merge, on the same schedules.` });
  };

  const commitRules = useCallback((next: Rules) => {
    const prev = loadRules(); // the rulebook as it stood before this change
    setRules(next);
    saveRules(next);
    commit((d) => {
      // Scope determines everything, after the fact too: re-test rooms still
      // in Needs Review, move rulebook-following rooms to the new automatic
      // task lists (hand-customized rooms keep their custom lists), and
      // recalculate every room's minutes under the new rules. A renamed room
      // type takes its rooms with it (rooms store the type's label).
      renameRoomTypes(d.v7.spaces ?? [], prev, next);
      resolvePendingRoomTypes((d.v7.spaces ?? []) as never, next, loadAliases());
      refreshAutoTasks(d.v7.spaces ?? [], prev, next);
      // …and the schedules that hold those rooms take the new tasks (and drop the gone ones), so the
      // schedule's minutes move with Scope the way the room's do
      refreshScheduleCoverage(d, next);
      for (const sp of d.v7.spaces ?? []) syncSpaceMinutes(sp, next);
    }, "Scope was changed — rooms and schedules brought up to date");
  }, [commit]);

  // ⧉ Merge: `otherId` becomes part of `keepId` everywhere — rooms, schedules, routes, Floor Care,
  // the floor map and the Calibration Editor's drawing — or nothing changes and the note says why
  const roomName = (sp: ClassicSpace) =>
    String(sp.roomNumber ?? "").trim() || String(sp.roomName ?? "").trim() || "the room";
  const mergeInto = (keepId: string, otherId: string, force = false) => {
    const routesBefore = loadRoutes(), floorCareBefore = loadFloorCare(), setsBefore = loadStudioSets();
    const work: MergeStores = {
      data: JSON.parse(JSON.stringify(data)),
      routes: loadRoutes(), floorCare: loadFloorCare(), sets: loadStudioSets()
    };
    const res = mergeRooms(work, keepId, [otherId], rules, undefined, { force });
    if (!res.ok) {
      setMergeNote({ ok: false, text: res.reason, force: res.canForce ? { keep: keepId, other: otherId } : undefined });
      return;
    }
    try {
      saveClassic(work.data, { note: `Merged ${listWords(res.merged.map(roomWord))} into ${roomWord(res.keep)}` });
      if (res.plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(work.data.plans));
      if (res.routesChanged) saveRoutes(work.routes);
      if (res.floorCareChanged) saveFloorCare(work.floorCare);
    } catch {
      // the device refused the save: put back what was there, so nothing is half-merged
      try {
        saveClassic(data);
        if (res.plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(data.plans));
        if (res.routesChanged) saveRoutes(routesBefore);
        if (res.floorCareChanged) saveFloorCare(floorCareBefore);
      } catch { /* nothing more to do */ }
      setMergeNote({ ok: false, text: "This device couldn't save the merge (it's out of storage space), so nothing changed." });
      return;
    }
    // the Calibration Editor's saved drawings are extras a full device may skip, as everywhere else
    for (const s of res.setsChanged) saveStudioSet(s);
    setData(work.data);
    setMergeUndo({
      after: work.data, data, plans: res.plansChanged,
      routes: res.routesChanged ? routesBefore : null,
      floorCare: res.floorCareChanged ? floorCareBefore : null,
      sets: setsBefore.filter((s) => res.setsChanged.some((c) => c.id === s.id))
    });
    // the room that stays stays picked: the next tap adds the next room to it
    setMergeFirst(keepId);
    setMergeNote({
      ok: true,
      text: `${res.merged.map(roomName).join(", ")} merged into ${roomName(res.keep)} — one room now, ` +
        `${Math.round(Number(res.keep.squareFeet) || 0).toLocaleString()} sq ft` +
        (res.apart ? ". They aren't next to each other, so a thin line joins the two shapes"
          : res.wraps ? ". It goes all the way around other rooms — those stay their own rooms" : "")
    });
  };
  const undoMerge = () => {
    const u = mergeUndo;
    if (!u || u.after !== data) return;
    try {
      saveClassic(u.data, { note: "Undid the merge" });
      if (u.plans) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(u.data.plans));
      if (u.routes) saveRoutes(u.routes);
      if (u.floorCare) saveFloorCare(u.floorCare);
    } catch {
      setMergeNote({ ok: false, text: "This device couldn't save the undo (it's out of storage space)." });
      return;
    }
    for (const s of u.sets) saveStudioSet(s);
    setData(u.data);
    setMergeUndo(null);
    setMergeNote({ ok: true, text: "Merge undone — both rooms are back as they were." });
  };

  // ⧉ Merge from the Room List (Josh, 2026-12-15; listMerge.ts): the ticked rooms go into the first
  // one — only when every one of them touches on the floor map, by the map's own test — saved once,
  // whole, or nothing changes and the list says which rooms don't touch. No "merge anyway" here.
  const mergeListNow = (keepId: string, otherIds: string[]): { ok: boolean; text: string; apart?: string[] } => {
    const routesBefore = loadRoutes(), floorCareBefore = loadFloorCare(), setsBefore = loadStudioSets();
    const res = mergeFromList({ data, routes: routesBefore, floorCare: floorCareBefore, sets: setsBefore }, keepId, otherIds, rules);
    if (!res.ok) return { ok: false, text: res.reason, apart: res.apart };
    const work = res.stores;
    try {
      saveClassic(work.data, { note: `Merged ${listWords(res.merged.map(roomWord))} into ${roomWord(res.keep)}` });
      if (res.plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(work.data.plans));
      if (res.routesChanged) saveRoutes(work.routes);
      if (res.floorCareChanged) saveFloorCare(work.floorCare);
    } catch {
      try {
        saveClassic(data);
        if (res.plansChanged) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(data.plans));
        if (res.routesChanged) saveRoutes(routesBefore);
        if (res.floorCareChanged) saveFloorCare(floorCareBefore);
      } catch { /* nothing more to do */ }
      return { ok: false, text: "This device couldn't save the merge (it's out of storage space), so nothing changed." };
    }
    for (const s of res.setsChanged) saveStudioSet(s);
    setData(work.data);
    setMergeUndo({
      after: work.data, data, plans: res.plansChanged,
      routes: res.routesChanged ? routesBefore : null,
      floorCare: res.floorCareChanged ? floorCareBefore : null,
      sets: setsBefore.filter((s) => res.setsChanged.some((c) => c.id === s.id))
    });
    return {
      ok: true,
      text: `${listWords(res.merged.map(roomWord))} merged into ${roomWord(res.keep)} — one room now, ` +
        `${Math.round(Number(res.keep.squareFeet) || 0).toLocaleString()} sq ft` +
        (res.wraps ? ". It goes all the way around other rooms — those stay their own rooms." : ".")
    };
  };
  // ⇄ Change room type from the Room List (Josh, 2026-12-15; bulkRoomType.ts): every listed room takes
  // one type — saved once (one History entry), and put back whole by ↶ Undo while nothing else has changed
  const [typeUndo, setTypeUndo] = useState<{ after: ClassicData; data: ClassicData } | null>(null);
  const retypeListNow = (ids: string[], typeId: string): { ok: boolean; text: string } => {
    const res = changeRoomTypes(data, rules, ids, typeId);
    if (!res.ok) return { ok: false, text: res.reason };
    try {
      saveClassic(res.data, { note: res.note });
    } catch {
      try { saveClassic(data); } catch { /* nothing more to do */ }
      return { ok: false, text: "This device couldn't save the change (it's out of storage space), so nothing changed." };
    }
    setData(res.data);
    setTypeUndo({ after: res.data, data });
    return { ok: true, text: res.text };
  };
  const undoListRetype = (): { ok: boolean; text: string } => {
    const u = typeUndo;
    if (!u || u.after !== data) return { ok: false, text: "Something else has changed since then, so it can't be undone here. An Admin can undo it on the History page." };
    try {
      saveClassic(u.data, { note: "Undid the room type change" });
    } catch {
      return { ok: false, text: "This device couldn't save the undo (it's out of storage space)." };
    }
    setData(u.data);
    setTypeUndo(null);
    return { ok: true, text: "Undone — the rooms have the room types, tasks and minutes they had before." };
  };
  const undoListMerge = (): { ok: boolean; text: string } => {
    const u = mergeUndo;
    if (!u || u.after !== data) return { ok: false, text: "Something else has changed since that merge, so it can't be undone here. Use ⤺ Unmerge on the Map View." };
    try {
      saveClassic(u.data, { note: "Undid the merge" });
      if (u.plans) localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(u.data.plans));
      if (u.routes) saveRoutes(u.routes);
      if (u.floorCare) saveFloorCare(u.floorCare);
    } catch {
      return { ok: false, text: "This device couldn't save the undo (it's out of storage space)." };
    }
    for (const s of u.sets) saveStudioSet(s);
    setData(u.data);
    setMergeUndo(null);
    return { ok: true, text: "Merge undone — the rooms are back as they were." };
  };

  // Scope's flag "rooms still list a task General Clean includes" → take it off
  const cleanIncluded = useCallback(() => {
    commit((d) => { stripIncludedTasks(d, rules); }, "Tasks General Clean already includes taken off rooms");
  }, [commit, rules]);

  // the 2026-10-12 General Clean model re-times every room once: rules saved
  // before it are migrated on load (persist that), and any room whose stored
  // minutes or task list (old issa-* helper ids) disagree is brought in line
  //
  // The 2026-12-08 values come in the same way, once: a rulebook saved before them is stamped and
  // persisted (loadRules already added the approved room types and each shift's break and lunch),
  // rooms saved under a renamed built-in's old wording take the approved wording, and the shift
  // hours are brought in (preloadShifts — hours somebody set are left alone).
  useEffect(() => {
    // first time on these values: a rulebook saved before them, or a workspace that never saved one
    // (it runs on the defaults, which ARE these values — its shift hours should agree with them)
    let firstPreload = false;
    // elevator lobbies broken out like corridors (2026-12-16): the rulebook as it read BEFORE, so the
    // rooms that were following it can follow it to where it stands now (read before it is saved)
    let beforeLobbies: Rules | null = null;
    try {
      const stored = JSON.parse(localStorage.getItem(RULES_KEY) ?? "null");
      firstPreload = !stored || stored.preload !== PRELOAD_ID;
      const lobbiesDue = Boolean(stored) && stored.elevatorLobbies !== ELEV_LOBBY_STAMP;
      if (lobbiesDue) beforeLobbies = loadRules({ beforeElevatorLobbies: true });
      // numbered copies told apart from their originals (2026-12-28): the stamp, and what each copy keeps, is saved once
      const numbersDue = Boolean(stored) && stored.numberedTypes !== NUMBERED_TYPES_STAMP;
      if (stored && (!(Number(stored.version) >= 2) || firstPreload || lobbiesDue || numbersDue)) saveRules(rules);
    } catch { /* unreadable — loadRules already fell back to defaults */ }
    const lobbyRooms = beforeLobbies
      ? refreshAutoTasks(JSON.parse(JSON.stringify(data.v7.spaces ?? [])) as ClassicSpace[], beforeLobbies, rules) : 0;
    const stale = (sp: ClassicSpace) => sp.estimatedCleaningMinutes !== computeMinutes(rules, sp).total;
    const renamed = (sp: ClassicSpace) => renamedTypeLabel(rules, sp.roomType) !== null;
    // (a look only, on a copy of the shifts — not of the whole workspace)
    const shiftsDue = preloadShifts({ shifts: JSON.parse(JSON.stringify((data.v7 as { shifts?: unknown }).shifts ?? null)) ?? undefined } as ClassicData["v7"], firstPreload);
    const all = data.v7.spaces ?? [];
    if (!all.some(stale) && !all.some(renamed) && !shiftsDue && !lobbyRooms) return;
    commit((d) => {
      adoptRenamedTypes(d.v7.spaces ?? [], rules);
      // an Elevator Lobby room still on the old rulebook's tasks takes the new ones (floor care on), and its schedule follows
      if (lobbyRooms && beforeLobbies) {
        refreshAutoTasks(d.v7.spaces ?? [], beforeLobbies, rules);
        refreshScheduleCoverage(d, rules);
      }
      for (const sp of d.v7.spaces ?? []) if (stale(sp)) syncSpaceMinutes(sp, rules);
      preloadShifts(d.v7, firstPreload);
    }, "Done by the app: rooms brought up to date with Scope");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // fresh page load: rooms left unclassified by an earlier import get another
  // chance against whatever Scope holds NOW (types added since, new aliases)
  useEffect(() => {
    const spacesAll = (data.v7.spaces ?? []);
    if (!spacesAll.some((sp) => !String(sp.roomType ?? "").trim())) return;
    commit((d) => {
      const n = resolvePendingRoomTypes((d.v7.spaces ?? []) as never, rules, loadAliases());
      if (n) for (const sp of d.v7.spaces ?? []) syncSpaceMinutes(sp, rules);
    }, "Done by the app: room types found for rooms an import left blank");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // rooms an earlier import typed Storage because they were named "ELEC CLOSET" / "MECH CLOSET"
  // become Electrical Room / Mechanical — once per room, on every floor (Josh, 2026-12-09). Checked
  // when the app opens and again whenever the other device's rooms arrive.
  useEffect(() => {
    // only a Storage room with a utility-closet name can be due — look for one before copying every room to try it
    const due = (data.v7.spaces ?? []).some((sp) => sp.typeFix !== CLOSET_FIX
      && typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) === "storage"
      && utilityClosetTypeId(String(sp.roomName ?? "").trim() || (sp.source as { roomName?: unknown } | undefined)?.roomName));
    if (!due) return;
    const probe = JSON.parse(JSON.stringify({ v7: { spaces: data.v7.spaces ?? [] } })) as ClassicData;
    if (!retypeUtilityClosets(probe, rules)) return;
    commit((d) => { retypeUtilityClosets(d, rules); }, "Done by the app: electrical and mechanical closets given their room type");
  }, [arrived]); // eslint-disable-line react-hooks/exhaustive-deps

  // a room named like an elevator lobby that an import filed under Lobby becomes Elevator Lobby —
  // once per room, on every floor (Josh, 2026-12-16: "Elevator lobbies should be broken out like
  // corridors"). Checked when the app opens and whenever the other device's rooms arrive.
  useEffect(() => {
    if (!can(role, "rooms") || !(data.v7.spaces ?? []).some((sp) => elevatorLobbyDue(rules, sp))) return;
    commit((d) => { retypeElevatorLobbies(d, rules); }, "Done by the app: elevator lobbies given their own room type — broken out like corridors");
  }, [arrived, role]); // eslint-disable-line react-hooks/exhaustive-deps

  // every building-systems room (plumbing, fire alarm, electrical, data, shafts…) is typed as a room
  // EVS does not clean and filed under the department "Mechanical" — once per room, on every floor,
  // whenever one turns up: on opening, from the other device, from an import (Josh, 2026-12-10)
  const systemsToFile = useMemo(() => buildingSystemsPlan(data.v7.spaces ?? [], rules).length, [data.v7.spaces, rules]);
  useEffect(() => {
    // a view-only login changes nothing; Admin and Scheduler both edit room details
    if (systemsToFile && can(role, "rooms")) commit((d) => { fileBuildingSystems(d, rules); }, "Done by the app: building-systems rooms filed under Mechanical");
  }, [systemsToFile, role]); // eslint-disable-line react-hooks/exhaustive-deps

  // first-run: guarantee spaceTasks + minutes; ensure existing assignments read as primary coverage
  useEffect(() => {
    const spacesAll = data.v7.spaces ?? [];
    const needs = spacesAll.some((sp) => !Array.isArray(sp.spaceTasks)) ||
      spacesAll.some((sp) => sp.assignedScheduleId && coverageForSpace(data, sp.id).length === 0);
    if (!needs) return;
    commit((d) => {
      for (const sp of d.v7.spaces ?? []) {
        if (!Array.isArray(sp.spaceTasks)) {
          sp.spaceTasks = sp.fusionTasks ?? autoTasksForSpace(rules, sp);
        }
        syncSpaceMinutes(sp, rules);
        if (sp.assignedScheduleId && coverageForSpace(d, sp.id).length === 0) {
          setCoverage(d, sp.id, sp.assignedScheduleId, true, sp.spaceTasks ?? []);
        }
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const shapes = useMemo(() => {
    const out = new Map<string, { pts: { x: number; y: number }[]; path: string; c: { x: number; y: number } }>();
    for (const sp of spaces) {
      if (!sp.visualPts || sp.visualPts.length < 3) continue;
      const pts = rectifyForDisplay(sp.visualPts);
      out.set(sp.id, { pts, path: pathFrom(pts), c: centroidOf(pts) });
    }
    return out;
  }, [spaces]);

  // department borders: real geometry (grid union + contour trace), so it
  // runs only when the data or the toggles change — never per render
  const deptBorders = useMemo(() => {
    const on = (tab === "map" && deptOutline) || (tab === "spaces" && deptMode);
    if (!on || !plan) return undefined;
    // remembered per screen + floor: a save that changes no shape, department or color costs nothing
    return departmentOutlineRunsKept(
      tab + "|" + plan.id,
      spaces.map((sp) => ({ dept: String(sp.department ?? ""), pts: shapes.get(sp.id)?.pts ?? [] })),
      plan.w, plan.h, deptColorMap(data));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, deptOutline, deptMode, plan, shapes, spaces, data]);

  const roomSelected = spaces.find((s) => s.id === roomSel) ?? null;

  // 🔎 Find a room (Josh, 2026-12-15: "look up a room number and it finds the room for you"): the map
  // goes to the room — its building, its floor, a 📍 on it, slid into sight — and its panel opens.
  const [found, setFound] = useState<string | null>(null);
  const goToRoom = (sp: ClassicSpace) => {
    const p = planOfRoom(sp, plans);
    // a room that is drawn on no floor plan cannot be shown on a map: its details open instead
    if (!p) { setFound(null); openEditor(sp); return; }
    const b = planBuilding(p);
    if (buildings.length > 1 && b !== activeBuilding) { setMapBuilding(b); saveMapBuilding(b); }
    setPlanId(p.id);
    // while a tool is on (departments, merge, split, clone, rename, tapping rooms onto a schedule) a
    // picked room means something else — the room is only pointed out
    const busy = tab === "spaces" ? (deptMode || mergeMode || split.on || clone.on || rename.on) : Boolean(schedSelected);
    if (!busy) setRoomSel(sp.id);
    setFound(sp.id);
  };
  const foundSpace = found ? spaces.find((s) => s.id === found && s.visualPlanId === plan?.id) : undefined;
  const foundAt = foundSpace ? shapes.get(foundSpace.id)?.c : undefined;
  const foundPin = foundSpace && foundAt ? { x: foundAt.x, y: foundAt.y, label: String(foundSpace.roomNumber ?? "").trim() || "here", found: true } : null;
  const schedSelected = schedules.find((s) => s.id === schedSel) ?? null;
  // a schedule built by hand, open for editing on the map: the one kind a box may add rooms to
  const schedBoxable = tab === "map" && Boolean(schedSelected) && !schedSelected?.floorCareId && !schedSelected?.routeOnly;
  // 📍 Grid: the floor ruled into lettered squares, the ones the Room List's "Where" column names
  const [whereGrid, setWhereGrid] = useState(readWhereMap);
  // ▤ Room details: does a tapped room's panel open beside the map? One switch for Max Space's
  // map, one for Max Schedules' (roomPanelSwitch.ts). Off, the room is still picked and outlined.
  const [roomPanel, setRoomPanel] = useState(() => ({ spaces: readRoomPanel("spaces"), map: readRoomPanel("map") }));
  // what each room says on Max Schedules' map: its number, its room type or its name (mapLabel.ts)
  const [roomLabel, setRoomLabel] = useState<RoomLabelMode>(readRoomLabel);
  const panelMap = tab === "map" ? "map" : "spaces";
  const panelOn = roomPanel[panelMap];
  const dragToggle = (
    <button className={"pbtn small" + (dragSelect ? " primary" : "")} aria-pressed={dragSelect}
      onClick={() => setDragSelect(!dragSelect)}>
      ▭ Drag to select — {dragSelect ? "on" : "off"}
    </button>
  );

  // the two pickers every map shows — what the room IS and what it needs
  const matchesRoomFilters = useCallback((sp: ClassicSpace): boolean => {
    if (filters.rtype && typeIdFromLabel(rules, sp.roomType ?? "") !== filters.rtype) return false;
    if (filters.task && !requiredTasks(rules, sp).includes(filters.task)) return false;
    return true;
  }, [filters.rtype, filters.task, rules]);

  const matches = useCallback((sp: ClassicSpace): boolean => {
    if (!matchesRoomFilters(sp)) return false;
    if (filters.floor && sp.floor !== filters.floor) return false;
    const cov = coverageForSpace(data, sp.id);
    if (filters.schedule && !cov.some((c) => c.scheduleId === filters.schedule)) return false;
    if (filters.shift) {
      if (!cov.some((c) => schedules.find((s) => s.id === c.scheduleId)?.shift === filters.shift)) return false;
    }
    if (filters.coverage === "unscheduled" && !uncovered(data, rules, sp).baseUncovered) return false;
    if (filters.coverage === "untasked") {
      const u = uncovered(data, rules, sp);
      if (!u.baseUncovered && u.tasks.length === 0) return false;
    }
    if (filters.coverage === "complete") {
      const u = uncovered(data, rules, sp);
      if (u.baseUncovered || u.tasks.length > 0) return false;
    }
    return true;
  }, [filters, matchesRoomFilters, rules, data, schedules]);

  const anyFilter = Object.values(filters).some(Boolean);

  const onMapView = tab === "map" || (tab === "spaces" && spacesView === "map");

  return (
    <RoleContext.Provider value={role}>
    <div className="pro-shell withnav" ref={shellRef}>
      {/* the always-there left menu (Josh, 2026-08-31): every Max page one
          click away, on every screen — classic's sidebar, mirrored here */}
      <SideNav tab={tab} go={go} role={role} />
      <div className="pro-shellmain">
      <header className="pro-head">
        {/* THE back button: same blue bubble on every screen, true history —
            it returns to the exact page the user came from (nav.ts) */}
        <button className="pbtn primary backbtn" onClick={goBack}>‹ Back</button>
        {tab === "scope" ? (
          <h1>Admin Settings — <span>Scope</span></h1>
        ) : tab === "exporting" ? (
          <h1>Admin Settings — <span>Exporting</span></h1>
        ) : tab === "history" ? (
          <h1>Admin Settings — <span>History</span></h1>
        ) : tab === "console" ? (
          <h1>Agent <span>Console</span></h1>
        ) : tab === "workload" ? (
          <h1>Workload <span>Intelligence</span></h1>
        ) : tab === "floorcare" ? (
          <h1>Max Floor <span>Care</span></h1>
        ) : tab === "sanitation" ? (
          <h1>Max <span>Sanitation</span></h1>
        ) : tab === "policing" ? (
          <h1>Max <span>Policing</span></h1>
        ) : tab === "spaces" ? (
          <>
            <h1>Max <span>Space</span></h1>
            <nav className="ptabs">
              <button className={spacesView === "explorer" ? "on" : ""} onClick={() => go("hub:spaces/explorer")}>Explorer</button>
              <button className={spacesView === "list" ? "on" : ""} onClick={() => go("hub:spaces/list")}>Room List</button>
              <button className={spacesView === "map" ? "on" : ""} onClick={() => go("hub:spaces/map")}>Map View</button>
              {/* re-drawing or removing a floor plan is the admin's (accountRole.ts) */}
              {can(role, "floorplans") && <>
                <button className={spacesView === "studio" ? "on" : ""} onClick={() => go("hub:spaces/studio")}>Calibration Editor</button>
                <a className="ptab-link" href="./classic.html?fp=1">Floor Plans</a>
              </>}
            </nav>
          </>
        ) : (
          <>
            <h1>Max <span>Schedules</span></h1>
            <nav className="ptabs">
              {(["map", "rooms", "schedules"] as Tab[]).map((t) => (
                <button key={t} className={tab === t ? "on" : ""} onClick={() => go("hub:" + t)}>
                  {t === "map" ? "Map" : t === "rooms" ? "Rooms" : "Schedules"}
                </button>
              ))}
            </nav>
          </>
        )}
        <span className="grow" />
        {/* Max Space's ONLY two entry points for data: ⬆ Import and ＋ Add Room */}
        {tab === "spaces" && <>
          {spacesView === "map" && plan && (
            <button className="pbtn rover-toggle" onClick={() => setRoverOn(true)}>🚙 Rover Mode</button>
          )}
          {can(role, "floorplans") && (
            <UploadHub key={planCal ? "plancal" : planCad ? "plancad" : planRead ? "planread" : "plain"} commit={commit} rules={rules}
              autoPlan={planCal ? "calibrate" : planCad ? "cad" : planRead ? "choice" : undefined} />
          )}
          {can(role, "rooms") && <button className="pbtn primary" onClick={() => openEditor(null)}>＋ Add Room</button>}
        </>}
        {(tab === "map" || tab === "rooms" || tab === "schedules") && (
          <button className="pbtn" onClick={() => setReport(true)}>⚠ Unassigned Tasks</button>
        )}
      </header>

      {/* 🔎 with several buildings and none chosen yet, a room number still gets you there: the finder picks the building */}
      {onMapView && needsBuilding && (
        <div className="pro-filters">
          <RoomFinder spaces={data.v7.spaces ?? []} plans={plans} onGo={goToRoom} />
        </div>
      )}
      {onMapView && !needsBuilding && (
        <div className="pro-filters">
          {/* 🔎 type a room number, tap the match, and the map goes to it (Max Space's Map View and Max Schedules' map) */}
          <RoomFinder spaces={data.v7.spaces ?? []} plans={plans} onGo={goToRoom} />
          {buildings.length > 1 && (
            <label className="psel"><span>Building</span>
              <select value={activeBuilding ?? ""} onChange={(e) => chooseBuilding(e.target.value)}>
                {buildings.map((b) => <option key={b || "~none"} value={b}>{b || "No building set"}</option>)}
              </select>
            </label>
          )}
          {tab === "map" && <>
            <Sel label="Schedule" v={filters.schedule ?? ""} on={(v) => setFilters({ ...filters, schedule: v })}
              opts={schedules.map((s) => [s.id, schedName(s)])} />
            <Sel label="Coverage" v={filters.coverage ?? ""} on={(v) => setFilters({ ...filters, coverage: v })}
              opts={[["unscheduled", "Unscheduled rooms"], ["untasked", "Has unscheduled tasks"], ["complete", "Fully scheduled"]]} />
            <Sel label="Shift" v={filters.shift ?? ""} on={(v) => setFilters({ ...filters, shift: v })}
              opts={["1st Shift", "2nd Shift", "3rd Shift"].map((s) => [s, s])} />
            <button className={"pbtn small" + (deptOutline ? " primary" : "")}
              onClick={() => setDeptOutline(!deptOutline)}>🏛 Dept outlines</button>
          </>}
          {tab === "spaces" && spacesView === "map" && (
            <button className={"pbtn small" + (deptMode ? " primary" : "")}
              onClick={() => {
                setDeptMode(!deptMode); setDeptPick(new Set()); setRoomSel(null);
                setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null);
                clone.stop(); rename.stop(); split.stop();
              }}>
              🏷 Departments
            </button>
          )}
          {tab === "spaces" && spacesView === "map" && can(role, "merge-spaces") && (
            <button className={"pbtn small" + (mergeMode ? " primary" : "")}
              title="Tap the room that stays, then the room right next to it — they become one room everywhere"
              onClick={() => {
                setMergeMode(!mergeMode); setMergeFirst(null); setMergeNote(null); setMergeUndo(null); setUnmergeAsk(null);
                setDeptMode(false); setDeptPick(new Set()); setRoomSel(null);
                clone.stop(); rename.stop(); split.stop();
              }}>
              ⧉ Merge
            </button>
          )}
          {tab === "spaces" && spacesView === "map" && can(role, "merge-spaces") && (
            <button className={"pbtn small" + (split.on ? " primary" : "")}
              aria-label="Split a room into smaller rooms"
              onClick={() => {
                if (split.on) split.stop(); else split.start();
                setSplitUndo(null);
                setDeptMode(false); setDeptPick(new Set()); setRoomSel(null);
                setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null); setUnmergeAsk(null);
                clone.stop(); rename.stop();
              }}>
              ▦ Split
            </button>
          )}
          {tab === "spaces" && spacesView === "map" && (
            <button className={"pbtn small" + (clone.on ? " primary" : "")}
              title="Tap the room to copy from, tick what to copy, then tap every room that should get it"
              onClick={() => {
                if (clone.on) clone.stop(); else clone.start();
                setDeptMode(false); setDeptPick(new Set()); setRoomSel(null);
                setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null);
                rename.stop(); split.stop();
              }}>
              ⎘ Clone
            </button>
          )}
          {tab === "spaces" && spacesView === "map" && (
            <button className={"pbtn small" + (rename.on ? " primary" : "")}
              title="Rename rooms by rule — every patient room on this floor at once — and see the result before it happens"
              onClick={() => {
                if (rename.on) rename.stop(); else rename.start();
                setDeptMode(false); setDeptPick(new Set()); setRoomSel(null);
                setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null);
                clone.stop(); split.stop();
              }}>
              ✎ Rename
            </button>
          )}
          {tab === "spaces" && spacesView === "map" && (
            <button className={"pbtn small" + (whereGrid ? " primary" : "")} aria-pressed={whereGrid}
              aria-label="Show the map squares — the same ones the Room List's Where column names"
              onClick={() => { writeWhere(WHERE_MAP_KEY, !whereGrid); setWhereGrid(!whereGrid); }}>
              📍 Grid
            </button>
          )}
          {tab === "map" && (
            <label className="psel"><span>Rooms show</span>
              <select value={roomLabel} aria-label="What each room shows on the map"
                onChange={(e) => { const m = e.target.value as RoomLabelMode; writeRoomLabel(m); setRoomLabel(m); }}>
                {ROOM_LABEL_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
          )}
          <button className={"pbtn small" + (panelOn ? " primary" : "")} aria-pressed={panelOn}
            aria-label="Open a room's details beside the map when the room is tapped"
            onClick={() => { writeRoomPanel(panelMap, !panelOn); setRoomPanel({ ...roomPanel, [panelMap]: !panelOn }); }}>
            ▤ Room details — {panelOn ? "on" : "off"}
          </button>
          <Sel label="Room type" v={filters.rtype ?? ""} on={(v) => setFilters({ ...filters, rtype: v })}
            opts={orderedRoomTypes(rules.roomTypes).map((rt) => [rt.id, rt.label])} />
          <Sel label="Task" v={filters.task ?? ""} on={(v) => setFilters({ ...filters, task: v })}
            opts={rules.tasks
              .filter((t) => tab !== "map" || !t.floorCare) // floor-care work is Max Floor Care's
              .map((t) => [t.id, t.label])} />
          {anyFilter && <button className="pbtn small" onClick={() => setFilters({})}>Clear</button>}
          {/* the rooms the pickers leave lit, as a list you can edit (Josh, 2026-12-09) */}
          {tab === "spaces" && spacesView === "map" && (filters.rtype || filters.task) && (() => {
            const lit = spaces.filter((sp) => sp.visualPlanId && matchesRoomFilters(sp));
            const one = (get: (sp: ClassicSpace) => unknown) => {
              const all = new Set(spaces.filter((sp) => sp.visualPlanId).map((sp) => String(get(sp) ?? "").trim()));
              return all.size === 1 ? [...all][0] : "";
            };
            return (
              <button className="pbtn small primary" onClick={() => {
                setListPreset({
                  building: one((sp) => sp.building), floor: one((sp) => sp.floor),
                  rtype: filters.rtype ? (rules.roomTypes.find((rt) => rt.id === filters.rtype)?.label ?? "") : "",
                  task: filters.task ?? ""
                });
                go("hub:spaces/list");
              }}>☰ List these {lit.length} room{lit.length === 1 ? "" : "s"}</button>
            );
          })()}
          {tab === "map" && schedSelected && (() => {
            // the SAME totaler and bar the Schedules tab uses — one truth,
            // live while tapping (Josh, 2026-09-25). Minutes can also DROP:
            // tapping a room already on this schedule removes it, and taking
            // a room's base clean makes the schedule that had it shrink.
            // planned by day: the fullest day is the one to watch, with a bar for each day beside it
            const liveWeek = planDays(data, rules, schedSelected);
            const liveBusy = liveWeek ? busiestDay(liveWeek) : null;
            const liveMins = liveBusy ? liveBusy.minutes : Math.round(scheduleMinutes(data, rules, schedSelected));
            // room work fits in the paid shift less its paid breaks
            const liveCap = scheduleCapacity(data, rules, schedSelected);
            const liveTarget = liveCap.workMinutes;
            return (
              <span className="linkhint schedlive">
                ✏ Editing <b style={{ color: String(schedSelected.color) }}>{schedName(schedSelected)}</b> —
                {schedBoxable && dragSelect
                  ? " tap a room to add/remove it, or drag across several to add them · two fingers move the map"
                  : " click rooms to add/remove"} · other schedules show lighter in their colors
                <em className={"schedlivemins" + (liveMins > liveTarget ? " over" : "")}>{liveBusy ? `fullest day ${DAY_SHORT[liveBusy.day]} · ` : ""}{liveMins}m of {liveTarget}m</em>
                {liveWeek
                  ? <DayBars plan={liveWeek} target={liveTarget} compact />
                  : <HoursBar {...paidClock(liveMins, liveCap)} />}
                {schedBoxable && dragToggle}
                {schedBox && schedBox.scheduleId === schedSelected.id && (
                  <em className="boxnote">{schedBox.text}
                    {schedBox.added.length > 0 && (
                      <button className="pbtn small" onClick={() => {
                        const ids = schedBox.added;
                        commit((d) => removeRoomsFromSchedule(d, schedSelected.id, ids));
                        setSchedBox({ scheduleId: schedSelected.id, added: [], text: `↶ ${ids.length} room${ids.length === 1 ? "" : "s"} taken back off` });
                      }}>↶ Undo</button>
                    )}
                  </em>
                )}
                <button className="pbtn small primary" onClick={() => { setSchedSel(null); setSchedBox(null); }}>Done</button>
              </span>
            );
          })()}
          {tab === "spaces" && spacesView === "map" && deptMode && (
            <span className="linkhint schedlive">
              🏷 {dragSelect ? "Drag across rooms to pick them · two fingers move the map" : "Tap rooms to select"} — <b>{deptPick.size}</b> picked
              {dragToggle}
              {deptPick.size > 0 && <button className="pbtn small" onClick={() => setDeptPick(new Set())}>Unpick all</button>}
              <DeptSelect className="deptassign" blank="— pick the department —" value={deptDraft.name}
                options={departmentsOf(data.v7.spaces ?? [])}
                onChange={(v) => setDeptDraft({ ...deptDraft, name: v })} />
              {DEPT_PALETTE.map((c) => (
                <button key={c} className={"colordot" + (deptDraft.color === c ? " on" : "")}
                  style={{ background: c }} aria-label={"Department color " + c}
                  onClick={() => setDeptDraft({ ...deptDraft, color: deptDraft.color === c ? "" : c })} />
              ))}
              <button className="pbtn small primary" disabled={!deptPick.size || !deptDraft.name.trim()}
                onClick={() => {
                  commit((d) => {
                    assignDepartment(d, deptPick, deptDraft.name, deptDraft.color || undefined);
                  });
                  setDeptPick(new Set()); // stay in the mode for the next wing
                }}>
                ✓ Assign{deptPick.size ? ` ${deptPick.size} room${deptPick.size === 1 ? "" : "s"}` : ""}
              </button>
              <button className="pbtn small" onClick={() => { setDeptMode(false); setDeptPick(new Set()); }}>Done</button>
            </span>
          )}
          {tab === "spaces" && spacesView === "map" && mergeMode && (() => {
            const first = mergeFirst ? (data.v7.spaces ?? []).find((s) => s.id === mergeFirst) ?? null : null;
            return (
              <span className="linkhint schedlive mergebar">
                {mergeNote && (
                  <em className={mergeNote.ok ? "mergeok" : "mergewarn"}>{mergeNote.ok ? "✓ " : "⚠ "}{mergeNote.text}</em>
                )}
                {mergeNote?.force && (() => {
                  const f = mergeNote.force;
                  return (
                    <>
                      <span>Merge anyway? They become one room in all the data; on the map each keeps its shape, with a thin line between them.</span>
                      <button className="pbtn small primary" onClick={() => mergeInto(f.keep, f.other, true)}>⧉ Merge anyway</button>
                    </>
                  );
                })()}
                {first
                  ? <span>⧉ <b>{roomName(first)}</b> stays — tap each room to add to it</span>
                  : <span>⧉ Tap the room that stays, then each room to add to it — or tap a merged room to unmerge it</span>}
                {first && mergeMemory(first).length > 0 && unmergeAsk !== first.id && (
                  <button className="pbtn small" onClick={() => { setUnmergeAsk(first.id); setMergeNote(null); }}>
                    ⤺ Unmerge — bring back {mergeMemory(first).slice(1).map(roomName).slice(0, 3).join(", ")}{mergeMemory(first).length > 4 ? "…" : ""}
                  </button>
                )}
                {first && unmergeAsk === first.id && (() => {
                  const why = cantUnmerge(data.v7.spaces ?? [], first);
                  const parts = mergeMemory(first);
                  return why ? <em className="mergewarn">⚠ {why}</em> : (
                    <>
                      <span>
                        Unmerge <b>{roomWord(first)}</b>? {parts.length} rooms come back exactly as they were before the merge
                        ({parts.slice(0, 6).map(roomName).join(", ")}{parts.length > 6 ? "…" : ""}). Anything changed on the merged room since then is not kept.
                      </span>
                      <button className="pbtn small primary" onClick={() => unmergeNow(first.id)}>Yes, unmerge</button>
                      <button className="pbtn small" onClick={() => setUnmergeAsk(null)}>No</button>
                    </>
                  );
                })()}
                {first && !mergeMemory(first).length && Array.isArray(first.mergedFrom) && first.mergedFrom.length > 0 && (
                  <em>This room was merged before merges were remembered — to divide it, use ▦ Split.</em>
                )}
                {mergeUndo && mergeUndo.after === data && (
                  <button className="pbtn small" onClick={undoMerge}>↶ Undo</button>
                )}
                {first && (
                  <button className="pbtn small" onClick={() => { setMergeFirst(null); setMergeNote(null); setUnmergeAsk(null); }}>✕ Start over</button>
                )}
                <button className="pbtn small primary" onClick={() => {
                  setMergeMode(false); setMergeFirst(null); setMergeNote(null); setMergeUndo(null);
                }}>Done</button>
              </span>
            );
          })()}
          {tab === "spaces" && spacesView === "map" && split.on && (
            <SplitBar split={split} extra={split.room ? dragToggle : undefined}
              undo={splitUndo && splitUndo.after === data
                ? <button className="pbtn small" onClick={undoSplit}>↶ Undo the split</button> : undefined} />
          )}
          {tab === "spaces" && spacesView === "map" && clone.on && (
            <CloneBar clone={clone} rules={rules} drag={dragSelect} extra={dragToggle} />
          )}
          {tab === "spaces" && spacesView === "map" && rename.on && (
            <span className="linkhint schedlive">
              ✎ Rename — tap a room to add it or leave it out
              {dragSelect ? " · drag across several to add them · two fingers move the map" : ""}
              {dragToggle}
            </span>
          )}
        </div>
      )}

      <div className="pro-main">
        {onMapView && needsBuilding && (
          <BuildingPicker art={buildingArtMap(data)} plans={plans} spaces={data.v7.spaces ?? []} onPick={chooseBuilding} />
        )}
        {onMapView && plan && (
          <MapCanvas
            key={tab + spacesView + (plan?.id ?? "")}
            plan={plan} plans={buildingPlans} onPlan={setPlanId}
            badge={<BuildingBadge building={activeBuilding ?? ""}
              onChange={buildings.length > 1 ? () => chooseBuilding(null) : undefined} />}
            spaces={tab === "spaces" && split.room ? split.mapSpaces : spaces}
            shapes={tab === "spaces" && split.room ? split.mapShapes(shapes) : shapes}
            mode={tab === "spaces" ? "spaces" : "map"}
            grid={tab === "spaces" && whereGrid ? gridForPlan(data.v7.spaces ?? [], plan.id) : null}
            compass={tab === "spaces"}
            // the Schedules map labels EVS cleaning minutes — floor care is Max Floor Care's time, and
            // counting it here made a corridor read 23m when its schedule got 11 (Josh, 2026-11-02)
            minutesFor={tab === "map" ? (sp) => roomMinutes(rules, sp).cleaning : undefined}
            labelFor={tab === "map" && roomLabel !== "number" ? (sp) => {
              if (roomLabel !== "schedule") return roomLabelText(sp, roomLabel);
              // the schedule that has the room, by number and name — tells schedules apart where two colors look alike
              const cov = coverageForSpace(data, sp.id);
              const mine = cov.find((c) => c.primary) ?? cov[0];
              const sc = mine ? schedules.find((x) => x.id === mine.scheduleId) : undefined;
              return sc ? schedName(sc) : "—";
            } : undefined}
            fillFor={(sp) => {
              if (tab === "spaces") {
                // ▦ Split: the room being split is squares (each its own color); the rest step back
                if (split.room) return split.fill(sp) ?? "#33404d";
                // the Room type and Task pickers above this map: rooms that don't fit step back, the
                // same way they do on the Max Schedules map (they were on screen here and did nothing)
                if (!matchesRoomFilters(sp)) return "#33404d";
                if (deptMode) {
                  // the department view: rooms wear their department's color,
                  // unassigned rooms recede
                  return colorForDept(sp.department, deptColorMap(data)) ?? "#33404d";
                }
                // a room EVS does not clean (mechanical, electrical, shell…) is dark grey on every map
                if (notCleaned(rules, sp)) return NOT_CLEANED_GRAY;
                return spaceIncomplete(sp, rules).length ? RED : "#475569";
              }
              const active = !anyFilter || matches(sp);
              if (!active) return "#33404d";
              if (schedSelected) {
                const cov = coverageForSpace(data, sp.id);
                if (cov.some((c) => c.scheduleId === schedSelected.id)) return String(schedSelected.color);
                // the other schedules stay in sight in their own colors, toned down, so a room already
                // taken is plain to see while assigning (Josh, 2026-11-02)
                const other = cov.find((c) => c.primary) ?? cov[0];
                return other ? dimColor(scheduleColor(schedules, other.scheduleId)) : "#33404d";
              }
              const primary = coverageForSpace(data, sp.id).find((c) => c.primary);
              if (!primary && notCleaned(rules, sp)) return NOT_CLEANED_GRAY; // nobody's to schedule
              return scheduleColor(schedules, primary?.scheduleId);
            }}
            overlayFor={tab === "map" ? (sp) => {
              const cov = coverageForSpace(data, sp.id);
              if (cov.length < 2) return null;
              const secondary = cov.find((c) => !c.primary) ?? cov[1];
              const col = scheduleColor(schedules, secondary.scheduleId);
              return col === "#64748b" ? null : col;
            } : deptMode ? (sp) => (deptPick.has(sp.id) ? "#ffffff" : null)
              : mergeMode ? (sp) => (sp.id === mergeFirst ? "#ffffff" : null)
                : clone.on ? (sp) => (sp.id === clone.source?.id ? "#ffffff" : clone.pasted.has(sp.id) ? "#22c55e" : null)
                  : rename.on ? (sp) => (rename.picked.has(sp.id) ? "#ffffff" : null)
                    : undefined}
            outlines={deptBorders}
            noteFor={(sp) => hasNote(data, sp)}
            flagFor={tab === "map" ? (sp) => {
              // ⚠ = this room isn't fully scheduled yet: its base clean or
              // one of its tasks (floor care counts — shipped Floor Care
              // schedules clear it) still has nobody assigned
              const u = uncovered(data, rules, sp);
              return u.baseUncovered || u.tasks.length > 0 ? "⚠" : null;
            } : undefined}
            selectedId={roomSel}
            marker={foundPin} follow={found}
            // "Drag to select" on: a box only ever ADDS (a tap still takes one room off / out), and
            // rooms the pickers above the map have faded are left out of it
            onBox={!dragSelect ? undefined
              : tab === "spaces" && split.room ? (ids) => split.box(ids)
              : tab === "spaces" && (deptMode || clone.on || rename.on) ? (ids) => {
                const boxed = new Set(ids);
                const rooms = spaces.filter((sp) => boxed.has(sp.id) && matchesRoomFilters(sp));
                if (deptMode) setDeptPick((prev) => new Set([...prev, ...rooms.map((sp) => sp.id)]));
                else if (clone.on) clone.pasteMany(rooms);
                else rename.addMany(rooms);
              }
              : schedBoxable && schedSelected ? (ids) => {
                const boxed = new Set(ids);
                const want = spaces.filter((sp) => boxed.has(sp.id) && (!anyFilter || matches(sp))).map((sp) => sp.id);
                if (!want.length) return;
                const sid = schedSelected.id;
                // sorted on what is on screen (to say it), then done for real inside the commit
                const said = roomsForSchedule(data, rules, sid, want);
                if (said.added.length) commit((d) => { addRoomsToSchedule(d, rules, sid, said.added); });
                setSchedBox({ scheduleId: sid, added: said.added, text: boxSummary(said) });
              }
              : undefined}
            onRoom={(sp) => {
              setFound(null); // the 📍 from Find a room has done its job once the map is tapped
              // ▦ Split: the first tap picks the room, taps after that pick its squares
              if (tab === "spaces" && split.on) {
                if (!sp) return;
                setSplitUndo(null);
                if (split.room) split.tap(sp); else split.pick(sp);
                return;
              }
              // department assign mode: taps SELECT rooms, nothing else
              if (tab === "spaces" && deptMode) {
                if (!sp) return;
                setDeptPick((prev) => {
                  const next = new Set(prev);
                  if (next.has(sp.id)) next.delete(sp.id);
                  else next.add(sp.id);
                  return next;
                });
                return;
              }
              // merge mode: the first tap picks the room that stays, the second merges its
              // neighbour into it (or says why it can't, keeping the first room picked)
              // clone mode: the first tap picks the room to copy from, every tap after copies it
              if (tab === "spaces" && clone.on) {
                if (sp) clone.tap(sp);
                return;
              }
              // rename mode: a tap leaves a room out of the rename, or puts one in
              if (tab === "spaces" && rename.on) {
                if (sp) rename.tap(sp);
                return;
              }
              if (tab === "spaces" && mergeMode) {
                if (!sp) return;
                setUnmergeAsk(null);
                if (!mergeFirst) { setMergeFirst(sp.id); setMergeNote(null); return; }
                if (sp.id === mergeFirst) { setMergeFirst(null); setMergeNote(null); return; }
                mergeInto(mergeFirst, sp.id);
                return;
              }
              if (!sp) { setRoomSel(null); return; }
              if (tab === "map" && schedSelected && (schedSelected.floorCareId || schedSelected.routeOnly)) {
                // engine-built schedules are edited in their engine only
                const home = schedSelected.floorCareId ? "Max Floor Care"
                  : schedSelected.sanitationId ? "Max Sanitation" : "Max Policing";
                alert("This schedule was built in " + home + " — edit it there. (Schedules tab → Edit in " + home + ")");
                return;
              }
              if (tab === "map" && schedSelected) {
                // one-click membership editing on the selected schedule —
                // on desktop the sidebar opens too, so tasks are right there;
                // on a phone the sheet would cover the map after every tap,
                // so rapid assigning stays sheet-free (the room recolors as
                // feedback) and a plain tap outside edit mode opens the sheet
                setSchedBox(null);
                commit((d) => {
                  const cov = coverageForSpace(d, sp.id).find((c) => c.scheduleId === schedSelected.id);
                  if (cov) {
                    setCoverage(d, sp.id, schedSelected.id, false, []);
                  } else {
                    // one click = this schedule takes the room's base clean
                    // (any other schedule keeps only its extra tasks, e.g.
                    // high dusting) — floor-care tasks never ride along, they
                    // are Max Floor Care's alone
                    const u = uncovered(d, rules, d.v7.spaces!.find((s) => s.id === sp.id)!);
                    setCoverage(d, sp.id, schedSelected.id, true,
                      u.tasks.filter((t) => !isFloorCareTask(rules, t)));
                  }
                });
                if (!window.matchMedia("(max-width: 640px)").matches) setRoomSel(sp.id);
                return;
              }
              setRoomSel(sp ? sp.id : null);
            }}
            legend={tab === "map" ? (
              // the list pops in and out, scrolls inside the map, and starts with the schedules on this floor
              <MapLegend title="Schedules" count={schedules.length}>
                {(() => {
                  const { here, others } = splitByFloor(schedules, new Set(plan ? spaces.filter((sp) => sp.visualPlanId === plan.id).map((sp) => sp.id) : []));
                  const row = (s: ClassicSchedule) => (
                    <span key={s.id} className={"lgrow" + (schedSel === s.id ? " on" : "")}
                      onClick={() => setSchedSel(schedSel === s.id ? null : s.id)}>
                      <i style={{ background: String(s.color) || GRAY }} />
                      {schedName(s)}
                      {/* planned by day: its fullest day — the same number as its card and the strip above */}
                      <em>{(() => { const w = planDays(data, rules, s); return w ? busiestDay(w).minutes : Math.round(scheduleMinutes(data, rules, s)); })()}m</em>
                    </span>
                  );
                  return (
                    <>
                      {others.length > 0 && <span className="lgsub">On this floor · {here.length}</span>}
                      {here.map(row)}
                      {others.length > 0 && <span className="lgsub">Other floors · {others.length}</span>}
                      {others.map(row)}
                    </>
                  );
                })()}
                <span className="lgrow"><i style={{ background: GRAY }} />Unscheduled</span>
                <span className="lgrow"><i style={{ background: NOT_CLEANED_GRAY }} />Not cleaned by EVS</span>
                {deptOutline && departmentsOf(spaces).map((dp) => (
                  <span key={"dept-" + dp}>
                    <i style={{ background: "transparent", border: `2.5px solid ${colorForDept(dp, deptColorMap(data))}` }} />
                    {dp}
                  </span>
                ))}
              </MapLegend>
            ) : deptMode ? (
              <MapLegend title="Departments" count={departmentsOf(spaces).length}>
                {departmentsOf(spaces).map((dp) => (
                  <span key={dp}><i style={{ background: colorForDept(dp, deptColorMap(data)) ?? "#33404d" }} />{dp}</span>
                ))}
                <span><i style={{ background: "#33404d" }} />No department yet</span>
              </MapLegend>
            ) : (
              <div className="pro-legend">
                <span><i style={{ background: "#475569" }} />Room data complete</span>
                <span><i style={{ background: RED }} />Needs attention</span>
                <span><i style={{ background: NOT_CLEANED_GRAY }} />Not cleaned by EVS</span>
              </div>
            )}
          />
        )}

        {onMapView && !needsBuilding && !plan && (
          <div className="pro-empty">
            <h2>No floor plan has been added{spaces.length ? " for these rooms" : " yet"}</h2>
            {spaces.length > 0 ? (
              <p>
                Your {spaces.length} imported room{spaces.length === 1 ? "" : "s"} are already
                working — in the Explorer, the Room List, on schedules, and in Workload
                Intelligence. A floor plan is optional: add one any time (a picture, PDF, or
                magicplan scan) and it attaches to these same rooms.
              </p>
            ) : tab === "spaces" ? (
              <p>Use the ⬆ Import button above — a floor plan (picture or PDF), a room list, or a magicplan scan all get you started.</p>
            ) : (
              <p>Go to Max Space and use its ⬆ Import button — a floor plan (picture or PDF), a room list, or a magicplan scan all get you started.</p>
            )}
          </div>
        )}

        {tab === "spaces" && spacesView === "explorer" && (
          <SpaceExplorerView data={data} rules={rules} commit={commit} onEdit={openEditor} />
        )}
        {tab === "spaces" && spacesView === "list" && (
          <RoomListView data={data} rules={rules} commit={commit} onEdit={openEditor}
            preset={listPreset} onPresetTaken={() => setListPreset(null)}
            merge={can(role, "merge-spaces") ? {
              run: mergeListNow,
              undo: mergeUndo && mergeUndo.after === data ? undoListMerge : null
            } : null}
            retype={can(role, "rooms") ? {
              run: retypeListNow,
              undo: typeUndo && typeUndo.after === data ? undoListRetype : null
            } : null} />
        )}
        {tab === "spaces" && spacesView === "studio" && (
          <CalibrationEditorHome rules={rules} />
        )}

        {tab === "map" && roomSelected && panelOn && (
          <ScheduleRoomSidebar
            key={roomSelected.id}
            space={roomSelected} data={data} rules={rules} schedules={schedules}
            onClose={() => setRoomSel(null)}
            onEditSpace={() => go("hub:spaces/map")}
            commit={commit}
          />
        )}

        {/* ✎ Rename takes the sidebar's place while it's on: three steps beside the map */}
        {tab === "spaces" && spacesView === "map" && rename.on && (
          <RenamePanel rename={rename} rules={rules} floorName={String(plan?.floor ?? "")} />
        )}
        {tab === "spaces" && spacesView === "map" && roomSelected && !rename.on && panelOn && (
          <SpaceSidebar
            key={roomSelected.id}
            space={roomSelected} rules={rules}
            linked={notesForSpace(data, roomSelected).linked}
            deptOptions={[...new Set(spaces.map((s) => String(s.department ?? "").trim()).filter(Boolean))].sort()}
            onClose={() => setRoomSel(null)}
            onOpenEditor={() => openEditor(roomSelected)}
            onChange={(patch) => commit((d) => { applyRoomPatch(d, rules, roomSelected.id, patch); })}
          />
        )}

        {tab === "rooms" && (
          <RoomsScheduleTab data={data} rules={rules} schedules={schedules}
            commit={commit} onNewSchedule={() => go("hub:schedules")} />
        )}

        {tab === "schedules" && (
          <SchedulesTab data={data} rules={rules} schedules={schedules} employees={employees}
            commit={commit} onPrint={setPrintId} proprietary={proprietary} onProprietary={setProprietary}
            onOpenOnMap={(id) => { setSchedSel(id); go("hub:map"); }} />
        )}

        {tab === "scope" && (
          <ScopeTab rules={rules} onChange={commitRules} onCleanIncluded={cleanIncluded} data={data} isAdmin={canEditFormula(role)} />
        )}

        {tab === "workload" && (
          <WorkloadApp data={data} rules={rules} commit={commit} commitRules={commitRules} />
        )}

        {tab === "exporting" && (
          <ExportApp data={data} rules={rules} commit={commit} />
        )}

        {tab === "history" && (
          <HistoryApp data={data} rules={rules} apply={applyUndo} />
        )}

        {tab === "console" && can(role, "schedules") && (
          <AgentConsole run={runBatch} />
        )}

        {tab === "floorcare" && (
          <FloorCareApp data={data} rules={rules} commit={commit} />
        )}

        {tab === "sanitation" && (
          <SanitationApp data={data} rules={rules} commit={commit} />
        )}

        {tab === "policing" && (
          <PolicingApp data={data} rules={rules} commit={commit} />
        )}
      </div>
      </div>

      {report && (
        <ReportModal data={data} rules={rules} spaces={spaces} schedules={schedules}
          onClose={() => setReport(false)}
          onJump={(id) => { setReport(false); setRoomSel(id); go("hub:map"); }} />
      )}

      {editorOpen && (
        <RoomEditor data={data} rules={rules}
          space={editorTarget ? (data.v7.spaces ?? []).find((s) => s.id === editorTarget.id) ?? editorTarget : null}
          commit={commit} onClose={() => setEditorOpen(false)} />
      )}

      {printId && (
        <PrintPreview data={data} rules={rules} scheduleId={printId}
          onClose={() => setPrintId(null)} proprietary={proprietary} onProprietary={setProprietary} />
      )}

      {roverOn && plan && (
        <RoverMode
          plan={plan} plans={buildingPlans} onPlan={setPlanId}
          spaces={spaces} shapes={shapes} rules={rules} commit={commit}
          building={activeBuilding ?? ""}
          onExit={() => setRoverOn(false)} />
      )}
    </div>
    </RoleContext.Provider>
  );
}

// ── print preview: see the schedule exactly as it prints, then print it ─────

function PrintPreview({ data, rules, scheduleId, onClose, proprietary, onProprietary }: {
  data: ClassicData;
  rules: Rules;
  scheduleId: string;
  onClose: () => void;
  proprietary: boolean;
  onProprietary: (on: boolean) => void;
}) {
  const sched = (data.v7.schedules ?? []).find((s) => s.id === scheduleId);
  // a schedule planned by day prints as a STACK — a sheet for each day it runs — or one day alone
  const week = useMemo(() => (sched ? planDays(data, rules, sched) : null), [data, rules, sched]);
  const stack = week && !week.fixed ? week.days : null;
  const [onlyDay, setOnlyDay] = useState<number | null>(null);
  const shown = stack ? (onlyDay !== null && stack.includes(onlyDay) ? [onlyDay] : stack) : null;
  const shownKey = shown ? shown.join("") : "";
  const dayDocs = useMemo(
    () => (sched && shown ? shown.map((day) => buildScheduleDoc(data, rules, sched, { day })) : null),
    [data, rules, sched, shownKey] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // the whole schedule: the floor-plan page of a stack; the only sheet when it is not planned by day
  const whole = useMemo(
    () => (sched ? buildScheduleDoc(data, rules, sched) : null),
    [data, rules, sched]
  );
  const doc = dayDocs?.length === 1 ? dayDocs[0] : whole;
  // "Save as PDF" builds the file itself — the home-screen app on the iPad has no print dialog (Josh,
  // 2026-11-02: "the button doesn't do anything"). Two taps on purpose: build, then hand over — the share
  // sheet only opens straight from a tap, and the build takes a moment.
  const [pdf, setPdf] = useState<{ blob: Blob; name: string } | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState("");
  const standalone = inStandaloneApp();
  const sharing = preferShareSheet();
  useEffect(() => { setPdf(null); setPdfMsg(""); }, [proprietary, scheduleId, shownKey]); // a changed sheet needs a fresh PDF
  const makePdf = async () => {
    if (!doc) return;
    const pages = [...document.querySelectorAll<HTMLElement>(".printwrap .printpage")];
    if (!pages.length) return;
    setPdfBusy(true); setPdfMsg("Making the PDF…"); setPdf(null);
    try {
      const blob = await pagesToPdf(pages);
      setPdf({ blob, name: `Schedule ${schedName(doc)}${shown ? ` — ${shown.length === 1 ? DAY_NAME[shown[0]] : daysWords(shown)}` : ""}.pdf`.replace(/[\\/?*[\]:]/g, " ") });
      setPdfMsg(sharing ? "PDF ready — tap again to print it or save it" : "PDF ready");
    } catch (e) {
      setPdfMsg("The PDF hit a snag: " + (e as Error).message);
    } finally {
      setPdfBusy(false);
    }
  };
  const givePdf = async () => {
    if (!pdf) return;
    const how = await handOffPdf(pdf.blob, pdf.name);
    setPdfMsg(how === "downloaded" ? `✓ ${pdf.name} downloaded` : "");
  };

  // the floor plan this schedule's rooms actually live on
  const plan = useMemo(() => {
    if (!doc) return null;
    const spaces = data.v7.spaces ?? [];
    for (const r of doc.rows) {
      const sp = spaces.find((s) => s.id === r.spaceId);
      const hit = data.plans.find((p) => p.id === sp?.visualPlanId);
      if (hit) return hit;
    }
    return data.plans[0] ?? null;
  }, [doc, data]);

  // Escape closes, like every other overlay in the app
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!doc) return null;

  // Rendered straight into <body>, deliberately: printing hides the whole app
  // shell, and anything nested inside it would be hidden along with it.
  return createPortal(
    <div className="printwrap">
      <div className="printbar noprint">
        <button className="pbtn ghost" onClick={onClose}>← Back</button>
        <h2>{schedName(doc)}</h2>
        <span className="hint">
          {stack && shown && shown.length > 1
            ? `This is exactly what prints, every page full size: a sheet for each of the ${shown.length} days, then your area on the floor plan.`
            : "This is exactly what prints, every page full size: the room list, then your area on the floor plan."}
        </span>
        {stack && (
          <span className="printdays" role="group" aria-label="Which days to print">
            <button className={"daypill word" + (onlyDay === null ? " on" : "")} aria-pressed={onlyDay === null}
              onClick={() => setOnlyDay(null)}>All {stack.length} days</button>
            {stack.map((d) => (
              <button key={d} className={"daypill word" + (onlyDay === d ? " on" : "")} aria-pressed={onlyDay === d}
                aria-label={DAY_NAME[d] + " only"} onClick={() => setOnlyDay(d)}>{DAY_SHORT[d]}</button>
            ))}
          </span>
        )}
        <span className="grow" />
        {/* Josh, 2026-11-02: the one proprietary switch, right here where the sheet is printed (the same
            checkbox sits on the Schedules tab) */}
        <label className="checkline printopt">
          <input type="checkbox" checked={proprietary} onChange={(e) => onProprietary(e.target.checked)} />
          <span>Include proprietary details (times, minutes)</span>
        </label>
        {!standalone && <button className="pbtn" onClick={() => window.print()}>🖨 Print</button>}
        {pdf
          ? <button className="pbtn primary pdfready" onClick={() => { void givePdf(); }}>
              {sharing ? "📤 Print or save the PDF" : "⬇ Download the PDF"}
            </button>
          : <button className="pbtn primary" disabled={pdfBusy} onClick={() => { void makePdf(); }}>
              {pdfBusy ? "Making the PDF…" : "⬇ Save as PDF"}
            </button>}
        {pdfMsg && <span className="hint pdfmsg">{pdfMsg}</span>}
      </div>
      <PrintSchedule doc={doc} days={dayDocs && dayDocs.length > 1 ? dayDocs : undefined} plan={plan} spaces={data.v7.spaces ?? []}
        showMinutes={proprietary} showTimes={proprietary} />
    </div>,
    document.body
  );
}

// ── shared bits ──────────────────────────────────────────────────────────────

// ── ⬆ Upload: THE one front door for bringing data in (Josh's rule,
//    2026-08-24 — "the only place to upload anything in OpsMatrix, period").
//    One button, three options: floor plan (always read by Max — there is no
//    manual path), room list, magicplan export. The exact same chooser fronts
//    Classic's Max Space (fusion-ui.js); this is its hub twin. ─────────────
function UploadHub({ commit, rules, autoPlan }: {
  commit: (mut: (d: ClassicData) => void) => void;
  rules: Rules;
  /** open the plan modal on arrival: "choice" (classic's Floor plan tile),
      "calibrate" (classic's no-sizes tile / legacy links) or "cad" (classic's
      CAD drawing tile) */
  autoPlan?: "choice" | "calibrate" | "cad";
}) {
  const [chooser, setChooser] = useState(false);
  const [planOpen, setPlanOpen] = useState(() => Boolean(autoPlan));
  // the plan modal's starting point: the arrival link's, or the tile just picked
  const arrivalMode = autoPlan === "calibrate" ? "calibrate" : autoPlan === "cad" ? "cad" : undefined;
  const [planMode, setPlanMode] = useState<"read" | "calibrate" | "cad" | undefined>(arrivalMode);
  const [rlPhase, setRlPhase] = useState<"idle" | "working" | "done" | "error">("idle");
  const [rlError, setRlError] = useState("");
  const [rlSummary, setRlSummary] = useState<ImportSummary | null>(null);
  const rlRef = useRef<HTMLInputElement>(null);
  const mpRef = useRef<HTMLInputElement>(null);

  const handleRoomList = async (file: File) => {
    setRlPhase("working");
    try {
      if (!isSpreadsheet(file)) throw new Error("Pick an Excel (.xlsx), CSV or raw-data text file of rooms.");
      const sheets = await fileToSheets(file);
      const s = importRoomListIntoStorage(sheets, { fileName: file.name });
      setRlSummary(s);
      setRlPhase("done");
    } catch (e) {
      setRlError(String((e as Error)?.message ?? e));
      setRlPhase("error");
    }
  };

  const handleMagicplan = async (files: File[]) => {
    const dxfF = files.find((f) => f.name.toLowerCase().endsWith(".dxf"));
    const csvF = files.find((f) => f.name.toLowerCase().endsWith(".csv"));
    if (!dxfF || !csvF) { alert("Pick both files from the same export: the .dxf and the .csv"); return; }
    const [dxfT, csvT] = await Promise.all([dxfF.text(), csvF.text()]);
    try {
      const result = importScan(dxfT, csvT, {});
      let outcome = { attached: 0, added: 0 };
      commit((d) => {
        // a scan of rooms already imported from a list ATTACHES to them
        d.v7.spaces = d.v7.spaces ?? [];
        outcome = attachPlanToRooms(d.v7.spaces as never, result as never);
        d.plans.push(result.plan as unknown as ClassicData["plans"][0]);
        localStorage.setItem("opsmatrix_v7_plans", JSON.stringify(d.plans));
        for (const sp of d.v7.spaces ?? []) syncSpaceMinutes(sp, rules);
      });
      alert(`✓ ${result.summary.rooms} rooms imported, ${result.summary.autoDetected} drawn automatically` +
        (outcome.attached ? `, ${outcome.attached} matched to rooms you already had` : ""));
      reloadWhenSaved();
    } catch (err) {
      alert("Could not read that scan: " + err);
    }
  };

  return (
    <>
      <button className="pbtn primary" onClick={() => setChooser(true)}>⬆ Import</button>

      {chooser && createPortal(
        <div className="pro-modalback" onClick={(e) => { if (e.target === e.currentTarget) setChooser(false); }}>
          <div className="pro-modal">
            <div className="pshead"><h2>Upload space data</h2>
              <button className="pbtn ghost" onClick={() => setChooser(false)}>✕</button></div>
            <p className="pnote">Pick what you have — OpsMatrix knows what to do with each.</p>
            <button className="upltile" onClick={() => { setChooser(false); setPlanMode("cad"); setPlanOpen(true); }}>
              <b>🗂 CAD floor with room data (.omfloor or DXF)</b>
              <span>A floor file from our CAD converter, or a CAD drawing that carries its rooms. Every room,
                number, name and square foot comes straight from the file — exact, nothing guessed. No AI and no API key.</span>
            </button>
            <button className="upltile" onClick={() => { setChooser(false); setPlanMode(arrivalMode === "cad" ? undefined : arrivalMode); setPlanOpen(true); }}>
              <b>🗺 Floor plan — picture or PDF</b>
              <span>{aiEnabled
                ? "Max reads the rooms, numbers and sizes, then redraws the plan in OpsMatrix's own style."
                : "Opens in the Calibration Editor: trace the rooms, calibrate a few you know, and the rest are measured."}</span>
            </button>
            <button className="upltile" onClick={() => { setChooser(false); rlRef.current?.click(); }}>
              <b>📊 Room list — Excel, CSV or raw data</b>
              <span>A spreadsheet or export of rooms and details, imported straight into Max Space.</span>
            </button>
            <button className="upltile" onClick={() => { setChooser(false); mpRef.current?.click(); }}>
              <b>⚡ magicplan export — DXF + CSV</b>
              <span>A laser-measured scan. Rooms are detected and drawn exactly.</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      <AiPlanImport key={planMode ?? "choice"} open={planOpen} onClose={() => setPlanOpen(false)}
        defaultMode={planMode} rules={rules}
        commit={commit} onImported={() => reloadWhenSaved()} />

      <input ref={rlRef} type="file" style={{ display: "none" }}
        accept=".xlsx,.xlsm,.xls,.csv,.tsv"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          setChooser(false);
          if (f) handleRoomList(f);
        }} />
      <input ref={mpRef} type="file" multiple accept=".dxf,.csv" style={{ display: "none" }}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          setChooser(false);
          if (files.length) handleMagicplan(files);
        }} />

      {rlPhase !== "idle" && createPortal(
        <div className="pro-modalback" onClick={(e) => {
          if (e.target === e.currentTarget && rlPhase !== "working") setRlPhase("idle");
        }}>
          <div className="pro-modal">
            {rlPhase === "working" && (
              <div className="aiworking"><div className="aispin" /><b>Reading the room list…</b></div>
            )}
            {rlPhase === "error" && (<>
              <div className="pshead"><h2>Import room list</h2>
                <button className="pbtn ghost" onClick={() => setRlPhase("idle")}>✕</button></div>
              <p className="warntext">⚠ {rlError}</p>
            </>)}
            {rlPhase === "done" && rlSummary && <ImportResult summary={rlSummary} />}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

function Sel({ label, v, on, opts }: {
  label: string; v: string; on: (v: string) => void; opts: [string, string][];
}) {
  return (
    <label className="psel">
      <span>{label}</span>
      <select value={v} onChange={(e) => on(e.target.value)}>
        <option value="">All</option>
        {opts.map(([val, txt]) => <option key={val} value={val}>{txt}</option>)}
      </select>
    </label>
  );
}

// ── Map tab sidebar: schedule THIS room (coverage per schedule) ─────────────

function ScheduleRoomSidebar({ space, data, rules, schedules, onClose, onEditSpace, commit }: {
  space: ClassicSpace;
  data: ClassicData;
  rules: Rules;
  schedules: ClassicSchedule[];
  onClose: () => void;
  onEditSpace: () => void;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const cov = coverageForSpace(data, space.id);
  const un = uncovered(data, rules, space);
  // floor-care work shows here for the full picture, but is NEVER schedulable
  // from Max Schedules — it belongs to Max Floor Care exclusively
  const { cleaning: req, floorCare: fcReq } = splitRequiredTasks(rules, space);
  const freq = roomTypeOf(rules, space.roomType)?.frequency;
  const [addOpen, setAddOpen] = useState(false);
  const notes = notesForSpace(data, space);
  // ↻ = done on a round — its own visit, apart from the room's clean (set per task in Scope)
  const taskLabelOf = (t: string) => (rules.tasks.find((x) => x.id === t)?.label ?? t) + (isRoundTask(rules, t) ? " ↻" : "");
  // a type timed by its tasks alone (a corridor) has no General Clean to show or to take
  const gc = hasGeneralClean(rules, space);
  const unClean = un.tasks.filter((t) => !isFloorCareTask(rules, t));
  const unFc = un.tasks.filter((t) => isFloorCareTask(rules, t));

  return (
    <aside className="pro-side">
      <div className="pshead">
        <h2>{space.roomNumber || space.roomName || "Room"}</h2>
        <button className="pbtn ghost" onClick={onClose}>✕</button>
      </div>
      <p className="pnote">
        {space.roomType} · {Math.round(Number(space.squareFeet) || 0)} ft² · {space.floorType || "hard floor"} · {freq}
        {" "}<button className="plink" onClick={onEditSpace}>edit room details →</button>
      </p>
      {/* the room's notes ride along into scheduling, so they get acknowledged */}
      {(notes.own || notes.linked.length > 0) && (
        <div className="roomnote">
          {notes.own && <p><NoteBang /> {notes.own}</p>}
          {notes.linked.map((n) => (
            <p key={n.id}><NoteBang /> {n.title || ""}{n.title && n.body ? " — " : ""}{n.body ?? ""}</p>
          ))}
        </div>
      )}

      <div className="pfield"><span>This room needs — tap a task to take it off this room or put it back</span>
        <div className="ptasks">
          {/* the General Clean's steps, each with its share of the time; off = its share comes off this room */}
          {gc ? gcBreakdown(rules, space).steps.map((s) => (
            <button key={"step-" + s.id} className={"ptask" + (s.on ? " on" : " off")}
              title={s.on ? "Part of this room's General Clean — tap to leave it out here" : "Tap to put it back into this room's General Clean"}
              onClick={() => commit((d) => {
                const sp = (d.v7.spaces ?? []).find((x) => x.id === space.id);
                if (!sp) return;
                const off = new Set(sp.stepsOff ?? []);
                if (s.on) off.add(s.id); else off.delete(s.id);
                sp.stepsOff = [...off];
                syncSpaceMinutes(sp, rules);
              })}>
              {s.label} <small>{Math.round(s.minutes * 10) / 10}m</small>
            </button>
          )) : <span className="ptask incl">No General Clean — tasks only</span>}
          {/* the room's extras: on this room, and whether a schedule has them */}
          {req.map((t) => {
            const covered = cov.some((c) => c.tasks.includes(t));
            return <button key={t} className={"ptask" + (covered ? " on" : " warn")}
              title="On this room — tap to take it off (the schedule that has the room follows)"
              onClick={() => commit((d) => {
                const sp = (d.v7.spaces ?? []).find((x) => x.id === space.id);
                if (!sp) return;
                sp.spaceTasks = rawSpaceTasks(rules, sp).filter((x) => x !== t);
                syncSpaceMinutes(sp, rules);
                refreshScheduleCoverage(d, rules, [sp.id]);
              })}>
              {taskLabelOf(t)}{covered ? "" : " ⚠"}
            </button>;
          })}
          {/* tasks the room could take on */}
          {rules.tasks.filter((t) => t.addable && !t.floorCare && !req.includes(t.id)
            && !includedTasksFor(rules, typeIdFromLabel(rules, space.roomType ?? "")).includes(t.id)).map((t) => (
            <button key={"add-" + t.id} className="ptask dim" title="Tap to add it to this room (the schedule that has the room takes it)"
              onClick={() => commit((d) => {
                const sp = (d.v7.spaces ?? []).find((x) => x.id === space.id);
                if (!sp) return;
                sp.spaceTasks = [...rawSpaceTasks(rules, sp), t.id];
                syncSpaceMinutes(sp, rules);
                refreshScheduleCoverage(d, rules, [sp.id]);
              })}>
              + {t.label}
            </button>
          ))}
          {fcReq.map((t) => {
            const covered = cov.some((c) => c.tasks.includes(t));
            return <span key={t} className={"ptask fc" + (covered ? " on" : " warn")}
              title="Floor-care work — scheduled in Max Floor Care only">
              {taskLabelOf(t)}{covered ? "" : " ⚠"}
            </span>;
          })}
        </div>
        {((un.baseUncovered && gc) || unClean.length > 0) && (
          <small className="warntext">
            ⚠ Not yet on a schedule: {[un.baseUncovered && gc ? "General Clean" : "", ...unClean.map(taskLabelOf)].filter(Boolean).join(", ")}
          </small>
        )}
        {unFc.length > 0 && (
          <small className="warntext">
            🧽 Waiting on a <a className="plink" href="./maps.html#floorcare">Max Floor Care</a> schedule: {unFc.map(taskLabelOf).join(", ")}
          </small>
        )}
        {req.some((t) => isRoundTask(rules, t)) && (
          <small className="pnote">↻ = done on a round — its own visit at the start of the shift, at a set time or at the end of the day, printed where it falls in the running order.</small>
        )}
      </div>

      <div className="pfield"><span>Who cleans this room</span></div>
      {cov.length === 0 && (notCleaned(rules, space)
        ? <p className="pnote offevs">✓ Not cleaned by EVS — it needs no schedule. (It can still be put on one below.)</p>
        : <p className="pnote">Nobody yet — tap <b>＋ Add to schedule</b> below to give it to a schedule.</p>)}
      {cov.map((c) => {
        const sched = schedules.find((s) => s.id === c.scheduleId);
        if (!sched) return null;
        const mins = coverageMinutes(rules, space, c);
        // a schedule shipped from Max Floor Care is read-only here — its
        // stops, machines and hours are edited over there
        if (sched.floorCareId) {
          return (
            <div key={c.scheduleId} className="covrow" style={{ borderLeftColor: String(sched.color) }}>
              <div className="covhead">
                <b>🧽 {schedName(sched)}</b>
                <em>{sched.employee || sched.shift} · {mins}m</em>
              </div>
              <div className="ptasks">
                {c.tasks.map((t) => <span key={t} className="ptask locked sm">{taskLabelOf(t)}</span>)}
              </div>
              <small className="pnote">Floor-care schedule — <a className="plink" href={"./maps.html#floorcare?fc=" + sched.floorCareId}>edit it in Max Floor Care</a>.</small>
            </div>
          );
        }
        return (
          <div key={c.scheduleId} className="covrow" style={{ borderLeftColor: String(sched.color) }}>
            <div className="covhead">
              <b>{schedName(sched)}</b>
              <em>{sched.employee || sched.shift} · {mins}m</em>
              <button className="pbtn ghost small" onClick={() =>
                commit((d) => setCoverage(d, space.id, c.scheduleId, false, []))
              }>✕</button>
            </div>
            <div className="ptasks">
              {c.primary && gc && <span className="ptask locked">General Clean ✓</span>}
              {req.map((t) => {
                const on = c.tasks.includes(t);
                return (
                  <button key={t} className={"ptask" + (on ? " on" : "")}
                    onClick={() => commit((d) => setCoverage(d, space.id, c.scheduleId, c.primary,
                      on ? c.tasks.filter((x) => x !== t) : [...c.tasks, t]))}>
                    {taskLabelOf(t)}
                  </button>
                );
              })}
              {!c.primary && gc && (
                <button className="ptask" onClick={() =>
                  commit((d) => setCoverage(d, space.id, c.scheduleId, true, c.tasks))
                }>+ General Clean</button>
              )}
            </div>
          </div>
        );
      })}

      <AddToScheduleBlock space={space} rules={rules} schedules={schedules}
        cov={cov} req={req} commit={commit} addOpen={addOpen} setAddOpen={setAddOpen} />
    </aside>
  );
}

/**
 * "＋ Add to schedule" — ALWAYS there when a room is open (the old version
 * vanished when no schedules existed yet, which read as "there's nowhere to
 * add a schedule"). Tap an existing schedule to add the room instantly, or
 * make a brand-new schedule right here — name, shift, color — and the room
 * lands on it in the same tap.
 */
function AddToScheduleBlock({ space, rules, schedules, cov, req, commit, addOpen, setAddOpen }: {
  space: ClassicSpace;
  rules: Rules;
  schedules: ClassicSchedule[];
  cov: { scheduleId: string; primary: boolean; tasks: string[] }[];
  req: string[];
  commit: (mut: (d: ClassicData) => void) => void;
  addOpen: boolean;
  setAddOpen: (v: boolean) => void;
}) {
  // floor-care schedules never take rooms from here (Max Floor Care's job)
  const available = schedules.filter((s) => !s.floorCareId && !cov.some((c) => c.scheduleId === s.id));
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState(() => ({ name: "", shift: "1st Shift", color: "" }));
  const nextColor = nextScheduleColor(schedules.map((s) => s.color));

  const addTo = (schedId: string) => {
    commit((d) => {
      const hasPrimary = coverageForSpace(d, space.id).some((c) => c.primary);
      const u = uncovered(d, rules, d.v7.spaces!.find((x) => x.id === space.id)!);
      // instant add: base clean if unclaimed, else the leftover tasks (never
      // floor-care ones) — and even with nothing left, the row appears so
      // tasks can be picked here
      const leftover = u.tasks.filter((t) => !isFloorCareTask(rules, t));
      setCoverage(d, space.id, schedId, !hasPrimary, hasPrimary ? leftover : req, true);
    });
    setAddOpen(false);
    setCreating(false);
  };

  return (
    <div className="pfield big">
      {!addOpen ? (
        <button className="pbtn primary wide" onClick={() => setAddOpen(true)}>＋ Add to schedule</button>
      ) : (
        <div className="addlist">
          {available.length > 0 && <span>Tap a schedule — it's added instantly, then pick its tasks above:</span>}
          {available.map((s) => (
            <button key={s.id} className="addrow" style={{ borderLeftColor: String(s.color) }}
              onClick={() => addTo(s.id)}>
              <i style={{ background: String(s.color) }} />
              <b>{schedName(s)}</b>
              <em>{s.shift} · {s.employee || "unassigned"}</em>
            </button>
          ))}
          {!creating ? (
            <button className="addrow newsched" onClick={() => { setDraft({ name: "", shift: "1st Shift", color: nextColor }); setCreating(true); }}>
              <i className="dashed" />
              <b>＋ Make a new schedule…</b>
            </button>
          ) : (
            <div className="newschedform">
              <input autoFocus placeholder="Schedule name (e.g. East Wing — Days)" value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <select value={draft.shift} onChange={(e) => setDraft({ ...draft, shift: e.target.value })}>
                <option>1st Shift</option><option>2nd Shift</option><option>3rd Shift</option>
              </select>
              <SchedColorPicker value={draft.color || nextColor} schedules={schedules}
                onPick={(c) => setDraft({ ...draft, color: c })} />
              <button className="pbtn primary" disabled={!draft.name.trim()} onClick={() => {
                let newId = "";
                commit((d) => {
                  const s = createSchedule(d, draft.name.trim(), draft.shift, "", draft.color || nextColor);
                  newId = s.id;
                  const hasPrimary = coverageForSpace(d, space.id).some((c) => c.primary);
                  const u = uncovered(d, rules, d.v7.spaces!.find((x) => x.id === space.id)!);
                  const leftover = u.tasks.filter((t) => !isFloorCareTask(rules, t));
                  setCoverage(d, space.id, s.id, !hasPrimary, hasPrimary ? leftover : req, true);
                });
                void newId;
                setAddOpen(false);
                setCreating(false);
              }}>Create schedule + add this room</button>
            </div>
          )}
          <button className="pbtn small" onClick={() => { setAddOpen(false); setCreating(false); }}>Cancel</button>
        </div>
      )}
      <small>First schedule gets General Clean automatically; extra schedules pick up remaining tasks (e.g. High Dusting for someone else). Rooms on two schedules show striped on the map.</small>
    </div>
  );
}

// ── Spaces tab sidebar: the room's OWN details + required tasks ─────────────

function SpaceSidebar({ space, rules, linked, deptOptions, onClose, onChange, onOpenEditor }: {
  space: ClassicSpace;
  rules: Rules;
  /** Max Notes entries linked to this room — shown with the room's own note, cleared in Max Notes */
  linked: { id: string; title?: string; body?: string }[];
  /** every department the account already uses — typing a new one creates it */
  deptOptions: string[];
  onClose: () => void;
  onChange: (patch: Partial<ClassicSpace>) => void;
  onOpenEditor: () => void;
}) {
  // edits BUFFER locally and commit on 💾 Save (Josh, 2026-09-25: "a save
  // button confirms it was finished"). Nothing is ever lost: switching rooms
  // or closing the sidebar saves any pending changes automatically — the
  // button exists for confirmation, not as a trap.
  // what has been changed in the panel and not saved yet is kept with the room (place.ts): if the
  // page starts over mid-edit, the panel opens again with those changes still in it, still unsaved
  const [draft, setDraft] = usePlace<Partial<ClassicSpace>>("roomDraft:" + space.id, {}, undefined, (d) => Object.keys(d).length === 0);
  const cur = { ...space, ...draft } as ClassicSpace;
  const dirty = Object.keys(draft).length > 0;
  const set = (patch: Partial<ClassicSpace>) => setDraft((prev) => ({ ...prev, ...patch }));
  const save = () => {
    if (Object.keys(draft).length) onChange(draft);
    setDraft({});
    placeForget("roomDraft:" + space.id);
  };
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const spaceIdRef = useRef(space.id);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  useEffect(() => () => {
    // unmount = room switched or sidebar closed — save what's pending
    if (Object.keys(draftRef.current).length) onChangeRef.current(draftRef.current);
    placeForget("roomDraft:" + spaceIdRef.current);
  }, []);

  const typeId = typeIdFromLabel(rules, cur.roomType ?? "");
  const carpet = isCarpet(cur.floorType);
  // the stored list (an editor shows what's really there), and the tasks
  // this type's General Clean already covers — those can't be extras
  const req = rawSpaceTasks(rules, cur);
  const included = includedTasksFor(rules, typeId);
  const autoTasks = autoTasksFor(rules, typeId, cur.floorType);
  const issues = spaceIncomplete(cur, rules);
  const offEvs = notCleaned(rules, cur);
  const noted = Boolean(String(cur.notes ?? "").trim()) || linked.length > 0;
  // ✕ Clear note takes it off the room at once (the red ! goes from the map and the list straight away)
  const clearNote = () => {
    setDraft((prev) => { const { notes: _gone, ...rest } = prev; return rest; });
    if (String(space.notes ?? "").trim()) onChange({ notes: "" });
  };

  return (
    <aside className="pro-side spaceside">
      <div className="pshead">
        <h2>{noted && <NoteBang />}{noted ? " " : ""}{cur.roomNumber || cur.roomName || "Room"}</h2>
        <button className="pbtn ghost" onClick={onClose}>✕</button>
      </div>
      {/* the one reason a room is red on this map — said in full, so nobody has to guess (2026-12-18) */}
      {issues.length > 0 && (
        <p className="warntext">
          ⚠ Red on the map until this is filled in: {issues.join(", ")}
          {issues.includes("room type") && String(cur.roomType ?? "").trim() === "Other" ? " — “Other” does not count as a room type; pick the real one" : ""}
          {issues.includes("square feet") && String(cur.squareFeet ?? "").trim() !== "" ? " — the square feet must be a number above 0" : ""}
        </p>
      )}
      {offEvs && <p className="pnote offevs">✓ Not cleaned by EVS — nothing more is needed for this room. Tick “Cleanable” below if it should be.</p>}
      <p className="pnote">
        {[cur.building, cur.floor].map((v) => String(v ?? "").trim()).filter(Boolean).join(" · ") || " "}
        {" "}<button className="plink" onClick={onOpenEditor}>open the full editor →</button>
      </p>

      {/* EVERYTHING THAT IS PICKED OR TYPED FOR A ROOM, TOGETHER AT THE TOP (Josh, 2026-12-15: "can we
          have the fixtures and all the information be together at the top instead of scrolling all the
          way down… I just want it to be easy for the iPad user"): two to a row, no helper text between */}
      <div className="roomfields">
        <label className="pfield">Room number
          <input value={String(cur.roomNumber ?? "")} placeholder="e.g. 4E-102"
            onChange={(e) => set({ roomNumber: e.target.value })} />
        </label>
        <label className="pfield">Room name
          <input value={String(cur.roomName ?? "")} placeholder="e.g. Patient Room"
            onChange={(e) => set({ roomName: e.target.value })} />
        </label>
        <label className="pfield wide">Room type
          <select value={typeId} onChange={(e) => {
            const rt = rules.roomTypes.find((x) => x.id === e.target.value);
            // changing the type refreshes its automatic tasks in the draft, so
            // the chips below update live before anything is saved
            set({ roomType: rt?.label ?? e.target.value, spaceTasks: autoTasksFor(rules, e.target.value, cur.floorType) });
          }}>
            <RoomTypeOptions rules={rules} withFrequency />
          </select>
        </label>
        <label className="pfield">Floor type
          <select value={cur.floorType || ""}
            onChange={(e) => {
              // swap the floor's automatic tasks, worked from the LATEST draft
              const floorType = e.target.value;
              setDraft((prev) => ({
                ...prev, floorType,
                spaceTasks: tasksAfterFloorChange(rules, { ...space, ...prev } as ClassicSpace, floorType)
              }));
            }}>
            <option value="">— unset: prices as hard floor —</option>
            {FLOOR_TYPES.map((f) => <option key={f}>{f}</option>)}
          </select>
        </label>
        <label className="pfield">Fixtures
          <FixtureSelect value={cur.fixtureCount} onChange={(n) => set({ fixtureCount: n ?? 0 })} />
        </label>
        <label className="pfield">Square feet
          <input type="number" min={0} value={Number(cur.squareFeet) || 0}
            onChange={(e) => set({ squareFeet: Number(e.target.value) || 0 })} />
        </label>
        <label className="pfield">Department
          <DeptSelect value={cur.department} options={deptOptions} onChange={(v) => set({ department: v })} />
        </label>
        {carpet && (
          <label className="pfield accent">Vacuum days/week
            <VacuumDaysSelect value={cur.vacuumDaysPerWeek} onChange={(n) => set({ vacuumDaysPerWeek: n })} />
          </label>
        )}
        <div className="pfield wide"><span>Priority</span>
          <div className="prio">
            {PRIORITIES.map((p) => (
              <button key={p} className={"priobtn " + p.toLowerCase() + (spacePriority(cur) === p ? " on" : "")}
                onClick={() => set({ priority: p })}>{PRIORITY_WORD[p]}</button>
            ))}
          </div>
        </div>
        <label className="pfield checkline wide">
          <input type="checkbox" checked={spaceCleanability(rules, cur) !== "Non-cleanable"}
            onChange={(e) => set({ cleanability: e.target.checked ? "Cleanable" : "Non-cleanable" })} />
          <span>Cleanable — counts toward EVS workload</span>
        </label>
      </div>

      {/* ! the room's note: a red ! on the map and in the Room List while there is one */}
      <NoteBox label="Note" value={String(cur.notes ?? "")} placeholder="keys, access, isolation, something to fix…"
        onChange={(v) => set({ notes: v })} onClear={clearNote} />
      {linked.map((n) => (
        <p key={n.id} className="noteread linked"><NoteBang /> {n.title || ""}{n.title && n.body ? " — " : ""}{n.body ?? ""} <em className="dim">(from Max Notes — cleared there)</em></p>
      ))}

      <div className="pfield"><span>Tasks this room needs {hasGeneralClean(rules, cur) ? "(General Clean is always included)" : "(this type has no General Clean — its tasks make up its time)"}</span>
        <div className="ptasks">
          {hasGeneralClean(rules, cur) && <span className="ptask locked">General Clean</span>}
          {rules.tasks.filter((t) => t.addable).map((t) => {
            const on = req.includes(t.id);
            const auto = autoTasks.includes(t.id);
            if (included.includes(t.id)) {
              // part of General Clean here: never an extra — flagged if listed
              return on ? (
                <button key={t.id} className="ptask warn"
                  onClick={() => set({ spaceTasks: req.filter((x) => x !== t.id) })}>
                  ⚠ {t.label} is in General Clean — tap to remove
                </button>
              ) : <span key={t.id} className="ptask incl">{t.label} ✓ in General Clean</span>;
            }
            return (
              <button key={t.id} className={"ptask" + (on ? " on" : "") + (t.floorCare ? " fc" : "")}
                onClick={() => set({ spaceTasks: on ? req.filter((x) => x !== t.id) : [...req, t.id] })}>
                {t.label}{taskRounds(t).length ? " ↻" : ""}{auto ? " •" : ""}
              </button>
            );
          })}
        </div>
        <small>• = automatic for this room type or floor type. ↻ = done on a round (start of shift, a set time or end of day) instead of with the room's clean. Who does each task is decided on the Map tab — different tasks can go to different schedules.</small>
      </div>

      {/* why these minutes (Josh, 2026-11-02): the engine's own lines, floor care told apart */}
      {(() => {
        const m = roomMinutes(rules, cur);
        const b = gcBreakdown(rules, cur);
        return (
          <div className="pfield whyminutes">
            <span>Why {m.cleaning} min</span>
            {/* a small room: the steps' own rates come to more than the ISSA time, so they share it */}
            {b.scaled && b.minutes > 0 && (
              <div className="whyline note"><span>General Clean — {b.fullText} · its steps below share that time</span></div>
            )}
            {m.lines.filter((l) => !l.floorCare).map((l, i) => (
              <div key={i} className="whyline"><span>{l.label}</span><b>{Math.round(l.minutes * 10) / 10} min</b></div>
            ))}
            {m.lines.some((l) => l.floorCare) && (
              <>
                <div className="whyline fc"><span>🧽 Floor care — Max Floor Care's time, not on EVS schedules (the map label counts it)</span><b>+{m.floorCare}</b></div>
                {m.lines.filter((l) => l.floorCare).map((l, i) => (
                  <div key={"fc" + i} className="whyline fc sub"><span>{l.label}</span><b>{Math.round(l.minutes * 10) / 10} min</b></div>
                ))}
              </>
            )}
          </div>
        );
      })()}

      {/* always in reach at the bottom of the panel — no scrolling down to save */}
      <div className="sidesave">
        <button className="pbtn primary wide" disabled={!dirty} onClick={save}>
          {dirty ? "💾 Save room" : "✓ Saved"}
        </button>
        <small className="pnote">Changes also save by themselves when you close this panel or switch rooms.</small>
      </div>

    </aside>
  );
}

// ── Schedules tab: the list view, bidirectional with the map ────────────────

function SchedulesTab({ data, rules, schedules, employees, commit, onOpenOnMap, onPrint, proprietary, onProprietary }: {
  data: ClassicData;
  rules: Rules;
  schedules: ClassicSchedule[];
  employees: ClassicData["v7"]["employees"] & {};
  commit: (mut: (d: ClassicData) => void, note?: string) => void;
  onOpenOnMap: (id: string) => void;
  onPrint: (id: string) => void;
  /** the proprietary details (times, priority, minutes) go out when this is on */
  proprietary: boolean;
  onProprietary: (on: boolean) => void;
}) {
  const [draft, setDraft] = useState({ name: "", shift: "1st Shift", employeeId: "", color: "" });
  const nextColor = nextScheduleColor(schedules.map((s) => s.color));
  // the color picker that is open: a schedule's id, "new" for the one being made, or none
  const [pickFor, setPickFor] = useState<string | null>(null);

  // EACH SCHEDULE IS A SHORT ROW UNTIL IT IS OPENED, AND THE LIST CAN BE NARROWED (Josh, 2026-12-17:
  // "I have to look at all these schedules at once and I have to scroll for like ever"). The
  // filter, the sort and which rows are open are remembered, like the rest of where you were.
  const [saved, setFilter] = usePlace<SchedFilter>("schedFilter", {});
  const [openIds, setOpenIds] = usePlace<string[]>("schedOpen", [], (v) => Array.isArray(v));
  const infos = useMemo(() => new Map(schedules.map((s) => [s.id, schedInfo(data, rules, s)])), [data, rules, schedules]);
  const choices = useMemo(() => schedFilterChoices(schedules, infos, saved.building), [schedules, infos, saved.building]);
  // a choice whose shift, building or floor is gone (the schedule was deleted, the room moved) no longer narrows anything
  const filter: SchedFilter = {
    ...saved,
    shift: saved.shift && choices.shifts.includes(saved.shift) ? saved.shift : "",
    building: saved.building && choices.buildings.includes(saved.building) ? saved.building : "",
    kind: saved.kind && choices.kinds.includes(saved.kind) ? saved.kind : ""
  };
  filter.floor = saved.floor && choices.floors.includes(saved.floor) ? saved.floor : "";
  const q = useDeferredValue(filter.q ?? "");
  const shown = useMemo(() => listSchedules(schedules, infos, { ...filter, q }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [schedules, infos, q, filter.shift, filter.building, filter.floor, filter.kind, filter.show, filter.sort]);
  const narrowed = filterOn(filter);
  const openSet = new Set(openIds);
  // a schedule listed alone is shown open — the only one there is, or the one a search was looking for
  const isOpen = (id: string) => openSet.has(id) || shown.length === 1;
  const toggle = (id: string) => setOpenIds(openSet.has(id) ? openIds.filter((x) => x !== id) : [...openIds, id]);
  const anyOpen = shown.some((s) => openSet.has(s.id));
  const allOpen = shown.every((s) => openSet.has(s.id));
  const patch = (p: Partial<SchedFilter>) => setFilter({ ...saved, ...p });
  const shared = sharedColorSchedules(schedules);

  // Client template exports: every named template uploaded in Admin
  // Settings → Exporting is a button here; with none saved, the bundled
  // client template stands in (clientSchedule.ts owns the mechanics)
  const templates = loadTemplates(data);
  const exportInput = (s: ClassicSchedule, members: ClassicSpace[]): ClientExportInput => {
    const bs = (rules.breakSchedules ?? []).find((b) => b.id === s.breakScheduleId);
    const orgName = String(((data.v7.settings ?? {}) as Record<string, unknown>).orgName ?? "").trim();
    return {
      scheduleName: schedName(s),
      // no product name on a client's sheet (Josh, 2026-11-02): with no organization name saved, the
      // template's own text stands
      orgName,
      days: s.days,
      hoursStart: s.hoursStart,
      hoursEnd: s.hoursEnd,
      windows: bs?.windows ?? [],
      assignments: members.map((sp) =>
        [String(sp.roomNumber ?? ""), String(sp.roomName ?? "").trim() || String(sp.roomType ?? "")]
          .filter(Boolean).join(" — "))
    };
  };
  // The client schedule export (Josh, 2026-11-02): a plain Excel sheet — the rooms in cleaning order,
  // a day at a time when the schedule's days are picked (Monday's list, then Tuesday's…, 2026-12-17),
  // with room number, name, type, the cleaning tasks, priority, schedule, shift, hours, unit and
  // building. The estimated minutes stay unreported ("—") unless the proprietary switch above is on.
  const exportClient = async (s: ClassicSchedule) => {
    try {
      const XLSX = await loadSheetJs();
      const rows = clientScheduleRows(data, rules, s, { includeMinutes: proprietary });
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = rows[0].map((_, i) => ({ wch: Math.min(60, Math.max(8, ...rows.map((r) => String(r[i] ?? "").length)) + 2) }));
      XLSX.utils.book_append_sheet(wb, ws, "Schedule");
      const name = `${schedName(s)} — client schedule.xlsx`.replace(/[\\/?*[\]:]/g, " ");
      XLSX.writeFile(wb, name);
    } catch (e) {
      alert("The client schedule export hit a snag: " + (e as Error).message);
    }
  };
  // the older path: the bundled sample template, filled in (kept for accounts that used it)
  const exportSampleTemplate = (s: ClassicSchedule, members: ClassicSpace[]) => {
    downloadClientSchedule(exportInput(s, members))
      .catch((e) => alert("The sample template export hit a snag: " + (e as Error).message));
  };
  const exportViaTemplate = (t: ClientTemplate, s: ClassicSchedule, members: ClassicSpace[]) => {
    downloadTemplateExport(b64ToBytes(t.dataB64), t.map, exportInput(s, members), t.label)
      .then((leftOver) => {
        if (leftOver.length) {
          alert(`"${t.label}" holds ${t.map.assignmentCells.length} assignment rows — these didn't fit:\n` +
            leftOver.join("\n"));
        }
      })
      .catch((e) => alert(`The "${t.label}" export hit a snag: ` + (e as Error).message));
  };

  return (
    <div className="pro-list">
      <div className="prule add big">
        <input placeholder="New schedule name (e.g. East Wing — Daily)" value={draft.name}
          onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <select value={draft.shift} onChange={(e) => setDraft({ ...draft, shift: e.target.value })}>
          <option>1st Shift</option><option>2nd Shift</option><option>3rd Shift</option>
        </select>
        <select value={draft.employeeId} onChange={(e) => setDraft({ ...draft, employeeId: e.target.value })}
          title="Optional — you can hand the schedule to a worker any time">
          <option value="">Worker — add later (optional)</option>
          {(employees ?? []).map((e) => <option key={e.id} value={e.id}>{String(e.displayName ?? "")}</option>)}
        </select>
        <button className="pbtn small colorbtn" aria-expanded={pickFor === "new"}
          aria-label="Pick the new schedule's color — how it shows on the map"
          onClick={() => setPickFor(pickFor === "new" ? null : "new")}>
          <i className="colordot" style={{ background: draft.color || nextColor }} /> Color
        </button>
        <button className="pbtn primary" disabled={!draft.name.trim()} onClick={() => {
          commit((d) => { createSchedule(d, draft.name.trim(), draft.shift, draft.employeeId, draft.color || nextColor); });
          setDraft({ name: "", shift: "1st Shift", employeeId: "", color: "" });
          setPickFor(null);
        }}>Create schedule</button>
      </div>
      {pickFor === "new" && (
        <SchedColorPicker value={draft.color || nextColor} schedules={schedules}
          onPick={(c) => { setDraft({ ...draft, color: c }); setPickFor(null); }} />
      )}

      {/* Josh, 2026-11-02: "a check box that allows proprietary timing information to be exported; if it's
          not checked, it won't be — we don't change everything, we just give the option" */}
      <label className="checkline exportopt"
        title="Off: the printed sheet shows no clock times or minutes, and the client export's Est. Minutes column reads —. On: all of it goes out.">
        <input type="checkbox" checked={proprietary} onChange={(e) => onProprietary(e.target.checked)} />
        <span>Include proprietary details when printing or exporting — times, estimated minutes</span>
        <small>{proprietary ? "on — the printed sheet and the client export carry them" : "off — kept back until a contract is signed"}</small>
      </label>

      {schedules.length > 0 && (
        <div className="schedfilter">
          <input type="search" className="schedsearch" aria-label="Find a schedule"
            placeholder="Find a schedule — its name, worker, or a room it has"
            value={filter.q ?? ""} onChange={(e) => patch({ q: e.target.value })} />
          {choices.shifts.length > 1 && (
            <label className="psel"><span>Shift</span>
              <select value={filter.shift} onChange={(e) => patch({ shift: e.target.value })}>
                <option value="">All shifts</option>
                {choices.shifts.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          )}
          {choices.buildings.length > 1 && (
            <label className="psel"><span>Building</span>
              <select value={filter.building} onChange={(e) => patch({ building: e.target.value, floor: "" })}>
                <option value="">All buildings</option>
                {choices.buildings.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          )}
          {(filter.building || choices.buildings.length <= 1) && choices.floors.length > 1 && (
            <label className="psel"><span>Floor</span>
              <select value={filter.floor} onChange={(e) => patch({ floor: e.target.value })}>
                <option value="">All floors</option>
                {choices.floors.map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          )}
          {choices.kinds.length > 1 && (
            <label className="psel"><span>Kind</span>
              <select value={filter.kind} onChange={(e) => patch({ kind: e.target.value as SchedKind | "" })}>
                <option value="">All kinds</option>
                {SCHED_KINDS.filter((k) => choices.kinds.includes(k.id)).map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            </label>
          )}
          <label className="psel"><span>Show</span>
            <select value={filter.show ?? ""} onChange={(e) => patch({ show: e.target.value as SchedShow })}>
              {SCHED_SHOWS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <label className="psel"><span>Sort by</span>
            <select value={filter.sort ?? "num"} onChange={(e) => patch({ sort: e.target.value as SchedSort })}>
              {SCHED_SORTS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
          <span className="schedcount">
            {narrowed ? `Showing ${shown.length} of ${schedules.length}` : `${schedules.length} schedule${schedules.length === 1 ? "" : "s"}`}
          </span>
          {narrowed && <button className="pbtn small" onClick={() => setFilter({ sort: saved.sort })}>Clear filters</button>}
          {shown.length > 1 && !allOpen && (
            <button className="pbtn small" onClick={() => setOpenIds([...new Set([...openIds, ...shown.map((s) => s.id)])])}>Open all</button>
          )}
          {shown.length > 1 && anyOpen && <button className="pbtn small" onClick={() => setOpenIds([])}>Close all</button>}
        </div>
      )}

      {shared.length > 0 && (
        <p className="schednotice">
          🎨 {shared.length === 1 ? "1 schedule has" : `${shared.length} schedules have`} the same color as another schedule.{" "}
          <button className="pbtn small" onClick={() => {
            if (!confirm(`Give ${shared.length === 1 ? "that schedule" : `those ${shared.length} schedules`} a color of ${shared.length === 1 ? "its" : "their"} own?\n\nOnly the color changes. Schedules that already have their own color keep it.`)) return;
            commit((d) => { spreadScheduleColors(d.v7.schedules ?? []); }, "Schedules that shared a color given a color of their own");
          }}>Give each its own color</button>
        </p>
      )}

      {schedules.length > 0 && !shown.length && (
        <p className="pnote schednone">
          No schedule matches. <button className="plink" onClick={() => setFilter({ sort: saved.sort })}>Clear filters</button>
        </p>
      )}

      {shown.map((s) => {
        const info = infos.get(s.id)!;
        const open = isOpen(s.id);
        // planned by day: the fullest day is the one that has to fit the shift
        const week = open ? planDays(data, rules, s) : null;
        const mins = info.minutes;
        // room work fits in the shift less every break; the bar is the PAID clock — rooms + paid
        // breaks, out of the paid hours (the unpaid lunch is in neither: schedList.paidClock)
        const cap = scheduleCapacity(data, rules, s);
        const target = cap.workMinutes;
        const members = info.members;
        const ns = open ? data.nonSpace.filter((t) => t.scheduleId === s.id) : [];
        // a search that found this schedule by a room it holds says which room
        const hits = q.trim() && !q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => info.head.includes(w)) ? roomsMatching(info, q) : [];
        return (
          <div key={s.id} className={"schedcard" + (open ? " open" : "")} style={{ borderLeftColor: String(s.color) }}>
            <div className="schedhead" role="button" tabIndex={0} aria-expanded={open}
              aria-label={`${schedName(s)} — ${open ? "close" : "open"}`}
              onClick={() => toggle(s.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(s.id); } }}>
              <button className="colordot big" style={{ background: String(s.color) }}
                aria-label="Change this schedule's color" aria-expanded={pickFor === s.id}
                onClick={(e) => { e.stopPropagation(); setPickFor(pickFor === s.id ? null : s.id); }} />
              {String(s.notes ?? "").trim() && <NoteBang label="This schedule has a note" />}
              <span className="schedtitle">
                <b>{schedName(s)}</b>
                <small>
                  {s.shift} · {s.employee || "unassigned"} · {members.length} room{members.length === 1 ? "" : "s"}
                  {info.where ? ` · ${info.where}` : ""}
                </small>
              </span>
              <em className={mins > target ? "over" : ""}>
                {info.busyDay !== null ? `fullest day ${DAY_SHORT[info.busyDay]} · ` : ""}{mins}m of {target}m
              </em>
              <HoursBar {...paidClock(mins, cap)} />
              <i className="schedchev" aria-hidden="true">{open ? "▾" : "▸"}</i>
            </div>
            {hits.length > 0 && (
              <p className="schedhit">
                has {hits.slice(0, 4).map((sp) => [sp.roomNumber, sp.roomName].filter(Boolean).join(" ")).join(" · ")}
                {hits.length > 4 ? ` · and ${hits.length - 4} more` : ""}
              </p>
            )}
            {pickFor === s.id && (
              <SchedColorPicker value={String(s.color ?? "")} schedules={schedules.filter((x) => x.id !== s.id)}
                onPick={(c) => {
                  commit((d) => {
                    const t = (d.v7.schedules ?? []).find((x) => x.id === s.id);
                    if (t) t.color = c;
                  });
                  setPickFor(null);
                }} />
            )}
            {open && (<>
            <div className="schedacts">
              <button className="pbtn small primary" onClick={() => onPrint(s.id)}>🖨 Print schedule</button>
              <button className="pbtn small"
                onClick={() => { void exportClient(s); }}>⬇ Client schedule export</button>
              {templates.length ? templates.map((t) => (
                <button key={t.id} className="pbtn small"
                  onClick={() => exportViaTemplate(t, s, members)}>⬇ {t.label}</button>
              )) : (
                <button className="pbtn small ghost"
                  onClick={() => exportSampleTemplate(s, members)}>⬇ Fill sample template</button>
              )}
              {s.floorCareId ? (
                <a className="pbtn small" href={"./maps.html#floorcare?fc=" + s.floorCareId}>Edit in Floor Care</a>
              ) : s.sanitationId ? (
                <a className="pbtn small" href={"./maps.html#sanitation?sr=" + s.sanitationId}>Edit in Max Sanitation</a>
              ) : s.policingId ? (
                <a className="pbtn small" href={"./maps.html#policing?pr=" + s.policingId}>Edit in Max Policing</a>
              ) : (
                <button className="pbtn small" onClick={() => onOpenOnMap(s.id)}>🗺 Edit on map</button>
              )}
              <button className="pbtn small danger" onClick={() => {
                if (confirm(`Delete schedule "${s.name}"? Rooms stay, just unscheduled.`)) {
                  commit((d) => deleteSchedule(d, s.id));
                }
              }}>✕</button>
            </div>
            <p className="pnote schedcap">
              {`${cap.shiftMinutes} min shift − ${cap.paidBreakMinutes + cap.unpaidBreakMinutes} min breaks`
                + (cap.unpaidBreakMinutes ? ` (${cap.unpaidBreakMinutes} unpaid — still inside the shift)` : "")
                + ` = ${target} min for rooms. The hours on the row are the paid time: rooms`
                + (cap.paidBreakMinutes ? ` + ${cap.paidBreakMinutes} min of paid breaks` : "")
                + `, out of ${Number((cap.paidMinutes / 60).toFixed(1))} paid hours`
                + (cap.unpaidBreakMinutes ? " — unpaid breaks are not counted." : ".")}
            </p>
            {!s.projectNoteId && <ScheduleDays sched={s} data={data} rules={rules} commit={commit} />}
            <BreakRow sched={s} rules={rules} commit={commit} />
            <ClientRow sched={s} rules={rules} commit={commit} />
            <SchedNote sched={s} commit={commit} />
            <div className="schedrooms">
              {members.length > 1 && (
                <p className="pnote" style={{ margin: "0 0 4px" }}>
                  Cleaned in this order — the order rooms were tapped. Use ↑ ↓ to fix a mis-tap.
                </p>
              )}
              {members.map((sp, i) => {
                // a Sanitation/Policing route carries its own per-stop
                // minutes and never has cleaning coverage — rendering it
                // through coverage crashed this whole page (2026-09-01 fix)
                const routeStops = s.routeOnly
                  ? ((s.routeStopMinutes as Record<string, number> | undefined) ?? {})
                  : null;
                const c = coverageForSpace(data, sp.id).find((x) => x.scheduleId === s.id);
                if (!c && !routeStops) return null;
                // a task on a round is done on the round's own visit (listed below), not here
                const split = c ? splitRounds(rules, c.tasks) : { now: [], later: [] };
                // planned by day: say which days, where that is not every day the schedule runs
                const dayPlan = week && !week.fixed ? week : null;
                const roomDays = dayPlan ? dayPlan.daysOf(sp.id) : [];
                const taskWords = (t: string) => {
                  const label = rules.tasks.find((x) => x.id === t)?.label ?? t;
                  const on = dayPlan ? dayPlan.daysOf(sp.id, t) : roomDays;
                  return dayPlan && on.length !== roomDays.length ? `${label} (${daysWords(on)})` : label;
                };
                return (
                  <div key={sp.id} className="schedroom">
                    <span className="ordnum">{i + 1}</span>
                    <b>{sp.roomNumber}</b>
                    <span>{routeStops
                      ? (s.sanitationId ? "Collection stop" : "Porter pass")
                      : [c!.primary && hasGeneralClean(rules, sp) ? "General Clean" : "", ...split.now.map(taskWords)].filter(Boolean).join(" + ")
                        || (split.later.length ? "rounds only — see below" : "no tasks picked yet")}
                      {dayPlan && roomDays.length !== dayPlan.days.length && <i className="roomdays"> · {daysWords(roomDays)}</i>}</span>
                    <em>{routeStops ? Math.round(Number(routeStops[sp.id]) || 0) : coverageMinutes(rules, sp, { ...c!, tasks: split.now })}m</em>
                    {!routeStops && (
                      <span className="ordmove">
                        <button disabled={i === 0} title="Move earlier"
                          onClick={() => commit((d) => moveInSchedule(d, s.id, sp.id, -1))}>↑</button>
                        <button disabled={i === members.length - 1} title="Move later"
                          onClick={() => commit((d) => moveInSchedule(d, s.id, sp.id, 1))}>↓</button>
                      </span>
                    )}
                  </div>
                );
              })}
              {!s.routeOnly && (() => {
                // ↻ the rounds: every visit each round makes, with the times the printed sheet gives them
                const rounds = buildScheduleDoc(data, rules, s).rounds;
                if (!rounds.length) return null;
                return rounds.map((rd) => (
                  <div className="schedround" key={"round-" + rd.key}>
                    <p className="pnote">
                      {week && !week.fixed && rd.rows.some((r) => (r.taskIds ?? []).some((t) => week.daysOf(r.spaceId, t).length !== week.days.length)) && (
                        <i className="roomdays">Not every stop is on every day — each day's sheet has its own. </i>
                      )}
                      ↻ <b>{rd.label}</b> · {rd.startTime} – {rd.endTime} · {rd.minutes} min —{" "}
                      {rd.offHours
                        ? "this time is outside the schedule's shift hours, so the round is done straight after the rooms. Change the time in Scope → Space tasks, or the shift on this schedule."
                        : rd.at === "start" ? "through these rooms before the cleaning starts."
                        : rd.at === "end" ? "back through these rooms after all the rooms are done, timed to finish as the shift ends."
                        : rd.lateBy
                          ? `set for ${rd.setFor}. The stop before it runs ${rd.lateBy} min past that, so the round starts at ${rd.startTime} — a room is always finished first, never cut short. Then the run carries on.`
                          : "the room-by-room run stops for it at this time, then carries on."}
                    </p>
                    {rd.rows.map((r) => (
                      <div key={"round-" + rd.key + "-" + r.spaceId} className="schedroom round">
                        <span className="ordnum">↻</span>
                        <b>{r.roomNumber}</b>
                        <span>{r.tasks.join(" + ")}</span>
                        <em>{r.minutes}m</em>
                      </div>
                    ))}
                  </div>
                ));
              })()}
              {ns.map((t) => {
                const counted = Number(t.count) > 0 && Number(t.minutesPer) > 0;
                return (
                  <div key={t.id} className="schedroom nonspace">
                    <b>◇ {t.name}</b>
                    {counted ? (
                      <span>
                        <input className="nscount" type="number" min={1} value={Number(t.count)}
                          onChange={(e) => {
                            const c = Math.max(1, Number(e.target.value) || 1);
                            commit((d) => {
                              const row = d.nonSpace.find((x) => x.id === t.id);
                              if (!row) return;
                              row.count = c;
                              row.hours = Math.round((c * (row.minutesPer ?? 0)) / 60 * 100) / 100;
                            });
                          }} />
                        × {t.minutesPer}m each (qualifiers included)
                      </span>
                    ) : (
                      <span>non-space task{t.roomIds.length ? ` · ${t.roomIds.length} linked rooms` : ""}</span>
                    )}
                    <em>{Math.round(nonSpaceTaskMinutes(t))}m</em>
                    <button className="pbtn small ghost" title="Take this off the schedule"
                      onClick={() => commit((d) => { d.nonSpace = d.nonSpace.filter((x) => x.id !== t.id); })}>✕</button>
                  </div>
                );
              })}
              {!s.floorCareId && rules.nonSpaceDefs.length > 0 && (
                <div className="schedroom nonspace add">
                  <select value="" onChange={(e) => {
                    const def = rules.nonSpaceDefs.find((x) => x.id === e.target.value);
                    if (!def) return;
                    const per = nonSpaceOccurrenceMinutes(rules, def);
                    commit((d) => d.nonSpace.push({
                      id: uid("nst"), name: def.label, defId: def.id, count: 1, minutesPer: per,
                      hours: Math.round(per / 60 * 100) / 100, scheduleId: s.id, roomIds: []
                    }));
                  }}>
                    <option value="">＋ Add non-space task (discharges…)</option>
                    {rules.nonSpaceDefs.map((def) => (
                      <option key={def.id} value={def.id}>
                        {def.label} · {nonSpaceOccurrenceMinutes(rules, def)}m each
                      </option>
                    ))}
                  </select>
                  <span className="pnote">then set how many — the time multiplies out, qualifiers included</span>
                </div>
              )}
              {!members.length && !ns.length && <p className="pnote">Empty — click "Edit on map" and tap rooms to add them.</p>}
            </div>
            </>)}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Pick a schedule's color (Josh, 2026-12-17: "way more color options"): the 32 palette colors — a
 * dot on the ones another schedule already has, so a free one is plain to see — or any other
 * color from the device's own color picker. `schedules` are the OTHER schedules.
 */
function SchedColorPicker({ value, schedules, onPick }: {
  value: string;
  schedules: ClassicSchedule[];
  onPick: (color: string) => void;
}) {
  const cur = String(value ?? "").trim().toLowerCase();
  const [own, setOwn] = useState(isHexColor(cur) ? cur : SCHED_COLORS[0]);
  const takenBy = (c: string) => schedules.filter((x) => String(x.color ?? "").trim().toLowerCase() === c)
    .map((x) => schedName(x));
  const anyTaken = SCHED_COLORS.some((c) => takenBy(c).length);
  return (
    <div className="colorpick" onClick={(e) => e.stopPropagation()}>
      <div className="colorgrid">
        {SCHED_COLORS.map((c, i) => {
          const by = takenBy(c);
          return (
            <button key={c} className={"colorsw" + (c === cur ? " on" : "") + (by.length ? " used" : "")} style={{ background: c }}
              aria-label={`Color ${i + 1}${c === cur ? ", picked" : ""}${by.length ? `, already used by ${by.join(", ")}` : ", free"}`}
              onClick={() => onPick(c)}>{by.length ? "●" : ""}</button>
          );
        })}
      </div>
      <div className="colorany">
        <label>Any other color
          <input type="color" value={own} aria-label="Any other color" onChange={(e) => setOwn(e.target.value.toLowerCase())} />
        </label>
        <button className="pbtn small" onClick={() => onPick(own)}>
          <i className="colordot" style={{ background: own }} /> Use this color
        </button>
        {anyTaken && <small>● = another schedule already has that color</small>}
      </div>
    </div>
  );
}

// ── Rooms tab: schedule from a list, not just the map ───────────────────────
// Josh's ask (2026-08-28): "I want to be able to schedule both ways." Every
// room in one table — what it needs, who has it — with the same instant
// add-to-schedule as the map sidebar.

function RoomsScheduleTab({ data, rules, schedules, commit, onNewSchedule }: {
  data: ClassicData;
  rules: Rules;
  schedules: ClassicSchedule[];
  commit: (mut: (d: ClassicData) => void) => void;
  onNewSchedule: () => void;
}) {
  const spaces = data.v7.spaces ?? [];
  // still there after the page starts over (place.ts)
  const [q, setQ] = usePlace<string>("roomsTabSearch", "");
  const [fB, setFB] = usePlace<string>("roomsTabBuilding", "");
  const [fF, setFF] = usePlace<string>("roomsTabFloor", "");
  const [onlyUnscheduled, setOnlyUnscheduled] = usePlace<boolean>("roomsTabUnscheduled", false);

  const opts = (get: (sp: ClassicSpace) => unknown, pred?: (sp: ClassicSpace) => boolean) =>
    [...new Set(spaces.filter(pred ?? (() => true)).map((sp) => String(get(sp) ?? "").trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const rows = spaces.filter((sp) => {
    if (fB && String(sp.building ?? "").trim() !== fB) return false;
    if (fF && String(sp.floor ?? "").trim() !== fF) return false;
    if (onlyUnscheduled && !uncovered(data, rules, sp).baseUncovered) return false;
    if (q && !`${sp.roomNumber} ${sp.roomName} ${sp.department}`.toLowerCase().includes(q.toLowerCase())) return false;
    return true;
  });

  const addTo = (sp: ClassicSpace, schedId: string) => commit((d) => {
    const hasPrimary = coverageForSpace(d, sp.id).some((c) => c.primary);
    const u = uncovered(d, rules, d.v7.spaces!.find((x) => x.id === sp.id)!);
    // floor-care tasks never board a cleaning schedule — Max Floor Care's job
    const leftover = u.tasks.filter((t) => !isFloorCareTask(rules, t));
    setCoverage(d, sp.id, schedId, !hasPrimary,
      hasPrimary ? leftover : splitRequiredTasks(rules, sp).cleaning, true);
  });

  return (
    <div className="pro-list spaces">
      <div className="pro-filters wrap">
        <label className="psel"><span>Building</span>
          <select value={fB} onChange={(e) => setFB(e.target.value)}>
            <option value="">All</option>
            {opts((s) => s.building).map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="psel"><span>Floor</span>
          <select value={fF} onChange={(e) => setFF(e.target.value)}>
            <option value="">All</option>
            {opts((s) => s.floor, (s) => !fB || String(s.building ?? "").trim() === fB).map((b) => <option key={b}>{b}</option>)}
          </select>
        </label>
        <label className="checkline psel">
          <input type="checkbox" checked={onlyUnscheduled} onChange={(e) => setOnlyUnscheduled(e.target.checked)} />
          <span>Only rooms nobody cleans yet</span>
        </label>
        <span className="grow" />
        <button className="pbtn small" onClick={onNewSchedule}>＋ New schedule…</button>
      </div>
      <input className="wi-search wide" placeholder="🔎 Search rooms — number, name or department…"
        value={q} onChange={(e) => setQ(e.target.value)} />
      <p className="pnote counts">{rows.length} of {spaces.length} rooms{schedules.length === 0 ? " — make your first schedule with ＋ New schedule…" : ""}</p>
      <div className="wi-tablewrap">
        <table className="wi-table rooms">
          <thead><tr>
            <th>Room</th><th>Name</th><th>Department</th><th>Needs</th><th>On schedules</th><th>Add</th>
          </tr></thead>
          <tbody>
            {rows.map((sp) => {
              const cov = coverageForSpace(data, sp.id);
              const un = uncovered(data, rules, sp);
              const { cleaning: req, floorCare: fcReq } = splitRequiredTasks(rules, sp);
              const available = schedules.filter((s) => !s.floorCareId && !cov.some((c) => c.scheduleId === s.id));
              return (
                <tr key={sp.id} className={un.baseUncovered ? "warn" : ""}>
                  <td><b>{String(sp.roomNumber ?? "") || "—"}</b></td>
                  <td>{String(sp.roomName ?? "")}</td>
                  <td>{String(sp.department ?? "")}</td>
                  <td className="needcell">
                    {!cov.length && notCleaned(rules, sp)
                      ? <span className="ptask sm incl">Not cleaned by EVS</span>
                      : hasGeneralClean(rules, sp)
                        ? <span className={"ptask sm" + (un.baseUncovered ? " warn" : " on")}>General Clean{un.baseUncovered ? " ⚠" : ""}</span>
                        : <span className="ptask sm incl">No General Clean — tasks only</span>}
                    {req.map((t) => {
                      const covd = cov.some((c) => c.tasks.includes(t));
                      return <span key={t} className={"ptask sm" + (covd ? " on" : " warn")}>
                        {rules.tasks.find((x) => x.id === t)?.label ?? t}{covd ? "" : " ⚠"}
                      </span>;
                    })}
                    {fcReq.map((t) => {
                      const covd = cov.some((c) => c.tasks.includes(t));
                      return <span key={t} className={"ptask sm fc" + (covd ? " on" : " warn")}
                        title="Floor-care work — scheduled in Max Floor Care only">
                        {rules.tasks.find((x) => x.id === t)?.label ?? t}{covd ? "" : " ⚠"}
                      </span>;
                    })}
                  </td>
                  <td className="covcell">
                    {cov.length === 0 && <em className="dim">nobody yet</em>}
                    {cov.map((c) => {
                      const s = schedules.find((x) => x.id === c.scheduleId);
                      if (!s) return null;
                      return (
                        <span key={c.scheduleId} className="covchip" style={{ borderColor: String(s.color) }}>
                          <i style={{ background: String(s.color) }} />
                          {schedName(s)}
                          <button title="Take this room off the schedule"
                            onClick={() => commit((d) => setCoverage(d, sp.id, c.scheduleId, false, []))}>✕</button>
                        </span>
                      );
                    })}
                  </td>
                  <td>
                    {available.length > 0 && (
                      <select value="" onChange={(e) => { if (e.target.value) addTo(sp, e.target.value); }}>
                        <option value="">＋ Add to…</option>
                        {available.map((s) => <option key={s.id} value={s.id}>{schedName(s)} ({s.shift})</option>)}
                      </select>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={6}><p className="pnote">No rooms match.</p></td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Per-schedule break control. The account's breaks are the starting point;
 * this is where one crew's lunch moves without disturbing anyone else's.
 */
/**
 * WHEN a space task happens (Scope → Space tasks). Nothing picked = with the room's own clean.
 * Pick rounds and the task becomes its own visit on each one: at the start of the shift, at a set
 * time, at the end of the day (Josh, 2026-12-15: "multiple options where we can add in a specific
 * time or at the beginning or end of shift"). No hover text anywhere — the line underneath says it.
 */
function RoundsPicker({ name, rounds, onChange, stepOf }: {
  name: string; rounds: TaskRound[]; onChange: (next: TaskRound[]) => void;
  /** room types whose General Clean already has this task as a step — there it is not put on a round */
  stepOf?: string[];
}) {
  const [time, setTime] = useState("");
  const has = (at: "start" | "end") => rounds.some((r) => r.at === at);
  const toggle = (at: "start" | "end") => onChange(has(at) ? rounds.filter((r) => r.at !== at) : [...rounds, { at }]);
  const times = rounds.filter((r) => r.at === "time");
  return (
    <span className="proundpick">
      <span className="proundlab">↻ Rounds</span>
      <button type="button" className={"ptask sm" + (has("start") ? " on" : "")} aria-pressed={has("start")}
        aria-label={`${name}: start-of-shift round`} onClick={() => toggle("start")}>
        Start of shift
      </button>
      {times.map((r) => (
        <span key={roundKey(r)} className="ptask sm on proundtime">
          {roundShort(r)}
          <button type="button" aria-label={`Take the ${roundShort(r)} round off ${name}`}
            onClick={() => onChange(rounds.filter((x) => roundKey(x) !== roundKey(r)))}>✕</button>
        </span>
      ))}
      <button type="button" className={"ptask sm" + (has("end") ? " on" : "")} aria-pressed={has("end")}
        aria-label={`${name}: end-of-day round`} onClick={() => toggle("end")}>
        End of day
      </button>
      <span className="proundadd">
        <input type="time" value={time} aria-label={`A set time for a ${name} round`}
          onChange={(e) => setTime(e.target.value)} />
        <button type="button" className="pbtn small" disabled={!time}
          onClick={() => { onChange([...rounds, { at: "time", time }]); setTime(""); }}>＋ Add a time</button>
      </span>
      <span className="proundsay">
        {rounds.length
          ? `↻ Done on ${rounds.length === 1 ? "a round" : `${rounds.length} rounds a day`} — ${rounds.map(roundShort).join(" · ")} — ${rounds.length === 1 ? "its own visit" : "each one its own visit"}, apart from the room's clean, and its minutes count ${rounds.length === 1 ? "there" : "every time"}. A round at a set time goes into the schedule at that time, ahead of the rooms still waiting.`
          : "Done with the room's own clean. Pick a round to make it its own visit instead — at the start of the shift, at a set time, or at the end of the day. More than one is fine."}
      </span>
      {rounds.length > 0 && (stepOf?.length ?? 0) > 0 && (
        <span className="proundsay warn">
          ⚠ {name} is also a step of the General Clean for {stepOf!.length === 1 ? "1 room type" : `${stepOf!.length} room types`} ({stepOf!.slice(0, 4).join(", ")}{stepOf!.length > 4 ? ` and ${stepOf!.length - 4} more` : ""}).
          In those rooms it stays part of the clean and is not put on a round. For a round there, create a task of its own
          below — "Initial trash pull", "Refresh" — and put that one on the round.
        </span>
      )}
    </span>
  );
}

/**
 * ! A note on the whole schedule (Josh, 2026-12-15: "on the entire schedule, write a note on maybe
 * things that need to change, and then the ability to clear that"). Ours to read — it is not printed
 * on the worker's sheet and not in the client export. Saved with Save note; ✕ Clear note takes it off.
 */
function SchedNote({ sched, commit }: {
  sched: ClassicSchedule;
  commit: (mut: (d: ClassicData) => void, note?: string) => void;
}) {
  const saved = String(sched.notes ?? "").trim();
  const [text, setText] = useState(saved);
  const [open, setOpen] = useState(false);
  // another tablet changed it, or it was cleared: show what is saved now
  useEffect(() => { setText(saved); }, [saved]);
  const name = schedName(sched);
  const write = (v: string) => commit((d) => setScheduleNote(d, String(sched.id), v),
    v.trim() ? `Wrote a note on schedule ${name}` : `Cleared the note on schedule ${name}`);
  if (!saved && !open) {
    return (
      <div className="schednote">
        <button className="pbtn small" onClick={() => setOpen(true)}>📝 Add a note to this schedule</button>
      </div>
    );
  }
  return (
    <div className="schednote">
      <NoteBox label="Schedule note" value={text} rows={2}
        placeholder="things that need to change on this schedule…"
        hint="For us only — it is not printed on the schedule sheet or put in the client export."
        onChange={setText}
        onClear={() => { setText(""); setOpen(false); if (saved) write(""); }} />
      <span className="noteacts">
        <button className="pbtn small primary" disabled={text.trim() === saved} onClick={() => write(text)}>
          {text.trim() === saved && saved ? "✓ Saved" : "Save note"}
        </button>
        {!saved && <button className="pbtn small" onClick={() => { setText(""); setOpen(false); }}>Cancel</button>}
      </span>
    </div>
  );
}

function BreakRow({ sched, rules, commit }: {
  sched: ClassicSchedule;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const [open, setOpen] = useState(false);
  // its own shift's breaks, plus the ones every shift takes
  const all = breaksForShift(rules, sched.shift);
  if (!all.length) return null;

  const overrides = (sched.breaks ?? []) as SchedBreak[];
  const setOv = (id: string, patch: Partial<SchedBreak>) => commit((d) => {
    const target = (d.v7.schedules ?? []).find((x) => x.id === sched.id);
    if (!target) return;
    const list = [...((target.breaks ?? []) as SchedBreak[])];
    const at = list.findIndex((o) => o.id === id);
    if (at < 0) list.push({ id, ...patch });
    else list[at] = { ...list[at], ...patch };
    target.breaks = list;
  });

  const taken = all.filter((b) => !overrides.find((o) => o.id === b.id)?.off);
  const summary = taken.length
    ? taken.map((b) => { const ov = overrides.find((o) => o.id === b.id); return `${b.label} ${ov?.start ?? b.start}${(ov?.unpaid ?? b.unpaid) ? " (unpaid)" : ""}`; }).join(" · ")
    : "no breaks on this schedule";

  return (
    <div className="schedbreaks">
      <button className="plink" onClick={() => setOpen(!open)}>
        {open ? "▾" : "▸"} Breaks — {summary}
      </button>
      {open && (
        <div className="brklist">
          {all.map((b) => {
            const ov = overrides.find((o) => o.id === b.id);
            const on = !ov?.off;
            return (
              <div key={b.id} className="brkrow">
                <button className={"ptask" + (on ? " on" : "")}
                  onClick={() => setOv(b.id, { off: on })}>{on ? "✓ " : ""}{b.label}</button>
                <label>starts
                  <input value={ov?.start ?? b.start} disabled={!on}
                    onChange={(e) => setOv(b.id, { start: e.target.value })} />
                </label>
                <label>for
                  <input type="number" min={0} value={Number(ov?.minutes ?? b.minutes)} disabled={!on}
                    onChange={(e) => setOv(b.id, { minutes: Number(e.target.value) || 0 })} />
                  min
                </label>
                <label className="checkline">
                  <input type="checkbox" checked={Boolean(ov?.unpaid ?? b.unpaid)} disabled={!on}
                    onChange={(e) => setOv(b.id, { unpaid: e.target.checked })} />
                  unpaid
                </label>
                {(ov?.start !== undefined || ov?.minutes !== undefined || ov?.unpaid !== undefined) && (
                  <button className="plink" onClick={() => setOv(b.id, { start: undefined, minutes: undefined, unpaid: undefined })}>
                    reset to account time
                  </button>
                )}
              </div>
            );
          })}
          <small>
            Set the standard times in Admin Settings → Scope. Changes here affect only this schedule, and a break is
            skipped when it falls outside the shift.
          </small>
        </div>
      )}
    </div>
  );
}

/**
 * Shift hours + the Scope break schedule this crew follows — two of the three things the Client
 * Schedule Export prints in the template's header (Days: / Hours: / Break: / Lunch:). Josh,
 * 2026-09-03. The days are picked in ScheduleDays, just above, since 2026-12-15: they now decide
 * each day's sheet too.
 */
function ClientRow({ sched, rules, commit }: {
  sched: ClassicSchedule;
  rules: Rules;
  commit: (mut: (d: ClassicData) => void) => void;
}) {
  const patch = (mut: (t: ClassicSchedule) => void) => commit((d) => {
    const t = (d.v7.schedules ?? []).find((x) => x.id === sched.id);
    if (t) mut(t);
  });
  return (
    <div className="clientrow">
      <label className="clienthours">hours
        <input type="time" value={String(sched.hoursStart ?? "")}
          onChange={(e) => patch((t) => { t.hoursStart = e.target.value || undefined; })} />
        –
        <input type="time" value={String(sched.hoursEnd ?? "")}
          onChange={(e) => patch((t) => { t.hoursEnd = e.target.value || undefined; })} />
      </label>
      <label className="clientbreaks">break schedule
        <select value={String(sched.breakScheduleId ?? "")}
          onChange={(e) => patch((t) => { t.breakScheduleId = e.target.value || undefined; })}>
          <option value="">— pick one (set up in Scope) —</option>
          {(rules.breakSchedules ?? []).map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </label>
    </div>
  );
}

// ── Scope tab: the rulebook, plain and quiet (reworked 2026-08-28) ──────────
// Josh's rules: no explainer prose, each section saves ITSELF (a Save button
// per section, drafts never leak between them), everything is deletable —
// built-ins included — breaks live at the bottom, and the general cleaning
// formula is the account administrator's alone (2026-10-12: each room type's
// General Clean formula — editing it is the admin's; names, frequency and
// extras are anyone's).

/** a number box that keeps what's typed ("0.5" survives) while the stored value follows */
function NumBox({ value, onValue, disabled }: { value: number; onValue: (n: number) => void; disabled?: boolean }) {
  const show = (v: number) => (v > 0 ? String(v) : "");
  const [text, setText] = useState(show(value));
  useEffect(() => {
    if (Math.abs((parseFloat(text) || 0) - value) > 1e-6) setText(show(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <input type="number" min={0} step="any" value={text} disabled={disabled}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseFloat(e.target.value);
        onValue(Number.isFinite(n) && n > 0 ? n : 0);
      }} />
  );
}

const METHOD_WORDS: Record<GcMethod, string> = {
  size: "Timed by size",
  fixed: "Timed fixed minutes per room",
  both: "Timed fixed minutes + size",
  // Josh, 2026-11-02: General Clean is the hospital's list of steps — time it by those steps
  tasks: "Timed by its tasks — the General Clean list below",
  // Josh, 2026-11-02: a corridor isn't cleaned like a patient room — no General Clean, its tasks
  // (high dusting, trash pull, spot mopping) make up its time
  none: "No General Clean — à la carte (the extras below are the whole job)"
};

/**
 * One room type's card (Josh, 2026-10-12): its General Clean formula —
 * "General Clean = [fixed min] + sq ft ÷ [rate] [unit]" typed exactly as a
 * hospital gives it — a live example, Reset to ISSA, the tasks General Clean
 * already includes, the automatic extras, and its own Save. A room that
 * differs gets its own type: Duplicate, rename, adjust.
 */
function RoomTypeCard({ rt, draft, edit, editAll, isAdmin, sampleSqft, conflicts, check, dirty, nameTaken, autoFocusName,
  onSave, onDuplicate, onDelete, onCleanIncluded }: {
  rt: RoomTypeRule;
  draft: Rules;
  edit: (mut: (t: RoomTypeRule) => void) => void;
  editAll: (mut: (r: Rules) => void) => void;
  isAdmin: boolean;
  sampleSqft: { sqft: number; fromRooms: boolean };
  conflicts: number;
  /** this type's rooms side by side — sizes, minutes, the ones that stand out (roomTypeCheck.ts) */
  check: TypeCheck;
  dirty: boolean;
  nameTaken: boolean;
  autoFocusName: boolean;
  onSave: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onCleanIncluded: () => void;
}) {
  const f = gcFormula(draft, rt);
  const included = includedTasksFor(draft, rt.id);
  const issa = issaSourceLabel(draft, rt);
  const cat = categoryFor(draft, rt);
  const times = f.rateUnit === "minPer100" || f.rateUnit === "minPer1000";
  // every edit writes the whole formula, so an older type becomes explicit
  const setF = (patch: Partial<GcFormula>) => edit((t) => {
    const cur = gcFormula(draft, t);
    const next = { ...cur, ...patch };
    t.method = next.method; t.fixedMin = next.fixedMin; t.sqftPerHour = next.sqftPerHour; t.rateUnit = next.rateUnit;
    delete t.qualifierMin;
  });
  const example = gcMinutesFor(draft, rt, sampleSqft.sqft);
  const extras = draft.tasks.filter((t) => t.addable && !included.includes(t.id));
  /** a step tied to a floor (mopping, vacuuming) that the floor rule skips for THIS type */
  const floorSkipped = (t: TaskRule) => (t.autoForFloor ?? []).length > 0 && (t.floorSkipTypes ?? []).includes(rt.id);
  return (
    <div className="gccard">
      <div className="gchead">
        <input type="text" className="gcname" value={rt.label} autoFocus={autoFocusName}
          onChange={(e) => edit((t) => { t.label = e.target.value; })} />
        <select value={rt.frequency} onChange={(e) => edit((t) => { t.frequency = e.target.value; })}>
          {FREQUENCIES.map((x) => <option key={x}>{x}</option>)}
        </select>
        <span className="gcsrc">{issa ?? "your formula"}</span>
        <span className="gcgrow" />
        <button className="pbtn small" onClick={onDuplicate}>Duplicate type</button>
        <button className="pbtn small danger" onClick={onDelete}>✕</button>
      </div>
      {(rt.cleanedOn || rt.beyondGeneral) && (
        <p className="gcnote">
          {rt.cleanedOn ? `Cleaned on ${rt.cleanedOn}` : ""}
          {rt.cleanedOn && rt.beyondGeneral ? " · " : ""}
          {rt.beyondGeneral ? "Needs more than the general clean — add its extras below" : ""}
        </p>
      )}

      <div className="gcformula">
        <select value={f.method} disabled={!isAdmin}
          onChange={(e) => {
            const method = e.target.value as GcMethod;
            setF({
              method,
              fixedMin: method !== "size" && method !== "none" && !(f.fixedMin > 0) ? 10 : f.fixedMin,
              sqftPerHour: method !== "fixed" && method !== "none" && !(f.sqftPerHour > 0) ? (cat?.sqftPerHour ?? 2150) : f.sqftPerHour
            });
          }}>
          {(Object.keys(METHOD_WORDS) as GcMethod[]).map((m) => <option key={m} value={m}>{METHOD_WORDS[m]}</option>)}
        </select>
        <span className="gceq">
          {f.method === "none" ? (
            <span className="gcsrc">This type's time is its extras below (and any task a room lists) — no General Clean is printed for it.</span>
          ) : f.method === "tasks" ? (
            <span className="gcsrc">General Clean = the sum of its steps (the account's list), each at its own rate.</span>
          ) : <b>General Clean =</b>}
          {f.method !== "size" && f.method !== "none" && f.method !== "tasks" && (<>
            <NumBox value={f.fixedMin} disabled={!isAdmin} onValue={(n) => setF({ fixedMin: n })} /> min per room
          </>)}
          {f.method === "both" && <b>+</b>}
          {f.method !== "fixed" && f.method !== "none" && f.method !== "tasks" && (<>
            sq ft {times ? "×" : "÷"}
            <NumBox value={rateInUnit(f.sqftPerHour, f.rateUnit)} disabled={!isAdmin}
              onValue={(n) => setF({ sqftPerHour: rateFromUnit(n, f.rateUnit) })} />
            <select value={f.rateUnit} disabled={!isAdmin} onChange={(e) => setF({ rateUnit: e.target.value as RateUnit })}>
              {RATE_UNITS.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
          </>)}
        </span>
      </div>

      <div className="gcexample">
        {sampleSqft.fromRooms ? "Your typical " : "A "}{Math.round(sampleSqft.sqft).toLocaleString()} sq ft {rt.label || "room"}
        {" = "}{f.method === "none" ? <b>its extras only</b> : <b>{(Math.round(example * 10) / 10).toLocaleString()} min</b>}
        {isAdmin && (
          <span className="gcissa">
            ISSA match
            <select value={cat?.id ?? ""} onChange={(e) => edit((t) => resetToIssa(draft, t, e.target.value))}>
              {!cat && <option value="">—</option>}
              {ISSA_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label} — {c.sqftPerHour.toLocaleString()} sq ft/hr</option>)}
            </select>
            <button className="pbtn small" disabled={Boolean(issa)} onClick={() => edit((t) => resetToIssa(draft, t))}>Reset to ISSA</button>
          </span>
        )}
      </div>

      {/* fixtures (Josh, 2026-12-16): each one in a room adds this many minutes — 3 in a restroom, 1 anywhere else, unless changed here */}
      <div className="gcrow gcfixture">
        <span className="gclabel">Fixtures</span>
        <span className="gceq">
          <b>+</b>
          <NumBox value={fixtureMinFor(rt)} disabled={!isAdmin} onValue={(n) => edit((t) => { t.fixtureMin = n; })} />
          min for each fixture in the room
          <span className="gcsrc">
            {fixtureMinFor(rt) === fixtureMinStandard(rt)
              ? (isRestroomType(rt) ? "the standard for a restroom" : "the standard for a room that is not a restroom")
              : fixtureMinFor(rt) > 0 ? `changed for this type — the standard is ${fixtureMinStandard(rt)}` : `fixtures add no time here — the standard is ${fixtureMinStandard(rt)}`}
          </span>
          {isAdmin && fixtureMinFor(rt) !== fixtureMinStandard(rt) && (
            <button className="pbtn small" onClick={() => edit((t) => { delete t.fixtureMin; })}>Back to the standard</button>
          )}
        </span>
      </div>

      {f.method !== "none" ? (
        <div className="gcrow">
          <span className="gclabel">{f.method === "tasks" ? "General Clean's steps, each at its own time" : "General Clean includes"}</span>
          <span className="ptasks inline">
            {generalCleanChoices(draft).map((t) => {
              const on = included.includes(t.id);
              // a floor step this type is skipped for (a corridor, an elevator lobby: the floor is the floor crew's) is never done here
              if (on && floorSkipped(t)) return <span key={t.id} className="ptask sm off">{t.label}</span>;
              return (
                <button key={t.id} className={"ptask sm" + (on ? " on" : "")} disabled={!isAdmin}
                  title={on ? "Part of this type's General Clean — tap to take it out" : "Tap to make it part of this type's General Clean"}
                  onClick={() => editAll((r) => {
                    // the type now has a list of its own, starting from what it followed
                    const type = r.roomTypes.find((x) => x.id === rt.id)!;
                    const list = includedTasksFor(r, rt.id);
                    type.includedTasks = on ? list.filter((x) => x !== t.id) : [...list, t.id];
                    // a step can't also be an automatic extra here
                    if (!on) {
                      const task = r.tasks.find((x) => x.id === t.id)!;
                      task.autoFor = task.autoFor.filter((x) => x !== rt.id);
                    }
                  })}>
                  {on ? "✓ " : ""}{t.label}
                </button>
              );
            })}
            {generalCleanChoices(draft).some((t) => included.includes(t.id) && floorSkipped(t)) && (
              <span className="gcsrc">
                {generalCleanChoices(draft).filter((t) => included.includes(t.id) && floorSkipped(t)).map((t) => t.label).join(" and ")}
                {" "}— not done by the cleaner here: this type's floors are Max Floor Care's (the floor rule under Space tasks skips it)
              </span>
            )}
            {followsAccountGeneralClean(rt)
              ? <span className="gcsrc">same as the account's General Clean list (set above)</span>
              : <>
                <span className="gcsrc">changed for this type only — it differs from the account's list</span>
                <button className="pbtn small" onClick={() => editAll((r) => { delete r.roomTypes.find((x) => x.id === rt.id)!.includedTasks; })}>
                  Use the account's list instead
                </button>
              </>}
          </span>
        </div>
      ) : (
        <div className="gcrow">
          <span className="gclabel">À la carte</span>
          <span className="gcsrc">No General Clean here: the extras below are the whole job, each at its own time, and the schedule lists them.</span>
        </div>
      )}

      <div className="gcrow">
        <span className="gclabel">Extras every {rt.label || "room"} gets</span>
        <span className="ptasks inline">
          {extras.filter((t) => (t.autoFor ?? []).includes(rt.id)).map((t) => (
            <span key={t.id} className={"ptask sm on" + (t.floorCare ? " fc" : "")}>
              {t.label}
              {/* how often it runs on this type, when that isn't every clean (an intake's floor care) */}
              <select className="chipfreq" value={t.frequencyFor?.[rt.id] ?? ""} aria-label={`How often: ${t.label}`}
                onChange={(e) => editAll((r) => {
                  const task = r.tasks.find((x) => x.id === t.id)!;
                  const map = { ...(task.frequencyFor ?? {}) };
                  if (e.target.value) map[rt.id] = e.target.value; else delete map[rt.id];
                  if (Object.keys(map).length) task.frequencyFor = map; else delete task.frequencyFor;
                })}>
                <option value="">every clean</option>
                {FREQUENCIES.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <button className="chipx" onClick={() => editAll((r) => {
                const task = r.tasks.find((x) => x.id === t.id)!;
                task.autoFor = task.autoFor.filter((x) => x !== rt.id);
                if (task.frequencyFor?.[rt.id]) {
                  const map = { ...task.frequencyFor };
                  delete map[rt.id];
                  if (Object.keys(map).length) task.frequencyFor = map; else delete task.frequencyFor;
                }
              })}>✕</button>
            </span>
          ))}
          {extras.some((t) => !(t.autoFor ?? []).includes(rt.id)) && (
            <select className="chipadd" value="" onChange={(e) => {
              const id = e.target.value;
              if (!id) return;
              editAll((r) => {
                const task = r.tasks.find((x) => x.id === id)!;
                if (!task.autoFor.includes(rt.id)) task.autoFor = [...task.autoFor, rt.id];
              });
            }}>
              <option value="">＋ extra…</option>
              {extras.filter((t) => !(t.autoFor ?? []).includes(rt.id))
                .map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </select>
          )}
        </span>
      </div>

      <TypeCheckBlock rt={rt} draft={draft} check={check} />

      {conflicts > 0 && (
        <p className="warntext">
          ⚠ {conflicts} {conflicts === 1 ? "room still lists" : "rooms still list"} a task this General Clean includes — it adds no time there.{" "}
          <button className="plink" onClick={onCleanIncluded}>Take it off {conflicts === 1 ? "that room" : "those rooms"}</button>
        </p>
      )}
      {nameTaken && <p className="warntext">⚠ Another room type already has this name.</p>}
      {dirty && (
        <div className="scopesave">
          <button className="pbtn primary" disabled={!rt.label.trim() || nameTaken} onClick={onSave}>
            Save {rt.label.trim() || "room type"}
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * "Check the numbers" on a room type's card (Josh, 2026-11-02): how this type's rooms run — size,
 * minutes, the rate that implies — and the rooms that stand out, each with its reason, so a 52-minute
 * "nurses station" explains itself (1,879 sq ft, 8× the typical) before anyone changes a rate.
 */
function TypeCheckBlock({ rt, draft, check }: { rt: RoomTypeRule; draft: Rules; check: TypeCheck }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  if (!check.rooms || !check.sqft || !check.minutes) {
    return <p className="pnote typecheck">No rooms of this type yet.</p>;
  }
  const n = (x: number) => Math.round(x).toLocaleString("en-US");
  const range = (a: number, b: number) => (Math.round(a) === Math.round(b) ? n(a) : `${n(a)}–${n(b)}`);
  const shown = all ? check.unusual : check.unusual.slice(0, 6);
  return (
    <div className="typecheck">
      <p className="pnote">
        <b>{check.rooms.toLocaleString("en-US")}</b> {check.rooms === 1 ? "room" : "rooms"} of this type ·
        {" "}typical <b>{n(check.sqft.median)} sq ft → {n(check.minutes.median)} min</b>
        {" "}· sizes {range(check.sqft.min, check.sqft.max)} sq ft · times {range(check.minutes.min, check.minutes.max)} min
        {check.perHundred !== null && <> · about {check.perHundred} min per 100 sq ft</>}
        {check.floorCareRooms > 0 && (
          <> · {check.floorCareRooms} also carry floor-care tasks ({n(check.floorCareMinutes)} min in all — Max Floor Care's time, counted in the map label but not here)</>
        )}
      </p>
      {check.unusual.length > 0 && (
        <button className="plink" onClick={() => setOpen(!open)}>
          {check.unusual.length === 1
            ? `1 room's time or size doesn't match the rest — ${open ? "hide it" : "show it"}`
            : `${check.unusual.length} rooms' time or size doesn't match the rest — ${open ? "hide them" : "show them"}`}
        </button>
      )}
      {open && (
        <div className="typecheck-list">
          {shown.map((u) => (
            <div key={u.id} className="typecheck-row">
              <b>{u.roomNumber || u.roomName || "—"}</b>
              <span>{n(u.sqft)} sq ft · {u.minutes} min{u.floorCare ? ` (+${u.floorCare} floor care)` : ""}</span>
              <em>{u.reasons.join(" · ")}</em>
            </div>
          ))}
          {check.unusual.length > 6 && (
            <button className="plink" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${check.unusual.length}`}</button>
          )}
          <small className="pnote">
            A room that's far bigger than the rest is usually a bay or an open area traced as one room: give it its own
            type at a corridor rate, or split it. A room with extras gets them from Scope or from its own task list.
            {" "}{gcFormula(draft, rt).method === "none"
              ? `${rt.label} has no General Clean — its tasks make up the time, so two rooms with the same tasks and size get the same minutes.`
              : gcFormula(draft, rt).method === "tasks"
                ? `${rt.label}'s General Clean is the sum of its tasks, so two rooms of the same size and floor get the same minutes.`
                : `${rt.label} is timed ${gcFormula(draft, rt).method === "fixed" ? "by fixed minutes" : "by size"}, so same-size rooms get the same time; a room that still stands out carries something extra.`}
          </small>
        </div>
      )}
    </div>
  );
}

function ScopeTab({ rules, onChange, onCleanIncluded, data, isAdmin }: {
  rules: Rules;
  onChange: (r: Rules) => void;
  onCleanIncluded: () => void;
  data: ClassicData;
  isAdmin: boolean;
}) {
  const [draft, setDraft] = useState<Rules>(() => JSON.parse(JSON.stringify(rules)));
  const [newType, setNewType] = useState({ label: "", freq: "7x / week", cat: "office" });
  const [focusType, setFocusType] = useState<string | null>(null);
  const [newTask, setNewTask] = useState<{ label: string; per: string; flat: string; floorCare: boolean; rounds: TaskRound[] }>({ label: "", per: "", flat: "", floorCare: false, rounds: [] });
  const [newNS, setNewNS] = useState({ label: "", hours: "30" });
  const [newQual, setNewQual] = useState({ label: "", minutes: "5" });
  const [newBreak, setNewBreak] = useState({ label: "", start: "", minutes: "15" });
  const set = (mut: (r: Rules) => void) => setDraft((prev) => {
    const n: Rules = JSON.parse(JSON.stringify(prev));
    mut(n);
    return n;
  });

  // the live example on each card: the median size of that type's rooms
  const byType = useMemo(() => {
    const sizes = new Map<string, number[]>();
    const conflicts = new Map<string, number>();
    for (const sp of data.v7.spaces ?? []) {
      const tid = typeIdFromLabelStrict(rules, String(sp.roomType ?? ""));
      if (!tid) continue;
      if (Number(sp.squareFeet) > 0) sizes.set(tid, [...(sizes.get(tid) ?? []), Number(sp.squareFeet)]);
      if (includedConflicts(rules, sp).length) conflicts.set(tid, (conflicts.get(tid) ?? 0) + 1);
    }
    const median = new Map<string, number>();
    for (const [tid, list] of sizes) {
      const s = [...list].sort((a, b) => a - b);
      const m = s.length >> 1;
      median.set(tid, s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2);
    }
    // every type's rooms side by side, for the "check the numbers" block on its card
    const checks = checkAllTypes(rules, data.v7.spaces ?? []);
    return { median, conflicts, checks };
  }, [data, rules]);

  const SectionSave = ({ sec }: { sec: ScopeSection }) => {
    const dirty = sectionDirty(rules, draft, sec);
    return (
      <div className="scopesave">
        <button className={"pbtn" + (dirty ? " primary" : "")} disabled={!dirty}
          onClick={() => onChange(saveSection(rules, draft, sec))}>
          {dirty ? "Save changes" : "✓ Saved"}
        </button>
      </div>
    );
  };

  return (
    <div className="pro-list">
      {rules.general.formulaOff && (
        <p className="warntext">
          ⚠ General Clean was deleted — room times only count their extra tasks now. {isAdmin && (
            <button className="plink" onClick={() => {
              const next: Rules = JSON.parse(JSON.stringify(rules));
              next.general.formulaOff = false;
              setDraft((prev) => { const d: Rules = JSON.parse(JSON.stringify(prev)); d.general.formulaOff = false; return d; });
              onChange(next);
            }}>Restore General Clean</button>
          )}
        </p>
      )}

      {isAdmin && (
        <IntakeSetup rules={rules} onApply={(next) => {
          onChange(next);
          setDraft(JSON.parse(JSON.stringify(next)));
        }} />
      )}
      {rules.intake && <IntakeProfileCard profile={rules.intake} />}

      {/* WHAT A GENERAL CLEAN IS (Josh, 2026-11-02): one list for the account. A room type that has
          General Clean gets every step; the schedule prints the steps; the type's General Clean time
          covers them all. Corridors and the like go à la carte instead (no General Clean, extras only). */}
      <h3>General Clean — what it includes</h3>
      <div className="prule-block gcglobal">
        <p className="pnote">
          The hospital's standard clean, as one list. Every room type that has a General Clean gets these steps —
          mopping on hard floors, vacuuming on carpet — and the printed schedule lists them instead of the words
          "General Clean". One General Clean time per room (the room type's formula) covers them all, so a step
          ticked here adds no time of its own; a task left unticked adds its own time wherever a room or room
          type carries it.
        </p>
        <div className="ptasks inline">
          {generalCleanChoices(draft).map((t) => {
            const list = draft.general.includedTasks ?? [];
            const on = list.includes(t.id);
            return (
              <button key={t.id} className={"ptask" + (on ? " on" : "")}
                onClick={() => set((r) => {
                  const cur = r.general.includedTasks ?? [];
                  r.general.includedTasks = on ? cur.filter((x) => x !== t.id) : [...cur, t.id];
                  // a General Clean step is never also an automatic extra on a type that has General Clean
                  if (!on) {
                    const task = r.tasks.find((x) => x.id === t.id)!;
                    task.autoFor = task.autoFor.filter((typeId) => {
                      const rt = r.roomTypes.find((x) => x.id === typeId);
                      return rt ? gcFormula(r, rt).method === "none" : true;
                    });
                  }
                })}>
                {on ? "✓ " : ""}{t.label}
              </button>
            );
          })}
        </div>
        <small className="pnote">
          {(draft.general.includedTasks ?? []).length
            ? `A General Clean here is: ${generalCleanChoices(draft).filter((t) => (draft.general.includedTasks ?? []).includes(t.id)).map((t) => t.label).join(" · ")}.`
            : "Nothing is ticked — a General Clean would print as just the words."}
          {" "}Missing a step? Add it under Space tasks below, then tick it here.
        </small>
        <SectionSave sec="general" />
      </div>

      <h3>Room types</h3>
      {groupRoomTypes(draft.roomTypes).map((g) => (<Fragment key={g.label}>
      <h4 className="ptypegroup">{g.label}</h4>
      {g.types.map((rt) => {
        const norm = (s: string) => s.trim().toLowerCase();
        const nameTaken = draft.roomTypes.some((x) => x.id !== rt.id && norm(x.label) === norm(rt.label));
        const median = byType.median.get(rt.id);
        return (
          <RoomTypeCard key={rt.id} rt={rt} draft={draft} isAdmin={isAdmin}
            edit={(mut) => set((r) => mut(r.roomTypes.find((x) => x.id === rt.id)!))}
            editAll={set}
            sampleSqft={median ? { sqft: median, fromRooms: true } : { sqft: 150, fromRooms: false }}
            conflicts={byType.conflicts.get(rt.id) ?? 0}
            check={byType.checks.get(rt.id) ?? EMPTY_CHECK}
            dirty={roomTypeDirty(rules, draft, rt.id)}
            nameTaken={nameTaken}
            autoFocusName={focusType === rt.id}
            onSave={() => onChange(saveRoomType(rules, draft, rt.id))}
            onCleanIncluded={onCleanIncluded}
            onDuplicate={() => {
              const id = uid("rt");
              set((r) => {
                const at = r.roomTypes.findIndex((x) => x.id === rt.id);
                const src = r.roomTypes[at];
                const f = gcFormula(r, src);
                const copy: RoomTypeRule = {
                  ...JSON.parse(JSON.stringify(src)), id, label: `${src.label} (copy)`,
                  method: f.method, fixedMin: f.fixedMin, sqftPerHour: f.sqftPerHour, rateUnit: f.rateUnit,
                  includedTasks: [...includedTasksFor(r, src.id)]
                };
                delete copy.builtIn;
                delete copy.qualifierMin;
                r.roomTypes.splice(at + 1, 0, copy);
                // the original's automatic tasks, its floors the cleaner does not do, and its kind
                linkCopiedType(r, src.id, copy);
              });
              setFocusType(id);
            }}
            onDelete={() => {
              if (!confirm(`Delete room type "${rt.label}"? Rooms of this type keep their label but show as Needs review until you pick a new type. Takes effect when you hit Save changes below.`)) return;
              set((r) => { r.roomTypes = r.roomTypes.filter((x) => x.id !== rt.id); });
            }} />
        );
      })}
      </Fragment>))}
      <div className="prule add">
        <input placeholder="New room type name" value={newType.label}
          onChange={(e) => setNewType({ ...newType, label: e.target.value })} />
        <select value={newType.freq} onChange={(e) => setNewType({ ...newType, freq: e.target.value })}>
          {FREQUENCIES.map((f) => <option key={f}>{f}</option>)}
        </select>
        <select value={newType.cat} onChange={(e) => setNewType({ ...newType, cat: e.target.value })}>
          {ISSA_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>ISSA {c.label} — {c.sqftPerHour.toLocaleString()} sq ft/hr</option>
          ))}
        </select>
        <button className="pbtn small primary" onClick={() => {
          if (!newType.label.trim()) return;
          set((r) => {
            const t: RoomTypeRule = {
              id: uid("rt"), label: newType.label.trim(), frequency: newType.freq,
              includedTasks: [...DEFAULT_INCLUDED_TASKS]
            };
            resetToIssa(r, t, newType.cat);
            r.roomTypes.push(t);
          });
          setNewType({ label: "", freq: "7x / week", cat: "office" });
        }}>Add room type</button>
      </div>
      <SectionSave sec="roomTypes" />

      <h3>Space tasks <small className="scopekey"><i className="keydot clean" /> cleaning · <i className="keydot fc" /> floor care</small></h3>
      {/* General Clean lives here too (Josh, 2026-08-31): it's the account
          formula wearing a task's clothes, so it's visible — and deletable,
          past a very loud warning */}
      {!rules.general.formulaOff && (
        <div className="prule">
          <b className="tname clean">General Clean</b>
          <span>on every room automatically — timed by its room type's formula (Room types, above)</span>
          {isAdmin && (
            <button className="pbtn small danger" onClick={() => {
              if (!confirm("Delete General Clean? This is the general cleaning formula — without it, room times stop counting the base clean entirely and only count added tasks and type minutes. Nothing will calculate correctly unless you restore it or build a replacement per-square-foot task. Are you sure?")) return;
              const next: Rules = JSON.parse(JSON.stringify(rules));
              next.general.formulaOff = true;
              setDraft((prev) => { const d: Rules = JSON.parse(JSON.stringify(prev)); d.general.formulaOff = true; return d; });
              onChange(next);
            }}>✕</button>
          )}
        </div>
      )}
      {draft.tasks.map((t) => (
        <div key={t.id} className="prule">
          <b className={"tname " + (t.floorCare ? "fc" : "clean")}>{t.label}</b>
          {t.sqftPerMin !== null ? (
            <span>1 min per <input type="number" value={t.sqftPerMin}
              onChange={(e) => set((r) => { r.tasks.find((x) => x.id === t.id)!.sqftPerMin = Number(e.target.value) || 1; })} /> sq ft</span>
          ) : (
            <span><input type="number" value={t.flatMin}
              onChange={(e) => set((r) => { r.tasks.find((x) => x.id === t.id)!.flatMin = Number(e.target.value) || 0; })} /> min flat</span>
          )}
          {/* the toggle that decides WHERE this task is scheduled */}
          <button className={"ptask sm" + (t.floorCare ? " on fc" : "")}
            title="Floor-care tasks can only be scheduled in Max Floor Care; everything else schedules in Max Schedules"
            onClick={() => set((r) => { const x = r.tasks.find((y) => y.id === t.id)!; x.floorCare = !x.floorCare; })}>
            Floor care only
          </button>
          {/* WHEN the task happens: with the room's clean, or on ROUNDS — its own visits at the start
              of the shift, at set times, at the end of the day (Josh, 2026-11-02 and 2026-12-15) */}
          {!t.floorCare && (
            <RoundsPicker name={t.label} rounds={taskRounds(t)} stepOf={roundStepTypes(draft, t.id)}
              onChange={(next) => set((r) => setTaskRounds(r.tasks.find((y) => y.id === t.id)!, next))} />
          )}
          <button className="pbtn small danger" onClick={() => {
            if (!confirm(`Delete the task "${t.label}"? It comes off every room and schedule that uses it${t.floorCare ? ", and out of Max Floor Care" : ""}. Takes effect when you hit Save.`)) return;
            set((r) => { r.tasks = r.tasks.filter((x) => x.id !== t.id); });
          }}>✕</button>
          {/* the floor trigger (Josh, 2026-10-12): rooms with these floors get
              this task automatically, the way room types get theirs */}
          <div className="pfloorrule">
            <span>Automatic on every room with</span>
            {FLOOR_KINDS.map((f) => {
              const on = (t.autoForFloor ?? []).includes(f.id);
              return (
                <button key={f.id} className={"ptask sm" + (on ? " on" : "")}
                  onClick={() => set((r) => {
                    const x = r.tasks.find((y) => y.id === t.id)!;
                    x.autoForFloor = on ? (x.autoForFloor ?? []).filter((k) => k !== f.id) : [...(x.autoForFloor ?? []), f.id];
                  })}>
                  {f.label}
                </button>
              );
            })}
            {(t.autoForFloor ?? []).length > 0 && (<>
              <span>except</span>
              {(t.floorSkipTypes ?? []).map((typeId) => (
                <span key={typeId} className="ptask sm on">
                  {draft.roomTypes.find((rt) => rt.id === typeId)?.label ?? typeId}
                  <button className="chipx" aria-label="Stop skipping this room type"
                    onClick={() => set((r) => {
                      const x = r.tasks.find((y) => y.id === t.id)!;
                      x.floorSkipTypes = (x.floorSkipTypes ?? []).filter((k) => k !== typeId);
                    })}>✕</button>
                </span>
              ))}
              <select className="chipadd" value="" onChange={(e) => {
                const typeId = e.target.value;
                if (!typeId) return;
                set((r) => {
                  const x = r.tasks.find((y) => y.id === t.id)!;
                  x.floorSkipTypes = [...(x.floorSkipTypes ?? []), typeId];
                });
              }}>
                <option value="">＋ skip a room type…</option>
                {draft.roomTypes.filter((rt) => !(t.floorSkipTypes ?? []).includes(rt.id))
                  .map((rt) => <option key={rt.id} value={rt.id}>{rt.label}</option>)}
              </select>
              <span>how often</span>
              <select className="chipadd" value={t.frequency ?? ""} aria-label={`How often: ${t.label}`}
                onChange={(e) => set((r) => {
                  const x = r.tasks.find((y) => y.id === t.id)!;
                  if (e.target.value) x.frequency = e.target.value; else delete x.frequency;
                })}>
                <option value="">every clean</option>
                {FREQUENCIES.map((f) => <option key={f} value={f}>{f}</option>)}
              </select>
            </>)}
            {taskSourceLabel(t) && <span className="gcsrc">Rate: {taskSourceLabel(t)}</span>}
          </div>
        </div>
      ))}
      <div className="prule add">
        <input placeholder="New space task name" value={newTask.label}
          onChange={(e) => setNewTask({ ...newTask, label: e.target.value })} />
        <input type="number" placeholder="1 min per __ sq ft" value={newTask.per}
          onChange={(e) => setNewTask({ ...newTask, per: e.target.value, flat: "" })} />
        <input type="number" placeholder="or flat min" value={newTask.flat}
          onChange={(e) => setNewTask({ ...newTask, flat: e.target.value, per: "" })} />
        <label className="checkline">
          <input type="checkbox" checked={newTask.floorCare}
            onChange={(e) => setNewTask({ ...newTask, floorCare: e.target.checked })} />
          <span>Floor care — schedules only in Max Floor Care</span>
        </label>
        {!newTask.floorCare && (
          <RoundsPicker name={newTask.label.trim() || "the new task"} rounds={newTask.rounds}
            onChange={(next) => setNewTask({ ...newTask, rounds: next })} />
        )}
        <button className="pbtn small primary" onClick={() => {
          if (!newTask.label.trim()) return;
          set((r) => {
            const made: TaskRule = {
              id: uid("task"), label: newTask.label.trim(),
              sqftPerMin: newTask.per ? Number(newTask.per) : null,
              flatMin: newTask.flat ? Number(newTask.flat) : 0,
              autoFor: [], addable: true,
              ...(newTask.floorCare ? { floorCare: true } : {})
            };
            if (!newTask.floorCare) setTaskRounds(made, newTask.rounds);
            r.tasks.push(made);
          });
          setNewTask({ label: "", per: "", flat: "", floorCare: false, rounds: [] });
        }}>Create space task</button>
      </div>
      <SectionSave sec="tasks" />

      <h3>Non-space tasks</h3>
      <p className="pnote">
        Work that isn't a room: priced per occurrence, plus any qualifiers attached. Schedules
        pick these up in Max Schedules — choose the task and how many (5 discharges = 5 × the
        minutes below, qualifiers included).
      </p>
      {draft.nonSpaceDefs.map((ns) => {
        const active = data.nonSpace.filter((t) => t.defId === ns.id || t.name === ns.label);
        return (
          <div key={ns.id} className="prule">
            <b>◇ {ns.label}</b>
            <span><input type="number" min={0} value={ns.minutes}
              onChange={(e) => set((r) => { r.nonSpaceDefs.find((x) => x.id === ns.id)!.minutes = Number(e.target.value) || 0; })} /> min each</span>
            <span className="ptasks inline">
              {(ns.qualifierIds ?? []).map((qid) => {
                const q = (draft.nonSpaceQualifiers ?? []).find((x) => x.id === qid);
                if (!q) return null;
                return (
                  <span key={qid} className="ptask sm on">
                    {q.label} +{q.minutes}m
                    <button className="chipx" title={"Detach " + q.label}
                      onClick={() => set((r) => {
                        const d = r.nonSpaceDefs.find((x) => x.id === ns.id)!;
                        d.qualifierIds = (d.qualifierIds ?? []).filter((x) => x !== qid);
                      })}>✕</button>
                  </span>
                );
              })}
              {(draft.nonSpaceQualifiers ?? []).some((q) => !(ns.qualifierIds ?? []).includes(q.id)) && (
                <select className="chipadd" value="" onChange={(e) => {
                  const qid = e.target.value;
                  if (!qid) return;
                  set((r) => {
                    const d = r.nonSpaceDefs.find((x) => x.id === ns.id)!;
                    d.qualifierIds = [...(d.qualifierIds ?? []), qid];
                  });
                }}>
                  <option value="">＋ qualifier…</option>
                  {(draft.nonSpaceQualifiers ?? []).filter((q) => !(ns.qualifierIds ?? []).includes(q.id))
                    .map((q) => <option key={q.id} value={q.id}>{q.label} (+{q.minutes}m)</option>)}
                </select>
              )}
            </span>
            {/* when in the shift: start/end duties print as the first/last stops */}
            <select value={ns.position ?? "anytime"} title="When in the shift this happens"
              onChange={(e) => set((r) => { r.nonSpaceDefs.find((x) => x.id === ns.id)!.position = e.target.value as DutyPosition; })}>
              <option value="anytime">Any time (ongoing duty)</option>
              <option value="start">Start of shift (first stop)</option>
              <option value="end">End of shift (last stop)</option>
            </select>
            <em>{active.length ? `on ${active.length} schedule(s)` : "not on a schedule yet"}</em>
            <button className="pbtn small danger" onClick={() => {
              if (!confirm(`Delete "${ns.label}"? Takes effect when you hit Save.`)) return;
              set((r) => { r.nonSpaceDefs = r.nonSpaceDefs.filter((x) => x.id !== ns.id); });
            }}>✕</button>
          </div>
        );
      })}
      <div className="prule add">
        <input placeholder="New non-space task (e.g. Evening Trash Route)" value={newNS.label}
          onChange={(e) => setNewNS({ ...newNS, label: e.target.value })} />
        <input type="number" placeholder="min each" value={newNS.hours} style={{ width: 90 }}
          onChange={(e) => setNewNS({ ...newNS, hours: e.target.value })} />
        <button className="pbtn small primary" onClick={() => {
          if (!newNS.label.trim()) return;
          const mins = Number(newNS.hours) || 30;
          set((r) => r.nonSpaceDefs.push({
            id: uid("ns"), label: newNS.label.trim(),
            defaultHours: Math.round((mins / 60) * 100) / 100, minutes: mins, qualifierIds: []
          }));
          setNewNS({ label: "", hours: "30" });
        }}>Create non-space task</button>
      </div>

      <h4 className="scopesub">Non-space task qualifiers</h4>
      <p className="pnote">
        Per-occurrence add-ons any non-space task can carry. Travel time is built in — there is
        no published industry standard for travel between discharges, so the 5-minute default is
        an honest starting point. Edit it to match your building.
      </p>
      {(draft.nonSpaceQualifiers ?? []).map((q) => (
        <div key={q.id} className="prule">
          <b>◈ {q.label}</b>
          <span><input type="number" min={0} value={q.minutes}
            onChange={(e) => set((r) => { r.nonSpaceQualifiers.find((x) => x.id === q.id)!.minutes = Number(e.target.value) || 0; })} /> min per occurrence</span>
          <em>{draft.nonSpaceDefs.filter((d) => (d.qualifierIds ?? []).includes(q.id)).map((d) => d.label).join(", ") || "not attached yet"}</em>
          <button className="pbtn small danger" onClick={() => {
            if (!confirm(`Delete the qualifier "${q.label}"? It detaches from every non-space task. Takes effect when you hit Save.`)) return;
            set((r) => {
              r.nonSpaceQualifiers = r.nonSpaceQualifiers.filter((x) => x.id !== q.id);
              for (const d of r.nonSpaceDefs) d.qualifierIds = (d.qualifierIds ?? []).filter((x) => x !== q.id);
            });
          }}>✕</button>
        </div>
      ))}
      <div className="prule add">
        <input placeholder="New qualifier (e.g. Cart restock)" value={newQual.label}
          onChange={(e) => setNewQual({ ...newQual, label: e.target.value })} />
        <input type="number" placeholder="min" value={newQual.minutes} style={{ width: 80 }}
          onChange={(e) => setNewQual({ ...newQual, minutes: e.target.value })} />
        <button className="pbtn small primary" onClick={() => {
          if (!newQual.label.trim()) return;
          set((r) => r.nonSpaceQualifiers.push({ id: uid("nsq"), label: newQual.label.trim(), minutes: Number(newQual.minutes) || 0 }));
          setNewQual({ label: "", minutes: "5" });
        }}>Add qualifier</button>
      </div>
      <SectionSave sec="nonSpace" />

      <h3>Cleaning procedure</h3>
      <p className="pnote">
        The steps every room is cleaned in, printed above the room list on each schedule.
        {draft.procedure.example && " These are an EXAMPLE and print labeled as one — edit them into your facility's own steps."}
      </p>
      <label className="checkline">
        <input type="checkbox" checked={draft.procedure.show}
          onChange={(e) => set((r) => { r.procedure.show = e.target.checked; })} />
        <span>Print the procedure on schedules</span>
      </label>
      {draft.procedure.steps.map((s, i) => {
        const edit = (mut: (st: ProcedureStep) => void) => set((r) => { mut(r.procedure.steps[i]); r.procedure.example = false; });
        const move = (d: number) => set((r) => {
          const st = r.procedure.steps;
          if (i + d < 0 || i + d >= st.length) return;
          [st[i], st[i + d]] = [st[i + d], st[i]];
          r.procedure.example = false;
        });
        return (
          <div key={i} className="prule">
            <b>{i + 1}.</b>
            <input value={s.title} placeholder="Step" style={{ width: 170 }}
              onChange={(e) => edit((st) => { st.title = e.target.value; })} />
            <input value={s.detail ?? ""} placeholder="How (optional)" style={{ flex: 1, minWidth: 220 }}
              onChange={(e) => edit((st) => { st.detail = e.target.value; })} />
            <button className="pbtn small" disabled={i === 0} title="Move up" onClick={() => move(-1)}>↑</button>
            <button className="pbtn small" disabled={i === draft.procedure.steps.length - 1} title="Move down" onClick={() => move(1)}>↓</button>
            <button className="pbtn small danger" onClick={() => set((r) => {
              r.procedure.steps.splice(i, 1);
              r.procedure.example = false;
            })}>✕</button>
          </div>
        );
      })}
      <div className="prule add">
        <button className="pbtn small primary" onClick={() => set((r) => {
          r.procedure.steps.push({ title: "", detail: "" });
          r.procedure.example = false;
        })}>Add step</button>
        {!draft.procedure.example && (
          <button className="pbtn small" onClick={() => {
            if (!confirm("Replace these steps with the example procedure? Takes effect when you hit Save.")) return;
            set((r) => { r.procedure = { ...exampleProcedure(), show: r.procedure.show }; });
          }}>Use the example steps</button>
        )}
      </div>
      <SectionSave sec="procedure" />

      <h3>Break and lunch times</h3>
      {(draft.breaks ?? []).map((b) => (
        <div key={b.id} className="prule">
          <b>{b.label}</b>
          <span>on <select value={b.shift ?? ""} aria-label="Which shift takes this break"
            onChange={(e) => set((r) => {
              const x = r.breaks.find((y) => y.id === b.id)!;
              if (e.target.value) x.shift = e.target.value; else delete x.shift;
            })}>
            <option value="">every shift</option>
            {[...new Set([...SHIFT_NAMES, ...(b.shift ? [b.shift] : [])])].map((n) => <option key={n} value={n}>{n}</option>)}
          </select></span>
          <span>starts at <input value={b.start} style={{ width: 92 }}
            onChange={(e) => set((r) => { r.breaks.find((x) => x.id === b.id)!.start = e.target.value; })} /></span>
          <span>for <input type="number" min={0} value={b.minutes} style={{ width: 64 }}
            onChange={(e) => set((r) => { r.breaks.find((x) => x.id === b.id)!.minutes = Number(e.target.value) || 0; })} /> min</span>
          {/* unpaid = not paid time; it still comes out of the shift's hours (Josh, 2026-11-02: the shift set
              in Scope is the whole day — a break never adds time on to the end) */}
          <label className="checkline" title="Unpaid: not paid time. It still comes out of the shift's hours — the shift set above is the whole day, nothing is added on">
            <input type="checkbox" checked={Boolean(b.unpaid)}
              onChange={(e) => set((r) => { r.breaks.find((x) => x.id === b.id)!.unpaid = e.target.checked; })} />
            <span>Unpaid</span>
          </label>
          {parseClock(b.start) === null && <em>⚠ write the time like 12:30 PM</em>}
          <button className="pbtn small danger" onClick={() => set((r) => { r.breaks = r.breaks.filter((x) => x.id !== b.id); })}>✕</button>
        </div>
      ))}
      <div className="prule add">
        <input placeholder="New break name (e.g. Second Lunch)" value={newBreak.label}
          onChange={(e) => setNewBreak({ ...newBreak, label: e.target.value })} />
        <input placeholder="starts at, e.g. 6:00 PM" value={newBreak.start} style={{ width: 130 }}
          onChange={(e) => setNewBreak({ ...newBreak, start: e.target.value })} />
        <input type="number" placeholder="min" value={newBreak.minutes} style={{ width: 76 }}
          onChange={(e) => setNewBreak({ ...newBreak, minutes: e.target.value })} />
        <button className="pbtn small primary" onClick={() => {
          if (!newBreak.label.trim() || parseClock(newBreak.start) === null) return;
          set((r) => r.breaks.push({
            id: uid("brk"), label: newBreak.label.trim(),
            start: newBreak.start.trim(), minutes: Number(newBreak.minutes) || 0
          }));
          setNewBreak({ label: "", start: "", minutes: "15" });
        }}>Add break</button>
      </div>

      <h3>Break schedules</h3>
      {(draft.breakSchedules ?? []).map((bs) => (
        <div key={bs.id} className="prule bsched">
          <input className="bsname" value={bs.label}
            onChange={(e) => set((r) => { r.breakSchedules.find((x) => x.id === bs.id)!.label = e.target.value; })} />
          {bs.windows.map((w, wi) => (
            <span key={wi} className="bswin">
              <select value={w.kind}
                onChange={(e) => set((r) => { r.breakSchedules.find((x) => x.id === bs.id)!.windows[wi].kind = e.target.value as "break" | "lunch"; })}>
                <option value="break">Break</option><option value="lunch">Lunch</option>
              </select>
              <input type="time" value={w.start}
                onChange={(e) => set((r) => { r.breakSchedules.find((x) => x.id === bs.id)!.windows[wi].start = e.target.value; })} />
              <input type="number" min={5} value={w.minutes} style={{ width: 60 }}
                onChange={(e) => set((r) => { r.breakSchedules.find((x) => x.id === bs.id)!.windows[wi].minutes = Number(e.target.value) || 0; })} /> min
              <label className="checkline" title="Unpaid — the export marks it (unpaid)">
                <input type="checkbox" checked={Boolean(w.unpaid)}
                  onChange={(e) => set((r) => { r.breakSchedules.find((x) => x.id === bs.id)!.windows[wi].unpaid = e.target.checked; })} />
                <span>unpaid</span>
              </label>
              <button className="plink" onClick={() => set((r) => {
                const t = r.breakSchedules.find((x) => x.id === bs.id)!;
                t.windows = t.windows.filter((_, j) => j !== wi);
              })}>✕</button>
            </span>
          ))}
          <button className="pbtn small" onClick={() => set((r) => {
            r.breakSchedules.find((x) => x.id === bs.id)!.windows.push({ kind: "break", start: "14:00", minutes: 15 });
          })}>+ Break</button>
          <button className="pbtn small" onClick={() => set((r) => {
            r.breakSchedules.find((x) => x.id === bs.id)!.windows.push({ kind: "lunch", start: "12:00", minutes: 30 });
          })}>+ Lunch</button>
          <button className="pbtn small danger" onClick={() => set((r) => {
            r.breakSchedules = r.breakSchedules.filter((x) => x.id !== bs.id);
          })}>✕</button>
        </div>
      ))}
      <div className="prule add">
        <button className="pbtn small primary" onClick={() => set((r) => {
          const letter = String.fromCharCode(65 + ((r.breakSchedules ?? []).length % 26));
          r.breakSchedules = [...(r.breakSchedules ?? []), {
            id: uid("bs"), label: `Break Schedule ${letter}`,
            windows: [
              { kind: "break", start: "09:00", minutes: 15 },
              { kind: "lunch", start: "11:15", minutes: 45 }
            ]
          }];
        })}>Add break schedule</button>
      </div>
      <SectionSave sec="breaks" />

      {isAdmin && (
        <button className="pbtn" onClick={() => {
          if (!confirm("Reset EVERYTHING in Scope to the packaged healthcare standards? All sections, saved immediately.")) return;
          const fresh = defaultRules();
          setDraft(JSON.parse(JSON.stringify(fresh)));
          onChange(fresh);
        }}>Reset to healthcare standards</button>
      )}

      <BackupCard />
    </div>
  );
}

// ── data backup: download / restore the whole workspace as one file ─────────
// Until the shared backend is live this is the ONLY backup that exists —
// browser data is one "Clear browsing data" away from gone. The file never
// contains the API key (workspaceStore strips it), and restoring keeps the
// device's own key.
function BackupCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  return (
    <div className="prule-block backupcard">
      <h3>Data backup</h3>
      <p className="pnote">
        Everything OpsMatrix knows — rooms, plans, schedules, rules, floor care — saved as one
        file you keep. {aiEnabled ? "Your API key is never included. " : ""}Restore replaces what's on this device.
      </p>
      <div className="prow">
        <button className="pbtn primary" onClick={() => {
          const snap = collectWorkspace((k) => localStorage.getItem(k));
          const blob = new Blob([JSON.stringify(snap)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = backupFilename();
          a.click();
          URL.revokeObjectURL(a.href);
          setMsg("✓ Backup downloaded — keep it somewhere safe (email it to yourself, or a USB stick).");
        }}>💾 Download backup</button>
        <button className="pbtn" onClick={() => fileRef.current?.click()}>Restore from a backup…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" style={{ display: "none" }}
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            try {
              const snap = JSON.parse(await f.text());
              const when = String(snap?.exportedAt ?? "").slice(0, 10) || "an unknown date";
              if (!confirm(`Replace everything on this device with the backup from ${when}? This cannot be undone.`)) return;
              const skipped: string[] = [];
              applyWorkspace(snap, (k) => localStorage.getItem(k), (k, v) => localStorage.setItem(k, v), skipped);
              setMsg(skipped.length
                ? "✓ Backup restored — your floors, rooms and schedules are all in. This device didn't have room for the editable copies of the floor pictures. Reloading…"
                : "✓ Backup restored — reloading…");
              reloadWhenSaved(skipped.length ? 3500 : 600);
            } catch (err) {
              setMsg("⚠ " + String((err as Error)?.message ?? err));
            }
          }} />
      </div>
      {msg && <p className={msg.startsWith("⚠") ? "warntext" : "pnote keysaved"}>{msg}</p>}
    </div>
  );
}

// ── on-screen quick report: what's not assigned anywhere ────────────────────

function ReportModal({ data, rules, spaces, schedules, onClose, onJump }: {
  data: ClassicData;
  rules: Rules;
  spaces: ClassicSpace[];
  schedules: ClassicSchedule[];
  onClose: () => void;
  onJump: (spaceId: string) => void;
}) {
  const rows = spaces.map((sp) => ({ sp, un: uncovered(data, rules, sp) }))
    .filter((r) => r.un.baseUncovered || r.un.tasks.length > 0);
  return (
    <div className="pro-modalback" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="pro-modal">
        <div className="pshead"><h2>⚠ Unassigned tasks</h2>
          <button className="pbtn ghost" onClick={onClose}>✕</button></div>
        {rows.length === 0 ? (
          <p className="pnote big">✓ Every room's tasks are covered by a schedule. Nothing is falling through the cracks.</p>
        ) : (
          <>
            <p className="pnote">{rows.length} room{rows.length > 1 ? "s" : ""} with work nobody is scheduled to do. Click one to fix it on the map.</p>
            {rows.map(({ sp, un }) => (
              <button key={sp.id} className="reportrow" onClick={() => onJump(sp.id)}>
                <b>{sp.roomNumber || sp.roomName}</b>
                <span>
                  {[un.baseUncovered && hasGeneralClean(rules, sp) ? "General Clean" : "", ...un.tasks.map((t) =>
                    (rules.tasks.find((x) => x.id === t)?.label ?? t) +
                    (isFloorCareTask(rules, t) ? " (Max Floor Care)" : ""))]
                    .filter(Boolean).join(", ")}
                </span>
              </button>
            ))}
          </>
        )}
        <p className="pnote">{schedules.length} schedules · {spaces.length} rooms checked</p>
      </div>
    </div>
  );
}

// ── the persistent left menu (Josh, 2026-08-31) ─────────────────────────────
// Every Max destination, on every hub screen — classic.html keeps its own
// sidebar, and this rail is its twin, so navigation never dead-ends.

// monochrome 16px line icons (mockup language: clean glyphs, never emoji)
const NAV_PATHS: Record<string, string> = {
  home: "M3 10.5 12 3l9 7.5M5.5 9v11h13V9M10 20v-6h4v6",
  layers: "M12 3 3 8l9 5 9-5-9-5ZM3 12.5l9 5 9-5M3 17l9 5 9-5",
  calendar: "M4 5.5h16v15H4zM4 10h16M8 3v4M16 3v4",
  machine: "M17 3l-6 8M5 16a5 5 0 0 0 10 0 5 5 0 0 0-10 0ZM3 22h18",
  cart: "M3 5h3l2 10h10M8 8h12l-1.5 7M10 19.5a1.5 1.5 0 1 0 .01 0M17 19.5a1.5 1.5 0 1 0 .01 0",
  bell: "M5 17h14M6.5 17a5.5 5.5 0 0 1 11 0M12 6.5v-1M4 20h16",
  caldays: "M4 5.5h16v15H4zM4 10h16M8 3v4M16 3v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 17h.01M12 17h.01",
  note: "M6 3h9l4 4v14H6zM14.5 3v4.5H19M9 12h6M9 16h6",
  users: "M9 11a3.5 3.5 0 1 0-.01 0ZM3 20a6 6 0 0 1 12 0M16.5 11.5a3 3 0 1 0-.01 0M15.5 15.7a5.6 5.6 0 0 1 5.5 4.3",
  chart: "M4 20V4M4 20h16M8 16v-5M12 16V7M16 16v-8M20 16V11",
  compass: "M12 21a9 9 0 1 0-.01 0ZM15.5 8.5l-2 5-5 2 2-5 5-2Z",
  exporting: "M12 15V4M8 8l4-4 4 4M5 15v5h14v-5",
  history: "M4 12a8 8 0 1 0 2.6-5.9M4 4v4h4M12 8v4.5l3 1.8",
  console: "M4 5h16v14H4zM7.5 9.5l3 2.5-3 2.5M12.5 15h4",
  inspect: "M12 21a9 9 0 1 0-.01 0ZM8.5 12l2.5 2.5 4.5-5",
  clipboard: "M9 4h6v3H9zM9 4H6.5v17h11V4H15M9 11h6M9 15h6",
  report: "M5 3h10l4 4v14H5zM15 3v4h4M9 17v-4M12 17v-7M15 17v-2",
  gear: "M12 15.2a3.2 3.2 0 1 0-.01 0ZM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.06-.4.1-.8.1-1.2Z"
};

function NavIcon({ k }: { k: string }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={NAV_PATHS[k]} />
    </svg>
  );
}

function SideNav({ tab, go, role }: { tab: Tab; go: (token: string) => void; role: AccountRole }) {
  const all: { ico: string; label: string; token: string; on?: boolean }[] = [
    { ico: "home", label: "Dashboard", token: "classic:Dashboard" },
    { ico: "layers", label: "Max Space", token: "hub:spaces/explorer", on: tab === "spaces" },
    { ico: "calendar", label: "Max Schedules", token: "hub:map", on: tab === "map" || tab === "rooms" || tab === "schedules" },
    { ico: "machine", label: "Max Floor Care", token: "hub:floorcare", on: tab === "floorcare" },
    { ico: "cart", label: "Max Sanitation", token: "hub:sanitation", on: tab === "sanitation" },
    { ico: "bell", label: "Max Policing", token: "hub:policing", on: tab === "policing" },
    { ico: "caldays", label: "Max Calendar", token: "classic:Max Calendar" },
    { ico: "inspect", label: "Max Inspections", token: "classic:Max Inspections" },
    { ico: "clipboard", label: "Max Logs", token: "classic:Max Logs" },
    { ico: "report", label: "Max Reports", token: "classic:Max Reports" },
    { ico: "note", label: "Max Notes", token: "classic:Max Notes" },
    { ico: "users", label: "Max Team", token: "classic:Max Team" },
    { ico: "chart", label: "Workload Intelligence", token: "hub:workload", on: tab === "workload" },
    { ico: "compass", label: "Scope", token: "hub:scope", on: tab === "scope" },
    { ico: "exporting", label: "Exporting", token: "hub:exporting", on: tab === "exporting" },
    { ico: "history", label: "History", token: "hub:history", on: tab === "history" },
    { ico: "console", label: "Agent Console", token: "hub:console", on: tab === "console" },
    { ico: "gear", label: "Admin Settings", token: "classic:Admin Settings" }
  ];
  // a schedules-only build leaves the management pages out (edition.ts)
  // …and a login that may not change settings doesn't get the settings pages (accountRole.ts)
  const SETTINGS_PAGES = ["Workload Intelligence", "Scope", "Exporting", "History", "Admin Settings"];
  const items = all.filter((it) => !menuHidden(it.label) && (can(role, "settings") || !SETTINGS_PAGES.includes(it.label)));
  return (
    <aside className="pro-sidenav">
      {/* the brand tile — classic's sidebar identity, mirrored exactly */}
      <div className="pro-sidebrand">
        <i className="brandmark" aria-hidden="true">✻</i>
        <span className="brandtext"><b>Ops<span>Matrix</span></b><small>powered by Max</small></span>
      </div>
      <div className="pro-sidenavscroll">
        {items.map((it) => (
          <button key={it.label} className={it.on ? "on" : ""} onClick={() => go(it.token)}>
            <i className="navico"><NavIcon k={it.ico} /></i><span className="navlbl">{it.label}</span>
          </button>
        ))}
      </div>
      {/* Ask Max lives in classic (the Hey Max bubble) — one tap away; gone where AI is off */}
      {aiEnabled && (
        <button className="askmax" onClick={() => go("classic:Dashboard")}>
          <i aria-hidden="true">✻</i>
          <span className="navlbl"><b>Ask Max</b><small>Your operations copilot</small></span>
          <em className="navlbl">AI</em>
        </button>
      )}
      <div className="sideversion navlbl">OpsMatrix · Max Schedules hub</div>
    </aside>
  );
}
