// The NAMES of building-systems rooms (see buildingSystems.ts, which files them). On its own, with
// no imports, so the importers can use it too.

/**
 * The color of a room EVS does not clean, on every map — and of the Mechanical department. The
 * maps draw these rooms as a SOLID block (.proom.offevs): the other rooms are see-through neon.
 */
export const NOT_CLEANED_GRAY = "#4a4e55";

export type SystemsTypeId = "electrical-room" | "mechanical-room" | "data-telecom" | "shaft";
/** the room types that ARE building systems (Shell Space / Roof are not cleaned, but are not these) */
export const SYSTEMS_TYPE_IDS: SystemsTypeId[] = ["electrical-room", "mechanical-room", "data-telecom", "shaft"];

/** does a room's NAME say it is an elevator lobby? ("ELEV. LOBBY", "Service Elevator Lobby 2" — not "LOBBY ELEVATOR 3") */
export function isElevatorLobbyName(name: unknown): boolean {
  const n = " " + String(name ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim() + " ";
  return / ELEV(ATORS?|S)? (LOBBY|LOBBIES|LBY) /.test(n);
}

const RM = "(RM|ROOM|CL|CLO|CLOS|CLST|CLOSET)";
/** a name with one of these in it is a place people work in, wait in, walk through or store things in */
const PEOPLE = / (OFF|OFC|OFFICE|SHOP|WORKSHOP|WORK ?ROOM|LOUNGE|BREAK|LOCKER|CONF|CONFERENCE|CLASS|CLASSROOM|TRAINING|STOR|STORAGE|SUPPLY|TLT|TOILET|RESTROOM|WC|CORR|CORRIDOR|HALL|HALLWAY|LOBBY|WAIT|WAITING|VEST|VESTIBULE|STAIR|STAIRS|LACT|LACTATION|BREAST|MOTHERS?|INFUSION|EXAM|PATIENT|NURSE|NURSES|STATION) /;
const DATA = new RegExp(` (DATA|TELECOM|TELECOMM|IDF|MDF|DEMARC|SERVER|(TEL|TELE|IT|COMM|COMMUNICATIONS?|NETWORK) ${RM}) `);
const SPECIFIC_MECH = new RegExp(" (" + [
  "PLUMB", "PLUMBING", "PLBG",
  "FIRE (ALARM|PUMP|RISER|SPRINKLER|PROTECTION|SUPPRESSION)", "FACP", "SPRINKLER", "SPKLR", "RISER",
  "BOILER", "CHILLER", "COOLING TOWER", "AHU", "AIR HANDL(ER|ERS|ING)", "HVAC", `FAN ${RM}`, "EXHAUST FAN",
  `(SUMP |VACUUM |JOCKEY |BOOSTER )?PUMP ${RM}`, "(FIRE|SUMP|VACUUM|JOCKEY|BOOSTER) PUMP", "PUMP HOUSE", "COMPRESSOR",
  "MED(ICAL)? GAS", "WATER (HEATER|HTR|TREATMENT|SOFTENER|SERVICE|METER|ENTRY)", "HOT WATER (HEATER|HTR|TANK|GEN|GENERATOR)",
  `METER ${RM}`, "GAS METER", "FUEL", `TANK ${RM}`, "GREASE TRAP", "EJECTOR", "BACKFLOW", `VALVE ${RM}`,
  `ELEV(ATOR)? (MACH|MACHINE|EQUIP|EQUIPMENT)( ${RM})?`, "PNEUMATIC TUBE",
  "PENTHOUSE", "CRAWL ?SPACE", "INTERSTITIAL", "PIPE (SPACE|CHASE|TUNNEL)", "UTILITY TUNNEL"
].join("|") + ") ");
const ELEC = new RegExp(` (ELEC|ELECT|ELECTRICAL|EMR|SWITCHGEAR|SWITCH GEAR|SWGR|TRANSFORMER|XFMR|GENERATOR|GEN ${RM}|UPS|BATTERY ${RM}|PANEL ${RM}|EMERGENCY POWER|ATS) `);
const SHAFT = / (SHAFT|CHASE|DUCT|PLENUM) /;
const MECH = / (MECH|MECHANICAL) /;

/**
 * Which building-systems room a NAME says it is — null when it does not say so. Careful on
 * purpose: "ELEC SHOP", "MECHANICAL OFFICE", "MED GAS STORAGE", "ELEVATOR LOBBY" and "BREAST PUMP
 * ROOM" are rooms people use, and are left alone.
 */
export function buildingSystemsTypeId(name: unknown): SystemsTypeId | null {
  const n = " " + String(name ?? "").toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim() + " ";
  if (n.trim() === "" || PEOPLE.test(n)) return null;
  if (DATA.test(n)) return "data-telecom";
  if (SPECIFIC_MECH.test(n)) return "mechanical-room";
  if (ELEC.test(n)) return "electrical-room";
  if (MECH.test(n)) return "mechanical-room";
  if (SHAFT.test(n)) return "shaft";
  return null;
}
