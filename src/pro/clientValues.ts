// THE CLIENT'S OWN VALUES (Josh, 2026-12-17: the client's project team sent "a spreadsheet with values
// we would like to keep consistent across both systems to make the import process easier" — campus
// names, buildings, lookup values (area type, room occupancy type, task priority, area cleaning
// priority, floor type…) and tasks (activities)).
//
// Their list is UPLOADED in Exporting and kept with the workspace (settings.clientValues) — it is the
// client's, so none of it lives in this code. What OpsMatrix calls a thing is then matched to what
// THEY call it: by name where the names agree, by a pick where they do not (the picks are kept).
// The exports add the client's values in columns of their own, beside the columns that were always
// there — nothing that was exported before changes.
// Pure. clientValues.test.ts.
import { isRestroomType, type Rules } from "./rules";
import type { ClassicData, Priority } from "./classicStore";

export interface ClientLookup { name: string; title: string; value: string }
export interface ClientBuilding { name: string; code: string }

/** the picks: what a thing is called here → what the client calls it */
export interface ClientValueMap {
  campus?: string;
  /** our building name → the client's building NAME (as on their list) */
  buildings?: Record<string, string>;
  /** our floor type → their floor_type value */
  floorTypes?: Record<string, string>;
  /** our room type label → their area_type value */
  roomTypes?: Record<string, string>;
  /** our task (taskKey) → their activity name */
  tasks?: Record<string, string>;
  taskPriority?: string;
}

export interface ClientValues {
  fileName: string;
  loadedAt: string;
  campuses: string[];
  buildings: ClientBuilding[];
  /** by lookup type: area_type, floor_type, area_cleaning_priority, task_priority, room_occupancy_type… */
  lookups: Record<string, ClientLookup[]>;
  activities: string[];
  map: ClientValueMap;
}

const word = (v: unknown) => {
  const s = String(v ?? "").replace(/\s+/g, " ").trim();
  return /^null$/i.test(s) ? "" : s;
};

// ── reading their workbook ──────────────────────────────────────────────────

export interface RawSheetLike { name: string; rows: unknown[][] }

/**
 * Read the client's value workbook: a sheet of activities, one of campuses, one of buildings (name,
 * code) and one of lookups (Lookup Type · Name · Title · Value). Sheets are found by their names;
 * a header row is skipped where there is one. Throws a plain sentence when nothing usable is found.
 */
export function parseClientValues(sheets: RawSheetLike[], fileName = ""): ClientValues {
  const find = (re: RegExp) => sheets.find((s) => re.test(s.name));
  const rowsOf = (s: RawSheetLike | undefined) => (s?.rows ?? []).map((r) => (r ?? []).map(word)).filter((r) => r.some(Boolean));
  const uniq = (list: string[]) => [...new Set(list.filter(Boolean))];

  const activities = uniq(rowsOf(find(/activit|task/i)).filter((r) => !/^(activity|task)( name)?$/i.test(r[0])).map((r) => r[0]));
  const campuses = uniq(rowsOf(find(/campus/i)).filter((r) => !/^campus( name)?s?$/i.test(r[0])).map((r) => r[0]));
  const seenB = new Set<string>();
  const buildings: ClientBuilding[] = [];
  for (const r of rowsOf(find(/building/i))) {
    if (/^building( name)?s?$/i.test(r[0]) && (!r[1] || /code/i.test(r[1]))) continue;
    if (!r[0] || seenB.has(r[0])) continue;
    seenB.add(r[0]);
    buildings.push({ name: r[0], code: r[1] ?? "" });
  }

  const lookups: Record<string, ClientLookup[]> = {};
  const lk = rowsOf(find(/lookup|value/i));
  if (lk.length) {
    const head = lk[0].map((h) => h.toLowerCase());
    const at = (re: RegExp, fallback: number) => { const i = head.findIndex((h) => re.test(h)); return i >= 0 ? i : fallback; };
    const hasHead = head.some((h) => /lookup|type/.test(h)) && head.some((h) => /value|title|name/.test(h));
    const cT = hasHead ? at(/lookup|type/, 0) : 0, cN = hasHead ? at(/^name$/, 1) : 1, cTi = hasHead ? at(/title/, 2) : 2, cV = hasHead ? at(/value/, 3) : 3;
    for (const r of hasHead ? lk.slice(1) : lk) {
      const type = (r[cT] ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
      const value = r[cV] || r[cTi] || r[cN];
      if (!type || !value) continue;
      (lookups[type] ??= []).push({ name: r[cN] || value, title: r[cTi] || value, value });
    }
  }

  if (!activities.length && !campuses.length && !buildings.length && !Object.keys(lookups).length) {
    throw new Error("That file has none of the lists this needs — sheets named Activities, Campus, Building or Lookups.");
  }
  return { fileName, loadedAt: new Date().toISOString(), campuses, buildings, lookups, activities, map: {} };
}

// ── kept with the workspace ─────────────────────────────────────────────────

export function loadClientValues(data: ClassicData): ClientValues | null {
  const raw = ((data.v7.settings ?? {}) as Record<string, unknown>).clientValues as ClientValues | undefined;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.activities) || !raw.lookups) return null;
  return { ...raw, campuses: raw.campuses ?? [], buildings: raw.buildings ?? [], map: raw.map ?? {} };
}

