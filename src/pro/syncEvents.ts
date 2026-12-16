// The one thing the sync engine and the screens share — kept apart from the engine so a build
// with no cloud (the demo) never carries sync code just to know these names.

/**
 * Fired on `window` when another device's changes were written into this device's workspace
 * (detail.keys = the stores). A screen that re-reads them itself calls preventDefault(); if
 * nobody does, the page reloads.
 */
export const WORKSPACE_APPLIED_EVENT = "opsmatrix:workspace-applied";
/**
 * The stores the hub's own screens re-read on the spot. Since 2026-12-16 that is EVERY store of the
 * workspace: a partner adding a duty to a schedule, building a floor-care schedule or a route, or
 * shipping a floor plan used to restart the other tablet's page and take that person out of what
 * they were doing. Each screen that holds a copy of a store reads it again itself (usePlace.ts
 * `useStoreArrived`); MapsApp re-reads the rooms, plans, duties and rulebook.
 */
export const LIVE_STORES: readonly string[] = [
  "opsmatrix_v7", "opsmatrix_v7_plans", "opsmatrix_fusion_rules", "opsmatrix_v7_demo_stamp",
  "opsmatrix_fusion_nonspace", "opsmatrix_fusion_aliases", "opsmatrix_fusion_floorcare",
  "opsmatrix_fusion_planstudio", "opsmatrix_fusion_routes"
];
/** the stores MapsApp's own copy of the workspace is read from (classicStore.ts loadClassic) */
export const DATA_STORES: readonly string[] = ["opsmatrix_v7", "opsmatrix_v7_plans", "opsmatrix_v7_demo_stamp", "opsmatrix_fusion_nonspace"];
