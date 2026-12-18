// The client's own values (clientValues.ts): reading their workbook, matching what a thing is called
// here to what THEY call it, and the columns the exports add. The lists here are made up — a real
// client's list is uploaded in the app and never lives in this repository.
import { describe, it, expect } from "vitest";
import {
  parseClientValues, loadClientValues, writeClientValues, carryPicks, resolverFor, setClientPick, clientTaskKeys,
  taskKey, nameWords, nameScore, bestMatch, GC_RESTROOM, GC_STAIR, type ClientValues
} from "./clientValues";
import {
  clientScheduleRows, schedulesWorkbookSheets, clientValueRows,
  CLIENT_SCHEDULE_HEADERS, CLIENT_ROOM_HEADERS, DAY_HEADERS, DAILY_LIST_HEADERS, STOPS_SHEET_HEADERS, TASK_MINUTES_HEADERS
} from "./exportData";
import { createSchedule, type ClassicData } from "./classicStore";
import { defaultRules } from "./rules";

const rules = defaultRules();

/** a client's workbook, as the spreadsheet reader hands it over */
function workbook() {
  return [
    { name: "Activities", rows: [
      ["Activity Name", "description"],
      ["Room Clean - Daily", "The standard room clean."], ["Restroom Clean", ""], ["Stair Clean", ""], ["Wet Mop", ""], ["Dust Mop", ""],
      ["Vacuum", ""], ["High Dust", "null"], ["Trash Removal", ""], ["Auto Scrubbing", ""], ["Burnishing", ""],
      ["Discharge Clean", ""], ["Equipment Setup", ""], ["Equipment Breakdown", ""], ["Meeting", ""]
    ] },
    { name: "Campus", rows: [["North Campus"], ["South Campus"]] },
    { name: "Building", rows: [["E - East Hospital", "E"], ["PT-Practice Tower", "PT"], ["GH-Garden House", "GH"], ["W - West Pavilion", "W"]] },
    { name: "Lookups", rows: [
      ["Lookup Type", "Name", "Title", "Value", "Description", "Category"],
      ["area_type", "patient_room_private", "Patient Room Private", "patient_room_private", "x", "Patient Care"],
      ["area_type", "exam_room", "Exam Room", "exam_room", "", "Clinical"],
      ["area_type", "corridor", "Corridor", "corridor", "", ""],
      ["area_type", "lobby", "Lobby", "lobby", "", ""],
      ["area_type", "elevator", "Elevator", "elevator", "", ""],
      ["area_type", "restroom", "Restroom", "restroom", "", ""],
      ["area_type", "other", "Other", "other", "", ""],
      ["room_occupancy_type", "none", "None", "none", "null", "null"],
      ["room_occupancy_type", "private", "Private", "Private", "", ""],
      ["room_occupancy_type", "semi_private", "Semi-Private", "Semi-Private", "", ""],
      ["area_cleaning_priority", "critical", "Critical", "Critical", "", ""],
      ["area_cleaning_priority", "high", "High", "High", "", ""],
      ["area_cleaning_priority", "medium", "Medium", "Medium", "", ""],
      ["area_cleaning_priority", "low", "Low", "Low", "", ""],
      ["task_priority", "low", "Low", "Low", "", ""],
      ["task_priority", "high", "High", "High", "", ""],
      ["task_priority", "normal", "Normal", "Normal", "", ""],
      ["floor_type", "vct", "VCT", "VCT", "", ""],
      ["floor_type", "carpet", "Carpet", "Carpet", "", ""],
      ["floor_type", "other", "Other", "Other", "", ""]
    ] }
  ];
}
const values = (): ClientValues => parseClientValues(workbook(), "client-values.xlsx");