/** mutate inside a commit(): save the list (null takes it off) */
export function writeClientValues(d: ClassicData, v: ClientValues | null) {
  const settings = { ...((d.v7.settings ?? {}) as Record<string, unknown>) };
  if (v) settings.clientValues = v; else delete settings.clientValues;
  d.v7.settings = settings;
}

/** a newly uploaded list keeps the picks already made, where what was picked is still on the list */
export function carryPicks(fresh: ClientValues, old: ClientValues | null): ClientValues {
  if (!old) return fresh;
  const keep = (m: Record<string, string> | undefined, ok: (v: string) => boolean) =>
    Object.fromEntries(Object.entries(m ?? {}).filter(([, v]) => ok(v)));
  const has = (type: string) => (v: string) => (fresh.lookups[type] ?? []).some((l) => l.value === v);
  return {
    ...fresh,
    map: {
      campus: fresh.campuses.includes(old.map.campus ?? "") ? old.map.campus : undefined,
      buildings: keep(old.map.buildings, (v) => fresh.buildings.some((b) => b.name === v)),
      floorTypes: keep(old.map.floorTypes, has("floor_type")),
      roomTypes: keep(old.map.roomTypes, has("area_type")),
      tasks: keep(old.map.tasks, (v) => fresh.activities.includes(v)),
      taskPriority: has("task_priority")(old.map.taskPriority ?? "") ? old.map.taskPriority : undefined
    }
  };
}

// ── matching names ──────────────────────────────────────────────────────────

/** the words of a name, lower-case, without endings: "Vacuuming" = "Vacuum", "Rooms" = "Room" */
export function nameWords(s: string): string[] {
  return String(s ?? "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean)
    .filter((w) => !["and", "the", "of", "a", "area", "areas"].includes(w))
    .map((w) => {
      let x = w;
      if (x.length > 5 && x.endsWith("ing")) { x = x.slice(0, -3); if (/([a-z])\1$/.test(x)) x = x.slice(0, -1); }
      else if (x.length > 3 && x.endsWith("s") && !x.endsWith("ss")) x = x.slice(0, -1);
      return x;
    });
}

/** how alike two names are, 0…1: 1 = the same words */
export function nameScore(a: string, b: string): number {
  const x = new Set(nameWords(a)), y = new Set(nameWords(b));
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both);
}

/** the option most like `name` — null when none is alike enough, or two are equally alike */
export function bestMatch<T>(name: string, options: T[], text: (o: T) => string[], min = 0.6): { option: T; exact: boolean } | null {
  let best: T | null = null, top = 0, tie = false;
  for (const o of options) {
    const s = Math.max(0, ...text(o).map((t) => nameScore(name, t)));
    if (s > top + 1e-9) { best = o; top = s; tie = false; } else if (s > 0 && Math.abs(s - top) < 1e-9) tie = true;
  }
  if (!best || top < min || (tie && top < 1)) return null;
  return { option: best, exact: top >= 1 - 1e-9 };
}

/**
 * How a cleaning task here is looked for on a client's activity list, when no activity has its exact
 * name: by the plain words such an activity is made of, most telling first. Only an activity that IS
 * on their list is ever returned — these are search words, not answers.
 */
