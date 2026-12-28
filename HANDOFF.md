# OPSMATRIX — COMPLETE PROJECT HANDOFF
*Written 2026-08-06, last refreshed 2026-12-28 (§12bv, latest: THE DAY THE ROOMS WERE EMPTIED — one iPad page load could not open its storage, the app started EMPTY, saved that, and the sync sent it: 2,521 rooms and 51 schedules gone from the organization, back only from a downloaded backup; now a device that cannot read its storage STOPS (`storage-room.js`, `api.broken`) and the sync REFUSES to send a copy that lost most of its rooms or schedules (`emptyGuard.ts`); same day §12bu: ROOM TYPES THAT DIFFER ONLY BY A NUMBER — Josh's agent: the console saved "Corridor (5x)" as "Corridor (7x)" and called 7x → 5x "already so"; the room-type lookup kept LETTERS ONLY, so a "(5x)" type was read as its "(7x)" twin EVERYWHERE (day plans, workload, Room List, console) — the key now keeps digits (`rules.ts`), copies keep the floor-crew rule and a new `kindOf` (`settleNumberedCopies`, `linkCopiedType`); on live data 5-day rooms now come off the weekend; before that §12bt (2026-12-22): CATCHING UP A NEW SESSION — no code change: Josh asked for "the most updated OpsMatrix guide and all the latest information on this project and scheduling strategies" to brief a new agent; §12bt is the START-HERE for a fresh developer session (how a cloud session releases, what is owed, what is waiting on Josh, what must stay out of this public repo), `AGENT_GUIDE.md` gained playbook E0 — the house rules for a schedule; before that §12bs (2026-12-18): WHY A ROOM IS RED — Josh: "a room N-804 will not turn blue from red in space, and I don't know why"; the cause on his data is NOT known (the live site cannot be reached from here) — the room panel now says it in full ("Red on the map until this is filled in: … — 'Other' does not count as a room type") and the console's `room` answers `redOnMap` / `missing`; before that §12br: THE SPACE REPORT — Josh: "is there a finalized space report we can do that prints out room number, room name, room type, fixtures and square footage?"; Exporting → **🖨 Space report — print or PDF**: the selection's rooms in five columns, grouped by building · floor with totals, as a preview, a browser print, and a PDF of real text (`spaceReport.ts`, `spaceReportPdf.ts`, `SpaceReport.tsx`); before that §12bq: A PRINTED SCHEDULE IS FULL-SIZE PAGES — Josh: "sometimes they'll be like 10 pages long and that's OK… but when I go to print them, they are just really small and hard to read"; a day's sheet was ONE sheet however long and the PDF shrank it onto one page — now `PrintSchedule.tsx` measures it and cuts it between rows into real Letter pages (`printPages.ts`), numbered across the whole print-out; and the client schedule export lost its Stop # column; before that §12bp: THE EXPORTS SAY THE EXACT ORDER — Josh: "even if they repeat a room, they don't just need to know it repeats, they need to know when"; the client schedule export gains **Order** (1, 2, 3… down each day, a round's return visit counted where it falls), **Visit** and **Start Time**, the workbook's Daily List gains **Order**; before that §12bo: THE AGENT CONSOLE, THIRD BATCH — Josh: "I wanted to be able to do everything"; 32 more commands in `agentConsoleMore.ts`: SCOPE (room types, tasks, duties, breaks, the account's General Clean, the procedure — Admin only, saved to the rulebook with every room and schedule brought up to date), shift hours, workers, department colors, SPLIT and UN-MERGE a room, Max Floor Care / Sanitation / Policing schedules, the exports and the workload as data; before that §12bn: THE AGENT CONSOLE, SECOND BATCH — Josh: "can the command console do every single feature that the app has?"; not yet, so 20 more commands: a day's timed sheet, the week, tasks / shifts / workers / history reads; a schedule's shift, worker, color, weekend switch, even-out, what it does in a room (helpers), duties; a room's day picks and its own tasks; add / copy / MERGE rooms; and History's undo (`agentConsole.ts`, `MapsApp.runBatch` now saves the floor maps and side stores a merge or undo touches); before that §12bm: THE AGENT CONSOLE — Josh: "an ultimate game controller… it doesn't actually have to navigate to make changes and click on things"; a new hub page (menu → **Agent Console**, `#console`) and `window.opsmatrix.run(commands)` on every hub page: a JSON list of commands — read schedules / rooms, create / rename / delete / reorder / fill schedules, change room details — run through the app's own actions, ALL OR NOTHING, check-only mode, one History entry per saved list (`agentConsole.ts`, `AgentConsole.tsx`); before that §12bl: SCHEDULES ARE NOT UNDONE BY SOMEBODY ELSE'S WORK — Josh: "I need to find a way to make sure old schedules don't get updated and delete new ones just because the whole thing was updated"; a partner's tablet that had worked in Max Space connected and the schedules being built went back to an older state (old room order, a deleted schedule back, rooms back on schedules). Five holes closed, each with a test that fails on the old code: a schedule's room order now belongs to whoever REORDERED it; a deleted schedule only returns if somebody WORKED ON it; the last-agreed copy is kept under its own hash and checked before use, and without one the organization's schedules stand; the sync bookkeeping is stored with the data and never ahead of it (`public/storage-room.js`); a page holding an older copy in memory combines instead of overwriting (`classicStore.saveClassic`). WHICH hole the live incident went through is NOT known — it could not be seen from here; before that §12bk: THE ROOM LIST STAYS PUT — Josh: "my partner was entering and editing information inside of Max Space and he said the screen jumping was really bad today"; any change in the NUMBER of rooms (a room added / merged / split / deleted, on either tablet) re-filtered and re-sorted the Room List from nothing and cut it back to its first 200 rows, losing the row and the typing — now only a new filter / search / sort does (`heldList.ts`, `usePlace.useRowStaysPut`); before that §12bj: THE CLIENT'S OWN VALUES + THE WEEK IN THE EXPORTS — the client's project person sent a workbook of values to keep the same in both systems (campuses, buildings, lookup values, task activities); Exporting → "The client's own values" loads it, matches our room types / floor types / tasks to it, and the schedule exports are written A DAY AT A TIME (Josh, later the same day: "something that's like the daily list… a whole five days of cleaning tasks and rooms, or seven days' worth") — the per-schedule client sheet is Monday's list, then Tuesday's…, and the workbook's first sheet is "Daily List" — with the client's words in EXTRA columns (`clientValues.ts`, `exportData.DAILY_LIST_HEADERS`); before that §12bi: A SCHEDULE IS CALLED BY ITS NAME ONLY — Josh: "I don't want a number to show up for the order I was creating… the two numbers are confusing"; `classicStore.schedName` everywhere a schedule is shown (lists, map, print, file names, History) — `num` stays in the data and in the Excel exports' "Schedule #" column; before that §12bh: A SCHEDULE'S HOURS ARE THE PAID CLOCK — the row's hours added the unpaid lunch and were judged against 8, so every schedule read ~30 min heavy and red when it fitted; now rooms + PAID breaks out of the paid hours, "7.8h of 8h" (`schedList.paidClock` / `hoursTone`, `HoursBar of=`); before that §12bg: THE SCHEDULES TAB IS A SHORT LIST WITH A FILTER, AND 32 SCHEDULE COLORS — Josh: "I have to look at all these schedules at once and scroll for like ever… I'd like a filter option… we need way more color options for schedules and the differentiation of schedules"; each schedule is a one-line row that opens on a tap, a find / Shift / Building / Floor / Kind / Show / Sort bar (`schedList.ts`), a 32-color palette + any color + "Give each its own color" (`schedColors.ts`), and the map's Rooms show → **Schedule**; before that §12bf: ELEVATOR LOBBIES BROKEN OUT LIKE CORRIDORS — Josh: "no vacuuming or floor stuff should be assigned to a general cleaner — that's broken out in the floor care engine"; new built-in room type **Elevator Lobby** (`elevator-lobby`, Circulation, after Lobby): mopping/vacuuming skip it, Machine Scrubbing + Dust Mopping come with it; a saved rulebook is brought up ONCE (`rules.ts` `breakOutElevatorLobbies`, stamp `Rules.elevatorLobbies`), rooms typed Lobby and NAMED like an elevator lobby are retyped once (`classicStore.retypeElevatorLobbies`, `typeFix`); before that §12be: FIXTURE TIME — Josh: "3 minutes per fixture for rest room… only 1 minute if it's assigned to any other room type"; `computeMinutes` adds `fixtureCount × the room type's minutes per fixture` as its own line on top of General Clean (`rules.ts` `fixtureLine`/`fixtureMinFor`; optional `RoomTypeRule.fixtureMin`, absent = 3 on a restroom type, 1 on every other — no migration); set per type in Scope → Room types → Fixtures; EVERY ROOM WITH A FIXTURE COUNT GAINED TIME and every schedule holding one grew; before that §12bd: THE APP STAYS WHERE YOU WERE — Josh: "somebody will be working on something and then the app just randomly refreshes or reloads and it takes them out of what they were doing"; (1) NOTHING another device does restarts the hub page any more — every synced store is re-read in place (duties, floor care, routes, calibration sets used to force a reload); (2) a page that DOES start over (refresh, the iPad reopening the app, a restore, an import) comes back to the same page, floor, zoom, open room with its unsaved edits, schedule being edited on the map, filters, search, sort and scroll (`place.ts`, `usePlace.ts`); (3) classic's Max Team / Admin Settings come back to themselves after a reload instead of being thrown to Max Schedules; §12bc: 🏛 DEPT OUTLINES NO LONGER FREEZE THE MAP — Josh's photo of "This page isn't responding" on Max Schedules had Dept outlines on: every border on the floor was redrawn on every save, a whole-floor pass per department; now worked out in each department's own area, in 4 sweeps instead of 2r, and remembered until a shape / department / color changes — same lines, to the point; §12bb: THE SPEED-UP — with real schedules in the workspace the app froze for seconds on every tap (Josh: "We can't operate like this"); the cause was the room-type look-up, redone as an index; plus a room-by-id index, remembered day-plans, saves that no longer copy the floor pictures, a sync check that skips untouched stores, and Room List search that redraws once per word — NO behaviour change, measured on a made-up hospital-sized workspace only; §12ba: 🔎 FIND A ROOM — a box at the top of both maps (Max Space · Map View, Max Schedules · Map): type a room number, tap the match, the map goes to its building and floor, slides it into sight, picks it and drops a pulsing 📍; §12az: DAY-BY-DAY SCHEDULES, STEP 1 — a schedule's days (5-day · 7-day · any days) now decide a sheet and a time bar for each day; room types' and tasks' "how often" put each room and task on its days, picked by the app to keep the days even and remembered; a weekend check-off ("exactly the same as weekdays" or the weekend follows the room types); the print is a stack, one sheet a day; step 2 — weekend coverage schedules — NOT built; §12ay: ! NOTES + THE ROOM PANEL + RECENTLY USED FIRST — a red ! on the map, in the Room List and in the panel wherever a room has a note, written and ✕ cleared in all three places; a note on a whole schedule (not printed, not exported); Max Space's room panel has every field together at the top and Save always on screen; room type / fixtures / department drop-downs open with ★ Recently used; §12ax: ⇄ CHANGE ROOM TYPE — the Room List gives every listed room one room type in a single step (filter Floor 1 + Exam Room → Exam Room 5X), one save, one History entry, ↶ Undo; hand-added tasks kept, rooms stay on their schedules; §12aw: ↻ ROUNDS — a space task can be done on rounds instead of with the room's clean: a start-of-shift round, rounds at set clock times, the end-of-day round; each round is its own visit, counts the task's minutes again, and a set time takes its place in the day's running order; §12av: ⧉ MERGE FROM THE ROOM LIST — tick the room that stays, then each room to add; allowed only when the rooms touch on the floor map, by the map's own test, no "merge anyway"; §12au: ROOMS SHOW — Max Schedules' map can label each room with its room type or its name instead of its number; §12at: ▤ ROOM DETAILS — ON / OFF — a switch on Max Space's map and on Max Schedules' map that stops a tapped room's side panel from opening; §12as: 📍 WHERE — the Room List says where each room is (its lettered map square + the rooms it shares a wall with) and the Map View can draw the same squares, so an agent can find "the west corridor up to the lobby" from the list; §12ar: ▦ SPLIT + ⤺ UNMERGE — on Max Space's Map View a room turns into squares that follow its shape, the squares picked together become new rooms (number + square feet typed or worked out), the room keeps the rest and the new rooms stay on its schedules; a merge now REMEMBERS the rooms it was made from (`mergeParts`), so ⤺ Unmerge brings them all back any time later; History can now undo a merge; §12aq: THE HISTORY LOG — every change to rooms and schedules is written down (who, when, each field before → after) inside `opsmatrix_v7 → settings.changeLog`, both iPads' entries in one list, and the Admin-only **History** page undoes ONE entry without touching anything done since; `commit` in MapsApp now saves exactly once per change, outside React's state updater; §12ap: BUILDING-SYSTEMS ROOMS — plumbing, fire alarm, boiler, electrical, data, shafts… are typed as rooms EVS does not clean and filed under the department "Mechanical" by the app itself (once per room), and every room EVS does not clean is a SOLID DARK-GREY block on every map; §12ao: ROVER MIC — a running session is NEVER restarted by the app: a room change keeps it, a closed room lets it rest 15 s for the next one, the tap-to-rescue restart is gone, drop-downs no longer pause it, a long-silence end is not switched straight back on; §12an: ▭ DRAG TO SELECT STARTS ON and now also works in ⎘ Clone, ✎ Rename and on the Max Schedules map — one switch for all four; §12am: 🏷 DEPARTMENTS — ▭ Drag to select: press and drag a box across the map to pick a whole group of rooms, then pick or name their department; §12al: THE ROOM LIST EDITS EVERY FIELD IN ITS ROW (drop-downs for everything that can be picked; new Task / Show / (not set) filters; ☰ List these rooms from the Map View), FIXTURES AND DEPARTMENT ARE PICKED EVERYWHERE, ROVER HAS ✕ Cancel — don't save AND ✕ Cancel & Exit, AND ROOMS TYPED Storage FROM A NAME LIKE "ELEC CLOSET" BECOME Electrical Room / Mechanical ONCE, ON EVERY FLOOR; §12ak: ROOMS EVS DOES NOT CLEAN — shell space, mechanical, electrical, telecom, shafts, roofs, anything with Cleanable unticked — COUNT AS COMPLETE AS THEY STAND on every floor: never red, never ⚠ for being on no schedule; a computed rule, nothing stored; `AGENT_GUIDE.md` added the same day — the complete how-to-use-the-app guide for an AI agent USER: every screen, button and workflow, written from a crawl of the running app; KEEP IT IN STEP when a screen's wording or a feature changes; §12aj, later the same day: ⧉ MERGE — THE SCHEDULER LOGIN CAN MERGE, A CORRIDOR CAN GO ALL THE WAY AROUND OTHER ROOMS, "MERGE ANYWAY" FOR ROOMS THAT DON'T TOUCH, one tap per room; §12ai: ROVER MIC — IT DID NOT COME BACK AFTER AN INTERRUPTION, AND DID NOT WORK AT ALL ON THE PARTNER'S IPAD: one recognizer, starts wait their turn, every failure says why and what to do, a keyboard-mic box as the way round; §12ah, 2026-12-08 late: THE PRELOAD — the 71 approved room types are the built-in room types (grouped pickers), each shift has its own break and lunch, shift hours brought in; no processes; §12ag-2, same evening: Rover mic went deaf after a field was tapped and 🎤 off/on did not bring it back; "the same command twice" was dropped — fixed, the timed restarts REMOVED; §12ag: ROVER VOICE TIGHTENED AFTER A BAD DEMO — the trigger word is the field ("room number L 123", "room name elevator three"), the mic no longer waits for the iPad to call a sentence finished, 📋 Copy what the mic heard; OpsMatrix is now INTERNAL-ONLY, not a client tool; §12af: create-teammate v3 confirmed working on production (`ready:true`, `key:"new"`); earlier — §12af: create-teammate v3 — tries both Supabase key kinds, shows the real reason on the card, `?check=1` self-check; ＋ ADD A TEAMMATE — the Admin makes a login inside the app (`AddTeammate.tsx`, `teammate.ts`, Edge Function `create-teammate`, WHICH JOSH MUST DEPLOY ONCE PER PROJECT); TWO IPADS — installable from Safari's Add to Home Screen; `director` = Admin, `supervisor` = Scheduler (no Scope / Admin Settings / importing / deleting — screens + `roleGuard.ts` + migration `0007_scheduler_login.sql`, WHICH JOSH MUST RUN); real offline: the whole app saved on the device by `public/sw.js`, a tablet with an expired sign-in opens and keeps its work, unsent work is never swept, uploads by itself on reconnect. §12ae: THE SCHEDULES EDITION — the sign-in sites build with `VITE_AI=off` + `VITE_FOCUS=schedules`: no AI anywhere, only the schedule-building pages, opens on Max Schedules; `src/pro/edition.ts`; the demo stays the full product. §12ad: ROVER VOICE REBUILT — the mic closes itself, truthful mic state, "Heard: …" + ↩ Undo, `roverVoice.ts`; TWO TABLETS EDITING AT ONCE — the sync engine combines both devices' changes room by room instead of asking "mine or theirs" (`workspaceMerge.ts`, `syncBase.ts`, migration `0006_push_workspace.sql` — **NOT YET RUN on Supabase, NOT YET MERGED: branch `claude/quirky-darwin-1p37cd`**); plus the state-of-the-repo audit: what is live where, the two open PRs, and the previously undocumented Clone + Compass). Earlier 2026-11-02 (§12ac: GENERAL CLEAN AS ITS STEPS — the account's one list of steps, the room type's ISSA time divided into each step's share plus a baseline (`gcBreakdown`), steps switched off/on per room in the Max Schedules sidebar (`stepsOff`), schedules follow Scope changes (`refreshScheduleCoverage`), à la carte types, the printed sheet lists the steps + a "Show minutes" switch; plus the END-OF-DAY ROUND, ✎ RENAME ROOMS and CHECK THE NUMBERS). Earlier 2026-10-12 (§6: FLOOR WORK FOLLOWS FLOOR TYPE — a space task's `autoForFloor` trigger + `floorSkipTypes`, Mopping/Vacuuming at ISSA 540 rates, `applyFloorType` swaps them on a floor change). Same-day earlier (§6: GENERAL CLEAN = THE ROOM TYPE'S FORMULA — by size / fixed / both, typed in the hospital's own unit, ISSA defaults, included-in-General-Clean lists, no floor-type effect, no minimum, Duplicate type, automatic migration of saved rules and the operator's issa-* workaround). Earlier 2026-09-29 (§12aa: SCHEDULES EXPORT — a five-sheet raw workbook (schedules, timed room stops, per-task minutes, discharges, breaks) so a client's own system can re-create every schedule; third tile in Admin Settings → Exporting). Earlier 2026-09-25 (§12z: SCHEDULES-MAP FIXES + DEPARTMENTS — per-tap zoom reset killed, live schedule bar while assigning, Save button on the room sidebar, and the department system: select-and-assign with colors in Max Space, department outlines on the Schedules map — one border per contiguous cluster of rooms sitting ON the rooms' own walls, not per-room boxes and never a halo; a department split by a corridor gets a border per side, and a wall two departments share draws once, hatched between their two colors). Earlier 2026-09-23 (§12y: SUPABASE DATA API GRANTS — migration 0005 makes table grants explicit ahead of Supabase's 2026-10-30 auto-grant removal, plus the every-future-migration convention). Earlier 2026-09-13 (§12x: DEPARTMENT EVERYWHERE — Map View sidebar field, Rover voice "department imaging" with walk-sticky carry, CAD import names the usages Scope doesn't know). Earlier 2026-09-12 (§12w: THE STRUCTURED CAD IMPORTER — a facilities-managed DXF is TRANSCRIBED, not detected: closed space polylines + block-attribute room tags become exact rooms with numbers, names, Scope types and true square footage; proven end-to-end on a real 859-room hospital DWG→DXF in 2.2s with zero AI calls). Earlier 2026-09-05 (§12v: STEP 3 OF THE "$30M FEEL" — whole-hub consistency: dark-scheme native controls (selects/checkboxes/time inputs on the input glass everywhere) + the staggered `arrive` entrance on every card family, driven by a full screenshot survey of every hub screen). Earlier 2026-09-04 (§12u: THE 3D SHOWCASE VIEW — orthographic extruded matrix on every map page with a spin-and-settle load animation; iso3d.ts pure projection + Map3D.tsx canvas renderer, 3D/2D toggle in the zoom stack, taps stay exact via affine unprojection. Same-day earlier §12t: THE MOTION SYSTEM — app-wide tactile press/hover physics: spring-rebound presses via the independent `scale` property, delayed room hover bloom, settling panels; `src/motion.css` loaded after each app's stylesheet, press-depth-only injection for classic which keeps its own om-ease language). Earlier 2026-09-03 (§12s: DENSE-SHEET ROOM DETECTION — label-bubble suppression, door/window gap sealing, tiled high-res AI reading with cross-tile merge, scale-aware snap; ≥92% measured on the Franciscan Lafayette benchmark via the new bench/ harness). Same-day earlier (§12r: PRODUCTION LIVE at opsmatrix.pages.dev; corridor-sliver snap guard; baked neon maps for iOS parity; CLIENT SCHEDULE EXPORT — the client's xlsx template value-patched byte-faithfully, Scope break schedules + per-schedule day pills/hours/break picker). Earlier 2026-09-01 (§12p: ROVER MODE — full-screen voice space validation, on-device speech + local grammar, instant per-room saves; §12o: WITH-info uploads go edit→ship with locate+crop and merge-sum — no calibration; Import modals portal out of the header trap; §12n: THE DEEP THEME — hub-wide futuristic glass/glow aesthetic matching classic, building picture tiles with Josh's 8 renders; §12m route-engine fixes: Max Schedules crash on shipped routes, one floor per sanitation route, engine-owned editing). Earlier 2026-08-31 night (§12m: the two new route engines — MAX SANITATION (soiled-utility routes priced by real distance from a dock pin) and MAX POLICING (the porter shell); building-first hierarchy on every map + a persistent left menu on every hub page; Scope rework — per-occurrence non-space tasks with qualifiers incl. travel time, counted discharges in Max Schedules, formula mop/vacuum toggles, General Clean visible and deletable, colour-coded tasks instead of the sponge icon; Max Floor Care opens straight into the builder with Needs / Does-not-need and dust-mop↔machine-sweep exclusivity; EVERY plan upload now ships through the Calibration Editor with data preloaded; migration 0003 + 0004 for the two new synced stores). Earlier 2026-08-28 evening (§12g: Admin Settings → Exporting — scoped Excel exports in two formats with a test-proven re-import round trip; plan upload now OPENS with the calibrate-or-read question; importer learned Priority/Cleanable/Notes columns + applies Fixture Count + round-trips the three floor labels). Same-day earlier: staging UX punch list §12f: Max Space rebuilt in the hub — Explorer + Room List + editor with floor type/fixtures/priority 1-2-3/cleanable + duplicate/edit/delete; universal ‹ Back button across classic+hub; Rooms list-scheduling tab + schedule color picker + plain-language room sidebar; Floor Care map picking; Max chat full replies + date awareness + prompt caching; calibration path restored; dashboard/calendar tile fixes). Earlier refresh 2026-08-26 (production hardening pass §12e: cloud mode with Supabase auth/MFA/sync + server-side Claude proxy + Cloudflare pipelines — ALL dormant without env vars; xlsx 0.20.3 security update; workspace backup; see PRODUCTION_READINESS_REPORT.md, PRODUCTION_ROADMAP.md, SETUP_PRODUCTION.md). Purpose: drop this file into a fresh AI chat (or hand to a developer) and continue seamlessly. Everything below is current, verified, and deployed. If you are an AI session working on this repo: update this file before your session ends whenever you ship meaningful changes.*

---

## 1. WHAT THIS PROJECT IS

**(2026-12-08, Josh: OpsMatrix is now INTERNAL-ONLY — a front-loading tool for space inventory and schedule building, no longer shown to clients. The management pages were stripped for that reason, §12ae.)** OpsMatrix is Josh Wakely's hospital EVS (Environmental Services) operations platform: import magicplan floor scans, auto-detect rooms, calculate cleaning workloads from healthcare production rates, and build visual staff schedules on the floor plan. Josh is demoing it to potential clients; the guiding UX principle throughout: **a 60-year-old EVS manager who barely uses computers must be able to run it without training.** No hover tooltips ever (Josh's explicit rule). Consumer-tile aesthetic.

## 2. LIVE LINKS (GitHub Pages, auto-deploys on every push to main)

| URL | What it is |
|---|---|
| `https://jwakely08.github.io/opsmatrix-scheduler/classic.html?demo=1` | **THE DEMO LINK.** OpsMatrix Classic, self-seeding lived-in demo |
| `https://jwakely08.github.io/opsmatrix-scheduler/classic.html` | Classic without seeding (never touches saved data) |
| `https://jwakely08.github.io/opsmatrix-scheduler/maps.html` | Max Schedules hub (Map + Schedules tabs) |
| `https://jwakely08.github.io/opsmatrix-scheduler/maps.html#spaces` | Max Space — Map View (room editing) |
| `https://jwakely08.github.io/opsmatrix-scheduler/maps.html#scope` | Admin Settings — Scope (rules manager) |
| `https://jwakely08.github.io/opsmatrix-scheduler/classic.html?fp=1` | Deep link straight to Max Space → Floor Plans |
| `https://jwakely08.github.io/opsmatrix-scheduler/` | The older React scheduler app (still deployed, largely superseded) |

- Repo: `https://github.com/jwakely08/opsmatrix-scheduler` (public — required for free Pages)
- Local folder: `F:\ops matrix` (git repo, Windows, **no system node** — use portable node at `F:\Claude\tools\node`)
- GitHub CLI: `C:\Program Files\GitHub CLI\gh.exe`, authenticated as `jwakely08` (repo+workflow scopes)
- CI: `.github/workflows/deploy.yml` — push to main → tests → build → Pages deploy (~35s)

## 3. THE THREE SURFACES (architecture)

**A. OpsMatrix Classic** (`public/classic.html`, ~1MB, fully self-hosted — no CDN) — Josh's ORIGINAL v5 app (Max AI assistant, Dashboard, Max Space/Calendar/Inspections/Logs/Reports/Notes/Team, Admin Settings). Built by `npm run build:classic` which takes the **untouchable archive** `opsmatrix-v5-maxplans.html` (614KB, NEVER modify it) and injects three scripts before/after body:
  1. `scripts/out/fusion-core.js` — IIFE bundle of `src/bridge/fusionEntry.ts` (parsers + geometry pipeline + demo builder), built by `vite.fusion.config.ts`
  2. `scripts/fusion-seed.js` — demo seeding, runs BEFORE the classic app's script (order matters: seeding after loses a race with Classic's save effect)
  3. `scripts/fusion-ui.js` — DOM injections into Classic (see §7)

**B. The Hub** (`maps.html` → `src/pro/*`) — React page, dark theme matching Classic. Renders three distinct views by URL hash:
  - no hash = **Max Schedules** (tabs: Map, Schedules) — Classic's "Max Schedules" nav button is rewired to navigate here
  - `#spaces` = **Max Space — Map View** (standalone; Classic's Floor Plans tab is hidden and replaced by an injected "🗺 Map View" button)
  - `#scope` = **Admin Settings — Scope** (standalone; Classic's Admin Settings → "scope" sub-tab is rewired here)
  - `#workload` = **Workload Intelligence** (standalone; injected "workload intelligence" sub-tab in Classic's Admin Settings — see §12a)
  It is a SEPARATE DOCUMENT from Classic on purpose: no in-memory state races — it reads/writes localStorage directly, Classic reloads fresh when you navigate back.

**C. Old React scheduler** (`index.html` → `src/App.tsx` etc.) — the earlier map-first app with its own storage (`opsmatrix_sched_v1`), Supabase schema (`supabase/migrations/0001_init.sql`, multi-tenant RLS, never activated — Josh never made the Supabase account), PWA manifest. Superseded by A+B but still deployed and tested.

## 4. DATA STORES (all localStorage, per-origin)

| Key | Owner | Contents |
|---|---|---|
| `opsmatrix_v7` | Classic | `{spaces, employees, schedules, logs, inspections, notes, importHistory, shifts, settings}` |
| `opsmatrix_v7_plans` | Classic Max Plans | `[{id, building, floor, img (SVG dataURL), w, h, rooms:[{spaceId, pts}]}]` |
| `opsmatrix_v7_demo_stamp` | fusion seed | current: `classic-demo-v4:<dxflen>:<csvlen>` |
| `opsmatrix_fusion_rules` | Scope manager | the Rules object (see §6) |
| `opsmatrix_fusion_nonspace` | hub | `[{id, name, hours, scheduleId, roomIds[]}]` non-space task instances |
| `opsmatrix_fusion_aliases` | importer + WI | approved source-name → room/floor type mappings (`{roomTypes:{}, floorTypes:{}}`) |
| `opsmatrix_fusion_floorcare` | Max Floor Care | `{schedules:[FcSchedule], projects:[FcProject]}` (§12c) |
| `opsmatrix_fusion_planstudio` | Calibration Editor | `[StudioSet]` — the editable calibration sets (§12j) |
| `opsmatrix_fusion_routes` | Max Sanitation + Max Policing | `{sanitation:[SanRoute], policing:[PoliceRoute]}` (§12m) |
| `opsmatrix_max_api_key` | fusion (both pages) | dedicated API-key backup slot — see below |
| `opsmatrix_sched_v1` | old React app | its own AppState (irrelevant to Classic) |

The user's Anthropic API key lives in TWO slots (fixed 2026-08-24 — Josh's key "kept getting rejected"): `opsmatrix_v7 → settings.maxApiKey` (what the archive's Max AI reads/saves) **plus** the dedicated backup `opsmatrix_max_api_key`, which Classic never rewrites. Classic's save effect rewrites ALL of `opsmatrix_v7` from memory, so a key saved by a fusion overlay (or wiped by a demo reseed) used to vanish; now `healApiKey()` (classicStore, run at every maps.html entrance) and the same heal in `fusion-seed.js` (pre-app on classic.html) put the backup key back before the app loads, and both demo reseeders carry the key across a reseed. `loadApiKey`/`saveApiKey`/`healApiKey` in `classicStore.ts`, `getApiKey`/`setApiKey` in `fusion-ui.js` — all read v7 first, fall back to the backup, write both. **Never commit, bundle, or default a key anywhere in this repo**, and never load third-party scripts from a CDN into pages that can see it — pdf.js, SheetJS, and (since 2026-08-24) React, ReactDOM and Tailwind are ALL vendored (`scripts/copy-vendor.cjs`; `make-classic.cjs` rewrites every cdnjs tag and refuses to build if any CDN reference survives).

**Space schema** (Classic + fusion extras): `{id, roomNumber, roomName, building, floor, department, roomType (label e.g. "Patient Room"), floorType, squareFeet, fixtureCount, estimatedCleaningMinutes, assignedScheduleId, visualPts:[{x,y}] (plan pixels), visualPlanId, spaceTasks:[our task ids] (fusion), vacuumDaysPerWeek (fusion), importSource:'magicplan-scan', updatedAt}`.
**Floor types** (exactly three + empty): `"Carpet" | "Hard floor — finished" | "Hard floor — unfinished"`; empty string = missing → room renders RED in Map View. `FLOOR_TYPES` const in `classicStore.ts`.

**Schedule schema**: `{id, num ('101'...), name, shift ('1st Shift'|'2nd'|'3rd'), employeeId, employee, color, targetHours, spaceOrder:[spaceIds], roomTasks:{spaceId:[classic task ids]}, tasks, notes, projectNoteId? (auto project schedules), createdAt, updatedAt}`.

## 5. THE TASK-OWNERSHIP MODEL (the most important concept)

- A **SPACE** owns its required task list: `space.spaceTasks` (our task ids; the General Clean is implicit where its type has one — §6 and §12ac) and, since 2026-11-02, `space.stepsOff` — the General Clean steps this one room leaves out (toggled in the Max Schedules room sidebar). Edited in Max Space — Map View.
- A **SCHEDULE** owns which of those tasks it covers per room: `sched.roomTasks[spaceId]` (classic-vocab ids). `'general-cleaning'` present in that list = **primary coverage** (the base clean). Exactly one primary per room, enforced by `setCoverage()` in `src/pro/classicStore.ts` (it demotes any other primary, which keeps only its extra tasks).
- A room may be on MULTIPLE schedules with different tasks — that's how a floor tech runs the corridor while an EVS worker high-dusts it. On the map such rooms render **two-tone**: primary color + 45° diagonal stripes of the second schedule's color (SVG `<pattern id="st-<hex>">`).
- `space.assignedScheduleId` mirrors the primary schedule (keeps Classic's own screens coherent).
- Vocab bridge (`rules.ts`): ours ↔ classic — `auto-scrub↔floor-scrub`, `dust-mop`, `high-dusting`, `burnish` (custom), `trash-pull`; primary adds `general-cleaning` + (`wet-mop` hard / `vacuuming` carpet).
- `uncovered(data, rules, space)` → `{baseUncovered, tasks[]}` drives the "⚠ Unassigned Tasks" report and the "Has unscheduled tasks" filter.
- **Key interaction flows (hub Map tab):** click room → sidebar: "This room needs" chips (⚠ on uncovered), coverage rows per schedule with task chips, "+ Add to schedule" button → inline colored schedule list → tap = instant add (`setCoverage(..., keepEmpty=true)` — the keepEmpty flag exists because an explicit add with no remaining tasks must still create the row). Legend (bottom-left) click a schedule → its rooms highlight, click rooms to add/remove (add = take over base clean), sidebar opens simultaneously.

## 6. THE RULES ENGINE (`src/pro/rules.ts`, storage `opsmatrix_fusion_rules`)

- **General Clean = the room type's formula (Josh, 2026-10-12 — supersedes the per-floor-type rates).** Each `RoomTypeRule` carries `method` (`size` = sq ft ÷ rate · `fixed` = fixed minutes per room · `both`), `fixedMin`, ONE stored rate `sqftPerHour` plus `rateUnit` (the unit it was typed in: sq ft/hr, sq ft/min, min per 100 sq ft, min per 1,000 sq ft — display only), `issaCategory` (for "Reset to ISSA") and `includedTasks` (what its General Clean already covers — default Trash Pull, Mopping, Vacuuming). **Floor type never changes General Clean; there is no minimum per room** (`general.minMinutes`, `hardSqftPerMin`/`carpetSqftPerMin`, `mopIncluded`/`vacuumIncluded` are retired — kept only so saved data round-trips and migration can seed rates). **No per-room overrides**: a room needing more gets an extra task; a room that differs gets its own type (Scope "Duplicate type" copies formula + included list + extras; rename takes the rooms along via `renameRoomTypes`). Engine: `gcFormula` / `gcMinutes` (unrounded) / `gcText` → the ONE General Clean line "Office: 152 sq ft ÷ 4,250 sq ft/hr = 2.1 min" (minutes line label `General Clean — …`; printed sheets show it beside the General Clean chip via `DocRow.generalClean`, one task per line); `requiredTasks` drops included tasks (so they never price, schedule or report uncovered), `rawSpaceTasks` is the stored list for editors, `includedConflicts` flags rooms still listing one (pickers show "✓ in General Clean" / "⚠ … tap to remove"; Scope offers "Take it off those rooms" → `stripIncludedTasks`); `autoTasksFor` never returns an included task. Defaults = ISSA 612 midpoints (`ISSA_CATEGORIES`, os.xiri.ai/blog/issa-612-cleaning-rates-explained): General office 4,250 · Conference 3,500 · Lobbies & corridors 5,500 · Elevator 600 · Restroom 1,000 · Break room/cafeteria 3,150 · Medical/clinical 2,150 · Laboratory 1,850 · Locker room 1,850 sq ft/hr; `ISSA_TYPE_CATEGORY` maps every built-in (clinical types → Medical/clinical; Corridor/Hallway/Stairwell/Lobby/Waiting → Lobbies & corridors; Storage + infrastructure → General office). New built-ins: Conference Room, Nurses Station, Break Room / Kitchen, Laboratory, Clean Supply / Med Room. **2026-11-02 (§12ac) supersedes "the ONE General Clean line":** the included list is the account's (`rules.general.includedTasks`, a type follows it or adjusts its own), two more methods (`tasks` = timed by its steps' own rates, `none` = à la carte), and the General Clean is divided up by `gcBreakdown` — the type's time is the whole, each step takes its share, the rest is the baseline; a room switches steps off via `stepsOff`.
- **Migration (`migrateRules`, run by `loadRules`; rules `version: 2`)**: a saved type without a formula gets its ISSA rate where ISSA applies (else the old hard-floor rate, shown in sq ft/min), its old `qualifierMin` as the fixed part ("both"), and an included list from the old mop/vacuum toggles. The 2026-10-12 operator workaround (5,500 sf/hr base + `issa-*` helper tasks) converts to per-type rates — each type takes the category of the helper that rode on it — and the helpers vanish from rules; `loadClassic` strips their ids from `spaceTasks` and schedule `roomTasks` (`stripIssaHelperTasks`). On hub load, migrated rules are persisted and every room whose stored minutes disagree is re-timed. Scope: one card per room type ("General Clean = [fixed] + sq ft ÷ [rate] [unit ▾]", live example at the median size of that type's rooms, ISSA match + Reset to ISSA, included-task toggles, extras, its own Save via `saveRoomType`); formula fields are admin-only (`canEditFormula`). Hey Max `set_room_type_rule` takes `general_clean_method`, `fixed_minutes`, `rate` + `rate_unit`, `reset_to_issa`, `included_tasks`.
- **Floor work follows the room's FLOOR type (Josh, 2026-10-12).** A space task may carry `autoForFloor` (`carpet` · `hard-finished` · `hard-unfinished`, via `floorKind`; blank floor reads as hard finished) and `floorSkipTypes` (room types the floor rule skips); non-cleanable types never get floor tasks. `autoTasksFor(rules, typeId, floorType)` = the type's `autoFor` tasks + the floor's, minus included tasks; `autoTasksForSpace` for a room. Built-ins: Mopping (`damp-mop`, 68.67 sq ft/min = ISSA 540 #429, 4,120/hr) on both hard floors, Vacuuming (`vacuum`, 47.62 = ISSA 540 #280, 2,857/hr) on carpet, both skipping Corridor/Hallway (floor crew's); stock types still list both as included in General Clean, so the trigger only bites where a type unticks them (Josh's Fairview data does, on every type). `taskSourceLabel` shows the ISSA source in Scope while the rate is untouched. A floor change goes through `applyFloorType` / `tasksAfterFloorChange`: the old floor's automatic tasks come off, the new floor's go on, everything else (manual adds/removals the change doesn't touch) stays; `applyRoomType` and `refreshAutoTasks` pass the room's floor. Scope's Space tasks rows edit the trigger (owned by the Space tasks section). `loadRules` gives saved built-in mop/vacuum without the fields the stock rule (a saved `[]` stays) and moves an untouched old stock rate (60 / 55, label unchanged) to ISSA. Tests: `rules.floor.test.ts`.
- **Room types — since 2026-12-08 the built-ins ARE the approved list** (`src/pro/approvedTypes.ts`, 71 types in 18 categories from Josh's "Approved Room Types" workbook, plus 7 older ones the workbook leaves out; §12ah). Every picker groups them by category (`RoomTypeOptions.tsx`). (History: 12 preloaded per Josh's 2026-08 spec with flat qualifiers; since 2026-10-12 each carries the General Clean formula above.) Custom types addable (name + frequency + ISSA match).
- **Space tasks** `{id, label, sqftPerMin|null, flatMin, autoFor:[roomTypeIds], addable}`: Auto Scrub (1/200, auto corridors+hallways), Dust Mop (1/150, auto corridors+hallways), Burnishing (1/100, manual), High Dusting (1/120, independently assignable), Trash Pull (2min flat). Custom addable.
- **Non-space defs** `{id, label, defaultHours}`: Discharges(2h), Sanitation Route(3h), Day Porter(8h). Instances get attached to schedules; room-linking optional.
- `computeMinutes(rules, space, {tasks?, includeBase?})` prices full rooms or coverage subsets; every number renders as plain-English lines. Any rules change → `syncSpaceMinutes` recalcs every space's `estimatedCleaningMinutes` (keeps Classic's displays consistent).
- `typeIdFromLabel` fuzzy-maps legacy labels (Bedroom→Patient Room etc. happens at import via `guessType` in fusionEntry).

## 7. FUSION-UI INJECTIONS INTO CLASSIC (`scripts/fusion-ui.js`)

- **⬆ Upload** button (first in Max Space's tab strip) → the ONE upload hub (see §12). Classic's own "Add Floor Plan"/"Upload First Plan" buttons are hidden; its "Import"/"Import Spaces" buttons are capture-rewired to the same hub; the old "⚡ Import magicplan Scan" injection on Max Plans is gone.
- "Max Schedules" nav button → capture-phase click → `maps.html`. "Max Floor Care" injected under it with a native-style SVG icon (nav-icon + nav-label spans — the yellow-sponge emoji is gone, Josh's ask 2026-08-24).
- Admin Settings "scope" sub-tab → capture-phase click → `maps.html#scope`. "Break Times"/"Turn Times" tab buttons hidden. "workload intelligence" sub-tab injected.
- Max Space keeps "Floor Plans" (view/calibrate existing plans) + injected "🗺 Map View" → `maps.html#spaces`.
- MutationObserver keeps injections alive across Classic re-renders. All buttons borrow Classic's own classNames.

## 8. GEOMETRY PIPELINE (`src/lib/geometry.ts` — battle-tested, don't casually rewrite)

`deriveShapesAuto(geometry, rooms)` is THE entry point: runs seal+extract at increasing heal tolerances, scored by labeled-face count then CSV-area agreement (CSV = ground truth for VALIDATION, never fabrication). Stages:
1. `analyzeOpenings` — for each DXF door/window insert, RAYCAST against actual wall material along candidate axes (nearest wall edges AND their perpendiculars; tightest two-sided hit wins — a T-junction door near a crossing wall's edge otherwise reads solid). Patch quads clamped to wall thickness, biased toward the wall if the insert sat inside material.
2. `sealingPatches` = door patches + endpoint gap healer.
3. `extractRoomFaces` — union walls+patches (clipper-lib, **StrictlySimple=true essential**), then faces = `boundingBox − wallRegion` DIFFERENCE (never read union holes — they come back self-touching/merged).
4. Face↔room assignment: one-to-one, by contained label text (fuzzy `matchLabel`) ranked by CSV-area agreement — survives duplicate names (real scan has 3 rooms named "Bedroom"). Unique-area rescue for missing labels; `hullClosureStrips` (inward-biased) for open scan sides.
- Real-scan results (locked in tests): Bedroom 420.25→421.41 (0.28%), Bedroom 141.53→141.46, Bedroom 71.84→71.96, Other 20.60→18.11 (magicplan counts doorway-threshold floor; tolerance = 5% OR 3 sq ft absolute, documented).
- `mergeShapes` unions rooms through their doorways (door patches as bridges; refuses if no connecting door); walls between merged rooms survive as holes.
- **Ground truth fixtures**: `test-fixtures/Test_project_-_1st_Floor.dxf` + `Test_project_Statistics.csv` are **Josh's REAL magicplan exports (READ-ONLY — never regenerate/substitute)**. History note: earlier fixtures were synthetic stand-ins I generated (fully disclosed + audited on 2026-08-05); Josh then provided the real files and everything was rebuilt/validated against them. **193 vitest tests green (`npm test`)**: parsers, geometry (incl. damaged-scan robustness), compute engine of the old React app, schedule-doc generation (§10), the AI plan reader (§11), and the CAD room-list importer + workload engine (§12a).

## 9. DEMO SEED (critical for Josh's client demos)

- `buildClassicDemo()` in `src/bridge/fusionEntry.ts`: imports the real scan (building "Demo Medical Center"), 10 employees (Maria Alvarez EVS Supervisor, Denise Carter [birthday in 3 days → dashboard reminder], James Okafor, Linda Tran, Robert Miller [Floor Tech, isProjectTech], Keisha Osei, Carlos Reyes, Angela Brooks, Sam Whitfield, Dorothy Nguyen; 1st/2nd/3rd shifts), 2 schedules (101 East Wing→Denise, 102 West Wing→James, 100% coverage), a manager note + a strip&wax project note (Classic auto-creates project schedule P01→Robert Miller + calendar entry + daily inspections).
- Demo floor types: Bedroom 1+3 Carpet, Bedroom 2 Hard floor — finished, **"Other" left empty ON PURPOSE** (the red fix-me room for demos). Bedroom 1 also carries `machine-carpet` in `spaceTasks` (v4) so Max Floor Care has an eligible room to demo under the stricter eligibility rule.
- Seeding entrances: `classic.html?demo=1` (via fusion-seed.js, pre-app) and `maps.html?demo=1` (via mapsMain.tsx, guarded: only reseeds stamped-demo/absent data, never real work). Stamp bump (`demoStamp()` — currently **v4**) forces every device to refresh. That's the reset lever. Both reseeders preserve `settings.maxApiKey`.

## 10. PRINTED DAILY SCHEDULES (added 2026-08-12)

`src/pro/scheduleDoc.ts` (+297-line test file) builds the document; `src/pro/PrintSchedule.tsx` + `src/pro/print.css` render it. Reached from the hub's Schedules tab; preview shows exactly what prints, print/save-as-PDF from there.

- Two-page sheet per schedule: room-by-room running order, then that schedule's rooms highlighted on the real floor plan.
- **No employee name anywhere** — any worker can be handed any schedule (rule locked in by a test).
- Each room lists the tasks OpsMatrix already holds for it, derived from the task-ownership model (§5), never typed in. A room shared by two schedules prints only its own tasks/minutes on each sheet.
- Rooms numbered by `spaceOrder` (tap order), with up/down controls to fix a mis-tap. No route arrows.
- Room **priority** (High/Medium/Low) is set during Max Space validation and prints as a colored chip; unset = Medium.
- **Breaks/lunches** are configured in Admin Settings → Scope, movable/shortenable/off per schedule; a break outside a schedule's shift is skipped; the clock stops for breaks so printed times are real. Tests cover the time walk, break placement, and midnight-crossing shifts.
- Non-space duties (discharges, routes, porters) print as their own block only when attached.

## 11. AI FLOOR-PLAN READER — "Read it with Max" (added 2026-08-13)

Claude Fable 5 vision reads any floor-plan **picture or PDF** into real OpsMatrix rooms. Code: `src/bridge/aiPlanImport.ts` (reader + sanitising), `aiPlanRequest.test.ts` (exact API request shape), `src/pro/AiPlanImport.tsx` (hub UI), `src/pro/planFile.ts` (file→image, PDF rasterising).

- **Two-pass reading**: Pass 1 asks WHERE the drawing sits on the sheet (cheap, schema-constrained bounding box, padded; rejected if sliver/whole-page). Pass 2 re-renders JUST that region at full resolution (PDFs re-rasterise from vectors via pdf.js viewport offsets; images crop, never upscale) and reads rooms from the crop. Falls back to the whole sheet on any locate/crop failure. This is what makes a real architect's sheet (title block, legends, drawing at quarter-page) readable.
- **Coordinate-scale rescue**: models sometimes answer in pixels/percent/0-1000 instead of the demanded 0..1 fractions; one divisor is detected across the whole answer and undone per-axis before validation. Zone-wrapper polygons (one shape containing several rooms' centres) are pruned.
- The upload is **INPUT ONLY**: OpsMatrix redraws the plan itself in the magicplan house style (white ground, dark wall mass, ~5in scaled walls); the source picture is never shown back. Printed square footages are trusted → plan scale from their median → arrives already calibrated. Rooms with no printed number stay BLANK for the manager (never faked from the name).
- Reply is schema-constrained; failures reported in plain English (rejected key, rate limit, no rooms found), never a status code. Fable 5 rejects sampling params and thinking config; browser calls need the direct-access header — the request-shape tests lock this in.
- **pdf.js is vendored to our origin** (`scripts/copy-pdfjs.cjs`, runs automatically in build/dev scripts) and lazy-loaded only when a PDF is picked — never a CDN, because the API key lives in the page's localStorage.

## 12. ONE UPLOAD FLOW + INSTALL AS AN APP (rebuilt 2026-08-24 per Josh's order: "the only place to upload anything in OpsMatrix, period")

- Uploading happens in exactly ONE place: **Max Space → "⬆ Upload"** — visible the moment Max Space opens, in Classic AND in the hub's `#spaces` header (`UploadHub` in MapsApp.tsx — same three tiles). Three options, all verified working in the browser:
  1. **🗺 Floor plan — picture or PDF**: ALWAYS read by Max via the API — there is no manual/trace path anymore. Classic's old Building/Floor form and the "read it with Max or upload as a picture?" choice are gone; the tile opens a single overlay (`openPlanUpload` in fusion-ui.js / the controlled `AiPlanImport` modal in the hub) with optional Building/Floor, the saved-key row, and one Choose-file button.
  2. **📊 Room list — Excel, CSV or raw data**: our §12a importer.
  3. **⚡ magicplan export — DXF + CSV**: the auto-detection pipeline.
- Every other road in: Classic's "Add Floor Plan"/"Upload First Plan" hidden; Classic's "Import"/"Import Spaces" buttons capture-rewired into the hub; hub `#spaces` header's three separate import buttons and `#workload`'s import button replaced/removed. `RoomListImportButton` is gone from WorkloadApp (its `ImportResult` screen survives, rendered by UploadHub).
- The API key UI shows a real saved state ("key saved on this device (…1234)") in the upload flow; the key itself is bulletproof now (§4).
- **PWA**: `public/opsmatrix.webmanifest` + icons + `public/sw.js` — Classic installs to taskbar/home screen. The service worker is deliberately **NETWORK-FIRST** (cache is offline fallback only; cache-first is the classic stale-build bug this avoids). Only same-origin GETs are touched; API calls never cached.
- The room sidebar has separate Room number / Room name fields, and incomplete rooms are flagged for missing number and name alongside floor type.

## 12a. CAD ROOM-LIST IMPORT + WORKLOAD INTELLIGENCE (added 2026-08-22)

A hospital CAD/location spreadsheet (Excel/CSV — e.g. a "Comprehensive Location Report") becomes normal OpsMatrix rooms in the ONE canonical dataset (`opsmatrix_v7.spaces`) — no floor plan required. List View, Max Schedule and Workload Intelligence work immediately; Map View stays honestly empty until a plan arrives and ATTACHES to those same rooms. Verified end-to-end in the browser against Josh's real 510-room export (NOT committed — see §15 privacy).

- **Importer** `src/pro/roomListImport.ts` (pure, heavily tested): weighted header-row detection (superset of Classic's own vocabulary + Gross/Net S.F., Cost Center, Department code vs description, Internal Handle, AHU, Space Definition, Floor Finish/Type); square-footage column SELECTION (picks the populated candidate — Gross when Net is all zeros — and records the choice); SCOPE-DRIVEN room-type classification (Josh's rule: "Scope determines everything"): approved alias → exact Scope match → `scopeTypeMatch` abbreviation matching against whatever room types Scope holds (add "Telemetry Room" in Scope and every "TELE. RM." classifies itself; ambiguous fits match nothing) → deterministic CAD-shorthand table (PAT. RM. → Patient Room, VEST. → Lobby, SOILED → Utility, VENTS → Mechanical...); `resolvePendingRoomTypes` re-tests Needs-Review rooms on every Scope change and page load, filling blanks only, never overriding; EVERY path that sets a room's type (sidebar, bulk validation, Max approvals, retro-resolve) goes through `applyRoomType`/autoTasksFor so the type's automatic Scope tasks (Auto Scrub + Dust Mop on corridors…) always ride along into the workload math; and Scope changes made AFTER setup propagate to existing rooms too — `refreshAutoTasks` (classicStore) moves rulebook-following rooms to a type's new automatic task list on every Scope commit while hand-customized task lists are kept (manual-edit-wins), with all minutes re-synced; floor-finish mapping to Classic's three floor types; blanks stay blank, nothing invented. **Upsert**: rooms matched by CAD Internal Handle, then System|Building|Floor|Room#|Name composite; re-imports update instead of duplicate, and a manager's hand-edit is never clobbered (`source.applied` snapshot). Full source row preserved under `space.source`.
- **Department identity ≠ name** (critical): identity from dept code (or name); a numeric code is never displayed as a name; blank-named-but-coded departments stay SEPARATE with stable display labels "Blank Department N" (`blankDeptLabels`) that are never saved as names; When a file has NO department columns at all (Josh's E-building export), a populated Cost Center becomes the department: the code is the IDENTITY (`departmentKey: "cc:<code>"`) and — **Josh's explicit call, 2026-08-22** — the description becomes the department NAME, deterministically title-cased out of CAD ALL-CAPS ("ONCOLOGY (7 EAST)" → "Oncology (7 East)"; `titleCase` in roomListImport.ts). A code with no description falls back to the stable "Blank Department N" placeholder; a junk cost center like "-" is no evidence, so those rooms stay unassigned; real department columns still outrank cost center. Renames during validation survive re-imports (manual edit wins; identity keeps the grouping).
- **Cleanability** (rules engine): `RoomTypeRule.cleanability` ("non-cleanable" on new built-in infrastructure types: Mechanical/Electrical/Data-Telecom/Shaft/Shell/Roof; new cleanable types: Stairwell, Elevator, Storage, Utility Room, Locker Room); per-space override; unknown type → "Needs review", never silently counted. `spaceCleanability`/`weeklyMinutes` (per-visit `computeMinutes` × room-type frequency; null = cannot calculate yet)/`estimatedFte` (weekly minutes ÷ productiveMinutes×shiftsPerWeekPerFte — the ORIGINAL surface-C staffing algorithm, defaults 420 & 5, editable) in `rules.ts`.
- **Workload Intelligence** `maps.html#workload` (`src/pro/WorkloadApp.tsx`, aggregation in `src/pro/workload.ts`): Overview (Estimated FTE Requirement hero, Model Coverage = objective % of sqft classifiable, Total/Cleanable/Non-cleanable/Unresolved areas, FTE-by-department + hours-by-floor bars — all values printed, no hover), Space Validation (summary chips incl. "Blank department name — structure exists" vs "No department assigned", search/filter/pagination, multi-select bulk room-type/floor-type/cleanability/department, approvals saved as aliases in `opsmatrix_fusion_aliases` so future imports self-classify, "✨ Ask Max about unclassified names" = user-triggered Fable suggestions via `src/bridge/roomTypeSuggest.ts` — never automatic, approvals become aliases), Workload Breakdown (System → Building → Floor → Department → Room drill-down, room click = full plain-English calculation explanation + source lineage), Assumptions (the engine's real numbers only). Classic Admin Settings gains a "workload intelligence" sub-tab (fusion-ui injection).
- **Upload flow**: Classic's ⬆ Upload → "Room list — Excel, CSV or raw data" runs OUR importer in place (fusion-ui overlay → `OpsMatrixFusion.importRoomListIntoStorage`), with a §-style result screen (List View available / Map View: no floor plan provided / …) and a record in Classic's own importHistory. Hub: the same option inside #spaces' single ⬆ Upload button (`UploadHub` in MapsApp.tsx; SheetJS lazy-loaded from `public/vendor/`) — see §12.
- **Plans attach, never duplicate** (`attachPlanToRooms`, all three plan paths — magicplan, AI-read in hub, AI-read in Classic): imported plan rooms match existing spaces by Building+Floor+Room# (or unambiguous Room# alone), geometry moves onto the existing room, plan.rooms remapped to its id, blanks filled, values kept.
- **SheetJS vendored**: `scripts/copy-xlsx.cjs` → `public/vendor/xlsx.full.min.js` (gitignored, built by all build/dev scripts); make-classic.cjs REWRITES the archive's cdnjs xlsx tag to the vendored copy in the generated classic.html (archive untouched). NOTE: the archive still loads React 18.2 + Tailwind 2 from cdnjs — pre-existing, flagged in §15.

## 12b. HEY MAX × THE FUSION LAYER (added 2026-08-22, evening 2)

Max (the archive's AI assistant, chat + 🎤 voice via Web Speech) can now edit EVERYTHING, fusion layer included. The archive keeps `MAX_TOOLS`, `makeExecuteTool`, `MAX_PLATFORM_GUIDE` and `runDirectMaxCommand` as page globals, so fusion-ui.js EXTENDS them at load (`wireMaxFusionTools`) — the archive stays untouched.

- **9 new tools**: get_cleaning_rules, update_cleaning_rules, set_room_type_rule, set_task_rule, add/update/remove_recurring_service (non-space work on schedules — "a second trash pickup on second shift"), set_room_cleanability, set_room_tasks. Rules changes save to `opsmatrix_fusion_rules` then `retuneAllSpaces` (classicStore: resolve pending types + refresh auto tasks + migrate archive floor labels + reprice) pushes changed rooms back through `cx.updateSpace` so Classic's React state and save effect stay authoritative.
- **3 archive tools overridden** (update_space, add_space, bulk_update_spaces): they now write the fusion floor trio (vinyl/tile → "Hard floor — finished") and price with the Scope engine instead of the retired V5 estimator; a room-type change brings the type's automatic tasks.
- **Fast-path rerouted**: the archive's local `runDirectMaxCommand` used to catch "change room X floor type…" and drive the old form (V5 pricing). Phrases touching pricing/fusion concepts now fall through to the tool path; Rover/navigation phrases stay instant-local.
- `fusionFloorLabel` (classicStore) migrates the archive's "Finished/Unfinished Floors" labels to the fusion trio on every `loadClassic` read.
- **Universal fallback (nothing is ever out of reach)**: `read_data(area)` shows the REAL records and field names in any area — rooms return every primitive field they carry, INCLUDING fields added by future features — and `edit_records(area, match, set)` sets any field with ONE guardrail layer (floor types resolve to the only three or are refused naming them; room types must exist in Scope; cleanability enum; protected fields like id/source/geometry; >50 matches needs allow_many; every touched room repriced by the engine). New features are voice-editable with ZERO new plumbing; purpose-built tools remain preferred (the guide says so). The archive's local command fast-path is disarmed for data edits by stubbing its three shortcut fns during the call (no keyword lists) — Rover + navigation stay instant-local.
- **Verified end to end** (Playwright + scripted Claude stub, `stop_reason:"tool_use"` — the panel ignores tool blocks without it): "change room E1-1003 floor type to vinyl" → persisted "Hard floor — finished" + engine minutes; "second trash pickup service on second shift" → Trash Pickup 2h on the 2nd-shift schedule in `opsmatrix_fusion_nonspace`; generic edit of a never-tooled field (ahu) persisted; "marble" floor refused with the trio named; navigation stays local. 43 tools on the wire.

## 12c. MAX FLOOR CARE (added 2026-08-23)

The floor-tech engine, split from Max Schedules by design. `maps.html#floorcare` (Classic nav gains "🧽 Max Floor Care" under Max Schedules), two tabs:

- **Daily Schedules** (`src/pro/FloorCareApp.tsx`, engine in `src/pro/floorcare.ts`, store `opsmatrix_fusion_floorcare`): the five floor-care tasks (`floorCare: true` in rules — Machine Scrubbing/auto-scrub, Dust Mopping, Burnishing, + Machine Sweeping & Machine Carpet Cleaning) are scheduled HERE. Builder: equipment icon tiles → manufacturer → model dropdowns from `src/pro/equipment.ts` (~120 machines transcribed from Josh's four-brand OEM reference sheets — Tennant/Advance/TASKI scrubbers, four-brand burnishers, four-brand wet-carpet; **no sweeper sheet provided yet → custom-entry only**; dust mops use ISSA-style width rates 18–72", editable; unrated catalog models take a manual rate; every category accepts custom machines). The selected machine's rate prices ITS task on THAT schedule (`stopMinutes`: equipment rate wins, Scope rate is the fallback). **Industry-real timing (recalibrated 2026-08-24, Josh's ask — "one-minute rooms aren't realistic")**: every stop adds `FC_SETUP_MINUTES` (2) flat, no stop books under `FC_MIN_STOP_MINUTES` (3), and rates whose basis says maximum/theoretical are scheduled at `FC_PRACTICAL_FACTOR` (0.67 — `fcScheduledRate`); already-practical rates (TASKI practical, ISSA dust mops, custom) are used as given. The builder says so in plain language and the picker prints the derated "scheduled at" rate. **Eligibility (fixed 2026-08-24)**: `fcEligible` = the room's required task list carries a floor-care task — from its room type in Scope (corridors/hallways) or hand-added in Max Space. A carpet floor ALONE no longer qualifies (Josh: carpeted offices don't belong to the floor crew unless someone says so). 1–4 technicians with per-tech stop assignment (`FcStop.techKey`), per-tech + total `HoursBar`s (yellow <7.5h, green 7.5–8.1, red >8.1 — the bar also renders on every Max Schedules card). Click order = running order. **Confirm ships into Max Schedules** (`shipToSchedules`; link id is deterministic via `fcScheduleId` so the store never saves unlinked): a real schedule with `floorCareId` (edit redirects to Floor Care — map legend editing blocked) and `floorCareMinutes` (equipment-priced total; `scheduleMinutes` honors it); roomTasks carry the floor-care tasks only, never the base clean. The Confirm button is never silently disabled — missing name/stops get a plain-language message (the old greyed-out button read as "the button does nothing", Josh's exact complaint), and shipping shows a green "✓ … is now in Max Schedules" banner. Deleting a floor-care schedule unships its counterpart.
- **Projects**: a live month calendar. Add Project → task (Carpet Extraction/Scrub/Scrub & Recoat/Strip & Refinish/Miscellaneous), hours 1–8 × team members 1–8 = recorded man-hours, note, ANY room (building/floor/room dropdowns) → click the calendar date. Each project also writes a real Classic project NOTE (kind:'project', projectDuration=hours×60) so Classic auto-creates the project schedule, calendar entry and manager reminders — same pipeline as the demo's strip & wax.
- **Voice**: `add_floor_care_project` tool (validated task/date/hours/team, resolves the room, writes both the fc store and the project note); read_data areas `floor_care_schedules` / `floor_care_projects` / `equipment_catalog`; platform guide teaches the ownership rule (floor care edited in Max Floor Care, not Max Schedules).
- Verified end-to-end in the browser on the real E-building (12/12): nav, tile→brand→model picking, per-tech bars, ship (equipment-priced minutes, no general-cleaning), edit-redirect, hour bars in Max Schedules, project → calendar + Classic note, voice-created project.

## 12d. DEVICE LAYOUTS — PHONE FIRST (added 2026-08-23)

Every hub view (Map, Schedules, #spaces, #scope, #workload, #floorcare) now has three layouts via CSS breakpoints in `pro.css`: **phone ≤640px**, tablet 641–1024 (narrowed side panels, single-column charts), desktop. Full feature parity — layout only. Phone specifics:
- **Map**: pinch-to-zoom added to MapCanvas (two-pointer tracking; wheel/drag untouched) plus ＋/−/⤢ zoom buttons (`.pro-zoomctl`, all sizes). The room panel (`.pro-side`) becomes a slide-up **bottom sheet** (grab bar, safe-area padding) — tap a room → sheet pops with info + "＋ Add to schedule"; legend is a horizontal strip along the bottom.
- Filters/tabs become thumb-scrollable strips; modals ride up as bottom sheets; inputs stay ≥16px so iOS never auto-zooms; buttons get ≥42px touch targets.
- Floor Care builder stacks single-column (rail below, full width); calendar compresses; WI hero/kpis stack.
- Classic itself already had its own mobile UI (archive); fusion overlays inherit it.
- Verified at iPhone viewport (393×852, touch): 13/13 — no horizontal overflow on any view, sheet interactions, zoom buttons, stacked builder.
- **Real-device fixes (Josh's iPhone testing)**: (1) tap slop — a fingertip wobbles, so touch taps get a 14px total-travel budget before counting as a drag (mouse keeps 5px); without it real thumbs couldn't select rooms. (2) During legend-assign mode on phones the room sheet stays CLOSED so rooms can be tapped rapid-fire (recolor = feedback); a plain tap still opens the sheet. (3) Classic's mobile bottom bar (4 items + "More" grid) is hidden on ≤767px and replaced by `#fusion-bottomnav` (fusion-ui `ensureMobileNav`): one horizontally sliding strip built FROM the sidebar's buttons, so every destination — fusion additions like Max Floor Care included — is one thumb-slide away, and anything added to the sidebar later appears automatically.

## 12e. PRODUCTION CLOUD MODE (added 2026-08-26 — dormant until activated)

**The mode rule:** a build with no `VITE_SUPABASE_*` env vars is LOCAL mode — exactly the app described everywhere above, demo included, verified bit-identical (no login, no cloud code even downloaded). Cloud mode exists only in builds made with those vars (staging/production pipelines). Activation is human steps in **`SETUP_PRODUCTION.md`** — nothing is live yet.

- **Data**: `src/pro/workspaceStore.ts` defines THE workspace (7 localStorage stores; the API key is stripped from anything that leaves the device — tested). Scope page has a **Data backup** card (download/restore one file). `src/pro/syncEngine.ts` mirrors the workspace to org-scoped `workspaces` rows (migration `0002_production.sql`) with `state_rev` optimistic concurrency, delta pushes, pure-truth-table decisions (unit-tested), honest conflict prompts, staff=view-only, audit rows per push. localStorage stays the working copy — the app itself is untouched.
- **Auth**: `AuthGate`/`CloudGate` (lazy chunk) — sign in, org create / 24-char-invite join (RPCs), **TOTP MFA required for directors** (QR enroll, native Supabase). classic.html shares the session (same origin) and syncs via `OpsMatrixFusion.startCloudSync()`; sign-out clears the workspace from the device.
- **AI**: `anthropicRequest()` in aiPlanImport picks DIRECT (user key, unchanged, test-locked) or PROXY per call. `supabase/functions/claude-proxy` holds the org key server-side, checks session→org, enforces `AI_MONTHLY_TOKEN_BUDGET`, meters into `ai_usage` (service-role-only writes), CORS via `ALLOWED_ORIGINS`. All call sites wired incl. the archive's Max via a one-URL fetch bridge in fusion-ui (cloud+signed-in only; placeholder key marker `managed-by-opsmatrix-cloud` satisfies the archive's key check).
- **RLS proof**: `supabase/tests/rls-isolation.test.sql` — 10 cross-tenant assertions, PASSED against real Postgres 16 with both migrations in this session.
- **Pipelines**: `deploy-staging.yml` (`staging` branch) / `deploy-production.yml` (`main`, GitHub environment approval) → Cloudflare Pages, cloud-mode builds; old `deploy.yml` (GitHub Pages) stays the LOCAL demo. `public/_headers` ships security headers + report-only CSP. `initMonitoring()` (logger) lazy-loads Sentry only when `VITE_SENTRY_DSN` is set. Staging origin: `https://staging.opsmatrix.pages.dev` (project `opsmatrix`).
- **STAGING STATUS SNAPSHOT (2026-08-28, end of debugging session)**: staging is deployed and healthy at `https://staging.opsmatrix.pages.dev` (Cloudflare Pages project `opsmatrix`, `staging` branch alias; root `/` redirects to classic.html via `public/_redirects` — the deprecated surface-C scheduler at `/` confused the first smoke test). Supabase staging ref `gwszrrbazfnnnogtdyzg`; proxy deployed with health check (`GET /claude-proxy`) and `?selftest=1` (server-side 1-token Anthropic test). **The entire staging AI outage traced to ONE root cause**: the stored ANTHROPIC_API_KEY contained invisible characters from a bad one-time copy (Anthropic shows keys once; the truncated/mangled clipboard copy was recycled through every re-paste) → Deno threw "failed to parse header value" on every upstream call, masked variously as "key rejected"/502/"cannot reach Claude". The proxy now sanitizes the key to printable ASCII on read and reports `stray_characters`; the runbook §2 block mints-fresh → sanitizes → verifies against Anthropic → stores ONLY on 200. **NEXT STEP when this session resumes: Josh mints a fresh staging key, runs the gated block, selftest should return upstream_status 200, then the 7-item smoke retest** (bare domain→Dashboard, Max question, plan upload, Excel→"Open the rooms", ai_usage rows model=claude-fable-5, sign-out/in, invite code), then flip OFF "Allow new users to sign up" in staging Auth, then production activation (runbook §7: prod pull+deploy+fresh key via ritual, real origins replacing pending.invalid, PITR, privatize repo, approval-gated main deploy). Operational lessons now encoded in the runbook: git pull BEFORE every `functions deploy` (the site builds from GitHub, the function ships from the local folder — stale deploys burned two debugging rounds); keys are verified before storing, ever.
- **Staging smoke-test fixes (2026-08-28, Josh's findings)**: (1) the Claude fetch bridge on classic.html installs SYNCHRONOUSLY and resolves the proxy per call — the original async install left a race where the placeholder key (`managed-by-opsmatrix-cloud`) leaked to Anthropic as "invalid API key" (reproduced + fixed + regression-tested); with no session and no real key the wrapper answers locally with a plain-English sign-in message. (2) Cloud flow: fresh sign-in on maps.html lands on the DASHBOARD (classic.html); signed-out visitors to classic.html are sent to the sign-in; ?demo=1 never seeds on cloud builds (would sync into the org). (3) The archive's "Max AI" settings block (API key + model picker) is hidden on cloud builds — AI is account-managed, and the proxy PINS the model server-side (`FORCE_MODEL`, default claude-fable-5). (4) Room-list import result: single "Open the rooms" button that lands ON Max Space (via one-shot `fusion-goto-space` flag); the Workload-Intelligence button removed (WI lives in Admin Settings, noted in the dialog).
- **xlsx security**: SheetJS 0.18.5→0.20.3 via npm alias `@e965/xlsx`; `copy-xlsx.cjs` refuses <0.20.2; `verify-xlsx.yml` proves the republish byte-identical to cdn.sheetjs.com on every dep change + weekly.

## 12f. STAGING UX PUNCH LIST (2026-08-28 — Josh's smoke-test feedback, all shipped)

Verified by a 57-check Playwright run against the dev server; 203 vitest tests green.

- **Max Space moved to the hub** (`maps.html#spaces`, `src/pro/SpacesApp.tsx`): the archive's Explorer/Table/edit-modal screens are retired (they lacked floor type, fixtures, priority, cleanability — the numbers the engine runs on — and their DOM can't be safely reshaped from outside React). Hub Max Space has tabs **Explorer | Room List | Map View | Floor Plans** (last one links back to the archive's plans/calibration screen via `classic.html?fp=1`). Classic's "Max Space" nav, and the archive strip's Explorer/Table buttons, are capture-rewired to the hub (`?fp=1`/calibration flags pass through to the archive). Room List + Explorer's room level share one table: room #, name (never the building — the filters own that), department, room type, floor type, fixtures, sq ft, **priority chip 1/2/3** (`PRIORITY_NUM/WORD` in classicStore; 1=High/2=Medium/3=Low internally so printing is untouched), **cleanable checkbox** (writes `cleanability`, reprices), 📝 note flag, and **✏ edit / ⧉ duplicate / ✕ delete** (`duplicateSpace`/`deleteSpace` in classicStore — delete scrubs schedules + non-space roomIds; duplicate never copies geometry/schedule). NO scheduling controls in Max Space. Filters: building/floor/department/room type/floor type/priority + a full-width search row (no schedule filter, no cryptic mini-box). **RoomEditor** modal (add+edit): Basic = number/name/type/priority/fixtures/floor type; sqft (+vacuum days on carpet); cleanable; tasks chips; notes. Campus/building/floor are read-only on existing rooms (the import owns them; shown only when ADDING a room). No minutes shown — that's Max Schedules' business.
- **The ONE back button**: `src/pro/nav.ts` + its ES5 twin in fusion-ui keep a shared back-trail in sessionStorage (`om_nav_stack`; tokens `classic:<sidebar label>` / `hub:<view>`). Every hub header carries the same blue `‹ Back` bubble (replaces "← OpsMatrix"); classic gets one injected under the logo (`#fusion-back`, hidden until there's history) and first on the phone strip. Back goes to the EXACT previous view — hub hashes are now the source of truth (`#tab-rooms`, `#tab-schedules`, `#spaces?view=…`, reactive hashchange) so views are addressable. Cross-document hops use `fusion-goto-page`.
- **Max Schedules**: tabs are **Map | Rooms | Schedules**. Rooms = list scheduling (needs chips with ⚠, colored coverage chips with ✕, "＋ Add to…" per row — same `setCoverage` semantics as the map). Map sidebar speaks plain language ("Who cleans this room", "Nobody yet — tap ＋ Add to schedule"), surfaces the room's notes (own `space.notes` + linked manager notes — `notesForSpace`), and **＋ Add to schedule is always there** (the old block vanished when no schedules existed), including an inline "＋ Make a new schedule…" mini-form with the 8-color picker. Create row on the Schedules tab: color picker + "Worker — add later (optional)" (the confusing "— assign later —" is gone); every card has a color dot that changes the schedule's color in place. "edit room details →" goes to hub `#spaces?view=map` (proper Max Space header) with the room still selected; ‹ Back returns to the Max Schedules map.
- **Floor Care builder map picking**: Map | List toggle (map default when a plan + eligible geometry exist). Same `MapCanvas` (now its own file `src/pro/MapCanvas.tsx`); eligible rooms selectable (colored by assigned tech once tapped), everything else `#33404d` and inert; tap = add stop for the active tech (multi-task rooms get a chooser strip).
- **Max chat quality** (fusion-ui `wireMaxQuality`, archive untouched): `maxCleanReply` override kills the 90-char "…" clamp; `maxFetchMessage` wrapper raises `max_tokens` 320/420→≥1000, appends CURRENT DATE & TIME (+explicit today/tomorrow ISO — "carpet extraction tomorrow night" now resolves itself, no YYYY-MM-DD lectures), and adds **prompt caching** (`cache_control` on system + last tool) so the tool loop's round trips stop re-reading the whole 43-tool prompt — the main driver of the 45–50s replies. `findRoom` (Max tools) is fuzzy now: exact → suffix ("1230" finds "C-1230") → narrowed by new `building` param on `add_floor_care_project`, so project notes arrive pre-linked to the right room.
- **Projects carry no priority**: the Max Calendar tile's priority chip AND its "Schedules" button are hidden (fusion DOM fix — scoped to tiles that pair with a "Note" button).
- **Dashboard**: "Manage Training" hidden; "Schedule Reminders" tile capture-rewired to Max Calendar.
- **Upload → Import**: the injected "⬆ Upload" strip tab is GONE; the two entry points are **⬆ Import** (same 3-option hub, classic + hub headers) and **＋ Add Room** side by side. The archive plans screen gets an injected ＋ Add Room (hub editor). Room-list import's "Open the rooms" lands on the hub Room List.
- **Calibration is back**: both plan-upload dialogs offer "📐 Calibrate it yourself instead" → the archive's original Add Floor Plan flow (trace a known room, border detection, measuring) via `fusion-goto-plans`/`fusion-goto-addplan` flags or `classic.html?calibrate=1`.
- Still archive-reachable but rewired-away: the old Explorer/Table screens (only via Max voice `navigate('space')`, acceptable); their retirement is DOM-level only, data untouched.

## 12g. EXPORTING + THE CALIBRATE-OR-READ QUESTION (2026-08-28 evening, Josh's asks)

- **Admin Settings → Exporting** (`maps.html#exporting`, UI `src/pro/ExportApp.tsx`, pure row-building `src/pro/exportData.ts`; classic Admin Settings gains an injected "exporting" sub-tab next to scope/workload intelligence). Scope pickers cascade Building → Floor → Department → Room (each optional — export everything down to one room). Two formats, both written client-side with the vendored SheetJS:
  - **📄 Clean report**: Summary sheet (scope, room count, total/cleanable sqft, weekly minutes, needs-review counts) + Rooms sheet with every data point (type, floor type, fixtures, sqft, priority 1-3, cleanability, tasks, minutes/clean, frequency, weekly minutes, notes), fitted column widths.
  - **🔁 Re-import file**: headers drawn from the importer's own vocabulary (`REIMPORT_HEADERS`), Internal Handle = source key or space id so re-imports match by key; cost-center-keyed departments (`cc:*`) go out through Cost Center/Description columns so `departmentIdentity` reproduces the exact same key; Gross/Net S.F. deliberately NOT exported (area-column selection could prefer them; gross is display-only). **Round trip proven in `exportData.test.ts`**: re-import into the same data = 0 created / 0 updated / 0 clobbered; into an empty system = every field faithfully recreated; a manager's newer edit still wins over a stale export. Task lists are not columns — they follow Scope's room-type rules wherever the file lands (said in the UI).
  - **Importer upgrades that make the round trip possible** (`roomListImport.ts`, all covered by tests): Fixture Count is now APPLIED (was detected but dropped); new optional columns Priority (1/2/3/high/…, `parsePriorityCell`), Cleanable (yes/no/needs review, `parseCleanableCell`), Notes — all riding the same manual-edit-wins machinery; `normalizeFloorType` round-trips OpsMatrix's own three labels ("Hard floor — finished" used to come back blank).
- **Plan upload now OPENS with the question** (Josh: the calibrate path must be a prompt, not a footnote): both dialogs (classic `openPlanUpload`, hub `AiPlanImport`) start with two tiles — "✨ Yes, the sizes are printed — Max reads it" → the AI flow; "📐 No, just the floor plan" → the archive's calibrate flow (trace 1–3 known rooms, border detection, Max/auto-detect measures the rest) via the `fusion-goto-plans`/`fusion-goto-addplan` flags. Classic's Floor Plans screen also gained the ⬆ Import + ＋ Add Room pair (Import was missing there once the Upload tab died).
- Verified: 211 vitest tests green (18 new), 17-check Playwright pass (export tab + downloads parsed back and header-verified + both choice flows end-to-end).

## 12h. FLOOR-CARE EXCLUSIVITY, SCHEDULING COMPLETENESS, SCOPE REWORK, CALIBRATE-WITH-MAX (2026-08-28 night, Josh's asks)

- **Floor-care tasks are Max Floor Care's ALONE** (`isFloorCareTask`/`splitRequiredTasks` in rules.ts): every Max Schedules scheduling control excludes them — coverage-row toggles, sidebar instant-add, the inline new-schedule add, the Rooms tab add, the map legend-assign click, and the Task filter. They still SHOW everywhere as dashed 🧽 chips ("waiting on a Max Floor Care schedule" when unbooked) and coverage from SHIPPED floor-care schedules counts, so `uncovered()` stays the one truth. FC-shipped schedule rows in the room sidebar are read-only with an "edit in Max Floor Care" link; FC schedules are excluded from every add-to list. **The demo seed itself was the leak Josh caught** — its cleaning schedules carried `dust-mop`; now they carry high-dusting instead, stamp bumped to `classic-demo-v5`.
- **Scope's floor-care toggle**: every space-task row has "🧽 Floor care only" (writes `task.floorCare`), the create row has the same checkbox — the toggle decides which scheduler a task can appear in, everywhere, with zero extra plumbing.
- **Completeness indicators**: MapCanvas gained `flagFor` — Max Schedules' map shows ⚠ on any room whose base clean or tasks (floor care included) aren't all scheduled; Floor Care's builder map shows ⚠ on rooms with unbooked floor-care tasks (booked = stops on the current draft OR any other saved FC schedule). Coverage filter gains **"Fully scheduled"**.
- **Scope reworked** (ScopeTab + pure `scopeDraft.ts`, tested): all explainer prose gone; plain headers; **a Save button per section** editing a shared draft but committing ONLY its own slice (Room types owns task `autoFor` chips; Space tasks owns rates/labels/floorCare/existence — isolation is unit-tested); **everything deletable, built-ins included** (confirms spell out consequences; deletions land on Save); breaks moved to the bottom; **the general cleaning formula renders only for the account administrator** — `accountRole.ts`: local build = "owner", cloud = profiles.role, `canEditFormula` = owner|director. This is the FIRST BRICK of the role system; Josh will spec the full administrator/director/manager/supervisor matrix later.
- **Export reshaped**: format 1 is now the **Data export** — one row per room, columns exactly like the tree (Building, Floor, Department, Room Number, Room Name, Room Type, Floor Type, Fixtures, Square Feet, Priority (1-3), Internal Handle), no summary, no totals ("that's for actual reports"). The Re-import file is unchanged (still the lossless round-trip format).
- **Calibrate-with-Max replaces hand tracing as the no-sizes default** (`planCalibrate.ts`, tested): the "No — just the floor plan" tile now stays in the reader — Max reads and draws every room (the §11 two-pass pipeline, much stronger than the archive's one-shot AI detect), then a calibration step asks for the square footage of **1–3 rooms the manager knows** (median of per-anchor √(pxArea/sqft) sets `plan.ratio`, anchors keep their typed numbers, every other room = pxArea/ratio²), and the plan lands **matrix-style like every other import** — Josh's "create floor plan" ask falls out for free. Entry points: hub choice tile, and classic's tile → `maps.html#spaces?view=map&plancal=1` (UploadHub auto-opens the reader in calibrate mode). The archive's hand-tracing editor stays behind "Trace it by hand" links / `?calibrate=1` for worst-case plans. **Deferred, flagged to Josh**: undo/edit-in-place inside the archive tracer and drag-and-snap adjustment of AI shapes need a fusion-owned plan editor (the archive is read-only) — that's the next sizeable build if the calibrate flow doesn't cover his blurry-plan cases.
- Verified: 222 vitest tests green (19 new: scope section isolation, floor-care split, calibration math), 27-check Playwright pass (exclusivity incl. storage-level assert, flags on both maps, scope save isolation live, data-export download, both calibrate entry points).

## 12i. THE PLAN STUDIO (2026-08-28, late night — replaces §12h's blind calibrate step AND the archive tracer)

Josh's spec verbatim: one consistent tool, plan on screen the whole time, calibrate BEFORE Max reads anything, Max's shapes selectable/draggable/re-snappable, output always the matrix-style plan. The §12h calibrate step (read first, type square footage blind) is gone — it was backwards.

- **The flow, same order every time**: ⬆ Import → 🗺 Floor plan → building/floor → THE QUESTION (sizes in the file?) → **Yes** = the unchanged Max-reads-everything path; **No** = the **Plan Studio** opens full-screen on the file. **CAD accepted**: `.dxf` is parsed (`src/pro/dxfRaster.ts` — LINE/LWPOLYLINE/POLYLINE/ARC/CIRCLE, tested) and drawn to a clean picture, then the pipeline is identical to a photo/PDF; `.dwg` gets a plain-English "export as DXF or PDF". No API key is needed to OPEN the Studio — only "Max draws the rest" uses one.
- **`src/pro/planSnap.ts`** — the archive's wall-detection/snap engine ported verbatim to TS (buildGray/snapToWalls/rectify/rdp/autoDetectRooms), pure over a Gray struct and unit-tested on synthetic plans (rough taps land ≤7px from true walls; traced area within ~2%). The archive stays untouched; its Add Floor Plan tracer is fully retired for new plans (goto-plans/addplan flags and goToCalibrate removed; legacy `?calibrate=1` redirects to the Studio; Floor Plans in classic remains the viewer of saved plans — this also kills the "clicked a room and it asked me to schedule it" archive-editor weirdness Josh hit).
- **`src/pro/PlanStudio.tsx`** — full-screen portal. Trace mode: rough corner taps (floating bar shows count), **↩ Undo point / ⌫**, Enter or double-click finishes → `snapToWalls` seats the shape. Typing a traced room's square footage = a ⚓ calibration anchor (median across anchors, `calibrateFromKnownRooms`); every other shape's ft² renders live from the calibration. **"✨ Max draws the rest" is disabled until calibrated** — it runs `readPlanWithAI` on the exact picture on screen, skips rooms whose centre the manager already traced, auto-snaps each arrival, and colors them amber vs the manager's teal. Every shape: click selects (info form pops — number/name/type/sqft), **drag moves it, arrow keys nudge, ⌖ Snap re-seats it, ✕ deletes**; global ↩ Undo/Ctrl-Z covers all shape operations. **✓ Create floor plan** → `buildPlanFromRooms` (the same matrix-style redraw every import uses; `plan.ratio` from the calibrated sqft) → persisted via the normal attach path. Manual-only usage (trace every room, never call Max) is a first-class path.
- `aiPlanImport.ts` untouched except re-exporting `ImportResult`; request shape and its locked tests unchanged.
- **SUPERSEDED same night by §12j** — Josh's 16-step spec reshaped this into the Calibration Editor (two-phase Confirm Matrix → details → Ship, multi-select, saved editable sets, account hierarchy). §12i's core (planSnap port, one flow, matrix output) carries forward.
- Verified: 233 vitest tests green (11 new: snap engine on synthetic plans, DXF parsing), 26-check Playwright e2e driving the REAL Studio — synthetic 2-room plan uploaded, room traced with deliberately-off taps (snap lands 59,100px² vs 60,000 true), calibrated at 600 ft², second room auto-measured ≈400 ft², dragged off and ⌖-re-snapped back, Create floor plan → SVG matrix plan with ratio persisted, legacy routes redirect. The AI-assist leg reuses the test-locked reader + the tested snap; Josh exercises it on staging with the real blurry plan.

## 12j. THE CALIBRATION EDITOR, TO JOSH'S 16-STEP SPEC (2026-08-28, final pass)

The Plan Studio became the **Calibration Editor** — Josh's exact operational sequence, now the ONLY plan flow in the app (the classic-side duplicate reader `openPlanUpload`/`runSmartImport` was excised from fusion-ui; classic's Floor-plan tile redirects to `maps.html#spaces?plan=1`, which opens the hub modal at the question).

- **The sequence (steps 1–6)**: Max Space → ⬆ Import → three options → Floor plan → **Account → Building → Floor entered UP FRONT and REQUIRED** (account = the hospital system, tops the hierarchy `account → building → floor → department → room`; prefills from the device's existing system/orgName; `space.system` carries it, both modes) → THE QUESTION (sizes in the file?) → No = the Calibration Editor opens on the file. Departments are NOT chosen at upload — they're per-room in the details phase.
- **Draw phase (7–13)**: trace → snap → THEN enter info (sqft = calibration anchor; every anchor sharpens the measuring; repeat at will). "✨ Max draws the rest" arms only after calibration; its boxes arrive auto-snapped and ALL SELECTED, explicitly *not data yet* — **shift-click multi-select, "▣ Select all of Max's boxes", group drag, arrow nudge, and ⌖ Snap selected as the double-check**.
- **✓ Confirm Matrix (14)**: boxes lock, every ft² computed from the calibration, and the canvas switches to the FINAL matrix rendering (buildPlanFromRooms preview). "‹ Back to adjusting" unlocks.
- **Details phase (15)**: select each room on the matrix and enter the Max Space fields — number, name, **Scope** room type, floor type, fixtures, **department** (datalist of existing) — rooms missing a department show "dept?" in the rail.
- **🚀 Ship to Max Space (16)**: writes the stores DIRECTLY (loadClassic → applyStudioShip → saveClassic + plans setItem, `studioSets.ts`) — the importer pattern, immune to React updater timing/StrictMode double-runs (a real bug found by e2e: shipping through `commit()` saved an empty id-map and never wrote the plans store). Ship also **attaches to rooms that already exist** (room number within building) instead of duplicating. Rooms the Studio creates get their own ids (`sp-studio-*`; buildPlanFromRooms' Date.now stamps can collide across builds — caught by test).
- **Calibration sets** (`opsmatrix_fusion_planstudio`, in the workspace/backup/sync store list): every ship saves the source picture + shapes + anchors + hierarchy + the shape→space id map. **Max Space → "Calibration Editor" tab** (`#spaces?view=studio`) is the home screen: sets listed, ✏ Edit reopens the editor, and **re-shipping a remodel lands on the SAME room ids** (contract-tested in `studioSets.test.ts`): moved shapes update geometry/sqft/details in place, added shapes become new rooms on the same plan, deleted shapes leave their rooms in Max Space minus the drawing; the plan record updates under its original id, so Map View and schedules never break.
- Verified: 237 vitest tests green (4 new set-contract tests), **26-check Playwright e2e of the literal 16 steps** — required hierarchy gate, trace→snap→calibrate order, shift-click group drag + re-snap (areas land back within tolerance), Confirm Matrix swaps in the SVG rendering, details incl. department, ship files `Summa Health → Crawfordsville → 2nd Floor → Oncology (7 East) → 101`, re-edit from the nav moves a box and re-ships onto identical ids with one plan updated in place, classic tile lands in the one hub flow.

## 12k. CALIBRATION EDITOR REV 2 — MAX-FIRST + THE TOOLBAR (2026-08-29, Josh's revision)

Order flipped and the editor became a real editing tool:

- **Max draws EVERYTHING first, automatically**: picking the file in the no-sizes flow runs the reader immediately ("Max is drawing the floor plan…") and the editor opens with the boxes ready to correct. No key / unreadable plan → the editor opens EMPTY with a plain-English notice; tracing by hand stays first-class, and "✨ Max draws the rooms" can be retried inside.
- **THE HARD NO-OVERLAP RULE**: incoming AI boxes are snapped, sorted by size, and any box covering >35% of an already-kept box is DROPPED (`overlapRatio` in planSnap — rasterized intersection/min-area, tested). The notice reports how many were dropped.
- **The toolbar** (edit phase, floats top-left): ↩ Undo / ↪ Redo (full redo stack; Ctrl+Z / Ctrl+Shift+Z) · ☝ Select · ✏ Trace · **⬒ Reshape** · **⧉ Merge** · ⌖ Snap (selection) · ✕ Delete (selection).
  - **Reshape**: pins on the selected room — square edge-handles slide the whole edge along its own normal (clean horizontal/vertical pulls on square rooms, clean angled pulls on angled ones); round vertex-pins drag freely but click onto a neighbour's x/y when close (symmetry for free); double-click an edge adds a pin (curves = many pins), double-click a pin removes it.
  - **Merge**: tap two rooms → one outline via `unionPolygons` (rasterize → morphological CLOSE with k=9 so rooms separated by a real wall thickness still join, boundary comes back true — L-shapes keep their notch, tested) — refuses rooms that don't touch. Merged room keeps the first-tapped identity; its calibration anchor is cleared (the shape changed).
- **Faint plans**: `stretchGray` (in buildGray) boosts the ink population itself — the 75th-percentile ink level scales to solid — so light-gray/washed-out walls snap like crisp ones (percentiles over ALL pixels fail because lines are <2% of a plan; tested).
- **Phases now: EDIT → ✓ Finish editing → CALIBRATE (select up to 3 rooms, each gets a "Calibration measurement" field, counter shows n of 3, no square footage shown anywhere before this) → 📏 MEASURE ALL ROOMS (locks the matrix rendering, fills every room's ft²) → DETAILS (unchanged: number/name/Scope type/floor type/fixtures/department) → 🚀 Ship.**
- Verified: 242 vitest tests green (stretch/overlap/union added), 19-check Playwright e2e — Max-first entry incl. the keyless notice, toolbar present, no ft² in edit phase, edge pull slides straight (-40px X, Y untouched) with undo AND redo round trip, pin added by double-click, merge of two wall-separated rooms → one shape at combined area then undone, calibrate counter + measure-all gate, ship with hierarchy + calibrated areas + saved set.

## 12l. CALIBRATION EDITOR POLISH (2026-08-31, Josh's nitpick pass — "so close to perfect")

- **▣ All** on the toolbar selects every room (the rail keeps "Select all of Max's boxes" for the AI subset).
- **Re-snap no longer reverts**: `snapToWalls` gained `maxOffset` — the toolbar's ⌖ Snap on an established shape searches only ±14px (a refinement), so a reshaped or merged room can't get yanked back to the wall the user deliberately left. Fresh traces and AI arrivals keep the full search reach. Tested with a two-wall synthetic (tight snap seats on the near wall, never reverts).
- **Border-to-border rule**: new `alignEdgesToNeighbors` (planSnap, tested) runs after every snap — an edge running almost along a neighbouring room's edge (sliver gap OR slight overlap, ±12px) moves onto that neighbour's line exactly. Applied on toolbar ⌖ Snap, trace finish, and AI ingestion, so shared walls are actually shared and nothing draws over shell spaces.
- **Departments are creatable in the details phase** — the field says so ("pick one, or type a NEW department"); typing a new name creates it on ship.
- **Blanks ship**: the name-or-number gate on 🚀 Ship is gone — the only hard requirement is the calibration (already enforced by 📏 Measure all rooms). Blank rooms land in Max Space flagged for validation, exactly the intended workflow; anything Max READ off the plan (numbers/names) still arrives preloaded.
- Verified: 246 vitest tests green, 6-check Playwright pass (Select All, border-to-border after a deliberate 10px drag, no far-wall reversion, new-department creation, blank room shipped).

## 12m. THE ROUTE ENGINES + NAVIGATION + SCOPE REWORK (2026-08-31 night, Josh's batch)

**MAX SANITATION** (`src/pro/SanitationApp.tsx`, logic in `src/pro/routes.ts` — pure and tested).
A soiled-utility collection route, built on the map like Max Floor Care but with its own rules:
only soiled utility / soiled hold rooms are selectable (`isSoiledUtility` — matches the room name
or type), and the manager first drops a **sanitation dock pin** anywhere on the plan. Clicking rooms
records the running order; `sanTiming` prices every leg by REAL distance — centroid-to-centroid on
the plan, converted through the plan's own `ratio` (px per foot) at `SAN_FT_PER_MIN = 250` (3 mph
walking, derated for pushing a cart) — plus `SAN_PICKUP_MINUTES = 3` per room and
`SAN_UNLOAD_MINUTES = 4` per dock unload. The trip home is always included; **⏎ Return to dock**
inserts a mid-route unload (cart full → dump → carry on). An unscaled plan says so plainly instead
of inventing distances. Shipping writes a real schedule (`routeOnly`, `fixedMinutes`,
`routeStopMinutes`) that prints and reports like any other, but **never counts as cleaning
coverage** — visiting a room is not cleaning it.

**MAX POLICING** (`src/pro/PolicingApp.tsx`) — the day-porter engine, built as the shell Josh asked
for. Only lobbies, restrooms, waiting rooms and corridors are selectable (`POLICE_TYPES`), only
non-floor-care tasks are offered, and repeat passes accumulate. Ships the same way. **Still to
spec:** the frequency model (how many passes a day), cart stocking, coverage windows.

**Navigation.** A persistent left menu (`SideNav` in MapsApp) carries every Max destination on every
hub page, mirroring classic's sidebar; classic's own sidebar gained Sanitation and Policing under
Floor Care. **Building first** on every map (`BuildingPicker` / `BuildingBadge` in MapCanvas): with
plans in more than one building nothing draws until a building is chosen, the floor stack then lists
only that building's plans, the choice is remembered across pages (`om_map_building`, sessionStorage),
and the building name sits in the map's top-right corner at all times.

**Scope.** No more sponge icons — cleaning tasks read green, floor-care blue (`.tname`, `.ptask.fc`).
Room types show their automatic tasks as individually deletable chips with a ＋ picker. The general
formula gained **mopping / vacuuming inclusion toggles**, and standalone `Mopping` / `Vacuuming`
space tasks exist for when they're switched off. **General Clean is visible under Space tasks** and
deletable past a loud warning (`general.formulaOff` — room times then count only explicit tasks and
type minutes, with a restore link). Built-ins deleted in Scope now STAY deleted (`deletedBuiltIns`
tombstones in saveRules) instead of resurrecting on the next load.

**Non-space tasks, reworked.** Priced **per occurrence** (`minutes`) plus attached **qualifiers** —
a new Scope section with **Travel time** built in at 5 minutes. (No published industry standard
breaks travel out: terminal-clean figures of 35–45 min fold it in, so the default is an honest,
editable starting point and says so on screen.) Schedules add a non-space task **with a count** in
Max Schedules — 5 discharges = 5 × (40 + 5) = 225 minutes — and the count is editable on the card.
Sanitation Route left the non-space list entirely; the engine above replaces it.

**Max Floor Care.** Opens straight into the builder (no "Build a schedule" landing). Clicking a room
opens a card with **Needs** on top and **Does not need** below (`fcNotNeeded`, saved on the room), and
**dust mopping ↔ machine sweeping are mutually exclusive** (`FC_EXCLUSIVE`) — the same pass, one with
a machine and one without, so booking either removes the other and says why.

**Plan uploads.** Both answers to the calibrate-or-read question now land in the Calibration Editor.
A file that STATES its sizes arrives fully preloaded — numbers, names, Scope-mapped room types and
the stated square footage as each room's calibration measurement (`sizesFromFile` lifts the 3-anchor
ceiling and rewords the step) — and approval happens on 🚀 Ship to Max Space. The old direct-write
import path is deleted: there is exactly one way rooms enter Max Space from a plan.

**Migrations.** Two new synced stores meant two migrations — `0003_planstudio_store.sql` (the fix for
the staging sync error) and `0004_routes_store.sql`. `workspaceSchema.test.ts` parses the migration
files and fails CI if `WORKSPACE_KEYS` and the DB whitelist ever drift again.

Verified: 281 vitest tests green; 41-check Playwright pass across all seven surfaces (left nav on
every page, building gate + badge + remembered choice, sanitation dock pin and its refusal message,
policing map, Scope colour coding/qualifiers/deletable chips, Floor Care straight-to-builder with the
Needs card), no page errors.

## 12n. THE DEEP THEME + BUILDING PICTURES (2026-09-01, Josh's aesthetic spec)

Josh supplied three interface mockups and eight neon building renders: "everything deep, heavy
and powerful, on every page, even on hover." Classic ALREADY wears this language (its own glassy
dark design) — the hub was the flat one, so this pass makes the hub match classic, not the other
way round.

- **The theme layer** lives at the END of `src/pro/pro.css` ("THE DEEP THEME") as CSS-variable
  tokens + overrides: near-black world with grid + glow washes, one glass-card family for every
  panel, gradient primary buttons, segmented glass tabs, lift-and-glow hover physics everywhere,
  neon-wireframe map rooms (fill-opacity 0.30, 5px stroke, glow on hover/selected), the floor
  stack restyled into the mockups' vertical pill buttons, themed scrollbars/inputs/legends, and
  glass for the Calibration Editor chrome. Unscheduled rooms read holo slate-blue (#517299 —
  `GRAY` in MapsApp + `scheduleColor` default), not dead gray.
- **The hub sidebar mirrors classic exactly**: brand tile (✻ OpsMatrix / powered by Max), all
  16 destinations with monochrome inline-SVG line icons (`NAV_PATHS` in MapsApp — never emoji),
  Ask Max tile (→ classic Dashboard, where Hey Max lives), version footer.
- **Building pictures** (`src/pro/buildingArt.ts` + `public/buildings/b1–b8.webp`, Josh's eight
  renders compressed 19MB→448KB): the Explorer's building level is now picture TILES (image
  header, Floors/Rooms/Area stat boxes, completeness chip, totals bar) with a 🖼 Picture button →
  chooser modal (8 presets + upload-a-photo, photos shrunk client-side to 960w webp). Every map's
  BuildingPicker carries the same art. Choices persist in `opsmatrix_v7 → settings.buildingArt`
  keyed by building name — rides existing sync/backup, NO new store, NO migration. Unpicked
  buildings get a preset dealt deterministically from the name hash, so tiles never look empty.
- **The matrix renders as envisioned**: the stored plan drawing stays a light blueprint (prints
  clean), but every map and the Editor's locked-matrix phase invert + colorize it at display time
  (`.planimg` filter) into glowing cyan linework over the dark holo-table, room fills shining
  through. The editor's edit/calibrate phases show the UPLOADED plan untouched.
- Verified: 281 vitest green; 17-check Playwright sweep (all 11 surfaces load, tile drill-down,
  picture pick + reload persistence, vector icons, zero page errors) + screenshot review of
  Explorer/map/Sanitation/Scope/Floor Care against the mockups.

## 12o. WITH-INFO UPLOADS: EDIT → SHIP, NO CALIBRATION (2026-09-01, Josh's correction)

Two fixes after Josh's staging pass:

- **The Import popup was trapped in the header.** The Deep Theme gave `.pro-head` a
  backdrop-filter, which (per CSS spec) makes it the CONTAINING BLOCK for its
  `position: fixed` descendants — and the ⬆ Import chooser, the room-list progress
  dialog and the whole AiPlanImport modal rendered inside the header. Result: popups
  squeezed into the top strip and losing the z-order war to tiles/menus. Fix: those
  modals render through `createPortal(document.body)` (like PrintSchedule and the
  Studio always did) + `.pro-modalback { z-index: 1000 }`. RULE: any `.pro-modalback`
  must portal to body — never render one inside a filtered/blurred/transformed ancestor.
- **WITH-info uploads don't calibrate — ever.** The point of "Yes — the sizes are in
  the file" is checking the matrix, not measuring it. The flow is now: upload →
  `locateDrawing` + `renderRegion` CROP the sheet to the floor plan itself (legends,
  title blocks, side notes are cut away — this step existed in the old reader and had
  been lost) → Max pre-draws every room with number/name/type/sq ft preloaded → the
  editor opens with the FULL toolset and the room panel shows all details incl. an
  editable Square feet field (hand-traced rooms type theirs in; blanks ship blank and
  get the existing missing-info flags in Max Space) → the edit-phase button IS
  **🚀 Ship to Max Space**. No calibrate phase, no measure-all. **Merging sums the
  square footage** (300+120 → 420). PlanStudio's `direct` mode = `sizesFromFile` prop
  or `StudioSet.readMode` (persisted, so re-editing a read-mode set from the
  Calibration Editor home skips calibration too). The NO-info flow is untouched —
  verified by walking it end-to-end (drew → finish editing → calibrate → measure all
  → details → ship).
- Verified: 21-check e2e of the WITH-info flow against a stubbed Anthropic response
  (popup centred+topmost on explorer/list/map, preloaded fields, merge sum, direct
  ship, stored sq ft + plan ratio + readMode set) and an 8-check e2e of the NO-info
  flow; 281 unit tests green.

## 12p. ROVER MODE (2026-09-01 — Josh's final pre-launch feature)

Full-screen, voice-first SPACE VALIDATION for walking the hospital with an iPad/iPhone.
Lives ONLY in Max Space → Map View (🚙 Rover Mode button, shown when a plan exists).

- **Flow**: toggle on → full screen (portal overlay always; native fullscreen where the
  browser allows — iOS Safari doesn't, the overlay IS the fullscreen there) → tap a room →
  the mic opens and the bottom sheet shows the five data points (number, name, type,
  floor type, fixtures) → speak plainly, labeled ("room number 101 room type office…")
  or terse ("102 office Dr Smith's office carpet zero fixtures") → fields fill live →
  say **"confirm"** (also: next / save it / looks good) or thumb the big button → the
  room SAVES IMMEDIATELY (applyRoomType + syncSpaceMinutes — repriced on the spot) and
  turns green → tap the next room. "clear" resets the card, "cancel" closes it.
  ✓ Save & Exit just leaves — every confirm already persisted, so a dead battery in the
  east wing loses nothing.
- **Speed architecture (Josh asked)**: the device's OWN recognizer (Web Speech API —
  on-device, streaming, works in dead zones; iOS ends recognition at every pause so
  RoverMode transparently restarts it while a room is open) + a LOCAL grammar
  (`src/pro/roverParse.ts`, pure + 15 unit tests) over Scope's own vocabulary: room-type
  labels + spoken aliases (OR room, bathroom…), floor synonyms (tile/VCT/concrete…),
  number words ("one oh two" → 102, "seventeen fixtures"). NO AI round-trip per room —
  deliberately: 1–3s of network per room would be slower than walking, and hospitals
  have dead zones. Utterances MERGE, so a spoken correction ("room type exam room")
  overrides just that field.
- **📍 My location**: tap the button, tap the plan — a YOU pin marks the spot (manual;
  re-tap as you move). Automatic dead-reckoning was deliberately dropped per Josh's own
  out-clause: phone motion sensors drift metres within a corridor and a dot that lies is
  worse than no dot.
- Map colors in Rover: green = validated this walk, teal = data complete, amber ⚠ =
  still missing details (spaceIncomplete). Voice-unsupported browsers get an honest
  banner and the fields still type.
- Verified: 24-check Playwright walk on an iPhone viewport (fake recognizer driven by
  the test): button only in Map View, mic gates on room selection, both spoken forms,
  voice confirm + thumb confirm, immediate persistence + repricing, spoken correction,
  green states, YOU pin, exit persistence, zero page errors. 296 unit tests green.

## 12q. ROVER POLISH — MOBILE PARITY + ONE MENTION, BOTH FIELDS (2026-09-01, Josh's phone test)

- **The map is now IDENTICAL on iPhone/iPad and desktop.** Room strokes use
  `vector-effect: non-scaling-stroke` (constant 3.5px screen width at any zoom on any
  device — a phone fitting the whole floor used to shrink them to hairlines); the
  always-on per-path drop-shadow is gone (it janked iOS pans — glow now only on
  hover/selected); the matrix image filter gained a 1.5px cyan drop-shadow so hairline
  walls read at quarter scale; room labels' counter-scale floor moved 0.6 → 0.34 and
  the visibility cutoff 60 → 44 screen px, so labels stay legible on a phone.
- **The zoom-reset bug**: MapCanvas re-fit on EVERY resize — and iOS Safari fires a
  resize when its URL bar collapses mid-gesture, yanking the view back to fitted.
  Now `userDrove` (any pan/zoom/pinch/wheel) locks the view; resizes only re-fit an
  untouched map; the ⤢ Fit button hands control back; a plan change resets. Same
  guard in the Calibration Editor's canvas.
- **Parser: one mention serves both fields** (Josh's catch): "101 Dr Smith's office
  carpet" → type Office AND name "Dr Smith's Office"; "12 exam room one" → type Exam
  Room AND name "Exam Room One". Rule: a type phrase spoken ONCE with a real word
  right before it, or a short tag (number/letter) right after it, stays in the name;
  spoken twice, first = type, second = name (unchanged); bare mention = type only.
  21 parser tests.

## 12r. POST-LAUNCH FIXES + CLIENT SCHEDULE EXPORT (2026-09-02/03)

- **Production is LIVE**: PR #32 merged staging→main 2026-09-01, gated deploy approved,
  https://opsmatrix.pages.dev. (Demo mishap logged: proxy 403 = origin not in
  ALLOWED_ORIGINS — the per-deploy `<hash>.opsmatrix.pages.dev` links are deliberately
  rejected; demo only from the canonical URL.)
- **Corridor sliver fix** (`planSnap.snapCollapsed`, PR #33): in a corridor both traced
  edges could snap onto the same strong wall and collapse the box. Rule: a snap may
  refine a trace, never destroy it — a stage that shrinks the drawn shape below 30%
  area (or crushes a bbox dimension below 25%) is rejected; `PlanStudio.cleanSnap`
  guards wall-snap and neighbour-seating independently.
- **Baked neon maps** (`neonMap.ts`, PR #34): iOS Safari silently drops the CSS
  filter+blend on SVG `<image>`, washing phone maps white. The matrix is now baked
  once per plan into cyan-on-transparent pixels (`neonizePixels` + 4-way halo), used
  by MapCanvas + Plan Studio (`.planneon`); live-filter `.planimg` remains only as the
  moment-of-load fallback. Label cutoff adapts (24px on <700px canvases); editor
  strokes/pins thickened. Stored plans stay light blueprints; printing untouched.
- **CLIENT SCHEDULE EXPORT** (Josh's client template, "exactly replicated, no
  deviation"): the client's own xlsx ships pre-extracted under
  `public/templates/client-schedule/`; `clientSchedule.ts` patches ONLY cell values
  (styles/borders/logo/7-Step panel/reminders pass through byte-identical) and
  `xlsxZip.ts` re-packs a stored zip. Header from the schedule: B2 name, B3 day
  bubbles, B4 hours, B5/B6 + timeline rows from the picked BREAK SCHEDULE; E2 org
  name; ritual rows re-time (start/start+10, end−10/−5/end); times print on anchor
  rows only (client's style); 20 assignment slots, overflow → identical page 2.
  New Scope → "Break schedules" (rules.breakSchedules: named A/B/C plans of
  break/lunch windows, per-section save with the flat breaks). Schedule cards gained
  ClientRow (Mon–Sun day pills, hours, break-schedule picker → ClassicSchedule.days/
  hoursStart/hoursEnd/breakScheduleId) + "⬇ Client schedule export" button.
  Verified: 331 unit tests; node build from real parts validated via openpyxl
  (values, styles, both pages) + Playwright click-the-button download re-validated.
- **Delete a whole building** (2026-09-03): the ✕ on Explorer's building tiles —
  two confirms (footprint counts, then "cannot be undone"), then
  `classicStore.deleteBuilding`: plans, rooms (by name OR plan linkage), schedule
  spaceOrder/roomTasks/routeStopMinutes, non-space links, buildingArt entry, and the
  building's sanitation/policing rounds in the routes store. NOTE the gotcha it
  surfaced: saveClassic never writes `opsmatrix_v7_plans` — any flow that changes
  d.plans must persist that key itself inside its commit (Plan Studio idiom).
  Rule for future template uploads: the AI reads the template and decides which
  OpsMatrix data fits which cells; client boilerplate stays untouched.
- **TEMPLATE MANAGER** (same day): Admin Settings → Exporting → "Schedule
  templates" — upload any client's sheet (.xlsx or .pdf), name it, and the name
  becomes an export button on every schedule card. `.xlsx`: stored byte-untouched
  (settings.clientTemplates, base64 ≤512KB); Max maps the cells IN-APP via the
  claude-proxy (`templateRead.ts`: sheet inventory → structured-output TemplateMap).
  `.pdf`: no workbook to preserve, so Max reads the page (pdf.js render) and
  RECREATES it as Excel (`sheetBuild.ts` spec→styled xlsx) — UI says to eyeball it
  once. Generic engine `templateExport.ts` patches any workbook by map (sparse
  cells/rows now inserted by `patchSheetXml`), page-2 clone on single-sheet
  workbooks, `xlsxZip.readZip` (stored + DecompressionStream inflate). With no
  templates saved, the bundled Akron button stands in. 340 tests; Playwright drove
  upload → named button → download (AI stubbed), openpyxl-validated.

## 12s. DENSE-SHEET ROOM DETECTION + THE BENCHMARK (2026-09-03)

Mission: make room detection RELIABLE on large, complex hospital sheets. The benchmark is
Josh's real Franciscan Lafayette Central 2nd-floor 11x17 PDF (~200 numbered rooms, five
wings) — cleaner and higher-resolution than most plans we'll ingest, so if detection fails
here the business doesn't work. **Measured result (EW wing, rooms 2101–2156, hand-labelled
answer key): 92.2% of rooms drawn in place with their printed numbers using a fully
automatic conservative reader, 100% with full-coverage readings, 98.4% with ±1.5% polygon
noise — zero misplaced, zero false or duplicate numbers in every run.** Corridors: 4/8
named in place (follow-up below).

**Why dense sheets failed before** (all four fixed):
1. One 2000px image of the whole sheet leaves a room 40–60px — the reader sees smudges.
2. The printed room-number stadium "bubbles" are enclosed regions themselves: fake rooms,
   room-severing walls, and snap magnets.
3. `snapToWalls`' default reach (`min(55, 0.035·width)`) EQUALS a room pitch on a dense
   sheet — correctly placed AI boxes teleported onto the neighbours' walls at ingest and
   the no-overlap rule then killed them.
4. Doors/windows on professional sheets are plain GAPS in wall lines (no swing arcs), so
   flood-fill detection leaked every room into the corridors/outside.

**The architecture now** (all pure pieces unit-tested; 365 tests green):
- **planSnap.ts** — `labelBubbles` (enclosure + stadium proportions + glyph-sized interior
  ink; a slim room holding its own bubble no longer matches), `textClusters` (glyph
  clusters catch wall-crossing bubbles), `eraseBubbles` (bubbles + text wiped from the
  ink), `sealDoorGaps` (short empty runs flanked by a thin wall cross-section are filled;
  one thin flank suffices — corner-hung doors; narrow rooms have thick flanks both sides
  and are never filled), `autoDetectRooms` upgrades (MAX-pooled ink downsample so 1–2px
  vector walls survive; seal-then-dilate; label-ghost filter; `maxSide`/`keepBorder`/
  `dilate`/`minAreaFrac` options), `snapReachFor` (reach for a placed seed = 25% of the
  seed's own short side, capped by the old default), `medianBubbleShort` (p70 — robust to
  junk detections; this is the sheet's printed-text size signal).
- **planTiles.ts** (NEW) — `tileGrid` sizes an overlapping tile grid from the bubble size
  (no bubbles → single shot, so magicplan scans and photos are untouched);
  `dropEmptyTiles`; `mergeTileRooms` merges per-tile readings into whole-sheet
  coordinates: same-number fragments union across seams, clipped readings lose to whole
  ones, cross-tile zone wrappers drop, and **readings with different printed numbers
  always coexist** — a printed number is evidence of a distinct room, so only same/no-
  number overlaps dedupe. `tilesForPicture` is the browser-side analysis.
- **aiPlanImport.ts** — `readPlanTiled` reads tiles concurrently (3 lanes, per-tile
  `emptyOk`, a failed tile fails the read honestly), merges, keeps progress messages
  plain ("reading section 3 of 15…"). `TILE_PROMPT_NOTE` tells the model edge-cut rooms
  are fine. Wired into BOTH `AiPlanImport.handleFile` (upload) and PlanStudio's
  "✨ Max draws the rooms" retry (`StudioPicture.renderRegion` carries the source
  re-render hook). The locate+crop now runs in BOTH answer modes (it was read-mode only —
  the no-sizes flow tiled the title block).
- **studioIngest.ts** (NEW) — the Calibration Editor's `cleanSnap` + AI-seed ingest
  extracted pure (PlanStudio delegates), so the harness drives EXACTLY the production
  path. Ingest uses the scale-aware reach and the number-aware no-overlap rule; the
  editor's snap gray is bubble-erased (`eraseBubbles(buildGray(...))`).
- **bench/** (NEW) — the scoring harness; see `bench/README.md` for the full workflow and
  scores. Playwright drives the real modules through the vite dev server with
  api.anthropic.com stubbed per tile. **Nothing derived from the real plan is committed**
  (PDF, answer key, readings all gitignored — public repo, real hospital); scripts
  regenerate everything from a dropped-in PDF.

**Staging feedback round (same day, Josh's first real run — on Fable 5)**: wall-TRACE
shapes (the model outlining wall lines instead of floor, chapel/lobby area) are now
rejected by an average-width test; doorway needle SPIKES from the snap's corner rebuild
are filtered (`dropSpikes`); a dedicated whole-sheet CORRIDOR PASS reads the circulation
space in one look and merges as a pseudo-tile (corridors fragment badly tile-by-tile);
prompts now spell out that corridors are wall-to-wall floor with their printed tags and
that doorway gaps never merge rooms; and the no-overlap rules got a hard principle — a
NUMBERED reading only ever loses to its own number, so sloppy corridor polygons can't
eat rooms. Round 2 (same day, hollow walls + missing rooms): walls on professional sheets have
WIDTH (two lines + cavity) — snapToWalls now seats every edge on the wall face NEAREST
the room's interior (raw face scan; a narrow white run behind a line is the cavity, a
wide one is the room), and the border-to-border rule checks for wall ink between two
edges before closing a gap, so neighbouring fills stop draping over walls and
overlapping. Shapes floating in blank space (a corridor polygon hallucinated into the
courtyard) are dropped by a boundary-support test — unless they carry a printed number.
And THE GAP FILL: after Max's rooms land, autoDetectRooms runs on the studio's own
bubble-erased gray and every enclosed room nothing covers is added as an unnamed shape
("N drawn from the plan's own lines — they need names"); oversized enclosures are
skipped (a courtyard is enclosed too — no real room is >5% of the sheet). Bench after
round 2: 100% clean, 98.4% at ±1.5% jitter, +31 gap-filled rooms on the benchmark
sheet, corridors 5/8. The AI model
moved to claude-fable-5-1 everywhere (reader, suggestions, proxy default — the proxy
FUNCTION must be redeployed to pick that up; done on staging 2026-09-03).

**Follow-ups / open**: corridor naming across tiles (fragments union under one name; EW2C/
F/G/H names get lost to per-tile leaks — corridors are not in the ≥90% room metric);
rooms opening into wide lobbies can't be separated by the LOCAL reader (the vision model
reads them fine — the harness documents them in extra-readings.json); staging validation
against the real model is the next step (the harness's reader is a conservative stand-in);
NW/SW/CW wings unlabelled (key covers EW — extending is mechanical: bubbles.mjs montage →
make-key.mjs).

## 12t. THE MOTION SYSTEM — TACTILE PRESS/HOVER PHYSICS (2026-09-04)

Josh's "$30M feel" initiative, step 1 of 3 (next: the 3D showcase view with a
spin-and-settle load animation; then rolling every screen onto the system).
The spec in his words: clicks should feel like pushing a real button with
pushback; room hovers should bloom slightly and a beat late, never snap;
treat it like a video game where feel matters.

**`src/motion.css`** — one motion law for both React apps, imported AFTER
`styles.css` / `pro.css` in each entry so it wins the cascade at equal
specificity:
- Tokens: `--m-press` 70ms (contact), `--m-glide` 200ms (color/glow),
  `--m-bloom` 260ms + `--m-bloom-delay` 50ms (room hovers), `--m-settle`
  320ms with `--m-spring: cubic-bezier(.34,1.56,.64,1)` (overshoot ~6% and
  settle back = the rebound).
- Press physics use the independent **`scale` property** (not `transform`)
  so they COMPOSE with the theme layers' translateY hover lifts: base state
  carries the slow spring transition (that animates the release), `:active`
  swaps in the fast 70ms press to `scale .96` (tiles/cards `.985`).
- Room bloom asymmetry: the `:hover` state carries `transition-delay`
  (transition props come from the DESTINATION state), so hovering blooms
  50ms late but un-hovering releases instantly — sweeping the cursor across
  a dense map never strobes.
- Calibration Editor shapes got a `.studio-shape` class on their `<g>`
  (PlanStudio.tsx) — hover bloom/press are scoped to `.tool-select` only so
  nothing wobbles under the reshape pins; the pins themselves swell 1.3x on
  hover. Panels/modals/toasts settle on the spring instead of appearing.
- `prefers-reduced-motion` kills all of it.

**classic.html**: the archive has its OWN deliberate motion language
(`--om-ease` with `!important`-forced .18s durations on button/a/select/
input) — do NOT fight it. make-classic.cjs injects only press DEPTH
(`button:active, .cursor-pointer:active { scale: .96 }`) at the END of body
(the archive's styles out-cascade a head injection), and the archive's own
curve animates it. Declaring transitions there would override the archive's
per-element transition lists and kill its hover motion — learned the hard
way, don't repeat it.

Verified live via Playwright computed styles: spring transition + pressed
scale 0.96 on `.pbtn`/`.btn`, 50ms-in/0ms-out delay on `.proom`, classic
press riding om-ease. 376 tests green, tsc clean, classic boots with no
page errors.

## 12u. THE 3D SHOWCASE VIEW + SPIN-AND-SETTLE (2026-09-04)

Step 2 of the "$30M feel" initiative (step 1 = §12t motion system; step 3 =
rolling every screen onto the design system). Josh's spec: the matrix should
read like his futuristic mockups — tilted, extruded, "more of a cube look" —
but it must stay TRUE to the detected rooms (his explicit worry: AI-video
generation invents artifacts), plus a spin-around-and-settle animation every
time a floor plan loads.

**`src/pro/iso3d.ts`** — the projection, pure math (18 unit tests):
- ORTHOGRAPHIC axonometric: spin around plan center, tilt back
  (REST_TILT≈55°, REST_SPIN≈-10°), z straight up. Orthographic ⇒ the
  ground-plane mapping is ONE affine matrix (`isoGroundMatrix` →
  ctx.transform lays the baked neon plan down as the floor), parallel
  lines stay parallel, and `isoUnproject` is exact — a tap on a roof
  resolves to the same plan coords the 2D map uses. No perspective warp,
  nothing invented.
- `extrudeRoom`: every polygon edge → a wall quad, lit by edge direction
  (fake key light from screen-left), walls sorted far-to-near; painter's
  order across rooms by centroid depth (`drawOrder`). Works because rooms
  are disjoint and share one height.
- `introPose(t)`: the load animation path — comes in flat, pulled back and
  ~110° over-rotated, sweeps around (easeOutCubic) and lands on the rest
  pose with a breath of overshoot (easeOutBack). INTRO_MS=1700.

**`src/pro/Map3D.tsx`** — the canvas renderer (canvas, not SVG: the intro
animates every face every frame; 200 rooms × ~7 faces would choke React
reconciliation). Self-contained gestures copied from MapCanvas (tap slop,
pinch, drag pan, wheel zoom). Scene state in refs; repaints ON DEMAND —
rAF runs only during the intro and the hover/press lerps. Hover blooms the
block taller over ~180ms (the motion system, canvas edition), press sinks
it, the selected room stands 1.45× tall with a white glowing outline.
Labels billboard upright on the roofs, gated by projected roof width, and
hidden until the intro is 75% settled. `prefers-reduced-motion` skips the
intro. Dim rooms (the #33404d "not in this schedule" slate) render low
(0.35× height) and faint. overlayFor renders as a translucent coat (NOT
the 2D stripes — v1 simplification). 220-room stress bench: 1.8ms/frame.

**`MapCanvas.tsx`**: `view3d` state persisted in sessionStorage
(`om_map_3d`) so the choice sticks across every map page; the 3D/2D toggle
rides the zoom stack (`.map3dbtn`); zoom/fit buttons route to the Map3D
imperative api ref when 3D is on. All map surfaces get it: Max Schedules,
Max Space Map View, Floor Care / Sanitation / Policing pickers — same
fillFor/flagFor/marker/onCanvas contracts in both views (a Sanitation dock
tap unprojects at z=0).

Verified in the browser: intro sweeps and settles, hover cursor + bloom,
click opens the room sidebar, 2D↔3D round-trip clean, no page errors.
394 tests green. Follow-ups: two-tone stripes in 3D; maybe drag-to-rotate.

## 12v. STEP 3 — THE WHOLE HUB ON ONE SYSTEM (2026-09-05)

The final step of the "$30M feel" initiative (§12t motion, §12u 3D view).
Method: a full Playwright screenshot survey of every hub-owned screen
first (Max Space ×4 tabs, Schedules ×3, Floor Care, Sanitation, Policing,
Workload, Scope, Exporting — scratchpad survey/, not committed), then fix
what the survey actually found rather than guessing. Verdict: the deep
theme already covered layouts and cards well; exactly TWO systematic gaps
appeared on every screen, both fixed in a "STEP 3" layer at the END of
pro.css (after the deep theme — same cascade law).

1. **Native form controls broke the glass.** Bare `<select>`s (Room
   List's "+ Add to…", Floor Care's task filter, all of Scope's rate
   dropdowns), default checkboxes, and stock time inputs rendered
   browser-white. Fix: `:root { color-scheme: dark }` (native pickers,
   dropdown lists, calendar popups all render dark) + the input-glass
   treatment on bare `select`/`option`/`input[type=time|date]` +
   `accent-color: #0d9488` on checkboxes/radios. Scope's formula inputs
   (which were washed-out gray) came right with color-scheme alone.

2. **Screens appeared instead of arriving.** The `arrive` keyframe
   (rise 14px + settle, 0.4s on --m-out) now runs on every card family
   on MOUNT, with a per-sibling nth-child stagger (45ms steps, capped
   ~310ms at child 8+; `backwards` holds cards invisible through their
   delay). Tab switches remount their subtree so the arrival replays
   when a screen is pulled up — and never on mere data edits, because
   React keeps live nodes mounted. `.wi-table tbody tr` ripples in
   faster (30ms steps) — a list should feel poured, not dropped.
   Verified live: wi-cards KPIs measure 0/45/90/…/310ms.

Notes: no skeleton shimmer was added — the hub is local-first and
renders synchronously, there is nothing async to skeleton. Classic's
Dashboard/Floor Plans pages looked dim in mid-transition screenshots;
that's the archive's own routeIn/fadeUp animation settling (verified
bright after settle) — archive-owned, untouched. 394 tests green;
build:classic not needed (pro.css only).

## 12w. THE STRUCTURED CAD IMPORTER (2026-09-12)

A client handed Josh a whole hospital first floor as DWG (FV-01, AC1032).
Inventory (via the GPL libredwg WASM in the dev sandbox — a DEV TOOL only,
never shipped): a facilities-managed file with 859 closed space polylines
on SP-PLINE and 858 block-attribute tags (Room Number / Room Usage), every
tag matching a boundary. Files like that don't need detection — they get
TRANSCRIBED.

**`src/pro/cadImport.ts`** (pure, 15 tests): a string-aware DXF entity
reader (LWPOLYLINE/POLYLINE closed polys, TEXT/MTEXT with inline-format
cleanup, INSERT+ATTRIB tag capture, $INSUNITS) + the room builder:
- candidates = closed polylines with room-plausible areas; units from the
  header, or guessed so the median room lands in a believable sq-ft band.
- matching runs TWICE: pass 1 lets strong tags claim the smallest
  containing candidate and VOTE for the space layer; pass 2 rematches
  preferring that layer. Without pass 2 a tag over a desk claims the desk
  outline — FV-01 lost 44 rooms to exactly that.
- free TEXT is fallback-only (grid bubbles live there); untagged polys
  survive only on the winning layer (real unlabeled spaces, not furniture).
- `cadUsageToScopeLabel`: the CAD abbreviation dictionary (PAT. RM.→Patient
  Room, TLT→Restroom, CORR→Corridor, EVS/SOILED→Utility Room…), deliberately
  conservative — unknown words stay "" = Needs review, never a silent wrong
  price. Soiled-utility KEEPS its words in roomName so Max Sanitation's
  /soil/i room matcher still fires.
- `cadLooksStructured`: ≥5 numbered rooms and ≥50% numbered → the upload
  flow skips the AI read entirely.

**Wiring**: AiPlanImport tries the structured path first for every .dxf;
on success the Calibration Editor opens with EXACT shapes (new PlanStudio
prop `initialExactShapes` — loaded as-is, never snapped/deduped/ingested),
knownSqFt from the geometry, sizesFromFile=true. Polygons land on the
raster through the shared `dxfTransform` (extracted from dxfToPicture — one
mapping, never re-derived). CAD rasters draw at ~4px/ft (2000–4800px cap)
so a 954-ft floor stays crisp under zoom. Unstructured DXF falls through
to raster+AI as before. The DWG error message now teaches Save-As-DXF.

**Validated on the real file**: converted FV-01 DWG→DXF in the sandbox
(scratchpad script; the client file and its DXF stay OUT of the repo —
public repo, real hospital), then E2E through the real UI: upload → 2.2s →
859 shapes in the editor, 857 numbered, 0 orphan tags, 73% auto-typed to
Scope, exact sq ft (median 148). Clicked FVE1-880: curved corridor, 2416
ft², type Corridor. 409 tests green; build:classic untouched.

**Field fix, same day (Josh's staging screenshot — "crooked rooms")**: the
CAD rooms shipped straight but DISPLAYED crooked. Root cause was ours, twice
over: shipped plans stored geometry on a fixed 1400px canvas (1.5px/ft on a
954-ft floor → rooms 3–26px wide), and `rectifyForDisplay`'s fixed 2.5px
vertex merge ate real 2.3px wall jogs, welding two straight walls into one
diagonal. Fixes: `rectifyForDisplay` tolerances are now PROPORTIONAL to the
polygon (merge ≤ 8% of the short side capped at 2.5px; never flatten a jog
deeper than 25% of the room — big sloppy AI/hand traces still square up),
and PlanStudio ships at the PICTURE's own resolution (`shipSize`, capped
4800). Verified E2E: upload → ship → stored visualPts for FV1-521/522/523
measure 0.00° off-axis, FV1-028 keeps its genuine 26° notch. 412 tests.

## 12x. DEPARTMENT EVERYWHERE + UNKNOWN-TYPE VISIBILITY (2026-09-13)

Josh's asks after the first real CAD import:
- **Unknown space types**: nothing changed in the RULE (an unknown usage
  ships with roomType "" = Needs review — never a silent wrong price), but
  the CAD import notice now NAMES the unknown words with counts ("12 rooms
  use words Scope doesn't know yet (VEST. ×6, ALCOVE ×6, …)") so the
  manager can add them as Scope room types in one trip or pick per room.
- **Department on the room click**: the Max Space Map View sidebar
  (SpaceSidebar) gained a Department field — datalist of every department
  the account already uses, typing a new one creates it (same pattern as
  RoomEditor / the Calibration Editor). ScheduleRoomSidebar deliberately
  not touched: it's assignment-focused and links to "edit room details".
- **Rover speaks departments**: roverParse understands labeled
  "department <words>" (parsed BEFORE the room number so "department 4
  east room number 102" doesn't donate digits; Title Cased; new FILLER).
  RoverMode shows the field (datalist) and the department is STICKY for
  the walk: say "department imaging" once and every room opened after
  pre-fills it until a different one is spoken/typed — a walker validates
  a wing at a time. The room's own saved department always wins over the
  sticky one. 417 tests (5 new parse cases); verified live in the sidebar.

## 12y. SUPABASE DATA API GRANTS (2026-09-23)

Supabase email: from **2026-10-30** new tables in `public` no longer get
automatic Data API grants. Our live project's existing tables are
unaffected (they keep their grants), but all four migrations relied on the
auto-grant — a FRESH environment built from them after that date (new
customer project, DR rebuild, `supabase db reset`, preview branch) would
come up with every table unreachable through supabase-js.

Fix: **migration 0005_data_api_grants.sql** — explicit grants on all
tables/sequences to `authenticated` + `service_role`, deliberately NOT
`anon` (every policy requires an authenticated org member; invite
redemption is a security-definer function — anon never passed RLS, so this
is a small hardening with zero behavior change). RLS stays the only
security boundary. Safe to apply to the live project any time (re-grants
are no-ops): `npx supabase db push` or paste into the SQL editor.

**CONVENTION (also in the migration header): every future `create table`
must, in the same migration, enable RLS + grant to authenticated /
service_role — or the Data API can't reach it.**

## 12z. SCHEDULES-MAP WORKFLOW FIXES + THE DEPARTMENT SYSTEM (2026-09-25)

Josh's production batch:
- **Zoom no longer resets per tap**: MapCanvas's fit effect keyed the whole
  `plan` OBJECT, which is rebuilt on every commit — each room tap while
  assigning a schedule refit the map. Now keyed `[plan.id, plan.w, plan.h]`.
- **Live schedule bar on the map**: the "✏ Editing …" strip carries the
  SAME `scheduleMinutes` total and HoursBar as the Schedules tab (one
  truth — both always used the same totaler; the map just never showed
  target or bar). Minutes legitimately go DOWN too: tapping a room already
  on the schedule REMOVES it, and taking a room whose base clean another
  schedule owned shrinks that one.
- **Room minutes on labels**: confirmed for Josh — that's computeMinutes
  (General Clean + type minutes + tasks), the same number schedules sum.
- **SpaceSidebar Save button**: edits now BUFFER in a draft and commit on
  💾 Save (button reads "✓ Saved" when clean); switching rooms or closing
  auto-saves pending changes, so nothing is ever lost. Room-type changes
  refresh auto-tasks in the draft live. Floor type verified: unset prices
  at the hard-floor rate (isCarpet("")=false) — times always flow once
  sq ft exists; the picker's empty option now SAYS so.
- **THE DEPARTMENT SYSTEM** (`departments.ts`, pure + 6 tests): colors in
  `v7.settings.departmentColors` (validated on read); `colorForDept` =
  stored pick, else a stable hash into DEPT_PALETTE (10 colors, disjoint
  from SCHED_COLORS so an outline never reads as a schedule fill).
  Max Space Map View → **🏷 Departments**: tap rooms to select (white
  stripes), name + color dot + "✓ Assign N rooms"; the map recolors by
  department, legend lists them. Max Schedules map → **🏛 Dept outlines**:
  ONE border around the OUTER edge of all the department's rooms combined
  — never per-room boxes (Josh's correction to v1, same day). A department
  split by another department's corridor gets a separate border per
  disconnected cluster (his administration-split-by-billing example).
  Geometry in `departmentBorders()` (departments.ts, pure + 10 tests in
  departmentBorders.test.ts): paint room polygons into a ≤1440-wide grid,
  then a morphological CLOSE — dilate to bridge wall-thickness gaps
  (joinPx = max(8, min(planW,planH)*0.008); neighbours merge, corridors
  don't), erode the same amount so the traced line lands ON the rooms'
  own walls (v2's dilate-only halo cut through neighbouring rooms — Josh
  caught it) — 4-connected components, edge-walker contour trace per
  component, RDP simplify, back to plan px. **Shared walls hatch between
  the two colors** (Josh, same correction): `outlineRuns()` samples each
  loop, stretches within joinPx*1.25+2 of ANOTHER department's border
  become one midline run carrying both colors (emitted once, by the
  lower-indexed border); MapCanvas draws those as two overlaid dashed
  paths (dasharray 10/10, offset 10 — alternating color ticks), solid
  runs keep the loop's crisp original vertices. `departmentOutlineRuns()`
  is the one-call MapsApp uses. MapCanvas `outlines` prop
  (`.deptborder`, non-scaling 5px stroke, pointer-events none) renders
  after the plan image, under labels; rooms keep stroke=fill. The same
  borders show in Max Space dept mode. 3D view outlines: not yet
  (follow-up).

433 tests green. E2E-verified: zoom survives taps, bar live-updates
(including the remove case), save round-trip, 2-room assign with stored
color, cluster borders on both maps hugging the room union to ≤0.4px
(the halo overshot ~15px), and the demo's one true shared wall
(Bedroom 3 ↔ Bedroom 2, 7px) rendering as a single two-color hatched
midline while corridor-separated departments stay solid-only.

## 12aa. SCHEDULES EXPORT — A RAW WORKBOOK TO RE-CREATE THE SCHEDULE (2026-09-29)

Josh's client-handoff ask, sharpened same day: the client's digitization
partner must be able to RE-CREATE the schedules in their own system —
however long each task takes, the order, the breaks, everything. Admin
Settings → Exporting's third tile, **🗓 Schedules export — Excel**
(`schedulesWorkbookSheets` in exportData.ts, pure + 6 tests in
exportData.test.ts), writes FIVE sheets joined by Schedule # (+ Stop #):

- **Schedules** — one row per schedule: #, name, shift + start/end times,
  days ("Mon Tue …" via sched.days), worker, target hours, and the doc
  totals (room stops, room minutes, schedule-task minutes, break minutes,
  total).
- **Room Stops** — one row per room in cleaning order (the tap order),
  timed start→end (end = start + minutes, so each stop's end is the next
  stop's start), with the designations (building/floor/department/type/
  sqft/priority), the visit's task summary and its minutes.
- **Task Minutes** — one row per task per stop: how long EACH task takes
  in that room, straight from computeMinutes' own itemized lines
  (General Clean formula line, room-type qualifier, each extra task),
  plus a "Room minimum top-up" row when the per-room minimum clamps up —
  so the task rows always sum to the stop's minutes.
- **Schedule Tasks** — discharges/project work with count, minutes and
  linked room numbers.
- **Breaks** — each break's window, minutes, and after which stop it falls.

All built on buildScheduleDoc — the same engine as the printed sheet, so
the file always matches the screen. Deliberately ALL schedules (scope
pickers don't apply — a schedule split by scope would mislead an ingest)
and raw on purpose: no totals pages, no formatting. Filename
`opsmatrix-schedules-YYYY-MM-DD.xlsx`.

439 tests green (incl. exact per-task math: 180 ft² carpet room → General
Clean 4.5m + High Dusting 1.5m; counted discharges 4×25=100m with the
linked room resolved to its number). E2E: exported live from the demo
walkthrough — "✓ 3 schedules, 10 room stops, 5 sheets".

## 12ac. GENERAL CLEAN AS ITS STEPS, THE END-OF-DAY ROUND, ✎ RENAME, CHECK THE NUMBERS (2026-11-02, Josh's day of asks)

Josh, over the day: "a second trash pickup at the end of the day… bolted into one thing" · "rename the patient rooms without going off the rails… my own letter value, then the number, then the room type abbreviation" · "we need an investigation into the numbers" · "there's no way to select no general clean for corridors… the general clean should include high dusting, trash pull, mopping… the schedules should show the tasks, not 'general clean'… I don't want to post how long it takes" · "the cleaning time should have changed, but it didn't… a baseline clean time for the space, and each task acts as a qualifier… the baseline should match up with the ISSA… divvy it out… I want to be able to take things away and put them back in."

- **End-of-day round** — *(2026-12-15: now one of several ROUNDS — start of shift, set times, end of day — see §12aw; `taskRounds` / `setTaskRounds` are the reader and writer.)* (`TaskRule.when: "with-room" | "end-of-day"`; `isEndOfDayTask`, `splitEndOfDay` in rules.ts; `DocRound` in scheduleDoc.ts). A task marked "end of day" in Scope is done after all the rooms as a return pass (↻), anchored to shift end − end duties − the round − breaks that fall inside it. The printed sheet shows the round band (`tr.pround`) with ↻ order cells; the schedules workbook writes the return visit as its own stop row ("Visit" column); the Schedules card shows the round block.
- **✎ Rename rooms** (renameRooms.ts, RenameMode.tsx) — a side panel in three numbered steps (`.renamepanel`): pick the rooms on the map; choose the new name — the room type, type + number, **your own letters** (a letters table, e.g. FPKb → PKT, kept in `om_rename_letters`) + the number + an ending (the existing name / the type shortened (`om_rename_type_abbr`) / the type in full / nothing), or a custom pattern — with a live preview; then rename. `planRename(picked, pattern, rules, abbr)`; `splitNumber`; `mappedPrefix` (an empty table changes nothing). Bulk change rule: preview first, undo after.
- **Check the numbers** (roomTypeCheck.ts). Each Scope type card says how its rooms run (count · typical size → minutes · size and time ranges · min per 100 sq ft) and lists the rooms whose time or size doesn't match the rest (`checkType`: 2.5× / 0.4× the typical size, tasks added by hand, missing the usual ones, no square footage; `checkAllTypes`, `EMPTY_CHECK`). `roomMinutes(rules, sp)` tells cleaning from floor care. The Max Space sidebar has a **"Why N min"** block listing every minutes line. The Schedules map labels EVS minutes only (`MapCanvas.minutesFor`); Max Space's label is still the room's whole time.
- **General Clean = the account's one list of steps, divided up** (supersedes §6's "ONE General Clean line"). `rules.general.includedTasks` is the account's list (Scope block "General Clean — what it includes"); a type follows it (`followsAccountGeneralClean(rt)` — the card says "same as the account's General Clean list"), adjusts its own (`rt.includedTasks`; "changed for this type only"; "Use the account's list instead"), is timed by its steps (`method: "tasks"`) or has no General Clean at all (`method: "none"` — à la carte, the extras are the whole job; `hasGeneralClean(rules, space)` false). `includedTasksFor(rules, typeId)` = the type's list, else the account's, else the old default; `includedTasksForRoom(rules, space, includeOff?)` = the steps this room does: floor-tied steps only where its floor calls for them, never on a type in the step's `floorSkipTypes`, minus `space.stepsOff`. **`gcBreakdown(rules, space)`** — the type's ISSA time is the whole (`full`, `fullText`); each step takes its share at its own rate (Trash Pull 2 min, Mopping 1 min/68.67 sq ft…); the rest is the `baseline`; where the steps' own rates add to more than the whole (small rooms) they are scaled to fit (`scaled`, baseline 0); method `tasks` has no baseline (the steps are the whole); `minutes` = baseline + the steps that are on. **All steps on = exactly the type's ISSA time — nothing is re-priced.** `computeMinutes` writes "General Clean baseline — <worked line>, minus its steps below = X min" plus one line per step ("Trash Pull — part of General Clean · 2 min", "· fitted into the ISSA time" when scaled); a room with no steps keeps the one "General Clean — …" line. `generalCleanLine(rules, space)` = the worked text, "− <step> N" for steps switched off. `STANDARD_TASKS` Spot Mopping (1/300) and Surface Wiping (1/250) arrive in every rulebook by migration. Migration: the per-type list most types shared becomes the account's and those types follow; `intakeToScope` writes the facility's list to the account.
- **Per room, in the schedule** — the Max Schedules room sidebar's "This room needs — tap a task to take it off this room or put it back": the General Clean's steps as buttons with their share of the minutes (`.ptask.off` = struck through, saved in `stepsOff`), the room's extras (tap removes), "+ task" buttons to add one; `syncSpaceMinutes` after every tap, so the room's minutes, the schedule's total and the printed sheet follow.
- **Printed sheets list the steps**, never the words "General Clean" (`coverageTaskLabels(rules, cov, space)` → `includedTasksForRoom`); the print preview has a **"Show minutes"** switch (`om_print_minutes`; `.printdoc.nominutes` hides `.c-min`/`.pmin`, shows `.pnomin`).
- **Schedules follow Scope** — `refreshScheduleCoverage(data, rules, spaceIds?)` (classicStore.ts): for every room on a cleaning schedule, its coverage drops tasks the room no longer needs and the owning schedule (primary, else first) takes the uncovered ones (never floor care). Called after Scope saves (`commitRules`), the Max Space sidebar, the room editor, Rover saves, Workload bulk changes and Clone. Before this, a room's schedule kept the task snapshot from the day it was added, so a Scope change "did nothing" (Josh's 42-minute corridor).
- Tests: rules.none, gcBreakdown, refreshScheduleCoverage, renameRooms, roomTypeCheck, scheduleDoc (round + step labels), exportData (Visit column, steps). Browser checks (session scratchpad: `check-gcnone.mjs`, `check-numbers.mjs`, `check-round-rename.mjs`) run on an iPad-size build with Josh's backup — counts and pass/fail only, no room names printed.
- **Later still — proprietary details behind ONE checkbox** (Josh: "a check box that allows proprietary timing information to be exported; if it's not checked, it won't be — we don't change everything, we just give the option"). Schedules tab → "Include proprietary details when printing or exporting — times, priority, estimated minutes" (`om_proprietary`, off by default, `readFlag`/`writeFlag` in MapsApp). Off: the printed sheet hides the TIME column and the run's clock range (`.ptime`), the PRIORITY column and EST. MIN (`PrintSchedule` props `showTimes` / `showPriority` / `showMinutes` → classes `notimes` / `nopriority` / `nominutes`); the print bar says "kept back" / "included" and points to the checkbox (its own "Show minutes" switch is gone). The client export's Est. Minutes column reads "—" (`UNREPORTED`).
- **The client schedule export is a plain Excel sheet** (Josh: "room number, room name, room type, the cleaning tasks, priority level, schedule name, shift, hours, unit, building — all in order of the schedule"; later: "+ square footage"). `clientScheduleRows(data, rules, sched, { includeMinutes })` in exportData.ts, `CLIENT_SCHEDULE_HEADERS` = Stop #, Room Number, Room Name, Room Type, Square Feet, Cleaning Tasks, Priority, Est. Minutes, Schedule, Shift, Hours, Unit, Building — the rooms in cleaning order, then the end-of-day round's return visits ("↻ N"). Written with SheetJS (`loadSheetJs`) as "<num name> — client schedule.xlsx" from the schedule card's "⬇ Client schedule export". The template-fill path stays: one button per uploaded template, else "⬇ Fill sample template" (`downloadClientSchedule`).
- **Breaks come out of the shift's hours** (Josh: "first shift is set from 7 AM to 3:30 PM; regardless if a break is paid or unpaid it takes out of that shift — it doesn't add an extra 30 minutes… the shift configuration sets the parameters"; supersedes 2026-10-12's "unpaid adds on to the day"). `shiftFor` → `{ start, end (the record's own), spanMinutes, paidMinutes = span − unpaid breaks, unpaidMinutes }`; `buildScheduleDoc` runs the whole day inside the record's hours (breaks resolve against them; `totals.shiftMinutes` = span, `paidShiftMinutes` = the paid part); `scheduleCapacity` → `{ shiftMinutes, paidMinutes, paidBreakMinutes, unpaidBreakMinutes, workMinutes = shift − every break }` (no longer `targetHours`-based). The Schedules card's hours bar and tooltip count every break; Scope's "Unpaid" box says the time isn't paid but still comes out of the shift. Tests: scheduleDoc.test.ts "breaks come out of the shift's hours".
- **Last word of the night — no priority on the printed sheet at all** (Josh: "the priority status can go away completely — that's not a data point I'm collecting for this project; it can remain in the system and in the Excel file"). `PrintSchedule.tsx` has no PRIORITY column and no "high priority" count any more (`showPriority` and `.nopriority` are gone); the proprietary switch governs times and minutes only ("Include proprietary details (times, minutes)"). Priority stays on rooms, in Max Space, and in the Excel exports (client sheet "Priority", Room Stops "Priority (1-3)"). Josh also declined gating the five-sheet Schedules export behind the switch — it keeps its timing; only the client sheet and the printed schedule follow the checkbox. Shared flag helpers moved to `src/pro/flags.ts`.
- **Night — "Save as PDF" without a print dialog, the checkbox in the print bar, the export by building / floor / department** (Josh: "where is the check box when I click on print schedules? … I can't print/save as PDF, the button doesn't do anything" · "I don't know what unit is… PKBNC and the 102" · "it should have floor… separate it out by floor and by department"). `src/pro/pdfExport.ts`: `pagesToPdf(pages)` draws each `.printpage` with html2canvas (2×, `onclone` → `pinSvgStyles`: computed SVG styles pinned, the plan `<image>` moved under the room paths with translucent grey fills, since the renderer has no blend modes) into a Letter PDF (jsPDF); `handOffPdf(blob, name)` → the share sheet on a handheld (`preferShareSheet`: iPad/iPhone/Android or a touch Mac, i.e. an iPad — Print, Save to Files, AirDrop, Mail) else a download; `inStandaloneApp()` hides the useless 🖨 Print button in the home-screen app. The print bar: the proprietary checkbox (same flag as the Schedules tab — state lives in the hub, `proprietary` / `setProprietary` passed to both), "⬇ Save as PDF" (build) → "📤 Print or save the PDF" / "⬇ Download the PDF" (hand over — a second tap on purpose: the share sheet only opens straight from a tap). html2canvas 1.4.1 + jsPDF 2.5.2 are dependencies vendored at build time by `scripts/copy-vendor.cjs` into `public/vendor/` (gitignored, like SheetJS). Client export columns now: Stop #, Room Number, Room Name, Room Type, Square Feet, Cleaning Tasks, Priority, Est. Minutes, **Schedule #, Schedule** (apart — "102" is the schedule's own number, given in order of creation), Shift, Hours, **Building, Floor, Department** — the room's own, so a sheet sorts by any of them (the "Unit" column is gone; it was the schedule's name again).
- **Same evening — the printed sheet carries no product branding** (Josh: "remove the OpsMatrix branding from the schedule when I export it for a printed schedule"): `PrintSchedule.tsx` headers show the schedule number + date in the `.pbrand` slot, footers keep "For Internal Use Only" + the page line. The client Excel export (`exportInput` in MapsApp → `planClientPages` / `planTemplatePages`) writes the organization cell only when Admin Settings → Account → Organization Name is set; blank leaves the template's own text (it used to write "OpsMatrix"). **Other schedules stay in sight while editing one**: the Schedules map's `fillFor` paints rooms on other schedules in their own color toned down (`dimColor`, a 50/50 mix with the resting grey `#33404d`); the edited schedule keeps its full color, unscheduled rooms stay grey; the editing bar says "other schedules show lighter in their colors".

## 12ad. ROVER VOICE REBUILT + TWO TABLETS EDITING AT ONCE + WHERE EVERYTHING STANDS (2026-12-05)

Josh, from his iPad, two days before a Monday go-live: "I'm not sure if the two things branched off… get everything under one umbrella" · "voice to text in Rover mode is still very, very touchy and not good" (asked which: picks up everything, hears wrong, wrong box, cuts out — "all of the above") · "install and use my program on multiple tablets… a partner working with me… communicate with each other" (asked how: "both editing at once").

**STATUS: everything in this section is on branch `claude/quirky-darwin-1p37cd`, pushed, NOT merged to staging or main. 708 tests green; browser-checked with a pretend recognizer and a pretend server — NOT yet on a real iPad, NOT yet against the real Supabase.**

### Where everything stands (audit, 2026-12-05)
- **GitHub is the whole picture as far as anyone can see from the cloud.** `main` = `3939f25` (2026-11-02 evening). Josh's PC (`F:\ops matrix`) was not reachable; he wasn't sure whether anything newer sits there unpushed. **Next session on the PC: `git status` and `git log origin/main..HEAD` in `F:\ops matrix` before anything else**, and pull.
- **Three live sites, three different ages** (Josh wasn't sure which one his iPad's home-screen icon opens — find out before Monday; the data lives wherever that is):
  | Site | Mode | Last deployed |
  |---|---|---|
  | `jwakely08.github.io/opsmatrix-scheduler` | LOCAL (no sign-in; data only on that device) | 2026-11-03, = main |
  | `staging.opsmatrix.pages.dev` | CLOUD (sign-in, sync) | 2026-11-03, = main |
  | `opsmatrix.pages.dev` (production) | CLOUD | **UPDATE 2026-12-07: production deployed again, green, from main `14233df` (§12af) — the rest of this cell is history.** GitHub showed ONE production deploy run before that: 2026-09-01 (`7ad4d5d`) — 52 non-merge commits behind main (no Clone, compass, Rover saves, CAD import, General Clean steps, PDF…). `deploy-production.yml` is active and triggers on push to main, yet no later push produced a run. Not diagnosable from the cloud session (environment settings and Cloudflare aren't reachable). **Verify on the iPad (is there a ⎘ Clone button in Max Space → Map View?) and fix before relying on production.**
- **Two open PRs, never merged** — features that exist only on their branches: **#80 `claude/handoff`** ("Help from Claude": a switch on the Scope page + a Cloudflare Pages Function/KV mailbox + a CLI so a Claude session can edit one device's data; this is the missing §12ab) and **#52 `claude/schedule-matrix`** (Max Schedules → Matrix: every schedule as a colored block). Both are far behind main now (50 and 84 commits). Josh hasn't decided: bring up to date and merge, or close.
- **On main but never written up here until now** (commit `c8d23a1`, 2026-10-28):
  - **⎘ Clone** (`cloneRoom.ts`, `CloneMode.tsx` — `useCloneMode`, `CloneBar`): a button in Max Space's Map View and in Rover. Ticks pick what copies (room type, floor type, fixtures by default; department, priority, cleanable, tasks, notes on request — never the number, name or square feet). First tap = the room to copy from; every tap after copies onto that room, until Clone is off. Undo puts the last room back.
  - **Compass** (`compass.ts`, `MapCanvas` prop `compass`): a button in the map's top-left, Max Space and Rover only. As drawn (default) / North up / Turns with me (device compass). A plan doesn't know north, so each building is set once per device: face the way the top of the plan points, tap Set. Taps, drags, pinches, Fit and the room glide all work on a turned map; turning pivots on the open room or the YOU pin.
  - **Rover saves** (`adfd599`): every way out of a room saves; zoom holds; voice lands on the floor's own numbers ("297" → FV4-297).

### Rover voice (`roverVoice.ts` new; `roverParse.ts`, `RoverMode.tsx`, `pro.css`)
Why it was "touchy": the mic stayed open the whole time a room was open and EVERY sentence it caught was parsed into the card — leftover words became the room name, a leading number became the room number, "…next" saved and closed the room — and leaving a room saves what's on the card. So corridor talk was written into rooms. On an iPad the recognizer also stops at every pause and was restarted blind (words lost in the gap while the header still said LISTENING), and it can hand over one sentence twice or in growing pieces.
- **The mic opens with the room and turns itself off after 7 quiet seconds** (`QUIET_MS`). The big **🎤 button** on the card opens it again and always says what the mic is doing: "Tap to talk" / "One moment…" / "Listening — tap to stop". **"Keep listening"** checkbox (per device, `om_rover_keepmic`, off by default) is the old always-open behaviour.
- **`RoverVoice`** (pure class, fake-recognizer tests in `roverVoice.test.ts`): true state from the recognizer's own events (`off | starting | listening | denied | unsupported | trouble` + why: `quiet`, `no-connection`, `no-microphone`, `wont-stay-on`); restarts through iOS pauses showing "starting" in the gap; a recognizer that ends the instant it starts 4× is stopped (no endless loop); a sentence delivered twice within 2.5 s counts once; a longer version of the last sentence (`replacesLast`) undoes the shorter one first ("one oh two off" → "one oh two office carpet" never leaves "Off" in the name); `maxAlternatives = 3`; closes when the page is hidden.
- **"Heard: “…”" + ↩ Undo** on the card (and "undo" / "scratch that" by voice): the card goes back to how it was before the last sentence. Typing clears the undo.
- **A real bug fixed**: "…zero fixtures confirm" in one breath saved the card as it was BEFORE the sentence (the confirm ran before React applied the draft). `setDraftNow` writes the ref and the state together.
- **Parser**: "confirm"/"save it" always count; "next"/"looks good" at the end of a sentence count only when the sentence carried a room detail — "who's next?" does nothing at all. `SOUNDS_LIKE`: "to/too fixtures" = 2, "for sinks" = 4, "a sink" = 1, "fixtures none" = 0. Plurals are the same room type ("offices", "exam rooms"). **`pickAlternative(alts, rules, ctx)`** scores the recognizer's guesses and takes the one that reads most like room details ("102 office" over "102 offers").
- Verified: 26-check Playwright walk (iPad-size viewport, pretend iOS recognizer): states, live words, growing-pieces, undo, overheard talk, second guess, quiet close, tap to talk, same-breath confirm saved, keep listening. **Not verified on a real iPad** — and nothing here makes Apple's recognizer hear better; it makes mishearing visible and undoable, and stops it listening when nobody is dictating. If it's still not good enough on the floor, the next step is a different recognizer (a server transcription model through the existing proxy — needs a connection).

### Two tablets editing at once (`workspaceMerge.ts`, `syncBase.ts`, `syncEvents.ts` new; `syncEngine.ts`, `CloudGate.tsx`, `MapsApp.tsx`; migration `0006`)
What was there (§12e): whole-store sync — all rooms are ONE store. Two people editing at once meant, every ~20 s, a browser prompt "OK = load the newest / Cancel = keep THIS device's" on one tablet, and either answer threw away one person's work; a pull reloaded the page (kicking a walker out of Rover); and two saves in the same second could overwrite each other silently (stores written first, revision checked after).
- **Combine, never ask** — `mergeStore(base, local, server)` / `mergeJson`: lists of records (anything with `id`; a plan's outlines by `spaceId`) merge record by record, records field by field; lists of plain ids (a schedule's room order) = this device's order minus what the other removed plus what it added; deleted-there-but-changed-here is kept; the very same field changed on both → this device's. The **base** (each store as both sides last agreed) lives in its own IndexedDB database `opsmatrix-sync-base` (`deviceBase()`), seeded on the first in-step look after an upgrade. **No base at all** → every record either side has is kept and the SERVER's value wins a differing detail (a stale tablet can never wipe out the other's work).
- **`SyncEngine.tick`**: `absorb()` (fetch rows, re-check the rev, merge, then check-and-write with no `await` in between so no edit slips in, `saveMeta` with the SERVER's fingerprint, base last) → `push()` what the server still lacks. Looks every 8 s (was 20), 1.2 s after a collision. `onConflict` is no longer called.
- **`push_workspace(expected_rev, stores jsonb)`** — `supabase/migrations/0006_push_workspace.sql`: one transaction, rev checked FIRST, nothing written on a mismatch (returns -1), directors + supervisors only, own org only. **Josh must run it on staging and production** (Supabase dashboard → SQL Editor → paste the file → Run; works from an iPad). The engine falls back to the old two steps when the function is missing (`rpcMissing`) — fine for one device, NOT safe for two saving at once.
- **Live apply**: the engine calls `onApplied(keys)`; `CloudGate` fires `opsmatrix:workspace-applied` (cancelable); `MapsApp` re-reads rooms/plans/rules for `LIVE_STORES` and cancels the reload — a walker in Rover stays in Rover with the half-typed card intact. Other stores (floor care, routes, non-space, plan studio) and classic.html still reload.
- Tests: `workspaceMerge.test.ts` (17), `syncEngine.test.ts` two-tablet block (13, incl. a 600-step random walk with colliding saves — every edit on both tablets at the end), `supabase/tests/push-workspace.test.sql` (7 checks; plus a true two-connection race run by hand: second save got -1, nothing overwritten). All six migrations + both SQL tests ran on real Postgres 16 this session.
- **Known limits**: (1) still whole stores on the wire — every save uploads the whole rooms store and the other tablet downloads it (fine on Wi-Fi; heavy on a weak signal with whole buildings; never measured at Fairview size against Supabase); (2) "at once" means within ~10–20 s, not keystroke-live; (3) ✓ Confirm in Rover saves the whole card, so two people confirming the SAME room in the same half-minute → the later one's card wins for that room; (4) the partner needs their own account in the same organization (director creates an invite code; `supervisor` can edit, `staff` is view-only); (5) only the CLOUD sites sync — the no-sign-in site never will.

## 12ae. THE SCHEDULES EDITION — AI OFF, SCHEDULE-BUILDING PAGES ONLY (2026-12-05, evening)

Josh: *"I wanna do it web based so we can have two different logins… I wanna disconnect AI from it unless that's detrimental to uploading floor plans — I have CAD files for everything… I'm only using it for space inventory and building schedules… it's not even so much management software anymore."*

**STATUS: MERGED AND LIVE 2026-12-07 (PRs #105–#107; see §12af). Walked end to end in a real browser in the edition build (CAD import of two floors → room edits → filters → Clone → Rename → 3D → Rover with a pretend microphone → schedules created, rooms tapped on and off → client export, sample template, print preview, Save as PDF → every remaining page): zero page errors, zero AI requests. NOT yet checked signed in against the real Supabase.**

**One codebase, two builds** — `src/pro/edition.ts` reads two build variables once:
- `VITE_AI=off` → `aiEnabled = false`. Nothing calls Claude: `anthropicRequest()` (the one door every hub AI call goes through, `src/bridge/aiPlanImport.ts`) throws `AI_OFF_MESSAGE`; `aiProxy()` returns null; in classic, `wireAiOff()` (`scripts/fusion-ui.js`) answers any `https://api.anthropic.com/` fetch locally with a 403 and never lets it leave the device. Every AI control is gone: Ask Max, the floating talk button, the API-key fields, "✨ Max draws the rooms", "Ask Max about unclassified names", client-template reading (Exporting), "Max reads a picture/PDF". Wording that named Max in the Calibration Editor reads plainly ("Check the rooms, then ship", "Room from the file").
- `VITE_FOCUS=schedules` → `schedulesOnly = true`. `HIDDEN_IN_SCHEDULES` = Dashboard, Max Calendar, Max Inspections, Max Logs, Max Reports, Max Notes — left out of the hub's side menu, classic's sidebar and classic's phone nav (`menuHidden(label)`). **Kept**: Max Space, Max Schedules, Max Floor Care, Max Sanitation, Max Policing, Max Team, Workload Intelligence, Scope, Exporting, Admin Settings. To bring a page back, take its label out of that one list. With the Dashboard gone the app **opens on Max Schedules** (hub): a fresh sign-in stays on the hub (`CloudGate.tsx`), `classic.html` with no `?goto=` page bounces to `./maps.html`, and Back never lands on a hidden page.
- **Where it is set**: `deploy-staging.yml` and `deploy-production.yml` (the two sign-in sites). `deploy.yml` (GitHub Pages demo), `npm run dev`, `npm test` set neither → the full product, exactly as before. To try the edition locally: `VITE_AI=off VITE_FOCUS=schedules npm run build:classic && VITE_AI=off VITE_FOCUS=schedules npm run dev` — **then run a plain `npm run build:classic` before committing** (the committed `public/classic.html` must be the full build; CI rebuilds it per site anyway).
- **What AI was ever for** (so nobody re-litigates): Max chat / Hey Max voice, reading a PDF or picture plan, "Max draws the rooms", room-type suggestions for unclassified names, reading a client's schedule template. **Never used for**: CAD/DXF and `.omfloor` import, room lists, magicplan, Rover (the browser's own speech recognizer), Max Space, schedules, printing, exports. With AI off a picture/PDF plan still imports — it is traced by hand in the Calibration Editor.
- Tests: `edition.test.ts` (switch words, the kept/hidden lists, the door refusing with a key and with the relay, the full product untouched).

**Fixed while walking it (both were in the full product too):**
- **Max Space → Map View: the Room type and Task pickers did nothing** — they were on screen but `fillFor` ignored them on the spaces tab. Now rooms that don't fit step back (`matchesRoomFilters` in `MapsApp.tsx`), same as on the Max Schedules map.
- **Printed hours disagreed with Admin Settings on a workspace that never saved its shifts**: classic SHOWS 7:00 AM–3:30 PM / 3:00–11:30 PM / 11:00 PM–7:30 AM by default without storing them, while `paidShiftFor`'s fallback was 7–3 / 3–11 / 11–7. The fallback now matches the screen (`scheduleDoc.ts`). A workspace with saved shifts is unaffected.

**Known, left alone:** room names straight from CAD stay as drawn ("PAT TLT", "SOILED UTIL") — ✎ Rename's "only unfinished names" catches dotted abbreviations ("PAT. RM."); untick it to rename the rest. CAD carries no floor type, so every imported room starts red ("Needs attention — floor type") until set in the room panel, ⎘ Clone or Rover. A CAD-imported room's `importSource` still reads `ai-plan-read` (a label only). `title=` attributes exist in older hub code (invisible on an iPad; against the no-tooltip rule on a PC) — not touched here.

## 12af. TWO IPADS: INSTALLED, AN ADMIN LOGIN + A SCHEDULER LOGIN, AND REAL OFFLINE (2026-12-07)

Josh: *"I want this installed on my iPad, and another on another iPad. I want my login to have the admin access, and the second login to have just scheduling access — can't change any of the scope or the admin settings, can't delete buildings or floor plans or anything. I want the ability to work offline without losing information, and upload when it goes back online; there may be periods where I work offline for a long time."*

**STATUS: MERGED AND DEPLOYED 2026-12-07 — PRs #105 + #106 → staging, #107 → main; all three deploys green (staging, PRODUCTION — its first run since 2026-09-01, so `deploy-production.yml` does work — and the GitHub Pages demo). The live Cloudflare sites could not be opened from the coding session (the hosts are not on its network allowlist), so "live" rests on the deploy logs: Josh confirms on the iPad. 775 tests green; proven in a real browser against a stand-in sign-in service in front of the REAL database rules (Postgres 16 with migrations 0001–0007): two logins side by side, network pulled, sign-in expired, edits made offline, reconnect, server-ended sign-in, clean sign-out. NOT yet run against the real Supabase — migration 0007 must be run there first (below).**

### The two logins — no new database role
`director` = **Admin** (everything). `supervisor` = **Scheduler**. `staff` = View only. (`roleName()` in `src/pro/accountRole.ts` — the words the app shows.) What a login may do is ONE table, `can(role, ability)`:
- `settings` — Scope, Admin Settings, Workload Intelligence, Exporting, backup/restore, a building's picture — **Admin only**
- `floorplans` — ⬆ Import, the Calibration Editor, Floor Plans — **Admin only**
- `delete-spaces` — delete or ⧉ merge rooms, delete a building — **Admin only**
- `rooms` (edit a room, ＋ Add Room, Rover, Clone, Rename, departments) and `schedules` — **Admin and Scheduler**

Held at three layers, because a hidden button is not a rule:
1. **Screens** — `useCan()` (`src/pro/roleContext.tsx`) in `MapsApp.tsx`/`SpacesApp.tsx`; classic asks `OpsMatrixFusion.roleCan()` (`scripts/fusion-ui.js`: Admin Settings leaves the menu; typing its address, or `?fp=1`, goes back to the hub). A typed `#scope`/`#workload`/`#exporting`/`#studio` lands on the map.
2. **The sync engine** — `src/pro/roleGuard.ts`. A scheduler's device never uploads `PROTECTED_STORES` (Scope's rules, floor plans, Calibration drafts, the room-name dictionary) and takes the organization's copy of them whenever it changes. Inside the main store, before anything is sent, `guardMainStore()` puts back against the last-agreed copy: a room that is gone, the shifts, any setting the organization has (department colors excepted). The pill says "↩ This login can't delete rooms or change settings — … put back". A setting key the organization has never had is left alone on purpose (the app adds defaults on load; stripping them would fight it).
3. **The database** — `supabase/migrations/0007_scheduler_login.sql`: `supervisor_may_write(key)`, `push_workspace` refuses a supervisor sending a protected store, and the insert/update policies on `workspaces` say the same. Test: `supabase/tests/scheduler-login.test.sql`. (Room deletion / shifts / settings live INSIDE the one main-store document, so those three are app-enforced, not database-enforced.)

An admin's deletion still deletes everywhere — including on a scheduler's tablet that was offline at the time (it is never "put back" from a stale copy; `syncEngine.test.ts` "the scheduler's tablet beside the admin's").

**Creating the second login**: in the app — status pill → **＋ Add a teammate** (next section). The older way still works: Supabase dashboard → Authentication → Add user, then an invite code from the same card ("They already have an OpsMatrix login?").

### ＋ Add a teammate — a login made inside the app (2026-12-07, later the same day)
Josh: *"I would love a function where I can make it happen inside the app."* The status pill's menu (Admin only) has **＋ Add a teammate** → `src/pro/AddTeammate.tsx`: who has a login now, their name, their email, Scheduler / View only, a suggested password (`makePassword()` — three words and four digits, changeable) → **Create login** → the card shows the email and password ONCE with ⧉ Copy both. The teammate signs in and is in the organization — no dashboard, no invite code, never the "Set up your organization" screen.
- **Also in Admin Settings** (Josh looked there first and found nothing): on the sign-in sites the classic Admin Settings tab row gets **＋ add a teammate** (`scripts/fusion-ui.js`, `#fusion-admin-teammate`, Admin only). It sets `sessionStorage.opsmatrix_open_teammate` and goes to the hub, where the status pill opens the card at once (`OPEN_TEAMMATE_KEY` in `CloudGate.tsx`; read once, then cleared).
- **The server half**: `supabase/functions/create-teammate/index.ts` (Edge Function; one file, no secrets of its own). Creating a login needs the service key, which must never be in a browser. It acts only for a caller whose own profile says `director` AND whose session is two-step verified (`aal2`), only into the caller's OWN organization (an `organization_id` in the request is ignored), only as `supervisor` or `staff` (never another Admin); an email that already has a login is refused; if the profile row can't be written the login just made is removed again; the audit log gets `teammate_created` with who and the role — never the password. `supabase/config.toml` sets `verify_jwt = false` for it (same reason as claude-proxy); it works with the switch on too.
- **FIRST LIVE TRY (2026-12-07, production)**: migration 0007 and the function were deployed by a browser agent of Josh's ("Dot") — both reported success — and the card answered "Couldn't reach the part of OpsMatrix that creates logins" (= the request got NO readable answer). Most likely cause: v1 of the function obeyed claude-proxy's `ALLOWED_ORIGINS` secret and the live site's address isn't on that list, so the preflight was answered `allow-origin: null`. **v2 no longer reads `ALLOWED_ORIGINS`** (a page address proves nothing a signed-in Admin's own session token doesn't) and answers a plain GET with `{ok:true, function:"create-teammate", version:2}` — open `https://<project>.supabase.co/functions/v1/create-teammate` in a browser to see whether the deployed copy is v2. If it still fails on v2: check the function's Invocations/Logs in the dashboard (no rows at all = the site is built against a DIFFERENT Supabase project, or the platform's JWT check turned the preflight away — "Verify JWT" must be off).
- **SECOND LIVE TRY (same day)**: v2 was reached (the GET check showed `version:2`) and the card answered "Couldn't check your account. Try again in a moment." = the caller's sign-in was ACCEPTED and the function's first ADMIN-key read of `profiles` failed — and the message hid why (the function logged nothing either; from an iPad there was no way to find out). Not reproducible locally: the stand-in ran admin calls as the database owner. Two real-world causes look like this: (a) the admin key's database role `service_role` was never GRANTed the tables — Supabase stopped auto-granting on 2026-10-30, `0005_data_api_grants.sql` is the fix and is safe to re-run (it also covers tables made by later migrations — **re-run it after any migration that creates a table**); (b) the project's old `service_role` key is present in the function's environment but switched off (projects on the new publishable/secret keys). **v3** handles both and never hides a reason again: `adminKeys()` reads the new `SUPABASE_SECRET_KEYS` (JSON, `default` first) AND the old `SUPABASE_SERVICE_ROLE_KEY`; `adminClient()` tries each on `profiles` and uses the first the database accepts; the caller is checked with `SUPABASE_ANON_KEY` / `SUPABASE_PUBLISHABLE_KEYS` or, lacking both, the admin key; every server-side failure goes through `broke()` → the card shows the sentence PLUS "(What went wrong, for whoever helps with setup: <stage> — <code and first line>)" and the same line goes to the function's Logs (keys are scrubbed; never a password). **Self-check, no sign-in needed**: open `https://<project>.supabase.co/functions/v1/create-teammate?check=1` → `{version:3, ready:true|false, key:"new"|"old", database:"ok"|<reason>, logins:"ok"|<reason>}` (yes/no and why — no names, rows or keys). Tested under Deno against the stand-in with each key off, both off, no grants, old-key-only, and new-key-only-with-no-public-key (scratch `cloud/t3.mjs`; the stand-in now knows both key kinds: `oldKeyOff`, `newKeyOff`, `noGrants`).
- **The app half**: `src/pro/teammate.ts` (pure — `teammate.test.ts`): the checks, the request, and every outcome as one plain sentence. **If the function was never deployed** (a 404, which a browser usually reports as "nothing came back"), the form says so and opens the invite-code way underneath, which still works. Offline → says it needs the internet.
- **JOSH MUST SWITCH IT ON ONCE PER SUPABASE PROJECT** — SETUP_PRODUCTION.md §5.5 (CLI one-liner, or paste the file into the dashboard's Edge Functions editor from the iPad). Not deployable from a coding session.
- **Proven**: the REAL function file run under Deno against the stand-in sign-in service + real Postgres — every refusal above, the happy path, the clean-up — and a three-tablet browser walk (admin creates → card → teammate signs in on a third tablet as Scheduler with all rooms; the scheduler's own menu has no such button; function-missing and offline wording). **Not proven**: the real Supabase platform (deploy, its CORS preflight with the JWT switch on, `auth.admin.createUser`'s exact error for a taken email — the function accepts both the `email_exists` code and the "already registered" wording).
- Not built: changing or resetting a teammate's password, removing a teammate, changing their role (still the Supabase dashboard).

### Offline — what was broken, what holds now
Before: a tablet that opened with no signal and a sign-in due for renewal was treated as *signed out* — `CloudGate` **wiped the workspace**, classic sent the person to the sign-in page, and the sync loop never started. Only pages someone had happened to open were available without a connection.

Now (`src/pro/deviceSession.ts`, `CloudGate.tsx`, `syncEngine.ts`, `src/bridge/fusionEntry.ts`):
- **The device knows who it belongs to.** The stored sign-in (even expired) + a kept copy of the profile (`opsmatrix_cloud_profile`) = `offlineIdentity()`. The app opens AT ONCE on that, and asks the server to confirm when it can. An admin's device needs the stored sign-in to carry two-step verification.
- **Unsent work is never swept.** `hasUnsavedWork()` (workspace fingerprint ≠ the last synced one). The server ending a sign-in while the tablet was offline → the sign-in screen says "✓ The work on this device is safe. Sign in again and it uploads by itself", and it does. Signing out with unsent work → a hard "STOP — … NOT been uploaded" confirm. A different organization's login on a device holding unsent work → its own screen, nothing erased without a tap.
- **Back online** → the `online` event renews the sign-in and syncs immediately (`renewSignInNow()` clears the sign-in library's one-minute wait after a failed renewal — best-effort, reaches into auth-js's `lastRefreshFailure`; if a future version renames it, the upload simply starts within the minute). Measured: ~6 s from signal to the other tablet. Offline edits and the other tablet's edits merge room by room (§12ad).
- **The pill** says `📴 Offline — your work is saved on this device and uploads when you're back online` the moment the connection drops; opened, it shows who is signed in and as what, "waiting to upload", "Last in step with your organization: …", and **✓ Ready to work offline on this device**.

### The app itself is on the device — `public/sw.js` (rewritten)
`npm run build` now ends with `scripts/offline-list.cjs`, which stamps `dist/sw.js` with the build id and the list of EVERY file in the build (~50 files, ~9 MB). The worker saves them all on install; pages are network-first with a 4-second fallback to the saved copy (so a new deploy still shows up at once); hashed `/assets/` are cache-first; other origins and non-GET are never touched. `InstallHelp.tsx` → `OfflineReady` asks the worker how far along it is. The hub now registers the worker too (`mapsMain.tsx`, built sites only) and asks for persistent storage. **Cloudflare Pages serves `maps.html` at `/maps` and answers the `.html` address with a 308** — a browser refuses to open a page from an answer that arrived by a redirect, so the worker keeps each page as a plain copy under BOTH addresses (`plain()`, `pageKeys()`); without that the two main pages are never saved and "Ready to work offline" never shows on the sign-in sites. A local static server does NOT redirect like that — test offline against one that does (`offlineList.test.ts` covers the two helpers). For the schedules edition the worker's home page and the manifest's `start_url` are `maps.html`.

### Installing on an iPad
There is no store and no download: Safari → Share → **Add to Home Screen** → open OpsMatrix **from the icon** and sign in there (the icon has its own storage, separate from Safari — and unlike Safari, iPadOS does not clear it after a week unused). `InstallHelp.tsx` says this under the sign-in and in the pill; `maps.html` carries the manifest + apple meta tags.

### Josh must do (nothing here can be done from a coding session)
1. Run `supabase/migrations/0007_scheduler_login.sql` in the Supabase SQL Editor — staging project, then production. It is complete on its own (includes 0006's `push_workspace`), and safe to run twice.
2. Create the partner's user in Supabase → Authentication, then give them a Scheduler invite code from the pill.
3. On each iPad: open the sign-in site in Safari, Add to Home Screen, sign in from the icon, wait for "✓ Ready to work offline".

### Proof scripts
Not in the repo (they need a scratch Postgres): a stand-in for Supabase auth + REST in front of real Postgres with the migrations applied, and three Playwright walks — roles (what each login sees, typed addresses), offline (expired sign-in, dead site, edits, STOP on sign-out, reconnect, server-ended sign-in, clean sign-out), and schedules crossing tablets / an admin's deletion sticking / the admin offline. Rebuild them from this description if the offline or role code is touched; the unit tests (`deviceSession.test.ts`, `roleGuard.test.ts`, `syncEngine.test.ts`, `offlineList.test.ts`) cover the logic.

**Known, left alone:** Max Team's roster is open to the scheduler (schedules need people). A scheduler can still change a room's details, including its type and square feet — that is "rooms". View-only (`staff`) was not walked in a browser this round.

## 12ag. ROVER VOICE TIGHTENED — THE TRIGGER WORD IS THE FIELD (2026-12-08)

**Josh, after demoing §12ad's rebuild on a real iPad: "the worst it's ever been … it starts capturing, but it didn't really work at all. It just kept listening and then it took the actual words I said and put them in … elevator three … put in the whole word instead of using a number … L123 … it would say L, and then the actual words … it wasn't reacting to anything with floor type." And the spec: "the trigger word is the parameters — room name, then I say the room name; room number … numbers, and if I say a letter it includes letters, so L123." He also said, the same day: OpsMatrix is no longer a client tool — INTERNAL ONLY, a front-loading tool for space inventory and schedule building (§1's "demoing to potential clients" is history).**

**STATUS (morning release; see 12ag-2 below for the evening one — 817 tests, seven recognizers): 810 tests green; walked in a real browser against FIVE pretend recognizers (a well-behaved iPad, one that never finishes a sentence, one that doubles its words, one that goes deaf after a sentence, desktop Chrome) — 30 checks each, all passing. NOT tried on a real iPad (the session can't reach one) — the pretend recognizers are built from Apple-forum and WebKit bug reports, not from Josh's device. If it is still off on the floor: Rover's card has "📋 Mic acting up? Copy what the mic heard" — have Josh tap it and paste; it is the device's own account (every start, stop, sentence heard, and what the parser made of it).**

### What was wrong
1. **The grammar was loose** (`roverParse.ts`). A single number word stayed a word ("elevator three" → "Elevator Three"); a letter before digits was only read when the floor's own numbers started with it ("L 1 2 3" → number 123, name "L"); words left over in ANY sentence became the room name; the type step ran before the name step and ate the name's words ("room name elevator" → type Elevator, no name).
2. **The mic depended on the device** (`roverVoice.ts`). It waited for the recognizer to mark a sentence final. iPads are documented to sometimes never do that (the words sit there, "listening" forever), to double the words, and to go silently deaf. And §12ad had changed HOW the mic comes back after a pause: a NEW recognizer object after 150 ms, away from any tap — where the Sept–Dec code (which Josh called "pretty tight") switched the SAME object straight back on. That is the likeliest cause of "starts capturing, then nothing", but it is NOT proven — nobody has seen the device's events yet.
3. **7 quiet seconds was too short** — long enough to look at a room and count fixtures, and then the mic was off.

### The grammar now
- **Trigger, then value.** `room number` → `labeledCode()`: the letters and numbers said straight after, as ONE code — numbers as digits, letters as letters ("L one two three", "L 1 23", "el 123", "L-123", "M as in Mary 204", "one hundred and two", "304 a" → `L123`, `M204`, `102`, `304A`). Letter names (`LETTER_SOUNDS`: "el", "bee", "kay"…) are read ONLY there. `resolveNumber()` — a letter that was said is part of the number: "L 123" never lands on a floor's "123", and "124" on a floor of L-numbers is still L124.
- **`room name`** takes everything up to the next trigger, and is taken out BEFORE the floor/number/type steps so none of them can take its words. Numbers in a name are digits ("Elevator 3"). A floor word at the very END of a spoken name is still the floor ("room name elevator three carpet").
- **`floor type`** + more words than anywhere else (`FLOOR_AFTER_TRIGGER`: wood, LVT, cement, unfinished, hard…). Recognizer spellings are normalised (`TRIGGER_FIXES`: "floor tight", "room no", "roomnumber"…).
- **Said twice in one breath, the last one counts** — every trigger ("floor type carpet, no, floor type tile").
- **Loose words name a room only in the quick form** — never when a trigger was said, never from talk that carried no room detail, and never from words AFTER a floor or fixture count ("two fixtures, okay let's head down the hall" names nothing; `MARK` "¦" is left where a floor/fixture was said so before can be told from after). "102 office Dr Smith's office carpet" still works.
- **A pause after the trigger is fine**: a sentence that ENDS on a trigger returns `pending`; `RoverMode` holds it 12 s (`WAITING_MS`), shows "Room name — say it now", and passes it to the next sentence as `carried` (4th argument of `parseRoverUtterance` / `pickAlternative`).
- **`typeFromName`**: "room name elevator three" also says the type is Elevator — but `RoverMode` applies that only to a room with NO type yet. Saying a name never changes a type that is set.

### The mic now (`RoverVoice`)
- **Settle, don't wait** (`SETTLE_MS` 1.1 s): words that have not changed for that long are handed over whether or not the device says "final". The device finishing them later is not a second sentence (compared as squashed sounds, so "L one two three" → "L123." is the same); a real correction replaces (`replacesLast`); words ADDED after a hand-over are their own new sentence — never glued on (that wrote "…Elevator 3 Okay Let's Go" into names).
- **Two ways of switching on, both proven on Josh's iPads Sept–Dec, come first**: a new recognizer when a room is tapped (`newRoom()` → `fresh()` — each room gets its own, so a long-running one can't carry the last room's words in), and the SAME recognizer straight back on in `onend` (`begin(rec, true)`). A new recognizer away from a tap is the last resort only: when the same one refuses, ends instantly, never starts within 4 s (3 tries → "trouble"), or doesn't answer `stop()` within 1.5 s.
- ~~Starting over when quiet (a timed `stop()` 2.5 s after speech)~~ — **REMOVED the same evening, see 12ag-2.** Nothing restarts a recognizer on a timer.
- `undouble()` halves "room number 12 room number 12". `maxAlternatives` is now set only off Apple devices. `QUIET_MS` 7 s → **15 s**; the button says "🎤 Mic is off — tap to talk" in red. `flush()` — words said a moment before leaving a room are taken first (`saveOpen` calls it).
- **`onLog`** → `micLogRef` (last 150 lines) → **📋 Copy what the mic heard**.

### 12ag-2 — SAME EVENING, JOSH ON THE IPAD AFTER THE FIRST RELEASE
**"It's listening better, but … when I click on something to check something, it just stops listening altogether, even though it's on. … I tap it to turn it off and then tap it back on and it doesn't listen anymore unless I X out of it and then restart it. … I also feel like it can't take the same command twice — I make a mistake talking about floor type and then I say floor type again and it doesn't reengage. I wanna make sure tapping it on and off works."** He did not send the 📋 log, so the first cause below is reasoning, not evidence.
- **Deaf after a tap, back only after ✕** — the one thing ✕-and-reopen does that 🎤 off/on did not: the card's fields are destroyed. On an iPad a field that has the cursor KEEPS it when a button is tapped, and while a field holds the cursor (keyboard up) the recognizer appears to hear nothing and report nothing. Now: a text box or dropdown taking the cursor **pauses the mic and says so** ("🎤 Paused while you type — tap to talk"; `fieldFocus`/`fieldBlur` on `.rover-fields`); leaving the field (tap away, Enter, or a dropdown choice — which blurs itself) **brings the mic back with a new recognizer**; and **🎤 always takes the cursor out of the field first** (`dropCursor()`), so off → on is a brand-new recognizer, started by that tap, with nothing holding the keyboard.
- **A tap anywhere else re-arms it** — `RoverVoice.rearm()` from `.rover`'s `onPointerUp` (a tap, not a drag; not the fields, not 🎤): if the mic is on and has heard nothing for 2.5 s, it gets a new recognizer. One that is plainly hearing is left alone.
- **The timed restarts are GONE.** The morning's version told a quiet session to `stop()` and start over 2.5 s after speech (`freshAfterMs`, `UNFINISHED_FRESH_MS`). That was a guess against a bug Josh had not reported, it fired constantly, and it is a candidate for the deafness — removed. The only automatic start-over left is signal-driven: the device says its sound ended (`onaudioend`) but never ends the session.
- **"The same command twice"** — real, in `take()`. A recognizer that re-uses ONE result for every sentence had (a) each new sentence treated as a *correction* of the last one, so it undid the last one (`replacesLast`), and (b) the same words again treated as the device repeating itself, and dropped. Now a result that has **shown other words in between** (`moved`) is a sentence said again; different words are a correction only when they are alike (first 60% of the sounds) AND within 4 s — otherwise a new sentence that replaces nothing. `undouble()` is applied only to a result's first hand-over (it was swallowing "floor type carpet" said twice in one long run). `SAME_SENTENCE_MS` 2.5 s → 1.2 s.
- The log now also records the device's own sound/speech events, field pauses, 🎤 taps and re-arms.
- Verified: 817 tests; browser walk `rover-walk3.mjs` (scratch) — 42 checks × SEVEN pretend recognizers (the five above + one that re-uses a single result per sentence + one that goes deaf whenever a field has the cursor and stays deaf until a NEW recognizer starts with no field focused): field tap → paused → 🎤 → hears; type, tap away → hears; dropdown → hears; off/on ×4 + four quick taps → hears; "floor type" twice; the SAME sentence again after changing the field by hand. **Still not a real iPad.**

### Tests
`roverParse.test.ts` 61 (was 48), `roverVoice.test.ts` 46 (was 18 — pretend recognizers for never-final, doubled, re-used result, growing, rewritten, sound-ended, never-starts, off/on, re-arm). Browser walk: scratch only (`rover-walk2.mjs`), not in the repo.

### If it is still bad on the iPad
Get the 📋 log first — it shows which of the device's behaviours is real. If Apple's recognizer simply mishears too much, the fallback named in §12ad still stands: a server transcription model through the existing proxy (needs a connection).

## 12ah. THE PRELOAD — APPROVED ROOM TYPES, PER-SHIFT BREAKS, SHIFT HOURS (2026-12-08, late)

Josh sent two files — the **"Approved Room Types" workbook** (71 accepted room types in categories, plus a "Task priorities" sheet) and a filled-in **Rediscover Clean intake questionnaire** for the facility he is inventorying — and asked: *"preload the app with these accepted values… break times, lunchtimes, and the accepted values for the dropdowns like room types… don't worry about processes yet… anything concerned with room types and things that do with space inventory."*

**STATUS: 841 tests green; walked in a real browser (`preload-walk.mjs`, scratch) on a workspace saved before the change AND a fresh one — 30 checks, zero page errors. NOT seen on the live workspace (unreachable from a coding session): what Josh's account actually holds for breaks and shifts is unknown — see "What an existing workspace gets".**

**Neither file is in the repo, on purpose.** The questionnaire names real people at the client with their emails and phone numbers, and this bundle is served publicly. Only non-identifying values were taken from it (break/lunch times and lengths, shift hours). Never commit that file or a fixture cut from it.

### Room types (`src/pro/approvedTypes.ts` — the one table)
- `APPROVED_ROOM_TYPES`: id · label (spelled as the workbook spells it) · category · ISSA category (where its RATE starts) · frequency · cleanability · `was` (the stock label a built-in carried before). `defaultRules().roomTypes` = those 71, then the 7 older built-ins the workbook doesn't list (Emergency Room, Hallway, Utility Room, Data / Telecom Room, Shaft, Shell Space, Roof — kept because the CAD importer, the route engines and the intake form itself still name them).
- **An approved type that already existed keeps its id** (rooms, schedules, `POLICE_TYPES`, floor rules all key on ids). Six got the approved wording: `lab` Laboratory → **Lab Room**, `nurses-station` Nurses Station → **Nursing Station**, `clean-utility` Clean Supply / Med Room → **Med Room**, `break-room` Break Room / Kitchen → **Break Room**, `waiting-room` Waiting Room → **Waiting Area**, `mechanical-room` Mechanical Room → **Mechanical**.
- **No processes came with any of it**: a new type has a rate (nearest ISSA 612 category, editable in Scope) and a frequency — no automatic tasks, no steps. The frequencies are sensible starters, NOT the questionnaire's; the questionnaire's per-type frequencies and "cleaned on" shifts still come in only through Scope → set up from an intake form.
- **Pickers**: `groupRoomTypes()` / `orderedRoomTypes()` + `<RoomTypeOptions>` — the room panel (Max Schedules and Max Space), Rover, Rename, Room List bulk edit, Calibration Editor, Workload Intelligence all show `<optgroup>`s: the 18 categories in workbook order → "Added by you" (the account's own types) → "Not on the approved list" (the 7). Scope's room-type cards sit under the same headings (`.ptypegroup`). The stored order of `rules.roomTypes` no longer matters to what is shown.
- **Classic's own room form still offers the archive's 16 types** (the archive is untouchable; that list is a `const` inside it). The hub's panels are where a type is set.
- **Rover** (`roverParse.ts`): `TYPE_ALIASES` rewritten for the approved names and the other ways people say them ("ct room", "pet scan room", "icu room", "janitor closet", "nurses station", "waiting room" → Waiting Area…). `LABELED_ONLY = {"Other"}`: "other" is a type only straight after "room type" — never from "the other one".
- **Imports** (`roomListImport.ts`): `CODE_RULES` (ICU / MRI / CT / PET / PACU / pharmacy) run BEFORE the loose label match, which had started reading "CT RM." as Chart Room and "CT" as Cafeteria; the loose match no longer accepts two scattered letters for a one-word label ("OR" ≠ Other). A few shorthand rules now prefer the approved type with the old one as stand-in (shower → Shower Room, clean supply/util → Supply Room, decontam → Decontamination Room, linen → Linen Room — soiled linen stays Utility, housekeeping/janitor closet → EVS Closet, nourish/pantry → Pantry / Nourishment, vending → Vending Area). **"PAT. TLT." still lands on Restroom, not Patient Room Restroom — deliberately**: Max Policing selects by the `restroom` id.
- **Intake setup** (`intakeScope.ts`): the form's room names now land on approved types (`use`) instead of adding second names ("ICU / critical care room" → Critical Care Room, "Janitor / EVS closet" → EVS Closet, …).

### Breaks and lunches — each shift has its own (`rules.ts`)
- `BreakRule.shift?: string` (a shift's name; absent = every shift). `breaksForShift(rules, shift)` is what a schedule takes — `resolveBreaks` (printed sheets, capacity) and the schedule's own break list (`BreakRow`) both go through it. Scope's break rows gained an **on [every shift / 1st / 2nd / 3rd Shift]** picker (`SHIFT_NAMES`).
- Defaults (`SHIFT_BREAKS`, from the questionnaire): every shift a **20-minute paid break and a 30-minute unpaid lunch** — 1st 9:00 AM / 11:00 AM · 2nd 6:00 PM / 8:00 PM · 3rd 1:00 AM / 3:00 AM. The same times are the three default **break schedules** ("1st Shift", "2nd Shift", "3rd Shift" — for the client export), replacing the starter "Break Schedule A" on a new workspace.
- `productiveFromScope` counts ONE shift's paid breaks (the everyone-breaks + the largest single shift's), not all three shifts' — 480 − 20 − 30 = 430. `general.productiveMinutes` itself was NOT changed (still 420 by default; Workload Intelligence offers "Use 430").
- The intake setup now writes every shift's breaks tied to its shift (it used to keep only the first shift's) and updates the matching shift break schedule instead of adding a second one.

### Shift hours (`classicStore.ts` `PRELOAD_SHIFTS`, `preloadShifts`)
1st 7:00 AM–3:30 PM · **2nd 4:00 PM–12:30 AM** (was 3:00–11:30 PM) · 3rd 11:00 PM–7:30 AM, written into `opsmatrix_v7.shifts` — the same records Admin Settings → Shifts edits, so that screen and the printed sheets agree. `paidShiftFor`'s fallback (no shift records at all) is unchanged.

### What an existing workspace gets, and when (nothing to tap)
- **Room types**: on the next load, `loadRules` adds every built-in the account lacks (existing mechanism; a built-in the account deleted stays deleted). A built-in still on its old stock label takes the approved wording; a label somebody changed is theirs. `typeIdFromLabel*` resolve the six old wordings (`OLD_LABEL`), so nothing re-prices.
- **Once, stamped** — `Rules.preload === PRELOAD_ID` ("2026-12-08"), `applyPreload` in `loadRules`, persisted by the hub's load effect in `MapsApp.tsx`: breaks still exactly the three old stock ones (9:30 / 12:30 / 2:00) become the six shift breaks — **break times somebody had changed are left exactly as they are**; the three shift break schedules are added beside whatever exists; rooms saved under one of the six old wordings are relabeled (`adoptRenamedTypes`); a 2nd shift still on the old stock hours moves (`preloadShifts(…, true)`) — hours somebody set are never touched. After the stamp nothing is forced again: delete a break schedule and it stays deleted.
- A workspace that never saved a rulebook runs on the new defaults directly; loading does not save one for it.

### Not done, and why
- **Floor types**: the questionnaire lists the facility's floors as Rubber, Terrazzo, Carpet tile. The app has exactly three floor types (Carpet · Hard floor — finished · Hard floor — unfinished) and mopping/vacuuming rules hang off them, so materials were not added as new values. Rover already hears "terrazzo"/"rubber" as hard floor and "carpet" as carpet. **Josh, 2026-12-08: "Floor types are fine" — the three stay as they are; do not re-ask.**
- **Task priorities** (Low / Medium / High / Critical): a task list — processes, which Josh set aside. Rooms have their own 1/2/3 priority already.
- The rest of the questionnaire (frequencies, cleaned-on shifts, general-clean steps, floor care, discharge minutes, the facility profile): available through Scope → set up from an intake form whenever Josh wants processes in.

### Tests
`preload.test.ts` (24): the workbook list spelled exactly, groups and order, every type times a room and brings no task, ids kept; a saved workspace gaining the types, relabels, tombstones, old wordings resolving, rooms relabeled without re-pricing; per-shift breaks on printed schedules and capacity, productive minutes, the once-only bring-in and its three "leave it alone" cases; shift hours; Rover and import names. Existing suites updated where a stock label or the stock breaks were assumed (`scheduleDoc.test.ts` pins its own three-break fixture).

## 12ai. ROVER MIC — INTERRUPTIONS, AND THE PARTNER'S IPAD (2026-12-09)

Josh, the morning after §12ag-2: "The word commands are actually fine, so it's not the dictation or how it captures the words" — but "it still just stopping after using it a couple times, or if you pause and you hit the stop capturing, or if while you're capturing, you hit a button to go back, or you hit a different room, or anytime really it's interrupted, it kind of stops working. It like doesn't turn back on, and then it will randomly somehow. I've even done it where I close out the app and open back up, and it doesn't work, and then suddenly it randomly works again." And his partner's iPad (newer, maybe less memory): "it does ask for permission. I give it, but it just does not pick up his commands at all … it turns on for a split second and then it goes red where you have to tap to make it start listening again and it goes green for a second and then goes to red."

**STATUS: 858 tests green; walked in a real browser (`rover-walk4.mjs`, scratch) against pretend iPads that are now STRICT — one microphone session per page, a recognizer switched on before the last one said "ended" comes on deaf. NOT TESTED ON A REAL IPAD (none reachable from a session) and Josh has never sent a 📋 mic log, so both causes below are reasoning from the code and from other people's reports — NOT measurements. If either iPad still fails: ask for the 📋 text first (it now starts with "mic v3" and carries the device's own error words).**

### What was wrong in the code (certain)
Every room change, every quiet tap on the screen (`rearm`, 2.5 s) and every watchdog retry did `drop(rec)` — handlers nulled, `abort()` — and then `new` + `start()` **in the same instant**, never waiting for the old recognizer's `end`. A tap on another room while the mic was on did it on nearly every room. Whether that is what breaks an iPad is the part that is NOT proven — but it is exactly what the reports describe:
- WebKit's own engineer on the symptom "next `start()` silently hears nothing, no error, no end": "This might be an issue related to the AudioSession being deactivated while speech recognition is running" — https://github.com/WebAudio/web-speech-api/issues/96 (same thread: a 3.5–5 s wait before restarting worked when shorter ones did not; WebKit bugs 317741 and 321436).
- Three unrelated projects that fixed "the mic stops starting after a few uses on an iPad" all landed on: ONE recognizer instance, the next session only after the previous one ended, a watchdog for a `start()` that never answers, backoff: https://github.com/Paji94/carassignment/pull/11 · https://github.com/sidorovr348-ship-it/chto-kupit-ai/pull/95 · https://github.com/sidorovr348-ship-it/chto-kupit-ai/pull/54 (all self-reported, none verified on a device by their authors either).
- The app plays no sound anywhere (checked: no `Audio`, `AudioContext`, `speechSynthesis`) — so the audio-playback trigger in those reports is not ours; the overlap is.

### `RoverVoice` now (`roverVoice.ts` — `take()` and all sentence handling UNTOUCHED)
- **Only ever one recognizer**, with a `phase`: `idle` → `on` (after `start()`) → `stopping` (after OUR `abort()`) → `idle` (on the device's `end`). `begin()` is the only place `start()` is called and it runs only from `idle`.
- **`want()`** is how anything gets switched on: nothing while a session is `on` or `stopping`; from `idle`, at once (inside the tap) when `freeAt` has passed, else on a timer.
- **The two ways of switching on that have worked on Josh's iPads since September are kept exactly** — only their timing changed: (1) the iPad's own end at a pause → the SAME recognizer straight back on, no wait; (2) after any stop WE caused (🎤, a room change, a field, a rescue tap, the quiet auto-off) → a NEW recognizer, but made only once the old one has said `end`, plus `COOL_MS` (300 ms). A first attempt today re-used the same recognizer after our own stops; the "goes deaf after one sentence" pretend recognizer showed why not (a deaf one stayed deaf through a room change), and September's evidence is for a new one after a tap.
- **A stop that is never answered** (`STOP_WAIT_MS` 1.5 s) → the recognizer is thrown away anyway, and the new one comes after `REPLACE_MS` (600 ms).
- **`newRoom()`**: a session that has heard nothing is left exactly as it is (it holds none of the last room's words); one that has is stopped and replaced in turn. Results arriving while `stopping` or off are ignored.
- **`rearm()`** (tap on the screen): only after 5 s with nothing heard AND a session 5 s old (was 2.5 s / 1 s — it fired on nearly every tap on a room).
- **Start watchdog**: no `onstart`/result in 4 s → replace, retry after 0.6 s then 1.5 s, third failure → `trouble / wont-stay-on`.
- **Ends the moment it starts** (`< 700 ms`, four times): same recognizer after 0.3 s, a new one after 0.6 s, the NEXT LANGUAGE after 0.9 s (`languages` option — RoverMode passes `["en-US", navigator.language]` when the device's own language is another English), then `trouble / wont-stay-on`. `language-not-supported` moves to the next language at once. The language that works sticks for the Rover session.
- **"On, but no sound reaches it"**: only on a device that has said `audiostart` before its first words in at least two sessions and never once heard words without it (learned, never assumed) — 3 s of "started" with no `audiostart` → replace and retry twice → `trouble / no-sound`.
- **Errors**: `not-allowed` → `denied / microphone`; `service-not-allowed` → `denied / dictation` (were one state with one wrong message); `event.message` is logged; `deviceError` holds the device's last word for the screen.
- **`close(true)`** lets the recognizer go at once, without waiting for its `end` — used when the page goes to the background (`visibilitychange` hidden, `pagehide`) and on leaving Rover.

### The partner's iPad — most likely causes, in order (none confirmed)
"Green for a second, then red" = the recognizer DID start and then ended at once, four times → `wont-stay-on` (red is `.rover-talk.off/.trouble`). The screen only said "VOICE STOPPED — tap 🎤 to try again".
1. **Dictation / Siri switched off on that iPad.** iOS answers `service-not-allowed` even though the microphone prompt was accepted; switching on Settings › General › Keyboard › Enable Dictation (or Siri) fixes it — https://lists.webkit.org/pipermail/webkit-unassigned/2021-May/977171.html · https://developer.apple.com/forums/thread/690736 · https://bugs.webkit.org/show_bug.cgi?id=225298.
2. **The iPad's speech service failing right after it starts** (its voice file never downloaded, low storage, no US English on a device set to another English) — from memory of WebKit's source, which asks for on-device recognition where the device supports it; NOT verified. The Notes-dictation check in the help box tells this apart from an OpsMatrix problem.
3. **Voice not allowed in a home-screen web app on that iPadOS version** (works in Safari, not from the icon) — https://developer.apple.com/forums/thread/748048 (unanswered), bug 225298.
Because none of that can be fixed from a web page, the screen now does three things: says which it is, lists what to do, and offers a way round.

### The screen (`RoverMode.tsx`, `pro.css`)
- `micHelp(state, why, { apple, homeScreen })` (in `roverVoice.ts`, tested): a title and numbered steps for every reason the mic can stop — Dictation off, microphone blocked, won't stay on (Dictation, the Notes check, "try it in Safari" only when opened from the home-screen icon), no sound, no connection, microphone busy. Shown in `.rover-michelp` under the 🎤 button with "The device's own word for it: “…”". No hover anything.
- Title bar: "DICTATION IS OFF ON THIS DEVICE / MIC BLOCKED / VOICE WON'T STAY ON / MIC IS ON BUT HEARS NOTHING — see the steps below". The 🎤 button reads "Voice stopped — tap to try again" and is red for `denied` too.
- **The keyboard-mic box** (`.rover-typed`): a text box + "✓ Use it" that feeds the SAME handler as a spoken sentence (`hearRef`), so "room number 102 floor type carpet" → "confirm" works by tapping the box and using the 🎤 on the iPad's own keyboard, or typing. Shown automatically whenever the help box is, and behind "⌨️ Or say it with the keyboard's mic" otherwise. Having the cursor pauses the browser mic like any field. Processing is on Enter / the button only — nothing clears the box while the keyboard is dictating into it.
- The 📋 log's first line: `mic v3`, Apple or browser recognizer, home-screen app or browser tab, the device language, the user agent.

### Tests
`roverVoice.test.ts` 63 (was 46). `FakeRec` is strict now: `start()` while running throws; `abort()`/`stop()` answer `end` 60 ms later (or never); a shared `FakeDevice` marks a recognizer DEAF and counts an `overlap` whenever one is switched on before another has ended — every lifecycle test asserts `overlaps === 0`. New: off/on is a new recognizer made only after the old one ended; off-and-straight-back-on waits; a mash of taps; off while a start was waiting; a stop never answered; **25 × 100 random interruptions** (open, close, room change, rearm, natural end, field pause, random waits) never overlap and always come back; the language ladder; the device's own error words; the learned no-sound check and its refusal to guess; the page going to the background; `micHelp` for every reason, iPad and not.
Browser walk `rover-walk4.mjs` (scratch; `rover-walk3` + a strict page-level device with a 120 ms shutdown): the seven recognizers of §12ag-2 with new interruption steps (2/6/2/4 taps on 🎤 with no pause, off-and-straight-on, field → 🎤 → field → away, another room mid-walk, ✕ and back in), plus `dictoff` (service-not-allowed: asked ONCE, Dictation steps shown), `flicker` / `flicker-tab` (starts then dies: four tries, the steps, Safari hint only for the home-screen app), and in those three the keyboard-mic box filling and saving a room.

### Known limits
- The 5 s re-arm is longer than before: a recognizer that goes deaf mid-room with no signal at all is rescued by a tap only after 5 quiet seconds, or by 🎤 off/on at any time.
- `COOL_MS` 300 ms means "ONE MOMENT…" shows for about half a second after 🎤 off/on, a field, or a room change right after speaking. If a real iPad needs longer, the reports above suggest seconds, not milliseconds — raise it only on evidence from a 📋 log.
- If an iPad's audio session is already stuck (Josh: "I close out the app and open back up, and it doesn't work"), nothing in a web page can reset it; the aim here is to stop causing it.

## 12aj. ⧉ MERGE — THE SCHEDULER CAN MERGE, CORRIDORS AROUND ROOMS, "MERGE ANYWAY" (2026-12-09)

Josh: *"the logins for my partner's restriction from using the merge feature … They've been trained how to use merge, so they should at least be able to use it"* and *"I'm getting messages that I can't merge because it says they'll surround a room … corridors, I wanna merge them all on a floor sometimes, or even merge them to a unit, and it's not working … I don't wanna have to re-upload it because I already started validating space."*

**STATUS: 882 tests green; walked in a real browser on a CAD-like floor (`merge-walk.mjs`, scratch — corridor legs overlapping at the corners, a ring around two blocks of rooms, a second corridor across a gap). NOT walked as a real Scheduler login (needs the sign-in build + a database — none reachable from a session): the Scheduler path is covered by unit tests only (`mergeRooms.test.ts`, `roleGuard.test.ts`). NOT seen on Josh's real CAD floors.**

**What was wrong**
1. ⧉ Merge sat under the `delete-spaces` ability (Admin only), so the Scheduler login never saw the button. And had it been shown: the sync would have "put back" the merged-away room (`guardMainStore`), and the floor map could not travel at all (a Scheduler never uploads `opsmatrix_v7_plans` / `opsmatrix_fusion_planstudio`; the database rule 0007 fails the WHOLE push if one is sent).
2. `joinOutlines` refused any join whose outline closed around another room ("would wrap all the way around another room"). A floor's corridors always do.
3. After every merge the first room was un-picked, so a corridor of ten legs was twenty taps.

**What it does now**
- **Ability** `merge-spaces` (`accountRole.ts`): Admin, owner, **Scheduler**. `delete-spaces` is unchanged (Admin only). No database change — 0007 is as it was, on purpose, so nothing waits on Josh running SQL.
- **How a Scheduler's merge travels.** The kept room records **`mergedFrom`** (ids of every room it took in, passed on when it is merged itself). Only the rooms store is sent. `guardMainStore` no longer puts back a missing room that a remaining room names in `mergedFrom` (a plainly deleted room still comes back; so does one "merged" into a room that is itself gone). Every device then finishes the map side itself: **`followMerges`** (`mergeRooms.ts`) — for each room with `mergedFrom` ids that are no longer rooms but are still on a floor map or in a Calibration Editor set, it gives the map the merged outline and redraws the picture, exactly as the merging device did (tested: the result is equal, and a second run changes nothing). `followMergesOnDevice()` runs at page start (`mapsBoot.tsx`) and after every sync apply (`CloudGate.tsx` `onApplied`). An Admin's device uploads the finished map; the Scheduler's device gets it back on the next pull and, until then, redoes it locally after each pull.
- **Around other rooms.** `joinOutlines` keeps an enclosed gap as a HOLE when a real part of another room is in it (>1 sq ft and >25% of that room); empty gaps are still filled. The outline stays ONE corner list (`visualPts` is one list everywhere): each hole is reached along a **cut of no width** — walked once each way, hole loop the other way round. `JoinResult.around` = number of holes. The only refusals left are `apart` and `between`.
- **Merge anyway.** `apart` / `between` come back `{ ok:false, canForce:true }`; the merge bar offers **⧉ Merge anyway** → `mergeRooms(..., { force:true })` → `stitchOutlines`: each shape as it is, joined by a line of no width where they are closest. One room in all the data; sq ft summed. Different floors / different floor maps still refuse, with no offer.
- **Drawing a cut.** `outlineParts(pts)` (`classicStore.ts`) takes such an outline apart again (loops + cuts); `pathFrom` draws each loop as its own sub-path, so no line crosses the corridor's floor, and DOES draw the line between two shapes that don't touch (it says "these are one room"). `rectifyForDisplay` leaves an outline with a repeated corner alone; `centroidOf` puts the label on the room's own floor (widest span) when the plain centre falls in a hole. The floor picture (`drawRoomsPicture`, bridge) strokes walls with `wallPath` — every side except the cut; ordinary outlines are byte-identical to before (tested).
- **One tap per room.** The first room stays picked after a merge: tap the room that stays, then each room to add. ↶ Undo takes back the last one. Tap the first room again (or ✕ Start over) to pick another.

**Known limits — say so if asked**
- **Undo across devices**: Undo on the merging device brings the rooms back, but another device that already finished the merge keeps the merged picture and `plan.rooms` until the floor is rebuilt (the rooms themselves are right everywhere). Forward-only replay.
- **Two Admin devices** both finish the same merge with the same result; if the sync ever asks which copy of the floor plans to keep after a Scheduler's merge, either is right.
- A force-merged (line-joined) room merged again with a neighbour, and the 3D view of a ring corridor, show a hair-thin seam where the cut is. Cosmetic.
- "Overlapping, very straight lines" on CAD floors: not changed here — the walls are drawn from each room's own outline, so neighbours' walls overlap by design. If Josh sends one example floor, look at THAT; do not guess.
- The `title=` attributes on ⧉ Merge / ⎘ Clone / ✎ Rename predate this work (hard rule 3 says no hover tooltips) — not touched; raise with Josh before removing.

## 12ak. ROOMS EVS DOES NOT CLEAN ARE DONE AS THEY STAND (2026-12-09)

Josh: *"Can we go in and auto verify all of the shell space and mechanical and electrical room as verified and uncleanable for all floors?"*

**STATUS: 890 tests green; walked in a real browser on a seeded floor (Mechanical / Electrical Room / Shell Space / Data-Telecom with no floor type, beside an Office with none and a complete Patient Room). NOT seen on the live workspace (not reachable from a session).**

**There is no stored "verified" flag in the app, and none was added.** "Verified" on screen = "Room data complete" = `spaceIncomplete()` returns nothing. These rooms were already Non-cleanable (their Scope room type says so — `spaceCleanability`); what kept them red was the floor-type check, and what kept a ⚠ on them in Max Schedules was "on no schedule". Both are now a COMPUTED rule, so it holds on every floor, every device and every future import with nothing to migrate:

- `notCleaned(rules, space)` (`classicStore.ts`) — the room's type is Non-cleanable, or Cleanable is unticked on it.
- `spaceIncomplete(space, rules)` — **now takes `rules`**; returns `[]` for a `notCleaned` room. Feeds Max Space's red fill, the Room List row flag, Explorer's "⚠ N rooms missing details", the room panel's "⚠ Missing: …", and Rover's amber/⚠.
- `uncovered()` — a `notCleaned` room on NO schedule reports nothing (no ⚠ on the Schedules map, not in ⚠ Unassigned Tasks, not under "Unscheduled rooms" / "Only rooms nobody cleans yet"). Put on a schedule on purpose, it behaves like any room.
- Workload Intelligence → "Missing floor type" skips Non-cleanable rooms.
- Wording so nobody wonders why it isn't red: Max Space panel "✓ Not cleaned by EVS — nothing more is needed for this room. Tick "Cleanable" below if it should be."; Schedules sidebar "✓ Not cleaned by EVS — it needs no schedule…"; Rooms tab chip "Not cleaned by EVS".
- Importers (future imports only): "ELEC CLOSET" / "MECH CLOSET" used to land on the closet→Storage rule first — `cadUsageToScopeLabel` now tests ELEC / MECH / SHELL before storage, and `roomListImport`'s table has electrical-/mechanical-closet rules ahead of the storage rule. CAD usage "SHELL" → Shell Space.

**Deliberately NOT done:**
- **(SUPERSEDED the same day — Josh said yes; see §12al, `retypeUtilityClosets`.)** At this point no existing room was retyped: a room an earlier import typed Storage because it was named "ELEC CLOSET" was still Storage, cleanable and red — "fill blanks, never override" stands. Josh was told and asked whether he wants those switched (that would be a one-time pass over room NAMES; do it only on his word).
- `computeMinutes` still prices these rooms, so the map label still shows minutes ("1200 ft² · 17m") — it is what the room WOULD take; `weeklyMinutes` is 0 and nothing reaches the workload totals.
- The rule covers every Non-cleanable type (also Data / Telecom Room, Shaft, Roof) and any room with Cleanable unticked — not only the three Josh named. Same reasoning; told him.
- These rooms are still drawn in the "Unscheduled" grey on the Schedules map (they ARE on no schedule) — just without the ⚠.
- Tests: `notCleaned.test.ts` (8).

## 12al. THE ROOM LIST EDITS IN PLACE, PICK DON'T TYPE, ROVER CANCEL, THE CLOSETS (2026-12-09, late)

Josh, in one message: *"Yes please make those changes on all floors"* (the ELEC/MECH closets) · *"in the list views I want all fields editable and I would like a filter to view the list of filtered spaces"* · *"fixtures room type all drop down selections instead of typing values in"* · *"In rover mode I want the availability to cancel and exit without having to save and exit."*

**STATUS: 906 tests green; walked in a real browser (`list-walk.mjs` 29 checks, `rover-walk.mjs` 13 checks — scratch). NOT seen on the live workspace or on a real iPad. The drop-downs that fill in on first touch (`LazySelect`) were exercised in Chromium only — on iPad Safari the worst case is a list that opens with one choice and needs a second tap; say so if Josh reports it.**

**1. The closets, on all floors — `retypeUtilityClosets(data, rules)` (`classicStore.ts`).** A room typed **Storage** whose name (or, when blank, the import's own `source.roomName`) reads as an electrical / mechanical closet (`utilityClosetTypeId`) becomes Electrical Room / Mechanical through `applyRoomType`. ONCE PER ROOM: the room is marked `typeFix: CLOSET_FIX`, so one put back to Storage by hand stays Storage. Runs in `MapsApp` when the app opens **and again whenever the other device's rooms arrive** (`arrived` counter, bumped in the `WORKSPACE_APPLIED_EVENT` handler). No stamp on the rulebook or the device — the mark rides on the room, so it syncs. A room of any other type is never touched. A retyped room that was on a schedule STAYS on it (told Josh).

**2. The Room List (`RoomTable` in `SpacesApp.tsx`, shared with Explorer's room level).**
- Every field is edited in its row, through **`applyRoomPatch(data, rules, id, patch)`** (`classicStore.ts`) — now the ONE place a field edit lands; the Map View panel uses it too (its inline copy of this logic is gone). Typed cells (`CellText`: number, name, sq ft) save on Enter / leaving the box, Escape drops the typing. Picked cells save on choice.
- **`LazySelect`** (`fieldSelects.tsx`): a room-type / fixtures / department picker in the table holds ONE option until touched, then fills in (`flushSync` on pointerdown/touchstart, before the device opens the list). Without it 2,000 rows × 79 room types is 150k option nodes. Floor type and Priority are small and always whole.
- **The order and the membership hold still while you work**: `RoomTable` sorts on `[ids, sort]`, `RoomListView` filters on `[filters, search, room count]` — NOT on values — so a row never jumps away or vanishes under the finger. Changing a filter or the sort refreshes. (Explorer's room tables still filter live.)
- Rows render 200 at a time (**Show 200 more / Show all**).
- New filters: **Task**, **Show** (Needs attention · Room data complete · Cleaned by EVS · Not cleaned by EVS), and **(not set)** on Department / Room type / Floor type. `roomMatchesFilters()` is exported and tested.
- **☰ List these N rooms** in Max Space's Map View (when the Room type or Task picker is set) opens the Room List with the same building, floor, room type and task (`listPreset` in `MapsApp`, taken once by `RoomListView`). That is my reading of "a filter to view the list of filtered spaces" — both halves were built (filters in the list; the map's filter as a list); Josh was told which is which.
- View-only logins get the old read-only cells (`useCan("rooms")`).
- The hover `title=` attributes this table had (Edit / Duplicate / Delete / cleanable / note / priority chip) are now `aria-label`s — hard rule 3.

**3. Pick, don't type — `fieldSelects.tsx`:** `FixtureSelect` (0–`FIXTURE_MAX` 40; a room already holding more keeps its own number), `DeptSelect` (existing departments, then **＋ New department…** which becomes a box), `VacuumDaysSelect` (1–7). Used by the Map View panel, the full editor, Rover's card and the Calibration Editor. Still typed, on purpose: room number, room name, square feet (a measurement). The old department boxes were type-ahead `datalist`s; they are gone.

**4. Rover — two ways out that do not save.** **✕ Cancel — don't save** beside ✓ Confirm (what saying "cancel" always did: `closeRoom(false)`), and **✕ Cancel & Exit** in the header beside ✓ Save & Exit: `leavingUnsavedRef` makes `saveOpen` a no-op, so the unmount / page-hide saves that normally catch everything do not fire. **It does NOT undo rooms already saved on the walk** (✓ Confirm, or left by tapping the next room) — a whole-walk undo would throw away an hour's validation on one mis-tap; the card's small print and the reply to Josh say so.

**Deliberately NOT done / open:**
- The Max Schedules **Rooms** tab and Workload Intelligence's tables were not made editable — "the list views" was read as Max Space's (Room List + Explorer). Ask if he meant those too.
- No whole-walk undo in Rover (above).
- Square feet stays typed.
- Tests: `roomEdits.test.ts` (16).

## 12am. 🏷 DEPARTMENTS — DRAG A BOX TO PICK ROOMS (2026-12-09, night)

Josh: *"In the department mechanic is it possible to do a press and drag selector where I can select a large group of rooms and then change or name their department?"*

**STATUS: 911 tests green; walked in a real browser with the mouse (`drag-walk.mjs`, 12 checks) AND with real touch events through the browser's own touch input (`touch-walk.mjs`, 6 checks: one finger boxes, a tap toggles, two fingers move the map). NOT tried on a real iPad.**

- **▭ Drag to select** in the Departments bar (Max Space → Map View → 🏷 Departments). OFF by default when this shipped (**now ON by default, §12an**); the device remembers the choice (`DRAG_SELECT_KEY`, `flags.ts` style).
- On: `MapCanvas` gets `onBox`. One pointer dragged past the tap slop draws `rect.selbox` (screen pixels, outside the turned/zoomed groups) instead of panning; on release the box's four corners go back to plan coordinates through `unturn` + the view, and `roomsInBox()` (`boxSelect.ts`) returns the rooms whose **label point** (`shape.c`) is inside. Four corners, not two, because a compass-turned floor makes the box a slanted quad in plan space.
- A box **adds** to `deptPick` (so an L-shaped wing is two boxes); a tap still toggles one room; **Unpick all** clears. Rooms faded by the Room type / Task pickers are left out.
- With `onBox` set, a two-finger gesture pans as well as zooms (the pinch's midpoint is tracked) — without that there would be no way to move the map while the mode is on. With it off the pinch is untouched.
- The department name box (a type-ahead) is now `DeptSelect` — every department in the account, then **＋ New department…** — in step with §12al.
- 2D only: `Map3D` has no box. Clone, Rename and Max Schedules got the box next (§12an); Merge does not have it.
- Tests: `boxSelect.test.ts` (5).

## 12an. ▭ DRAG TO SELECT — ON BY DEFAULT, AND IN CLONE / RENAME / MAX SCHEDULES (2026-12-09, late night)

Josh, answering "should it start switched on?" and "do you want the same box in Clone, Rename or the Max Schedules map?": *"Yes and yes maybe have a button to toggle on and off for dragging when we are in these modes"*.

**STATUS: 920 tests green; walked in a real browser (`box-walk.mjs`, 32 checks — mouse in every mode, plus one-finger box / two-finger move by touch events on the schedule map). NOT tried on a real iPad.**

- **One switch, starts ON.** `dragSelect` in `MapsApp` (was `deptDrag`), read by `readDragSelect()` in `boxSelect.ts`: on unless this device stored `"0"` under `DRAG_SELECT_KEY`. The button always reads **▭ Drag to select — on** / **— off** and is the same element (`dragToggle`) in the Departments bar, the Clone bar (`CloneBar`'s new `extra` prop), a new one-line Rename bar above the map, and the schedule-editing bar. It only shows while one of those modes is active. A device that had switched it on under §12am stays on; one that never touched it is now on too.
- **`onBox` per mode** (all skip rooms the pickers above the map have faded; a box only ever ADDS, a tap still takes one off/out):
  - Departments — as §12am.
  - **Clone** — `clone.pasteMany(rooms)`: one commit copies the source onto every boxed room but the source. `history` is now one entry per paste (`{label, rooms: [{id, before}]}`), so **↶ Undo takes back a whole box**. No source yet → a note, nothing copied.
  - **Rename** — `rename.addMany(rooms)`: sets the override to "in" for boxed rooms in the pool that were out.
  - **Max Schedules map, a hand-built schedule being edited** (`schedBoxable`: not `floorCareId` / `routeOnly`) — `roomsForSchedule()` sorts the box without changing anything (so the bar can say it), `addRoomsToSchedule()` does it inside the commit: same coverage as a tap (General Clean + the room's uncovered non-floor-care tasks). **Left out: rooms already on this schedule, rooms whose General Clean another schedule has (a tap moves one — a box must not strip another schedule by accident), rooms EVS does not clean.** `boxSummary()` words it; `schedBox` state holds the note and the added ids for **↶ Undo** (`removeRoomsFromSchedule`). A tap or Done clears the note.
- Boxed rooms join `spaceOrder` in the order `spaces` lists them, not a walking order — said in AGENT_GUIDE §9.2.
- Not given the box: ⧉ Merge (needs two neighbours, in order), Rover Mode's Clone, the 3D view.
- Seen in the walk, not new: when a bar grows a line (a note appears) the map re-centres by half that line's height. Pre-dates this work; left alone.
- Tests: `boxSchedule.test.ts` (9).

## 12ao. ROVER MIC — A RUNNING SESSION IS NEVER RESTARTED (2026-12-09, night)

Josh, the evening after §12ai went live: *"It's still having issues with the rover mode. It just stops working. I get one room in and I click on another room to continue talking and the mic just doesn't do anything. It's on green and it's listening, but it just it's unreliable … I feel like I've had this problem multiple times, but it's always after either I take a long time to say anything or whenever I click to the next room, it just doesn't do anything."*

**STATUS: 936 tests green; browser walk `rover-walk5.mjs` (scratch) against the ten pretend recognizers of §12ai — 58 checks each on the seven that hear, all passing when run one at a time. NOT TESTED ON A REAL IPAD, and Josh has still never sent a 📋 mic log — so this is the best reading of his words against the code, not a measurement. The log's first line now says `mic v4`; a log is the only thing that will settle it.**

### The reading
"Green and listening, hears nothing" = the device said `started` and then delivered no words. In §12ai's code, the two moments Josh names were the two moments the APP ended a healthy session itself and started another:
- **"whenever I click to the next room"** — `newRoom()` aborted any session that had heard the last room, and a new recognizer came on 300 ms after its `end`, from a timer.
- **"after I take a long time to say anything"** (then a tap) — `rearm()`: any tap on the screen after 5 quiet seconds did the same abort → new recognizer.
And both fired together on the commonest move there is: dictate a room, look around for a few seconds, tap the next one. Looking back, every version's deafness report followed a restart of ours (the 2.5 s timed restarts of §12ag, the same-instant drop-and-new of §12ag-2, the wait-for-end-then-new of §12ai) — the timing of the restart never mattered, so the restart itself is the suspect. The one path that has always worked is the first room: a recognizer started by a tap with nothing before it.

### What changed
- **`newRoom()` keeps the session.** No abort, no new recognizer. It draws a line under what the session has heard: every result's words so far become `oldSq` ("said in an earlier room"). In `take()`, `lastRoomLine()` finds where those words end now — still at the front (`cut`), rewritten a little by the device (found again by their last sounds, near where they were), the last room's sentence corrected (`"theirs"`: swallowed), or a re-used result holding a new sentence (`"new"`; `onresult` also drops `oldSq` when a result that held the last room's words restarts from a word or two). Nothing before `cut` is ever handed to the new room; `lastIdx` is cleared so nothing in the new room can be "replaced" by the last room's sentence. `flush()` still hands half-said words to the room being left, first.
- **`rearm()` is gone**, with its tap handler on `.rover`. Nothing rescues a silently deaf mic automatically any more; the cure is the walker's: 🎤 off, then on (a new recognizer started by that tap). AGENT_GUIDE §7.4 says so.
- **Closing a room no longer ends the session either — it RESTS** (`rest()`, called by `RoverMode` when no room is open; was `close()`). ✓ Confirm → tap the next room is the commonest move of all, and it was an abort followed by a new recognizer. Resting: the session stays on, the screen says off, everything it hears is marked `oldSq` and handed to nobody; a room opened within the quiet time (`quietMs`, 15 s) carries straight on with it (`open()` → "listening", nothing switched on). Left resting 15 s — or ended by the iPad meanwhile — it is switched off for real, and the next room's tap starts a new recognizer. `isOpen` is false while resting. "Keep listening" does not extend the rest: it is about an open room.
- **The iPad ending a session in a long SILENCE is not answered by switching it straight back on** (`LONG_QUIET_MS` 6 s since the last word). Without "keep listening": the mic goes off (`off / quiet` — the same red "Mic is off — tap to talk" the 15 s timer gives) and the walker's tap starts a new recognizer. With it: a new recognizer after `AFTER_SILENCE_MS` (4 s), "One moment…" showing meanwhile. An end within 6 s of the last word — a pause in the middle of talking — is still the SAME recognizer straight back on, as since September.
- **`COOL_MS` 300 ms → 2 s**: after any session WE ended (🎤 off, a text box, the quiet timer), the next start waits two seconds from the device's `end` ("One moment…" shows). So 🎤 off-then-on, the cure for a deaf mic, can never be a restart on the heels of the last session however fast it is tapped.
- **A drop-down no longer pauses the mic** (`isField` in `RoverMode` is text boxes only). Since §12al the card is mostly drop-downs, and each one was a close → new recognizer. A text box still pauses it (the keyboard's own mic would fight it).
- What the app still ends: 🎤 off, a text box taking the cursor, the 15 s quiet auto-off, 15 s of resting with no room open, the page going to the background. What it still starts by itself: the SAME recognizer straight after the iPad's own end at a pause in talking (unchanged since September — Josh says words inside a room are fine), a new one 4 s after a long-silence end under "keep listening", and the watchdogs for a start that never answers / sound that never arrives.
- **Given up on purpose**: the pretend recognizer that goes silently deaf after every sentence is no longer rescued by taps on the screen (that was `rearm`). In the walk it now needs 🎤 off/on before each sentence. If Josh's iPad turns out to do THAT, this section is the wrong fix — the log will show sentences stopping with no `device stopped listening` before them.

### If it still goes deaf
1. **Get the 📋 log** ("Mic acting up? Copy what the mic heard" on the card → paste). With `mic v4` the question is simple: is there a `device stopped listening` → `switched back on` just before the deaf stretch (then the iPad's own pause-restart is the cause, and the next step is a wait before it or an honest "tap to talk"), or nothing at all (the session dies silently mid-run)?
2. Unchanged fallback: a transcription service through the proxy (§12ad) — needs a connection and a key decision from Josh.

### Tests
`roverVoice.test.ts` 79 (was 63): the session resting between rooms (corridor talk heard by nobody, the next room carrying on, the 15 s switch-off, the iPad ending it meanwhile); a long-silence end going off / coming back after 4 s under keep-listening / a mid-talk pause unchanged; a running session survives six room changes 20 s apart; the same words in the next room are heard; the last room's sentence finished / corrected / rewritten after the tap never reaches the new room; one never-ending run of words through three rooms; a word of the last room's changed while the new room is being said; a re-used result across rooms; deaf-and-green comes back with 🎤 off/on. The 25 × 100 random-interruption test now uses room changes where it used `rearm`.

## 12ap. BUILDING-SYSTEMS ROOMS → "MECHANICAL", AND DARK GREY ON EVERY MAP (2026-12-10)

Josh: *"we need to expand out like not just the electrical mechanical and things like that. I want to expand out that stuff plumbing rooms or fire alarm rooms, anything that's not a room that would have function needs to be listed as uncleanable, verified, and put into a department called mechanical. And then, if all mechanical rooms could have some sort of color designation, like a dark gray or something."*

**STATUS: 1008 tests green; tsc clean; browser walk `mech-walk.mjs` (scratch) all passing, 0 page errors; screenshots looked at (Space map, Departments, Schedules). NOT seen on Josh's live workspace or an iPad.**

### What it does
- **`systemsNames.ts`** (new, no imports — so `cadImport.ts` can use it without an import cycle): `buildingSystemsTypeId(name)` reads a room NAME and answers `mechanical-room` / `electrical-room` / `data-telecom` / `shaft` / null. Order matters: a PEOPLE word wins first (OFFICE, SHOP, LOUNGE, STORAGE, SUPPLY, TOILET, CORR, LOBBY, STAIR, EXAM… → null, so "MECH OFFICE", "ELEC SHOP", "PLUMBING STORAGE" are left alone), then DATA (IDF/MDF/TELECOM/SERVER…), then the specific mechanical names (PLUMB, FIRE ALARM/PUMP/RISER/SPRINKLER, FACP, BOILER, CHILLER, AHU, HVAC, FAN RM, PUMP RM, MED GAS, WATER HEATER, METER RM, FUEL, BACKFLOW, ELEV MACH, PNEUMATIC TUBE, PENTHOUSE, PIPE CHASE…), then ELEC, then MECH, then SHAFT/CHASE/DUCT/PLENUM. Also holds `NOT_CLEANED_GRAY = "#4a4e55"`.
- **`buildingSystems.ts`** (new): `buildingSystemsPlan(spaces, rules)` lists what would change; `fileBuildingSystems(data, rules)` does it — `applyRoomType` to the type the name says (only when the room is not already one of the four systems types), `department = "Mechanical"`, stamps `sysFix = "building-systems-2026-12-10"` and `updatedAt`, then `refreshScheduleCoverage`. A room already carrying the stamp is NEVER touched again, so a type or department Josh changes by hand stays; a room with Cleanable ticked by hand (`cleanability: "Cleanable"`) is skipped. Rooms already typed as one of the four systems types get the department only. **Shell Space and Roof are deliberately left alone** (not cleaned, grey on the map, but they keep their department — a shelled wing belongs to its floor, not to "Mechanical").
- **`MapsApp.tsx`**: an effect runs the filing whenever `buildingSystemsPlan` is non-empty (on opening, after an import, when the other iPad's rooms arrive) — only for logins that may edit rooms (`can(role, "rooms")`; a view-only login files nothing). "Verified" needs no code: §12ak already makes every not-cleaned room complete as it stands.
- **`cadImport.ts`**: `cadUsageToScopeLabel` asks `buildingSystemsTypeId` first, so a CAD usage of PLUMBING / FIRE ALARM / BACKFLOW… lands as Mechanical Room at import (test updated: BACKFLOW used to map to nothing).
- **Color**: `MapCanvas` gives a room whose fill is `NOT_CLEANED_GRAY` the class `offevs`; `pro.css` `.proom.offevs path { fill-opacity: 0.92 }` — a SOLID block. (First try was only a darker fill at the map's usual 0.30 opacity: indistinguishable from "Room data complete" — the screenshot showed it. Do not go back to a see-through grey.) Max Space Map View, Rover Mode (after confirmed-green) and the Max Schedules map (when no schedule color is on the room) all use it, each with the legend line "Not cleaned by EVS". `departments.ts` `colorForDept("Mechanical")` returns the same grey unless the account picked a color.

### Tests
`buildingSystems.test.ts` 72 (names → types, the people-word exclusions, the plan, once-only, hand changes kept, Shell/Roof untouched, schedule coverage refreshed). `cadImport.test.ts` BACKFLOW → "Mechanical Room".

## 12aq. THE HISTORY LOG — UNDO ONE CHANGE, ADMIN ONLY (2026-12-10)

Josh: *"I would like a history log that I can revert back to in case there was a mistake made … go back and track one specific mistake and undo that one instead of like erasing everything that was done. I don't know if that's possible"* + *"That feature, if we can make it only one access for me."*

**STATUS: 1051 tests green; tsc clean; browser walk `hist-walk.mjs` (scratch) all passing, 0 page errors (entries written once, History page, details, the question before the undo, one change undone while a later one stays, "changed again since" refused, the app's Mechanical filing undone and NOT redone, Find, classic's button); `mech-walk` and `box-walk` re-run green after the `commit` change. NOT seen on the live workspace, on an iPad, or with a real Scheduler login (the gate is the same `can(role, "settings")` test Scope and Exporting use). Rover's walk was not re-run.**

### Where the log lives, and why there
`opsmatrix_v7 → settings.changeLog` — a list of entries that each carry an `id`.
- **Inside the main store**, because a new store name needs a database migration (`workspaces_key_check`, §12y / workspaceStore.ts) and one rejected store blocks the whole sync push. Here it rides the existing sync; `workspaceMerge.ts` already combines id-keyed lists record by record, so both iPads' entries land in one log (tested).
- **Under `settings`**, because the classic page rewrites the whole store from memory with a fixed list of top-level keys — a top-level `history` would be wiped the first time a classic page saved — but it keeps every setting it was handed (`defaultAppSettings` is an `Object.assign` over the saved ones; `departmentColors` and `clientTemplates` live there for the same reason).
- `roleGuard.ts` `SCHEDULER_SETTINGS` gains `"changeLog"`, so a Scheduler's entries are not "put back" at the sync. A Scheduler's device WRITES to the log; only an Admin can SEE it.

### Recording (`history.ts`, pure; `classicStore.saveClassic`)
- `saveClassic(data, opts?)` reads what the device holds (`localStorage opsmatrix_v7`, tidied the way `loadClassic` tidies — `tidyOnRead`, so a legacy field read and saved back is not a "change"), and `keepHistory(before, after, opts)` puts the right log into `after.settings` just before the write. **The stored log always wins over the screen's copy** — the in-memory one is never trusted. Nothing in there may stop a save (try/catch); a first save on an empty device records nothing.
- `diffWorkspace` compares rooms and schedules by id: `changed` (field → `[before, after]`; a schedule's `roomTasks` is split into one pseudo-field per room, `roomTasks.<roomId>`, so one room's picks can go back alone), `added` (id + label only), `removed` (the whole record in `was`). Never recorded: `updatedAt`, `estimatedCleaningMinutes` (worked out again anyway). A missing field, null, "", `[]` and `{}` are all "blank" (`sameValue`). Max Notes' project schedules (`projectNoteId`) are left out.
- **Runs together:** the same person changing the same records within 30 s, with no note, folds into the previous entry (typing a name is one entry; typed-and-taken-back drops it).
- **Size:** ≤ 300 entries and ≤ 300,000 characters (oldest go first); one entry over 100,000 characters keeps its line but not its undo (`big`). If the device refuses the save for lack of room, `saveClassic` cuts the log to the newest 20 and tries once more before throwing.
- **Who:** `historyAuthor()` — the kept profile's `display_name` and role; a no-sign-in build is `owner` (shown as "Admin").
- **Words:** entries store no sentence. `summary` / `headline` / `detailLines` write them at display time from the changes; a screen may pass its own words (`commit(mut, note)`), used for what the app does unasked ("Done by the app: …") and for a Scope change. `/Fix$/` stamps (`sysFix`, `typeFix`) are never shown.

### Undoing one entry (`historyUndo.ts`, pure)
`undoEntry(data, entry, rules)` → `{ done, back, skipped }`. Field by field: it goes back to `before` only while it still equals `after`; equal to `before` already → nothing; anything else → left alone and reported ("it has been changed again since"). Deleted room → pushed back whole; added room → `deleteSpace`; a schedule's `spaceOrder` goes back room by room (what the entry put on comes off, what it took off goes back on if the room exists — rooms put on since stay); deleted schedule → back minus rooms that are gone; created schedule → `deleteSchedule`. Rooms first, then schedules; then `syncSpaceMinutes` + `refreshScheduleCoverage` for the touched rooms. **Stamps are never taken back**, or the app would redo the automatic change that was just undone (tested with the Mechanical filing). `cantUndo`: already undone · too large · a merge (it also rewrote the floor map, routes and Floor Care — other stores; the ↶ Undo right after the merge is the only way). The undo is saved with `{ undoOf, note: "Undid: …" }`: the original gets `undone: {at, who}` and the undo is an entry of its own (undoable).

### The page (`HistoryApp.tsx`) and the gate
`maps.html#history`, tab `"history"`: sidebar item **History** (in `SETTINGS_PAGES`, so Admin only), the tab falls back to the map for a login without `settings` (same line as Scope / Exporting), classic's Admin Settings gets a **history** button (`fusion-ui.js`, `roleCan("settings")`). Cards by day, Find, Who, Show details, **↶ Undo this change** → a question that says exactly what will go back (the undo is tried on a copy first) → Yes, undo it / No, keep it. No `title=` anywhere.

### ⚠ `commit` changed (MapsApp)
`commit` used to save inside `setData((prev) => …)`. React may run an updater more than once (the dev build always does), and with effects queued on opening the saves could land out of order — harmless before, but the log wrote it down as a change and its reversal. Now: `dataNow` (a ref, set by the one `setData` wrapper) holds the workspace the moment it is set; `commit` copies it, mutates, saves ONCE, then sets state. Every `setData` call in MapsApp goes through the wrapper. Do not put a save back inside a state updater.

### Not covered (say so when asked)
Scope's rules, floor plans / pictures, Calibration Editor drafts, routes, Floor Care, non-space tasks, Max Team, shifts, settings; anything a classic page writes; anything written straight to storage (backup restore, the sync itself). Changes from before this shipped are not in the log.

### Tests
`history.test.ts` 43: the diff, the log (one entry per save, stored log wins, folding, size, giving way), the words, undo (later work kept, changed-again refused, deleted room back on its schedule, box of rooms off a schedule, schedules, minutes, the Mechanical filing sticking, merge refused, undo of an undo), on the device (saveClassic once, first save, legacy read, out of room), two iPads merged, the Scheduler guard.

## 12ar. ▦ SPLIT A ROOM ON A GRID + ⤺ UNMERGE THAT REMEMBERS (2026-12-10)

Josh: *"we can call it room reshape or something. But when I select it, it'll break up the room into a grid … then I can click the grid and that will merge, so … an L-shape I can do on the grid like three down and three across along the edge … or if I wanna make a little corridor in the middle … I'll have to take account the shape of the room … then I can select the tiles in the grid to make new rooms. At that point, I can enter the measurements for that room"* + *"I would like to see undo feature for merging or unmerge and have it remember."*

**STATUS: 1078 tests green; tsc clean; `build:classic` + `build` run; browser walk `split-walk.mjs` (scratch) all passing, 0 page errors (grid appears, bigger squares, an L tapped, a block with typed square feet, chips, ✓ Split → rooms + schedule, ↶ Undo the split, a corridor dragged as a box → three rooms, merge → reload → ⤺ Unmerge with the question first, History lists all of it, no `title=`); `hist-walk`, `mech-walk`, `box-walk` re-run green. NOT seen on the live workspace, on an iPad, or with the real Scheduler login. An angled / slanted room was tested in unit tests only, not looked at in the browser. Rover's walk not re-run.**

**The name:** the button is **▦ Split**, not "Reshape" — the Calibration Editor already has a ⬒ Reshape tool (drag corners). Told Josh.

### The grid (`splitRoom.ts`, pure, Clipper at 1/1000 px)
- `splitGrid(pts, across)`: the grid is turned to lie along the room's longest wall (`frame`, a turn within ±45°). When every wall runs with the grid (box, L, T, U — nearly every room) a grid line goes through **every corner** and only whole squares are kept (`exact`), so pieces keep the room's own walls exactly. Otherwise the squares are clipped to the room; each keeps its whole square in `cells`, and slivers under a quarter of a square are folded into the largest square beside them (`absorbSlivers`) so none is left to become a junk room.
- `defaultAcross`: about 2 ft a square when square feet are known (clamped 6–48 along the long side), 24 when not. `GRID_STEPS` for − Bigger / ＋ Smaller; `MAX_TILES` 4000.
- `tilesOutline(tiles, grid.clip)`: Clipper union → ONE outline or null. For a clipped grid the WHOLE squares are joined first and then cut to the room (trimmed squares miss each other by a rounding hair), and corners within 0.01 px of the room's own go back on them. Corners on a straight run are dropped (`straighten`). A hole is joined by a zero-width cut (`keyhole`), the way merged corridors carry one. **⚠ `StrictlySimple` must stay OFF** — in this JS port it stops squares drawn at an angle from joining at all (each row came back as its own strip).
- `planSplit(room, grid, picks, taken)`: each pick is side-connected, no square twice, the room keeps ≥ 1 square. Square feet by area unless typed; the room gets `total − given`. What is left in more than one piece: the largest stays the room, each other becomes an auto-numbered room (`nextRoomNumber`: 501 → 501A…, no I / O).
- `applySplit(data, roomId, pieces, rules)`: the room takes the "stays" shape + size, `reshapedAt`, loses `mergeParts`. New rooms copy everything except `NOT_COPIED` (id, number, name, sq ft, shape, fixtures → 0, notes, mergedFrom, mergeParts, source, minutes, dates), get `splitFrom`, sit right after the room, and go on its non-engine schedules right after it with its `roomTasks`. Deletes nothing → a Scheduler may split.

### The screen (`SplitMode.tsx`, MapsApp, MapCanvas)
`useSplitMode` + `SplitBar`. While a room is in squares MapCanvas is handed pseudo-rooms: one per square (`id` "▦tile:r:c", class `tile`, no label) and one label-only per made room ("▦label:i", class `ghost`). Taps toggle a square; the existing ▭ drag-box (`onBox`) adds squares. Gate: `can(role, "merge-spaces")` (Admin + Scheduler), same as Merge. `splitRoomNow` saves ONCE with the note "Split Room 600 into 3 rooms" and brings the floor map along; **↶ Undo the split** restores the snapshot and stamps the room `reshapedAt`.

### ⤺ Unmerge (`mergeRooms.ts`)
- `mergeRooms` now writes `keep.mergeParts` = every member **as it was before this merge**, the kept room first, flattened across successive merges (a corridor merged piece by piece comes apart in one go). Dropped when > `MERGE_MEMORY_MAX` (150,000 chars) or ids repeat. Not shown in History (`HIDDEN`).
- `unmergeRoom(data, keepId, rules)`: replaces the merged room with the remembered originals; the others go on the merged room's CURRENT non-engine schedules with a copy of its `roomTasks`. `cantUnmerge` says why not (never merged · merged before memory → "use ▦ Split" · a room is already back). Edits made to the merged room after the merge are NOT kept (the question says so). Route / Floor Care stops stay on the kept room.
- UI: ⧉ Merge → tap a merged room → **⤺ Unmerge — bring back …** → question → Yes, unmerge / No. Merge and its ↶ Undo now carry History notes ("Merged Room 502 into Room 501", "Undid the merge").
- **History can now undo a merge** (the refusal in `cantUndo` is gone): the room comes back whole from `was`, the kept room's fields go back, and `applyUndo` re-syncs the floor map for the entry's rooms. §12aq's "merge refused" sentence is out of date.

### The floor map follows the rooms (`planFollow.ts`)
`syncPlansToRooms(plans, spaces, ids)` makes `plan.rooms` agree with those rooms (update / add with `by: "rooms"` / drop a `by: "rooms"` entry whose room is gone) and redraws a picture that is drawn from rooms. A Scheduler's device may not send floor plans, so a split / unmerge travels as rooms stamped `reshapedAt`; `followRoomsOnDevice()` (beside `followMergesOnDevice()` in `mapsBoot.tsx` and `CloudGate.tsx`) finishes it on every other device. **The Calibration Editor's saved drawings are deliberately NOT rewritten** — re-shipping an old drawing of that floor can put old outlines back.

### roleGuard
A room gone from a Scheduler's copy is allowed when it was made by a split (`splitFrom`) from a room that is still there — that is ↶ Undo the split after the split had synced. Anything else is still put back (tested both ways).

### Limits (told to Josh)
Merges made before this have no memory (use ▦ Split). Unmerge drops later edits to the merged room. After a split, routes / Floor Care stops / inspections / notes stay with the original room. The 3D view was not looked at while a room is in squares.

### Tests
`splitRoom.test.ts` 27: the grid (box, L through its inside corner, a room at 30°, a slanted wall, default size, touching), squares into rooms (L, corridor → three rooms, a room in the middle → keyhole, typed sq ft, several at once, refusals, numbering), in the data (fields, schedules, guard, floor map, another device, a Scheduler's undo, History entry + undo), Unmerge (memory, exact restore, three in one go, why-not, guard + other devices, split drops the memory). `history.test.ts`: "will not undo a merge" → "undoes a merge".

## 12as. 📍 WHERE — A ROOM'S PLACE IN WORDS, FOR AN AGENT (2026-12-10)

Josh: *"is there a way in the list view can we make some sort of marking or accurate listing of the location that an agent would be able to tell where something is? For instance, if it wanted to merge corridors on one side versus the other side and not the middle lobby … understand exactly where the corridor is and where it should stop with accuracy if I had it merge?"* (Same day he said an agent — not this session — will do his data entry on the live site: this session cannot reach the live workspace. His floors 12–14 → Shell Space job was answered with Room List instructions for that agent; nothing was built for it.)

**STATUS: 1091 tests green; tsc clean; builds run; browser walk `where-walk.mjs` (scratch) all passing, 0 page errors (column on by default, squares + neighbours for a corridor / lobby / corridor floor, aria-label, bold same-type, sort, off + remembered, 📍 Grid on the map with 60 named squares, a tap goes through the grid); `split-walk`, `box-walk`, `hist-walk` re-run green. NOT seen on the live workspace, a real CAD floor in the browser, or an iPad.**

### What it is (`whereOnFloor.ts`, pure)
- **Map squares.** `floorGrid(outlines)`: the bounds of every room on a floor map, ruled into squares — `GRID_ACROSS` = 10 along the longer side; letters across, numbers down; A1 = top-left as drawn (plan coordinates, so the compass turn does not rename anything). `roomSquares(pts, grid)`: a square counts when the room fills ≥ 10% of it (a 6×6 lattice of sample points) OR its outline runs through it for more than the square's width (corridors are too thin to fill anything); a room too small for either gets the square its centre is in. `squaresText`: `C3` · a full block `A1–B3` · the shortest of row runs / column runs / longest-run-first (`A3–F3, F4–F6` for an L), cut at six parts with "…".
- **Next to.** `neighbours(rooms, unitsPerFt)`: a stretch of one room's wall faces a stretch of the other's — within ~8° of parallel, no further apart than `WALL_FT` (2 ft, the merge's own wall rule), overlapping for ≥ `SHARE_FT` (1.5 ft; so a corner-to-corner touch is not "next to"). Scale = the plan's `ratio`, else the median of √(area ÷ sq ft) over the rooms (`pixelsPerFoot`), else 1% of the floor. It is an edge test, NOT the merge's raster join — the merge can still refuse a pair this lists (something in between) or accept with "Merge anyway".
- `whereOf(spaces, plans)` → per room `{ square, order, nextTo }` + each plan's grid; `shapesKey` is the memo key (shapes only — editing a name or type never recomputes). `gridForPlan` is the same ruling for one floor map (what the Map View draws). Nothing is stored.

### Screens
- **Room List** (`SpacesApp.tsx`): **📍 Where — on/off** on the counts line (`om_where_list`, ON by default) → a **Where** column after Name (`WhereCell`): the square, then "next to …" with same-room-type neighbours first and bold, 8 shown then "+N more"; the full list is always in the cell's `aria-label`. Sortable (reading order). Explorer's room tables do not show it.
- **Map View** (`MapsApp.tsx` → `MapCanvas` `grid` prop): **📍 Grid** button (`om_where_map`, OFF by default) draws `g.wheregrid` — dashed lines + a name in each square's corner, `pointer-events: none`. Max Space's map only.
- AGENT_GUIDE §6.2 / §6.3 / playbook C tell an agent how to plan a corridor merge from the list (follow the bold "next to" chain, stop at the named room), then confirm on the map that the bar says "⧉ <room> stays".

### Limits
The squares shift if the floor's outer extent changes (a re-import, a room added outside) — they are a way to point, not an address to store. A corridor straddling a grid line reads as two rows (`A3–D4`). Merging is still done by tapping the map; there is no merge-from-the-list (offered to Josh).

### Tests
`whereOnFloor.test.ts` 13: the ruling, blocks, corridors, poke-over, L / loop / cut-short text, tiny rooms, sort order; neighbours (west corridor ↔ lobby but not east, corners, wall gaps 0 / 6 in / 2 ft / 3 ft / overlap, a turned floor, no scale); a workspace (per-plan grids, no-shape rooms, the memo key).

## 12at. ▤ ROOM DETAILS — ON / OFF (2026-12-11)

Josh: *"Can we make it so when you click on rooms in both space and scheduling that the side panel of information was able to be toggled on and off from popping up."*

**STATUS: 1094 tests green; tsc clean; builds run; browser walk `panel-walk.mjs` (scratch) all passing, 0 page errors (both maps: on by default, off shuts the panel, a tap then opens nothing but outlines the room, remembered after a reload, back on opens the picked room's panel, the two switches independent); `where-walk`, `split-walk`, `hist-walk` re-run green. NOT seen on the live workspace or an iPad.**

- `roomPanelSwitch.ts`: `readRoomPanel(which)` / `writeRoomPanel(which, on)`, `which` = `"spaces"` | `"map"`; keys `om_room_panel_spaces`, `om_room_panel_schedules`; ON unless the device stored "0".
- `MapsApp.tsx`: `roomPanel` state, `panelOn` for the map on screen; the toolbar button **▤ Room details — on/off** shows on both maps (`onMapView`); `SpaceSidebar` and `ScheduleRoomSidebar` render only while `panelOn`. `roomSel` is still set by a tap, so the room stays outlined and a schedule being edited still takes / drops the room. Rover, Floor Care, Sanitation and Policing have their own panels and are untouched.
- Same day, no code: directions were written in chat for Josh's agent to clean up room names and types on floors 11, 10, 9, 8, 5, 4, 3, 2 (proposal first, his approval, then apply; names as "<number> Office"). Open with him: whether to add approved types "Soil Utility" / "Clean Utility" — the approved list has neither (the directions propose Utility Room / Supply Room).

Tests: `roomPanelSwitch.test.ts` 3.

## 12au. ROOMS SHOW — ROOM TYPE OR NAME ON THE MAX SCHEDULES MAP (2026-12-11)

Josh: *"For scheduling, can we toggle on showing the room type instead of the room number on the map view in scheduling? like the actual what it says for the rooms on the map."*

**STATUS: 1102 tests green; tsc clean; builds run; browser walk `label-walk.mjs` (scratch) all passing, 0 page errors (picker on Max Schedules' map only, three choices, types fitted — no label wider than its room, a room with no type shows its number, remembered after reload, Max Space unchanged); `panel-walk`, `split-walk` re-run green; screenshot looked at. NOT seen on the live workspace or an iPad.**

- `mapLabel.ts` (pure + two storage helpers): `RoomLabelMode` = `number` | `type` | `name`; `roomLabelText(sp, mode)` (blank type / name falls back to the number); `fitLabel(text, widthPx)` → `{ lines, size }` — sizes 13 → 9, one line, else the most even two-line split, else the smallest size cut with "…"; `om_sched_room_label` on the device (default `number`).
- `MapCanvas` gained `labelFor?: (sp) => string`; given, the label is fitted to the room's on-screen width and a second line lifts the ⚠ flag. Not given → exactly the old number label.
- `MapsApp`: a **Rooms show** picker in the bar, `tab === "map"` only. A third choice (Room name) was added unasked — after the agent's clean-up names read "1104 Office", which shows number and word together. Max Space's map was left on numbers; offered to Josh.

Tests: `mapLabel.test.ts` 8.

## 12av. ⧉ MERGE FROM THE ROOM LIST — ONLY ROOMS THAT TOUCH (2026-12-15)

Josh: *"Can we put in a merge function in the list view? … if you filter it by room number and as long as it's being detected as connected or next to each other in the map view, allow the merge, but if it's like two rooms across from each other that aren't touching, then we do not allow the merge from list view."* (He had just asked whether merging in the list merges on the map — there was no merge in the list; the row's ⧉ is "duplicate".) His agent works from the Room List, so this lets it merge without tapping the map.

**STATUS: 1111 tests green; tsc clean; builds run; browser walk `listmerge-walk.mjs` (scratch) all passing, 0 page errors (corridors either side of a lobby refused · rooms across a corridor refused · one room that doesn't touch stops the whole merge · corridor + lobby + corridor merges · ticks kept while searching · ↶ Undo · Map View shows it · the map's ⤺ Unmerge and History know it); `where-walk`, `hist-walk`, `split-walk` re-run clean. NOT seen on the live workspace, an iPad, or the Scheduler login.**

- **`listMerge.ts` (pure).** `mergeFromList(stores, keepId, otherIds, rules)` works on its OWN copy of the stores and hands the merged copy back (`res.stores`), so a refusal leaves no trace. The ticked rooms go into the kept room ONE AT A TIME through `mergeRooms` — the map's own test (`joinOutlines`, ≤ 2 ft wall), never `force`. Order: outward from the kept room by the Where column's `neighbours` (a hint only), then any room refused is tried again once more have gone in; a full pass with nothing joined = refused, with `apart` (the ids that don't touch) and a sentence naming them. Refused outright: a room with no shape (`cantListMerge` — "not on a floor map"), rooms on different floor maps, more than `LIST_MERGE_MAX` (60) at once. Since it is `mergeRooms` underneath, the merge memory (`mergeParts`), schedules, routes, Floor Care, the floor map and the Calibration Editor's drawing all follow exactly as on the map.
- **Room List (`SpacesApp.tsx`).** `RoomListView` takes `merge?: ListMergeTools` (`run`, `undo`) — given only when `can(role, "merge-spaces")` (Admin and Scheduler). **⧉ Merge rooms** beside 📍 Where → a **Merge** column of tick boxes (`td.c-pick`; "no map" where a room has no shape) and the bar `.listmerge`: first tick = the room that **stays** (tag "stays"; unticking it starts over), then each room to add; the bar says "Room X stays · adding … — N sq ft together" and **✓ Merge N rooms into Room X**. Ticks are kept while filters and the search change. Refused → orange sentence, the rows that don't touch get `tr.apart`, nothing changed. Done → green sentence and **↶ Undo** (until anything else changes). **✕ Start over**, **Done**.
- **Hub (`MapsApp.tsx`).** `mergeListNow` saves the copy once (same saves and same out-of-storage put-back as `mergeInto`; History note "Merged Room A, Room B and Room C into Room K" — ONE entry) and shares the map's `mergeUndo` state; `undoListMerge`. `listWords` moved to `listMerge.ts`.
- **Not done:** "merge anyway" from the list (on purpose — the map is where a person can look); unmerge from the list (⤺ Unmerge is on the map, or History).

Tests: `listMerge.test.ts` 9.

## 12aw. ↻ ROUNDS — A TASK DONE AT THE START OF THE SHIFT, AT A SET TIME, AT THE END OF THE DAY (2026-12-15)

Josh: *"in the patient rooms… they do an initial trash pull right away, before they actually do the cleaning of the rooms for the day, and then they do another refresh later on… how do I take tasks associated with a room and have them go in the order, especially when those tasks may be done multiple times a day in a room instead of them just showing up in the schedule as a bunch of tasks at one time"* — then, approving the proposal: *"we'll just call it the rounds feature… multiple options where we can add in a specific time or at the beginning or end of shift… and then we can enter how much time those could take and then it could automatically go into the schedule… that task would take precedent over time when it's given a direct time to go in."* The end-of-day round (2026-11-02) was already a round; this makes it one of several.

**STATUS: 1126 tests green; tsc clean; `build:classic` + `build` run; browser walk `rounds-walk.mjs` (scratch) all passing, 0 page errors (create two tasks with the picker · times add/remove · the General Clean warning · save · the schedule card's two round blocks with times and minutes · the printed sheet's bands, ↻ rows and strip · times shown when "Include proprietary details" is ticked); `listmerge-`, `where-`, `hist-`, `split-`, `panel-walk` re-run clean. NOT seen on the live workspace or an iPad (the `<input type="time">` there is iOS's wheel picker — untested).**

- **Rules (`rules.ts`).** `TaskRule.rounds?: TaskRound[]`, `TaskRound = { at: "start" | "time" | "end"; time?: "HH:MM" }`. `taskRounds(t)` is THE reader: `[]` = with the room's clean; floor care is never on a round; a task saved before rounds (`when: "end-of-day"`, no `rounds`) reads as `[{at:"end"}]` — no migration. `setTaskRounds(t, list)` is THE writer (tidies: one of each, start → times in order → end; keeps the old `when` flag in step so an older build on the other iPad still treats the task as a round). `roundKey` ("start" · "t:13:00" · "end"), `roundLabel` ("Start-of-shift round" · "1:00 PM round" · "End-of-day round"), `roundShort`, `taskVisits`, `taskVisitMinutes`, `isRoundTask`, `splitRounds` (`isEndOfDayTask` / `splitEndOfDay` remain as aliases), `roundStepTypes`.
- **A room is finished first (Josh, same day: "let them finish that task… if it goes three minutes past 1 PM, then it's set to start at 1:03 PM").** That is what the run does; `DocRound.setFor` ("1:00 PM") and `lateBy` (minutes past the set time, only when > 0) now record it, `startTime` is the real start, and the schedule card says "set for 1:00 PM. The stop before it runs 3 min past that, so the round starts at 1:03 PM — a room is always finished first, never cut short." Test: his exact example.
- **Minutes.** A round is its own visit: `computeMinutes` prices a rounds task × its number of rounds (line label "… × 3 rounds a day"); `{ perVisit: true }` prices ONE visit (a round's own row in the export). `weeklyMinutes` multiplies the same way, so Workload / FTE count every visit. Schedule minutes and capacity follow because they go through `coverageMinutes` → `computeMinutes`.
- **The day (`scheduleDoc.ts`, `buildScheduleDoc`).** Plans first (each room's stop + its visit on each round), then runs the day: start duties → **start-of-shift round** → the rooms; before each room, a **set-time round** whose time has come is run (so it lands at the first stop boundary at or after its time — never inside a room; breaks due before it print first) → after the rooms, any set-time round still to come waits for its time → the **end-of-day round**, anchored to finish as the shift ends exactly as before → end duties. A set time OUTSIDE the schedule's shift hours is not dropped: it runs straight after the rooms with `offHours: true` and the card says so. `ScheduleDoc.rounds: DocRound[]` (day order) + `round` (the end-of-day one, kept for older callers); `DocRound` gained `key`, `at`, `note`, `offHours?`; round rows carry `roundKey`, `roundLabel`, `taskIds`. Per-visit whole minutes are shared out by largest remainder so a room's stop + all its round visits ALWAYS add up to `coverageMinutes` (the schedule card's number). A room visited only on rounds gets one stop number after the schedule's own rooms, the same on every round. The ongoing-duties window still closes at the END-OF-DAY round, not at a mid-day one.
- **Screens.** Scope → Space tasks: `RoundsPicker` (MapsApp.tsx) on every non-floor-care task row and in the create form — "↻ Rounds" · **Start of shift** · time chips with ✕ · **End of day** · a time box + **＋ Add a time**, a sentence underneath saying what is picked, and a ⚠ line when the task is already a General Clean step of some room types (`roundStepTypes`; there `requiredTasks` drops it, so it is NOT put on a round — the old end-of-day toggle had the same silent gap). No `title=` on any of it (the old toggle's hover text is gone). Schedule card: one `.schedround` block per round from `buildScheduleDoc(...).rounds` (label · start – end · minutes · what it is). Print: a `tr.pround` band per round where it falls, `tr.proundrow` rows; the strip says "N round stops in M rounds" (unchanged wording when the only round is the end-of-day one). Exports: Room Stops / the client sheet list every stop in DAY order (`dayStops`), "Visit" = the round's label, Task Minutes price each round visit once.
- **Deliberately not done:** changing what "included in General Clean" means (a rounds task that is a GC step stays with the clean — warned, not changed, because it would silently add visits to every room of 78 types on live data); a per-schedule or per-room time for a round (the time is the task's, for every schedule); drag-ordering rounds among rooms; rounds for floor-care or non-space tasks (non-space tasks already have start / end of shift).

Tests: `scheduleDoc.test.ts` +13 (settings, ×N minutes, start round, set time waiting / cutting in / off-hours, a whole day with breaks, several rounds adding up, round-only room, duties window), `exportData.test.ts` +1.

## 12ax. ⇄ CHANGE ROOM TYPE — MANY ROOMS AT ONCE, FROM THE ROOM LIST (2026-12-15)

Josh: *"we have room types 5X and 7X now because most of outpatient, except for certain things, are only five days a week. Is there a way we can do like a mass application to a room type, so like for instance on first floor, we can change all exam rooms to Exam Room 5X, and then do it again for a different room type."* There was none — a type changed one row at a time (✎ Rename is names only; ⎘ Clone is tap-by-tap on the map). The 5X / 7X types are the account's own (Scope → Duplicate type, frequency changed); nothing about them is built in.

**STATUS: 1135 tests green; tsc clean; `build:classic` + `build` run; browser walk `retype-walk.mjs` (scratch) all passing, 0 page errors (refuses with every room listed · mixed list warns · Floor 1 + Exam Room → Exam Room 5X · floor 2 and offices untouched · hand-added task kept · rooms still on their schedule · one History entry · ↶ Undo · a second room type straight after · merge and retype bars exclusive · History page lists it); `listmerge-`, `where-`, `hist-`, `rounds-walk` re-run clean. NOT seen on the live workspace, an iPad, or the Scheduler login.**

- **`bulkRoomType.ts` (pure).** `changeRoomTypes(data, rules, ids, typeId)` works on its OWN copy and hands it back. Each room: label → the new type's; `spaceTasks` → `autoTasksForSpace` for the new type on the room's floor **plus any task that was on the room but NOT given by its old type/floor** (hand-added extras are kept — unlike the single-row edit through `applyRoomPatch`, which resets to the automatic list; a blunt tool must not lose hand work); `syncSpaceMinutes`; then ONE `refreshScheduleCoverage` over the changed rooms (they stay on their schedules). A room already of the type (same id AND same label) is skipped and counted (`already`). Returns `from` (breakdown of what they were), `note` (History), `text` (the bar's sentence), `keptExtras`, `stops`. `typeBreakdown(spaces)` feeds the bar's "21 Exam Room · 2 Office".
- **Room List (`SpacesApp.tsx`).** `RoomListView` takes `retype?: ListRetypeTools` (`run`, `undo`) — given when `can(role, "rooms")` (Admin and Scheduler). **⇄ Change room type** beside ⧉ Merge rooms (the two bars are never open together) → bar `.listmerge.listretype`: refuses while NO filter/search is on ("Every room is listed right now…"); otherwise "all N rooms in this list — now: …", a ⚠ when more than one type is listed, the **Change them to** picker (`RoomTypeOptions withFrequency`), **✓ Change N rooms to X**. It acts on `rows` — the whole filtered list, not the page showing. After a change the bar shows the result and "To change another room type, pick it in the Room type filter above" until the filters change (`doneKey`); **↶ Undo the last change**.
- **Hub (`MapsApp.tsx`).** `retypeListNow` saves the copy once (`saveClassic(…, { note })` — one History entry: "Changed the room type of 5 rooms from Exam Room to Exam Room 5X") and keeps `typeUndo { after, data }`; `undoListRetype` restores the whole prior workspace while `typeUndo.after === data`.
- **Not done:** the same from the Map View (box-select → type); changing floor type / department / priority for a whole list (the offered "change all listed rooms" button — only room type was asked for); a preview table before the change (the bar's count + breakdown is the preview).

Tests: `bulkRoomType.test.ts` 9.

## 12ay. ! NOTES, THE ROOM PANEL, AND RECENTLY USED FIRST (2026-12-15)

Josh, four asks in one message: *"add notes in space on each room… with an ! red thing whenever there's a note on a room on both the map view and list view, and then the ability to clear the note"* · *"the same thing for schedules, like on the entire schedule, write a note on maybe things that need to change, and then the ability to clear that"* · *"in space, for the drop downs and filling in all the dimension, can we have the fixtures and all the information be together at the top instead of scrolling all the way down… easy for the iPad user"* · *"when you do the drop down to select room types or fixture counts or any type of drop down, can the most used recently most used options be the first ones that pop up, and then we can go categorically down."*

**STATUS: 1145 tests green; tsc clean; `build:classic` + `build` run; browser walk `notes-walk.mjs` (scratch) all passing, 0 page errors; `listmerge-`, `where-`, `panel-`, `retype-`, `rounds-`, `hist-`, `label-`, `mech-walk` re-run clean. NOT seen on the live workspace or an iPad (the native iOS picker's rendering of the ★ group, and the sticky Save inside the slide-up sheet on a narrow screen, are untested there). The 3D map view does NOT draw the note mark.**

- **Room notes were already data** (`ClassicSpace.notes`, the full editor's last field, 📝 in the list, shown in the schedule sidebar) — this surfaces them. `NoteBang` (the red `!`, `.notebang`) and `NoteBox` (label + textarea + **✕ Clear note**) in `SpacesApp.tsx` are shared by every place a note is written.
  - **Map** (`MapCanvas.tsx`): new prop `noteFor?: (sp) => boolean` → `g.pronote` (red circle + "!", fixed size on screen) above the room's label — and ON the room when the room is too small for its label at this zoom (the label loop used to return null there). MapsApp passes `hasNote(data, sp)` on BOTH maps (Max Space's Map View and Max Schedules' map). Not in `Map3D`.
  - **Panel** (`SpaceSidebar`): `NoteBox` under the fields; the ! beside the room's name; `linked` prop shows Max Notes entries linked to the room (read-only, "cleared there"). The note rides the panel's draft like every field (💾 Save / auto-save on close); **✕ Clear note commits at once** (`onChange({ notes: "" })`) so the ! leaves the map and list immediately.
  - **Room List** (`RoomTable`): the 📝 flag became a red-! BUTTON; a **📝** row action (add / read / change / clear); either opens `tr.noterow` under the row (`NoteBox` + **Save note** + Close; read-only for a View-only login). New **Show → ! Has a note** filter (`f.show === "noted"`, own note only).
  - **Full editor** (`RoomEditor`): the note moved up, above the tasks, with Clear.
- **Schedule notes.** `ClassicSchedule.notes` — the field the older app already had on a schedule — via `setScheduleNote(data, id, text)` (classicStore.ts; trims; blank = cleared; returns whether anything changed). `SchedNote` (MapsApp.tsx) on every schedule card: **📝 Add a note to this schedule** → `NoteBox` + **Save note**; a red ! in the card's header; **✕ Clear note**. History notes "Wrote a note on schedule …" / "Cleared the note on schedule …". **Never printed, never exported** (the walk checks the print preview).
- **The room panel** (`SpaceSidebar`, class `.spaceside`): the fields are one grid, `.roomfields`, two to a row — number · name / type / floor type · fixtures / square feet · department / (vacuum days) / priority / cleanable — the helper sentence under Priority is gone; then Note, Tasks, Why N min; **Save is `position: sticky` at the bottom (`.sidesave`)**. On an 820-px-tall screen Fixtures, Department and Save are all visible without scrolling (walk-checked).
- **Recently used first** (`recentPicks.ts`, pure + injectable store): the last 40 picks per kind (`roomType` · `fixtures` · `department`) in `localStorage["opsmatrix_recent_picks"]` — THIS DEVICE ONLY, never synced, exported or logged. `rankPicks`: most picked among those first, most recent on a tie, five at most, values that are no longer choices dropped. `RoomTypeOptions` renders `<optgroup label="★ Recently used">` ahead of the unchanged categories; every one of its optgroups carries `data-pick="roomType"` and ONE document `change` listener (`listenForPicks`) notes the pick in any select that holds them — so all nine room-type pickers learn without a new callback (filters that use `RoomTypeOptions` count too; harmless). `FixtureOptions` (new; used by `FixtureSelect` and the Room List's lazy fixture cell) and `DeptSelect` render their own ★ group and call `notePick` directly. A value appears in both groups; a controlled select shows the first match, which reads the same.
- **Not done:** the note mark in the 3D view; floor type (three choices) and the other short pickers are not reordered; a note per schedule STOP (a room's note already shows while scheduling); notes in the printed sheet (on purpose).

Tests: `recentPicks.test.ts` 5, `roomNotes.test.ts` 5, `roomEdits.test.ts` +1 assertion.

## 12az. DAY-BY-DAY SCHEDULES — 5-DAY / 7-DAY, A SHEET AND A BAR FOR EACH DAY (2026-12-15, STEP 1 OF 2)

Josh: *"not every task is going to be performed every day… when we generate a schedule, we should decide if it's firstly a seven day schedule or a five day schedule. Then we need something that's gonna calculate weekend schedules… and when you generate the schedule, need to generate a list of either five or seven sheets because we need to load evenly the tasks that are maybe only done on Mondays, Mondays, Tuesdays, and Wednesdays… and being able to monitor each day of the 7 or 5 day schedule timing wise as we add things."* I proposed five parts; he agreed and added: *"we need maybe a check off button to make that distinction if that intends to be a 7 day schedule that stays exactly the same or if it will change on the weekends."* **This is parts 1–4 + the check-off. Part 5 — the weekend-coverage builder — is NOT built (see "Step 2" below).**

**STATUS: 1162 tests green; tsc clean; `build:classic` + `build` run; browser walk `days-walk.mjs` (scratch) all passing, 0 page errors; `rounds-`, `notes-`, `retype-`, `hist-walk` re-run clean. NOT seen on the live workspace or an iPad. A LIVE SCHEDULE THAT ALREADY HAD DAY BUBBLES PICKED (they used to be a label for the client export only) IS PLANNED BY DAY FROM THIS RELEASE ON — its print becomes a stack and "how often" starts to apply. Clear its days to get the one sheet back.**

- **Before this**, `sched.days` was a label on the client export, a task's / room type's "how often" fed only the weekly workload (`weeklyMinutes`), the sheet listed every task every day, and a schedule had one time bar.
- **`dayPlan.ts` (pure) is the whole rule.** `planDays(data, rules, sched)` → `DayPlan | null` (null = no days picked = NOT planned by day: one sheet, everything on it, exactly as before).
  - **Rooms**: the room type's frequency. `scope(perWeek)` = the running days it may fall on (7x: all · 6x: not Sunday · ≤5x: the weekdays — unless the weekend check-off is ticked, then all); `wantOf` = how many of them (≥5x on a "same" schedule: every running day; <1x — every other week / monthly: ONE day, counted in full that day, tagged; "As needed": none unless picked by hand).
  - **Tasks**: only an extra with its own `taskFrequency` that is LESS often than its room (`freqPerWeek(f) < room's`); a General Clean step always goes with the clean (same as `weeklyMinutes`). Its days are some of the ROOM's days.
  - **Where there is a choice** (3 of 5): `choose` puts it on the lightest days so far — by MINUTES, not by count — ties: most spaced-out, then earliest. Rooms first, then tasks, in running order.
  - **Picks are REMEMBERED on the schedule** so a printed week does not reshuffle when a room is added: `sched.dayAuto` (the app's — `QUIET` in history.ts, never logged) and `sched.dayPicks` (made by hand — always win, never moved; History label "Days picked by hand"). A remembered app pick is used only while it still fits (right count, inside its candidates) — else worked out again. `settleAllDayPlans(next, rules)` runs inside MapsApp's `commit` (needs `rulesNow` ref); a Scope change that creates a new item shows at once (filled in on the fly, in running order so earlier ones do not move) and is frozen at the next save. `evenOutDays` = `fresh` plan (biggest first), hand picks kept.
  - `plan.minutes[d]` / `plan.rooms[d]` are EXACTLY what that day's sheet adds up to (tested: `buildScheduleDoc(…, {day}).totals.roomMinutes === plan.minutes[day]`). `plan.on(spaceId, day)` → that day's task ids or null; `daysOf`, `cadence`, `weekendGap` (a schedule with no weekend day holding 6x/7x rooms), `weekendOff`.
  - A floor-care / fixed / route schedule is `fixed`: the same minutes every running day, never filtered.
- **The weekend check-off** (`sched.weekendSame`, shown only when the schedule runs on a weekend day AND a weekday): **ticked** = Saturday and Sunday carry the same rooms and tasks as a weekday (5x rooms are cleaned on the weekend too — it is literal); **not ticked (default)** = the weekend follows the room types. There is NO separate weekend task list: a lighter weekend clean is said in Scope ("5x / week" on the task, per room type if need be).
- **`buildScheduleDoc(…, { day })`** = one day's sheet. **A room keeps its stop number on every day's sheet** (numbering is the whole schedule's; a skipped room's number is simply absent) so ONE floor-plan page serves the stack. `doc.day` / `doc.dayName`; an every-other-week / monthly task prints "(monthly)" after its name. No `day`, or a schedule with no days: everything, as before.
- **The card** (`ScheduleDays.tsx`, above Breaks): **Days it runs** — `5-day · Mon–Fri`, `7-day · every day`, seven day buttons Monday first (the old S M T W T F S bubbles in `ClientRow` are gone; same `sched.days`); the check-off; `DayBars` — a bar per day, minutes of what the shift holds, rooms that day, red when over; the ⚠ weekend-gap line; **▸ What is done on which days** — grouped by task + how often, a row per room with its day buttons (tap = move a once-a-week thing / add-remove otherwise; a task's buttons are greyed on days its room is not cleaned), "moved by hand", **↺ let the app pick**, **⚖ Even out the days**. The card's headline and the map legend read "fullest day Mon · 31m of 460m"; the room list says "(Tue)" after a task and "· Mon, Wed, Fri" after a room where that is not every day.
- **Above the map while tapping rooms on**: the same fullest-day number + compact `DayBars` (one small bar per day) instead of the single hours bar.
- **Print** (`PrintPreview` / `PrintSchedule`): day buttons in the bar — **All N days** (default: `PageOne` once per day, "DAILY HOUSEKEEPING SCHEDULE — MONDAY", DAY in place of DATE, "Page 2 of 8", then `PageTwo` once, with the line that a room keeps its number) or one day alone (two pages, as ever). The PDF is named with the days.
- **Exports**: `clientScheduleRows` and the workbook's Room Stops sheet gained two TRAILING columns, **Days** and **Not Every Day** ("High Dusting: Mon"); blank when not planned by day. The sample-template export still prints `sched.days` in its header.
- **Step 2, not built — the weekend-coverage builder**: gather the 7-day rooms that sit on 5-day schedules into weekend schedules. BLOCKER TO DESIGN FIRST: `setCoverage` allows only ONE primary schedule per room, so a weekend schedule cannot also do the General Clean of a room a weekday schedule owns — coverage has to become per-day (two schedules may be primary when their running days do not overlap), and `uncovered()` / the red map colouring have to learn days. The ⚠ line on the card is all step 1 says about it.
- **Not done / known**: a room with no choice of days (a 5x room on a 7-day schedule) cannot be forced onto a weekend day by hand — change its room type or tick the check-off; two schedules sharing a low-frequency room pick its days independently; Max Schedules' Rooms tab, Workload and the classic app know nothing of days; the 3-way sync has not been watched with `dayAuto` in play.

Tests: `dayPlan.test.ts` 16, `exportData.test.ts` +1 (and two pinned-column assertions moved).

## 12ba. 🔎 FIND A ROOM — TYPE A ROOM NUMBER, THE MAP GOES TO IT (2026-12-15)

Josh: *"Can we have a feature in space where you can look up a room number and it find the room for you."*

**STATUS: 1168 tests green; tsc clean; `build:classic` + `build` run; browser walk `finder-walk.mjs` (scratch) all passing at 1180×820 and 820×1180, 0 page errors; `days-`, `notes-`, `rounds-`, `retype-walk` re-run clean. NOT seen on the live workspace or an iPad.**

- **Where**: the first thing in the filter bar above the map, on **Max Space · Map View** and **Max Schedules · Map** (`<RoomFinder>` in `.pro-filters`; when the building chooser is showing it sits alone in a bar above the tiles). Explorer and Room List keep their own search boxes and do NOT get it. **It is NOT in the top bar (`.pro-head`) — that bar has no spare width on an upright iPad (it already overflows: page 900 px wide at 820); a first try there pushed ＋ Add Room off the screen. Do not move it back.**
- **`roomFinder.ts` (pure)**: `findRooms(spaces, typed, limit=12)` → `{hits, total}`. Matching ignores case, spaces and punctuation (`plainKey`: "e3 301" finds E3-301). Rank: 0 the number exactly · 1 number starts with · 2 number ends with · 3 number contains · 4 the room NAME contains; ties in natural order by number, then building, then floor. It searches EVERY building and floor. `planOfRoom(space, plans)` = the floor plan the room is drawn on, or null (no shape of 3+ points, or its plan is gone). `roomPlaceWords(space)` = "Building · Floor 3 · Department" for the match's second line.
- **`RoomFinder.tsx`**: a search box (`.rfbox`, `aria-label`, no hover text) and a list of matches (`.rfhits` / `.rfhit`, 48 px tall for a finger); Enter goes to the first match, Escape or a tap elsewhere closes it, the box clears after a pick. More than 12 matches → "…and N more — type more of the number". A match with no shape says "not drawn on a floor plan — opens its details".
- **`goToRoom` in `MapsApp.tsx`**: switches building (and remembers it) and floor plan, sets `found` (the room's id). Unless a tool is in the middle of something (Departments / Merge / Split / Clone / Rename on Max Space; a schedule being edited on Max Schedules) the room is also SELECTED, so its panel opens (when Room details is on). With a tool on, the room only gets the pin — the finder never adds a room to a pick. A room with no shape opens the full editor instead.
- **The pin** (`MapCanvas` `marker.found`): a 📍 with the room's number above the room, a dashed yellow ring and a pulsing ring around its middle, drawn ON TOP of every room and label (`.mapmarker.found`, `pointer-events: none`), kept the same size at every zoom. `follow={found}` slides the room into sight without changing the zoom. It goes away on the next tap on a room. Rover's own marker (no `found`) still draws under the rooms as before. Respects `prefers-reduced-motion`.
- `.pro-filters` is now `position: relative; z-index: 30` so the match list sits over the map and the side panel.
- **Not done / known**: the 3D view gets the plain marker, not the pulsing one; nothing is logged in History (finding changes nothing); no "show on map" button on Room List rows (considered — offer it if Josh asks).

Tests: `roomFinder.test.ts` 6.

## 12bb. THE SPEED-UP — THE APP FROZE ONCE SCHEDULES WERE IN IT (2026-12-16)

Josh: *"Now that we have schedules in the system, the app is running so slow… It's bad. We can't operate like this."*

**STATUS: 1187 tests green (19 new, `speed.test.ts`); tsc clean; `build:classic` + `build` run; browser walks `finder-`, `days-`, `notes-`, `rounds-`, `retype-`, `hist-`, `list-`, `listmerge-`, `merge-`, `split-`, `panel-`, `where-`, `misc-`, `label-`, `box-`, `touch-`, `mech-` all passing with 0 page errors. (`preload-`, `drag-`, `rounds-late-`, `nc-walk` fail — IDENTICALLY on the released code before this change: they are old scratch scripts that predate later screens, not regressions.) NOT measured on Josh's live workspace or on an iPad — every number below is Chromium in the build container, on a MADE-UP workspace (14 floors, 4,368 rooms, 36 schedules with days picked, 1,016 scheduled rooms, 71 room types, floor pictures 9.5 MB).**

**Nothing a user sees or does changed. Every change is "the same answer, found faster" and is pinned by `speed.test.ts` against the plain walk it replaced.**

| Action (practice workspace) | Before | After |
|---|---|---|
| Open Max Schedules · Map | over 60 s (frozen 87 s) | about 1 s |
| Tap a room on the schedule map | 11–12.5 s | about 0.1 s |
| Go to the Schedules tab | froze 30 s+ (the next tap timed out) | about 0.5 s |
| Put a room on a schedule (Edit on map) | not reachable | about 0.2 s |
| Tap 5-day / 7-day on a card | not reachable | 0.3–0.4 s |
| Max Space · tap the next room (saves the first) | — | about 0.25 s |
| Room List · type in the search | — | about 0.3 s for a 3-letter word (was 0.6 s) |

**What was slow, and what was done (in order of size):**

1. **The room-type look-up (`rules.ts`)** — `typeIdFromLabel` / `typeIdFromLabelStrict` cleaned the label AND every room type's label and id with a regex on every call, and `gcBreakdown` / `hasGeneralClean` / several screens called it INSIDE `roomTypes.find(...)`, i.e. once per type. With the 71 approved types (§12ah) that was thousands of regex runs per room, and schedules ask for every room's minutes on every draw and every save. Now: `normKey` remembers a string's clean-up; `typeIndex(rules)` indexes a rulebook's types once (WeakMap on the `roomTypes` array) and is CHECKED on every use against the live list (same labels and ids in order), so a type renamed / added / removed IN PLACE is seen at once. New exports `roomTypeById(rules, id)` and `roomTypeOf(rules, label)` replace the `find` callers. `renamedTypeLabel` uses the same index. This one change took the tap from 12.5 s to under 1 s.
2. **`fmtNum`** — `toLocaleString` built a number formatter on every call (~700 ms of one tap). Now one cached `Intl.NumberFormat` per digit count. Same text (tested). Exported for the test only.
3. **One room by its id (`classicStore.ts` `spaceById` / `spaceIn`)** — schedules looked rooms up with `spaces.find` (thousands of rooms per look-up). Index per room LIST, checked on every hit (the room must still be at that place), re-made when the list's length changed; a miss falls back to the plain walk and re-indexes only if the room turns out to be there — so it answers as `find` does, mid-change too. Used in `addRoomsToSchedule`, `applyRoomPatch`, `setCoverage`, `scheduleMinutes`, `dayPlan.ts`, `scheduleDoc.ts`.
4. **Day plans are remembered (`dayPlan.ts` `planDays`)** — every card, legend and save worked each schedule's week out again. `planDays` is now a memo over `planDaysNow`: the key is a JSON of EVERYTHING the week is made from (the whole rulebook, the schedule, its rooms in order, its own non-space tasks). Anything that can change the answer changes the key. **The plan handed back is shared — read it, never change it** (no caller does).
5. **Saves no longer copy the floor pictures (`draftOf` / `sealDraft`, used by `commit` in MapsApp)** — `commit` JSON-cloned the whole workspace per tap, megabytes of plan pictures included. The draft copies rooms / schedules / non-space; `plans` is a lazy getter that copies only if the change reaches for it, and `sealDraft` turns it back into a plain property (the copy if one was made, else the original, shared). Merge / unmerge / split undo still take a full copy (rare, and they need the plans).
6. **The sync check (`workspaceStore.ts`)** — every 8 s `collectWorkspace` re-parsed and re-wrote all of `opsmatrix_v7` to strip the API key, and `storeHash` walked every character of every store, pictures included (~110 ms per tick here, more on an iPad). `stripKeyFromV7` now remembers its last answer (exact string match) and `storeHash` remembers the last 4 big stores. Unchanged store → no work.
7. **Start-up checks (MapsApp)** — the shift preload probed a copy of all of v7 (now only `v7.shifts`); the utility-closet check cloned every room before looking (now looks first, clones only if there is one to fix).
8. **Room List search (SpacesApp)** — the box shows each letter at once, the list follows through `useDeferredValue`, so fast typing redraws the 200 rows once per word instead of once per letter. `listKey`, the retype bar and the merge ticks all read the deferred text, so the count on a button always matches the rows shown.

**Rules for the next session**
- `typeIdFromLabel*` results are cached per rulebook array + cleaned label. If a new INPUT is ever added to that decision (something other than the types' ids and labels), the index check in `typeIndex` must cover it, or answers go stale.
- `planDays`' key must list every input of `planDaysNow`. Add an input there → add it to the key.
- Do not mutate what `planDays` returns. Do not hold on to `next.plans` from inside a `commit` mutator expecting it to be the screen's array — it is a copy the moment it is read.
- `classic.html` carries `rules.ts` — `build:classic` was run.

**Still slower than it should be / not done**
- Opening the Schedules tab with 36 cards is about 1.2 s — mostly the browser laying out and painting every card. `content-visibility: auto` on the cards was considered and NOT done (it clips anything that pokes out of a card; needs a careful look at the card's pop-ups).
- `saveClassic` still re-parses the stored v7 for the History diff on every save (~85 ms here). Left alone on purpose — it must read what the DEVICE holds, not what the screen thinks.
- Boot-time repairs (`repairPlaceNames`, `followRoomsOnDevice`, `healMissingPlans`) — 30–80 ms each, every page load.
- `typeIndex`'s per-use check is ~50 ms of a Schedules-tab open. A cheaper check would mean trusting that rules are never changed in place — not worth the risk.
- The perf harness (workspace generator, timing and profiling scripts) lived in the session scratchpad and is NOT in the repo. To redo it: generate a workspace with thousands of rooms and dozens of schedules with days picked, seed it through `window.__opsmatrixStorage` (big stores are in IndexedDB — `public/storage-room.js`), and time taps against `vite preview`.

Tests: `speed.test.ts` 19.

## 12bc. 🏛 DEPT OUTLINES NO LONGER FREEZE THE MAP (2026-12-16, same day as §12bb)

Minutes before §12bb went live Josh sent a photo: Chrome's **"This page isn't responding — OpsMatrix — Max Schedules"** over the schedule map, with **Rooms show → Room type** and **🏛 Dept outlines** in view. (By the photo's clock it was taken about half an hour BEFORE §12bb deployed, so the room-type look-up was still the main cause — but timing that exact set-up turned up a second, separate freeze.)

**STATUS: 1196 tests green (9 new, `departments.fast.test.ts`); tsc clean; `build` run (no `build:classic` needed — nothing under `src/bridge`, `rules.ts` or `scripts/fusion-*` changed); browser walks `box-`, `finder-`, `days-`, `rounds-`, `list-`, `listmerge-`, `merge-`, `split-`, `where-` all passing, 0 page errors; outlines looked at in a screenshot. NOT seen on the live workspace.**

**What was slow** (`departments.ts`, called from the `deptBorders` memo in MapsApp):
- `departmentBorders` filled, dilated (r passes), eroded (r passes), labelled and scanned a WHOLE-FLOOR 1440-wide grid once PER DEPARTMENT. Thirty departments on a floor = about 2.8 s here.
- The memo depended on `spaces` / `data`, which are new objects after every save — so with Dept outlines on (and in Max Space's department view), EVERY tap that saved redrew every border: putting a room on a schedule took 1.0–1.3 s on the simple practice floor, and switching floors 1.2 s. Real floors have more departments and far more complicated shapes.

**What was done — the lines drawn are identical, to the point:**
1. **A window per department.** Each department is worked out in a sub-grid just big enough for its own rooms plus r + 1 empty cells (`fillPolyInto` writes the same cells `fillPoly` would, offset). The window's edge is either the floor's own edge or empty ground, so the erosion's "the edge counts as empty" rule is unchanged.
2. **`closeGaps`** — dilate-then-erode in four distance sweeps instead of 2r full passes (r rounds of 4-neighbour growth = "within r steps", exactly). Tested cell-for-cell against `erode(dilate())` on random grids.
3. **`componentsWithStarts`** — the labelling remembers each component's first cell instead of scanning the whole grid again per component; no per-cell array.
4. **`outlineRuns`** skips a border whose bounding box is further than the tolerance from the sample point (it could not have matched).
5. **`departmentOutlineRunsKept(key, …)`** — remembered per screen + floor plan (24 kept), keyed by everything the borders are made from: plan size, colors, each room's department and points. A save that changes none of those costs nothing; going back to a floor already seen costs nothing.

| With Dept outlines on (practice floor, 6 departments) | Before | After |
|---|---|---|
| Put a room on a schedule | 1.0–1.3 s | about 0.2 s |
| Switch floor | 1.2–1.3 s | about 0.4 s |
| Turn outlines on | 1.6 s | about 0.5 s |
| The calculation alone, 30 departments on a floor | 2.1–2.9 s | 0.09–0.18 s |

**Checked two ways:** `departments.fast.test.ts` keeps the old whole-floor `departmentBorders` word for word as the yardstick and compares on random floors (clustered and scattered departments, rooms hanging off every edge, a department around another, a sliver thinner than a cell). And once, by hand: the released `departments.ts` (from git) against the new one through `departmentOutlineRuns` on 16 whole practice floors — 16 of 16 identical JSON.

**Rules for the next session:** `dilate`, `erode`, `components` are no longer used by the app (only by tests) — they are the yardstick; do not delete them. A new input to the borders (anything beyond plan size, colors, department, points) must go into `departmentOutlineRunsKept`'s key.

**Not done:** the first draw of a floor with many SCATTERED departments is still a few hundred ms (their windows are the whole floor; the shared-wall step measures every border against the others).

Tests: `departments.fast.test.ts` 9.

## 12bd. THE APP STAYS WHERE YOU WERE — NO RESTARTS FROM OTHER PEOPLE, AND A RESTART LOSES NOTHING (2026-12-16)

Josh: *"every time other people are updating… somebody will be working on something and then the app just randomly refreshes or reloads and it takes them out of what they were doing… it'd be nice if no matter what, a refresh or reload doesn't affect where the person was. It's just super jarring."*

**STATUS: 1214 tests green (18 new, `place.test.ts`); tsc clean; `build:classic` + `build` run (`scripts/fusion-ui.js` changed); new browser walk `stay-walk.mjs` (scratch) ALL PASSED against the PRODUCTION build (`vite preview`) — 25 checks of another device's changes arriving, 20 of the page starting over; the older walks (`finder-`, `days-`, `notes-`, `rounds-`, `retype-`, `hist-`, `list-`, `listmerge-`, `merge-`, `split-`, `panel-`, `where-`, `misc-`, `label-`, `box-`, `touch-`, `mech-`) all pass. NOT seen with two real signed-in tablets, NOT seen on an iPad (the "tablet put the app away" case is stood in for by a new tab).**

### What was making the page restart

1. **Another device changed a store the hub could not re-read in place.** `syncEngine` writes the other device's changes into this device, then asks the page (`onApplied` → `WORKSPACE_APPLIED_EVENT`); a page that does not answer is reloaded. MapsApp answered only for rooms, plans, the rulebook and the demo stamp (`LIVE_STORES`). A partner **adding a duty to a schedule** (`opsmatrix_fusion_nonspace`), building a **floor-care schedule**, a **route**, or shipping a **floor plan** from the Calibration Editor reloaded the other tablet — every time.
2. **On classic pages** (Max Team, Admin Settings — the only two in the schedules edition) every arriving change reloads (classic holds the whole workspace in memory and cannot re-read it; the archive is read-only). After the reload the schedules edition had no page to go to and **threw the person to Max Schedules**.
3. **Any restart at all lost the person's place**: the floor went back to the first, the map to fitted, the open room closed, a schedule being edited on the map dropped out of editing, filters / search / sort / scroll reset, and edits typed in Max Space's room panel and not yet saved were gone. An iPad home-screen app that iOS puts away and reopens restarts exactly like this — to the person it is "the app randomly refreshed".

### What was done

**A. Nothing another device does restarts the hub** — `syncEvents.ts`: `LIVE_STORES` is now EVERY store in `WORKSPACE_KEYS` (a test fails if a store is ever added to one and not the other); `DATA_STORES` = the ones `loadClassic()` reads (now including the duties). MapsApp re-reads data / rules as before. The screens that keep their OWN copy of a store re-read it themselves through **`useStoreArrived(keys, read)`** (`usePlace.ts`): `FloorCareApp` (`store`), `SanitationApp` and `PolicingApp` (`store`), `CalibrationEditorHome` (`sets`). In each, the thing being BUILT (`editing`, `route`, an open PlanStudio) is separate state and is not touched. Aliases are read on use — nothing to refresh.

**B. A page that starts over comes back to the same place** — `place.ts` (no React) + `usePlace.ts`:
- One small bag of named values, written ≤250 ms after a change and at once on `pagehide` / hidden: **sessionStorage** `opsmatrix_place` (this tab — a reload) and a mirror in **localStorage** `opsmatrix_place_last` (the device — a launch that starts with nothing). Never synced; `placeClear()` on sign-out and in `sweepDevice`.
- `placeStart()` runs in `mapsMain.tsx` before anything reads the address: a FRESH launch (no session bag) with NO hash goes to the device's last `@page` if it is under 12 h old (`PLACE_FRESH_MS`). An address with a hash always wins; a tab that already has a bag is never redirected.
- `usePlace(key, initial, ok?, nothing?)` = `useState` that is remembered. Used for: MapsApp `room` (roomSel), `schedOnMap` (schedSel — 🗺 Edit on map), `mapFilters`, `floor` (planId), `deptOutline`, `printing` (printId); RoomsScheduleTab's search + 3 filters; RoomListView `listFilters` / `listSearch` / `listSortBy` / `listSortDir` / `listShowing`; SpaceExplorerView `explorerPath` / `explorerSearch`; **SpaceSidebar's unsaved edits** `roomDraft:<room id>` (forgotten on Save and on close — closing still saves, as before).
- `usePlaceScroll(ref, ".pro-list", navToken)` in MapsApp: every long page's scroll position, per page.
- `MapCanvas`: each floor's zoom + position under `view:<mode>:<plan id>` while it is the person's own (`userDrove`); `keptView()` drops it if the plan was re-shipped at another size and re-centres if the canvas changed shape (tablet turned). **⤢ Fit plan forgets it.** `loadMapBuilding` falls back to the place bag (the building used to be sessionStorage only).
- The Room List's "start at the top again" effect no longer fires for the list the page opened with (it wiped the remembered `listShowing`).

**C. Classic comes back to itself** — `scripts/fusion-ui.js` boot: when the page load is a RELOAD (`performance` navigation type) and no page was asked for, the nav trail's last `classic:<Page>` is put in `fusion-goto-page`, so Max Team / Admin Settings reopen instead of the Dashboard (full product) or a redirect to Max Schedules (schedules edition).

### Behaviour that changed on purpose (know these)
- **A reload is no longer a reset.** The open room, filters, zoom and "✏ Editing" bar come back. (`AGENT_GUIDE.md` 3.5a + 17.1 say how to get a clean state.) Scratch walks that reloaded to reset the map needed a **⤢ Fit** (`box-walk.mjs` was updated).
- **Zoom is kept per floor** across floor switches and page visits, not only across reloads (the canvas remounts on every tab switch — it used to re-fit each time).
- Under React StrictMode (the DEV server only) a restored room draft is saved at once by the panel's "save on unmount" (StrictMode unmounts every component once). Production does not do this — **run `stay-walk.mjs` against `vite preview`, not the dev server.**

### Not done / known
- Not remembered: a tool that was on (Departments, Merge, Split, Clone, Rename), **Rover Mode** (the mic needs a tap to start), a half-built floor-care schedule / route, Scope's unsaved draft, a new-schedule form, the room editor pop-up, the 3D camera.
- Classic pages still RELOAD when another device's change arrives (they come back to the same page, but anything typed there and not saved is lost). Only fixable by moving those pages into the hub.
- Scope open on one device while the other changes the rulebook: the page shows its own draft (unchanged behaviour) and saving it would overwrite the other's Scope change.
- Other ways a page can still leave the person: `CloudGate` drops to its own screens if the server says the sign-in needs two-step again or the profile cannot be read AND the device has no remembered identity.

Tests: `place.test.ts` 18.

## 12be. FIXTURE TIME — 3 MINUTES A FIXTURE IN A RESTROOM, 1 MINUTE ANYWHERE ELSE (2026-12-16)

Josh (after asking "So the fixtures currently do not calculate a time?" — they did not): *"We are going to add 3 minutes per fixture for rest room but have it only add 1 minute if it's assigned to any other room type."*

**STATUS: 1231 tests green (17 new, `fixtures.test.ts`; 5 older expectations in `exportData.test.ts` / `studioSets.test.ts` raised by their rooms' fixture minutes); tsc clean; `build:classic` + `build` run (`rules.ts` changed); new browser walk `fixture-walk.mjs` (scratch) ALL PASSED on the dev build — 23 checks: the room panel's "Why N min" line and total, saved minutes, Scope's per-type number, change / back to the standard / empty; older walks `days-`, `list-`, `panel-`, `rounds-`, `retype-`, `merge-`, `split-`, `where-` pass. NOT seen on the live workspace or an iPad.**

### What it does
- **A room's minutes now include `fixtureCount × its room type's minutes per fixture`** — its own line, "Fixtures — 4 × 3 min each", on top of the General Clean. Before this the count was stored, shown, cloned, merged and exported but nothing in the sum read it.
- **The standard: 3 on a restroom type, 1 on every other.** A restroom type is the built-ins `restroom`, `patient-room-restroom`, `shower-room` (by id — a renamed one still is) plus any type whose NAME says rest room / bathroom / washroom / toilet / lavatory / shower (`isRestroomType`). **Shower Room at 3 was my call** (it is cleaned at the ISSA restroom rate) — Josh only said "rest room"; told him, it is one box in Scope to change.
- **Per room type, editable in Scope** → Room types → each card's new **Fixtures** row: "+ [N] min for each fixture in the room", a note saying whether N is the standard or was changed, **Back to the standard** when it was. Empty box = 0 = fixtures add nothing for that type. Admin-only like the formula; saved with the card (**Save <type>**) like everything else on it.

### How it is built (`src/pro/rules.ts`)
- `RoomTypeRule.fixtureMin?: number` — ABSENT means "the standard for this type" (worked out on every read by `fixtureMinFor` → `fixtureMinStandard`), so saved and synced rulebooks needed NO migration and a type added later is right from the start. A stored number (0 included) is the account's own.
- `fixtureCountOf(space)` — whole number, 0 for blank / negative / nonsense. `fixtureLine(rules, space)` → the `MinuteLine` or null.
- `computeMinutes` pushes that line when `includeBase` is true — i.e. it rides with the room's clean: the PRIMARY schedule gets it, a schedule that only took a task does not, a round visit (`includeBase: false`) does not, and on a 5-day/7-day plan it falls on the days the General Clean is done. It is added **whatever the type's formula**, including a type with NO General Clean (`method: "none"`) and an account with the formula switched off — "any other room type" is every other room type; set the type to 0 in Scope to stop it.
- It is NOT part of `gcBreakdown`: the General Clean's whole, baseline and steps' shares are exactly what they were (pinned by a test), so switching a step off still takes off the same share.
- `SpaceLike.fixtureCount` added. Everything else already goes through `computeMinutes` — stored `estimatedCleaningMinutes` (`syncSpaceMinutes`), `coverageMinutes`, `scheduleMinutes`, `planDays`, `scheduleDoc`, `weeklyMinutes` (× the type's visits a week), `roomTypeCheck.roomMinutes` (counted as cleaning, not floor care), the Excel "Task Minutes" sheet (a "Fixtures" row per room that has any), classic's `F.computeMinutes`.
- **Existing rooms are re-priced by themselves**: MapsApp's start-up "rooms brought up to date with Scope" check sees their stored minutes are stale and re-syncs them — one History entry, once per workspace, on the first device that opens the new build. Schedules' totals are worked out live, so they rise at the same moment.
- `MapsApp.tsx`: the Scope row (`.gcrow.gcfixture`); the room panel's old "fixtures don't add time yet" note is gone (the line is in "Why N min" now, live as the count is picked, before Save).

### Known, and told to Josh
- **Every room with a fixture count gained time; every schedule holding such rooms grew** — schedules that were full may now be over their hours.
- **Guessed counts now cost time**: the old classic imports (`src/bridge/fusionEntry.ts` `guessType` — magicplan scan; `aiPlanImport.ts` — AI plan read) GUESS a fixture count from the room's name (Restroom 2; Patient / Exam / Isolation / OR / ER 1). Rooms from those imports that nobody walked carry that guess. Plan Studio, the Excel room list and the CAD import do not guess (0 or the sheet's own number).
- Not printed on the schedule sheet as a task (the sheet lists tasks to do; fixtures are part of the clean) — only the minutes change. `DocRow.generalClean` (unrendered) still words the General Clean alone.
- A device still on the OLD build that opens the workspace would re-price rooms without fixtures (its own start-up check) until it loads the new build; pages are network-first, so that is one page load.

Tests: `fixtures.test.ts` 17.

## 12bf. ELEVATOR LOBBIES — BROKEN OUT LIKE CORRIDORS (2026-12-16, same day as §12be)

Josh: *"Elevator lobbies should be broken out like corridors — no vacuuming or floor stuff should be assigned to a general cleaner; that's broken out in the floor care engine to schedule floor duties."*

**STATUS: 1246 tests green (15 new, `elevatorLobby.test.ts`; 5 older expectations updated — `notCleaned.test.ts`, `preload.test.ts` ×2, `rules.floor.test.ts` ×2); tsc clean; `build:classic` + `build` run (`rules.ts` changed); new browser walk `lobby-walk.mjs` (scratch) ALL PASSED on the dev build — 21 checks on a workspace seeded as it stood BEFORE the change (rulebook without the type, elevator lobbies filed under Lobby, one on a schedule): rulebook stamped, rooms retyped, schedule kept, room panel, Scope card, History line, Max Floor Care, second open changes nothing; older walks `fixture-`, `days-`, `list-`, `panel-`, `rounds-`, `retype-`, `split-`, `where-`, `mech-` pass. NOT seen on the live workspace — I cannot see how Josh's elevator lobbies are typed there (see "What I assumed").**

### What "broken out like corridors" means in this app
A Corridor's floor is the floor crew's: the floor-tied General Clean steps (Mopping on hard floors, Vacuuming on carpet — `TaskRule.autoForFloor`) SKIP the type (`floorSkipTypes`), and the type comes with floor-care tasks (`autoFor` on `floorCare` tasks: Machine Scrubbing, Dust Mopping) that only Max Floor Care schedules (`fcEligible`). Elevator lobbies now get exactly that.

### What was built
- **New built-in room type "Elevator Lobby"** (`ELEVATOR_LOBBY_ID = "elevator-lobby"`, ISSA lobbies & corridors, 7x / week). In `defaultRules` it is in `FLOOR_TASK_DEFAULTS` skip lists and in the stock `autoFor` of `auto-scrub` / `dust-mop`. It is NOT in Josh's approved workbook list (`APPROVED_ROOM_TYPES` is pinned to the workbook by a test) — `approvedTypes.ts` `PLACED` puts it in the **Circulation** group right after Lobby in every picker and in Scope.
- **A saved rulebook is brought up ONCE** — `breakOutElevatorLobbies(rules, fresh)`, run at the end of `loadRules`, stamped `Rules.elevatorLobbies = ELEV_LOBBY_STAMP` (`"2026-12-16"`); after the stamp the type is the account's to change in Scope and nothing is re-applied:
  - the account's Elevator Lobby type = the built-in, OR a type it made itself under that name (`elevatorLobbyType` — `loadRules` then does NOT add the built-in, so there is never a second one);
  - every floor-tied non-floor-care task skips the type and is removed from its automatic extras; a floor step whose floor rule the account cleared is taken out of the type's own General Clean list;
  - every floor-care task a **Corridor** comes with in THAT rulebook comes with the type too (its "how often" copied); no Corridor type → the stock pair;
  - a type the account never had (`fresh`) starts as a COPY OF ITS CORRIDOR as it stands: formula, General Clean list, how often, minutes per fixture, and the corridor's other automatic extras. A type the account already made keeps its formula and extras — only its floor work moves.
- **Rooms already typed Elevator Lobby** that were still on the old rulebook's automatic tasks follow it (`refreshAutoTasks(spaces, loadRules({ beforeElevatorLobbies: true }), rules)` in MapsApp's start-up effect, then `refreshScheduleCoverage`); a hand-changed task list is left alone. `MapsApp` also `saveRules` the stamped rulebook there (same place the 2026-12-08 preload is saved).
- **Rooms typed Lobby and NAMED like an elevator lobby become Elevator Lobby, once per room** — `classicStore.retypeElevatorLobbies` / `elevatorLobbyDue`, marked `typeFix = ELEV_LOBBY_FIX` (same pattern as the utility closets, §12ap; History's undo never takes a `…Fix` stamp back). Name test `isElevatorLobbyName` (in `systemsNames.ts`, re-exported by `rules.ts`): " ELEV / ELEVATOR(S) " directly followed by " LOBBY / LOBBIES / LBY " — "LOBBY ELEVATOR 3" and "ELEV MACH RM" are not. The name is the room's name, else its import's name, else its number. Runs when the app opens and when the other device's rooms arrive; Admin and Scheduler only. `applyRoomType` gives the room the type's tasks; the cleaning schedule that had the room keeps its clean.
- **Imports from now on**: `cadUsageToScopeLabel` ("ELEV. LOBBY" → Elevator Lobby, was Lobby) and `roomListImport` `TYPE_RULES` (falls back to Lobby where the account deleted the type).
- **Max Policing** still offers them (`routes.ts` `isPoliceable` — the built-in id, or the account's own type).
- **Scope's room type card** now shows a floor step the type is skipped for as crossed out, with "Mopping and Vacuuming — not done by the cleaner here: this type's floors are Max Floor Care's" — before, a Corridor's card showed ✓ Mopping ✓ Vacuuming although neither was ever done there. Applies to Corridor and Hallway too.

### What I assumed (could not see the live workspace) — told to Josh
- That his elevator lobbies are rooms typed **Lobby** with "elevator lobby" in the name (what the CAD import did), or a type of his own called "Elevator Lobby". Both are handled. **Elevator lobbies typed something else, or named without the word (e.g. just "LOBBY" or "3E LOBBY"), are NOT changed** — he picks **Elevator Lobby** for those (Room List → ⇄ Change room type does many at once).
- A plain **Lobby** stays the cleaner's floor. He said "elevator lobbies"; if main lobbies should be broken out too it is the same two settings in Scope.
- On carpet an Elevator Lobby gets Machine Scrubbing + Dust Mopping automatically, exactly as a carpeted Corridor does today (Max Floor Care then offers Machine Carpet Cleaning and hides the wet tasks it does not apply — `fcTasksForSpace`). Pre-existing corridor behaviour, not changed.
- `estimatedCleaningMinutes` on such a room includes its floor-care minutes (as on a corridor); the cleaner's share is `roomMinutes().cleaning` and what a cleaning schedule counts.
- A device still on the OLD build drops the unknown `elevatorLobbies` stamp if it saves Scope; the new build would then re-apply the change once more. One page load fixes it.

Tests: `elevatorLobby.test.ts` 15.

## 12bg. THE SCHEDULES TAB — A SHORT LIST WITH A FILTER, AND 32 SCHEDULE COLORS (2026-12-17)

Josh: *"I need a way to view the schedules tab in Max Schedules better. It's a little cumbersome because I have to look at all these schedules at once and I have to scroll for like ever. I'd like a filter option too. Also with the colors, I feel like we need way more color options for schedules and the differentiation of schedules."*

**STATUS: 1270 tests green (24 new: `schedColors.test.ts` 11, `schedList.test.ts` 12, `mapLabel.test.ts` +1); tsc clean; `build` run (no bridge / rules change, `build:classic` run anyway — no diff); new browser walk `sched-walk.mjs` (scratch) ALL PASSED on the dev build with the 36-schedule / 4,368-room test workspace (rows, open / close, every filter but Building, search by schedule and by room, sort, Open all / Close all, remembered after a reload, the color picker, "Give each its own color", the map's Schedule label, no `title` attributes on the new parts, no page errors); older walks `days-`, `notes-`, `rounds-`, `finder-`, `hist-`, `misc-`, `panel-`, `list-` pass (the first four now press "Open all" first — they were written for cards that were always open). NOT seen on the live workspace or an iPad. The Building picker was not walked in the browser (the test workspace has one building) — it is covered by the unit tests only.**

### What was wrong
The Schedules tab drew EVERY schedule as a full card — days, breaks, note, every room with its tasks — one under the other; 36 schedules was tens of thousands of pixels of scrolling, with no way to narrow it. And schedule colors came from a list of 8 that went round and round: schedules 101 and 109 were the same green.

### What was built
- **Each schedule is a short row** (`.schedcard` > `.schedhead`, about 56 px): color dot, `101 · name`, a small line "shift · worker · N rooms · where its rooms are" (`SchedInfo.where`, e.g. "Tower · 2, 3"), minutes of the minutes it has, the hours bar, hours, ▸. **Tapping the row opens it** (▾) to exactly what the card always held — action buttons (Print / exports / Edit on map / ✕), days, breaks, client row, note, rooms, rounds. Open rows are remembered (`usePlace("schedOpen")`). A schedule listed alone (the only one, or the only one a search left) is shown open. **Open all** / **Close all** on the bar.
- **The bar** (`.schedfilter`, sticky): **Find a schedule** (its number, name, shift, worker, note — or a ROOM it holds, by number or name; a row found by a room says which: "has 1301 ROOM"), **Shift**, **Building**, **Floor**, **Kind** (cleaning / Floor Care / Sanitation / Policing / Projects), **Show** (All · Over their hours · With time left · No rooms yet · No worker yet), **Sort by** (Schedule number · Name, A to Z · Fullest first · Lightest first · Most rooms first). A picker is only drawn when there is more than one thing to pick. "Showing 12 of 36" + **Clear filters**. The filter is remembered (`usePlace("schedFilter")`); a remembered choice that no longer exists (a shift renamed) is dropped rather than leaving an empty list. Typing is deferred (`useDeferredValue`) so a big list does not stutter.
- **`schedList.ts`** (pure): `schedInfo(data, rules, s)` (members, buildings, floors, `where`, fullest day's minutes, target, `over`, search words), `matchesSchedFilter`, `roomsMatching`, `listSchedules` (stable sorts; "fullness" = minutes ÷ minutes it has), `schedFilterChoices`, `filterOn`, `scheduleKind`.
- **Colors — `schedColors.ts`** (pure): `SCHED_COLORS` is now **32** (the old eight first, in their old order, so nothing existing changes; the other 24 picked farthest-apart in OKLab, bright on purpose because rooms are drawn see-through on a dark map). `nextScheduleColor(used)` — a new schedule takes the first palette color nobody has; past 32, the bright generated color farthest from every color in use and from the map's greys (60 schedules → 60 colors, tested). `classicStore.createSchedule` uses it (it used `SCHED_COLORS[n % 8]`). `sharedColorSchedules` / `spreadScheduleColors` — the first holder of a color keeps it, each later one gets a new one.
- **The color picker** (`SchedColorPicker`, replaces the 8-dot popover; opens under the row from the color dot, and from a **Color** button on the new-schedule bar and in the map's "Make a new schedule" form): the 32 swatches (a ● on the ones another schedule already has), **Any other color** (the device's own color picker + "Use this color"), no hover titles.
- **"🎨 N schedules have the same color as another schedule. — Give each its own color"** above the list whenever colors are shared (every existing workspace with more than 8 schedules). It asks first; only colors change; schedules whose color is theirs alone keep it; one History line ("Schedules that shared a color given a color of their own"), so an admin can undo it. It is NOT done automatically — people have learned their colors.
- **Map → Rooms show → Schedule** (`mapLabel.ts` `RoomLabelMode` + `"schedule"`): each room reads the number and name of the schedule that has it ("124 Practice 24"; "—" for none; the primary schedule where a room is on two) — the answer to "differentiation" that does not depend on telling 36 colors apart. Labels only draw once the map is zoomed in far enough, as for the other modes.
- The row's old hover tooltip ("480 min shift − 60 min breaks…") is now a plain line inside the opened card (`.schedcap`); the `title=` attributes on the card's buttons are gone (hard rule 3). Older `title=` attributes elsewhere in `MapsApp.tsx` were NOT swept.

### What I chose without being told — told to Josh
- Rows start CLOSED (that is the point), and a tap anywhere on the row opens it. Existing colors are not changed until "Give each its own color" is pressed.
- 32 fixed colors rather than more: past about 30, colors on a see-through map stop being tellable apart whatever they are — hence the Schedule label and the Schedule filter on the map.

Tests: `schedColors.test.ts` 11, `schedList.test.ts` 12, `mapLabel.test.ts` 9.

## 12bh. A SCHEDULE'S HOURS ARE THE PAID CLOCK (2026-12-17, same day as §12bg)

Josh's browser agent, reading schedule 104: *"The red 8.3 hours takes the heaviest day (Tuesday, 446 min) and adds the 30 min lunch and the 20 min break on top, which comes to about 496 min. The day limit of 460 already allows for breaks, so the header counts them twice and shows red even though no day is over."* Josh: *"I just want the totals to match actual hours for the schedule… that's eight hours of work, they add the half an hour for lunch… the paid break can be included in the calculations because that's paid."*

**STATUS: 1275 tests green (5 new in `schedList.test.ts`); tsc clean; `build` run; browser walk `hours-walk.mjs` (scratch) ALL PASSED on the dev build (36-schedule test workspace, shift 510 min, 30 unpaid + 20 paid): every row's hours = (rooms + 20) ÷ 60 "of 8h"; 437m → 7.6h green, 461m → red, 606m → red; no row red that fits; `sched-walk.mjs` still passes. NOT seen on the live workspace.**

- **The bug**: the row's `HoursBar` was given `rooms + paid breaks + UNPAID breaks` and judged against a fixed 8 hours (red past 8.1) — a leftover from 2026-10-12, when an unpaid break was added on to the day; since 2026-11-02 every break comes out of the shift's own hours (§10). "446m of 460m" beside it was right all along.
- **Now** (`schedList.ts`): `paidClock(workMinutes, cap)` → `{ minutes: work + cap.paidBreakMinutes, of: cap.paidMinutes }`; `hoursTone(minutes, of?)` → `over` only when `minutes > of` (the same moment `Xm of Ym` goes red), `full` within the last 30 minutes, else `filling`. `HoursBar` (`FloorCareApp.tsx`) takes an optional `of` and then reads **"7.8h of 8h"**; without `of` (Floor Care, Sanitation, Policing) it is the plain 8-hour bar exactly as before. Used on the Schedules tab row and on the map's "✏ Editing" bar (for a schedule with no days picked).
- The opened card's line now ends "…= 460 min for rooms. The hours on the row are the paid time: rooms + 20 min of paid breaks, out of 8 paid hours — unpaid breaks are not counted."
- Not changed: the day bars (`DayBars`, rooms against the minutes for rooms), the printed sheet, the client export, Floor Care / Sanitation / Policing bars (not checked for the same leftover — they do not use `scheduleCapacity`).

## 12bi. A SCHEDULE IS CALLED BY ITS NAME ONLY (2026-12-17, same day as §12bg–bh)

Josh: *"For the schedule numbering, I don't want a number to show up for the order I was creating. I just want one schedule number, and that's whatever you name it. So the only thing that should pop up is the schedule name when I look at the list of schedules — the two numbers are confusing."* (He names schedules with his own numbers; the app put its own 101, 102… in front, so a row read "101 · 104".)

**STATUS: 1278 tests green (3 new in `schedList.test.ts`; 7 History expectations updated in `history.test.ts`, `splitRoom.test.ts`); tsc clean; `build` run; browser walk `name-walk.mjs` (scratch) ALL PASSED on the dev build (36 schedules named 201…236 + one worded name): rows, search, sort picker, print preview heading + sheet corner + footer, map legend, map Schedule filter, Rooms show → Schedule; a 55-letter name wraps inside the printed sheet's corner. NOT seen on the live workspace.**

- **`classicStore.schedName(s)`** — the name as typed; only a schedule with NO name falls back to "Schedule 107". Used everywhere a schedule is shown: Schedules tab rows, the map's legend / Schedule filter / "✏ Editing" bar / room panel / "Rooms show → Schedule" label, the Rooms tab, Unassigned Tasks, the day-change confirms (`ScheduleDays.tsx`), the print preview and the printed sheet (`PrintSchedule.tsx`: corner, footers — was "Schedule #101"), the PDF and client-export file names, the client-template `scheduleName`, and History's lines (`history.scheduleLabel`: "Schedule East — 1 room put on"; lines already in the log keep their old words).
- **`num` is still assigned and stored** (`createSchedule`), because the Excel exports join their sheets by it — **the "Schedule #" columns in the data workbook and in the client schedule export still carry it** (told to Josh; his call whether those go too). Classic's own screens and Ask Max (`scripts/fusion-ui.js`, the read-only archive) still say the number.
- **Search** no longer looks through the hidden number; a schedule found by its OWN words is listed before one found by a room it holds (`listSchedules` — type "205": schedule 205 first, then whoever cleans room 1205). **Sort by** "Schedule number" is now "Order they were made" (same order, still the default).
- Two schedules with the same name now look the same in a picker (the number used to tell them apart) — their colors still differ.

## 12bj. THE CLIENT'S OWN VALUES + THE WEEK IN THE EXPORTS (2026-12-17, same day as §12bg–bi)

Josh: the client's project person (their digitization side) sent a workbook — *"values we would like to keep consistent across both systems to make the import process easier"*: campus names, buildings, lookup values (area type, room occupancy type, task priority, area cleaning priority, floor type, curtain type, curtain material) and tasks (task activities). Josh: schedules *"moved to a seven-day week model or a five-day week model… that needs to reflect in the spreadsheet and how that would work for them to ingest it"*; *"he wants these values to be in there"*; *"the values we had before, I still wanna keep"*; he wants to send an example the same day.

**STATUS: 1299 tests green (20 new in `clientValues.test.ts`, 2 new + several re-pointed in `exportData.test.ts`); tsc clean; `build` run (no bridge / rules change); browser walk `client-walk.mjs` (scratch) ALL PASSED on the demo workspace with the client's real workbook loaded through the page (section shows, the file loads, picks survive a reload, no `title=`, both exports download and were read back). NOT run on Josh's live schedules. THE CLIENT'S WORKBOOK IS CLIENT DATA — it is not in the repo and must never be (the repo is public); the tests use a made-up list.**

- **THE DAILY LIST (later the same day — this is the shape the client gets).** Josh, after seeing the Y / N columns: *"instead of the five-day / seven-day check mark, I think they're looking for something that's like the daily list, because sometimes there may be a few rooms that are different from Monday to Tuesday… a list of a whole five days of cleaning tasks and rooms, or seven days' worth, all on the spreadsheet… I don't know how else we describe that office A is on Monday only and office B is on Tuesday only."* So:
  - **The per-schedule ⬇ Client schedule export** (`clientScheduleRows`) is now ONE ROW FOR EVERY ROOM ON EVERY DAY IT IS CLEANED: a **Day** column in front ("Monday"), Monday's whole list in cleaning order, then Tuesday's… Each day's rows come from `buildScheduleDoc(…, { day })`, so they hold only that day's rooms and tasks (a once-a-week task is among the room's tasks on its one day). After Day come the 17 columns the sheet always had (same order), then the client's columns. The Mon…Sun Y / N columns that were on this sheet for a few hours are gone — the Day column says it.
  - **The Schedules export** gains a FIRST sheet, **Daily List** (`DAILY_LIST_HEADERS` = Day + the Room Stops columns without the two day-words columns, then the client's room columns, `activities`, `task_priority`): every schedule, a day at a time, with that day's start / end times and minutes. The five older sheets follow, unchanged, still with their Mon…Sun Y / N columns (`ExportApp` now finds "Room Stops" by name, not by position).
  - **A schedule with no days picked** is written once, its Day blank (`listDays`). A floor-care / route schedule (the same every day) is written once for each day it runs.
  - Measured on the practice workspace (36 schedules, ~1,000 stops, all 7-day): the whole workbook builds in ~0.4 s, 5,213 daily rows.
- **Rule followed: no value that was exported before was dropped or changed.** The per-schedule sheet's old columns moved one to the right (Day is in front); in the workbook every older sheet is as it was, with new columns to the RIGHT.
- **The week, for a machine** (`exportData.DAY_HEADERS` = Mon…Sun, `dayCells`): seven columns, **Y / N**, on every row that has days — the Schedules sheet (the days the schedule runs, plus a **Week** column in words: "5-day", "7-day"…), Room Stops (the days that stop is made), Task Minutes (the days that task is done in that room) and the per-schedule client export. **All seven blank = the schedule's days were never picked** (not "never"). The old `Days` / `Not Every Day` word columns stay. A task's own days are used only when the schedule was GIVEN that task in the room (`given = r.round ? r.taskIds : now`); General Clean's step lines follow the visit's days (`planDays().daysOf(room, stepId)` is empty for a step).
- **`src/pro/clientValues.ts`** (pure, 20 tests): `parseClientValues(sheets, fileName)` finds the sheets by NAME (activities / campus / building / lookups), no header assumptions; stored at `data.v7.settings.clientValues` (`loadClientValues` / `writeClientValues`, so it syncs like any setting); `carryPicks` keeps Josh's picks when a newer list is loaded. `clientResolver(data)` answers, each with HOW it was matched (`picked` · `name` · `guess` · `other` · `none`): `campus` (one pick for the workspace), `building(ours)` (pick → code → name, else blank), `areaType(roomTypeLabel)` (pick → same name → the list's "other"), `floorType`, `areaPriority` (1 → High, 2 → Medium, 3 → Low, by the list's titles), `occupancy` (Private / Semi-Private / Ward from the room type, else blank), `activity(taskName, roomTypeLabel?)`, `taskPriority` (pick → "Normal" → "Medium"). **No client vocabulary is hard-coded**: tasks are matched by name, then by plain search words (`TASK_SEARCH`: "mop" → an activity with those words). General Clean (with Fixtures and the room minimum) is ONE activity, and a different one in a restroom and in a stairwell (`taskKey`, `GC_RESTROOM`, `GC_STAIR`).
- **Columns added when a list is loaded** — Room Stops and the client export: `campus, building, building_code, area_type, area_type_title, room_occupancy_type, area_cleaning_priority, floor_type` (`CLIENT_ROOM_HEADERS`); the client export also `activities` (the room clean first, then each task's activity, joined with " + ") and `task_priority`; Task Minutes: `activity`, `task_priority`; Schedule Tasks: `activity`; Schedules: `campus`. `area_type` is the list's VALUE (machine word) with its TITLE beside it. A last sheet, **Client Values**, lists every match (What · In OpsMatrix · Sent As · How It Was Matched) so the client can check it.
- **UI** (`ExportApp.tsx` `ClientValuesSection`, above Schedule templates; styles `.cv*` in `pro.css`): **⬆ Load the client's value list** (xlsx / xls / csv) · **✕ Take the list off** · a Campus picker · folding groups **Buildings · Floor types · Room types · Tasks → the client's activities**, each headed "N of M to check" (amber) or "all N matched" (green) · a Task priority picker. Each row is a picker whose first choice is the automatic answer and how it was reached. Room types lists only the ones to check until "show all N room types".
- **Against the client's real list** (measured, scratch): 73 of the app's 79 room types match by name; Emergency Room, Hallway, Elevator Lobby, Data / Telecom Room and Shaft go as "Other" until picked; "Utility Room" is a guess to check. The app has three floor types against their thirteen — Carpet matches, the two hard-floor ones need a pick. Buildings need a pick unless names or codes agree. Surface Wiping and Day Porter have no activity (blank). **Not exported, because the app does not hold it: curtain type, curtain material, occupancy status.**
- **Known and told to Josh:** the Exporting page's Schedules export always carries times and estimated minutes (it never honoured the "Include proprietary details" switch; the per-schedule client export does); "Schedule #" still holds the made-under number (§12bi).

## 12bk. THE ROOM LIST STAYS PUT WHILE YOU WORK IN IT (2026-12-17, same day as §12bg–bj)

Josh: *"My partner was entering and editing information inside of Max Space and he said the screen jumping was really bad today… is it connected to the internet at all? Can you look into this and try to fix that."*

**STATUS: 1315 tests green (16 new, `heldList.test.ts`); tsc clean; `build` run (no bridge / rules change); new browser walk `jump-walk.mjs` (scratch) ALL PASSED on the PRODUCTION build with the 4,368-room practice workspace, both with Chromium's scroll anchoring switched OFF (`overflow-anchor: none` — how Safari on an iPad behaves) and on; the older walks `list-`, `listmerge-`, `retype-`, `stay-` (built app), `misc-`, `notes-` pass. NOT seen on an iPad, and NOT confirmed to be the jump the partner saw — it is the one that could be reproduced (see "Looked at and not found" below).**

### What was found
- The Room List (and the Explorer's folder table — one `RoomTable`) works out WHICH rooms it lists and in WHAT order only when the person asks a new question, so a row being fixed stays under the finger. But **a change in the number of rooms was treated as a new question** (`[fKey, q, spaces.length]`, and `idsKey` in `RoomTable`): the list was filtered again from nothing (every row held past its filter vanished), sorted again (every edited row moved), and — since the speed-up of 2026-12-16 (§12bb, 200 rows at a time) — **cut back to its first 200 rows**. Far down a long list that took the row away, moved the page (scroll 24,000 → 9,745 in the walk), and lost the cursor and what was being typed.
- The room count changes when ANYONE adds a room (＋ Add Room, Rover on the other tablet, an import), merges, splits, clones or deletes — so with two people working it happened over and over on the tablet doing the typing; that is the connection to the internet (the other tablet's rooms arriving). It also happened with no connection, from the person's own merges and adds.
- Safari has no scroll anchoring: a row added or removed ABOVE the one being worked on also shifts everything by a row's height there (Chrome hides this by itself).

### What was done
- **`src/pro/heldList.ts`** (pure, 16 tests): `holdIds(prev, question, all, matches)` — a new question is answered from nothing; the same question keeps its rooms, drops the ones that no longer exist, and adds only rooms NEW to the workspace that match. `holdOrder(prev, fresh)` — rows keep the order they had; a new row goes right after the nearest row before it in a fresh sort. `scrollNudge`.
- **`SpacesApp.tsx`**: `RoomTable` takes **`listKey`** (what the person asked: RoomListView's filters + search; the Explorer's folder / search). Its `question` = `listKey + sort`; the order is held through `holdOrder`, and **`showing` goes back to 200 only when the question changes**. `RoomListView` holds its ids through `holdIds` (deps `[listKey, allIds]` — a join of every room id, so an add and a delete in the same breath is seen). The Explorer's table rows are held the same way (`tableRows`; a room whose department was just changed in its folder stays until the person leaves the folder; the tiles and totals stay live). Rows carry `data-room`.
- **`usePlace.useRowStaysPut(ref, ".pro-list", question)`**: after every redraw the watched row (the one with the cursor in it, else the first in sight) is put back where it was on the screen by scrolling the box the difference; a new question is not dragged along. With the browser's own anchoring on, the difference measured is 0 — no double move (walked both ways).

### Looked at and not found (measured on the practice workspace, desktop Chromium)
- Max Space's MAP with the room panel open: picking a type / floor type / fixtures / department / priority, typing a name or square feet, ticking a task, Save, tapping the next room, closing the panel, another device's change arriving, the window getting shorter and longer (a keyboard) and turning — the map did not move once it had been zoomed by hand. **A floor nobody has zoomed re-fits when the panel opens or closes** (the canvas gets narrower: scale 0.30 → 0.20) — by design since §12z, but it IS a visible move; left alone, ask Josh.
- The Room List's cells (typing, Done, the pickers, Cleanable, the note) — no move.
- **Not testable here: the iPad's on-screen keyboard.** The hub is a `100vh` shell with inner scrolling boxes and has NO keyboard handling (`visualViewport` is not used anywhere): iPadOS shoves the whole page up to show a focused box and lets it fall back when the keyboard goes — every box typed in, in the lower half of the screen. If the partner still sees jumping, this is the next suspect; it needs a real iPad to see and to fix.

## 12bl. SCHEDULES ARE NOT UNDONE BY SOMEBODY ELSE'S WORK (2026-12-17, same day as §12bg–bk)

**STATUS: 1345 tests green (30 new: `scheduleSafety.test.ts` 12, `workspaceMerge.test.ts` +13, `storageRoom.test.ts` +4, `syncEngine.test.ts` +1); tsc clean; `build:classic` + `build` run; new browser walk `safe-walk.mjs` (scratch — two open pages on one device, the bookkeeping's move) ALL PASSED on the production build, and `stay-walk`, `jump-walk`, `sched-walk`, `name-walk` re-run ALL PASSED. NOT verified on the live sites, on an iPad, or against the real sync server — the sync is tested against a pretend server only, as always. No database migration.**

### What Josh reported
His partner (Scheduler login) had been working in Max Space; as soon as the partner's tablet connected to the internet, the schedules Josh's agent was building went wrong: 102 "snapped back to its old order" and lost a room, 106 lost two rooms and got one back, a deleted schedule returned, a room that had been merged away was added to 113. The agent's reading: "an older copy from another open session is being saved over the live data". Josh: *"changes in Max Space… won't mess with rooms in schedules — unless a merge or something physical happened; if it's just information being manipulated it should change the cleaning times or how it appears on the schedule but it should not physically move that item in the schedule around"* and *"I need to find a way to make sure old schedules don't get updated and delete new ones just because the whole thing was updated."*

### What was found — five ways an older state could win (which one it was is NOT known)
The incident could not be looked at from here (no access to the live data or the tablets). Reading the code and running whole devices against a pretend server found five holes; every one produces part of what was reported:
1. **A room list changed on both devices took THIS device's order.** A schedule's `spaceOrder` is a plain list; when both sides changed it (one reordered, the other only lost a room to a merge), the syncing device's order won — the reorder was undone. `mergePlainList`.
2. **A deleted schedule came back for any difference at all.** "Deleted there but changed here → kept" compared the whole record, and every save re-works `dayAuto` (dayPlan.ts) and a room's re-type re-works `roomTasks` (`refreshScheduleCoverage`) on schedules nobody touched.
3. **The last-agreed copy (the base) was used without being checked, and could be missing.** Written LAST, after the data and the bookkeeping — a page closed in between left an older base, which makes everything the other device did twice look like a both-sides change (this device wins). `deviceBase()` gave up to an empty in-memory map for good after one IndexedDB failure (an iPad closes the connection of a page left in the background) — and with no base the merge kept every record either side had, in this device's list order: old order back, a moved room on two schedules, the deleted schedule back, the tablet's own details lost. A store the device had NOT changed went through that same no-base merge whenever any other store had.
4. **The sync bookkeeping could get ahead of the data.** `opsmatrix_sync_meta` sat in localStorage (written at once); the rooms are in IndexedDB (written a moment later). A page closed between the two — an iPad under memory pressure does that — came back with the OLD rooms and schedules and bookkeeping calling them current. The engine saw "this device changed, the server didn't" and PUSHED THE OLD COPY to everyone. Same if the rooms could not be stored (out of room) while the small bookkeeping write succeeded.
5. **A page holding an older copy in memory saved all of it.** A save writes the whole main store from memory. Two open pages on one device (a second tab, the installed app beside the browser): one takes in the other tablet's changes, the other knows nothing and its next save puts everything back as it last saw it — then the sync sends that as edits.

### What was done
- **`workspaceMerge.ts`** — (1) `mergePlainList`: the order is the one of whichever side REORDERED the items all three copies share (this device's when both did, or neither); the other side's removals come off, its additions go beside the item they follow there (at the end when added at the end). (2) In the main store's `schedules`, a schedule one side deleted returns only if the other WORKED ON it (`scheduleWorkedOn`: a field other than `dayAuto` / `dayPicks` / `updatedAt` / `spaceOrder` / `roomTasks` changed, a room was added, or its rooms were reordered). Rooms keep the old rule (any change keeps a deleted room). (3) With NO base and `since` known (see the engine), in the main store's `spaces` and `schedules` the SERVER's record stands unless this device stamped `updatedAt` after `since` and the server's stamp is no newer; a record only this device holds is kept unless its stamp says the server knew it at `since` (→ deleted there); unstamped → kept. Without `since`, and in every other store, the old no-base behaviour. New signature: `mergeStore(base, local, server, { main?, since? })`; `mergeJson(…, tie, opts, path)`.
- **`syncEngine.ts`** — the base is kept under **`store#hash`** and asked for by the hash in the bookkeeping (`baseFor` — also accepts the old un-keyed copy when its hash matches), so a wrong copy cannot be used and a missing one is KNOWN to be missing; written BEFORE the bookkeeping (`keepBase`), old ones let go after (`pruneBase`). A store this device has not changed since the last agreement is taken from the server outright. `SyncMeta.cleanAt` = when the device last held exactly the server's copy (set on a clean absorb, a push, and the first in-sync look) → the `since` above (falls back to `at` for bookkeeping written before today). The "seed the base while in sync" step runs before the network and on every in-sync look, so it works offline.
- **`syncBase.ts`** — a failed read or write opens the database again and tries once more; `onclose` / `onversionchange` reset the connection; a read that finds nothing looks in the memory fallback too; new `keys()`.
- **`public/storage-room.js`** (inlined in classic.html — `build:classic` REQUIRED after touching it) — `opsmatrix_sync_meta` now lives in the IndexedDB store with the rooms (moved from localStorage on the first start), is stored only after every earlier write has landed, and is NOT stored for the rest of the page's life once a write has failed (taking it away is always allowed). A write that finds the connection closed opens it again and repeats, in order, storing what the page holds NOW. A write made by ANOTHER open page fires `opsmatrix:storage-elsewhere` on this page.
- **`mapsBoot.tsx`** — that event is passed on as the same event another tablet's changes raise (`WORKSPACE_APPLIED_EVENT`), so every screen re-reads: two open pages on one device show the same thing.
- **`classicStore.ts`** — each copy of the workspace remembers the exact text it was read from (`READ_FROM`, carried by `draftOf`). `saveClassic` that finds DIFFERENT text in storage — and not this page's own last write — combines its changes with what is there (`catchUp`: `mergeStore(read-from, mine, storage)`), updates the copy in place, then saves. It also stamps `updatedAt` on every schedule the save changed (`scheduleTouched`: not for `dayAuto` / `dayPicks` / `roomTasks`-only changes) — the no-base rule above reads that stamp.

### What a person sees
Nothing new on screen. Two people (or one person in two tabs) no longer undo each other's schedule work; information-only edits in Max Space change a room's times on its schedule and nothing else. A room MERGE still takes the merged room off its schedules — and no longer disturbs the order of the rest.

### Limits — say these plainly
- **Which hole the incident went through is not known.** Anything already put back on the live data stays put back until someone restores it (the agent holds a backup from before, `opsmatrix-backup-2026-12-17-4.json`).
- A tablet takes the fix when its page loads the new version. A page left open on the OLD version can still do every one of the five things — **each device should reload once** before two people work at the same time again.
- The two classic pages (Max Team, Admin Settings) save from their own memory and are not covered by fix 5; they do get fixes 1–4.
- Without a base, a change the tablet made with no stamp (a duty ticked on a schedule: `roomTasks` only) loses to the server's copy of that schedule.
- One page on the old version and one on the new, open at once on the same device: the old one no longer finds the bookkeeping, takes the organization's copy whole, and unsent edits on that device can be lost. Reloading both ends it.
- A helper schedule (one that only does some duty in a room) still LETS GO of a room when a change to the room's details leaves it nothing to do there (`refreshScheduleCoverage`, §12ac) — that is the one place an information edit takes a room off a schedule. Left as it is; ask Josh.

## 12bm. THE AGENT CONSOLE (2026-12-17, same day as §12bg–bl)

**STATUS: 1355 tests green (10 new, `agentConsole.test.ts`); tsc clean; `build` run (no bridge / rules change); new browser walk `console-walk.mjs` (scratch) ALL PASSED on the production build — the page, check-only, a saved list, a refused list, one History entry, `window.opsmatrix.run` from another page, and the hospital-sized practice workspace (36 schedules read in ~26 ms; 5 schedules reversed + 28 rooms changed and saved in ~160 ms). NOT tried by Josh's agent yet, nor on the live sites.**

### What Josh asked
*"Is there a way I can give my agent some sort of cyber controller that instead of doing it the human way for clicking and all the reports, can they get a direct console that's easy for them to change things, whatever they want at lightning speed?… an ultimate game controller… it doesn't actually have to navigate to make changes and click on things."* His agent works the live app in a browser, a screen per change.

### What was built
- **`src/pro/agentConsole.ts`** (pure, 10 tests): `runConsole(data, rules, input, { check })` runs a JSON list of commands on a copy and returns `{ ok, changes, saved, checkOnly, results[], error }`. Every change goes through the SAME functions the screens use (`addRoomsToSchedule`, `setCoverage`, `removeRoomsFromSchedule`, `applyRoomPatch`, `createSchedule`, `deleteSchedule`, `setScheduleDays`, `setScheduleNote`) — there is no second way of changing the data. `CONSOLE_HELP` is the command list the page and `{"do":"help"}` print. Commands — read: `help`, `summary`, `schedules`, `schedule`, `rooms`, `unassigned`, `room`, `roomtypes`; change: `schedule.create / rename / delete / days / note / add / move / remove / order / set`, `room.set`. The full reference with examples is **AGENT_GUIDE §3.6** — keep the two in step.
- **Rules it keeps:** the first command that cannot be done stops the list (`Refused`), the rest are marked "not run", nothing is saved. A room number used twice is refused with each candidate and its id; a schedule name that fits two is refused; an unknown room type / floor type / field / command is refused with the reason. `schedule.add` leaves out a room whose General Clean another schedule has unless `move:true` (the box-select rule, §12an); a room EVS does not clean is left out.
- **`MapsApp.tsx`** — `runBatch(input, check)`: a trial on a throwaway copy first; if it is ok, has changes and is not check-only, the list is run again inside ONE `commit` (so `settleAllDayPlans`, the History entry "Agent console: N changes", the stale-copy guard of §12bl and the sync all apply). `window.opsmatrix = { run, check, help }` is set on every hub page. Tab `console` (`#console`, nav token `hub:console`), menu entry **Agent Console** (Admin and Scheduler; not hidden in the schedules-only edition), refused for a login without the `schedules` ability.
- **`AgentConsole.tsx`** + `.agentconsole` in `pro.css` — Commands box (`textarea.ac-in`), ▶ Run (`button.ac-run`), Check only (`button.ac-check`), Show every command, Clear, the status line, the Answer box (`textarea.ac-out`), Copy the answer.

### Limits — say these plainly
- It does only what is listed. Not in it: merge / split / delete / add a room, floor plans, a room's individual tasks, breaks and shifts, Scope, floor-care and route schedules' own contents, printing, exports, undo.
- It is as fast as it is unforgiving: a wrong list is a wrong workspace in one press. Check-only first, and History's ↶ Undo takes a saved list back whole.
- `window.opsmatrix` exists only on the hub (`maps.html`), not on the classic pages.
- No sign-in of its own: it runs as whoever is signed in on that page. There is no outside connection (no API a program could call without the page open) — that would need a server piece and was not asked for.

## 12bn. THE AGENT CONSOLE, SECOND BATCH (2026-12-17, same day as §12bm)

**STATUS: 1368 tests green (13 new in `agentConsole.test.ts`, 23 there in all); tsc clean; `build` run (no bridge / rules change); browser walks on the production build ALL PASSED — the new `console2-walk.mjs` (reads; six changes of the new kinds in one list, kept after a reload; History lists it; `history.undo` refuses company, then takes the list back; a merge that does not touch drops its whole list; a merge that does is saved with the floor map's copy following; `history.undo` of that merge brings the room back onto the map; hospital-sized workspace: sheet + week + history + color + tasks on 28 rooms in ~180 ms, one merge checked in ~110 ms and saved in ~325 ms) and the first `console-walk.mjs` again. NOT tried by Josh's agent yet, nor on the live sites.**

### What Josh asked
*"Can the command console do every single feature that the app has? Like there's no limitations, it could do whatever the app does just through the command console and rapidly and maybe some things all at once?"* The honest answer was no — §12bm covered schedules' rooms and room details only. This batch takes in everything on a schedule's card and a room's panel, plus merge and undo. It is still not everything (see Limits).

### What was added (`src/pro/agentConsole.ts`)
- **Read:** `sheet {schedule, day?}` (`buildScheduleDoc` — the printed running order with clock times and totals), `week {schedule}` (`planDays`: minutes / rooms per day and `canMove`, the `DayItem`s), `tasks` (the rulebook's tasks and duties), `shifts`, `workers`, `history {limit}` (`readLog`, `headline`, `cantUndo`). `room` now also says `onFloorMap`, its `tasks`, `doneBy` and `nobodyDoes`; `schedule` says `color`, `weekendSame`, `duties`, and per room what the schedule does there.
- **Schedules:** `schedule.shift` (must be a shift name), `schedule.worker` (an employee on file, or empty), `schedule.color` (hex; says who shares it), `schedule.weekend {same}` (`setWeekendSame`; refused unless the schedule runs weekdays AND a weekend day), `schedule.evenout` (`evenOutDays`), `schedule.tasks {schedule, rooms, generalClean?, tasks? | add? | remove?}` (`setCoverage` — a room not on the schedule is put on it for just the named tasks, the helper case; refused if it would leave the schedule nothing to do there, or names a task the room does not have), `duty.add / duty.count / duty.remove` (the `nonSpace` rows, as the card's picker makes them).
- **Rooms:** `room.days {schedule, rooms, task?, days | auto}` (`setItemDays` with `r:<id>` / `t:<id>:<task>`; refused for something done every running day or a day outside `cand`), `room.tasks {room | rooms | where, set? | add? | remove? | auto}` (`applyRoomPatch` with `spaceTasks`; a task the type's General Clean includes is left out and reported), `room.add` (as `RoomEditor` saves a new room; a number already on that building + floor is refused), `room.copy` (`duplicateSpace`), `room.merge {keep, rooms}` (`listMerge.mergeFromList` — the Room List's merge, same touch test).
- **`history.undo {id}`** (`undoEntry` / `undoWords`) — refused when any other non-read command is in the list, because an undo is saved as an undo (`saveClassic(next, { undoOf, note })`), not as "Agent console: N changes".
- **No room delete.** Josh: "I would never ask to remove rooms from the program."

### How merge and undo are saved (`MapsApp.runBatch`)
`runConsole` stays pure. It takes `opts.side` (a function handing over `{ routes, floorCare, sets }`, called only when a merge needs them) and fills `opts.effects` (`ConsoleEffects`: `plans`, `routes`, `floorCare`, `sets`, `side`, `undo`). A merge is made on `mergeFromList`'s own copy; the console then takes that copy INTO the same `data.v7` object (keys replaced in place) so the save's stale-copy tag (§12bl `READ_FROM`) still applies. `runBatch` no longer goes through `commit`: after the trial it runs the list on `draftOf(...)`, then does what `commit` does (`sealDraft`, `settleAllDayPlans`, `saveClassic` with the note) — or, for an undo, what the History page's `applyUndo` does (its own copy of the plans, `saveClassic` with `undoOf`, `syncPlansToRooms`) — then writes `opsmatrix_v7_plans`, the routes, floor care and traced sets when the effects say so. A failed write puts the main store, the plans and the side stores back and answers "couldn't save… nothing changed".

### Limits — say these plainly
- Still NOT in it: Scope (rates, task list, frequencies, breaks, shift hours), floor-care / sanitation / policing schedules' own contents, splitting a room, floor plans and calibration, Rover, paper printing and file downloads (exports). `{"do":"help"}` ends with this list.
- Duties (`nonSpace`) are not in History (they never were): `history.undo` of a list does not take a duty off.
- A merge copies the whole workspace, floor-plan pictures included, twice (trial + real): a few tenths of a second each on the practice hospital. Dozens in one list will be felt.
- `schedule.shift` and `schedule.worker` have no screen of their own in the hub for an existing schedule (only at creation) — the console sets the same fields the creation form does.
- The merge refusal is the Room List's own sentence ("Untick it — or… merge it on the Map View").
- As before: the page must be open and signed in; no outside API.

## 12bo. THE AGENT CONSOLE, THIRD BATCH — THE REST OF THE APP (2026-12-17, same day as §12bm–bn)

**STATUS: 1380 tests green (12 new, `agentConsoleMore.test.ts`); tsc clean; `build` run (no bridge / rules change); browser walks on the production build ALL PASSED — the new `console3-walk.mjs` (scratch): a Scope rate change saved to `opsmatrix_fusion_rules`, the room's minutes following in the same list and after a reload, the Scope page opening on it; a task + duty + break + shift hours + worker + department color in ONE list, all there after a reload, the day sheet starting at the new shift time; a used task refused, then removed with `evenIfUsed`; `room.squares` + `room.split` (new room on the floor map, square feet adding up); merge then `room.unmerge` (both rooms back at their old sizes, on the map); a floor-care schedule, a sanitation run and a porter round made in one list, in their own stores and in Max Schedules after a reload, each showing on its own page, then deleted; all five export kinds; hospital-sized practice workspace (4,368 rooms): Scope + workload + export reads ~380 ms, a Scope rate change checked in ~95 ms and saved in ~255 ms — and `console-walk.mjs` and `console2-walk.mjs` again. The Admin-only refusal is proved by unit test only (the local build has no sign-in, so it is always the owner). NOT tried by Josh's agent yet, nor on the live sites.**

### What Josh asked
*"Yes, I wanted to be able to do everything, so if we could just make that happen, if possible."* After §12bn the console still could not touch Scope, shift hours, the floor-care / sanitation / policing schedules, splitting or un-merging a room, workers, department colors, or give the exports as data. This batch adds all of those. What is left out is left out on purpose (see Never).

### What was added
- **`src/pro/consoleKit.ts`** — the small tools both halves share (`Refused`, `no`, `word`, `low`, `list`, `round1`, `copyOf`, `oneOf`, `amount`), moved out of `agentConsole.ts`.
- **`src/pro/agentConsoleMore.ts`** (12 tests) — `moreCommands(m)`, called from `runConsole`'s `default:` case; `MORE_HELP` is merged into the command list by the new `consoleHelp()` (which the page and `{"do":"help"}` print); `MORE_READS` are its read commands.
  - **Read:** `scope` (the whole rulebook in plain names: general settings, every room type with method / rate / minutes / how often / General Clean list / automatic tasks, tasks with rounds, duties, breaks, the procedure, the how-often and category lists), `departments` (name, color, picked or automatic, rooms), `workload {by}` (`workload.ts`), `export {what}` (the SAME rows the Exporting page writes: `schedulesWorkbookSheets`, `dataExportRows`, `reimportRows`, `clientScheduleRows`, `clientValueRows`), `room.squares {room, across}`, `floorcare`, `routes`.
  - **Scope (Admin only):** `scope.roomtype.set / add / remove`, `scope.task.set / add / remove`, `scope.duty.set / add / remove`, `scope.break.set / add / remove`, `scope.general`, `scope.procedure`. Each works on a copy of the rulebook, then does what `MapsApp.commitRules` does — `renameRoomTypes` → pending room types resolved → `refreshAutoTasks` → `refreshScheduleCoverage` → `syncSpaceMinutes` on every room — and hands the new rulebook back in `fx.rules`. **The rest of the same list runs under the new rulebook** (`setRules` rebuilds the console's `world`), so a list can add a task and put it on a room, or add a room type and file a room under it. Removes are refused while rooms or schedules still use the thing, unless `evenIfUsed:true`.
  - **Shifts, workers, departments:** `shift.set {shift, starts, ends}` (Admin; `data.v7.shifts`, schedules on it follow), `worker.add {name, shift, role}` (the classic Max Team record, blank fields included), `worker.set` (a schedule naming the worker follows a rename), `department.color` (`setDeptColor`).
  - **A room's shape:** `room.split {room, into, numbers?}` — equal pieces along the long side — or `{room, across, pieces:[{roomNumber, roomName, squareFeet, squares}]}` for any shape (`splitGrid` → `planSplit` → `applySplit`, then `syncPlansToRooms`); `room.unmerge {room}` (`cantUnmerge`, `unmergeRoom`). Both need the merge permission.
  - **The other schedules:** `floorcare.save / delete` (create or replace by name; `fcOfferable` decides whether a task applies to a room, a pass already on another floor-care schedule is refused; `shipToSchedules` / `unship`), `sanitation.save / delete` (soiled-utility rooms on ONE floor map, `"DOCK"` between loads, a dock that is a room or a point; `shipSanitation`), `policing.save / delete` (`isPoliceable`, `policeTasks`; `shipPolicing`). They work on a copy of the side stores (`fx.side`) and set `fx.floorCare` / `fx.routes`.
- **`agentConsole.ts`**: `ConsoleEffects.rules`; `ConsoleOpts.may(what)` (the login's permissions — absent means everything, which is what the tests use) and `ConsoleOpts.pending(spaces, rules)` (the alias store is the caller's); `runConsole` keeps `rules` and `w` as variables so a Scope command can swap them; `history.undo` now syncs the floor maps itself; `room.set` takes `notes`.
- **`MapsApp.runBatch`**: the trial now runs on an unsealed `draftOf` (the megabyte floor plans are copied only if a command touches them); after the real run it saves the rulebook FIRST when `fx.rules` is set (`saveRules`), then the main store, then plans / routes / floor care as before; a failed write puts the rulebook back too. `settleAllDayPlans` runs under the NEW rulebook. `setRules` + `rulesNow` follow.

### Never in the console (on purpose) — `{"do":"help"}` ends with this
Deleting rooms, floors or buildings (Josh: "I would never ask to remove rooms from the program"); uploading, tracing or calibrating a floor plan (pictures and hand work); Rover's voice walk-through; printing on paper and saving a file to the device (`sheet` and `export` give the same content as data); backup and restore; adding a teammate's login; Scope's "Reset to healthcare standards"; taking a worker off the list (Max Team).

### Limits — say these plainly
- **History does not cover the rulebook** (it never did — `history.ts` header): `history.undo` of a list with a Scope change puts the ROOMS and SCHEDULES back but not the rate / task / break itself. To take a Scope change back, send the old value. The same is true of shift hours, workers, department colors, duties, and the floor-care / route stores (their shipped schedules ARE in History).
- A Scope change re-times every room and re-settles every day-planned schedule, twice (trial + real): ~0.35 s on the practice hospital. Several in one list add up; one list is still far faster than the screens.
- A Scheduler login is refused every `scope.*` and `shift.set` ("only an Admin login can change Scope"), and `roleGuard.ts` would put such a change back before upload anyway. Unit-tested, not walked in a browser.
- `room.split` with `into` cuts straight bands across the room's bounding box; an L-shaped room gets uneven pieces — use `room.squares` + `pieces` there. Square feet are shared by squares unless given.
- `floorcare.save` / `sanitation.save` / `policing.save` REPLACE the schedule's stops when `stops` is sent — there is no "add one stop". Floor-care `projects` (the Projects tab) are not in the console.
- `export client-values` is empty until the client's values are mapped on the Exporting page (as the file is).
- Still to come from the earlier list: a "balance these schedules to within N minutes" command.

## 12bp. THE EXPORTS SAY THE EXACT ORDER (2026-12-18)

**STATUS: 1380 tests green (no new tests; the export tests in `exportData.test.ts` / `clientValues.test.ts` now look columns up by name and check Order, Visit and Start Time); tsc clean; `build` run; the downloaded client-schedule file opened and read back in a browser walk (see the release note for what it showed). NOT seen by Josh or the client yet.**

### What Josh asked
He saw "↻ 5" in the Stop # column of the client schedule export and asked how the client can tell WHEN a repeated room happens: *"I'm digitizing the schedule and they need to know the exact order of the schedules, even if they repeat a room, they don't just need to know it repeats, they need to know when."* The rows were already written in the order the day happens, but nothing in a row said so: Stop # is the room's number on the whole schedule (it skips on days a room is not done, and a return visit repeats it).

### What changed (`src/pro/exportData.ts`)
- **LATER THE SAME DAY: Stop # was taken OUT of the client schedule export** (Josh, asked whether it still mattered: "get rid of the stop number column in the export"). The file now reads Day, Order, Visit, Start Time, Room Number…; the ↻ mark went with it (Visit says which round). Stop # stays in the schedules workbook (Room Stops / Task Minutes / Breaks join on it) and on the printed sheet (it is the number on the floor plan).
- **Client schedule export** (`CLIENT_SCHEDULE_HEADERS`, `clientScheduleRows`): after Day come **Order** (1, 2, 3… down each day, no gaps, every line counted, starting again at 1 each day), **Stop #** (unchanged: the room's own number, `↻ n` on a return visit), **Visit** ("Clean", or the round's name — `roundLabel`), **Start Time** (the line's clock time; "—" unless minutes are included, because times give the minutes away). Every column that was there before is still there, in the same order, after these.
- **Schedules workbook → Daily List** (`DAILY_LIST_HEADERS`): **Order** after Day, counted per schedule per day. It already had Start Time, End Time and Visit. Room Stops / Task Minutes / Breaks are untouched (they join on Schedule # + Stop #).
- The console's `export` reads give the same rows.

### Limits
- Column POSITIONS in the client schedule file moved (three new columns near the front). Anyone reading it by position rather than by header must re-map; the headers of the old columns did not change.
- Breaks and non-room duties are not lines in either list, so Order counts room visits only; the Breaks sheet's "After Stop #" still refers to Stop #.
- Not asked, not done: one row per TASK per day (still an open question for the client).

## 12bq. A PRINTED SCHEDULE IS FULL-SIZE PAGES (2026-12-18, same day as §12bp)

**STATUS: 1387 tests green (7 new, `printPages.test.ts`); tsc clean; `build` run; browser walks on the production build ALL PASSED — `print-walk.mjs` (a five-day schedule: 11 pages, every one 7.7in × 10.2in with nothing spilling, title bar and column heads on each, "Page n of 11" across the print-out; one day alone renumbers from 1; the browser's own Print gives the same number of sheets of paper; Save as PDF gives one PDF page per page) and `print-long.mjs` (180 rooms + a 40-room end-of-day round, times and minutes on: 12 pages, no page ending on a round's title, PDF made in ~10 s, 4.6 MB). The PDF's pages were turned into pictures and looked at. NOT printed on paper, NOT tried on an iPad.**

### What Josh said
*"When I actually print them out, they print out like half on the page the long way and they don't fill up the entire page… sometimes they'll be like 10 pages long and that's OK. I want all 10 pages printed, but when I go to print them, they are just like really small and hard to read."*

### The cause
`PrintSchedule` drew ONE `.printpage` for a day's sheet however many rooms it had (`min-height: 10.2in`, no maximum). `pdfExport.pagesToPdf` draws each `.printpage` onto ONE PDF page at `min(W / w, H / h)` — so a sheet three pages tall was shrunk to a third of its size, a narrow strip down the page. (The browser's own 🖨 Print paginated correctly; the iPad's home-screen app has only Save as PDF, which is what Josh uses.) A very tall sheet was also one very tall canvas, near the iPad's canvas limit.

### The fix
- **`src/pro/printPages.ts`** (pure, 5 tests): `paginate({ page, top, contTop, tail, rows, heading })` → the rows of each page as `[from, to)`. A cut never strands a round's title bar at the foot of a page; when the totals do not fit under the last rows, the last row goes over with them.
- **`PrintSchedule.tsx`**: `PageOne` is now `DaySheet`. It lays the sheet out whole once (`.printpage.pmeasure`, in `useLayoutEffect` — never painted), measures the title bar, what is above the table, the column heads, every row, the tail and the footer, calls `paginate`, and draws the sheet again as pages: title bar on each; the shift strip and the procedure on the first only; "ROOM CLEANING — CONTINUED · Sheet 2 of 3" and the column heads on the rest; duties + totals on the last; footer "Continues on the next page" / "Page 3 of 12". It measures again only when WHAT IS ON the sheet changes (a signature string of the timeline + the proprietary look), not when the document object is rebuilt — so pages are never re-made under the PDF writer's feet. Each sheet reports its page count up (`onCount`) and `PrintSchedule` numbers pages across the stack; the floor-plan page is the last.
- **`print.css`**: `.printpage.pmeasure { min-height: 0 }`, `.pfoot.push { margin-top: auto }`; on paper a page keeps `min-height: 10in` so the footer sits at the foot.
- **`pdfExport.ts`**: `pageFit` — each page as large as fits inside a quarter-inch edge, centred (it was flush to the paper's edge, where printers clip). 2 tests.
- The preview's hint no longer says "Two pages". The proprietary checkbox's `title=` (a hover hint, against the rule) is gone.

### Limits
- Type size is unchanged (9.6pt body) — pages are now printed at full size, not enlarged. If Josh still finds it small ON PAPER, the next step is a "Large print" switch (bigger type, more pages), not this fix.
- Page 1 holds fewer rows (≈16) than the rest (≈23) while the cleaning procedure is printed; switching it off in Scope saves most of a page per day.
- A sheet that ends exactly at the foot of a page puts one row + the totals on the next page.
- Measured at Letter width; `@page` is `letter portrait`. A browser print forced onto other paper re-wraps rows and can spill a line onto an extra sheet. The PDF is always Letter.
- A 12-page PDF took ~10 s in desktop Chromium; an iPad will be slower. The button says "Making the PDF…" meanwhile.

## 12br. THE SPACE REPORT (2026-12-18, same day as §12bp–bq)

**STATUS: 1395 tests green (8 new, `spaceReport.test.ts`); tsc clean; `build` run; browser walk `report-walk.mjs` on the production build ALL PASSED — the tile on Exporting; one floor (312 rooms: the five columns, one floor bar, a total line, the figures at the top; PDF 11 pages, 127 KB); everything (4,368 rooms, 14 floor bars, totals equal to the console's; PDF 142 pages, 1.7 MB, made in 0.4 s); the browser's own Print repeats the column names on each sheet; the console's `export space-report`. The PDF's pages were turned into pictures and looked at. NOT printed on paper, NOT tried on an iPad, NOT seen on the real inventory.**

### What Josh asked
*"Is there a finalized space report we can do that prints out room number, room name, room type, fixtures and square footage?"* There was not: Exporting's Data export has those fields (and more) but only as an Excel file.

### What was built
- **`src/pro/spaceReport.ts`** (pure, 8 tests): `buildSpaceReport(data, scope)` — the selection (`scopeSpaces`), sorted building → floor → room number (numbers read as numbers), grouped by building + floor, each group and the whole report totalled (rooms, square feet, fixtures), plus `missing` (rooms with no room type / square footage / number). `groupTitle`, `groupTotals`, `missingWords`, `spaceReportRows` (the same as rows). `layoutSpaceReport(report, wrap)` measures every line of the PDF and cuts the pages with `printPages.paginate` (a floor's bar is never left last on a page); `SR` holds the page's measurements in points; `pdfText` keeps letters the PDF's built-in type does not have from printing as garbage.
- **`src/pro/spaceReportPdf.ts`**: writes the PDF with jsPDF's TEXT calls — real text, not pictures of pages (the schedule sheet is html2canvas pictures because of its floor plan; a table has no need). Title bar on every page, the five figures on the first, column heads on every page, a bar per building · floor with its totals, 10pt rows (a long name wraps and deepens its row), a TOTAL line, "Page n of N" at the foot.
- **`src/pro/SpaceReport.tsx`**: `SpaceReportPreview` — the printed schedule's overlay (`.printwrap`, ← Back, 🖨 Print, ⬇ Save as PDF then hand-over) showing the report as one long sheet (`.printpage.sreport`). Its hint says what is not finished. `print.css`: the report's styles; on paper it is one table that runs over as many sheets as it needs with its `thead` repeated.
- **`ExportApp.tsx`**: the first tile under "Pick the format" — **🖨 Space report — print or PDF** — for the page's own Building / Floor / Department / Room selection.
- **Console**: `{"do":"export","what":"space-report"}` → the rows and `totals`.

### LATER THE SAME DAY: cleanable space only
Josh, right after the release: *"And those reports are cleanable space only, correct?"* They were not — the first version listed every room in the selection. Now `buildSpaceReport(data, scope, { rules, everyRoom? })` leaves off every room `notCleaned(rules, sp)` (a non-cleanable room type, or "Cleanable" unticked) and counts them (`report.notCleaned`, `report.cleanableOnly`); the totals are the cleaned rooms' only. The preview's bar says "Cleanable space only: 3,864 rooms EVS cleans. 504 rooms EVS does not clean are left off." and has a box, **Include the N rooms EVS does not clean**, off by default; the title bar and the PDF's foot say "Cleanable space" or "Every room, cleaned or not" (`reportKind`). The console's `export space-report` is the same, with `everyRoom:true` for all. A "Needs review" room IS on the report (it is not known to be uncleaned). 2 more tests (1397 in all); `report-walk.mjs` checks the bar, the box and the count. The Data export / Re-import / Schedules Excel files are unchanged (every room, as before).

### Limits
- Exporting is an Admin page, so the report is Admin-only.
- Five columns exactly as asked: no department, floor type or priority column (the Data export has those). Grouping is building → floor; a department selection still groups that way.
- A room with no fixture count prints 0, as the Data export does — the report cannot tell "none" from "never counted".
- The on-screen preview is one long sheet, not cut into pages; the PDF is. The two are the same content, not the same page breaks.
- Nothing marks an inventory as "final" — the report is whatever is in Max Space when it is made, with today's date on it.

## 12bs. WHY A ROOM IS RED (2026-12-18, same day as §12bp–br)

**STATUS: 1398 tests green (1 new in `agentConsole.test.ts`); tsc clean; `build` run; browser walk `red-walk.mjs` ALL PASSED on the demo (its "Other" room: the console says why, the panel says it in full, a real type clears it). THE ROOM JOSH ASKED ABOUT WAS NOT SEEN — its cause is a guess until he or his agent reads the line.**

### What Josh said
*"I have a room N-804 will not turn blue from red in space, and I don't know why."*

### What decides it
On the Max Space map a room is RED when `classicStore.spaceIncomplete(sp, rules)` returns anything, slate ("blue") when it returns nothing, dark grey when `notCleaned`. The whole list: no room number; no name AND no number; **room type blank or exactly "Other"**; no floor type; **square feet blank, 0 or not a number**. Nothing else makes a room red (a note's red ! is a mark, not the fill). The panel already said "⚠ Missing: room type" — which reads as wrong when the box shows "Other".

### What changed
- **Room panel** (`MapsApp.tsx`, the Max Space side panel): "⚠ Red on the map until this is filled in: room type, floor type — "Other" does not count as a room type; pick the real one" (and "— the square feet must be a number above 0" when something is typed there that is not).
- **Console** (`agentConsole.ts`): `room` now answers `redOnMap`, `missing`, `cleanedByEvs`; `rooms` / `unassigned` take `where.attention: true` (only the red rooms).

### If N-804 is still red after its line is read and filled in — look at these
1. Two rooms with that number (the console refuses `room N-804` and lists both; the red one may be the other, possibly drawn over the first).
2. The change not sticking: a second device or tab open on an older copy (§12bl), or the panel closed before the box lost focus.
3. ▤ Room details switched off (§12at) — then tapping the room opens no panel and the line is never seen; the Room List's "Needs attention" filter shows it too.

## 12bv. THE DAY THE ROOMS WERE EMPTIED — A DEVICE NEVER STARTS EMPTY, AND NEVER SENDS EMPTY (2026-12-28)

**READ THIS BEFORE TOUCHING `public/storage-room.js`, `syncEngine.ts` OR ANYTHING THAT SAVES AT START-UP.**

**STATUS: 1421 tests green (13 new: `emptyGuard.test.ts` 8, `storageRoom.test.ts` +5); tsc clean; `build:classic` + `build` run; new browser walk `broken-walk.mjs` (scratch — a real browser whose IndexedDB is made to refuse to open) ALL PASSED on the production build; `console-`, `report-`, `numbers-walk` re-run clean. NOT seen on an iPad or the live site — and the trigger (an iPad refusing to open IndexedDB) cannot be produced on demand there.**

### What happened
The morning of 2026-12-28 Josh: *"the map is like unviewable… nothing is clickable… looks like everything was deleted… nothing on the rooms list, completely empty."* His agent read the server (read-only): ONE `workspace_push` under the Admin login replaced the main store — **3,558,830 characters (2,521 rooms, 51 schedules) → 535 characters**: three default shifts and `settings: { campus: "Main Campus", orgName: "", … }` — which is what a CLASSIC page writes when it starts on nothing. The other stores were untouched. Nobody else was signed in; the session that did it was "Mac Safari" (how an iPad's Safari names itself), opened 3.5 minutes before. **Nothing was lost only because the agent had downloaded a backup 13 seconds after the last good save the night before** (Scope → Data backup), and restored from it.

### The hole (read from the code; the iPad itself could not be looked at)
`storage-room.js` keeps the big stores (rooms, plans, editable plan copies, the sync bookkeeping) in IndexedDB and serves `localStorage` reads of them from memory. When the read at page start FAILED it fell back to *"everything simply stays in localStorage, as before"* — but a device that moved to IndexedDB in October holds none of its rooms in localStorage. So:
1. one page load on which the iPad refused to open IndexedDB (WebKit does this after a sleep: "Connection to Indexed Database server lost") → the page read an EMPTY workspace;
2. a classic page (or the hub's start-up effect) saved its blank data — into real localStorage, since the shim was off;
3. the NEXT start, IndexedDB working again, found `opsmatrix_v7` in localStorage and applied the rule "a copy in localStorage is newer (an older version wrote it)" → the blank copy was moved OVER the real rooms;
4. the sync bookkeeping (still in IndexedDB, still describing the real rooms) made that look like this device's edit → pushed. Every other device then took it.
None of the five holes of §12bl covers this: they are about OLDER copies winning; this was an EMPTY one.

### What was done — two locks
- **`public/storage-room.js` — a device never starts empty.** A device whose data lives in IndexedDB is marked (`opsmatrix_storage_home = "indexeddb"` in real localStorage, set at every good start; a device from before the mark is recognised by holding OpsMatrix settings but none of the big stores — `movedBefore`). On such a device: the start-up read is tried 4 times, 300 ms apart; if it still fails the script goes **`api.broken = true`, `api.mode = "unavailable"`** — the big keys read `null`, and **`setItem` / `removeItem` / `clear` on them do NOTHING, anywhere**. `api.showBroken()` covers the page with a notice (first two times it just reloads the page — a fresh load is what gets an iPad's connection back — then *"This device can't reach its saved rooms right now. Nothing has been changed or lost. Close this page and open OpsMatrix again…"* + **Try again**). `mapsMain.tsx` and the classic starter (`scripts/make-classic.cjs`) call it INSTEAD of starting the app. And at a good start, on a marked device, a copy found in localStorage **never replaces** the IndexedDB one (it is removed). A device with no IndexedDB data of its own still runs in localStorage as before.
- **`src/pro/emptyGuard.ts` + `syncEngine.ts` `push()` — a device never sends empty.** Whatever the cause, the main store about to be sent is compared with the organization's copy (the last-agreed copy; asked from the server when the device does not hold it): if **more than half the rooms** (when there were ≥ 20) **or more than half the schedules** (≥ 6) are gone, it is NOT sent. An `audit_log` row `push_refused` is written (`detail: { organization: {rooms, schedules}, device: {…} }`), the organization's copy is put back on the device (`absorb`, not combined — every store), and the sync badge says so (`onRefused` → the note in `CloudGate`). A main store missing from the device altogether counts as empty.
- **Restore from a backup** sets `opsmatrix_allow_shrink` first (used up by the next successful save), so restoring a much smaller backup still reaches the organization.

### What a person sees
Normally nothing. On the rare load where the device cannot open its storage: a short "Opening your saved rooms…", the page loads itself again, and the app opens as usual; if it keeps failing, the notice with **Try again**. If a device ever does end up emptied some other way: its rooms come back by themselves at the next sync, with a note on the sync badge.

### Limits — say these plainly
- **Why the iPad's storage refused to open is not known**, nor is it proven that this is the path the incident took — it is the one path in the code that produces exactly what the server shows (classic's blank data over the rooms, plans untouched, pushed minutes after that device opened).
- **"Clear All Data" (classic Admin Settings) no longer empties the organization** — the sync refuses it and puts everything back. Deliberately; there is no supported way to empty an organization from a device now.
- The server keeps **no earlier copies** of a store. Offered, not built: a database trigger that keeps the previous copy of `opsmatrix_v7` on every save (a migration the dashboard agent would run), and an automatic daily backup download. Until then **the downloaded backup file is the only way back** — the agent should keep making one after each block of work.
- A loss of fewer than half the rooms or schedules is not caught by the second lock.
- A page still open on the OLD version has neither lock — each device should reload once.

---

## 12bu. ROOM TYPES THAT DIFFER ONLY BY A NUMBER — "(5x)" WAS READ AS "(7x)" (2026-12-28)

Josh's browser agent: *"When I sent room.set with roomType 'Corridor (5x)' on a room that was Procedure Room (7x), the console saved it as Corridor (7x)… 'Exam Room (5x)' on a room currently Exam Room (7x) returned ok: true, changed: 0, 'already so' — even with the exact id… the lookup seems to be matching on the base name and picking the first match in Scope."* It was right, and it was NOT only the console.

**STATUS: 1408 tests green (10 new, `roomTypeNumbers.test.ts` — all 6 of the first batch failed on the old code); tsc clean; `build:classic` + `build` run; browser walk `numbers-walk.mjs` (scratch) ALL PASSED on the production build (demo data: a type renamed "(7x)" + a "(5x)" one; room.set between them; a 7-day schedule drops the 5-day room on Sat/Sun; Scope's Duplicate type on Corridor; an old rulebook settled once at open); `console-`, `console2-`, `console3-`, `report-walk` re-run clean. NOT seen on the live workspace — and on live data this CHANGES WHAT SCHEDULES SHOW (below).**

- **The bug** (`rules.ts`, `normKey`): the room-type lookup reduced a name to its LETTERS, so "Exam Room (5x)" and "Exam Room (7x)" were one key, "examroomx", and the lookup returned whichever is listed first in Scope. Josh's team made the 5-day types with Scope's Duplicate type, which lists the copy right after the original — so **every room of a "(5x)" type was read as its "(7x)" twin** by everything that asks "which type is this room": the day plans (a 5-day room stayed on Saturday and Sunday), the workload (7 visits a week), the ⚠ weekend-gap count, the Room List's row drop-down and its Room type filter, the room panel, ⇄ Change room type (5x → 7x "left alone"), `renameRoomTypes` (renaming the 7x type would have relabelled the 5x rooms too), and the console. A room's stored label was always right; only the reading of it was wrong. The key has been letters-only since the lookup was first written; it only bit once two types differed by a digit.
- **The fix**: the key keeps letters AND digits. `typeForKey` — exact key first; a label with digits no type carries ("Office 2") still finds a type whose OWN name has no digit (`loose`), never a different numbered version ("Corridor (5x)" with only "Corridor (7x)" in Scope is now unknown: the console refuses it, the room reads Needs review). A type's NAME now wins over another type's id (a type called "Exam Room" is found before a renamed built-in whose id is still `exam-room`). Legacy wordings ("OR Room", "Laboratory") are matched on letters as before.
- **What a copy would have LOST by being read as itself — handed to it once** (`settleNumberedCopies`, stamp `rules.numberedTypes = "2026-12-28"`, run in `loadRules`, saved by MapsApp's start-up effect like the elevator-lobby stamp): Duplicate type never copied a task's `floorSkipTypes` (mopping / vacuuming skip Corridor, Hallway, Elevator Lobby), so "Corridor (5x)" rooms were only broken out because they were read as Corridor. Each type that was read as an earlier one gets that type's place on those lists and a new **`RoomTypeRule.kindOf`** (the original's id). `kindOf` is used by `isPoliceable` (porter rounds offer corridors, lobbies, restrooms, waiting areas — by id) and `isRestroomType` (where fixture minutes START). After the stamp the lists are the account's to change.
- **Duplicate type from now on** (`linkCopiedType(rules, sourceId, copy)`, used by MapsApp): automatic tasks (as before), `floorSkipTypes`, `kindOf`. `scopeDraft.ts`: a type that is NEW in a save — the card's own Save (`saveRoomType`) or the section's Save changes (`saveSection("roomTypes")`) — lands with its `floorSkipTypes` places; for an existing type that list stays the Space tasks section's to save.
- **On the live workspace, at the first open after this release** (tell Josh, he will see it): rooms of a "(5x)" type follow that type's own "how often" — on a schedule with its days picked they come off Saturday and Sunday (unless the weekend box is ticked) and off the ⚠ weekend-gap count; weekly hours in Workload Intelligence drop; if a "(5x)" type's rate or fixture minutes differ from its twin's, those rooms are re-timed ("Done by the app: rooms brought up to date with Scope" in History). Remembered day picks (`dayAuto`) that no longer fit are worked out again at the next save. If the order in Scope is the other way round (5x listed first), it is the 7x rooms that were read wrong, and they gain their weekend.
- **Not done**: a room's own extra tasks (`spaceTasks`) are not re-derived — if a "(5x)" type's automatic extras differ from its twin's and a Scope save in the past gave its rooms the twin's, they keep them until Scope is next saved or `room.tasks … auto`; the console's `scope` read does not show `kindOf`; the room the agent's command mis-saved (as "Corridor (7x)") is not corrected by the app — the agent re-sends it.

---

## 12bt. CATCHING UP A NEW SESSION — START HERE IF YOU ARE NEW (2026-12-22)

Josh: *"Can you create the most updated OpsMatrix guide and all the latest information on this project and scheduling strategies as information for the new [agent] to catch it up."* No code changed. Three things were made:

1. **A briefing for the agent that OPERATES the app** (who Josh is, the rules, the Agent Console, how the timing works, how he wants schedules built, where the job stands, what changed 12-15 → 12-18). It names nothing from the client but it is the job's briefing, so it was **sent to Josh as a file and is NOT in this repo** — do not add it.
2. **`AGENT_GUIDE.md`** brought up to date: the date line, the paid clock in 5.5, the iPad section renumbered 3.7, and a new **playbook E0 — "What a finished schedule should look like — the house rules"** (Josh's own rules, gathered from his messages: the paid eight hours; within 15 minutes of full on every day and never over — *second-hand, from his browser agent's report; the guide tells an agent to confirm it with him*; 5-day or 7-day is his call per schedule; order is exact and is a deliverable; one schedule = one piece of the building; corridor / hallway / elevator-lobby floors go to Max Floor Care; duties and rounds before rooms; balance at the border between neighbouring schedules; never schedule a red room).
3. **This section**, for the next developer session.

**STATUS: docs only. `npm test` 1398 green, `tsc` clean, `build` run; nothing to verify in a browser.**

### Where everything stands

- `main` = everything through §12bs (PR #205, 2026-12-18) plus this docs change. Both sign-in sites and the GitHub Pages demo deployed green on every release #154–#205.
- **Nothing since 2026-12-05 has been seen by a developer session on the live sites, on paper, on an iPad, or on real data** — the live sites cannot be reached from a cloud session. Verification is: the tests, a production build driven locally with Playwright, the deploy logs, and what Josh reports. Say that plainly every time.
- **Owed and agreed, not started: the weekend-coverage schedule builder** (§12az, step 2 — read its BLOCKER first: `setCoverage` allows one primary schedule per room; coverage has to become per-day). Not yet asked of Josh and it shapes the design: should the 7-day rooms that sit on 5-day schedules be covered by weekend schedules that each span several weekday areas?
- **Waiting on Josh** — the full list is §15. The ones most likely to come back first: what the red room's panel says (§12bs); whether long schedules print full size from the iPad (§12bq); whether the Space report is what he meant and whether the Data export should be cleanable-only too (§12br); the exact wording of his 15-minute rule and whether to rebalance; the client's answer on the export columns (§12bp, §12bj).

### How Josh works — read before you answer him

- Not a programmer; usually dictating, on an iPad. Words arrive mangled ("command council" = the Agent Console, "principal schedules" = printed schedules). Answer in plain words, short, lead with what he can now do and what was NOT checked.
- **Standing instruction (2026-12-07): "publish everything… I need all these improvements live."** Every finished, tested change is released to production without asking again.
- He has a **browser agent of his own that operates the live app** and does the Supabase / Cloudflare dashboard work from instructions. A developer session never needs — and must never ask for — a password, a sign-in code, the converter's team passcode, or an API key.
- "I would never ask to remove rooms from the program" — there is no room / floor / building delete in the console, on purpose. Do not add one.
- When he asks a question, answer the question; do not build. When he asks "can we…", he usually means "do it".

### How a cloud session releases (the routine that worked for PRs #154–#205)

Only `gh api` (REST) works in a cloud session; `gh pr …` does not. The session's own branch is the only one it may push.

1. `npx tsc --noEmit -p .` → `npm test` → `env -u VITE_AI -u VITE_FOCUS npm run build:classic` **if** `src/bridge/*`, `src/pro/rules.ts`, `scripts/fusion-*.js` or `public/storage-room.js` changed → `npm run build` → `git checkout tsconfig.tsbuildinfo`.
2. Drive the built app in a real browser: `npx vite preview --port 4173 --strictPort`, a Playwright script that loads `classic.html?demo=1` (or a large made-up workspace) and uses `window.opsmatrix.run / check` and the screens. Keep such scripts out of the repo.
3. Commit, push the session branch. Open a PR **to `staging`** (`gh api -X POST repos/jwakely08/opsmatrix-scheduler/pulls --input pr.json`), merge it (`-X PUT …/pulls/N/merge -f merge_method=merge`), poll `actions/runs?head_sha=<sha>` until **Deploy staging (Cloudflare Pages)** is green.
4. Open a PR **`staging` → `main`**, merge, wait for **Deploy production (Cloudflare Pages)** and **Deploy to GitHub Pages**. If the Pages job fails with "No artifacts named github-pages", re-run it: `gh api -X POST …/actions/workflows/deploy.yml/dispatches -f ref=main` (it can take more than one try).
5. Reset the session branch to `origin/main` and push, so the next change starts level.
6. Update this file (header line, a new §12xx, the test count in §13 and in `CLAUDE.md`, §14, §15) and `AGENT_GUIDE.md` whenever anything a user can see changed; send Josh the new guide as a file.

### What must stay out of this repo — it is PUBLIC

- The client's name, campus and building names, room numbers and room lists, people's names, emails and phone numbers; the intake questionnaire; the client's value-list workbook; any file Josh uploads. Tests and docs use made-up names ("EAST WING", "N-804", "Pat Example", `partner`).
- The job briefing written for Josh's agent.
- Model names in commits, PR text, comments or docs.

---

## 13. BUILD & DEPLOY WORKFLOW

```
npm test                                      # 1421 tests must stay green
npm run build:classic                         # rebuild public/classic.html (after fusion/bridge/rules changes!)
npm run build                                 # MPA: index.html + maps.html
git add -A && git commit && git push          # Pages deploys automatically (~35s)
```
- **The commands above are the build; the RELEASE from a cloud session goes through `staging` and then `main` by pull request — the whole routine is in §12bt.**
- **Forgetting `build:classic` after touching `src/bridge/*`, `src/pro/rules.ts` (shared), or `scripts/fusion-*.js` ships a stale classic.html — the #1 gotcha.**
- On Josh's Windows machine: repo at `F:\ops matrix`, **no system node** — `export PATH="/f/Claude/tools/node:$PATH"` (git bash); `gh` at `C:\Program Files\GitHub CLI\gh.exe`, authenticated as `jwakely08`. In Claude Code web/remote sessions, node and npm are standard — no PATH juggling needed.
- Local dev: launch config `opsmatrix-vite` (port 5173) serves everything incl. `/classic.html` and `/test-fixtures/*` (`predev` copies pdf.js automatically).
- Commits authored as Josh (`-c user.name="Josh Wakely" -c user.email="josh.j.wakely@gmail.com"`).

## 14. FILE MAP (the ones that matter)

- **`AGENT_GUIDE.md`** (repo root) — the user manual for an AI agent operating the app (not developing it): editions, logins, every section's screens and buttons as spelled on screen, playbooks, messages, script appendix, known limits. `OPERATOR.md` is its companion for running locally by script. When a feature or a button's wording changes, change the guide in the same release.

```
<repo root>
├── opsmatrix-v5-maxplans.html      ← ORIGINAL ARCHIVE. NEVER TOUCH.
├── public/classic.html             ← generated Classic+fusion (commit it)
├── public/sw.js + opsmatrix.webmanifest ← PWA install (network-first SW, §12)
├── maps.html / index.html          ← Vite MPA entries
├── src/bridge/fusionEntry.ts       ← importScan, buildClassicDemo, demoStamp, V5 rate mirror
├── src/bridge/aiPlanImport.ts      ← AI plan reader: two-pass crop, sanitising, scale rescue (§11)
├── src/pro/MapsApp.tsx             ← the hub (Map/Schedules tabs, #spaces, #scope, sidebars, report, two-tone)
├── src/pro/AiPlanImport.tsx        ← hub UI for "Read it with Max" (§11)
├── src/pro/planFile.ts             ← plan file → image; PDF rasterising via vendored pdf.js
├── src/pro/systemsNames.ts         ← room NAME → building-systems type (plumbing, fire alarm, electrical, data, shaft…) + NOT_CLEANED_GRAY; no imports (§12ap)
├── src/pro/buildingSystems.ts      ← files those rooms: not-cleaned type + department "Mechanical", once per room (§12ap)
├── src/pro/history.ts              ← THE HISTORY LOG: what a save changed (rooms + schedules), the log's rules, the plain-word summaries (§12aq)
├── src/pro/historyUndo.ts          ← undo ONE entry — a field goes back only if nobody changed it again (§12aq)
├── src/pro/HistoryApp.tsx          ← Admin Settings — History page (Admin only) (§12aq)
├── src/pro/splitRoom.ts            ← ▦ SPLIT: a room as squares that follow its shape, squares → outlines, the split in the data (§12ar)
├── src/pro/SplitMode.tsx           ← ▦ Split's state + bar on Max Space's Map View (§12ar)
├── src/pro/dayPlan.ts              ← DAY-BY-DAY SCHEDULES: which days each room / task falls on, each day's minutes, the remembered picks (§12az)
├── src/pro/ScheduleDays.tsx        ← a schedule's week on its card: days it runs, weekend check-off, DayBars, "what is done on which days" (§12az)
├── src/pro/departments.fast.test.ts ← 🏛 Dept outlines: the windowed / four-sweep borders equal the whole-floor version, and are remembered only while nothing behind them changes (§12bc)
├── src/pro/place.ts                ← WHERE THE PERSON WAS: the bag of remembered values (page, floor, zoom, open room, filters…) in sessionStorage + a device mirror; `placeStart()` reopens the last page on a fresh launch (§12bd)
├── src/pro/usePlace.ts             ← `usePlace` (remembered useState), `usePlaceScroll`, `useStoreArrived` (re-read a store another device changed, no restart) (§12bd)
├── src/pro/syncEvents.ts           ← `WORKSPACE_APPLIED_EVENT`, `LIVE_STORES` (= every workspace store since §12bd), `DATA_STORES`
├── src/pro/speed.test.ts           ← THE SPEED-UP's guard: the fast look-ups (room type, room by id, remembered day-plans, save drafts, sync hashes) give the plain walk's answers, after in-place changes too (§12bb)
├── src/pro/fixtures.test.ts        ← FIXTURE TIME (§12be): 3 min a fixture on a restroom type, 1 on every other, a type's own number from Scope, rides with the room's clean, leaves General Clean's steps alone
├── src/pro/elevatorLobby.test.ts   ← ELEVATOR LOBBIES (§12bf): the type behaves like a Corridor, a saved rulebook is brought up once (own type kept, never twice), rooms named like one are retyped once, importers, policing
├── src/pro/roomFinder.ts           ← 🔎 FIND A ROOM: match a typed room number / name, the plan a room is drawn on, its place in words (§12ba)
├── src/pro/RoomFinder.tsx          ← the 🔎 box + list of matches above both maps (§12ba)
├── src/pro/recentPicks.ts          ← ★ Recently used first in the room type / fixtures / department drop-downs; per device (§12ay)
├── src/pro/bulkRoomType.ts         ← ⇄ change the room type of every listed room at once; hand-added tasks kept (§12ax)
├── src/pro/listMerge.ts            ← ⧉ merge from the Room List: only rooms that touch on the floor map, all or nothing (§12av)
├── src/pro/mapLabel.ts             ← what a room says on Max Schedules' map (number / type / name / schedule) and fitting the words to the room (§12au, §12bg)
├── src/pro/schedList.ts            ← THE SCHEDULES TAB'S LIST (§12bg): what each row says, find / filter / sort; the row's hours = the paid clock (§12bh) — schedList.test.ts
├── src/pro/clientValues.ts         ← THE CLIENT'S OWN VALUES (§12bj): read their value workbook, match our room types / floor types / tasks / buildings to it, answer for the exports (+ clientValues.test.ts — a MADE-UP list; never commit the real one)
├── src/pro/heldList.ts             ← A LIST THAT STAYS PUT (§12bk): which rooms a list shows and in what order while the question is the same — a room added or taken away is not a new question (+ heldList.test.ts)
├── src/pro/scheduleSafety.test.ts  ← SCHEDULES ARE NOT UNDONE BY SOMEBODY ELSE'S WORK (§12bl): the 2026-12-17 incident as whole devices against a pretend server — offline Max Space edits, a merge against a reorder, a lost / older last-agreed copy, a page holding an older copy. The rules live in workspaceMerge.ts, syncEngine.ts, syncBase.ts, classicStore.saveClassic and public/storage-room.js
├── src/pro/spaceReport.ts          ← THE SPACE REPORT (§12br): the selection's rooms in five columns, grouped by building · floor, totalled, and the PDF's page layout — spaceReport.test.ts; spaceReportPdf.ts writes the PDF as real text, SpaceReport.tsx is the preview, the tile is on ExportApp.tsx
├── src/pro/printPages.ts           ← WHERE A LONG PRINTED SCHEDULE TURNS THE PAGE (§12bq): paginate() on measured heights — printPages.test.ts; PrintSchedule.tsx (DaySheet) measures and draws the pages, pdfExport.ts (pageFit) puts each on the paper
├── src/pro/emptyGuard.ts           ← §12bv: the sync never sends a main store that lost most of its rooms / schedules (+ emptyGuard.test.ts)
├── src/pro/roomTypeNumbers.test.ts ← §12bu: numbered room types ("(5x)" / "(7x)") are told apart; copies keep the floor-crew rule and their kind
├── src/pro/agentConsoleMore.ts     ← THE AGENT CONSOLE, THIRD BATCH (§12bo): scope.* (the rulebook, Admin only), shift.set, worker.*, department.color, room.split / unmerge, floorcare / sanitation / policing save · delete, and the scope / departments / workload / export reads — agentConsoleMore.test.ts; consoleKit.ts is the handful of tools both halves share
├── src/pro/agentConsole.ts         ← THE AGENT CONSOLE (§12bm, second batch §12bn: sheet / week / tasks / history reads, schedule shift · worker · color · weekend · tasks · duties, room days · tasks · add · copy · merge, history.undo): a JSON list of commands run in one go through the app's own actions, all or nothing (+ agentConsole.test.ts); AgentConsole.tsx is its page, MapsApp.runBatch / window.opsmatrix the way in
├── src/pro/schedColors.ts          ← SCHEDULE COLORS (§12bg): the 32-color palette, a new schedule's color, "give each its own" — schedColors.test.ts
├── src/pro/roomPanelSwitch.ts      ← ▤ Room details on/off: whether a tapped room's panel opens, per map, per device (§12at)
├── src/pro/whereOnFloor.ts         ← 📍 WHERE: a floor's lettered squares, a room's squares in words, the rooms next to it (§12as)
├── src/pro/planFollow.ts           ← the floor map's copy of room outlines follows a split / unmerge / History undo, on every device (§12ar)
├── src/pro/boxSelect.ts            ← drag a box on the map → the rooms inside it + the on/off switch (Departments, Clone, Rename, Max Schedules — §12am, §12an)
├── src/pro/fieldSelects.tsx        ← the shared pickers: Fixtures, Department (＋ New…), Vacuum days, LazySelect for long tables (§12al)
├── src/pro/roomListImport.ts       ← CAD room-list importer: header detect, dept identity, upsert, attach (§12a)
├── src/pro/workload.ts             ← WI aggregation: totals, hierarchy tree, room explanation (§12a)
├── src/pro/WorkloadApp.tsx         ← Workload Intelligence UI, 4 tabs + import button (§12a)
├── src/pro/sheetFile.ts            ← spreadsheet file → raw sheets (lazy same-origin SheetJS)
├── src/bridge/roomTypeSuggest.ts   ← user-triggered Fable room-type suggestions (§12a)
├── scripts/copy-xlsx.cjs           ← vendors SheetJS to public/vendor/ (auto-runs in builds)
├── src/pro/scheduleDoc.ts          ← printed-schedule document builder (§10)
├── src/pro/PrintSchedule.tsx + print.css ← printed-schedule rendering (§10)
├── src/pro/classicStore.ts         ← v7 access, coverage model, setCoverage, CRUD, FLOOR_TYPES, API key, display rectify
├── src/pro/rules.ts                ← rules engine (§6) + breaks config + the once-only preload (§12ah)
├── src/pro/approvedTypes.ts        ← THE approved room types (71, by category) + picker grouping (§12ah)
├── src/pro/RoomTypeOptions.tsx     ← the grouped room-type <option>s every hub picker uses
├── src/pro/pro.css                 ← hub styling (dark slate + teal #0d9488)
├── scripts/fusion-ui.js            ← Classic DOM injections (§7, §12) incl. unified Upload + smart-read flow
├── scripts/fusion-seed.js          ← pre-app demo seeder
├── scripts/make-classic.cjs        ← builds public/classic.html
├── scripts/copy-pdfjs.cjs          ← vendors pdf.js to our origin (auto-runs in build/dev)
├── scripts/copy-vendor.cjs         ← vendors React + ReactDOM + Tailwind 2 (auto-runs in build/dev)
├── vite.fusion.config.ts           ← IIFE build of fusionEntry
├── src/lib/geometry.ts (+ tests)   ← auto-detection pipeline (§8)
├── src/lib/parsers.ts              ← magicplan DXF/CSV parsers (VERBATIM from original importer — frozen)
├── test-fixtures/                  ← Josh's REAL exports (read-only ground truth)
├── src/{App,components,lib,storage,state,auth}  ← old React app (surface C)
└── supabase/migrations/0001_init.sql ← full multi-tenant schema+RLS (unused until Josh makes account)
```

## 15. OPEN ITEMS / NEXT CANDIDATES

- **THE EMPTIED WORKSPACE (§12bv, 2026-12-28)**: ask Josh / his agent — did the restore bring back all 2,521 rooms and 51 schedules; has the notice "can't reach its saved rooms" ever shown on the iPad (and did Try again clear it); any `push_refused` rows in `audit_log`. OFFERED, NOT BUILT (ask): the server keeping earlier copies of the main store (a migration), an automatic daily backup. ON HOLD since that morning, unfinished: the map's schedule list popping in and out and scrolling + the 3D-view notice (commit `79fbd1e`, reverted by `772984a` — revert the revert to pick it up; not yet seen in a browser).
- **NUMBERED ROOM TYPES (§12bu, 2026-12-28)**: not seen on live data. Ask Josh / his agent: (1) do the 5-day rooms now come off Saturday and Sunday on the 7-day schedules, and is that what he wants on each; (2) did any schedule's day bars move enough to need rebalancing; (3) did the agent's three room changes go through on a re-send; (4) is "Corridor (5x)" crossed out for Mopping / Vacuuming on its Scope card (it should be). Offered, not built: show a room type's id in the console's `roomtypes` so an agent can name a type by id.
- **N-804 STAYS RED (§12bs, 2026-12-18)**: cause not known. Ask Josh what the red line at the top of that room's panel says now, or have his agent send `{"do":"room","room":"N-804"}` and read `missing`. If it says nothing is missing and the room is still red, that is a real bug — get a screenshot.

- **THE SPACE REPORT (§12br, 2026-12-18)**: not seen on the real inventory, on paper or on an iPad. Ask Josh: (1) are the five columns and the building · floor grouping what he meant by "finalized"; (2) does he want a department column or grouping, or a signature / "validated on" line; should the 📄 Data export also be cleanable-only (it is every room); (3) should a Scheduler login be able to print it (it sits on the Admin-only Exporting page).

- **PRINTED SCHEDULES (§12bq, 2026-12-18)**: full-size pages now; NOT printed on paper or tried on an iPad here. Ask Josh: (1) does a long schedule now print every page full size from the iPad; (2) is the type big enough on paper — if not, build a "Large print" switch; (3) how long "Making the PDF…" takes on the iPad for a 10-page schedule.

- **CLIENT SCHEDULE EXPORT COLUMNS (§12bp, 2026-12-18)**: Order / Visit / Start Time added, Stop # removed — the client has not seen the new layout. If they had mapped the earlier sample by column position they must re-map.

- **THE AGENT CONSOLE (§12bm–bo, 2026-12-17)**: three batches built and checked here, NOT yet used by Josh's agent or on the live sites. It now reaches Scope, shifts, workers, split / un-merge, floor care / sanitation / policing and the exports as data; what it will never do is listed in §12bo. Not built: a "balance these schedules to within N minutes" command; History for rulebook changes (undo of a Scope change leaves the rate as changed); floor-care Projects. Ask Josh what the agent reaches for and does not find, and whether a Scope change through the console behaved on the real data.

- **SCHEDULES OVERWRITTEN BY AN OLDER COPY (§12bl, 2026-12-17)**: five holes closed; which one the live incident went through is NOT known. Ask Josh after both devices have reloaded and worked at the same time again: did any schedule change by itself? If yes — what each person was doing, on which page, whether more than one tab / the installed app was open, and whether a "couldn't save to this device's storage" message appeared. Not done: the classic pages' own saves (they can still write an older copy from memory); whether a helper schedule should keep a room it has nothing left to do in. Restoring what the incident undid on the live data is for Josh's agent, against its backup.

- **SCREEN JUMPING IN MAX SPACE (§12bk, 2026-12-17)**: the Room List snap-back is fixed; it is NOT confirmed that this was what the partner saw. Ask Josh: (1) is it better; (2) if not — which view (Map / Room List / Explorer), what was tapped just before, does it happen when a box is tapped and the keyboard comes up, and does it happen with the other tablet closed. Next suspects, both needing a real iPad: the on-screen keyboard shoving the page (no `visualViewport` handling anywhere), and the un-zoomed map re-fitting when the room panel opens / closes.
- **THE CLIENT'S OWN VALUES (§12bj, 2026-12-17)**: checked on the demo workspace with the client's real list, NOT on Josh's live schedules. Waiting on the client's answer to the example Josh sends: (1) do they want `area_type` as the Value (machine word) or the Title — both are sent; (2) is the Daily List (one row per room per day, tasks joined with " + ") the shape they want, or one row per TASK per day; (3) which activity is our Trash Pull (their "waste removal" reads as transport from a central area), and what Surface Wiping / Day Porter should be; (4) do they need curtain type / material and occupancy status — the app holds none of them (would be new room fields); (5) their floor types are finer than ours (three) — add theirs as floor types, or keep picking. Ask Josh: should the Schedules export honour the "Include proprietary details" switch (it always carries minutes and times).
- **SCHEDULE NAMES ONLY (§12bi, 2026-12-17)**: the Excel exports still have a "Schedule #" column holding the made-under number (data workbook: the join key; client schedule export: a column beside "Schedule"). Ask Josh whether to drop it from the client export / replace the key with the name. Also ask whether the Schedules list should sort by name by default (it is still the order they were made).
- **THE SCHEDULES TAB + COLORS (§12bg, 2026-12-17)**: not seen on the live workspace or an iPad. Ask Josh: (1) is the short list what he wanted, and are the rows the right things to read at a glance; (2) which other filters he reaches for (department? worker?); (3) did he press "Give each its own color", and can he tell the 32 apart on the iPad; (4) is Rooms show → Schedule useful on the map. Not done: the same `title=` sweep for the rest of `MapsApp.tsx`; a Department filter; grouping the list by shift or building.
- **ELEVATOR LOBBIES (§12bf, 2026-12-16)**: not seen on the live workspace. Ask Josh: (1) did his elevator lobbies turn into the room type Elevator Lobby (History has the line) — any that did not are typed something other than Lobby or are not named "elevator lobby", and he retypes those (⇄ Change room type); (2) should plain Lobbies / Vestibules / Skyways be broken out the same way; (3) do the elevator lobbies now show in Max Floor Care, and are the schedules that held them right without the floor work.
- **FIXTURE TIME (§12be, 2026-12-16)**: not seen on the live workspace. Ask Josh: (1) is Shower Room right at 3 a fixture (he said "rest room"; it is one box in Scope); (2) do the bigger room and schedule totals look right, and are any schedules now over their hours; (3) rooms from the old magicplan / AI imports carry a GUESSED fixture count that now adds time — does he want those guesses cleared to 0, or the count flagged "not walked"; (4) should different kinds of fixture (toilet vs sink) ever count differently — today it is by room type only.
- **THE APP STAYS WHERE YOU WERE (§12bd, 2026-12-16)**: not seen with two real tablets or on an iPad. Ask Josh: (1) does the page still restart while his partner works — and if so, which page was he on and what was the partner doing; (2) after the iPad reopens the app, is he back on the same floor / room / list; (3) is coming back zoomed-in on a floor what he wants, or should a floor re-fit when he returns to it; (4) does he want Rover Mode, a half-built floor-care schedule or Scope's unsaved changes to survive a restart too.
- **🏛 DEPT OUTLINES (§12bc, 2026-12-16)**: not seen on the live workspace. Ask Josh: with Dept outlines on, does the schedule map still hang or go "This page isn't responding" — and if so on which floor, doing what.
- **THE SPEED-UP (§12bb, 2026-12-16)**: measured only on a made-up workspace in the build container — NOT on the live workspace or an iPad. Ask Josh: (1) is tapping rooms on the schedule map and opening the Schedules tab fast now on both iPads; (2) what, exactly, is still slow (which page, which tap) — the remaining known costs are listed in §12bb; (3) anything that looks different or wrong since (nothing should).
- **DAY-BY-DAY SCHEDULES (§12az, 2026-12-15) — STEP 2 IS OWED**: the weekend-coverage builder (Josh agreed to it as the second release; read the blocker in §12az first — one primary schedule per room). Step 1 is not seen on the live workspace or an iPad. Ask Josh: (1) do the day bars and the stack read right on a real schedule; (2) is "ticked = literally the same, 5x rooms included" what he meant by the check-off; (3) balanced by minutes can put two once-a-week tasks on Tuesday and none on Monday when Monday is already heavier — is that what he wants, or one-a-day; (4) does he need to hand-pick WEEKS for every-other-week / monthly tasks (today: one day, tagged, counted in full); (5) did any live schedule that already had day bubbles change its print unexpectedly.

- **! NOTES · ROOM PANEL · ★ RECENTLY USED (§12ay, 2026-12-15)**: not seen on the live workspace or an iPad. Ask Josh: (1) does the ★ group read well in the iPad's own picker; (2) is the panel short enough on his iPad in both orientations, and does the sticky Save sit right in the slide-up sheet; (3) should a schedule's note print anywhere (today: no); (4) does he want the note mark in the 3D view.

- **⇄ CHANGE ROOM TYPE (§12ax, 2026-12-15)**: not seen on the live workspace, an iPad or the Scheduler login. Ask Josh whether the 5X conversion went through on a real floor, and whether he wants the same mass change for floor type / department / priority, or from a box drawn on the Map View.

- **↻ ROUNDS (§12aw, 2026-12-15)**: not seen on the live workspace or an iPad. Ask Josh: (1) did a start-of-shift / set-time round land where he expected on a real schedule; (2) does he want the built-in Trash Pull itself to go on rounds in rooms whose General Clean includes it (today: warned, stays with the clean — he makes "Initial trash pull" / "Refresh" tasks instead); (3) does a round need a different time per schedule or shift (today the time belongs to the task). The briefing prompt written for his agent earlier the same day (scratchpad, not in the repo) predates rounds and the Room List merge.

- **⧉ MERGE FROM THE ROOM LIST (§12av, 2026-12-15)**: not seen on the live workspace, an iPad or the Scheduler login. Ask Josh: (1) did his agent merge a corridor from the list; (2) does a refusal ever name rooms that DO touch on his CAD floors (walls drawn thicker than 2 ft) — if so, get the floor and room numbers before loosening anything. Also offered and still open: **the Excel re-upload does not round-trip** on rooms that came from a floor plan (a changed name/number makes a second room with no shape; a changed non-blank value is ignored) — found 2026-12-15 by running `importRoomList` on plan-shaped rooms; the fix offered is to match on the file's Internal Handle = the room's own id, let the file's values win, and preview first. Josh has not said yes.
- **BUILDING-SYSTEMS ROOMS (§12ap, 2026-12-10)**: not seen on the live workspace. Ask Josh: (1) after reopening, are plumbing / fire alarm / electrical / data rooms a solid dark grey and in the department Mechanical; (2) did any room get filed that should NOT have been (a name the list reads wrongly) — the fix is a word in `systemsNames.ts`, and he can simply change the room back by hand (it sticks); (3) does he want Shell Space / Roof in Mechanical too (left out on purpose).
- **HISTORY (§12aq, 2026-12-10)**: not seen on the live workspace or with the real Scheduler login. Ask Josh: (1) does **History** show in his menu and NOT in his partner's; (2) do his partner's changes show up in his list with their name; (3) try ↶ Undo on a small change. Next candidates if he wants more: Scope changes in the log, "undo everything this person did today".
- **ROOM NAME / TYPE CLEAN-UP BY JOSH'S AGENT (2026-12-11)**: floors 11, 10, 9, 8, 5, 4, 3, 2 — the agent proposes, Josh approves, the agent applies (Room List + ✎ Rename with `{number} Office`-style patterns). Waiting on Josh: add approved types "Soil Utility" and "Clean Utility"? (not on the approved list today). Floors 12–14 → Shell Space is the same agent's job.
- **📍 WHERE (§12as, 2026-12-10)**: not seen on the live workspace. Ask Josh: (1) did his agent find the right corridor pieces with it; (2) are ten squares fine or does he want them smaller on big floors. Offered, not built: **merge from the Room List** (tick the pieces, one button) so an agent never has to tap the map; the square shown in the Map View's room panel.
- **FLOORS 12–14 → SHELL SPACE (2026-12-10)**: Josh's agent is to do it in the Room List (Room type Shell Space, Floor type Hard — unfinished, Cleanable unticked); instructions were given in chat. A "change all listed rooms" button was started and dropped at his word — offer it again if the agent finds row-by-row too slow.
- **▦ SPLIT + ⤺ UNMERGE (§12ar, 2026-12-10)**: not seen on the live workspace, an iPad or the Scheduler login. Ask Josh: (1) are the squares easy to tap on the iPad, or should they start bigger; (2) is "the new rooms stay on the same schedules" right; (3) does ⤺ Unmerge bring a merge back the way he expects. Offered, not built: ＋ Draw a room where the CAD has nothing; carve a corridor by typing its width; unmerge for merges made before 2026-12-10 (no memory exists — Split is the way).
- **THE PRELOAD (§12ah, 2026-12-08)**: not seen on the live workspace. Ask Josh to look at Scope → Break and lunch times (six rows, one pair per shift — if he sees his old three, he had changed them and they were left alone on purpose) and Admin Settings → Shifts (2nd Shift 4:00 PM–12:30 AM). Open questions for him: keep or delete the 7 room types "Not on the approved list"; whether the questionnaire's frequencies should go in now (Scope → set up from an intake form) or with processes later.
- **DRAG TO SELECT (§12am + §12an, 2026-12-09)**: starts ON, and works in Departments, Clone, Rename and the Max Schedules map. Not tried on a real iPad — still to hear from Josh: does one finger draw the box and two fingers move the map there. Boxed rooms go on a schedule in floor-plan order (not walking order); a box never moves a room off another schedule — change either if Josh asks.
- **ROOM LIST / PICKERS / ROVER CANCEL / CLOSETS (§12al, 2026-12-09)**: not seen on the live workspace or a real iPad. Asked of Josh: (1) do the drop-downs in the Room List open with every choice on the first tap on the iPad; (2) did he also mean the Max Schedules Rooms tab by "list views"; (3) is "☰ List these rooms" what he meant by a filter to view the filtered spaces; (4) should ✕ Cancel & Exit also undo rooms already saved on the walk (it does not).
- **ROOMS EVS DOES NOT CLEAN (§12ak, 2026-12-09)**: not seen on the live workspace. Asked of Josh: (1) reopen the app — shell / mechanical / electrical rooms should no longer be red in Max Space or carry a ⚠ in Max Schedules; (2) DONE in §12al — he said yes, the closets are switched; (3) whether the minutes on these rooms' map labels should go.
- **⧉ MERGE FOR THE SCHEDULER + CORRIDORS (§12aj, 2026-12-09)**: not confirmed on the real workspace. Asked of Josh: (1) partner closes and reopens the app — ⧉ Merge should be on his Map View; (2) merge a floor's corridors (tap the one that stays, then each other one); (3) if a merge made on the partner's iPad looks wrong on Josh's map after a sync, say which floor. If CAD floors still "don't come in neat", get ONE example floor (screenshot) before changing how walls are drawn.
- **ROVER MIC STILL GOING DEAF (§12ao, 2026-12-09 night)**: the app no longer restarts a running session (room change, ✓ Confirm → next room, tap after a quiet spell, drop-downs), and does not switch the mic straight back on after a long silence. NOT confirmed on a device. Asked of Josh, again: next time it is green and deaf, tap 📋 "Mic acting up? Copy what the mic heard" and paste it. Do not guess at the mic again without that text.
- **ROVER MIC ON THE TWO REAL IPADS (§12ai, 2026-12-09)**: the interruption fix and the partner's-iPad help are NOT confirmed on a device. Asked of Josh: (1) on the partner's iPad, read what the amber box says and do its steps (Dictation on; Notes check; Safari instead of the icon); (2) if either iPad still fails, tap 📋 "Mic acting up? Copy what the mic heard" and paste it — do not change the mic again without that text.
- **FLOOR CONVERTER ON THE IPAD**: `jwakely08/opsmatrix-floor-converter` branch `claude/ipad-web-app` (private web app, passcode gate, installable) is built and pushed but NOT hosted — needs a Cloudflare Pages project (production branch `claude/ipad-web-app`, build `npm run build`, output `dist`, secret `TEAM_PASSCODE`).
- **GO-LIVE 2026-12-07 — see §12af**: Josh must (0) switch on the `create-teammate` function in each Supabase project if he wants ＋ Add a teammate (SETUP_PRODUCTION.md §5.5), (a) run `0007_scheduler_login.sql` on the staging then production Supabase, (b) create the partner's user + a Scheduler invite code, (c) Add to Home Screen on both iPads and sign in from the icon. Until (a) is run the app still works, but a scheduler is held only by the app, not the database.
- **BEFORE MONDAY 2026-12-07 (go-live with a partner) — see §12ad, §12ae**: (0) Josh's decision 2026-12-05: the web/sign-in version, AI off, schedule-building only — built (§12ae), needs the merge below to reach a site; (1) merge `claude/quirky-darwin-1p37cd` → staging; (2) run migration `0006_push_workspace.sql` on the staging Supabase, then production; (3) find out which site Josh's iPad opens and where his real data lives — if it is the no-sign-in site, download a backup there (Scope → Data backup) and restore it in the sign-in site; (4) production (`opsmatrix.pages.dev`) appears stuck on 2026-09-01 — get it deploying again; (5) invite the partner (supervisor); (6) both tablets, same floor, ten minutes in Rover on staging — voice and sync on real iPads; (7) on the PC: check for unpushed work.
- **Mapping accuracy** ("the accuracy of creating the matrixes") — Josh raised it 2026-12-05 without specifics; not touched. Needs one real example: which file, what came out wrong (rooms missing / wrong shape / wrong square footage), and which path (CAD drawing, PDF or picture read by Max, magicplan).
- PRs #80 (Help from Claude) and #52 (Schedule Matrix): bring up to date and merge, or close.

- **Max Policing needs its real spec** (2026-08-31): the shell ships (room eligibility, non-floor-care
  passes, timing, ship-to-schedules). Josh still owes the frequency model (passes per day), cart
  stocking and coverage windows.
- **The role matrix** (admin / director / manager / supervisor) — Josh said he'd explain it later.
  Today only `canEditFormula` (owner|director) gates the general formula and the General Clean delete.

- **Josh demos to a potential client** — the demo link must stay pristine; bump the seed stamp whenever the demo should refresh on his devices.
- Non-space task instances count toward schedule totals in the HUB legend/cards; Classic's own schedule cards count room minutes only (known, communicated).
- Sidebar add-flow: dropdown was fully replaced by the tap-list; Josh may still ask for a compact variant.
- Multi-floor "stacking" floor picker exists (`.floorstack`, shows when >1 plan) but has never seen real multi-floor data.
- ~~Printing is probably the next real gap~~ — **DONE 2026-08-12**: native printed schedules in the hub (§10). Classic's original Visual/Legacy Builder screens remain unreachable via nav (rewired), which is fine now.
- The AI plan reader (§11) has been verified on Josh's real architect's sheet, but more real-world plans will shake out edge cases; the coordinate-scale rescue and zone-wrapper pruning exist because real model answers needed them.
- **Floor Care follow-ups (Josh-acknowledged)**: map-view room picking inside the Floor Care builder (list view works; the greyed-out interactive map mode from his spec is not built); per-technician printed sheets for multi-tech schedules; a manufacturer SWEEPER spec sheet (none provided — Machine Sweeping is custom-entry only until one drops in).
- **Device layouts**: iPhone pass shipped + real-device fixes (§12d); iPad has only the gentle middle breakpoint — a dedicated iPad pass is future work. Josh tests on his real iPhone and reports; expect more small tap-target/spacing tuning.
- The 20.6 sq ft closet reads 18.1 from geometry (threshold convention) — explained, accepted.
- Old React app (surface C) still deployed at `/` with its own demo; candidate for retirement to avoid confusion.
- Privacy note (flagged to Josh): the repo is public and contains his real home scan + it's visible in the public demo. The Akron hospital CAD workbook used to build/verify the room-list importer was deliberately NOT committed (real hospital data, public repo) — keep it out.
- ~~The ARCHIVE loads React 18.2 + Tailwind 2 from cdnjs~~ — **DONE 2026-08-24**: React, ReactDOM (production UMD, from the repo's own react 18.3 dependency) and Tailwind 2.2.19 (devDep alias `tailwindcss-v2`) are vendored by `scripts/copy-vendor.cjs`; `make-classic.cjs` rewrites all four cdnjs tags and fails the build if any CDN reference survives. classic.html is now fully self-hosted (hard rule 7 complete).
- Supabase/multi-user path exists only in surface C; if Classic needs multi-user, that's a big future project.
- **Post-launch UX backlog (Josh, staging smoke test 2026-08-28)**: ~~consistent one-step "back" affordance across screens~~ — **DONE 2026-08-28** (§12f universal back button); an undo for edits (explicitly deferred until after launch); Sentry on classic.html (hub-only today); Hey Max VOICE on the staging domain reported not picking up — first suspect is the browser's mic permission for the new origin (padlock icon → allow microphone), `Permissions-Policy: microphone=(self)` already allows it; verify before treating as a code bug.

## 16. HARD RULES (violate none of these)

1. `opsmatrix-v5-maxplans.html` is read-only, forever.
2. `test-fixtures/*.dxf|csv` are Josh's real exports — never regenerate, never substitute, never "fix" them. CSV numbers are ground truth for validation only.
3. `cleanableSqFt`/interior area is the only number in workload math; gross is display-only.
4. No hover tooltips anywhere. Motion 150–250ms eased. Plain language over jargon.
5. Never claim success without running the tests and verifying in the browser; report failures honestly (Josh explicitly audited honesty once — see §8 history note).
6. Commit + push only when green; every push goes live.
7. Never commit, bundle, or default an API key; never load third-party scripts from a CDN into pages that hold the key (vendor them, like pdf.js).
8. This repo is PUBLIC: no client names, building or campus names, real room numbers, room lists, people's names or contact details, and no file Josh uploads, ever — tests and docs use made-up names (§12bt).
9. No command or button that deletes rooms, floors or buildings is added to the Agent Console (Josh, 2026-12-15: "I would never ask to remove rooms from the program").
10. Never ask Josh for a password, sign-in code, passcode or API key, and never accept one in chat.