describe("reading the client's workbook", () => {
  it("finds the four lists by their sheet names and skips the header rows", () => {
    const v = values();
    expect(v.fileName).toBe("client-values.xlsx");
    expect(v.campuses).toEqual(["North Campus", "South Campus"]);
    expect(v.buildings[0]).toEqual({ name: "E - East Hospital", code: "E" });
    expect(v.buildings).toHaveLength(4);
    expect(v.activities).toHaveLength(14);
    expect(v.activities[0]).toBe("Room Clean - Daily");
    expect(Object.keys(v.lookups).sort()).toEqual(["area_cleaning_priority", "area_type", "floor_type", "room_occupancy_type", "task_priority"]);
    expect(v.lookups.area_type[0]).toEqual({ name: "patient_room_private", title: "Patient Room Private", value: "patient_room_private" });
    expect(v.lookups.room_occupancy_type.map((l) => l.value)).toEqual(["none", "Private", "Semi-Private"]);
  });
  it("says so plainly when the file is something else", () => {
    expect(() => parseClientValues([{ name: "Sheet1", rows: [["Room", "Type"], ["101", "Office"]] }])).toThrow(/none of the lists/);
  });
  it("is kept with the workspace, and taken off again", () => {
    const d: ClassicData = { v7: { spaces: [], settings: { orgName: "Mine" } }, plans: [], nonSpace: [] };
    expect(loadClientValues(d)).toBeNull();
    writeClientValues(d, values());
    expect(loadClientValues(d)!.campuses).toHaveLength(2);
    expect((d.v7.settings as Record<string, unknown>).orgName).toBe("Mine");
    writeClientValues(d, null);
    expect(loadClientValues(d)).toBeNull();
  });
  it("a newer list keeps the picks that are still on it", () => {
    const old = { ...values(), map: { campus: "South Campus", buildings: { Tower: "PT-Practice Tower", Gone: "Old Wing" }, floorTypes: { "Hard floor — finished": "VCT" }, tasks: { Mopping: "Wet Mop", X: "No Longer There" }, taskPriority: "High" } };
    const next = carryPicks(values(), old);
    expect(next.map).toEqual({ campus: "South Campus", buildings: { Tower: "PT-Practice Tower" }, floorTypes: { "Hard floor — finished": "VCT" }, roomTypes: {}, tasks: { Mopping: "Wet Mop" }, taskPriority: "High" });
  });
});

describe("matching names", () => {
  it("compares the words of a name, not its endings or its punctuation", () => {
    expect(nameWords("Vacuuming")).toEqual(["vacuum"]);
    expect(nameWords("Patient Rooms & Open/Shared Areas")).toEqual(["patient", "room", "open", "shared"]);
    expect(nameScore("High Dusting", "High Dust")).toBe(1);
    expect(nameScore("Exam Room", "exam_room")).toBe(1);
    expect(nameScore("Elevator Lobby", "Lobby")).toBe(0.5);
  });
  it("takes the closest name — and nothing when two are equally close", () => {
    const opts = ["Lobby", "Elevator", "Corridor"];
    expect(bestMatch("Corridors", opts, (o) => [o])).toEqual({ option: "Corridor", exact: true });
    expect(bestMatch("Elevator Lobby", opts, (o) => [o], 0.5)).toBeNull();
    expect(bestMatch("Pharmacy", opts, (o) => [o])).toBeNull();
  });
});