const TASK_SEARCH: [RegExp, string[]][] = [
  [/general clean.*restroom/i, ["restroom clean", "bathroom clean"]],
  [/general clean.*stair/i, ["stairwell daily", "stairwell clean", "stair clean"]],
  [/general clean/i, ["daily room clean", "room clean", "daily clean"]],
  [/dust mop|sweep/i, ["dust mop", "sweep"]],
  [/mop/i, ["damp mop", "wet mop", "mop"]],
  [/vacuum/i, ["vacuum"]],
  [/high dust/i, ["high dust"]],
  [/trash|waste/i, ["waste removal general", "trash removal", "waste removal", "trash"]],
  [/scrub/i, ["auto scrubbing", "scrubbing"]],
  [/burnish|buff/i, ["buffing", "burnishing"]],
  [/carpet|extraction|bonnet/i, ["carpet interim", "carpet cleaning", "carpet"]],
  [/strip|wax|refinish|recoat/i, ["floor restorative", "strip", "wax"]],
  [/terminal|discharge/i, ["terminal clean", "discharge clean"]],
  [/curtain/i, ["curtain routine", "curtain"]],
  [/set ?up/i, ["equipment setup", "setup"]],
  [/tear ?down|break ?down/i, ["equipment breakdown", "breakdown", "teardown"]],
  [/restroom|bathroom/i, ["restroom clean"]],
  [/stair/i, ["stairwell daily", "stairwell clean"]],
  [/\buv\b/i, ["uv"]],
  [/electrostatic/i, ["electrostatic"]],
  [/meeting|huddle/i, ["meeting"]],
  [/training/i, ["training"]]
];

/** the option that has every one of `words`, and the fewest words besides */
function withWords(words: string, options: string[]): string | null {
  const want = nameWords(words);
  let best: string | null = null, extra = Infinity;
  for (const o of options) {
    const has = new Set(nameWords(o));
    if (!want.every((w) => has.has(w))) continue;
    if (has.size - want.length < extra) { best = o; extra = has.size - want.length; }
  }
  return best;
}

const GC = "General Clean";
export const GC_RESTROOM = "General Clean — restrooms";
export const GC_STAIR = "General Clean — stairwells";

/**
 * The name a task goes by when it is matched to the client's activities. The General Clean is three
 * things to a client — a room clean, a restroom clean, a stairwell clean — so it is keyed by the kind
 * of room; the fixture time and the room minimum are part of that same clean.
 */
export function taskKey(taskName: string, roomTypeLabel?: string): string {
  const t = word(taskName);
  if (t === GC_RESTROOM || t === GC_STAIR) return t;        // already one of the three
  if (!/^(general clean|fixtures|room minimum)/i.test(t)) return t;
  if (roomTypeLabel && isRestroomType(undefined, roomTypeLabel)) return GC_RESTROOM;
  if (roomTypeLabel && /stair/i.test(roomTypeLabel)) return GC_STAIR;
  return GC;
}

/** every task name the client map is asked about: the three General Cleans, Scope's tasks, the schedule-level duties */
export function clientTaskKeys(rules: Rules): string[] {
  const out = [GC, GC_RESTROOM, GC_STAIR];
  for (const t of rules.tasks ?? []) { const k = word(t.label); if (k && !out.includes(k)) out.push(k); }
  for (const d of rules.nonSpaceDefs ?? []) { const k = word(d.label); if (k && !out.includes(k)) out.push(k); }
  return out;
}

export type How = "picked" | "name" | "guess" | "other" | "none";
export interface Sent { value: string; how: How }
export const HOW_WORDS: Record<How, string> = {
  picked: "picked by you",
  name: "same name",
  guess: "closest name — check it",
  other: "not matched — sent as Other",
  none: "not matched — left blank"
};

/** what each thing here is sent as, for one workspace: the picks first, then the names that agree */
export interface ClientResolver {
  values: ClientValues;
  campus: string;
  building(ours: unknown): { name: string; code: string; how: How };
  areaType(roomTypeLabel: unknown): Sent & { title: string };
  floorType(ours: unknown): Sent;
  areaPriority(p: Priority): string;
  occupancy(roomTypeLabel: unknown): string;
  activity(taskName: string, roomTypeLabel?: string): Sent;
  taskPriority: string;
}

export function clientResolver(data: ClassicData): ClientResolver | null {
  const values = loadClientValues(data);
  return values ? resolverFor(values) : null;
}

