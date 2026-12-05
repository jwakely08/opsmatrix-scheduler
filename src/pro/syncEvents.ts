// The one thing the sync engine and the screens share — kept apart from the engine so a build
// with no cloud (the demo) never carries sync code just to know these names.

/**
 * Fired on `window` when another device's changes were written into this device's workspace
 * (detail.keys = the stores). A screen that re-reads them itself calls preventDefault(); if
 * nobody does, the page reloads.
 */
export const WORKSPACE_APPLIED_EVENT = "opsmatrix:workspace-applied";
/** the stores the hub's own screens re-read on the spot (rooms, floor plans, the rulebook) */
export const LIVE_STORES: readonly string[] = ["opsmatrix_v7", "opsmatrix_v7_plans", "opsmatrix_fusion_rules", "opsmatrix_v7_demo_stamp"];
