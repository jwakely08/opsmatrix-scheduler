# OpsMatrix — the complete guide for an AI agent user

*Written 2026-12-09 from the app's own screens and code; brought up to date with every release since — last checked 2026-12-28, and it describes the app as released on 2026-12-28. Every button name below is spelled the way the screen spells it. If the screen in front of you disagrees with this guide, trust the screen and tell Josh.*

You are an AI agent operating **OpsMatrix** for Josh Wakely and his partner. This guide tells you what the app is, where everything lives, how each feature works, and how to carry out the jobs you will be asked to do. Read sections 1–5 before you touch anything; use the rest as a reference.

If you are running the app **locally on Josh's own machine through scripts**, also read `OPERATOR.md` — it has the machine-specific setup and the offline rules for that way of working.
If you were asked to **change the app's code**, stop: that is a developer's job — read `HANDOFF.md` instead.

---

## Contents

1. What OpsMatrix is
2. Rules you never break
3. Where it runs, who can do what, and working offline
4. How the screens are laid out
5. The ideas everything is built on
6. Max Space — the room inventory
7. Rover Mode — validating rooms on a walk
8. Bringing floors in — ⬆ Import and the Calibration Editor
9. Max Schedules — building the cleaning schedules
10. Printing and exporting a schedule
11. Max Floor Care, Max Sanitation, Max Policing
12. Scope — the rulebook (Admin)
13. Workload Intelligence, Exporting, History, Admin Settings, Max Team
14. Pages that exist only in the full product
15. Step-by-step playbooks
16. What the messages mean, and what to do
17. Appendix for agents that drive a browser by script
18. Known limits — say these plainly when they matter

---

## 1. What OpsMatrix is

OpsMatrix is an internal tool for hospital **EVS (Environmental Services — housekeeping)**. It does one chain of work:

1. **Floors come in** — a CAD drawing, a room list spreadsheet, a scan, or a picture/PDF of a floor plan.
2. **Every room is checked ("validated")** — number, name, room type, floor type, fixtures, department, square feet.
3. **Cleaning time is worked out** for every room from its room type and size, using industry rates (ISSA).
4. **Schedules are built on the floor map** — tap rooms onto a schedule until a shift is full.
5. **Schedules go out** — a printed daily sheet, a PDF, or Excel files.

Since 2026-12-08 it is used **only by Josh and his partner, on iPads**, to build a space inventory and schedules. It is not shown to clients.

**How it should feel:** a 60-year-old EVS manager who barely uses computers must be able to run it without training. When you explain anything to Josh, use plain words, one step at a time, and name the button exactly as it appears.

**Names you will hear**

| Name | What it is |
|---|---|
| **Max** | The brand word on every section ("Max Space", "Max Schedules"). In the full product "Max" is also an AI assistant; on the live sign-in sites the AI is switched off. |
| **The hub** | The main app (address ends in `maps.html` or `/maps`). Almost everything you do is here. |
| **Classic** | The older part of the app (address ends in `classic.html`). On the live sites you only need it for **Max Team** and **Admin Settings**. |
| **Matrix / floor map** | The drawing of a floor made of room outlines. |
| **Scope** | The rulebook: room types, tasks, rates, breaks. |
| **Validating space** | Checking and completing every room's details. |

---

## 2. Rules you never break

1. **Never guess a value.** If Josh did not give you a room type, floor type, square footage or department, leave it blank and report it. A blank shows up as "Needs attention"; a wrong value hides.
2. **Ask before anything that removes or replaces work.** That means: deleting a room, floor map or building; **Restore from a backup…**; **Import JSON**; **Clear All Data**; **Reset to healthcare standards**; deleting a schedule, a room type or a task; signing out with unsent work. State what will be lost, then wait for a yes.
3. **Back up after every block of work, not only before big changes.** On 2026-12-28 a backup downloaded the night before was the only thing that brought 2,521 rooms and 51 schedules back after one device emptied the organization's copy. The app now has two locks against that (a device that cannot read its saved rooms shows *"This device can't reach its saved rooms right now"* and does not start; and the sync refuses to send a copy that has lost most of its rooms or schedules, puts the organization's copy back, and says so on the sync badge) — but the server keeps no earlier copies, so the downloaded file is still the only way back. If you ever see either message, change nothing, tell Josh, and check `audit_log` for a `push_refused` row.
3b. **Back up before a big change.** Before a bulk rename, a large merge session, an import onto existing floors, or any Scope change, download a backup (Scope → **Data backup** → **💾 Download backup**). This needs the Admin login.
4. **Preview, then act, then check.** Bulk tools (Rename, Clone, Merge, Departments) show what will change. Read the preview. Afterwards confirm the result on screen and remember where **↶ Undo** is — it only takes back the *last* action.
5. **No secrets in chat, ever.** Never ask for, repeat or store a password, passcode, sign-in code or API key. If a sign-in is needed, Josh types it himself. Never enter an API key into the app.
6. **Client data is private.** Room lists, plans, schedules and people's names belong to a hospital. Do the work in the app; report **counts and file names**, not data dumps. Never paste client data into another website or service.
7. **Stay inside your login.** If a button is missing, your login is not allowed to use it. Do not look for another way in; tell Josh what was needed.
8. **No hover hints.** Josh's rule for the app is that nothing depends on hovering. Never tell him to "hover over" something. Everything is tap or click.
9. **Report honestly.** Say what you did, what you saw afterwards, and what you could not check. If something failed, quote the message on screen.
10. **Don't touch the developer side.** No code changes, no commits, no database or hosting dashboards. Those belong to a developer session (or to Josh's browser agent for dashboards).

---

## 3. Where it runs, who can do what, and working offline

### 3.1 The sites

| Site | Sign-in | What it is | Use it for |
|---|---|---|---|
| `https://opsmatrix.pages.dev` | Yes | **Production — the real workspace.** Schedules edition (see 3.2). | Real work |
| `https://staging.opsmatrix.pages.dev` | Yes | Staging — same edition, for trying a new release first. | Only when Josh says |
| `https://jwakely08.github.io/opsmatrix-scheduler/` | No | The full product with nothing signed in. Data stays in that one browser. Add `classic.html?demo=1` for a small made-up hospital. | Practice, demos — **never real client work** |
| `http://localhost:5173` | No | The app running on Josh's own machine (`npm run dev`). | Scripted/offline work per `OPERATOR.md` |

On the sign-in sites the hub's address is `/maps` (the older `maps.html` address still works).

### 3.2 Two editions of the same app

- **Schedules edition** (both sign-in sites): **no AI anywhere**, and only the pages needed for inventory and schedules. It opens on **Max Schedules**.
  - In the menu: Max Space, Max Schedules, Max Floor Care, Max Sanitation, Max Policing, Max Team, Workload Intelligence, Scope, Exporting, History, Admin Settings.
  - Not in the menu: Dashboard, Max Calendar, Max Inspections, Max Logs, Max Reports, Max Notes, Ask Max.
  - Anything that used AI is gone or done by hand: there is no "Max reads a picture/PDF", no "✨ Max draws the rooms", no "Ask Max about unclassified names", no reading of a client's schedule template. A picture or PDF plan can still come in, but its rooms are traced by hand in the Calibration Editor.
- **Full product** (the no-sign-in site and local runs): everything above plus the AI assistant and the management pages. Section 14 lists them briefly.

**CAD files, room lists, scans, Rover, schedules, printing and every export never used AI** and work the same in both editions.

### 3.3 The logins

| The app calls it | Can do | Cannot do |
|---|---|---|
| **Admin** (Josh) | Everything. | — |
| **Scheduler** (his partner) | Edit any room's details · **⇄ Change room type** (many rooms at once, Room List) · **＋ Add Room** · **🚙 Rover Mode** · **⎘ Clone** · **✎ Rename** · **🏷 Departments** · **⧉ Merge** (on the map, and **⧉ Merge rooms** in the Room List) and **▦ Split** on the map · build and edit schedules · Max Team's roster. | Scope · Admin Settings · Workload Intelligence · Exporting · **History** · backup / restore · **⬆ Import** · Calibration Editor · Floor Plans · deleting rooms, floor maps or buildings · a building's picture. |
| **View only** | Look. | Change anything. |

A Scheduler's tablet also refuses these at the sync: if a room is deleted or a setting changed on a Scheduler login, the app puts it back and the status pill says *"↩ This login can't delete rooms or change settings — … put back"*. A merge is not a delete and goes through.

Admin sign-in needs two-step verification. You will never handle either step.

### 3.4 The status pill (sign-in sites)

A small pill on the screen shows the sync state. Read it before and after real work.

| Pill says | Meaning |
|---|---|
| **☁ Saved to your organization** | Everything on this device is uploaded. Safe to stop. |
| **☁ Saving…** | Uploading now. Wait. |
| **📴 Offline — your work is saved on this device and uploads when you're back online** | No connection. Keep working; nothing is lost. |

Tap the pill to see who is signed in and as what, "Last in step with your organization: …", **✓ Ready to work offline on this device**, and (Admin only) **＋ Add a teammate**.

### 3.5 Two tablets at once, and offline

- Both people can edit at the same time. Changes are combined **room by room and field by field** roughly every 8 seconds — nobody is asked "mine or theirs". If both change the very same field, the device that is syncing keeps its own value.
- **Schedules are not undone by the other person's room work** (since 2026-12-17). Editing a room's details in Max Space changes its times on the schedules it is on and nothing else — it does not move the room, change a schedule's order, or bring back a schedule the other person deleted. A room **merge** takes the merged room off its schedules (the room that stays takes its place) and leaves the order of the rest alone. If you reorder a schedule while the other person merges a room on it, the result is your order without the merged room. A deleted schedule comes back only if the other person was working on that schedule itself (renamed it, added rooms, reordered it) before they heard of the delete.
- **Reload each device once after an app update** before two people work at the same time; a page left open from before the update still runs the old rules.
- Two pages of the app open on one device (two tabs, or the installed app beside the browser) show the same data — a save in one appears in the other by itself.
- A tablet with no signal keeps working for as long as needed and uploads by itself when it reconnects.
- **Do not sign out while the pill says anything other than "Saved to your organization".** Signing out removes the workspace from the device; unsent work would be lost (the app shows a hard "STOP — … NOT been uploaded" warning first — treat it as a no).
- Floor maps, Scope and the Calibration Editor's drawings travel only from an Admin device. When a Scheduler merges rooms, the rooms travel and every device redraws its own floor map to match.
- **The other person's changes never restart your page** (since 2026-12-16). They appear where you are: the room you have open stays open, the map stays at its zoom, what you are typing stays in its box, a list stays where you scrolled it. This holds for everything that syncs — rooms, schedules, duties, floor-care schedules, routes, floor plans, Scope. The one exception is the two classic pages (**Max Team**, **Admin Settings**): they still reload to take changes in, and come back to the same page.

### 3.6 The Agent Console — many changes in one go, no clicking

**Use this instead of clicking for almost everything: building, reordering or checking schedules, room details and tasks, adding / merging / splitting rooms, Scope (the rulebook), shift hours, workers, floor-care / sanitation / porter schedules, reading the exports, and undoing a change.** It is the same data and the same rules as the screens — the minutes, the duties and the days follow exactly as they do after a tap — sent as one list.

- **Where:** the left menu → **Agent Console** (address `maps.html#console`). Admin and Scheduler logins have it; a view-only login does not.
- **How:** put a JSON list of commands in the **Commands** box (`textarea.ac-in`), press **▶ Run** (`button.ac-run`), read the **Answer** box (`textarea.ac-out`). **Check only — don't save** (`button.ac-check`) works everything out and saves nothing. **Show every command** prints the full list with examples.
- **If you can run script in the page**, skip the box: on ANY hub page `window.opsmatrix.run(commands)` returns the same answer as an object; `window.opsmatrix.check(commands)` is check-only; `window.opsmatrix.help()` is the command list.
- **All or nothing.** If one command in a list cannot be done, NONE of the list is saved; the answer's `error` names the command and the reason, and the commands after it are marked "not run". Fix it and send the whole list again.
- **One History entry per saved list** ("Agent console: N changes"). One ↶ Undo on the History page takes the whole list back. Send related changes as ONE list for that reason.
- **Nothing is guessed.** A room is named by its room number; when a number is used in more than one building or floor the command is refused and the answer lists each one with its id — add `"building"` / `"floor"` to the command, or name the room as `"id:<room id>"`. A schedule is named by its name (or id).
- **The answer:** `{ ok, saved, checkOnly, changes, results: [ { n, do, ok, said, data, error } ] }`. `saved: true` means it is on the device and syncing; `changes` counts the commands that changed something ("already so" does not count).

**Reading** (never changes anything):

