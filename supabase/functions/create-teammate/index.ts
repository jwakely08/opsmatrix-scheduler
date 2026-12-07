// create-teammate — the Admin makes a teammate's login from inside OpsMatrix.
//
// Josh, 2026-12-07: "I would love a function where I can make it happen inside the app."
//
// OpsMatrix is invite-only: nobody can sign themselves up (Supabase's "Allow new users to sign
// up" is OFF, and stays off). Until now a second login meant two steps in two places — a user
// made by hand in the Supabase dashboard, then an invite code made in the app. This function is
// both halves in one: a signed-in ADMIN (role `director`, two-step verified) sends a name, an
// email, a password and a role; the function creates the login and puts it straight into the
// admin's own organization. The teammate signs in and is in — no code, no dashboard.
//
// Why a server function: creating a login needs the project's service key, which must never be
// in a browser. Here it never leaves Supabase (SUPABASE_SERVICE_ROLE_KEY is provided to every
// function by the platform — nothing to configure).
//
// What it will and won't do:
//   • only for a caller whose own profile says `director`, with a two-step-verified session
//   • only into the caller's OWN organization — the organization is never taken from the request
//   • only the roles `supervisor` (the Scheduler) and `staff` (View only) — never another Admin
//   • an email that already has a login is refused, never taken over
//   • if the profile can't be written, the login just created is removed again — no half-made
//     accounts
//   • the password is never logged or stored by this function; the audit log gets who, when and
//     the role only
//
// Deploy with JWT verification handled HERE (config.toml sets verify_jwt = false, like
// claude-proxy, so a browser's preflight is answered). It works with the toggle on as well: the
// app sends the signed-in session's token either way.
//
// Function secrets: none. It deliberately does NOT read ALLOWED_ORIGINS (claude-proxy's list of
// page addresses): the first live try, 2026-12-07, was turned away before it could answer because
// the site's address wasn't on that list — and the list adds nothing here. Every request must
// carry a signed-in Admin's own session token, which only the OpsMatrix page that person is
// signed in on holds; a page address proves nothing more, and a missing one must never be the
// reason a login can't be made.
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_LOGINS_PER_ORG = 50;
const ROLES = ["supervisor", "staff"];

function corsHeaders(origin: string): Record<string, string> {
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
    "access-control-allow-methods": "POST, OPTIONS",
    "vary": "origin"
  };
}

function reply(status: number, body: unknown, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" }
  });
}

/** every refusal is a sentence a person can act on, plus a short code the app can switch on */
const refuse = (status: number, code: string, message: string, cors: Record<string, string>) =>
  reply(status, { ok: false, code, message }, cors);

/** the two-step level of a session token (already verified by the caller lookup below) */
function assuranceLevel(authorization: string): string {
  try {
    const part = authorization.replace(/^Bearer\s+/i, "").split(".")[1] ?? "";
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "="));
    return String(JSON.parse(json).aal ?? "");
  } catch { return ""; }
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get("origin") || "*");

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  // a plain visit in a browser: "is it there?" — says so, and nothing else
  if (req.method === "GET") return reply(200, { ok: true, function: "create-teammate", version: 2 }, cors);
  if (req.method !== "POST") return refuse(405, "method", "POST only.", cors);

  // ── who is asking ──
  const authorization = req.headers.get("authorization") ?? "";
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return refuse(401, "signed-out", "Sign in to OpsMatrix again, then add the teammate.", cors);
  }
  const caller = userData.user;

  const service = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const prof = await service.from("profiles").select("organization_id, role")
    .eq("user_id", caller.id).maybeSingle();
  if (prof.error) return refuse(500, "server", "Couldn't check your account. Try again in a moment.", cors);
  if (!prof.data || prof.data.role !== "director") {
    return refuse(403, "not-admin", "Only the Admin login can add teammates.", cors);
  }
  if (assuranceLevel(authorization) !== "aal2") {
    return refuse(403, "two-step", "Finish two-step verification on this device, then add the teammate.", cors);
  }
  const orgId = prof.data.organization_id as string;

  // ── what is being asked ──
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return refuse(400, "input", "The request couldn't be read.", cors); }
  const name = String(body.display_name ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const role = String(body.role ?? "");
  if (!name || name.length > 80) return refuse(400, "name", "Enter the teammate's name.", cors);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return refuse(400, "email", "That email address doesn't look right.", cors);
  }
  if (password.length < 8 || password.length > 72) {
    return refuse(400, "password", "The password needs at least 8 characters.", cors);
  }
  if (!ROLES.includes(role)) return refuse(400, "role", "Choose Scheduler or View only.", cors);

  const count = await service.from("profiles").select("user_id", { count: "exact", head: true })
    .eq("organization_id", orgId);
  if (count.error) return refuse(500, "server", "Couldn't check your organization. Try again in a moment.", cors);
  if ((count.count ?? 0) >= MAX_LOGINS_PER_ORG) {
    return refuse(409, "full", `Your organization already has ${MAX_LOGINS_PER_ORG} logins.`, cors);
  }

  // ── the login ──
  const made = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true, // the Admin vouches for the address; there is no inbox step
    user_metadata: { display_name: name }
  });
  if (made.error || !made.data?.user) {
    const msg = String(made.error?.message ?? "");
    const code = String((made.error as { code?: string } | null)?.code ?? "");
    if (code === "email_exists" || /already (been )?registered|already exists/i.test(msg)) {
      return refuse(409, "email-taken",
        "That email already has an OpsMatrix login. Use a different email — or, if it is your teammate's, give them an invite code instead.", cors);
    }
    if (code === "weak_password" || /password/i.test(msg)) {
      return refuse(400, "password", "That password isn't strong enough. Use a longer one.", cors);
    }
    return refuse(500, "server", "The login couldn't be created. Try again in a moment.", cors);
  }
  const teammate = made.data.user;

  // ── into the Admin's organization ──
  const joined = await service.from("profiles").insert({
    user_id: teammate.id,
    organization_id: orgId,
    role,
    display_name: name
  });
  if (joined.error) {
    // no half-made accounts: a login that belongs to no organization would land its owner on
    // "Set up your organization" — a second, empty organization
    await service.auth.admin.deleteUser(teammate.id).catch(() => undefined);
    return refuse(500, "server", "The login couldn't be added to your organization. Nothing was created — try again.", cors);
  }

  // who added whom, and as what — never the password
  await service.from("audit_log").insert({
    organization_id: orgId,
    user_id: caller.id,
    action: "teammate_created",
    detail: { teammate: teammate.id, role }
  }).then(() => undefined, () => undefined);

  return reply(200, { ok: true, user_id: teammate.id, email, role, display_name: name }, cors);
});
