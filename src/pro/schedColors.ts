// SCHEDULE COLORS (Josh, 2026-12-17: "we need way more color options for schedules and the
// differentiation of schedules"). Eight colors went round and round once a workspace held dozens
// of schedules. Now: a palette of 32, picked so each is as far from the others as the eye can
// tell (OKLab distance — the first eight are the old ones, in their old order, so nothing that
// exists changes); any other color by the device's own color picker; a new schedule takes a
// color nobody has; and one press gives every schedule that shares a color a color of its own.
// Pure. schedColors.test.ts.

export const SCHED_COLORS = [
  // the original eight
  "#22c55e", "#3b82f6", "#eab308", "#ec4899", "#8b5cf6", "#14b8a6", "#f97316", "#06b6d4",
  // 24 more, each the farthest from everything before it (bright on purpose: rooms are drawn
  // see-through on a dark map, and a dark shade reads as another schedule toned down)
  "#fc9cfc", "#b0f906", "#e006f9", "#06f9c8", "#f2ada6", "#b388dd", "#9cd6fc", "#f9061f",
  "#bbdd88", "#ed6afb", "#d16161", "#fae738", "#4ce64c", "#dd88aa", "#c6b0e8", "#6aa4fb",
  "#d19961", "#fcd69c", "#a6f2e3", "#f906c8", "#9cc639", "#c639c6", "#61d1c6", "#fb6a78"
];

/** the map's own greys (unscheduled, not cleaned, toned down) — a schedule color is kept away from them */
const MAP_GREYS = ["#33404d", "#4a4e55", "#517299", "#64748b"];

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim());
}
const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

type Lab = [number, number, number];
const LAB = new Map<string, Lab>();
function oklab(hex: string): Lab {
  const key = norm(hex);
  const had = LAB.get(key);
  if (had) return had;
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(key.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const lab: Lab = [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
  LAB.set(key, lab);
  return lab;
}

/** how different two colors look (OKLab): 0 = the same; about 0.05 and under is hard to tell apart on a map */
export function colorDistance(a: string, b: string): number {
  if (!isHexColor(a) || !isHexColor(b)) return 1;
  const x = oklab(a), y = oklab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

function hsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}
/** bright colors all round the wheel — what a schedule takes once the palette is used up */
let POOL: string[] | null = null;
function pool(): string[] {
  if (POOL) return POOL;
  const out: string[] = [];
  for (let h = 0; h < 360; h += 6) for (const s of [0.95, 0.75, 0.55]) for (const l of [0.5, 0.6, 0.7, 0.8]) {
    const c = hsl(h, s, l);
    const [L, a, b] = oklab(c);
    if (L > 0.6 && L < 0.92 && Math.hypot(a, b) > 0.075) out.push(c);
  }
  return (POOL = out);
}

/**
 * The color a NEW schedule takes: the first palette color no schedule has; with all 32 taken, the
 * bright color farthest from every color in use (and from the map's greys). Never throws, never
 * returns a color already in `used` while another can be found.
 */
export function nextScheduleColor(used: unknown[]): string {
  const taken = new Set(used.map(norm).filter(isHexColor));
  const free = SCHED_COLORS.find((c) => !taken.has(c));
  if (free) return free;
  const against = [...taken, ...MAP_GREYS];
  let best = SCHED_COLORS[0], far = -1;
  for (const c of pool()) {
    if (taken.has(c)) continue;
    let d = Infinity;
    for (const o of against) { const x = colorDistance(c, o); if (x < d) d = x; }
    if (d > far) { far = d; best = c; }
  }
  return best;
}

interface Colored { id: string; color?: unknown }

/** the schedules whose color another schedule (earlier in the list) already has, or that have no usable color */
export function sharedColorSchedules<T extends Colored>(schedules: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const s of schedules) {
    const c = norm(s.color);
    if (!isHexColor(c) || seen.has(c)) out.push(s); else seen.add(c);
  }
  return out;
}

/**
 * Give every schedule that shares a color a color of its own. The FIRST schedule with a color
 * keeps it; each later one with the same color (or with none) takes a new one. Schedules whose
 * color is already theirs alone are not touched. Returns how many changed.
 */
export function spreadScheduleColors(schedules: Colored[]): number {
  const due = sharedColorSchedules(schedules);
  if (!due.length) return 0;
  const dueIds = new Set(due.map((s) => s.id));
  const used = schedules.filter((s) => !dueIds.has(s.id)).map((s) => norm(s.color));
  for (const s of due) {
    const c = nextScheduleColor(used);
    s.color = c;
    used.push(c);
  }
  return due.length;
}