export function resolverFor(values: ClientValues): ClientResolver {
  const map = values.map ?? {};
  const lk = (type: string) => values.lookups[type] ?? [];
  const otherOf = (type: string) => lk(type).find((l) => /^other$/i.test(l.name) || /^other$/i.test(l.title))?.value ?? "";
  const memo = new Map<string, unknown>();
  const once = <T,>(key: string, make: () => T): T => { if (!memo.has(key)) memo.set(key, make()); return memo.get(key) as T; };

  const lookup = (type: string, ours: string, picked: string | undefined): Sent => {
    if (picked && lk(type).some((l) => l.value === picked)) return { value: picked, how: "picked" };
    if (!ours) return { value: "", how: "none" };
    const m = bestMatch(ours, lk(type), (l) => [l.title, l.name, l.value]);
    if (m) return { value: m.option.value, how: m.exact ? "name" : "guess" };
    const other = otherOf(type);
    return other ? { value: other, how: "other" } : { value: "", how: "none" };
  };

  return {
    values,
    campus: values.campuses.includes(map.campus ?? "") ? map.campus! : values.campuses.length === 1 ? values.campuses[0] : "",
    building(ours) {
      const b = word(ours);
      return once("b:" + b, () => {
        const picked = values.buildings.find((x) => x.name === map.buildings?.[b]);
        if (picked) return { ...picked, how: "picked" as How };
        if (!b) return { name: "", code: "", how: "none" as How };
        // the same code ("E"), or the same name with or without its code in front ("E - East Hospital")
        const byCode = values.buildings.filter((x) => x.code && x.code.toLowerCase() === b.toLowerCase());
        if (byCode.length === 1) return { ...byCode[0], how: "name" as How };
        const tail = (n: string) => n.replace(/^[A-Za-z0-9]{1,6}\s*[-–—]\s*/, "");
        const m = bestMatch(b, values.buildings, (x) => [x.name, tail(x.name)], 0.75);
        return m ? { ...m.option, how: (m.exact ? "name" : "guess") as How } : { name: "", code: "", how: "none" as How };
      });
    },
    areaType(roomTypeLabel) {
      const t = word(roomTypeLabel);
      return once("a:" + t, () => {
        const s = lookup("area_type", t, map.roomTypes?.[t]);
        return { ...s, title: lk("area_type").find((l) => l.value === s.value)?.title ?? "" };
      });
    },
    floorType(ours) {
      const f = word(ours);
      return once("f:" + f, () => lookup("floor_type", f, map.floorTypes?.[f]));
    },
    areaPriority(p) {
      return once("p:" + p, () => bestMatch(p, lk("area_cleaning_priority"), (l) => [l.title, l.name, l.value], 1)?.option.value ?? "");
    },
    occupancy(roomTypeLabel) {
      const t = word(roomTypeLabel);
      return once("o:" + t, () => {
        const list = lk("room_occupancy_type");
        if (!list.length) return "";
        const pick = (re: RegExp) => list.find((l) => re.test(l.title) || re.test(l.name))?.value;
        if (/semi[- ]?private/i.test(t)) return pick(/^semi[-_ ]?private$/i) ?? "";
        if (/\bprivate\b/i.test(t)) return pick(/^private$/i) ?? "";
        if (/\bward\b/i.test(t)) return pick(/^ward$/i) ?? "";
        return pick(/^none$/i) ?? "";
      });
    },
    activity(taskName, roomTypeLabel) {
      const key = taskKey(taskName, roomTypeLabel);
      return once("t:" + key, (): Sent => {
        const picked = map.tasks?.[key];
        if (picked && values.activities.includes(picked)) return { value: picked, how: "picked" };
        if (!key) return { value: "", how: "none" };
        const same = bestMatch(key, values.activities, (a) => [a], 1);
        if (same) return { value: same.option, how: "name" };
        for (const [re, tries] of TASK_SEARCH) {
          if (!re.test(key)) continue;
          for (const t of tries) {
            const m = withWords(t, values.activities);
            if (m) return { value: m, how: "guess" };
          }
          break;
        }
        const near = bestMatch(key, values.activities, (a) => [a], 0.6);
        return near ? { value: near.option, how: "guess" } : { value: "", how: "none" };
      });
    },
    taskPriority: (() => {
      const list = lk("task_priority");
      if (map.taskPriority && list.some((l) => l.value === map.taskPriority)) return map.taskPriority;
      return (list.find((l) => /^normal$/i.test(l.name)) ?? list.find((l) => /^medium$/i.test(l.name)))?.value ?? "";
    })()
  };
}

/** one pick changed (an empty pick goes back to matching by name) */
export function setClientPick(values: ClientValues, kind: "buildings" | "floorTypes" | "roomTypes" | "tasks", ours: string, theirs: string): ClientValues {
  const next = { ...(values.map[kind] ?? {}) };
  if (theirs) next[ours] = theirs; else delete next[ours];
  return { ...values, map: { ...values.map, [kind]: next } };
}
