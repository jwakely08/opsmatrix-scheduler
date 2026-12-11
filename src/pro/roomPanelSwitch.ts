// ▤ ROOM DETAILS — ON / OFF (Josh, 2026-12-11: "when you click on rooms in both space and
// scheduling … the side panel of information … able to be toggled on and off from popping up").
//
// Tapping a room on Max Space's Map View or on Max Schedules' map opens that room's panel beside
// the map. Each of the two maps has its own switch, remembered on the device; ON until somebody
// switches it off. Off, a tap still picks the room (it is outlined; on Max Schedules it still goes
// on or off the schedule being edited) — only the panel stays shut.
export type PanelMap = "spaces" | "map";

export const ROOM_PANEL_KEYS: Record<PanelMap, string> = { spaces: "om_room_panel_spaces", map: "om_room_panel_schedules" };

export function readRoomPanel(which: PanelMap, store: Pick<Storage, "getItem"> | null = safeStore()): boolean {
  try { return store?.getItem(ROOM_PANEL_KEYS[which]) !== "0"; } catch { return true; }
}
export function writeRoomPanel(which: PanelMap, on: boolean, store: Pick<Storage, "setItem"> | null = safeStore()): void {
  try { store?.setItem(ROOM_PANEL_KEYS[which], on ? "1" : "0"); } catch { /* storage off */ }
}
function safeStore(): Storage | null {
  try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; }
}
