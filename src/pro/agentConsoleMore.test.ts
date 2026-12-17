// The agent console, the rest of the app: Scope, shifts, workers, a room's shape, floor care,
// routes, exports — each through the function its screen uses, all or nothing.
import { describe, it, expect } from "vitest";
import { noEffects, runConsole, consoleHelp, type ConsoleResult, type ConsoleSide, type ConsoleOpts } from "./agentConsole";
import { defaultRules, type Rules } from "./rules";
import { createSchedule, addRoomsToSchedule, coverageForSpace, syncSpaceMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { settleAllDayPlans } from "./dayPlan";
import { drawRoomsPicture } from "../bridge/aiPlanImport";

type P = { x: number; y: number };
const rect = (x0: number, y0: number, x1: number, y1: number): P[] => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const data = <T,>(r: ConsoleResult, n = 0) => r.results[n].data as T;

// one floor at 5 px per foot: two corridor pieces in a row, an office, a restroom, a soiled utility
// room and a loading dock room — and two offices with no shape
function floor(): { d: ClassicData; side: ConsoleSide; rules: Rules } {
  const rules = defaultRules();
  const shapes: [string, string, string, string, P[], number][] = [
    ["c1", "C401", "CORRIDOR", "Corridor", rect(100, 100, 400, 125), 300],
    ["c2", "C402", "CORRIDOR", "Corridor", rect(400, 100, 700, 125), 300],
    ["of", "450", "OFFICE", "Office", rect(100, 400, 300, 500), 800],
    ["rr", "460", "RESTROOM", "Restroom", rect(400, 400, 450, 450), 100],
    ["su", "470", "SOILED UTILITY", "Storage", rect(500, 400, 550, 450), 100],
    ["dk", "480", "DOCK", "Storage", rect(800, 400, 900, 500), 400]
  ];
  const d: ClassicData = {
    v7: {
      spaces: [
        ...shapes.map(([id, num, name, type, pts, sq]) => ({
          id, roomNumber: num, roomName: name, building: "Main", floor: "4", department: "4 East", roomType: type, floorType: "Hard floor — finished",
          squareFeet: sq, fixtureCount: 0, spaceTasks: [], visualPlanId: "p4", visualW: 1000, visualH: 600, visualPts: pts
        } as ClassicSpace)),
        { id: "o1", roomNumber: "501", roomName: "OFFICE", building: "Main", floor: "5", department: "5 West", roomType: "Office", floorType: "Carpet", squareFeet: 200, fixtureCount: 0, spaceTasks: [] } as ClassicSpace,
        { id: "o2", roomNumber: "502", roomName: "OFFICE", building: "Main", floor: "5", department: "5 West", roomType: "Office", floorType: "Carpet", squareFeet: 200, fixtureCount: 0, spaceTasks: [] } as ClassicSpace
      ],
      schedules: [], settings: {}
    },
    plans: [{
      id: "p4", building: "Main", floor: "4", w: 1000, h: 600, ratio: 5, source: "ai-plan-read",
      img: drawRoomsPicture(shapes.map((s) => s[4]), 1000, 600, 5), rooms: shapes.map((s) => ({ spaceId: s[0], pts: s[4] }))
    }] as never,
    nonSpace: []
  };
  for (const sp of d.v7.spaces!) { sp.spaceTasks = undefined as never; delete sp.spaceTasks; syncSpaceMinutes(sp, rules); }
  const s = createSchedule(d, "201", "1st Shift", "");
  s.days = [1, 2, 3, 4, 5];
  addRoomsToSchedule(d, rules, s.id, ["of", "rr", "o1", "o2"]);
  settleAllDayPlans(d, rules);
  return { d, rules, side: { routes: { sanitation: [], policing: [] }, floorCare: { schedules: [], projects: [] }, sets: [] } };
}
const mins = (d: ClassicData, id: string) => Number(d.v7.spaces!.find((s) => s.id === id)!.estimatedCleaningMinutes);

describe("Scope from the console", () => {
  it("reads the rulebook; a room type's rate changes every room of the type, and the list goes on under the new rulebook", () => {
    const { d, rules } = floor();
    const fx = noEffects();
    const before = mins(d, "of");
    const r = runConsole(d, rules, [
      { do: "scope" },
      { do: "scope.roomtype.set", type: "Office", set: { rate: 2000, frequency: "3x / week" } },
      { do: "scope" },
      { do: "week", schedule: "201" }
    ], { effects: fx });
    expect(r.ok).toBe(true);
    type Scope = { roomTypes: { name: string; rate: number; frequency: string }[]; tasks: { name: string }[]; breaks: unknown[] };
    expect(data<Scope>(r, 0).roomTypes.find((t) => t.name === "Office")!.rate).not.toBe(2000);
    expect(data<Scope>(r, 2).roomTypes.find((t) => t.name === "Office")).toMatchObject({ rate: 2000, frequency: "3x / week" });
    expect(mins(d, "of")).toBeGreaterThan(before);
    // the rulebook handed in is not touched; the new one is handed back to be saved
    expect(rules.roomTypes.find((t) => t.id === "office")!.frequency).not.toBe("3x / week");
    expect(fx.rules!.roomTypes.find((t) => t.id === "office")!.sqftPerHour).toBe(2000);
    // offices are 3 days a week now: the week lists them as movable
    expect(data<{ canMove: { room: string }[] }>(r, 3).canMove.map((x) => x.room).sort()).toEqual(["450", "501", "502"]);
  });
  it("a renamed type takes its rooms with it; a new type can be used further down the same list; a used type is not removed by accident", () => {
    const { d, rules } = floor();
    const r = runConsole(d, rules, [
      { do: "scope.roomtype.set", type: "Office", set: { name: "Private Office" } },
      { do: "scope.roomtype.add", name: "Sleep Lab", frequency: "5x / week", category: "clinical", set: { fixedMinutes: 5, method: "both" } },
      { do: "room.set", room: "501", set: { roomType: "Sleep Lab" } },
      { do: "room", room: "502" }
    ]);
    expect(r.ok).toBe(true);
    expect(d.v7.spaces!.find((s) => s.id === "o2")!.roomType).toBe("Private Office");
    expect(d.v7.spaces!.find((s) => s.id === "o1")!.roomType).toBe("Sleep Lab");
    expect(runConsole(clone(d), rules, [{ do: "scope.roomtype.remove", type: "Restroom" }]).error).toMatch(/1 room is still Restroom/);
    const forced = clone(d);
    expect(runConsole(forced, rules, [{ do: "scope.roomtype.remove", type: "Restroom", evenIfUsed: true }]).ok).toBe(true);
    expect(forced.v7.spaces!.find((s) => s.id === "rr")!.roomType).toBe("Restroom");
  });
  it("only an Admin login may; what is not a rate, a how-often or a method is refused", () => {
    const { d, rules } = floor();
    const sched: ConsoleOpts = { may: (what) => what !== "settings" };
    expect(runConsole(clone(d), rules, [{ do: "scope.roomtype.set", type: "Office", set: { rate: 2000 } }], sched).error).toMatch(/only an Admin login/);
    expect(runConsole(clone(d), rules, [{ do: "shift.set", shift: "1st Shift", starts: "6:00 AM" }], sched).error).toMatch(/only an Admin login/);
    expect(runConsole(clone(d), rules, [{ do: "scope" }, { do: "worker.add", name: "Pat Example" }], sched).ok).toBe(true);
    for (const [set, why] of [
      [{ rate: 0 }, /rate must be a number, 1 or more/], [{ frequency: "daily" }, /not a how-often/], [{ method: "guess" }, /method is one of/],
      [{ color: "red" }, /cannot be set on a room type/], [{ generalClean: ["Polishing"] }, /"Polishing" is not a task/], [{}, /nothing to set/]
    ] as const) expect(runConsole(clone(d), rules, [{ do: "scope.roomtype.set", type: "Office", set }]).error).toMatch(why);
  });
  it("tasks: added, given to a room, put on a round, renamed, and removed only when said twice", () => {
    const { d, rules } = floor();
    const fx = noEffects();
    const r = runConsole(d, rules, [
      { do: "scope.task.add", name: "Glass Cleaning", flatMinutes: 4 },
      { do: "room.tasks", room: "450", add: ["Glass Cleaning"] },
      { do: "scope.task.set", task: "Glass Cleaning", set: { flatMinutes: 10, rounds: ["end", "1:00 PM"] } },
      { do: "scope.roomtype.set", type: "Restroom", set: { autoTasks: ["Glass Cleaning"], taskFrequency: { "Glass Cleaning": "1x / week" } } },
      { do: "scope" }
    ], { effects: fx });
    expect(r.ok).toBe(true);
    const t = fx.rules!.tasks.find((x) => x.label === "Glass Cleaning")!;
    expect(t).toMatchObject({ flatMin: 10, sqftPerMin: null, rounds: [{ at: "time", time: "13:00" }, { at: "end" }] });
    expect(t.autoFor).toEqual(["restroom"]);
    expect(t.frequencyFor).toEqual({ restroom: "1x / week" });
    expect(d.v7.spaces!.find((s) => s.id === "of")!.spaceTasks).toContain(t.id);
    // the restroom follows its type's new automatic task, and the schedule that has it took the task up
    expect(coverageForSpace(d, "rr")[0].tasks).toContain(t.id);
    type Scope = { tasks: { name: string; rounds: string[] }[]; roomTypes: { name: string; autoTasks: string[]; taskFrequency?: Record<string, string> }[] };
    expect(data<Scope>(r, 4).tasks.find((x) => x.name === "Glass Cleaning")!.rounds).toEqual(["13:00", "end"]);
    expect(data<Scope>(r, 4).roomTypes.find((x) => x.name === "Restroom")).toMatchObject({ autoTasks: ["Glass Cleaning"], taskFrequency: { "Glass Cleaning": "1x / week" } });
    const next = fx.rules!;
    expect(runConsole(clone(d), next, [{ do: "scope.task.remove", task: "Glass Cleaning" }]).error).toMatch(/rooms? ha(s|ve) Glass Cleaning/);
    const gone = clone(d), fx2 = noEffects();
    expect(runConsole(gone, next, [{ do: "scope.task.remove", task: "Glass Cleaning", evenIfUsed: true }], { effects: fx2 }).ok).toBe(true);
    expect(fx2.rules!.tasks.some((x) => x.label === "Glass Cleaning")).toBe(false);
    expect(gone.v7.spaces!.find((s) => s.id === "of")!.spaceTasks).not.toContain(t.id);
    expect(coverageForSpace(gone, "rr")[0].tasks).not.toContain(t.id);
    expect(runConsole(clone(d), next, [{ do: "scope.task.add", name: "glass cleaning", flatMinutes: 1 }]).error).toMatch(/already exists/);
    expect(runConsole(clone(d), next, [{ do: "scope.task.set", task: "Glass Cleaning", set: { rounds: ["noon-ish"] } }]).error).toMatch(/not a round/);
  });
  it("duties, breaks, the general settings and the procedure", () => {
    const { d, rules } = floor();
    const fx = noEffects();
    const r = runConsole(d, rules, [
      { do: "scope.duty.add", name: "Linen Run", minutes: 20, when: "start" },
      { do: "duty.add", schedule: "201", duty: "Linen Run", count: 2 },
      { do: "scope.duty.set", duty: "Linen Run", set: { minutes: 30, name: "Linen Round" } },
      { do: "schedule", schedule: "201" },
      { do: "scope.break.add", name: "Tea", start: "2:00 pm", minutes: 10, shift: "1st shift" },
      { do: "scope.break.set", break: "Tea", set: { minutes: 15, unpaid: true } },
      { do: "scope.general", set: { productiveMinutes: 400, generalClean: ["Trash Pull"] } },
      { do: "scope.procedure", steps: ["Knock", { title: "Empty trash", detail: "Replace liners" }], show: true },
      { do: "sheet", schedule: "201", day: "Mon" }
    ], { effects: fx });
    expect(r.ok).toBe(true);
    expect(data<{ duties: unknown[] }>(r, 3).duties).toEqual([{ name: "Linen Round", count: 2, minutes: 60 }]);
    const next = fx.rules!;
    expect(next.breaks.find((b) => b.label === "Tea")).toMatchObject({ start: "2:00 PM", minutes: 15, unpaid: true, shift: "1st Shift" });
    expect(next.general).toMatchObject({ productiveMinutes: 400, includedTasks: ["trash-pull"] });
    expect(next.procedure).toMatchObject({ example: false, show: true, steps: [{ title: "Knock" }, { title: "Empty trash", detail: "Replace liners" }] });
    expect(data<{ stops: { what: string; name?: string }[] }>(r, 8).stops.some((s) => s.what === "break" && s.name === "Tea")).toBe(true);
    expect(runConsole(clone(d), next, [{ do: "scope.duty.remove", duty: "Linen Round" }]).error).toMatch(/is on 1 schedule/);
    expect(runConsole(clone(d), next, [{ do: "scope.break.remove", break: "Tea" }]).ok).toBe(true);
    expect(runConsole(clone(d), next, [{ do: "scope.break.add", name: "X", start: "half two", minutes: 5 }]).error).toMatch(/time like 3:00 PM/);
  });
});

describe("shifts, workers, departments", () => {
  it("a shift's hours move every schedule on it; a worker is added and renamed with the schedule following; a department gets its color", () => {
    const { d, rules } = floor();
    const r = runConsole(d, rules, [
      { do: "shift.set", shift: "1st shift", starts: "6:00 am", ends: "2:30 PM" },
      { do: "shifts" },
      { do: "worker.add", name: "Pat Example", shift: "1st Shift" },
      { do: "schedule.worker", schedule: "201", worker: "Pat Example" },
      { do: "worker.set", worker: "Pat Example", set: { name: "Pat Sample", role: "Lead" } },
      { do: "schedule", schedule: "201" },
      { do: "department.color", department: "4 east", color: "#0A7F5A" },
      { do: "departments" },
      { do: "sheet", schedule: "201", day: "Mon" }
    ]);
    expect(r.ok).toBe(true);
    expect(data<{ name: string; starts: string; ends: string }[]>(r, 1)[0]).toEqual({ name: "1st Shift", starts: "6:00 AM", ends: "2:30 PM" });
    expect(data<{ worker: string }>(r, 5).worker).toBe("Pat Sample");
    expect(d.v7.employees![0]).toMatchObject({ displayName: "Pat Sample", firstName: "Pat", lastName: "Sample", role: "Lead", shift: "1st Shift" });
    expect(data<{ name: string; color: string; picked: boolean; rooms: number }[]>(r, 7).find((x) => x.name === "4 East")).toMatchObject({ color: "#0a7f5a", picked: true, rooms: 6 });
    expect(data<{ starts: string }>(r, 8).starts).toBe("6:00 AM");
    expect(runConsole(clone(d), rules, [{ do: "worker.add", name: "pat sample" }]).error).toMatch(/already on the list/);
    expect(runConsole(clone(d), rules, [{ do: "department.color", department: "9 North", color: "#000000" }]).error).toMatch(/no room is in a department called 9 North/);
    expect(runConsole(clone(d), rules, [{ do: "shift.set", shift: "1st Shift", starts: "sunrise" }]).error).toMatch(/time like 3:00 PM/);
  });
});

describe("a room's shape: split and un-merge", () => {
  it("split into equal pieces: the room keeps its number, the new rooms are on the same schedules and on the floor map", () => {
    const { d, rules } = floor();
    const fx = noEffects();
    const r = runConsole(d, rules, [{ do: "room.squares", room: "450" }, { do: "room.split", room: "450", into: 2, numbers: ["451"] }, { do: "schedule", schedule: "201" }], { effects: fx });
    expect(r.ok).toBe(true);
    expect(data<{ squares: string[] }>(r, 0).squares.length).toBeGreaterThan(4);
    const made = data<{ rooms: { id: string; number: string; squareFeet: number }[] }>(r, 1).rooms;
    expect(made.map((x) => x.number)).toEqual(["450", "451"]);
    expect(made.map((x) => x.squareFeet)).toEqual([400, 400]);
    expect(data<{ roomList: { number: string }[] }>(r, 2).roomList.map((x) => x.number)).toEqual(["450", "451", "460", "501", "502"]);
    expect(fx.plans).toBe(true);
    expect((d.plans[0] as unknown as { rooms: { spaceId: string }[] }).rooms.some((x) => x.spaceId === made[1].id)).toBe(true);
    expect(runConsole(clone(d), rules, [{ do: "room.split", room: "501", into: 2 }]).error).toMatch(/no shape on a floor map/);
    expect(runConsole(clone(d), rules, [{ do: "room.split", room: "460", into: 2, numbers: ["470"] }]).error).toMatch(/already on that floor/);
    expect(runConsole(clone(d), rules, [{ do: "room.split", room: "460", into: 2 }], { may: (x) => x !== "merge-spaces" }).error).toMatch(/cannot split/);
  });
  it("split by squares picked, and un-merge of a merged corridor", () => {
    const { d, rules, side } = floor();
    const sq = data<{ squares: string[]; columns: number }>(runConsole(d, rules, [{ do: "room.squares", room: "450", across: 4 }]));
    const left = sq.squares.filter((id) => Number(id.split(":")[1]) === 0);
    const r = runConsole(d, rules, [{ do: "room.split", room: "450", across: 4, pieces: [{ roomNumber: "450W", roomName: "WEST END", squares: left }] }]);
    expect(r.ok).toBe(true);
    expect(d.v7.spaces!.find((s) => s.roomNumber === "450W")).toMatchObject({ roomName: "WEST END", squareFeet: 200, roomType: "Office" });
    const m = runConsole(d, rules, [{ do: "room.merge", keep: "C401", rooms: ["C402"] }, { do: "room.unmerge", room: "C401" }, { do: "rooms", where: { type: "Corridor" } }], { side: () => side });
    expect(m.ok).toBe(true);
    expect(data<{ rooms: { number: string; squareFeet: number }[] }>(m, 2).rooms.map((x) => `${x.number}:${x.squareFeet}`)).toEqual(["C401:300", "C402:300"]);
    expect(runConsole(clone(d), rules, [{ do: "room.unmerge", room: "460" }]).error).toMatch(/wasn't made by merging/);
  });
});

describe("floor care, sanitation and policing schedules", () => {
  it("a floor-care schedule is made, shipped into Max Schedules, changed and deleted — in the side store handed back", () => {
    const { d, rules, side } = floor();
    d.v7.employees = [{ id: "e1", displayName: "Pat Example" }];
    const fx = noEffects();
    const r = runConsole(d, rules, [
      { do: "floorcare.save", name: "Night floors", shift: "3rd Shift", techs: ["Pat Example", ""], equipment: { "Machine Scrubbing": { label: "Scrubber", sqftPerHour: 18000 } },
        stops: [{ room: "C401", task: "Machine Scrubbing" }, { room: "C402", task: "Machine Scrubbing", tech: "T2" }, { room: "C401", task: "Dust Mopping" }] },
      { do: "floorcare" },
      { do: "schedules" }
    ], { side: () => side, effects: fx });
    expect(r.ok).toBe(true);
    expect(side.floorCare.schedules).toHaveLength(0); // the store handed in is not touched
    expect(fx.floorCare).toBe(true);
    const fc = fx.side!.floorCare.schedules[0];
    expect(fc).toMatchObject({ name: "Night floors", shift: "3rd Shift", techs: [{ key: "T1", employeeId: "e1", name: "Pat Example" }, { key: "T2" }] });
    expect(fc.stops).toEqual([{ spaceId: "c1", taskId: "auto-scrub", techKey: "T1" }, { spaceId: "c2", taskId: "auto-scrub", techKey: "T2" }, { spaceId: "c1", taskId: "dust-mop", techKey: "T1" }]);
    const shipped = d.v7.schedules!.find((s) => s.floorCareId === fc.id)!;
    expect(shipped).toMatchObject({ name: "Night floors", spaceOrder: ["c1", "c2"], id: fc.linkedScheduleId });
    expect(Number(shipped.floorCareMinutes)).toBeGreaterThan(0);
    expect(data<{ name: string; stops: { room: string; task: string; tech: string; minutes: number }[] }[]>(r, 1)[0].stops[1]).toMatchObject({ room: "C402", task: "Machine Scrubbing", tech: "T2" });
    expect(data<{ name: string }[]>(r, 2).map((s) => s.name)).toContain("Night floors");
    const again = () => ({ side: () => fx.side!, effects: noEffects() });
    expect(runConsole(clone(d), rules, [{ do: "floorcare.save", name: "Days", stops: [{ room: "C401", task: "Machine Scrubbing" }] }], again()).error).toMatch(/already on a floor-care schedule/);
    expect(runConsole(clone(d), rules, [{ do: "floorcare.save", name: "Days", stops: [{ room: "C402", task: "Machine Sweeping" }] }], again()).ok).toBe(true);
    expect(runConsole(clone(d), rules, [{ do: "floorcare.save", name: "Days", stops: [{ room: "C401", task: "Machine Sweeping" }] }], again()).error).toMatch(/does not apply to room C401/);
    expect(runConsole(clone(d), rules, [{ do: "floorcare.save", name: "Days", stops: [{ room: "450", task: "Trash Pull" }] }], again()).error).toMatch(/not a floor-care task/);
    expect(runConsole(clone(d), rules, [{ do: "floorcare.save", name: "201", stops: [{ room: "C402", task: "Machine Sweeping" }] }], again()).error).toMatch(/already exists in Max Schedules/);
    const del = again();
    const gone = clone(d);
    expect(runConsole(gone, rules, [{ do: "floorcare.delete", name: "night floors" }], del).ok).toBe(true);
    expect(del.effects.side!.floorCare.schedules).toHaveLength(0);
    expect(gone.v7.schedules!.some((s) => s.floorCareId)).toBe(false);
    expect(runConsole(clone(d), rules, [{ do: "floorcare" }]).error).toMatch(/cannot be reached from here/);
  });
  it("a sanitation run and a porter round, each shipped as a route schedule", () => {
    const { d, rules, side } = floor();
    const fx = noEffects();
    const r = runConsole(d, rules, [
      { do: "sanitation.save", name: "Soiled run", dock: { room: "480" }, stops: ["470", "DOCK", "470"] },
      { do: "policing.save", name: "Porter", shift: "2nd Shift", stops: [{ room: "460", task: "Trash Pull" }, { room: "C401", task: "Spot Mopping" }] },
      { do: "routes" }
    ], { side: () => side, effects: fx });
    expect(r.ok).toBe(true);
    expect(fx.routes).toBe(true);
    const san = fx.side!.routes.sanitation[0];
    expect(san).toMatchObject({ name: "Soiled run", planId: "p4", building: "Main", dock: { x: 850, y: 450 }, seq: ["su", "DOCK", "su"] });
    expect(d.v7.schedules!.find((s) => s.id === san.linkedScheduleId)).toMatchObject({ routeOnly: true, name: "Soiled run", spaceOrder: ["su"] });
    expect(data<{ minutes: number }>(r, 0).minutes).toBeGreaterThan(6);
    const pol = fx.side!.routes.policing[0];
    expect(pol.stops).toEqual([{ spaceId: "rr", taskId: "trash-pull" }, { spaceId: "c1", taskId: "spot-mop" }]);
    expect(d.v7.schedules!.find((s) => s.id === pol.linkedScheduleId)).toMatchObject({ routeOnly: true, shift: "2nd Shift", spaceOrder: ["rr", "c1"] });
    type Routes = { sanitation: { stops: string[] }[]; policing: { stops: { room: string; task: string }[] }[] };
    expect(data<Routes>(r, 2).sanitation[0].stops).toEqual(["470", "DOCK", "470"]);
    expect(data<Routes>(r, 2).policing[0].stops[1]).toEqual({ room: "C401", task: "Spot Mopping" });
    const o = () => ({ side: () => fx.side!, effects: noEffects() });
    expect(runConsole(clone(d), rules, [{ do: "sanitation.save", name: "X", dock: { room: "480" }, stops: ["450"] }], o()).error).toMatch(/not a soiled utility room/);
    expect(runConsole(clone(d), rules, [{ do: "sanitation.save", name: "X", stops: ["470"] }], o()).error).toMatch(/needs a dock/);
    expect(runConsole(clone(d), rules, [{ do: "policing.save", name: "X", stops: [{ room: "450", task: "Trash Pull" }] }], o()).error).toMatch(/porter round does not go there/);
    expect(runConsole(clone(d), rules, [{ do: "policing.save", name: "X", stops: [{ room: "460", task: "Burnishing" }] }], o()).error).toMatch(/not a task a porter carries/);
    const del = o(), gone = clone(d);
    expect(runConsole(gone, rules, [{ do: "sanitation.delete", name: "Soiled run" }, { do: "policing.delete", name: "Porter" }], del).ok).toBe(true);
    expect(del.effects.side!.routes).toEqual({ sanitation: [], policing: [] });
    expect(gone.v7.schedules!.map((s) => s.name)).toEqual(["201"]);
  });
});

describe("exports and workload as data", () => {
  it("the same rows the Exporting page writes, and the workload figures", () => {
    const { d, rules } = floor();
    const r = runConsole(d, rules, [
      { do: "export", what: "rooms", floor: "5" }, { do: "export", what: "schedules" }, { do: "export", what: "client", schedule: "201", limit: 3 },
      { do: "workload", by: "floor" }, { do: "workload" }
    ]);
    expect(r.ok).toBe(true);
    type Sheets = { sheets: { name: string; header: string[]; count: number; shown: number; rows: unknown[][] }[] };
    expect(data<Sheets>(r, 0).sheets[0]).toMatchObject({ count: 2, header: expect.arrayContaining(["Room Number", "Square Feet"]) });
    expect(data<Sheets>(r, 0).sheets[0].rows.map((x) => x[3])).toEqual(["501", "502"]);
    expect(data<Sheets>(r, 1).sheets.length).toBeGreaterThan(3);
    const client = data<Sheets>(r, 2).sheets[0];
    expect(client.header[0]).toBe("Day");
    expect(client.shown).toBe(3);
    expect(client.count).toBe(20); // four rooms, Monday to Friday
    type Work = { all: { rooms: number; weeklyHours: number }; groups: { name: string; rooms: number }[] };
    expect(data<Work>(r, 3).all.rooms).toBe(8);
    expect(data<Work>(r, 3).groups.map((g) => g.rooms).sort()).toEqual([2, 6]);
    expect(data<Work>(r, 4).groups).toHaveLength(1);
    expect(runConsole(d, rules, [{ do: "export", what: "everything" }]).error).toMatch(/what is "schedules"/);
  });
  it("help lists both halves, and says what the console will never do", () => {
    const h = consoleHelp();
    expect(Object.keys(h.change)).toEqual(expect.arrayContaining(["schedule.order", "scope.roomtype.set", "floorcare.save", "room.split"]));
    expect(Object.keys(h.read)).toEqual(expect.arrayContaining(["schedules", "scope", "export"]));
    expect(h.notes.join(" ")).toMatch(/Never in the console/);
    expect(h.notes.join(" ")).not.toMatch(/Not here yet/);
  });
});