describe("what each thing is sent as", () => {
  const cv = () => resolverFor(values());

  it("room types: the same name → their value; no name for it → Other; a pick wins", () => {
    expect(cv().areaType("Exam Room")).toEqual({ value: "exam_room", how: "name", title: "Exam Room" });
    expect(cv().areaType("Patient Room Private")).toMatchObject({ value: "patient_room_private", how: "name" });
    expect(cv().areaType("Elevator Lobby")).toMatchObject({ value: "other", how: "other" });
    expect(cv().areaType("")).toMatchObject({ value: "", how: "none" });
    const picked = resolverFor(setClientPick(values(), "roomTypes", "Elevator Lobby", "lobby"));
    expect(picked.areaType("Elevator Lobby")).toEqual({ value: "lobby", how: "picked", title: "Lobby" });
  });
  it("floor types: Carpet is Carpet; a floor they have no name for is Other until picked", () => {
    expect(cv().floorType("Carpet")).toEqual({ value: "Carpet", how: "name" });
    expect(cv().floorType("Hard floor — finished")).toEqual({ value: "Other", how: "other" });
    expect(resolverFor(setClientPick(values(), "floorTypes", "Hard floor — finished", "VCT")).floorType("Hard floor — finished")).toEqual({ value: "VCT", how: "picked" });
    // an empty pick goes back to automatic
    const back = setClientPick(setClientPick(values(), "floorTypes", "Carpet", "VCT"), "floorTypes", "Carpet", "");
    expect(resolverFor(back).floorType("Carpet")).toEqual({ value: "Carpet", how: "name" });
  });
  it("buildings: by their code, by their name with or without the code in front, else blank", () => {
    expect(cv().building("PT")).toMatchObject({ name: "PT-Practice Tower", code: "PT", how: "name" });
    expect(cv().building("Practice Tower")).toMatchObject({ name: "PT-Practice Tower", code: "PT" });
    expect(cv().building("West Pavilion")).toMatchObject({ code: "W" });
    expect(cv().building("HOSPITAL-E")).toEqual({ name: "", code: "", how: "none" });
    expect(resolverFor(setClientPick(values(), "buildings", "HOSPITAL-E", "E - East Hospital")).building("HOSPITAL-E")).toEqual({ name: "E - East Hospital", code: "E", how: "picked" });
  });
  it("priority 1 / 2 / 3 goes out as their High / Medium / Low; occupancy from the room type", () => {
    expect([cv().areaPriority("High"), cv().areaPriority("Medium"), cv().areaPriority("Low")]).toEqual(["High", "Medium", "Low"]);
    expect(cv().occupancy("Patient Room Private")).toBe("Private");
    expect(cv().occupancy("Patient Room Semi-Private")).toBe("Semi-Private");
    expect(cv().occupancy("Office")).toBe("none");
    expect(cv().taskPriority).toBe("Normal");
    expect(resolverFor({ ...values(), map: { taskPriority: "High" } }).taskPriority).toBe("High");
  });
  it("the campus is the one picked (or the only one there is)", () => {
    expect(cv().campus).toBe("");
    expect(resolverFor({ ...values(), map: { campus: "North Campus" } }).campus).toBe("North Campus");
    expect(resolverFor({ ...values(), campuses: ["Only One"] }).campus).toBe("Only One");
  });
  it("tasks: the General Clean is a room clean, a restroom clean or a stair clean, by the room", () => {
    expect(taskKey("General Clean", "Office")).toBe("General Clean");
    expect(taskKey("General Clean", "Restroom")).toBe(GC_RESTROOM);
    expect(taskKey("Fixtures", "Patient Room Restroom")).toBe(GC_RESTROOM);
    expect(taskKey("Room minimum top-up", "Stairwell")).toBe(GC_STAIR);
    expect(taskKey("High Dusting", "Restroom")).toBe("High Dusting");
    // asked by its own key (the match table, the Client Values sheet), it is still that clean
    expect(taskKey(GC_RESTROOM)).toBe(GC_RESTROOM);
    expect(cv().activity(GC_RESTROOM).value).toBe("Restroom Clean");
    expect(cv().activity(GC_STAIR).value).toBe("Stair Clean");
    expect(cv().activity("General Clean", "Office")).toEqual({ value: "Room Clean - Daily", how: "guess" });
    expect(cv().activity("General Clean", "Restroom").value).toBe("Restroom Clean");
    expect(cv().activity("General Clean", "Stairwell").value).toBe("Stair Clean");
  });
  it("tasks: found by the same name, then by the plain words such an activity is made of — only ever one that is on their list", () => {
    expect(cv().activity("High Dusting")).toEqual({ value: "High Dust", how: "name" });
    expect(cv().activity("Vacuuming")).toEqual({ value: "Vacuum", how: "name" });
    expect(cv().activity("Mopping")).toEqual({ value: "Wet Mop", how: "guess" });
    expect(cv().activity("Dust Mopping").value).toBe("Dust Mop");
    expect(cv().activity("Trash Pull").value).toBe("Trash Removal");
    expect(cv().activity("Machine Scrubbing").value).toBe("Auto Scrubbing");
    expect(cv().activity("Burnishing").value).toBe("Burnishing");
    expect(cv().activity("Discharge").value).toBe("Discharge Clean");
    expect(cv().activity("Cart Setup").value).toBe("Equipment Setup");
    expect(cv().activity("Glass Polishing")).toEqual({ value: "", how: "none" });
    expect(resolverFor(setClientPick(values(), "tasks", "Glass Polishing", "Room Clean - Daily")).activity("Glass Polishing")).toEqual({ value: "Room Clean - Daily", how: "picked" });
    // a list without mops has no mop to send
    expect(resolverFor({ ...values(), activities: ["Vacuum"] }).activity("Mopping")).toEqual({ value: "", how: "none" });
  });
  it("asks about every task there is: the three General Cleans, Scope's tasks, the schedule-level duties", () => {
    const keys = clientTaskKeys(rules);
    expect(keys.slice(0, 3)).toEqual(["General Clean", GC_RESTROOM, GC_STAIR]);
    expect(keys).toContain("High Dusting");
    expect(keys.length).toBe(new Set(keys).size);
    expect(keys.length).toBeGreaterThan(3 + rules.tasks.length - 1);
  });
});

