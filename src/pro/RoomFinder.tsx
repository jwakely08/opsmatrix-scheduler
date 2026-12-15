// 🔎 Find a room (Josh, 2026-12-15): type a room number, tap the match, and the map goes to it.
// The matching is roomFinder.ts; where the map goes is MapsApp's `goToRoom`.
import React, { useEffect, useMemo, useRef, useState } from "react";
import type { ClassicPlan, ClassicSpace } from "./classicStore";
import { findRooms, planOfRoom, roomPlaceWords } from "./roomFinder";

export function RoomFinder({ spaces, plans, onGo }: {
  /** every room in the workspace — the finder looks across all buildings and floors */
  spaces: ClassicSpace[];
  plans: ClassicPlan[];
  /** take the user to this room */
  onGo: (sp: ClassicSpace) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const found = useMemo(() => findRooms(spaces, q), [spaces, q]);
  // a tap anywhere else closes the list (what was typed stays)
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const go = (sp: ClassicSpace) => { setQ(""); setOpen(false); onGo(sp); };
  const typed = q.trim();
  return (
    <div className="roomfinder" ref={box}>
      <input type="search" className="rfbox" value={q} placeholder="🔎 Find a room number"
        aria-label="Find a room by its number" autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search"
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && found.hits.length) { e.preventDefault(); go(found.hits[0].space); }
          if (e.key === "Escape") setOpen(false);
        }} />
      {open && typed && (
        <div className="rfhits" role="listbox" aria-label="Rooms that match">
          {found.hits.map(({ space }) => {
            const drawn = planOfRoom(space, plans) !== null;
            return (
              <button key={space.id} role="option" aria-selected={false} className="rfhit" onClick={() => go(space)}>
                <b>{String(space.roomNumber ?? "").trim() || "(no number)"}</b>
                <span>{String(space.roomName ?? "").trim() || String(space.roomType ?? "").trim()}</span>
                <small>{roomPlaceWords(space)}{drawn ? "" : `${roomPlaceWords(space) ? " · " : ""}not drawn on a floor plan — opens its details`}</small>
              </button>
            );
          })}
          {!found.total && <p className="rfnone">No room has “{typed}” in its number or name.</p>}
          {found.total > found.hits.length && (
            <p className="rfnone">…and {found.total - found.hits.length} more — type more of the number.</p>
          )}
        </div>
      )}
    </div>
  );
}
