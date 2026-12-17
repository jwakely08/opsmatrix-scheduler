// WHAT A ROOM SAYS ON THE MAP (Josh, 2026-12-11: "for scheduling, can we toggle on showing the room
// type instead of the room number on the map view … the actual what it says for the rooms on the
// map"). Max Schedules' map can label each room with its number (as always), its room type, or its
// name. Words are longer than numbers, so they are fitted to the room: a smaller size, then two
// lines, then cut short with "…" — never spilling over the room next door.
// Pure except the two storage helpers. mapLabel.test.ts.
export type RoomLabelMode = "number" | "type" | "name" | "schedule";

export const ROOM_LABEL_MODES: { id: RoomLabelMode; label: string }[] = [
  { id: "number", label: "Room number" },
  { id: "type", label: "Room type" },
  { id: "name", label: "Room name" },
  // 2026-12-17: the schedule that has the room, by number and name — colors alone stop telling
  // schedules apart once there are dozens of them (the words come from the caller, who knows the schedules)
  { id: "schedule", label: "Schedule" }
];

const word = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim();

/** the words for one room — a room with no type (or no name) falls back to its number, so no room goes blank */
export function roomLabelText(sp: { roomNumber?: unknown; roomName?: unknown; roomType?: unknown }, mode: RoomLabelMode): string {
  const num = word(sp.roomNumber), name = word(sp.roomName), type = word(sp.roomType);
  if (mode === "type") return type || num || name;
  if (mode === "name") return name || num;
  return num || name;
}

/** the sizes tried, largest first (13 is the size a room number is drawn at) */
export const LABEL_SIZES = [13, 11.5, 10, 9];
/** how wide a letter of bold text runs, as a share of its size */
const LETTER = 0.58;

const cut = (s: string, max: number) => (s.length <= max ? s : max <= 1 ? "…" : s.slice(0, max - 1).trimEnd() + "…");

/** the two lines `text` breaks into with the shorter "longest line", or null when it is one word */
function twoLines(text: string): [string, string] | null {
  const words = text.split(" ");
  if (words.length < 2) return null;
  let best: [string, string] | null = null;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
    if (!best || Math.max(a.length, b.length) < Math.max(best[0].length, best[1].length)) best = [a, b];
  }
  return best;
}

/**
 * Fit words into a room `widthPx` wide on screen: one line at the largest size that fits; else two
 * lines; else the smallest size, cut short. Always returns something to draw.
 */
export function fitLabel(text: string, widthPx: number): { lines: string[]; size: number } {
  const t = word(text);
  const room = Math.max(18, widthPx - 6);
  const fits = (s: string, size: number) => s.length * size * LETTER <= room;
  const pair = twoLines(t);
  for (const size of LABEL_SIZES) {
    if (fits(t, size)) return { lines: [t], size };
    if (pair && fits(pair[0], size) && fits(pair[1], size)) return { lines: [...pair], size };
  }
  const size = LABEL_SIZES[LABEL_SIZES.length - 1];
  const max = Math.max(2, Math.floor(room / (size * LETTER)));
  return { lines: pair ? [cut(pair[0], max), cut(pair[1], max)] : [cut(t, max)], size };
}

/** this device remembers what Max Schedules' map shows on its rooms (the room number until changed) */
export const ROOM_LABEL_KEY = "om_sched_room_label";
export function readRoomLabel(store: Pick<Storage, "getItem"> | null = safeStore()): RoomLabelMode {
  try {
    const v = store?.getItem(ROOM_LABEL_KEY);
    return v === "type" || v === "name" || v === "schedule" ? v : "number";
  } catch { return "number"; }
}
export function writeRoomLabel(mode: RoomLabelMode, store: Pick<Storage, "setItem"> | null = safeStore()): void {
  try { store?.setItem(ROOM_LABEL_KEY, mode); } catch { /* storage off */ }
}
function safeStore(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