| Command | What comes back |
|---|---|
| `{"do":"summary"}` | number of rooms, schedules, cleaned rooms, cleaned rooms on no schedule |
| `{"do":"schedules"}` | every schedule: `name`, `id`, `shift`, `worker`, `days`, `rooms`, `where`, `hours` **of** `of` (the paid clock, same as the Schedules tab), `over`, `dayMinutes` per day when planned by day, `note` |
| `{"do":"schedule","schedule":"102"}` | the same (with `color`, `weekendSame`, `duties`), plus `roomList`: its rooms IN ORDER (`stop`, `number`, `name`, `type`, `minutes`, `floor`, `department`, `id`, and what THIS schedule does there: `generalClean`, `tasks`) |
| `{"do":"sheet","schedule":"102","day":"Mon"}` | that day's printed running order with clock times: `starts`, `ends`, `stops` (`at`, `what` = room / break / duty / round, room `number`, `tasks`, `minutes`), `totals` (`paidMinutes` of `paidShiftMinutes`, `over`). Leave `day` out for everything on one sheet |
| `{"do":"week","schedule":"102"}` | a day-planned schedule's week: `minutes` and `rooms` per day, and `canMove` — ONLY the rooms / tasks that are not done every running day, each with the `days` it is on, the days it `couldBe` on, and `pickedByHand` |
| `{"do":"rooms","where":{…},"limit":500}` | rooms matching a filter. `where` takes any of `building`, `floor`, `department`, `type`, `floorType`, `schedule` (a schedule's name, or `"none"`), `search`, and `"attention":true` (only the rooms that are red in Max Space) |
| `{"do":"unassigned","where":{"floor":"3"}}` | rooms EVS cleans that are on no schedule |
| `{"do":"room","room":"N-101"}` | one room, every detail: the schedules it is on, `onFloorMap`, its extra `tasks`, `doneBy` (each schedule: `generalClean`, `tasks`) and `nobodyDoes`. **Why a room is red in Max Space:** `redOnMap` and `missing` — exactly what the map goes by (`room number`, `room type`, `floor type`, `square feet`); `cleanedByEvs: false` means it is dark grey and never red. **A room type of "Other" counts as no room type; square feet of 0 counts as none.** If the command is refused because two rooms share the number, one of them may be the red one |
| `{"do":"roomtypes"}` | the room types and floor types that `room.set` accepts |
| `{"do":"tasks"}` | every task a room can have (`id`, `name`, `floorCare`) and every duty a schedule can have (`name`, `minutesEach`, `when`) |
| `{"do":"shifts"}` · `{"do":"workers"}` | the shifts with their hours · the workers on file |
| `{"do":"history","limit":30}` | the saved changes, newest first: `id`, `at`, `who`, `what`, `detail`, `canUndo` (and `why` not) |

**Changing:**

| Command | What it does |
|---|---|
| `{"do":"schedule.create","name":"118","shift":"1st Shift","days":["Mon","Tue","Wed","Thu","Fri"],"rooms":["N-101","N-102"]}` | a new schedule (rooms and days optional) |
| `{"do":"schedule.rename","schedule":"118","name":"118 East"}` | |
| `{"do":"schedule.delete","schedule":"118"}` | its rooms are on no schedule afterwards |
| `{"do":"schedule.days","schedule":"102","days":["Mon","Tue","Wed","Thu","Fri","Sat","Sun"]}` | the days it runs |
| `{"do":"schedule.weekend","schedule":"102","same":true}` | the weekend switch on a 6- or 7-day schedule: `true` = Saturday and Sunday like a weekday, `false` = the lighter weekend |
| `{"do":"schedule.evenout","schedule":"102"}` | ⚖ Even out the days (days picked by hand stay) |
| `{"do":"schedule.shift","schedule":"102","shift":"2nd Shift"}` | its shift — the hours and breaks follow (`shifts` lists them) |
| `{"do":"schedule.worker","schedule":"102","worker":"…"}` | the worker named on it (`workers` lists them; empty clears) |
| `{"do":"schedule.color","schedule":"102","color":"#1f77b4"}` | its color; the answer says if another schedule has the same one |
| `{"do":"schedule.note","schedule":"102","text":"…"}` | the schedule's note (empty text clears it) |
| `{"do":"schedule.add","schedule":"102","rooms":["N-101"],"after":"N-100"}` | puts rooms on. At the end, or `after` / `before` a room, or `"first":true`. A room another schedule already cleans is LEFT OUT and listed in `leftOut` — add `"move":true` to move it |
| `{"do":"schedule.move","rooms":["N-101"],"to":"103","after":"N-200"}` | moves rooms onto a schedule from wherever they are |
| `{"do":"schedule.remove","schedule":"102","rooms":["N-101"]}` | takes rooms off |
| `{"do":"schedule.order","schedule":"102","rooms":["N-103","N-102"]}` | reorders: the rooms listed go FIRST in that order, the rest keep their order after them (or `after` / `before` a room, or `"end":true`). Rooms must already be on it |
| `{"do":"schedule.set","schedule":"102","rooms":[…],"move":true}` | makes the schedule EXACTLY these rooms in this order: others come off, missing ones go on. The quickest way to lay out a whole schedule |
| `{"do":"schedule.tasks","schedule":"102","rooms":["N-101"],"generalClean":true,"add":["High Dusting"]}` | what THIS schedule does in a room: `generalClean` true / false, and `tasks` (the whole list) or `add` / `remove`. The task must be one the room has. Only one schedule does a room's General Clean — giving it here takes it from the other. A room not on the schedule yet is put on it for just what is named: that is how a second schedule helps in a room |
| `{"do":"room.days","schedule":"102","rooms":["N-101"],"days":["Mon","Wed","Fri"]}` | the days a room is done on a day-planned schedule; with `"task":"High Dusting"` the days of that one task. `"auto":true` hands the choice back to the app. Only for what `week` lists under `canMove` |
| `{"do":"duty.add","schedule":"102","duty":"Discharges","count":2}` | a schedule's non-room work. Also `duty.count` (change how many) and `duty.remove`. History does not record duties — take one off with `duty.remove` |
| `{"do":"room.tasks","rooms":["N-101"],"add":["High Dusting"]}` | the EXTRA tasks a room needs: `set` (the whole list), `add`, `remove`, or `"auto":true` (what its room type and floor give it). Takes `room`, `rooms` or `where`. A task the room type's General Clean already includes is left out and listed. Schedules that have the room follow |
| `{"do":"room.add","roomNumber":"N-150","roomName":"…","building":"…","floor":"…","department":"…","roomType":"Office","floorType":"Carpet","squareFeet":120,"fixtureCount":0}` | a new room, the same as ＋ Add Room (no shape on a floor map). The same list can then `schedule.add` it. A number already on that floor is refused |
| `{"do":"room.copy","room":"N-101","roomNumber":"N-151"}` | a copy of a room's details under a new number (on no schedule, no shape) |
| `{"do":"room.merge","keep":"C401","rooms":["C402","C403"]}` | several rooms become ONE, as the Room List's ⧉ Merge does: same floor map, and each must touch the room that stays, directly or through the others. Refused otherwise (then nothing in the list is saved). Slower than other commands — a few tenths of a second each |
| `{"do":"history.undo","id":"<id from history>"}` | takes ONE saved change back, exactly as ↶ Undo on the History page does. Must be the only change in its list (reads may go with it) |
| `{"do":"room.set","rooms":["N-101"],"set":{"roomType":"Exam Room","fixtureCount":2}}` | room details. Takes `room`, `rooms`, or `where` (the filter above — every room it finds). `set` takes `roomName`, `roomNumber`, `roomType`, `floorType`, `department`, `squareFeet`, `fixtureCount`, `priority` (1 / 2 / 3), `cleanable` (true / false) |

**A good way to work:** `schedules` → `schedule` for the ones you are changing → build the list of changes → **Check only** → **Run** → `schedule` again to confirm. A whole building's schedules can go in one list.

**More reading:**

| Command | What comes back |
|---|---|
| `{"do":"scope"}` | the whole rulebook: `general` (productive minutes, the account's General Clean list), every room type (`method`, `rate` in sq ft per hour, `fixedMinutes`, `fixtureMinutes`, `frequency`, `cleanable`, `generalClean`, `autoTasks`, `taskFrequency`), `tasks` (with `rounds`), `duties`, `breaks`, the `procedure`, and the `howOften` and `categories` lists it accepts |
| `{"do":"departments"}` | every department: `color`, whether it was `picked` or is automatic, how many `rooms` |
| `{"do":"workload","by":"floor"}` | Workload Intelligence's figures: rooms, square feet, weekly and daily hours, full-time workers — for everything (`all`) and per `building` / `floor` / `department` (`groups`) |
| `{"do":"export","what":"schedules"}` | the SAME rows the Exporting page puts in its files, as data: `what` is `schedules` (every sheet of the schedules workbook; `sheet` picks one), `rooms`, `reimport`, `client` (one schedule's daily list for the client — `schedule` required), `client-values`, or `space-report` (the Space report's rows — building, floor, room number, name, type, fixtures, square feet — with `totals`; cleanable space only, `notCleanedRooms` says how many were left off, `"everyRoom":true` includes them). `building` / `floor` / `department` narrow the room exports; `limit` caps the rows shown per sheet (`count` is the real total) |
| `{"do":"room.squares","room":"N-101","across":12}` | the room on its floor map as a grid of squares (`"row:column"`), for `room.split` with `pieces` |
| `{"do":"floorcare"}` · `{"do":"routes"}` | the Max Floor Care schedules (technicians, stops, minutes) · the sanitation runs and porter rounds (stops in order, minutes) |

**Scope — the rulebook (Admin login only).** Every one of these saves the rulebook and brings every room's minutes and every schedule up to date, exactly as Scope's own Save does. **Always Check only first**, and read `scope` before and after. The rest of the same list already sees the change — a list can add a task and then put it on rooms.

| Command | What it does |
|---|---|
| `{"do":"scope.roomtype.set","type":"Office","set":{"rate":4250,"frequency":"5x / week"}}` | one room type. `set` takes `name` (rooms of the type are renamed with it), `method` (`size` = by square feet, `fixed` = minutes per room, `both`, `tasks` = the sum of its General Clean steps, `none`), `rate`, `fixedMinutes`, `fixtureMinutes`, `frequency` (one of `scope`'s `howOften`), `cleanable`, `generalClean` (the type's own list of steps, or `"account"` to follow the account's list), `autoTasks` (extra tasks every room of the type gets), `taskFrequency` (`{"High Dusting":"1x / week"}`) |
| `{"do":"scope.roomtype.add","name":"Sleep Lab","frequency":"7x / week","category":"clinical","set":{…}}` | a new room type (`set` as above) |
| `{"do":"scope.roomtype.remove","type":"Sleep Lab"}` | refused while rooms are still that type, unless `"evenIfUsed":true` — then those rooms keep the name and read **Needs review** |
| `{"do":"scope.task.add","name":"Glass Cleaning","flatMinutes":4}` | a new task: `flatMinutes` per room or `sqftPerMin`, `floorCare` true / false, `frequency`, `rounds` |
| `{"do":"scope.task.set","task":"High Dusting","set":{"sqftPerMin":120,"rounds":["start","13:00","end"]}}` | a task's `name`, `sqftPerMin`, `flatMinutes`, `frequency`, `addable`, `rounds` (`"start"`, `"end"` or a clock time — the task is then done on those rounds; `[]` puts it back with the room) |
| `{"do":"scope.task.remove","task":"Glass Cleaning"}` | refused while a room has it, unless `"evenIfUsed":true` — then it comes off every room and schedule |
| `{"do":"scope.duty.add","name":"Linen Run","minutes":20,"when":"anytime"}` | a non-room duty schedules can be given (`duty.add` puts it on one). Also `scope.duty.set` (`name`, `minutes`, `when` = `start` / `end` / `anytime`) and `scope.duty.remove` |
| `{"do":"scope.break.add","name":"Break","start":"9:00 AM","minutes":15,"unpaid":false,"shift":"1st Shift"}` | a break (leave `shift` out for every shift). Also `scope.break.set` (`break`, and `shift` when two shifts have a break of that name; `set` takes `name`, `start`, `minutes`, `unpaid`, `shift`) and `scope.break.remove` |
| `{"do":"scope.general","set":{"productiveMinutes":420,"generalClean":["Trash Pull","Mopping","Vacuuming"]}}` | the account-wide settings: productive minutes in a shift, shifts a week per full-time worker, the account's General Clean list |
| `{"do":"scope.procedure","show":true,"steps":[{"title":"Empty trash","detail":""}]}` | the cleaning procedure printed on schedules |

**Shifts, workers, department colors:**

| Command | What it does |
|---|---|
| `{"do":"shift.set","shift":"2nd Shift","starts":"3:00 PM","ends":"11:30 PM"}` | a shift's hours (Admin only) — every schedule on that shift follows |
| `{"do":"worker.add","name":"…","shift":"1st Shift","role":"EVS Worker"}` | a worker on Max Team's list; `schedule.worker` can then name them |
| `{"do":"worker.set","worker":"…","set":{"name":"…","shift":"…","role":"…"}}` | a schedule that names the worker follows a rename |
| `{"do":"department.color","department":"4 East","color":"#1f77b4"}` | a department's color on the maps |

**A room's shape (needs the room to be on a floor map):**

| Command | What it does |
|---|---|
| `{"do":"room.split","room":"N-101","into":2,"numbers":["N-101A"]}` | one room becomes that many equal pieces along its long side. The first keeps the room's number; the others get yours, or 101A, 101B…. The new rooms have the same type, floor, department and tasks, and are on the same schedules |
| `{"do":"room.split","room":"N-101","across":12,"pieces":[{"roomNumber":"N-101A","roomName":"…","squareFeet":80,"squares":["0:8","0:9"]}]}` | for any other shape: get the squares from `room.squares`, give each new room its squares; the room keeps whatever nobody picked |
| `{"do":"room.unmerge","room":"C401"}` | puts back the rooms a merged room was made from, as they were before the merge |

**Max Floor Care, Max Sanitation, Max Policing schedules** (each is made or REPLACED by name and shows in Max Schedules, as the page's Confirm does):

| Command | What it does |
|---|---|
| `{"do":"floorcare.save","name":"Floor crew — nights","shift":"3rd Shift","techs":2,"stops":[{"room":"C401","task":"Machine Scrubbing","tech":"T1"}]}` | `techs` is how many (1–4) or a list of worker names; a stop is a room, one floor-care task that applies to its floor, and the technician. `equipment` (`{"Machine Scrubbing":{"label":"…","sqftPerHour":20000}}`) sets a machine's rate. A pass already on another floor-care schedule is refused |
| `{"do":"sanitation.save","name":"Soiled utility run","shift":"1st Shift","dock":{"room":"N-100"},"stops":["N-120","DOCK","N-220"]}` | soiled-utility rooms on ONE floor map, in order, with `"DOCK"` wherever the cart goes back to unload; `dock` is a room on that map or a point `{"x":…,"y":…}` |
| `{"do":"policing.save","name":"Porter round","shift":"1st Shift","stops":[{"room":"N-101","task":"Trash Pull"}]}` | a lobby / restroom / waiting room / corridor and one task each |
| `{"do":"floorcare.delete","name":"…"}` · `sanitation.delete` · `policing.delete` | removes it, and its schedule in Max Schedules |

**What History's undo does NOT take back:** a Scope change itself (the rooms and schedules go back, the rate / task / break stays as changed — send the old value instead), shift hours, workers, department colors, duties, and the floor-care / route lists. Read `scope` first and keep the old values in your report.

**Never in the console (use the screens, and only with Josh's yes where the guide says so):** deleting rooms, floors or buildings; uploading, tracing or calibrating a floor plan; Rover's voice walk-through; printing on paper and saving a file to the device (`sheet` and `export` give the same content as data); backup and restore; adding a teammate's login; Scope's Reset to healthcare standards; taking a worker off the list.

**It still needs the app open** in your browser, signed in — it is a faster way to drive the same page, not a separate connection.

### 3.5a The app comes back where you were

If the page starts over for any reason — you refresh, the iPad put the app away while another app was in front and opened it again, a backup was restored, an import finished — it returns to **the same place**:

- the same page and tab; the same building and floor;
- the map at the **same zoom and position** (each floor remembers its own; **⤢ Fit plan** puts a floor back to the whole-floor view and forgets it);
- the **room whose panel was open**, with anything typed in Max Space's panel and not yet saved **still in the boxes, still unsaved** (Save changes, or closing the panel, saves it as always);
- a schedule being put together with **🗺 Edit on map** (the "✏ Editing …" bar is still there — tap **Done** when finished);
- the filters above the maps, **🏛 Dept outlines**, an open **🖨 print preview**;
- the Room List's filters, search, sort and how far you had scrolled; the Rooms tab's search and filters; the Explorer's building / floor / department; how far down any long page you were.

An app opened fresh with nothing in its address (the home-screen icon) goes back to the page the device was last on, if that was within the last 12 hours. An address that names a page always wins. Signing out clears all of it.

Not remembered: a tool that was switched on (Departments, Merge, Split, Clone, Rename), Rover Mode, a half-built floor-care schedule or route, unsaved changes on Scope, and anything typed into a pop-up.

### 3.7 On an iPad

There is no store download. In Safari: Share → **Add to Home Screen**, then always open OpsMatrix **from the icon** and sign in there. The icon keeps its own copy of the data, separate from Safari. Wait for **✓ Ready to work offline** before relying on it without signal.

---

## 4. How the screens are laid out

- **Left menu** — every section, on every hub page. On a phone it becomes a strip you slide with a thumb.
- **‹ Back** — the blue bubble at the top left goes to the exact screen you were on before. Use it instead of the browser's back button.
- **Tabs** across the top of a section (for example *Explorer | Room List | Map View | Calibration Editor | Floor Plans* in Max Space).
- **Building first** — when more than one building has floor maps, every map page first asks **"Which building?"**. Pick a building tile; the choice sticks as you move between pages. The building's name sits at the top right of the map with a **change** link. Floors of that building are listed beside the map.
- **The map** — rooms are outlines you tap. Each shows its number and a line like `420 ft² · 12m` (size and cleaning minutes).
  - **＋ / －** zoom, **⤢** fit the whole floor, **3D / 2D** switch the view. Pinch and drag work on a tablet.
  - Tapping a room opens its **side panel** on the right (on a phone it slides up from the bottom). **✕** closes it.
  - The **legend** is at the bottom left; on Max Schedules you can tap a schedule in it.
- **Saving** — almost everything saves the moment you change it. The room panel in Max Space has a **Save** button that reads **✓ Saved** when there is nothing waiting; closing the panel or switching rooms saves too.

---

## 5. The ideas everything is built on

### 5.1 Where a room lives

**Account** (the hospital system) → **Building** → **Floor** → **Department** → **Room**.

### 5.2 What a room carries

| Detail | Notes |
|---|---|
| Room number, Room name | Separate boxes. From CAD they arrive as drawn ("PAT TLT"). |
| **Room type** | Picked from the approved list — 71 types in 18 groups (Patient Care, Clinical, Surgical, Imaging, Laboratory, Clinical Support, Administrative, Staff Amenities, Food Services, Circulation, Public / Spiritual, Retail, Wellness, Storage & Supply, Restroom, Waste & Utilities, Specialty, General), then "Added by you", then "Not on the approved list" (7 older types). The room type decides how the room is timed and how often it is cleaned. |
| **Floor type** | Exactly three choices: **Carpet**, **Hard floor — finished**, **Hard floor — unfinished**. Blank means missing. CAD files carry no floor type, so every CAD room starts without one. |
| Square feet | From the file where the file has it. |
| Fixtures | Sinks, toilets and the like. **Each one adds time**: 3 minutes in a restroom, 1 minute in a room of any other type (each room type's number is set in Scope → Room types → **Fixtures**). |
| Department | A name. Departments also have a color on the maps. |
| Priority | 1 — top priority · 2 — standard · 3 — low. Kept on the room and in Excel exports. |
| Cleanable | Ticked = counts toward the EVS workload. Shell space, mechanical, electrical, data/telecom, shafts and roofs come in **unticked** on their own (their room type says so). |
| Tasks this room needs | See 5.3. |
| Note | One note per room. A room with a note wears a **red !** on the floor map, in the Room List and in its panel, and the note shows while scheduling. **✕ Clear note** removes it. |

A room **"Needs attention"** (red in Max Space's Map View) when a required detail is missing — most often the floor type, sometimes the number or name.

**A room EVS does not clean is never "Needs attention".** Shell Space, Mechanical, Electrical Room, Data / Telecom Room, Shaft and Roof — and any room with **Cleanable** unticked — count as complete as they stand, on every floor: no floor type is asked for, they are not red, and their panel says **"✓ Not cleaned by EVS — nothing more is needed for this room."** Do not fill in details on them to "finish" them. Tick Cleanable on one and it is checked like any other room again.

**Building-systems rooms are filed for you.** A room whose NAME says it holds the building's equipment — plumbing, fire alarm / fire pump / sprinkler riser, boiler, chiller, air handler, HVAC, fan room, pump room, medical gas, water heater, meter room, backflow, elevator machine room, pneumatic tube, penthouse (→ type **Mechanical**); electrical, switchgear, transformer, generator, UPS (→ **Electrical Room**); IDF / MDF / telecom / data / server (→ **Data / Telecom Room**); shaft, chase, duct, plenum (→ **Shaft**) — is given that type and put in the department **Mechanical** by the app itself, on every floor, when it opens or when such a room arrives (import, the other iPad). Rooms already typed Mechanical, Electrical Room, Data / Telecom Room or Shaft are put in the department Mechanical too. Names with a people word in them (office, shop, lounge, storage, supply, toilet, corridor, lobby, stair, exam…) are left alone — "MECH OFFICE" stays an office. Shell Space and Roof keep whatever department they have. It is done ONCE per room: change the type or department by hand afterwards and your change stays. A view-only login files nothing.

**Every room EVS does not clean is a solid dark-grey block on every map** (Max Space Map View, Rover Mode, Max Schedules — unless a schedule's own color is on it), with the legend line **"Not cleaned by EVS"**. In 🏷 Departments the department **Mechanical** is the same dark grey unless a color was picked for it.

**Drop-downs put what you use most first.** Room type, Fixtures and Department pickers open with a **★ Recently used** group — up to five choices, the ones picked most on that device lately — and then the full list exactly as before (room types by category, fixtures 0–40, every department). The same choice appears in both places; picking either is the same. This is remembered per device, not shared between iPads.

### 5.3 Tasks and minutes

- **General Clean** is the standard clean. Every room type has a formula for it — usually *square feet ÷ a rate* (for example a Patient Room at 2,150 sq ft per hour). Floor type does **not** change General Clean, and there is no minimum.
- General Clean is made of **steps** (by default Trash Pull, Mopping on hard floors, Vacuuming on carpet). The steps share the room's one General Clean time; a step that is part of General Clean adds no time of its own. Printed schedules list the steps, never the words "General Clean".
- **Extras** are tasks outside General Clean (High Dusting, Spot Mopping, Surface Wiping, or anything created in Scope). Each adds its own time.
- **Fixtures** add time on top of General Clean: the room's fixture count × its room type's minutes per fixture — **3 minutes each in a restroom** (the built-in Restroom, Patient Room Restroom and Shower Room, and any type whose name says restroom, bathroom, washroom, toilet, lavatory or shower), **1 minute each in every other room type**. The number is per room type and can be changed in Scope (0 = fixtures add nothing for that type). A restroom with 4 fixtures gets 12 extra minutes; an exam room with 1 fixture gets 1. Fixture time goes with the room's clean — on the schedule that has the room, not on a schedule that only took one task from it — and it shows in **"Why N min"** as its own line ("Fixtures — 4 × 3 min each"). It never changes General Clean's steps.
- **Floor-care tasks** — Machine Scrubbing, Dust Mopping, Burnishing, Machine Sweeping, Machine Carpet Cleaning (shown with 🧽). These are **only ever scheduled in Max Floor Care**, never on a cleaning schedule.
- **Corridors, Hallways and Elevator Lobbies are "broken out": their floors belong to Max Floor Care, not to the cleaner.** On those three room types the cleaner's General Clean has **no Mopping and no Vacuuming** (on hard floor or carpet), and the room comes with **Machine Scrubbing and Dust Mopping** as floor-care tasks, which only Max Floor Care can schedule. A cleaning schedule that has such a room carries its clean (trash and the like) and none of its floor work. In Scope the type's card shows Mopping and Vacuuming crossed out with the note "not done by the cleaner here". A plain **Lobby** is not broken out — its floor is still the cleaner's.
- **Elevator lobbies are typed for you.** A room typed **Lobby** whose NAME says elevator lobby ("ELEV. LOBBY", "Elevator Lobby 2", "Service Elev Lobby") is changed to the room type **Elevator Lobby** by the app itself, once per room, when the app opens or when such a room arrives. History shows it as "Done by the app: elevator lobbies given their own room type — broken out like corridors". A room somebody then puts back to Lobby is left alone. Rooms typed anything other than Lobby are never changed. New imports (drawings, Excel room lists) file elevator lobbies under Elevator Lobby from the start.
- **↻ on a task** — the task is on a **round** (set in Scope): it is done on its own visit — at the start of the shift, at a set time, or at the end of the day — not with the room's own clean.
- In pickers, **•** means "automatic for this room type or floor type" and **✓ in General Clean** means the task is already covered.
- To see exactly why a room has its minutes, open it in Max Space → Map View and read **"Why N min"** at the bottom of the panel. It lists every line of the sum.

**No per-room time overrides exist.** A room that needs more time gets an extra task. A kind of room that is always different gets its own room type (Scope → **Duplicate type**).

**Room types that differ only by a number are different types** — "Exam Room (5x)" and "Exam Room (7x)" each have their own days a week and their own settings, and a room is read as exactly the one it says (fixed 2026-12-28: before that, a "(5x)" room was read as its "(7x)" twin everywhere, and the console answered "already so" when asked to change one into the other). In the console, name the type in full, number included; a numbered type Scope does not have is refused, never swapped for a near one. A copy made with **Duplicate type** keeps its original's automatic tasks and — for a Corridor, Hallway or Elevator Lobby — its floors stay with Max Floor Care.

### 5.4 Who cleans a room

- A **room** owns the list of tasks it needs.
- A **schedule** owns which of those tasks it does in that room.
- The **first schedule** a room is added to takes the General Clean. A second schedule can take the remaining tasks (for example High Dusting). A room on two schedules is drawn **striped** in both colors.
- Only one schedule can hold a room's General Clean. Adding the room to another schedule *as its main clean* moves it.
- **⚠** on a room or in **⚠ Unassigned Tasks** means the room needs work that nobody is scheduled to do.
- A room EVS does not clean (5.2) never gets a ⚠ for being on no schedule: its sidebar and its row on the Rooms tab say **"Not cleaned by EVS"**, and it is left out of ⚠ Unassigned Tasks and of the "Unscheduled rooms" filter. It can still be put on a schedule on purpose.

### 5.5 Shifts, breaks and how full a schedule is

- Shifts are set in Admin Settings → **Shifts** (defaults: 1st 7:00 AM–3:30 PM · 2nd 4:00 PM–12:30 AM · 3rd 11:00 PM–7:30 AM).
- Each shift has its own break and lunch, set in Scope (defaults: a 20-minute break and a 30-minute unpaid lunch).
- **Breaks come out of the shift's hours** whether paid or not. A schedule card reads like **`416m of 460m`** — room minutes so far, out of the shift's minutes with every break taken off. **Use that number on the card; do not work out capacity yourself.**
- Beside it the row shows the same thing on the **paid clock** — **`7.8h of 8h`**: the work plus the paid break, out of the shift's paid hours; the unpaid lunch is in neither number (9.6). Both numbers turn red at the same moment. **Never add a break or lunch on top of either one.**
- A schedule that has its **days picked** (9.6a) is checked **day by day**: the card reads **`fullest day Mon · 416m of 460m`** and shows a bar for each day. The fullest day is the one that has to fit.

---

## 6. Max Space — the room inventory

Menu → **Max Space**. Tabs: **Explorer · Room List · Map View · Calibration Editor · Floor Plans**. Top right: **⬆ Import** and **＋ Add Room** (and **🚙 Rover Mode** on Map View).

### 6.1 Explorer

- One tile per building: floors, rooms, total area, and **⚠ N rooms missing details**.
- **🖼 Picture** on a tile sets the building's picture (Admin).
- **✕** on a tile **deletes the whole building** — its floor maps, rooms, and their places on every schedule. Two confirmations. Admin only. Never do this without Josh's explicit yes.
- Tap a building → its floors → a floor's departments → the rooms. The trail at the top (**All buildings › Building › Floor**) steps back.
- **🔎 Search every room — number, name, department…** finds a room anywhere.

### 6.2 Room List

- Filters: **Building, Floor, Department, Room type, Floor type, Priority, Task, Show**, plus a search box. Department, Room type and Floor type also offer **(not set)** — the rooms where that field is empty. **Show** is: All rooms · **Needs attention** · Room data complete · Cleaned by EVS · **Not cleaned by EVS**. The line under the filters says "N of M rooms · total ft²".
- Tap a column heading to sort.
- **Every field is edited right in its row** (Admin and Scheduler; View only just reads). Columns: Room, Name, Department, Room type, Floor type, Fixtures, Sq ft, Priority, Cleanable.
  - **Picked from a drop-down:** Department (the last choice, **＋ New department…**, turns into a box to name a new one), Room type, Floor type, Fixtures (0–40), Priority. **Ticked:** Cleanable.
  - **Typed:** Room, Name and Sq ft — these save when you press Enter or leave the box. Escape throws the typing away.
  - There is no Save button: a change is saved the moment it is made.
  - A row you are working on **stays where it is** — it does not jump to a new place in the sort, and it stays listed even once it no longer matches the filter. Change a filter (or the sort) to refresh the list.
  - A long list shows the first 200 rooms, then **Show 200 more** / **Show all** at the bottom.
  - **A room added or removed — by you or on the other tablet — does not move the list either:** a new room slots in where it belongs, a removed one leaves, and the row you are in stays under your finger with your typing in it. The list does not go back to its first 200 rows.
  - On a narrow screen the table slides sideways; the row's buttons stay pinned at the right.
- **📍 Where** (a switch on the line under the filters; it starts on) adds a **Where** column that says where each room is on its floor map, in words:
  - **Its map square** — the floor is ruled like a street map, **letters across (A, B, C…) and numbers down (1, 2, 3…)**, ten squares along the floor's longer side. A room reads `C3`; a block of squares `A1–B3`; a corridor `A3–F3`; an L-shaped one `A3–F3, F4–F6`. A1 is the top-left corner of the floor **as drawn** (before any compass turn).
  - **next to …** — every room it shares a wall with (facing each other across no more than about a 2-foot wall, for at least a foot and a half). Rooms of the **same room type come first, in bold** — for a corridor piece, those are the next corridor pieces. More than eight are cut to "+N more"; tap it for the rest. The cell's label (`aria-label`) always carries the whole list.
  - Tap the **Where** heading to sort the list in reading order: across the top row of squares, then the next row down.
  - The squares are worked out from the room shapes, per floor map. A room with no shape says "not on a map". Merging, splitting or re-importing rooms can move the squares slightly if the floor's outer edge changes — read them fresh each session, do not keep them.
- **⇄ Change room type** (beside ⧉ Merge rooms; Admin and Scheduler) gives **every room in the list** one room type in a single step — for example every Exam Room on floor 1 → Exam Room 5X.
  1. **Filter the list to exactly the rooms you want**: Building, **Floor**, and **Room type** (and anything else). With no filter the tool refuses — "Every room is listed right now".
  2. Tap **⇄ Change room type**. The bar says how many rooms are listed and what they are now: "all 23 rooms in this list — now: 23 Exam Room." If it warns **"⚠ More than one room type is listed"**, add the Room type filter unless you really mean all of them.
  3. Pick the new type under **Change them to** (each type shows its days a week), then tap **✓ Change N rooms to <type>**.
  4. The bar says what happened. **↶ Undo the last change** puts every room back, as long as nothing else has been changed since; an Admin can also undo it on the History page (it is one entry).
  5. For the next room type, pick it in the **Room type** filter — the list changes — and do it again.
  - What changes on each room: its room type, the tasks that type (and the room's floor) gets automatically, and its minutes. **Kept:** tasks somebody added to the room by hand, and everything else (number, name, department, floor type, fixtures, square feet, priority, Cleanable). The rooms **stay on their schedules**. Rooms that already have the type are left alone and counted.
  - It works on the whole list, not just the rows on screen ("Show more" rows included). Report the count the bar gave before and after.
- **⧉ Merge rooms** (beside 📍 Where; Admin and Scheduler) merges rooms **from the list, without touching the map** — but only rooms that **touch on the floor map**:
  1. Tap **⧉ Merge rooms**. A **Merge** column of tick boxes appears at the start of every row.
  2. Tick the room that **stays** first (it shows **stays** — it keeps its number, name and type). Then tick each room to add to it (**add**). Use the search box or the filters to find the pieces; ticks are kept while you search.
  3. Read the bar: *"Room C401 stays · adding C402, C403 — 900 sq ft together"*.
  4. Tap **✓ Merge 2 rooms into Room C401**.
  - Every ticked room must touch the room that stays — directly, or through the other ticked rooms (a corridor's pieces, end to end). It is the same test the map uses.
  - If one does not: *"⚠ Room 490 doesn't touch Room C401 or any of the other ticked rooms on the floor map, so nothing was merged."* **Nothing at all is merged** — not even the pieces that do touch — and the rows that don't touch are shaded. Untick them and tap ✓ Merge again. There is no "merge anyway" in the list; if they truly are one space, merge them on the Map View (6.6), where you can see them.
  - A room that says **no map** in the Merge column has no shape on a floor map and cannot be merged from the list. Rooms on different floors cannot be merged.
  - **↶ Undo** shows right after a merge (until anything else changes). Later: **⤺ Unmerge** on the Map View (6.6), or History (13.6).
  - **✕ Start over** clears the ticks (so does unticking the room that stays). **Done** leaves.
  - Everything else is exactly as a map merge (6.6): square feet add up, the outline becomes one shape, schedules follow.
- A **red !** beside a room number means the room has a note. **Tap the !** (or the **📝** at the end of the row) and the note opens under the row: read it, change it and tap **Save note**, or tap **✕ Clear note** to remove it. **📝** on a row with no note adds one the same way. **Show → ! Has a note** lists only the rooms with a note.
- At the end of each row: **📝** the room's note · **✏** opens the full editor (tasks, note and everything in one form) · **⧉** *duplicate this room* · **✕** delete (Admin).
  - Careful: **the ⧉ at the end of a row duplicates that room.** Merging is **⧉ Merge rooms** above the table, or ⧉ Merge on the map. Same symbol, different jobs.

### 6.3 Map View

The floor map, colored by how complete each room is: **Room data complete**, **Needs attention** (red) or **Not cleaned by EVS** (a solid dark-grey block — mechanical, electrical, data, shafts, shell space, roof; they need nothing more, 5.2).

**🔎 Find a room** — the box at the top left, above the map. Type a room number (or part of one, or part of a room's name); a list of matches drops down, each with its building, floor and department. Tap a match (or press Enter for the first one) and the map goes to that room's building and floor, slides the room into sight, opens its panel, and marks it with a **📍 and a pulsing yellow ring** carrying its number. It looks in every building and floor, and ignores capitals, spaces and dashes ("e3 301" finds E3-301). Up to 12 matches are listed — keep typing to narrow them. The pin goes away the next time you tap a room. While a tool is on (Departments, Merge, Split, Clone, Rename) the room gets the pin but is NOT picked — tap it yourself if you want it in the pick. A room that is not drawn on any floor plan says so in the list and opens its details instead. The same box is on Max Schedules' map (9.3). Explorer and Room List have their own search boxes.

Above the map: **🏷 Departments · ⧉ Merge · ▦ Split · ⎘ Clone · ✎ Rename · 📍 Grid · ▤ Room details**, and two pickers — **Room type** and **Task** — that fade every room that does not match, so you can see, say, all the Exam Rooms on a floor. With either picker set, **☰ List these N rooms** opens the Room List on exactly those rooms (same building, floor, room type and task), ready to edit.

**📍 Grid** (starts off; the device remembers) draws the floor's lettered squares over the map — dashed lines, each square named in its top-left corner (A1, B1…). They are the same squares the Room List's **Where** column names (6.2), so "the corridor in A3–D4" can be found on the map. The grid never blocks a tap.

**▤ Room details — on / off** decides whether a tapped room's panel opens beside the map. It starts on; the device remembers the choice. Off, a tap still picks the room (it is outlined) but nothing opens — switch it back on and the picked room's panel opens at once. Max Schedules' map has its own switch (9.3); the two are remembered separately. **If you tap a room and no panel appears, look at this switch first.**

**Tap a room** to open its panel:

- **Everything about the room is together at the top**, two to a row: Room number · Room name, Room type, Floor type · Fixtures, Square feet · Department, (Vacuum days/week on carpet), Priority, Cleanable. Only the number, the name and the square feet are typed; everything else is picked (Fixtures 0–40; Department ends in **＋ New department…**).
- **Note** — write the room's note here; it saves with the room. While there is a note a **red !** shows beside the room's number in the panel, on the room on the map (at every zoom, even when the room is too small for its label) and in the Room List. **✕ Clear note** removes it at once.
- **Tasks this room needs** — tap a task to add or remove it. General Clean is always there where the type has one.
- **Why N min** — the full sum for this room.
- **open the full editor →** for everything in one form.
- **💾 Save room** / **✓ Saved** stays at the bottom of the panel, always on screen — no scrolling down to save. Closing the panel or tapping another room also saves.

Changing the room type brings that type's automatic tasks. Changing the floor type swaps the floor's automatic tasks (mopping ↔ vacuuming) and leaves hand-made changes alone. Schedules the room is on follow along by themselves.

### 6.4 ＋ Add Room

A form: Building, Floor, Department, Room number, Room name, room type, floor type, Fixtures, Square feet, Priority, Cleanable, tasks, Notes → **Add room**. A room added this way has no outline on the map until a floor plan carries it.

### 6.5 🏷 Departments

1. Tap **🏷 Departments**. The map recolors by department; the legend lists them ("No department yet" for the rest).
2. Pick the rooms that belong together (they show white stripes; the bar counts "N picked"):
   - **Tap** each room; tapping a picked room takes it off.
   - Or **press and drag a box across the rooms**. Every room whose number is inside the box is picked. Each new box **adds** to the pick, so a wing that is not a rectangle takes two or three boxes. This works because the **▭ Drag to select — on** button in the bar starts switched on: while it is on, one finger draws the box and **two fingers move and zoom the map** (the ＋ / － buttons still zoom). Tap the button (it then reads **— off**) to go back to one-finger moving. The device remembers how you left it, and the **same one switch** shows in ⎘ Clone, ✎ Rename and on the Max Schedules map while a schedule is being edited (§6.7, §6.8, §9.2).
   - Rooms faded by the Room type / Task pickers are never boxed in. **Unpick all** clears the pick.
   - Drag to select works on the flat map only, not in 3D.
3. Pick the department from the drop-down — or its last choice, **＋ New department…**, to name a new one — and tap a color dot to choose its color.
4. **✓ Assign N rooms**. Repeat for the next department. **Done** leaves.

On the Max Schedules map, **🏛 Dept outlines** draws one border around each department's rooms.

### 6.6 ⧉ Merge — several rooms become one

Use it when the drawing split one real space into pieces (corridor segments, a suite drawn as two rooms).

(Rooms that touch can also be merged from the **Room List** — **⧉ Merge rooms**, 6.2 — which is the easier way for an agent. The map is the only place for "merge anyway".)

1. Tap **⧉ Merge**. The bar says *"Tap the room that stays, then each room to add to it"*.
2. Tap the room that **stays**. It keeps its number, name, type and schedule places.
3. Tap each room to add. Each tap merges at once: square feet are added together, the outline becomes one shape, the other room disappears from every list, and schedules that had it now have the room that stays. The first room stays picked, so a long corridor is one tap per piece.
4. **↶ Undo** takes back the last merge. **✕ Start over** (or tapping the first room again) lets you pick a different room to stay. **Done** leaves. To take a merge back later, see **⤺ Unmerge** below.

What you may see:

- *"…It goes all the way around other rooms — those stay their own rooms"* — normal for a corridor that loops a block of rooms. The rooms inside are untouched and still tappable.
- *"⚠ A and B don't share a wall on this map, so they can't be drawn as one shape."* or *"Another room sits between A and B…"* with **⧉ Merge anyway** — tap it if they really are one space. They become one room in all the data; on the map each keeps its shape and a thin line joins them.
- Rooms on different floors or different floor maps cannot be merged at all.

Still confirm the list of rooms with Josh before a long merge session, and back up first.

#### ⤺ Unmerge — a merged room remembers the rooms it was made from

Any time later (another day, another login, the other iPad): **⧉ Merge** → tap the merged room → **⤺ Unmerge — bring back 502, 503…** → the bar asks *"Unmerge Room 501? 3 rooms come back exactly as they were before the merge (501, 502, 503). Anything changed on the merged room since then is not kept."* → **Yes, unmerge** / **No**.

- Every room comes back with the number, name, type, square feet, fixtures, notes and shape it had **before the merge** — including the room that stayed. A room merged in several steps (a corridor, piece by piece) comes apart in one go.
- The rooms brought back go on the schedules the merged room is on **now**, with the same tasks picked.
- **Not kept:** anything edited on the merged room after the merge (a new type, a new name, new square feet). Say so before unmerging a room that has been worked on.
- Not brought back: stops on Sanitation / Policing routes and Floor Care that pointed at the rooms merged away — they stay on the room that stayed.
- *"This room was merged before merges were remembered — to divide it, use ▦ Split."* — merges made before 2026-12-10 have no memory.
- *"502 is already a room of its own again."* — it was already put back (by ↶ Undo or History); nothing to do.
- A merged room that has since been **split** can no longer be unmerged (its old shapes no longer add up to it).

### 6.6a ▦ Split — one room becomes several

Use it when the drawing has one room where there are really several: an open area that has offices along a wall, a corridor running through a large room, a suite drawn as one box.

1. Tap **▦ Split**. The bar says *"▦ Tap the room you want to split into smaller rooms"*. Tap the room.
2. The room turns into **squares** that follow its shape (an L-shaped room gets an L of squares; a room drawn at an angle gets squares along its walls). The bar says how big one square is — *"Each square is about 2 ft × 2 ft"* when the room's square feet are known. **− Bigger squares / ＋ Smaller squares** change that (only before the first new room is made).
3. Pick the squares that make ONE new room — tap them one by one (tap again to un-pick), or with **▭ Drag to select — on**, drag a box across them. They must all touch along a side. The bar counts: *"12 squares picked — about 48 sq ft"*.
4. **Room number** is filled in for you (501 → 501A, 501B… never I or O); change it if Josh gave a number. **Square feet** is worked out from the squares; type over it when the real measurement is known.
5. **＋ Make this a room**. It becomes a colored block on the map and a chip on the bar (✕ on the chip frees its squares). Repeat 3–5 for each new room.
6. The bar says what is left: *"What's left stays Room 501 — 420 sq ft"*. If the new rooms cut the room in two (a corridor through the middle), it adds *"it is in 2 pieces, so Room 501B (180 sq ft) is made too"* — the larger piece keeps the number, the other becomes a room of its own.
7. **✓ Split the room**. Nothing is saved before this. **✕ Start over** clears every pick; **Pick another room** / **Cancel** leave without changing anything.

What happens:

- The original room keeps its number, name, fixtures, notes and everything else; only its shape and square feet shrink. Square feet always add up to what the room had (typed sizes are taken first; the room keeps the remainder).
- Each new room copies the building, floor, department, room type, floor type, priority, cleanable flag and tasks — **not** the fixtures (0) or notes. Change a new room's type or name by tapping it afterwards.
- The new rooms go on **every schedule the room is on**, right after it, with the same tasks picked. Schedules built by Floor Care, Sanitation and Policing are left alone.
- **↶ Undo the split** shows right after (one step, this device). Later, the Admin can undo it from History (13.6); or **⧉ Merge** the pieces back.

Messages: *"The squares picked for Room 501A aren't all touching — a room has to be one piece."* · *"That square is already part of Room 501A. Tap ✕ beside Room 501A below to free its squares."* · *"Leave at least one square for Room 501 — it keeps whatever isn't picked."* · *"Room 501 has no shape on this map, so there is nothing to split."*

Careful: the Calibration Editor has a different tool called **⬒ Reshape** (drag a room's corners). ▦ Split is on Max Space's Map View only.

### 6.7 ⎘ Clone — copy details from one room onto others

1. Tap **⎘ Clone**. Tap the room to copy **from**.
2. The bar shows what will copy, each with a tick: **Room type, Floor type, Fixtures** are on by default; **Department, Priority, Cleanable, Tasks, Notes** are off until you tick them. The room number, name and square feet never copy.
3. Tap each room to copy **onto**. Every tap copies at once. Or, with **▭ Drag to select — on** in the bar (it starts on), **drag a box across several rooms**: every room whose number is inside the box gets the copy in one go (the bar says "✓ Copied to N rooms"). The source room is never changed, and rooms faded by the Room type / Task pickers are left out. A box dragged before a source room is picked copies nothing — the bar says to tap the room to copy from first.
4. **Copy from another room** changes the source. **↶ Undo** puts the last copy back — one room for a tap, the **whole box** for a box. **Done** leaves.

This is the fastest way to give a wing of identical rooms their floor type.

### 6.8 ✎ Rename — rename many rooms by rule

A side panel with three numbered steps:

1. **Which rooms?** — *This floor* or *Whole building*; one room type or *Every room type*; and a tick for *Only rooms whose name looks unfinished* (blank, the number again, codes, dotted abbreviations like "PAT. RM."). Untick it to include names like "PAT TLT".
2. **What should the name be?** — *The room's type* ("Patient Room") · *The room's type + its number* · *New letters + number + an ending you choose* (a letters table turns a prefix like FPKb into PKT; the ending can be the current name, the type shortened, the type in full, or nothing) · *My own pattern…*
3. **Check, then rename** — the panel says "N rooms will change" and why any are left alone. The rooms that will change are outlined on the map; tap one to leave it out, tap any other room to add it — or, with **▭ Drag to select — on** in the bar above the map (it starts on), drag a box across several rooms to **add** them all (a box never takes a room out). Then **✓ Rename**. **Undo** puts everything back.

Nothing changes until **✓ Rename** is tapped.

### 6.9 Compass and 3D

- The round compass button at the top left of the map (Max Space and Rover only) sets how the map faces: **As drawn**, **North up**, or **Turns with me** (uses the device's compass). A plan does not know where north is, so each building is set once per device with **Set north for <building>…**.
- **3D** shows the floor as raised blocks. Taps work the same. **2D** goes back.

### 6.10 Floor Plans tab

Opens the older floor-plan screen in Classic (Admin only). You rarely need it; plans are managed through **⬆ Import** and the **Calibration Editor**.

---

## 7. Rover Mode — validating rooms on a walk

Max Space → Map View → **🚙 Rover Mode**. Full screen, made for walking a floor with an iPad and speaking each room's details.

### 7.1 The screen

- Tap a room → its card opens with six boxes: **ROOM NUMBER, ROOM NAME, ROOM TYPE, FLOOR TYPE, FIXTURES, DEPARTMENT** (the last four are drop-downs), a big **🎤** button, **✓ Confirm — save this room** and, beside it, **✕ Cancel — don't save**.
- Map colors: green = **Validated this walk**, teal = **Data complete**, amber ⚠ = **Still needs details**.
- **⎘ Clone** works here too. **📍 My location** — tap it, then tap the plan to drop a YOU pin (moved by hand as you walk). **✓ Save & Exit** leaves; every confirmed room is already saved.
- A room saves when you say or tap confirm, tap the next room, tap the ✕ at the top of its card, or tap Save & Exit.
- **To leave a room without saving:** **✕ Cancel — don't save** on its card (or say "cancel"). **To leave Rover without saving the open room:** **✕ Cancel & Exit** in the header. Neither undoes rooms already saved earlier on the walk — those were saved when you confirmed them or tapped the next room.

### 7.2 Speaking

Say **what it is, then the answer**:

| Say | Result |
|---|---|
| "room number L one two three" | Room number **L123** (letters and digits said right after "room number" become one code) |
| "room name elevator three" | Room name **Elevator 3** |
| "room type office" | Room type Office |
| "floor type carpet" | Floor type Carpet ("tile", "VCT", "concrete", "unfinished"… are understood) |
| "two fixtures" / "zero fixtures" | Fixtures |
| "department imaging" | Department — once a room with it is confirmed, it sticks for every room after, until a new one is said (a room that already has a department keeps its own) |
| "confirm" or "save it" | Saves the room |
| "next" or "looks good" | Saves too, but only at the end of a sentence that carried a room detail |
| "undo" or "scratch that" (or **↩ Undo**) | The card goes back to before the last sentence |
| "clear" (or "start over", "reset") | Empties the card |
| "cancel" | Closes the card and throws away this room's unsaved changes — the only way out of a room that does not save |

- Several details fit in one breath: "room number 102 room type office floor type carpet two fixtures confirm".
- The quick form also works: "102 office Dr Smith's office carpet zero fixtures".
- If a detail is said twice, the last one counts. After saying just "room name" you have about 12 seconds to say the name.
- The card shows **Heard: "…"** so a mishearing is visible.
- The mic turns itself off after **15 quiet seconds** — tap **🎤** to talk again. Tick **Keep listening** to leave it on.
- Tapping into a box to **type** pauses the mic ("Paused while you type"); tap 🎤 or anywhere off the box to bring it back. A drop-down does not pause it.
- **Tapping the next room does not switch the mic off and on** — the same listening carries on, and what is said after the tap goes to the new room.
- After **✓ Confirm** (or ✕) the mic shows off, but it is only resting: a room opened within about 15 seconds is listening at once. Nothing said between rooms is written anywhere.
- After **🎤 off**, or after typing in a box, the mic takes about two seconds to come back ("One moment…"). That wait is on purpose.

### 7.3 If you cannot speak (an AI agent usually cannot)

- Type straight into the six boxes and tap **✓ Confirm — save this room**; or
- Tap **⌨️ Or say it with the keyboard's mic**, type a sentence exactly as it would be spoken ("room number 102 floor type carpet"), tap **✓ Use it**, then send "confirm" the same way. It goes through the same reader as speech.

### 7.4 When the mic misbehaves

- An amber box under 🎤 says what is wrong and lists the steps: Dictation switched off on the device, the microphone blocked, voice that won't stay on, or no sound reaching it. Read the box to Josh word for word.
- **Green ("Listening") but nothing you say appears:** tap **🎤** to switch it off, wait a second, tap it again. Nothing else on the screen restarts the mic.
- The keyboard-mic box (7.3) always works as a way round.
- **📋 Mic acting up? Copy what the mic heard** copies the device's own record. Ask Josh to tap it and send the text to the developer session — do not try to interpret it yourself.

---

## 8. Bringing floors in — ⬆ Import and the Calibration Editor

**⬆ Import** (Max Space, Admin only) opens **"Upload space data"** with four choices.

### 8.1 🗂 CAD floor with room data (.omfloor or DXF) — the normal road

For a floor file from the team's CAD converter (`.omfloor`) or a CAD drawing that carries its rooms (`.dxf`). No AI. Every outline, number, name and square foot comes from the file.

1. Fill in **Account** (the hospital system), **Building** and **Floor**. All three are required and decide where the floor files itself — spell the building exactly as it already exists, or a second building is created.
2. **Choose the floor file**.
3. The **Calibration Editor** opens with every room drawn and filled in. Check the drawing.
4. **🚀 Ship to Max Space**.
5. **Open the plan** to see it on the map.

Good to know:

- A **.dwg** will not import. It must be saved as DXF or run through the converter first. Ask Josh for the converted file.
- Room types the app does not recognise from the CAD wording arrive blank ("Needs review") on purpose.
- Every CAD room arrives **without a floor type**, so the whole floor starts red. Fix with the room panel, ⎘ Clone or Rover.
- If rooms with the same building, floor and room number already exist (say, from a room list), the plan **attaches to them** instead of making duplicates.

### 8.2 🗺 Floor plan — picture or PDF

- **Full product:** asks whether the sizes are printed on the plan. *Yes* → the AI reads rooms, numbers and sizes and the editor opens filled in. *No* → the AI draws the rooms, then you correct and calibrate.
- **Schedules edition (the live sites):** there is no AI. The picture opens in the Calibration Editor and the rooms are **traced by hand** (8.5). Prefer a CAD file whenever one exists.

### 8.3 📊 Room list — Excel, CSV or raw data

Opens a file picker (`.xlsx .xlsm .xls .csv .tsv`). A spreadsheet of rooms becomes rooms in Max Space with no floor map.

- The importer finds the header row and the right columns itself, including which square-footage column is the filled one.
- Room types are matched to Scope's types; anything unsure is left for review, never guessed.
- A department comes from the department columns, or from the cost center when there are none.
- Re-importing the **🔁 Re-import file** (section 13.2) updates the same rooms, never duplicates them, and never overwrites a newer manual edit.
- The result screen ends with **Open the rooms**.

### 8.4 ⚡ magicplan export — DXF + CSV

Opens a file picker for the two files of a magicplan laser scan (`.dxf` and `.csv` together). Rooms are detected and drawn exactly.

### 8.5 The Calibration Editor

Reached during an import, or from Max Space → **Calibration Editor** (the list of every plan built there; **✏ Edit** reopens one).

- **Toolbar:** ↩ Undo / ↪ Redo · ☝ Select · ✏ Trace · ⬒ Reshape · ⧉ Merge · ⌖ Snap · ✕ Delete · ▣ All.
  - **Trace** draws a room; it snaps to the walls in the picture.
  - **Reshape** shows pins on the selected room: square handles slide a whole edge; round pins move a corner; double-click an edge adds a pin, double-click a pin removes it.
  - **Merge** joins two touching rooms (square feet are added when sizes came from the file).
  - **Snap** seats the selection on the nearest walls and lines shared edges up with the neighbours.
- **When sizes came from the file** (CAD, `.omfloor`, or a plan read with sizes): check, edit, then **🚀 Ship to Max Space**. There is no measuring step.
- **When there are no sizes** (a bare picture): **✓ Finish editing** → pick up to three rooms whose real size you know and type each one's measurement → **📏 Measure all rooms** → fill in details (number, name, room type, floor type, fixtures, department) → **🚀 Ship to Max Space**.
- Blank rooms may ship; they land in Max Space flagged for validation.
- **Re-shipping after a remodel lands on the same rooms**, so schedules and history are kept: moved shapes update in place, new shapes become new rooms, deleted shapes leave their rooms in the list without a drawing.

---

## 9. Max Schedules — building the cleaning schedules

Menu → **Max Schedules**. Tabs: **Map · Rooms · Schedules**, plus **⚠ Unassigned Tasks**.

### 9.1 Make a schedule

Schedules tab, top row: type a name ("East Wing — Daily"), pick the **shift**, optionally a **worker** ("Worker — add later (optional)" is fine — printed sheets never show a name), tap **Create schedule**. **A schedule is called by its name and nothing else** — whatever is typed here is what shows in every list, on the map, and on the printed sheet. Josh names his schedules with his own numbers (for example "104"); type exactly what he says. The app no longer shows a number of its own in front of the name. A new schedule takes a color no other schedule has; to choose one yourself tap **Color** first (9.6b).

You can also make one from a room's panel on the map: **＋ Add to schedule** → **＋ Make a new schedule…**.

### 9.2 Put rooms on it — on the map (the usual way)

- Schedules tab → tap the schedule's row to open it → **🗺 Edit on map**; or on the Map tab, tap the schedule in the legend.
- The bar reads **✏ Editing <schedule> — tap a room to add/remove it, or drag across several to add them · two fingers move the map · other schedules show lighter in their colors**, with the live total (`20m of 460m`), a bar, and the **▭ Drag to select — on** switch.
- **Tap a room to add it; tap it again to take it off.** Rooms are cleaned in the order they were tapped.
- **Drag a box across several rooms to add them all at once** (Drag to select starts on; tap the switch to turn it off and move the map with one finger again). A box only ever **adds**, and only rooms nobody is cleaning yet: a room **already on another schedule stays there** (tap it to move it), a room **EVS does not clean** is left out, and rooms faded by the filters above the map are left out. The bar then says what happened — e.g. "✓ 14 rooms added · left out: 3 already on another schedule (tap one to move it)" — with **↶ Undo**, which takes exactly those rooms back off. Boxed rooms go on in floor-plan order, not walking order, so check the route order on the schedule's card afterwards. Schedules built in Max Floor Care / Sanitation / Policing cannot be boxed (or tapped) here.
- Adding a room that another schedule was cleaning moves its General Clean to this schedule.
- **Done** leaves editing.

Build a route a person can walk: start at one end of a wing and tap neighbours in order. Unless Josh says otherwise, leave these off an ordinary daily housekeeping schedule: corridors and hallways, stairwells, elevators, shafts, roofs, shell space, and mechanical / electrical / data rooms (floor-crew or non-daily work), and ask before adding any single room that takes more than about 45 minutes. Stop when the card is close to full; do not go over.

### 9.3 The Map tab

- **🔎 Find a room** — the same box as Max Space's map (6.3): type a room number, tap the match, the map goes to it and marks it with a 📍. When no schedule is being edited its panel opens too; while one is being edited the room only gets the pin (it is not put on the schedule — tap it for that).
- Filters: **Schedule**, **Coverage** (*Unscheduled rooms · Has unscheduled tasks · Fully scheduled*), **Shift**, **Room type**, **Task**, and **🏛 Dept outlines**.
- Room colors: the schedule's color; grey-blue = **Unscheduled**; a solid dark-grey block = **Not cleaned by EVS** (5.2); stripes = on two schedules; **⚠** = something this room needs is not scheduled.
- **Rooms show** (a picker): what each room says on this map — **Room number** (as always), **Room type**, **Room name**, or **Schedule** (the name of the schedule that has the room, e.g. "104" or "East Wing"; "—" when no schedule has it — use this when there are too many schedules to tell apart by color). Room labels only appear once the map is zoomed in far enough. The device remembers it. Words are fitted to the room: smaller letters, then two lines, then cut short with "…". A room with no type (or no name) shows its number. Max Space's map always shows room numbers. If the map shows words where you expect numbers, look at this picker.
- **▤ Room details — on / off**: the same switch as Max Space's map (6.3), kept separately for this map. Off, tapping a room opens no panel — while a schedule is being edited the tap still puts the room on or takes it off, which is the quick way to assign a whole wing without the panel covering the map.
- **Tap a room** (when not editing a schedule) for its panel:
  - The header line (type · size · floor · how often) and **edit room details →** (jumps to Max Space with the room open).
  - Notes on the room.
  - **This room needs — tap a task to take it off this room or put it back.** General Clean's steps with their minutes; a tapped-off step is struck through. Extras can be removed; **+ task** buttons add one.
  - 🧽 *Waiting on a Max Floor Care schedule: …* when floor-care work is not yet booked.
  - **Who cleans this room** — each schedule and what it does there. **＋ Add to schedule** lists the schedules in their colors; tap one to add the room.

### 9.4 The Rooms tab — scheduling from a list

Filters (Building, Floor, search, **Only rooms nobody cleans yet**), **＋ New schedule…**, and one row per room: what it **needs** (⚠ on anything unscheduled), which **schedules** it is on (✕ removes it from one), and **＋ Add to…** to put it on another. Same rules as the map.

### 9.5 ⚠ Unassigned Tasks

Lists every room with work nobody is scheduled to do (rooms EVS does not clean are never listed). Tap one to open it on the map. Floor-care items here are fixed in Max Floor Care, not here.

### 9.6 The Schedules tab — a short list; tap a schedule to open it

**Every schedule is one short row.** The row reads: color dot · the schedule's name, then "shift · worker · how many rooms · where its rooms are" (building and floors), `Xm of Ym`, a bar, hours, and **▸**. **Tap the row to open it** (▾) — everything below in this section is INSIDE an opened row. Tap the row again to close it. The app remembers which rows are open. If only one schedule is listed, it is shown open.

**Reading a row's two numbers — they always agree.**
- **`446m of 460m`** — minutes of room work (on the fullest day, when days are picked) out of the minutes the schedule has for rooms: the shift less every break. Example: 7:00 AM–3:30 PM is 510 min; less a 30-minute unpaid lunch and a 20-minute paid break = 460.
- **`7.8h of 8h`** — the same thing on the PAID clock: room work **plus the paid breaks**, out of the paid hours of the shift. The unpaid lunch is in neither number. 446 + 20 = 466 min = 7.8h of 8h.
- Both turn **red at the same moment**: when the room work is over its minutes. Green = within the last half hour of full. Yellow = more than half an hour of room left.
- Do **not** add breaks or lunch on top of either number yourself — they are already accounted for. A schedule is over only when it is red.

**The bar above the list** narrows it:

- **Find a schedule** — type part of its name, shift, worker or note — **or a room number / room name it holds**. Schedules found by their own name are listed first; one found by a room says so ("has 1301 Exam Room").
- **Shift · Building · Floor · Kind** pickers (a picker is only there when there is more than one to pick from). Kind = Cleaning schedules, Floor Care, Sanitation routes, Policing routes, Projects.
- **Show** — All · **Over their hours** · **With time left** · **No rooms yet** · **No worker yet**.
- **Sort by** — Order they were made · Name, A to Z · Fullest first · Lightest first · Most rooms first.
- The count reads "36 schedules" or "Showing 12 of 36". **Clear filters** puts the whole list back. **Open all** / **Close all** open or close every listed row.
- The filter is remembered. **If a schedule seems to be missing, look for "Showing X of N" and tap Clear filters.** "No schedule matches" means the filter, not that schedules were lost.

To do something to a schedule (print, export, edit on the map, delete, days, breaks, note, room order): **find it, tap its row to open it**, then use the buttons inside.

Inside an opened row:

- A line such as "510 min shift − 50 min breaks = 460 min for rooms" — the minutes this schedule has.
- **🖨 Print schedule · ⬇ Client schedule export · ⬇ Fill sample template** (or one button per saved client template) **· 🗺 Edit on map · ✕** (delete the schedule — ask first).
- **▸ Breaks — …** opens this schedule's own breaks: switch one off, move its start, change its length. Changes here touch only this schedule; standard times are set in Scope. A break outside the shift's hours is skipped.
- **Days it runs** — `5-day · Mon–Fri`, `7-day · every day`, and a button for each day (Mon … Sun). See 9.6a: the days now decide a sheet and a time bar for each day.
- **hours** and a **break schedule** picker — used by the client export.
- **📝 Add a note to this schedule** — a note on the whole schedule (things that need to change). Type it and tap **Save note**; the card then shows a **red !** beside the schedule's name. **✕ Clear note** removes it. It is for Josh and his partner only: it is **not** printed on the schedule sheet and **not** in the client export.
- **Cleaned in this order** — the numbered rooms with their tasks and minutes; **↑ ↓** fix a mis-tap.
- **＋ Add non-space task (discharges…)** — pick the task, then how many. Time multiplies out, qualifiers included (5 discharges × (40 + 5 travel) = 225 minutes).
- Each **↻ round** the schedule makes appears as its own block under the rooms — "↻ Start-of-shift round · 7:00 AM – 7:04 AM · 4 min", "↻ 1:00 PM round …", "↻ End-of-day round …" — listing each room it visits, the task and its minutes. A round at a set time never cuts a room short: if the room before it runs past the time, the block says "set for 1:00 PM. The stop before it runs 3 min past that, so the round starts at 1:03 PM", and the rooms after it move later by the same amount. A room row that says **"rounds only — see below"** is visited only on rounds. If a block says the time is **outside the schedule's shift hours**, the round is done straight after the rooms: change the time in Scope, or the shift on the schedule.

### 9.6b Schedule colors

- **Tap a schedule's color dot** (on its row) to open the color picker under the row: **32 colors**. A **●** on a color means another schedule already has it. Tap a color to use it. **Any other color**: tap the color box, choose, then **Use this color**.
- A new schedule automatically takes a color no other schedule has (also past 32 schedules).
- **"🎨 N schedules have the same color as another schedule." → Give each its own color** (shown above the list when colors are shared — older workspaces had only 8 colors). It asks first, changes only colors, and schedules that already have a color of their own keep it. An admin can undo it in History. **Ask Josh before pressing it** — people may know their schedules by color.
- When colors are still hard to tell apart on the map, use **Rooms show → Schedule** (9.3) or the map's **Schedule** filter.

### 9.6a Day-by-day schedules — 5-day, 7-day, a sheet for each day

Not every room and not every task is done every day. Once a schedule's days are picked, the app works out **each day on its own**.

- **Pick the days** on the card: **5-day · Mon–Fri**, **7-day · every day**, or tap single days. With **no day picked** the schedule is one sheet with everything on it, as it always was — tapping every lit day off puts it back that way.
- **What goes on which day** comes from Scope, not from this card:
  - a **room type's "how often"** (Scope → Room types): a `7x / week` room is on every day the schedule runs; a `5x / week` room is on Monday to Friday; a `3x / week` room gets three days.
  - a **task's own "how often"** (Scope → Space tasks, or per room type): a `1x / week` task gets one of the room's days. A step of the General Clean always goes with the clean.
  - Where there is a choice of days, **the app picks them** so the days come out even **in minutes**, and it **remembers** the picks — adding a room later does not move what was already set.
- **Weekends are exactly the same as weekdays** — a check box, shown only on a schedule that runs on a weekend day as well as weekdays. **Ticked:** Saturday and Sunday carry the same rooms and tasks as a weekday (5-day rooms are cleaned on the weekend too). **Not ticked:** the weekend follows the room types — rooms and tasks done 5 times a week stay on Monday to Friday; the line under the box says how many rooms are left off the weekend. Ask Josh which one a 7-day schedule is meant to be; do not guess.
- **The day bars** — one per day: `Mon 31m of 460m`, the rooms that day, and red with "Nm over" when the day does not fit. The card's headline and the map's legend show the **fullest day**. While tapping rooms on in **🗺 Edit on map**, the strip above the map shows a small bar for each day.
- **⚠ "N rooms here are cleaned 6 or 7 days a week, but this schedule does not run on the weekend"** — a 5-day schedule holding 7-day rooms. Nobody has those rooms on Saturday and Sunday on this schedule. Tell Josh; building weekend schedules from them is not in the app yet (section 18).
- **▸ What is done on which days** — everything that is not done every day, grouped by task and how often ("High Dusting · 1x / week — 5 rooms — Mon 1 · Tue 2 …"), one row per room with its day buttons lit.
  - **Tap a day** to move it. A once-a-week task moves to the day tapped; anything else gains or loses that day. The row then says **moved by hand** and the app never moves it again. A warning shows if the days picked do not match how often it is set for.
  - **↺ let the app pick** gives a hand-moved row back to the app.
  - **⚖ Even out the days** — the app picks every day again so no day is heavier than it has to be; rows moved by hand stay where they are.
  - A task's day button is greyed on a day its room is not cleaned.
- In **Cleaned in this order**, a task that is not done every day shows its days after its name — "High Dusting (Tue)" — and a room shows "· Mon, Wed, Fri".
- **Every other week / Monthly**: the task gets one day, prints "(every other week)" or "(monthly)" after its name on that day's sheet, and its time is counted in full on that day.
- **Report** a day-by-day schedule by its bars: each day's minutes of minutes, and any day in red.

### 9.7 The checkbox above the cards

**Include proprietary details when printing or exporting — times, estimated minutes.** Off by default ("kept back until a contract is signed"). Off: the printed sheet hides the time column and estimated minutes, and the client Excel shows "—" for minutes. Leave it **off** unless Josh says otherwise. (The five-sheet Schedules export in 13.2 always carries its timing.)

---

## 10. Printing and exporting a schedule

### 10.1 🖨 Print schedule

Opens a preview: *"This is exactly what prints, every page full size: the room list, then your area on the floor plan."*

- **Every page in the preview is one real, full-size Letter page.** A schedule with more rooms than one page holds runs onto as many pages as it needs — a 180-room schedule is about a dozen. Each continued page has the title bar, a "ROOM CLEANING — CONTINUED · Sheet 2 of 3" bar and the column heads again; the totals strip is on the sheet's last page; the footer says "Continues on the next page" and "Page 3 of 12", counted across the whole print-out. **Print every page** — nothing is shrunk to fit any more, so a long print-out is correct. If a page ever comes out small, the device is showing an old copy of the app: reload it.

- **The room list — DAILY HOUSEKEEPING SCHEDULE:** shift, hours, date, unit, building; the cleaning procedure (when switched on in Scope); **ROOM CLEANING — IN ORDER** (#, room number, name, type, tasks for this clean, a DONE box); breaks and lunch in their place; each ↻ round as a band where it falls in the day ("↻ START-OF-SHIFT ROUND — THROUGH YOUR ROOMS BEFORE THE CLEANING STARTS", "↻ 1:00 PM ROUND — BACK THROUGH YOUR ROOMS", "↻ END-OF-DAY ROUND — …") with its rooms under it, numbered ↻ + the room's own stop number. Footer: "For Internal Use Only".
- **The last page — YOUR AREA:** the floor plan with this schedule's rooms highlighted and numbered in order.
- No employee name and no OpsMatrix branding appear anywhere on the sheet.
- The bar has the proprietary checkbox, **🖨 Print**, and **⬇ Save as PDF**. Save as PDF builds the file; a second button then appears — **📤 Print or save the PDF** on an iPad (the share sheet: Print, Save to Files, AirDrop, Mail) or **⬇ Download the PDF** on a computer. The two taps are on purpose.
- In the home-screen app the plain 🖨 Print button is not shown; use Save as PDF.
- **A schedule with its days picked (9.6a) prints as a stack.** The preview says *"a sheet for each of the N days, then your area on the floor plan"*, and the bar has **All N days · Mon · Tue · …**. Each day's page 1 is titled "DAILY HOUSEKEEPING SCHEDULE — MONDAY", shows the DAY where the date was, lists only that day's rooms and tasks, and is numbered "Page 2 of 8". **A room keeps its stop number on every day's sheet** — on a day it is not done, its number is simply missing — so the one floor-plan page at the end serves every day. Tap a single day to print that day alone. The PDF's name carries the days.
- **← Back** returns to the schedules.

### 10.2 ⬇ Client schedule export

Downloads **"<schedule name> — client schedule.xlsx"** — **the schedule as a daily list**: Monday's rooms in cleaning order, then Tuesday's, and so on for every day the schedule runs (five days, seven days…). **One row for every room on every day it is cleaned**, so a room done on Mondays only appears under Monday and nowhere else, and a task done once a week is among the room's tasks on that one day only.

Columns: **Day** (Monday…), **Order**, **Visit**, **Start Time**, then Room Number, Room Name, Room Type, Square Feet, Cleaning Tasks, Priority, Est. Minutes, Schedule #, Schedule, Shift, Hours, Building, Floor, Department, Days, Not Every Day. **There is no Stop # column in this file** (Josh, 2026-12-18: one number, not two) — it remains in the Schedules export workbook, whose sheets are joined by it.

- **Order is the exact order of the day**: 1, 2, 3… down each day with no gaps, starting again at 1 on the next day. **Every line counts — a room that is visited again on a round is its own line with its own Order number, placed where that visit happens.**
- **Visit** says what the line is: **Clean** for the room's own clean, or the round — "Start-of-shift round", "1:00 PM round", "End-of-day round".
- **Start Time** is the clock time of that line. Like Est. Minutes it reads "—" unless **Include proprietary details** is on.
- "Days" and "Not Every Day" still say, in words, the days the stop is made ("Mon–Fri") and its tasks that are not done on every one of them ("High Dusting: Mon").

**A schedule whose days have not been picked (9.6a) is written once, with Day blank** — pick its days first if the client needs the days.

**When the client's value list is loaded (13.2a)**, the sheet gains the client's own words at the far right: campus, building, building_code, area_type, area_type_title, room_occupancy_type, area_cleaning_priority, floor_type, activities, task_priority.

### 10.3 Client templates

**⬇ Fill sample template** fills the bundled sample layout. In the full product, Admin Settings → Exporting → **Schedule templates** can take a client's own sheet and add a button with its name to every schedule card; reading a new template needs the AI, so new templates cannot be added on the live sites.

---

## 11. Max Floor Care, Max Sanitation, Max Policing

All three build a route on the map and **ship it into Max Schedules** as a finished schedule. They never count as a room's cleaning.

### 11.1 Max Floor Care (tabs: Daily Schedules · Projects)

**Daily Schedules** opens straight into the builder:

1. **Schedule name**, **Shift**, **Technicians** (1–4), and an employee for each tech (or "assign employee later").
2. **Select equipment** — for each of the five floor-care tasks, tap its tile and pick the maker and model, or leave "Scope rate". The machine's rate prices that task on this schedule. Every stop includes 2 minutes of setup, no stop is under 3 minutes, and a maker's "maximum" speed is scheduled at 67%.
3. Pick who you are placing for (**For: Tech 1**) and optionally one task.
4. **🗺 Map / ☰ List** — colored rooms have floor-care work; grey rooms are not selectable. Tap rooms in running order. A room's card shows **Needs** and **Does not need**. Dust Mopping and Machine Sweeping are the same pass done two ways: booking one removes the other.
5. Watch **THIS SCHEDULE** on the right for each tech's hours.
6. **✓ Confirm — ship to Max Schedules**.

**☰ All floor-care schedules** lists the ones already built; **＋ Build Floor Care Schedule** starts another.

**Projects** is a month calendar. **＋ Add Project** → the kind of work (Carpet Extraction, Scrub, Scrub & Recoat, Strip & Refinish, Miscellaneous), hours × team members, a note, the room → then tap the date.

### 11.2 Max Sanitation — the soiled-utility run

1. **Route name** and **Shift**.
2. **📍 Drop the sanitation dock pin**, then tap where the dock is on the plan.
3. Tap soiled utility rooms in running order (only soiled utility / soiled hold rooms can be tapped). Tap a room twice and it is visited twice. **⏎ Return to dock** adds an unload mid-route.
4. The route is priced by real distance on the plan: 250 ft per minute walking, 3 minutes per pickup, 4 minutes per dock unload; the trip home is always included.
5. **✓ Ship to Max Schedules**. **Start over** clears it.

One floor per route. If the plan has no scale the app says so instead of inventing distances.

### 11.3 Max Policing — the porter round

Only lobbies, elevator lobbies, restrooms, waiting areas and corridors can be tapped. Tap the same space again to add another pass (three passes a day = three stops). **✓ Ship to Max Schedules**. The fuller frequency model is not built yet.

---

## 12. Scope — the rulebook (Admin only)

Menu → **Scope**. Everything that decides how long a room takes lives here. **A change here re-times every room and every schedule in the workspace at once** — back up first and change only what Josh asked for.

From top to bottom:

1. **📋 Set up Scope from an intake form** — choose the `.html` intake form a facility filled in. Every change is shown before anything is saved.
2. **General Clean — what it includes** — the account's one list of steps. Ticked = part of General Clean (no extra time). Unticked = an extra that adds its own time wherever a room carries it.
3. **Room types** — one card per type, grouped under the same 18 headings as the pickers. On a card:
   - **How often** (7x / week … Monthly, As needed) and the **ISSA match**; **Reset to ISSA** puts the industry rate back.
   - **Fixtures — "+ N min for each fixture in the room"**: 3 on a restroom type, 1 on every other, until someone changes it. Beside the box it says whether the number is the standard or was changed; **Back to the standard** undoes a change. An empty box means fixtures add no time for that type. Saving the type re-prices every room of that type at once.
   - **How it is timed:** *Timed by size* · *fixed minutes per room* · *fixed minutes + size* · *by its tasks* · *No General Clean — à la carte* (the extras are the whole job).
   - **General Clean = [fixed] + sq ft ÷ [rate] [unit]** with a live example ("Your typical 142 sq ft Patient Room = 3.9 min").
   - **General Clean includes** — follows the account's list, or is changed for this type only.
   - **Extras every <type> gets** — **＋ extra…** adds a task to every room of the type.
   - **Check the numbers** — a line such as "3 rooms of this type · typical 142 sq ft → 4 min · sizes 72–420 sq ft …" and a list of rooms whose size or time does not fit the rest. Use it to find mistakes.
   - **Duplicate type** copies a type to make a variant (for example a 5-day version: rename the copy "… (5x)" and set its how often). The copy starts with the original's formula, steps, automatic tasks and floor-crew rule. **✕** deletes it.
   - **Add room type** at the bottom.
4. **Space tasks (Cleaning · Floor care)** — each task's rate (minutes per square feet, or flat minutes), **Floor care only**, **Automatic on every room with** [Carpet / Hard floor — finished / Hard floor — unfinished] **except** [room types], **how often**, and **↻ Rounds**. **Create space task** adds one.
   - **↻ Rounds** decides WHEN the task is done. Nothing picked = with the room's own clean. Pick **Start of shift**, **End of day**, or enter a clock time and tap **＋ Add a time** (as many times as needed; **✕** on a time chip removes it) and the task becomes its own visit on each round picked — a start-of-shift pass through the rooms before the cleaning starts, a pass at the set time, a pass that finishes as the shift ends. **Each round counts the task's minutes again** (a 2-minute task on three rounds = 6 minutes a day for that room). A round at a set time goes into the schedule AT that time: the room-by-room run stops for it between two rooms, then carries on.
   - A rounds task is never also done with the room's clean. For "trash pulled first thing, then the clean, then a refresh at 1:00", make separate tasks — "Initial trash pull" (Start of shift), "Refresh" (1:00 PM) — give each its minutes, and put them on the rooms like any other task.
   - **⚠ "… is also a step of the General Clean for N room types"** under the picker means: in those rooms the task is part of the clean and is NOT put on a round. Make a task of its own for the round.
   - Tap **Save changes** under the section, as for every Scope section.
5. **Non-space tasks** — work that is not a room (Discharges, Day Porter, Cart Setup, Cart Teardown): minutes each, **＋ qualifier…**, and when it happens (*Any time · Start of shift · End of shift*). **Create non-space task**.
6. **Non-space task qualifiers** — add-ons per occurrence. **Travel time** (5 minutes) is built in. **Add qualifier**.
7. **Cleaning procedure** — the numbered steps printed above the room list, with **Print the procedure on schedules**, ↑ ↓ and **Add step**. The built-in steps are an example and print labeled as one.
8. **Break and lunch times** — each row: name, **on** [every shift / 1st / 2nd / 3rd Shift], **starts at**, **for N min**, **Unpaid**. **Add break**.
9. **Break schedules** — named sets of break and lunch windows used by the client export. **+ Break, + Lunch, Add break schedule**.
10. **Reset to healthcare standards** — puts the whole rulebook back to its defaults. Never without Josh's explicit yes and a backup.
11. **Data backup** — **💾 Download backup** saves everything (rooms, plans, schedules, rules, floor care) as one file. **Restore from a backup…** replaces what is on the device with the file — and, on a sign-in site, that then uploads to the organization. Treat Restore as the most dangerous button in the app.

---

## 13. Workload Intelligence, Exporting, History, Admin Settings, Max Team

### 13.1 Workload Intelligence (Admin) — how much work the building is

- **Overview** — Estimated FTE Requirement, daily and weekly hours, Model Coverage (the share of square footage classified well enough to calculate), cleanable / non-cleanable / unresolved areas, FTE by department, hours by floor.
- **Space Validation** — counts of what is missing (Needs review, Missing floor type, Missing square feet, No department assigned…), a searchable table, and multi-select to set room type, floor type, cleanability or department on many rooms at once. Approvals are remembered so the next import classifies itself.
- **Workload Breakdown** — System → Building → Floor → Department → Room. Tap a room for the full plain-English sum.
- **Assumptions** — the numbers the engine uses: productive minutes per shift (with a **Use N** button that takes Scope's figure) and shifts per week per full-time employee. *Estimated FTE = weekly workload minutes ÷ (productive minutes × shifts per week).*

### 13.2 Exporting (Admin)

1. **What do you want to export?** — Building, Floor, Department, Room. The line underneath confirms ("Exporting: Everything — 4 rooms, 654 sq ft").
2. **Pick the format:**
   - **🖨 Space report — print or PDF** — the finished room list for the selection, to print or hand over. Five columns: **Room #, Room Name, Room Type, Fixtures, Sq Ft**. **Cleanable space only:** a room EVS does not clean (a non-cleanable room type such as Shell Space, Mechanical or Electrical Room, or "Cleanable" unticked on the room) is left off, and the top bar says how many ("504 rooms EVS does not clean are left off"). The box **Include the N rooms EVS does not clean** on the preview puts them back — the report then says "Every room, cleaned or not" under its title, and the PDF's name ends "— every room". Leave the box off unless Josh asks for every room. Rooms are grouped under a bar for each building · floor ("EAST WING · FLOOR 2 — 42 rooms · 12,340 sq ft · 18 fixtures"), in room-number order, with a TOTAL line at the end and the totals (rooms, square feet, fixtures, buildings, floors) at the top. It opens a preview with **← Back**, **🖨 Print** (not in the home-screen app) and **⬇ Save as PDF** → then **📤 Print or save the PDF** on an iPad / **⬇ Download the PDF** on a computer — the same two taps as a schedule. The PDF is full-size Letter pages with the column names on every page and "Page 3 of 41" at the foot; a whole hospital is well over a hundred pages and is made in a moment. **The preview's top bar says what is not finished** ("Not finished yet: 3 with no room type, 1 with no square footage — they print with a dash") — tell Josh that count before he hands the report to anyone. Pick a building or a floor first for a shorter report.
   - **📄 Data export — Excel** — one row per room: Building, Floor, Department, Room Number, Room Name, Room Type, Floor Type, Fixtures, Square Feet, Priority.
   - **🔁 Re-import file — Excel** — the same rooms in OpsMatrix's own import layout. Uploaded back through ⬆ Import it updates the same rooms and never overwrites a newer manual edit.
   - **🗓 Schedules export — Excel** — every schedule in the workspace, as raw rows. The first sheet, **Daily List**, is every schedule a day at a time: one row for every room on every day it is cleaned, with the day, **Order** (1, 2, 3… down each schedule's day, a return visit on a round counted as its own line), the schedule, the stop number, that day's start and end times, the room, its tasks and minutes. Then five sheets (Schedules, Room Stops, Task Minutes, Schedule Tasks, Breaks): everything another system needs to re-create the schedules; these also say each schedule's **Week** ("5-day", "7-day") and carry **Mon…Sun** columns, **Y / N**. This file always includes times and estimated minutes.
3. **The client's own values** — see 13.2a.
4. **Schedule templates** — see 10.3.

For a complete copy of the workspace use Scope → **Data backup**, not these.

### 13.2a The client's own values (Admin, on the Exporting page)

A client can send a workbook of the words THEIR system uses — campuses, buildings, lookup values (area type, floor type, priorities…) and task activities. Loading it makes both schedule exports carry those words in extra columns, so the client's system can read the file without translating. **Your own columns never change; the client's are added to the right.**

1. **⬆ Load the client's value list** — pick the client's Excel file. A green line confirms what was read ("2 campuses, 14 buildings, 40 activities, 9 kinds of lookup value"). **⬆ Load a newer list** replaces it and keeps your picks; **✕ Take the list off** removes it (asks first) and the exports go back to your columns only.
2. **Campus** — pick the campus this workspace is. It is sent on every row.
3. Four folding groups, each headed **"N of M to check"** (amber) or **"all N matched"** (green): **Buildings · Floor types · Room types · Tasks → the client's activities**. Tap a group to open it. Each line is one of your words → a picker of the client's words. The picker's first choice is what the app worked out and how: *same name* (safe), *closest name — check it*, *not matched — sent as Other*, *not matched — left blank*. Pick the right one whenever the automatic answer is wrong or missing. Room types shows only the ones to check; **show all N room types** lists the rest.
4. **Task priority** — one value sent with every task (Normal unless you pick another).

What goes out: room priority 1 / 2 / 3 as the client's High / Medium / Low; a room type or floor type with no match as the client's "Other"; a building or task with no match is left blank. General Clean is sent as the client's room-clean activity (their restroom clean in a restroom, their stair clean in a stairwell). The Schedules export gains a last sheet, **Client Values**, listing every match so the client can check them.

**Not sent, because OpsMatrix does not keep it:** curtain type, curtain material, whether a room is occupied.

### 13.3 Admin Settings (Admin; a Classic page)

Tabs: **Shifts · Scope · Exporting · Workload Intelligence · Training · Account · Data**, then **history** (opens 13.6) (and **＋ add a teammate** on the sign-in sites).

- **Shifts** — each shift's name, start, end, code, target hours, and whether it is active. These hours drive every schedule's capacity and the printed times.
- **Account** — Organization Name (written into client exports when set) and Default Campus Name.
- **Data** — **Export JSON**, **Import JSON**, **Clear All Data**. Prefer Scope → Data backup. **Never tap Clear All Data.**
- **Training** — huddle topics for the Dashboard (full product only).

### 13.4 ＋ Add a teammate (Admin, sign-in sites)

Status pill → **＋ Add a teammate**: their name, email, **Scheduler** or **View only**, a suggested password → **Create login**. The card shows the email and password **once**. Josh does this himself — you must not see or carry the password. Changing a password, removing a teammate or changing a role is not in the app yet.

### 13.5 Max Team (a Classic page)

The roster by shift. **Add Employee** and **Import Roster**. Schedules can name a worker from this list; printed sheets never show the name.

---

### 13.6 History (Admin only) — every change, and undoing ONE of them

Menu → **History** (or Admin Settings → **history**). A Scheduler or View-only login has no History in the menu and cannot open it.

- **What is listed:** every change to **rooms and schedules**, newest first, grouped by day (Today, Yesterday, the date) — from this iPad and the other one. Each card has the time, one line saying what changed ("Room 501 — Room type: Office → Storage", "12 rooms — Department set to ICU", "Schedule 101 East — 4 rooms put on"), and who did it. Changes the app makes by itself start **"Done by the app:"**. Typing in one box counts as one change, not one per letter.
- **Find** narrows the list by room number, schedule or person; **Who** (when more than one person is in the list) shows one person's changes.
- **Show details** lists every room and field in the change, with the value before → after.
- **↶ Undo this change** takes back that ONE change. It asks first and says exactly what will go back ("This will put Room 501 back the way it was."), then **Yes, undo it** / **No, keep it**. Everything done since stays:
  - a detail goes back only if it still holds what that change left it with. If someone changed it again later, it is left alone and named ("Left alone: Room 504 (Department) — it has been changed again since"). If nothing can go back the page says "Nothing was undone" and why;
  - a deleted room comes back whole, on the schedules it was on; an added room is removed; rooms put on a schedule come off it and rooms taken off go back on — without touching rooms put on since.
- The undo is itself listed ("Undid: …", dashed card) and can be undone. The change that was undone is struck through and says "Already undone".
- **Merges, unmerges and splits are listed** in plain words ("Merged Room 502 into Room 501", "Split Room 600 into 3 rooms", "Unmerged Room 501 — Room 502 is a room again") and can be undone here like anything else: undoing a merge brings the room back and gives the kept room its old size and shape; undoing a split removes the new rooms and makes the room whole. Route and Floor Care stops a merge moved onto the kept room stay there.
- **Cannot be undone from here:** a change that touched too much to keep ("Too large to undo from here" — a whole building re-priced by a Scope change, a very large import).
- **Not listed at all:** changes to Scope's rules, floor plans and the Calibration Editor, routes and Floor Care, Max Team, shifts and settings. The list keeps roughly the latest 300 changes; the oldest drop off. Changes made before 2026-12-10 are not in it.
- Undoing something the app did by itself (for example the Mechanical filing, 5.2) sticks — the app does not do it again to that room.

## 14. Pages that exist only in the full product

Not on the live sign-in sites. You may meet them on the no-sign-in site or a local run.

- **Dashboard** — a day-at-a-glance page with reminders.
- **Max Calendar, Max Inspections, Max Logs, Max Reports, Max Notes** — management pages from the older app. Floor Care projects also appear on the calendar.
- **Ask Max** — an AI assistant (chat and voice) that can read and change data. It needs an API key or the organization's AI service. Do not use it for client work unless Josh asks.

---

## 15. Step-by-step playbooks

### A. Bring in a new floor from CAD (Admin)

1. Back up (Scope → Data backup → 💾 Download backup).
2. Max Space → Explorer: read the exact spelling of the building if it already exists.
3. **⬆ Import → 🗂 CAD floor with room data**. Type Account, Building, Floor. Choose the file.
4. In the Calibration Editor, look the floor over: rooms where they should be, numbers present.
5. **🚀 Ship to Max Space → Open the plan**.
6. Report: rooms imported, rooms with no number, rooms with no room type, and that all need a floor type.

### B. Validate a floor

1. Max Space → Map View, pick the building and floor. Count the red rooms (Explorer shows "⚠ N rooms missing details"). Shell space, mechanical and electrical rooms are not red and need nothing from you. (Rooms an older import typed Storage because they were named "ELEC CLOSET" / "MECH CLOSET" are switched to Electrical Room / Mechanical by the app itself the next time it opens — once per room; one put back to Storage by hand stays Storage.) The fastest way to work through what is left: Room List → Show › **Needs attention**, and fix each row in place.
2. **Names:** ✎ Rename with "Only rooms whose name looks unfinished" → check the preview → ✓ Rename.
3. **Room types:** use the Room type picker to find rooms with no type; set each in the room panel, or set one and ⎘ Clone it onto the identical rooms. To move a whole group to another type — all of floor 1's Exam Rooms to Exam Room 5X — use the Room List's **⇄ Change room type** (6.2).
4. **Floor types:** set one room of each kind, then ⎘ Clone (Floor type ticked) onto the rest. Only use values Josh gave you or that were recorded on the walk.
5. **Corridors and split rooms:** ⧉ Merge (playbook C).
6. **Departments:** 🏷 Departments (playbook D).
7. Re-check: Map View should show no red; Workload Intelligence → Space Validation should show zeros for Needs review, Missing floor type and Missing square feet.
8. Report what is still missing and why.

### C. Merge a floor's corridors into one

1. Back up. Agree with Josh which pieces are one corridor — and **where it stops** (for example "the west corridor, up to the lobby, not the lobby").
2. **Work out the pieces from the Room List first** (6.2, **📍 Where** on): filter Building + Floor, set Room type to Corridor (or whatever the pieces are typed), sort by **Where**. Start from the piece Josh named; its "next to" list shows the neighbouring pieces in bold. Follow the chain piece by piece and **stop at the room Josh named as the end** (the lobby, an elevator lobby, a differently-named corridor). Write down the room numbers and squares of the pieces to merge, and the piece that keeps its number. A piece on the other side of the lobby has squares on the other side of the floor (west ≈ low letters, east ≈ high letters when the floor is wider than tall) — leave it out.
3. **Merge them right there in the Room List:** **⧉ Merge rooms** → tick the piece that keeps its number first (it shows **stays**), then tick every other piece on your list → read the bar ("Room C401 stays · adding …") → **✓ Merge N rooms into Room C401**. If it is refused, the sentence names the pieces that do not touch and nothing has changed — check them against the map before going further. Then skip to step 6.
   **Or on the map:** Map View → **📍 Grid** on → **⧉ Merge** → tap the piece that should keep its number (find it by its square). **Read the bar: it must say "⧉ <that room> stays"** — if it names another room, **✕ Start over**. Then tap each other piece from your list, working outward so each one touches what is already merged.
4. If a piece is refused for not touching, look at the map: if it really is the same corridor, **⧉ Merge anyway**.
5. After each tap read the green line — it names the room that was merged in and the new square footage. If the name is not on your list, **↶ Undo** immediately.
6. **Done**. Tap a room inside the loop to confirm it is still its own room. Back in the Room List, the merged corridor's **Where** should now cover the squares of all its pieces, and the room it stopped at should still be listed on its own.

### D. Assign departments

Map View → **🏷 Departments** → tap the rooms → name and color → **✓ Assign N rooms** → repeat → **Done**. Check with **🏛 Dept outlines** on the Max Schedules map.

### E0. What a finished schedule should look like — the house rules

These are Josh's own rules for a schedule. Build to them, and say so when a schedule cannot meet one.

1. **One schedule is one worker's shift, called by the name Josh gives it** (9.1).
2. **The test is the paid eight hours.** The row's `7.8h of 8h` is the work plus the paid break against the paid hours; the unpaid lunch is not counted. Josh's question about every schedule is whether the worker can reliably fill the eight hours — not over, and not light.
3. **Close to full on every day.** Josh works to a 15-minute rule: each day of a schedule should come within 15 minutes of full and never go over. Ask him to confirm the rule in one line before rebalancing schedules that already exist; do not rebalance on your own.
4. **Five days or seven is Josh's decision for each schedule** (9.6a). Most outpatient areas are five days a week. A room type made in a 5-day version ("Exam Room 5X") lets the same kind of room be on either rhythm; ⇄ Change room type (6.2) re-types a filtered list in one step.
5. **Work that is not done every day is spread so the days carry even loads** — the day bars and **⚖ Even out the days**.
6. **The order is exact, and it is a deliverable.** The rooms are cleaned, printed and exported in the order on the schedule; a return visit on a round is its own line, where it happens (10.2). Lay the order out as a walk: start at the room nearest where the worker starts, go from neighbour to neighbour (the Room List's **📍 Where** column says what touches what), and finish near the start.
7. **One schedule, one piece of the building** — a wing, a unit, half a floor — so the floor-plan page is one block.
8. **Corridor, hallway and elevator-lobby floors belong to Max Floor Care** (5.3). A cleaning schedule may hold those rooms for their clean, never for floor work.
9. **Rooms EVS does not clean are on no schedule.**
10. **Put duties and rounds on before filling with rooms** — they use the same minutes.
11. **To fix a heavy or light schedule, move rooms at the border between two neighbouring schedules**, so each stays one walkable block. If every schedule on a floor is light, the floor has one schedule too many; if all are heavy, one too few — tell Josh.
12. **Do not schedule a red room.** A room that still "Needs attention" has the wrong minutes. Report it first.

### E. Build the schedules for a floor

1. Make sure the floor is validated (playbook B) — schedules built on blank rooms have wrong minutes.
2. Max Schedules → Schedules → create one schedule per worker-shift (name, shift — each takes its own color).
3. Tap the schedule's row to open it → **🗺 Edit on map** → tap rooms in walking order until the card is nearly full (`Xm of Ym`) → **Done**.
4. Repeat for the next schedule.
5. Map tab → Coverage → **Unscheduled rooms**: nothing that should be cleaned daily should be left grey.
6. **⚠ Unassigned Tasks**: clear what belongs to cleaning schedules; floor-care items go to Max Floor Care.
7. Add non-space tasks (discharges, cart setup) on each card where Josh wants them.
8. Report each schedule: its name, rooms, minutes of minutes, hours of hours, and each day's bar when its days are picked.

**Faster, with the Agent Console (3.6):** `unassigned` for the floor → `schedule.create` → `schedule.set` with the rooms in walking order → **Check only** → **Run** → `sheet` for each day (the running order with clock times and whether it is over) → `unassigned` again.

### E3. Make a schedule 5-day or 7-day

1. In Scope, make sure the room types say how often they are cleaned (`7x / week`, `5x / week`…) and any task that is not done at every clean has its own "how often" (`1x / week`). Scope is Admin only.
2. Max Schedules → Schedules → tap the schedule's row to open it → tap **5-day · Mon–Fri** or **7-day · every day** (Josh decides which).
3. On a 7-day schedule, ask Josh whether the weekend is **exactly the same** as a weekday; tick or leave the box to match his answer.
4. Read the day bars. A red day is over: move something off it (**▸ What is done on which days** → tap another day), tap **⚖ Even out the days**, or take a room off the schedule.
5. If the ⚠ weekend line shows, tell Josh which schedule and how many rooms.
6. **🖨 Print schedule** → check the stack: one sheet per day, the right rooms on Saturday and Sunday.
7. Report each day's "Nm of Mm", the check box's state, and anything moved by hand.

### E2. Put a task on rounds (Admin)

1. **Scope → Space tasks.** In the box at the bottom type the task's name ("Initial trash pull") and its minutes (**or flat min**, or 1 min per N sq ft).
2. On the **↻ Rounds** line tap **Start of shift** and/or **End of day**, and/or enter a time and tap **＋ Add a time**. The line underneath says what was picked.
3. **Create space task**, then **Save changes** under the section.
4. Put the task on the rooms the usual way: make it automatic for a room type in Scope → Room types (**＋ extra…**), or add it to single rooms in the room's side panel; then make sure a schedule covers it (Max Schedules → Map).
5. Check the schedule (Max Schedules → Schedules → tap its row to open it): the round appears as its own ↻ block with its start and end time, and the card's minutes include it. Report the card's "N m of M m" before and after.

### F. Print or save schedules

Schedules tab → tap the schedule's row to open it → **🖨 Print schedule** → check the proprietary box is as Josh wants → **⬇ Save as PDF** → **📤 Print or save the PDF** / **⬇ Download the PDF**. Repeat per schedule. Report the file names.

### G. Hand data to someone else

- Rooms: Exporting → narrow the selection → **📄 Data export**.
- One schedule for a client: open its row on the Schedules tab → **⬇ Client schedule export**.
- Every schedule for another system: Exporting → **🗓 Schedules export**.
- The same, in the client's own words: Exporting → **⬆ Load the client's value list** once, check the matches (13.2a), then export as usual.

### H. Back up, and restore

- Back up: Scope → Data backup → **💾 Download backup**. Tell Josh the file name.
- Restore: only on Josh's explicit instruction, after a fresh backup of the current state, and after reading him the warning that it replaces everything on the device.

### I. A day with no signal

Before leaving signal: pill says **☁ Saved to your organization** and, opened, **✓ Ready to work offline**. Work normally. Back in signal: wait for **☁ Saved to your organization** before closing or signing out.

---

## 16. What the messages mean, and what to do

| You see | Meaning | Do this |
|---|---|---|
| Rooms red on Max Space's map / "Needs attention" | A required detail is missing, usually floor type. | Open the room; fill what you were given; report the rest. |
| "✓ Not cleaned by EVS — nothing more is needed for this room." | The room's type is one EVS does not clean (shell, mechanical, electrical, telecom, shaft, roof), or Cleanable is unticked. It is complete and needs no schedule. | Nothing. If EVS does clean it, tick **Cleanable**. |
| ⚠ on a room in Max Schedules | It needs a task nobody is scheduled to do. | Open it; add it to a schedule, or take the task off if Josh says it is not needed. |
| 🧽 "Waiting on a Max Floor Care schedule: …" | Floor-care work is not booked. | Build it in Max Floor Care. |
| "A and B don't share a wall on this map, so they can't be drawn as one shape." (or "Another room sits between A and B…") + **⧉ Merge anyway** | The two rooms cannot be drawn as one outline. | Merge anyway only if they are truly one space. |
| "Room 490 doesn't touch Room C401 (or any of the other ticked rooms) on the floor map, so nothing was merged." (Room List) | A ticked room is not next to the others on the map. Nothing was merged. | Untick the rooms named and merge again; if they truly are one space, merge them on the Map View. |
| "↻ … round — this time is outside the schedule's shift hours, so the round is done straight after the rooms." (schedule card) | A task has a round at a clock time the schedule's shift does not cover. Nothing is lost; the round is done after the rooms. | Tell Josh. The time is changed in Scope → Space tasks, or the schedule moved to the right shift. |
| "⚠ Trash Pull is also a step of the General Clean for N room types …" (Scope) | A task put on a round is already part of those room types' clean; there it stays with the clean. | Create a separate task for the round ("Initial trash pull") instead. |
| "This device couldn't save the merge (it's out of storage space), so nothing changed." | The device is full. | Stop. Tell Josh; nothing was half-done. |
| "This room was merged before merges were remembered — to divide it, use ▦ Split." | The merge is older than 2026-12-10. | Use ▦ Split (6.6a) to cut it where the rooms were. |
| "What's left stays Room 501 … it is in 2 pieces, so Room 501B … is made too" | The new rooms cut the room in two. | Fine if intended (a corridor through the middle); otherwise ✕ the chip and pick again. |
| "↩ This login can't delete rooms or change settings — … put back" | A Scheduler login tried something only Admin may do. | Nothing was lost. Ask the Admin to do it. |
| **📴 Offline — …** | No connection. | Keep working. Do not sign out. |
| "STOP — … NOT been uploaded" on sign-out | There is unsent work. | Cancel. Get a connection and wait for "Saved to your organization". |
| "Which building?" on a map page | More than one building has floor maps. | Tap the building. |
| A map page is empty for a building | Its rooms came from a room list with no floor plan. | Normal. Use Room List; a plan can be attached later. |
| A button named in this guide is missing | Your login may not use it, or the page is not in this edition. | Check 3.2 and 3.3; tell Josh. |
| Rover: an amber box under 🎤 | The device's voice service has a problem. | Read Josh the steps in the box; use the keyboard-mic box meanwhile. |
| A .dwg file is refused | DWG is not readable. | Ask for the DXF or the converted `.omfloor`. |

---

## 17. Appendix for agents that drive a browser by script

Prefer the screens. This section is for getting to the right place and reading results reliably.

### 17.1 Addresses

| Address (after the site) | Screen |
|---|---|
| `maps.html` | Max Schedules — Map |
| `maps.html#tab-rooms` · `#tab-schedules` | Max Schedules — Rooms · Schedules |
| `maps.html#spaces` | Max Space — Explorer |
| `maps.html#spaces?view=list` · `?view=map` · `?view=studio` | Room List · Map View · Calibration Editor |
| `maps.html#scope` · `#workload` · `#exporting` · `#history` | Scope · Workload Intelligence · Exporting · History |
| `maps.html#floorcare` · `#sanitation` · `#policing` | The three route engines |
| `classic.html` | Classic (Max Team, Admin Settings; in the full product also the Dashboard) |
| `classic.html?demo=1` | Loads the made-up demo hospital — **no-sign-in builds only; never where real work lives** |

A change of only the part after `#` does not reload the page. **A reload does NOT give a clean state any more** (3.5a): the open room, the filters, the zoom and a schedule being edited on the map all come back. For a clean state, close what is open yourself — **✕** on the room panel, **Clear** on the filters, **Done** on an editing bar, **⤢ Fit plan** on the map.

### 17.2 Things that hold still on the page

- Rooms on a map: `g.proom path` (in list order). The selected room's group has class `sel`.
- The room side panel: `aside.pro-side`. Dialogs: `.pro-modal`. The building chooser: `.bcard`.
- The box being dragged in Departments: `rect.selbox`. Merge bar: `.mergebar`. The Room List's Where cell: `td.c-where` (square in `.wheresq`, neighbours in `.wherenear`, everything in its `aria-label`); the map's squares: `g.wheregrid` (one `text` per square). The Room List's merge: bar `.listmerge`, tick boxes in `td.c-pick` (the room that stays has `.staytag`), rows `tr.picked`, rows that did not touch `tr.apart`. Split bar: `.splitbar` (it is also a `.mergebar`); while a room is in squares each square is a `g.proom.tile` and the rooms already made carry a label-only `g.proom.ghost`. Rename panel: `.renamepanel`. Rover: `.rover`. Print preview: `.printwrap` with pages `.printpage`.
- Find a room: the box is `.roomfinder input.rfbox` (fill it), matches are `.rfhits button.rfhit` (first is the best match), "no room" messages are `.rfnone`; the pin on the map is `g.mapmarker.found`. To reach a room by script: fill the box, click the first `.rfhit`, then the room's group has class `sel`.
- Buttons are best found by their visible words, exactly as written in this guide.
- The map is an SVG that zooms and pans; to tap a room, use the room path's on-screen box, not plan coordinates.

### 17.3 Where the data sits (browser storage)

| Key | Holds |
|---|---|
| `opsmatrix_v7` | Rooms (`spaces`), schedules, employees, shifts, settings — and the History list (`settings.changeLog`) |
| `opsmatrix_v7_plans` | Floor maps |
| `opsmatrix_fusion_rules` | Scope's rulebook |
| `opsmatrix_fusion_nonspace` | Non-space tasks on schedules |
| `opsmatrix_fusion_floorcare` | Floor-care schedules and projects |
| `opsmatrix_fusion_routes` | Sanitation and policing routes |
| `opsmatrix_fusion_planstudio` | The Calibration Editor's saved drawings |
| `opsmatrix_fusion_aliases` | Remembered room-name → type approvals |

**Reading these to count or check is fine. Writing them directly is not**, on any site where real work lives: on a sign-in site a direct write uploads to the whole organization, skips every check the screens make, and cannot be undone. The one exception is the local, offline way of working described in `OPERATOR.md`, with a backup taken first.

A browser you start yourself has its own empty storage. It does not see what Josh's browser holds. On a sign-in site the data arrives after sign-in (which Josh does); on a no-sign-in site it arrives only by **Restore from a backup…**.

### 17.4 Checking your own work

After any change, re-read the screen: the "N of M rooms" line, the schedule card's `Xm of Ym`, the green ✓ line in a bulk tool, the status pill. Report those numbers.

---

## 18. Known limits — say these plainly when they matter

- **No real iPad or live sign-in was used to write this guide.** It comes from the code and from running the full product locally on 2026-12-09. Wording on the live sites can differ slightly where the AI is switched off.
- **The ↶ Undo beside a tool (Merge, Clone, a box of rooms) is one step deep** and only on the device that made the change; for anything older the Admin uses History (13.6), or ⤺ Unmerge for a merge (6.6). An undone merge brings the rooms back everywhere, but another device that had already redrawn its floor picture may keep showing the merged shape.
- **▦ Split and ⤺ Unmerge do not touch the Calibration Editor's saved drawings.** If an old drawing of that floor is shipped again from the Calibration Editor, it can put the old outlines back. Routes, Floor Care stops, inspections and notes stay with the original room after a split. Neither was tried on a real iPad or the live workspace when this was written (2026-12-10).
- **Overlapping wall lines on CAD floors** are how the map is drawn today (each room draws its own walls). They do not stop merging.
- **CAD names and types stay as drawn** until someone renames or types them; CAD has no floor type.
- **Weekend schedules are not built for you.** A 5-day schedule that holds 7-day rooms only warns that Saturday and Sunday are not covered. Only one schedule can do a room's General Clean, so a separate weekend schedule cannot take those rooms' cleans yet — the way to cover them today is a 7-day schedule with the weekend box left unticked.
- **Day-by-day schedules:** a room with no choice of days (a 5-day room on a 7-day schedule) cannot be put on a weekend day by hand — change its room type or tick the weekend box. Max Schedules' Rooms tab and Workload Intelligence do not show days. Every-other-week and monthly tasks have a day but not a chosen week.
- **Fixture time is by room type, not by kind of fixture.** A toilet and a sink count the same. Rooms brought in by the old magicplan scan or the old AI plan read were given a guessed fixture count (2 for a restroom, 1 for a patient, exam, isolation, OR or ER room) — that guess now adds time until someone sets the real count.
- **Max Policing** has no frequency model yet; passes are added by tapping again.
- **Teammates:** creating a login is in the app; changing a password or role, or removing someone, is not.
- **Client schedule templates** cannot be added on the live sites (that step used the AI).
- **Classic's own room form** offers an older, shorter list of room types — set room types in the hub's panels instead.
- **Rover's voice** depends on the device's own speech service; when it mishears, the card shows what it heard, and Undo fixes it.
