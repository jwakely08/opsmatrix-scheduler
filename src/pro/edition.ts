// WHAT THIS BUILD IS FOR (Josh, 2026-12-05: "I wanna disconnect AI from it… I'm only using it for
// space inventory and building schedules… it's not even so much management software anymore").
//
// Two switches, read once when the app is built — the same code makes the full product (the
// demo) and the schedules edition (the sign-in sites, set in the deploy workflows):
//
//   VITE_AI=off           no AI anywhere. Nothing calls Claude, directly or through the proxy,
//                         and every "Max reads / Max draws / Ask Max" control is gone. CAD
//                         drawings, .omfloor files, room lists, magicplan scans, Rover, Max Space
//                         and schedules never used AI and are untouched; a picture or PDF plan is
//                         traced by hand in the Calibration Editor instead of drawn by Max.
//   VITE_FOCUS=schedules  the menus keep what builds schedules and leave out the management
//                         pages (HIDDEN_IN_SCHEDULES).
//
// Unset (tests, the dev server, the GitHub Pages demo) = the full product, exactly as before.

/** what a set of build variables switches on — only the exact words "off" and "schedules" switch anything */
export function readEdition(env: Record<string, string | undefined>): { aiEnabled: boolean; schedulesOnly: boolean } {
  return {
    aiEnabled: String(env.VITE_AI ?? "").trim().toLowerCase() !== "off",
    schedulesOnly: String(env.VITE_FOCUS ?? "").trim().toLowerCase() === "schedules"
  };
}

const built = readEdition((import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {});

export const aiEnabled: boolean = built.aiEnabled;

export const schedulesOnly: boolean = built.schedulesOnly;

/** the menu entries (by their label) a schedules-only build leaves out, in the hub and in classic */
export const HIDDEN_IN_SCHEDULES: readonly string[] = [
  // the Dashboard is the management day (huddles, notes, reminders, inspections due) — in this
  // edition the app opens on Max Schedules instead
  "Dashboard",
  "Max Calendar", "Max Inspections", "Max Logs", "Max Reports", "Max Notes"
];

/** is this menu entry left out when the build is (or `focus` says it is) schedules-only? */
export const hiddenWhen = (focus: boolean, label: string): boolean =>
  focus && HIDDEN_IN_SCHEDULES.includes(label.trim());

export const menuHidden = (label: string): boolean => hiddenWhen(schedulesOnly, label);

/** what a person sees if anything still reaches for AI in a build without it */
export const AI_OFF_MESSAGE = "AI is switched off in this version of OpsMatrix.";
