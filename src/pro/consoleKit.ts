// The Agent Console's small tools, shared by its two halves (agentConsole.ts, agentConsoleMore.ts).

/** a command that cannot be done: the reason is read by the agent, so it is a plain sentence */
export class Refused extends Error {}
export const no = (why: string): never => { throw new Refused(why); };
export const word = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();
export const low = (v: unknown) => word(v).toLowerCase();
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null || v === "" ? [] : [v]);
export const round1 = (n: number) => Math.round(n * 10) / 10;
export const copyOf = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** the one thing in `all` that `ref` names — by id, else by its name; none or several is refused */
export function oneOf<T extends { id: string; label: string }>(all: T[], ref: unknown, what: string, where: string): T {
  const raw = word(ref);
  if (!raw) no(`${what} is missing`);
  const hits = all.filter((t) => t.id === raw);
  const found = hits.length ? hits : all.filter((t) => low(t.label) === raw.toLowerCase());
  if (found.length === 1) return found[0];
  return no(found.length ? `${found.length} ${what}s are called ${raw} — use the id (${found.map((t) => t.id).join(", ")})` : `"${raw}" is not ${what} (send {"do":"${where}"} for the list)`);
}

/** a number that must be `min` or more */
export function amount(v: unknown, what: string, min = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && word(v) !== "" ? n : no(`${what} must be a number, ${min} or more`);
}