describe("the exports, with the client's list loaded", () => {
  function fixture(): { d: ClassicData; s: ReturnType<typeof createSchedule> } {
    const d: ClassicData = {
      v7: {
        spaces: [
          { id: "a", building: "Practice Tower", floor: "02", roomNumber: "2040", roomName: "Exam 4", roomType: "Exam Room", floorType: "Carpet", squareFeet: 180, fixtureCount: 1, priority: "High", spaceTasks: [] },
          { id: "b", building: "Practice Tower", floor: "02", roomNumber: "2041", roomName: "Rest Room", roomType: "Restroom", floorType: "Hard floor — finished", squareFeet: 60, fixtureCount: 2, spaceTasks: [] },
          { id: "c", building: "Practice Tower", floor: "02", roomNumber: "2000", roomName: "Elev Lobby", roomType: "Elevator Lobby", floorType: "Hard floor — finished", squareFeet: 300, spaceTasks: [] }
        ]
      },
      plans: [], nonSpace: []
    };
    const s = createSchedule(d, "204", "1st Shift", "");
    s.spaceOrder = ["a", "b", "c"];
    s.roomTasks = { a: ["general-cleaning", "high-dusting"], b: ["general-cleaning"], c: ["general-cleaning"] };
    s.days = [1, 2, 3, 4, 5, 6, 0];
    return { d, s };
  }
  const load = (d: ClassicData, map: ClientValues["map"] = {}) => writeClientValues(d, { ...values(), map });

  it("without a list: the day, the columns that were always there — and nothing of the client's", () => {
    const { d, s } = fixture();
    expect(clientScheduleRows(d, rules, s)[0]).toEqual(["Day", ...CLIENT_SCHEDULE_HEADERS]);
    expect(schedulesWorkbookSheets(d, rules).map((x) => x.name)).toEqual(["Daily List", "Schedules", "Room Stops", "Task Minutes", "Schedule Tasks", "Breaks"]);
  });
  it("the client schedule sheet: a day at a time, every old column, then the client's words", () => {
    const { d, s } = fixture();
    const before = clientScheduleRows(d, rules, s);
    load(d, { campus: "North Campus", floorTypes: { "Hard floor — finished": "VCT" } });
    const rows = clientScheduleRows(d, rules, s);
    expect(rows[0]).toEqual(["Day", ...CLIENT_SCHEDULE_HEADERS, ...CLIENT_ROOM_HEADERS, "activities", "task_priority"]);
    // nothing that was exported before has changed
    expect(rows.map((r) => r.slice(0, 1 + CLIENT_SCHEDULE_HEADERS.length))).toEqual(before);
    // seven days, three rooms a day: Monday's list first, Sunday's last
    expect(rows).toHaveLength(1 + 7 * 3);
    expect(rows.slice(1, 4).map((r) => r[0])).toEqual(["Monday", "Monday", "Monday"]);
    expect(rows[rows.length - 1][0]).toBe("Sunday");
    const at = (name: string) => rows[0].indexOf(name);
    const exam = rows[1], rest = rows[2], lobby = rows[3];
    expect(exam[at("campus")]).toBe("North Campus");
    expect([exam[at("building")], exam[at("building_code")]]).toEqual(["PT-Practice Tower", "PT"]);
    expect([exam[at("area_type")], exam[at("area_type_title")]]).toEqual(["exam_room", "Exam Room"]);
    expect(exam[at("area_cleaning_priority")]).toBe("High");
    expect(exam[at("floor_type")]).toBe("Carpet");
    expect(exam[at("room_occupancy_type")]).toBe("none");
    // the room clean first, then the tasks — each activity once
    const acts = String(exam[at("activities")]).split(" + ");
    expect(acts[0]).toBe("Room Clean - Daily");
    expect(acts).toContain("High Dust");
    expect(new Set(acts).size).toBe(acts.length);
    expect(String(rest[at("activities")]).split(" + ")[0]).toBe("Restroom Clean");
    expect(exam[at("task_priority")]).toBe("Normal");
    expect(rest[at("area_type")]).toBe("restroom");
    expect(rest[at("floor_type")]).toBe("VCT");
    expect(rest[at("area_cleaning_priority")]).toBe("Medium");
    expect(lobby[at("area_type")]).toBe("other");               // no name for it on their list, until picked
  });
  it("the schedules workbook: the week on every sheet, the client's words beside, and a sheet of what was sent as what", () => {
    const { d, s } = fixture();
    s.days = [1, 2, 3, 4, 5];
    load(d, { campus: "South Campus" });
    const sheets = new Map(schedulesWorkbookSheets(d, rules).map((x) => [x.name, x.rows]));
    expect([...sheets.keys()]).toEqual(["Daily List", "Schedules", "Room Stops", "Task Minutes", "Schedule Tasks", "Breaks", "Client Values"]);
    // the daily list: five days of three rooms, each row with the client's words for the room and its tasks
    const daily = sheets.get("Daily List")!;
    expect(daily[0]).toEqual([...DAILY_LIST_HEADERS, ...CLIENT_ROOM_HEADERS, "activities", "task_priority"]);
    expect(daily).toHaveLength(1 + 5 * 3);
    expect(daily[1].slice(DAILY_LIST_HEADERS.length, DAILY_LIST_HEADERS.length + 8))
      .toEqual(["South Campus", "PT-Practice Tower", "PT", "exam_room", "Exam Room", "none", "High", "Carpet"]);
    expect(String(daily[1][daily[0].indexOf("activities")]).split(" + ")[0]).toBe("Room Clean - Daily");
    const sch = sheets.get("Schedules")!;
    expect(sch[0].slice(-9)).toEqual(["Week", ...DAY_HEADERS, "campus"]);
    expect(sch[1].slice(-9)).toEqual(["5-day", "Y", "Y", "Y", "Y", "Y", "N", "N", "South Campus"]);
    const stops = sheets.get("Room Stops")!;
    expect(stops[0]).toEqual([...STOPS_SHEET_HEADERS, ...DAY_HEADERS, ...CLIENT_ROOM_HEADERS]);
    expect(stops[1].slice(STOPS_SHEET_HEADERS.length)).toEqual(["Y", "Y", "Y", "Y", "Y", "N", "N", "South Campus", "PT-Practice Tower", "PT", "exam_room", "Exam Room", "none", "High", "Carpet"]);
    const tasks = sheets.get("Task Minutes")!;
    expect(tasks[0]).toEqual([...TASK_MINUTES_HEADERS, ...DAY_HEADERS, "activity", "task_priority"]);
    const act = tasks[0].indexOf("activity");
    // every task row names an activity that is on the client's list
    const list = values().activities;
    for (const r of tasks.slice(1)) expect(list).toContain(r[act]);
    // the restroom's General Clean (and its fixture time) is their restroom clean
    const restRows = tasks.filter((r) => r[2] === "2041");
    expect(restRows.length).toBeGreaterThan(0);
    expect(restRows.every((r) => r[act] === "Restroom Clean" || r[3] !== "General Clean")).toBe(true);
    expect(tasks.find((r) => r[2] === "2040" && r[3] === "High Dusting")![act]).toBe("High Dust");
    expect(sheets.get("Schedule Tasks")![0].slice(-1)).toEqual(["activity"]);
  });
  it("a task done once a week says which day, as a Y on that day alone", () => {
    const { d, s } = fixture();
    s.days = [1, 2, 3, 4, 5];
    const r2 = { ...rules, tasks: rules.tasks.map((t) => (t.id === "high-dusting" ? { ...t, frequency: "1x / week" } : t)) };
    // …and on the daily list it is among the room's tasks on that one day, with its activity
    load(d, { campus: "South Campus" });
    const list = clientScheduleRows(d, r2, s);
    const col = (name: string) => list[0].indexOf(name);
    const exam = list.slice(1).filter((r) => r[col("Room Number")] === "2040");
    expect(exam).toHaveLength(5);
    const withIt = exam.filter((r) => String(r[col("Cleaning Tasks")]).includes("High Dusting"));
    expect(withIt).toHaveLength(1);
    const acts = list[0].indexOf("activities");
    expect(exam.filter((r) => String(r[acts]).split(" + ").includes("High Dust")).map((r) => r[0])).toEqual([withIt[0][0]]);
    const tasks = schedulesWorkbookSheets(d, r2).find((x) => x.name === "Task Minutes")!.rows;
    const hd = tasks.find((r) => r[2] === "2040" && r[3] === "High Dusting")!;
    const days = hd.slice(TASK_MINUTES_HEADERS.length, TASK_MINUTES_HEADERS.length + 7);
    expect(days.filter((x) => x === "Y")).toHaveLength(1);
    expect(days.slice(5)).toEqual(["N", "N"]);
    const gc = tasks.find((r) => r[2] === "2040" && r[3] !== "High Dusting")!;
    expect(gc.slice(TASK_MINUTES_HEADERS.length, TASK_MINUTES_HEADERS.length + 7)).toEqual(["Y", "Y", "Y", "Y", "Y", "N", "N"]);
  });
  it("a schedule with no days picked is written once, its Day blank — and all seven day columns blank", () => {
    const { d, s } = fixture();
    s.days = [];
    const rows = clientScheduleRows(d, rules, s);
    expect(rows).toHaveLength(1 + 3);
    expect(rows.slice(1).map((r) => r[0])).toEqual(["", "", ""]);
    const daily = schedulesWorkbookSheets(d, rules).find((x) => x.name === "Daily List")!.rows;
    expect(daily.slice(1).map((r) => r[0])).toEqual(["", "", ""]);
    const sch = schedulesWorkbookSheets(d, rules).find((x) => x.name === "Schedules")!.rows;
    expect(sch[1].slice(-8)).toEqual(["", "", "", "", "", "", "", ""]);
  });
  it("the Client Values sheet lists every match and says which ones need a pick", () => {
    const { d } = fixture();
    expect(clientValueRows(d, rules)).toHaveLength(1);        // no list: the header alone
    load(d, { campus: "North Campus" });
    const rows = clientValueRows(d, rules);
    expect(rows[0]).toEqual(["What", "In OpsMatrix", "Sent As", "How It Was Matched"]);
    const find = (what: string, ours: string) => rows.find((r) => r[0] === what && r[1] === ours)!;
    expect(find("building", "Practice Tower").slice(2)).toEqual(["PT-Practice Tower (PT)", "same name"]);
    expect(find("area_type", "Elevator Lobby").slice(2)).toEqual(["other", "not matched — sent as Other"]);
    expect(find("floor_type", "Carpet").slice(2)).toEqual(["Carpet", "same name"]);
    expect(find("activity", "High Dusting").slice(2)).toEqual(["High Dust", "same name"]);
    expect(find("activity", "Mopping").slice(2)).toEqual(["Wet Mop", "closest name — check it"]);
    expect(rows.find((r) => r[0] === "campus")![2]).toBe("North Campus");
  });
});
