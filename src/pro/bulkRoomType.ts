// ⇄ CHANGE THE ROOM TYPE OF MANY ROOMS AT ONCE — from the Room List.
//
// Josh, 2026-12-15: "we have room types 5X and 7X now because most of outpatient… are only five
// days a week. Is there a way we can do like a mass application to a room type, so like for
// instance on first floor, we can change all exam rooms to Exam Room 5X, and then do it again for
// a different room type."
//
// The Room List is filtered to the rooms wanted (Floor 1 + Room type "Exam Room"), a type is
// picked, and every listed room takes it — in one save, one History entry, one Undo.
//
//   • Each room changes the same way a room changed in its own row does: the type's label, the
//     tasks Scope gives that type and the room's floor automatically, its minutes recalculated,
//     and every schedule that has the room follows (refreshScheduleCoverage). The room stays on
//     its schedules.
//   • A blunt tool must not lose hand work: a task somebody ADDED to a room by hand — one its old
//     type and floor did not give it — is kept on the room under the new type.
//   • A room that already has the type is left exactly as it is, and counted as such.
//   • Nothing else about a room is touched: number, name, department, floor type, fixtures,
//     square feet, priority, cleanable, General Clean steps switched off.
//
// Pure: it works on its own copy and hands that back, so a refusal leaves no trace.

import { refreshScheduleCoverage, syncSpaceMinutes, type ClassicData, type ClassicSpace } from "./classicStore";
import { autoTasksForSpace, rawSpaceTasks, typeIdFromLabelStrict, type Rules } from "./rules";

export type BulkTypeResult =
  | {
    ok: true;
    /** the changed copy of the workspace */
    data: ClassicData;
    /** ids of the rooms whose type changed */
    changed: string[];
    /** what they were, most rooms first: [{ label: "Exam Room", count: 21 }] */
    from: { label: string; count: number }[];
    /** the new type's label */
    to: string;
    /** rooms that already had the type — left alone */
    already: number;
    /** rooms that kept a task somebody had added by hand */
    keptExtras: number;
    /** schedule stops that followed the change */
    stops: number;
    /** the History note */
    note: string;
    /** the sentence the list shows */
    text: string;
  }
  | { ok: false; reason: string };

const fromWords = (from: { label: string; count: number }[]) => {
  if (from.length === 1) return from[0].label;
  const shown = from.slice(0, 3).map((f) => `${f.label} (${f.count})`);
  return shown.join(", ") + (from.length > 3 ? ` and ${from.length - 3} more types` : "");
};
const rooms = (n: number) => `${n.toLocaleString()} room${n === 1 ? "" : "s"}`;

/** what the listed rooms are now, most rooms first — for the bar's "21 Exam Room · 2 Office" */
export function typeBreakdown(spaces: ClassicSpace[]): { label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const sp of spaces) {
    const label = String(sp.roomType ?? "").trim() || "(no room type)";
    m.set(label, (m.get(label) ?? 0) + 1);
  }
  return [...m.entries()].map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function changeRoomTypes(dataIn: ClassicData, rules: Rules, ids: string[], typeId: string): BulkTypeResult {
  const rt = rules.roomTypes.find((x) => x.id === typeId);
  if (!rt) return { ok: false, reason: "Pick the room type to change these rooms to." };
  const want = new Set(ids);
  if (!want.size) return { ok: false, reason: "No rooms are listed, so there is nothing to change." };

  const data: ClassicData = JSON.parse(JSON.stringify(dataIn));
  const changed: string[] = [];
  const before: ClassicSpace[] = [];
  let already = 0, keptExtras = 0;
  for (const sp of data.v7.spaces ?? []) {
    if (!want.has(sp.id)) continue;
    if (typeIdFromLabelStrict(rules, String(sp.roomType ?? "")) === typeId && String(sp.roomType ?? "") === rt.label) { already++; continue; }
    before.push({ ...sp });
    // tasks somebody added to this room by hand: on it now, but not given by its old type or its floor
    const oldAuto = new Set(autoTasksForSpace(rules, sp));
    const extras = rawSpaceTasks(rules, sp).filter((id) => !oldAuto.has(id) && rules.tasks.some((t) => t.id === id));
    sp.roomType = rt.label;
    const auto = autoTasksForSpace(rules, sp);
    const kept = extras.filter((id) => !auto.includes(id));
    sp.spaceTasks = [...auto, ...kept];
    if (kept.length) keptExtras++;
    syncSpaceMinutes(sp, rules);
    changed.push(sp.id);
  }
  if (!changed.length) {
    return { ok: false, reason: already ? `${already === 1 ? "The listed room is" : `All ${rooms(already)} listed are`} already ${rt.label}, so nothing changed.` : "None of the listed rooms could be found, so nothing changed." };
  }
  const stops = refreshScheduleCoverage(data, rules, changed);
  const from = typeBreakdown(before);
  const note = `Changed the room type of ${rooms(changed.length)} from ${fromWords(from)} to ${rt.label}`;
  const text = `${rooms(changed.length)} changed from ${fromWords(from)} to ${rt.label}` +
    (already ? ` (${rooms(already)} already had it)` : "") +
    `. Their tasks and minutes now follow ${rt.label} · ${rt.frequency}` +
    (keptExtras ? `; ${rooms(keptExtras)} kept tasks added by hand` : "") +
    `. They stay on their schedules${stops ? ` — ${stops.toLocaleString()} schedule stop${stops === 1 ? "" : "s"} followed the change` : ""}.`;
  return { ok: true, data, changed, from, to: rt.label, already, keptExtras, stops, note, text };
}
