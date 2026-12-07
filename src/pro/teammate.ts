// ADD A TEAMMATE, FROM INSIDE THE APP (Josh, 2026-12-07: "I would love a function where I can
// make it happen inside the app").
//
// The Admin fills in a name, an email and what the person may do; the login is made by the
// `create-teammate` server function (supabase/functions/create-teammate — creating a login needs
// a key that must never be in a browser) and lands straight in the Admin's organization. The
// teammate signs in and is in: no Supabase dashboard, no invite code.
//
// This file is the app's half, kept free of React and of the Supabase library so it is plain to
// test (teammate.test.ts): the password that is suggested, the checks before anything is sent,
// and turning whatever comes back — success, a refusal, no connection, "that function was never
// switched on for this site" — into one sentence a person can act on.

export type TeammateRole = "supervisor" | "staff";

export interface TeammateInput {
  name: string;
  email: string;
  password: string;
  role: TeammateRole;
}

export type TeammateField = "name" | "email" | "password";

export type TeammateResult =
  | { ok: true; name: string; email: string; role: TeammateRole }
  | {
    ok: false;
    /** offline: no connection · not-set-up: the server function isn't there · refused: it said no */
    reason: "offline" | "not-set-up" | "refused";
    message: string;
    field?: TeammateField;
  };

// Short, common, hard to mis-hear or mis-spell when read out across a room. 64 of them.
const WORDS = [
  "maple", "river", "stone", "cedar", "amber", "ocean", "piano", "tiger", "lemon", "cloud", "eagle",
  "garden", "silver", "window", "candle", "bridge", "forest", "marble", "pocket", "rocket", "saddle",
  "copper", "meadow", "harbor", "winter", "summer", "autumn", "spring", "valley", "canyon", "desert",
  "island", "planet", "comet", "falcon", "otter", "panda", "robin", "zebra", "tulip", "daisy", "clover",
  "walnut", "pepper", "ginger", "honey", "butter", "cookie", "banana", "cherry", "mango", "melon",
  "ladder", "hammer", "anchor", "basket", "blanket", "button", "castle", "lantern", "mirror", "pillow",
  "ribbon", "violin"
];

/** a whole number from 0 up to (not including) `below`, from the device's own randomness */
function pick(below: number): number {
  const box = new Uint32Array(1);
  // refuse the sliver at the top that would make some answers likelier than others
  const limit = Math.floor(0x100000000 / below) * below;
  do { crypto.getRandomValues(box); } while (box[0] >= limit);
  return box[0] % below;
}

/**
 * A password to hand over: three everyday words and four digits — "maple-river-stone-4821".
 * Easy to read out and to type on an iPad, and one in about 2.6 billion. `rand` is for the tests.
 */
export function makePassword(rand: (below: number) => number = pick): string {
  const words = [0, 1, 2].map(() => WORDS[rand(WORDS.length)]);
  const digits = String(rand(10000)).padStart(4, "0");
  return [...words, digits].join("-");
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** the first thing wrong with the form, in plain words — null when it can be sent */
export function checkTeammate(input: TeammateInput): { field: TeammateField; message: string } | null {
  if (!input.name.trim()) return { field: "name", message: "Enter their name." };
  if (input.name.trim().length > 80) return { field: "name", message: "That name is too long." };
  if (!EMAIL.test(input.email.trim())) return { field: "email", message: "That email address doesn't look right." };
  if (input.password.length < 8) return { field: "password", message: "The password needs at least 8 characters." };
  if (input.password.length > 72) return { field: "password", message: "That password is too long (72 characters at most)." };
  return null;
}

/** what the app calls each login — the same words the status pill uses (accountRole.ts) */
export function teammateRoleName(role: string): string {
  return role === "director" ? "Admin" : role === "supervisor" ? "Scheduler" : role === "staff" ? "View only" : role;
}

const NOT_SET_UP =
  "Adding a login from here hasn't been switched on for this site yet. Until it is, use an invite code (below).";

interface Deps {
  /** the sign-in service's address (VITE_SUPABASE_URL) and its public key */
  url: string;
  anonKey: string;
  /** the signed-in Admin's session token */
  token: string;
  fetch?: typeof fetch;
  /** navigator.onLine — false means certainly no connection */
  online?: boolean;
}

const FIELD_OF: Record<string, TeammateField> = {
  name: "name", email: "email", "email-taken": "email", password: "password"
};

/** ask the server to make the login; never throws */
export async function createTeammate(input: TeammateInput, deps: Deps): Promise<TeammateResult> {
  const bad = checkTeammate(input);
  if (bad) return { ok: false, reason: "refused", message: bad.message, field: bad.field };
  if (deps.online === false) {
    return { ok: false, reason: "offline", message: "You're offline. Adding a teammate needs the internet — try again when you're connected." };
  }
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  let res: Response;
  try {
    res = await (deps.fetch ?? fetch)(deps.url.replace(/\/+$/, "") + "/functions/v1/create-teammate", {
      method: "POST",
      headers: {
        authorization: "Bearer " + deps.token,
        apikey: deps.anonKey,
        "content-type": "application/json"
      },
      body: JSON.stringify({ display_name: name, email, password: input.password, role: input.role })
    });
  } catch {
    // Nothing came back at all. With a working connection that is what a browser reports when the
    // function simply isn't there (the "not found" answer carries no permission for this page to
    // read it) — so say the useful thing, and name the other possibility.
    return {
      ok: false, reason: "not-set-up",
      message: "Couldn't reach the part of OpsMatrix that creates logins. If your internet is working, it hasn't been switched on for this site yet — use an invite code (below) for now."
    };
  }
  let body: { ok?: unknown; code?: unknown; message?: unknown; msg?: unknown; error?: unknown } = {};
  try { body = await res.json(); } catch { /* not ours */ }
  if (res.ok && body.ok === true) return { ok: true, name, email, role: input.role };
  if (res.status === 404) return { ok: false, reason: "not-set-up", message: NOT_SET_UP };
  const code = typeof body.code === "string" ? body.code : "";
  // the function's own refusals carry `ok: false` and a sentence; anything else is the platform's
  if (body.ok === false && typeof body.message === "string" && body.message) {
    return { ok: false, reason: "refused", message: body.message, field: FIELD_OF[code] };
  }
  if (res.status === 401 || res.status === 403) {
    return { ok: false, reason: "refused", message: "Your sign-in needs renewing. Sign out, sign in again, then add the teammate." };
  }
  return { ok: false, reason: "refused", message: "The login couldn't be created (the server answered " + res.status + "). Try again in a moment." };
}
