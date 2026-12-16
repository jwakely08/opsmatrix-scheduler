/**
 * The approved room types (Josh, 2026-12-08 — "Approved Room Types" workbook): the accepted values
 * every room-type picker offers, in the workbook's own order and categories. They are the app's
 * built-in room types; the handful of older built-ins the workbook doesn't list stay available in
 * a group of their own (the CAD importer and a facility's own intake form still name them).
 *
 * An entry whose `id` is one of the older built-ins keeps that id, so rooms and schedules that
 * already use the type carry on untouched; `was` is the label it shipped with before.
 *
 * `issa` is only where the type's cleaning RATE starts (the nearest ISSA 612 category) — no tasks,
 * steps or processes come with a type. Everything here is editable in Scope.
 */
export interface ApprovedRoomType {
  id: string;
  label: string;
  category: string;
  /** ISSA 612 category id (rules.ts ISSA_CATEGORIES) */
  issa: string;
  frequency: string;
  cleanability?: "non-cleanable";
  /** the stock label this built-in carried before the approved list */
  was?: string;
}

const D = "7x / week";
const W = "5x / week";
const O = "1x / week";

function t(
  category: string, id: string, label: string, issa: string, frequency = D,
  extra?: Pick<ApprovedRoomType, "cleanability" | "was">
): ApprovedRoomType {
  return { id, label, category, issa, frequency, ...extra };
}

export const APPROVED_ROOM_TYPES: ApprovedRoomType[] = [
  // the workbook lists Patient Room on its own ("Uncategorized"); it sits with the other patient rooms
  t("Patient Care", "patient-room", "Patient Room", "clinical"),
  t("Patient Care", "patient-room-private", "Patient Room Private", "clinical"),
  t("Patient Care", "patient-room-semi-private", "Patient Room Semi-Private", "clinical"),
  t("Patient Care", "critical-care-room", "Critical Care Room", "clinical"),
  t("Patient Care", "trauma-room", "Trauma Room", "clinical"),
  t("Patient Care", "patient-room-restroom", "Patient Room Restroom", "restroom"),
  t("Patient Care", "shower-room", "Shower Room", "restroom"),

  t("Clinical", "exam-room", "Exam Room", "clinical"),
  t("Clinical", "procedure-room", "Procedure Room", "clinical"),
  t("Clinical", "delivery-room", "Delivery Room", "clinical"),
  t("Clinical", "post-partum-room", "Post Partum Room", "clinical"),
  t("Clinical", "nursery-room", "Nursery Room", "clinical"),
  t("Clinical", "pre-op-room", "Pre Op Room", "clinical"),
  t("Clinical", "post-op-room", "Post Op Room", "clinical"),
  t("Clinical", "pacu-room", "PACU Room", "clinical"),
  t("Clinical", "hyperbaric-spaces", "Hyperbaric Spaces", "clinical"),

  t("Surgical", "operating-room", "Operating Room", "clinical"),
  t("Surgical", "ir-room-scrub-sink", "IR Room / Scrub Sink", "clinical"),

  t("Imaging", "imaging-room", "Imaging Room", "clinical"),
  t("Imaging", "cat-scan-room", "Cat-Scan Room", "clinical"),
  t("Imaging", "mri-room", "MRI Room", "clinical"),
  t("Imaging", "petscan-room", "PetScan Room", "clinical"),

  t("Laboratory", "lab", "Lab Room", "lab", D, { was: "Laboratory" }),
  t("Laboratory", "decontamination-room", "Decontamination Room", "clinical"),
  t("Laboratory", "er-decontamination-room", "ER Decontamination Room", "clinical"),
  t("Laboratory", "central-sterile-clean", "Central Sterile: Clean", "lab"),
  t("Laboratory", "central-sterile-dirty", "Central Sterile: Dirty", "lab"),

  t("Clinical Support", "nurses-station", "Nursing Station", "clinical", D, { was: "Nurses Station" }),
  t("Clinical Support", "clean-utility", "Med Room", "clinical", D, { was: "Clean Supply / Med Room" }),
  t("Clinical Support", "chart-room", "Chart Room", "office", W),
  t("Clinical Support", "pharmacy-room", "Pharmacy Room", "lab"),

  t("Administrative", "office", "Office", "office", W),
  t("Administrative", "conference-room", "Conference Room", "conference", W),
  t("Administrative", "meeting-room", "Meeting Room", "conference", W),
  t("Administrative", "meeting-room-setup", "Meeting Room Setup", "conference", W),
  t("Administrative", "auditorium", "Auditorium", "conference", W),

  t("Staff Amenities", "break-room", "Break Room", "break-room", D, { was: "Break Room / Kitchen" }),
  t("Staff Amenities", "lounge", "Lounge", "break-room"),
  t("Staff Amenities", "locker-room", "Locker Room", "locker"),

  t("Food Services", "kitchenette", "Kitchenette", "break-room"),
  t("Food Services", "pantry-nourishment", "Pantry / Nourishment", "break-room"),
  t("Food Services", "kitchen", "Kitchen", "break-room"),
  t("Food Services", "cafeteria", "Cafeteria", "break-room"),

  t("Circulation", "corridor", "Corridor", "lobby-corridor"),
  t("Circulation", "waiting-room", "Waiting Area", "lobby-corridor", D, { was: "Waiting Room" }),
  t("Circulation", "lobby", "Lobby", "lobby-corridor"),
  t("Circulation", "skyway", "Skyway", "lobby-corridor"),
  t("Circulation", "vestibule", "Vestibule", "lobby-corridor"),
  t("Circulation", "open-shared-areas", "Open / Shared Areas", "office", W),
  t("Circulation", "elevator", "Elevator", "elevator"),
  t("Circulation", "stairwell", "Stairwell", "lobby-corridor", "2x / week"),

  t("Public / Spiritual", "chapel", "Chapel", "conference"),

  t("Retail", "gift-shop", "Gift Shop", "office"),
  t("Retail", "vending-area", "Vending Area", "break-room"),

  t("Wellness", "fitness-room", "Fitness Room", "locker"),
  t("Wellness", "pt-ot-room", "PT / OT Room", "clinical"),

  t("Storage & Supply", "linen-room", "Linen Room", "office"),
  t("Storage & Supply", "linen-room-chute", "Linen Room - Chute", "office"),
  t("Storage & Supply", "supply-room", "Supply Room", "office", O),
  t("Storage & Supply", "storage", "Storage", "office", O),
  t("Storage & Supply", "evs-closet", "EVS Closet", "office"),
  t("Storage & Supply", "evs-equipment-room", "EVS Equipment Room", "office", O),

  t("Restroom", "restroom", "Restroom", "restroom"),

  t("Waste & Utilities", "trash-room-chute", "Trash Room - Chute", "clinical"),
  t("Waste & Utilities", "compactor-waste-area", "Compactor / Waste Area", "lobby-corridor"),
  t("Waste & Utilities", "hazardous-waste-room", "Hazardous Waste Room", "clinical"),
  // infrastructure: real square footage, but not normal EVS workload
  t("Waste & Utilities", "electrical-room", "Electrical Room", "office", O, { cleanability: "non-cleanable" }),
  t("Waste & Utilities", "mechanical-room", "Mechanical", "office", O, { cleanability: "non-cleanable", was: "Mechanical Room" }),
  t("Waste & Utilities", "dock-area", "Dock Area", "lobby-corridor"),

  t("Specialty", "morgue", "Morgue", "lab"),

  t("General", "other", "Other", "office")
];

