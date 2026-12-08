import { groupRoomTypes } from "./approvedTypes";
import type { Rules } from "./rules";

/**
 * The room types for a picker (`<select>`), grouped the way the approved list groups them:
 * Patient Care, Clinical, … then the account's own types, then the older ones off the list.
 * Every room-type picker in the hub uses this, so they all offer the same accepted values.
 */
export function RoomTypeOptions({ rules, withFrequency }: { rules: Rules; withFrequency?: boolean }) {
  return (
    <>
      {groupRoomTypes(rules.roomTypes).map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.types.map((rt) => (
            <option key={rt.id} value={rt.id}>{rt.label}{withFrequency ? ` · ${rt.frequency}` : ""}</option>
          ))}
        </optgroup>
      ))}
    </>
  );
}
