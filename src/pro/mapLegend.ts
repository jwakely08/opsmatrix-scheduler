// The list of schedules on the Max Schedules map (and of departments on Max Space's): it pops in
// and out, scrolls inside the map, and puts the schedules that have rooms on THIS floor first.
// (Josh, 2026-12-29: "the little panel that shows all the different schedules is becoming
// overbearing… make it pop in and out, and I can never really scroll and look at it".)

export const LEGEND_KEY = "om_legend_open";
/** a list this short starts open; a longer one starts tucked away until it is asked for */
export const LEGEND_OPEN_UP_TO = 8;

/** does the list start open? The device's own last choice wins; otherwise by how long it is. */
export function legendStartsOpen(saved: string | null | undefined, rows: number): boolean {
  if (saved === "1") return true;
  if (saved === "0") return false;
  return rows <= LEGEND_OPEN_UP_TO;
}

/**
 * The schedules with a room on this floor, then the rest — each group in the order it already had.
 * `others` is empty when every schedule is here (or nothing is known about the floor).
 */
export function splitByFloor<T extends { spaceOrder?: string[] }>(schedules: T[], onFloor: ReadonlySet<string>): { here: T[]; others: T[] } {
  if (!onFloor.size) return { here: schedules, others: [] };
  const here: T[] = [], others: T[] = [];
  for (const s of schedules) ((s.spaceOrder ?? []).some((id) => onFloor.has(id)) ? here : others).push(s);
  return here.length ? { here, others } : { here: schedules, others: [] };
}
