// The map's pop-in / pop-out list (schedules on Max Schedules, departments on Max Space).
import { useState, type ReactNode } from "react";
import { LEGEND_KEY, legendStartsOpen } from "./mapLegend";

function saved(): string | null {
  try { return localStorage.getItem(LEGEND_KEY); } catch { return null; }
}

export function MapLegend({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(() => legendStartsOpen(saved(), count));
  const set = (on: boolean) => {
    setOpen(on);
    try { localStorage.setItem(LEGEND_KEY, on ? "1" : "0"); } catch { /* storage off — it still works for now */ }
  };
  if (!open) {
    return (
      <button className="pro-legend lgclosed" aria-label={`Show the list of ${title.toLowerCase()}`} onClick={() => set(true)}>
        <span className="lgtitle">☰ {title} · {count}</span><b>Show ▸</b>
      </button>
    );
  }
  return (
    <div className="pro-legend lgopen">
      <button className="lghead" aria-label={`Hide the list of ${title.toLowerCase()}`} onClick={() => set(false)}>
        <span className="lgtitle">{title} · {count}</span><b>✕ Hide</b>
      </button>
      <div className="lgscroll">{children}</div>
    </div>
  );
}