/** the workbook's categories, in its order */
export const ROOM_TYPE_CATEGORIES: string[] = [...new Set(APPROVED_ROOM_TYPES.map((x) => x.category))];

/** the group the older built-ins the workbook doesn't list show under */
export const UNLISTED_GROUP = "Not on the approved list";
/** the group a type the account made itself shows under */
export const OWN_GROUP = "Added by you";

const BY_ID = new Map(APPROVED_ROOM_TYPES.map((x) => [x.id, x]));

/**
 * Built-ins the workbook doesn't list that still belong IN one of its categories, right after one
 * of its types: Elevator Lobby (Josh, 2026-12-16 — broken out like a corridor) sits after Lobby.
 */
const PLACED: Record<string, { category: string; after: string }> = {
  "elevator-lobby": { category: "Circulation", after: "lobby" }
};

export function approvedType(id: string | undefined): ApprovedRoomType | undefined {
  return id ? BY_ID.get(id) : undefined;
}

/**
 * Room types in picker order: the approved categories (workbook order), then the account's own
 * types, then the older built-ins the workbook leaves out. Empty groups are dropped.
 */
export function groupRoomTypes<T extends { id: string; builtIn?: boolean }>(types: T[]): { label: string; types: T[] }[] {
  const rank = new Map(APPROVED_ROOM_TYPES.map((x, i) => [x.id, i]));
  for (const [id, at] of Object.entries(PLACED)) rank.set(id, (rank.get(at.after) ?? 0) + 0.5);
  const groups = new Map<string, T[]>();
  for (const c of [...ROOM_TYPE_CATEGORIES, OWN_GROUP, UNLISTED_GROUP]) groups.set(c, []);
  for (const rt of types) {
    const a = BY_ID.get(rt.id);
    const placed = rt.builtIn ? PLACED[rt.id] : undefined;
    groups.get(a ? a.category : placed ? placed.category : rt.builtIn ? UNLISTED_GROUP : OWN_GROUP)!.push(rt);
  }
  for (const c of ROOM_TYPE_CATEGORIES) groups.get(c)!.sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  return [...groups].filter(([, list]) => list.length).map(([label, list]) => ({ label, types: list }));
}

/** the same order, flat */
export function orderedRoomTypes<T extends { id: string; builtIn?: boolean }>(types: T[]): T[] {
  return groupRoomTypes(types).flatMap((g) => g.types);
}
