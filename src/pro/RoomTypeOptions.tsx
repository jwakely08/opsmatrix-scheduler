import { groupRoomTypes } from "./approvedTypes";
import { listenForPicks, topPicks } from "./recentPicks";
import type { Rules } from "./rules";

/**
 * The room types for a picker (`<select>`), grouped the way the approved list groups them:
 * Patient Care, Clinical, … then the account's own types, then the older ones off the list.
 * Every room-type picker in the hub uses this, so they all offer the same accepted values.
 *
 * RECENTLY USED FIRST (Josh, 2026-12-15): the types picked most on this device lead the list in
 * a group of their own; the full grouped list follows unchanged. The groups mark themselves
 * (`data-pick`), and one listener (recentPicks.ts) notes what is picked in any select that holds
 * them — so every picker learns, and none of them needed a new callback.
 */
export function RoomTypeOptions({ rules, withFrequency }: { rules: Rules; withFrequency?: boolean }) {
  listenForPicks();
  const words = (rt: Rules["roomTypes"][number]) => `${rt.label}${withFrequency ? ` · ${rt.frequency}` : ""}`;
  const recent = topPicks("roomType", (id) => rules.roomTypes.some((rt) => rt.id === id))
    .map((id) => rules.roomTypes.find((rt) => rt.id === id)!);
  return (
    <>
      {recent.length > 0 && (
        <optgroup label="★ Recently used" data-pick="roomType">
          {recent.map((rt) => <option key={"recent-" + rt.id} value={rt.id}>{words(rt)}</option>)}
        </optgroup>
      )}
      {groupRoomTypes(rules.roomTypes).map((g) => (
        <optgroup key={g.label} label={g.label} data-pick="roomType">
          {g.types.map((rt) => (
            <option key={rt.id} value={rt.id}>{words(rt)}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
