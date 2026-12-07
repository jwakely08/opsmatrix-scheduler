// The cloud sign-in shell — loaded LAZILY so local/demo builds never download
// supabase-js or the QR library (AuthGate only imports this chunk when the
// build is cloud-configured). See AuthGate.tsx for the mode explanation.
import React, { useCallback, useEffect, useRef, useState } from "react";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { cloud, authStorageKey } from "./cloud";
import { schedulesOnly } from "./edition";
import { SyncEngine, renewSignInNow, clearSyncMeta, SYNC_META_KEY, SIGNOUT_PENDING_KEY, WORKSPACE_APPLIED_EVENT, type SyncState } from "./syncEngine";
import { WORKSPACE_KEYS } from "./workspaceStore";
import {
  offlineIdentity, storedSession, keepProfile, keptProfile, forgetProfile, hasUnsavedWork, within
} from "./deviceSession";
import { ROLE_EVENT, roleName } from "./accountRole";
import { InstallHelp, OfflineReady } from "./InstallHelp";

interface Profile { organization_id: string; role: string; display_name: string }
interface Who { userId: string; email: string }

type Step = "loading" | "signin" | "mfa-challenge" | "mfa-enroll" | "org-setup" | "ready" | "error"
  | "cant-confirm"   // signed in on this device, the server can't be reached, and nothing says whose device it is
  | "other-org";     // this device holds another organization's unsaved work

/** every trace of the organization's data, off this device */
function sweepDevice() {
  for (const k of WORKSPACE_KEYS) localStorage.removeItem(k);
  clearSyncMeta();
  forgetProfile();
  localStorage.removeItem(SIGNOUT_PENDING_KEY);
}

const TIMED_OUT = { data: null, error: { message: "timed out" } } as const;

export default function CloudGate({ children }: { children: React.ReactNode }) {
  const sb = cloud()!;
  const [step, setStep] = useState<Step>("loading");
  const [who, setWho] = useState<Who | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [err, setErr] = useState("");
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncDetail, setSyncDetail] = useState("");
  // unsaved work is on this device from before the sign-in was lost — say it is safe
  const [keptWork, setKeptWork] = useState(false);
  // a scheduler's tablet just had something put back (roleGuard.ts)
  const [guardNote, setGuardNote] = useState("");
  const engineRef = useRef<SyncEngine | null>(null);
  // did THIS page load walk through sign-in/setup screens? Then the person
  // just signed in — land them on the Dashboard (classic.html), the app's
  // real front page, instead of dropping them into the hub.
  const cameToSignIn = useRef(false);
  // has the SERVER confirmed who this is, this page load? (false = let in on the device's own word)
  const confirmed = useRef(false);

  /** into the app, on what this device knows — no waiting on the network (deviceSession.ts) */
  const enterFromDevice = useCallback((dev: Profile & { userId: string; email: string }) => {
    setWho({ userId: dev.userId, email: dev.email });
    setProfile({ organization_id: dev.organization_id, role: dev.role, display_name: dev.display_name });
    setStep("ready");
  }, []);

  const resolve = useCallback(async (s: Session | null) => {
    setErr("");
    if (!s) {
      if (storedSession()) {
        // This device IS signed in — the sign-in just can't be renewed right now (no connection).
        // That is not "signed out": the work on this device stays, and the app opens on it.
        const dev = offlineIdentity();
        if (dev) enterFromDevice(dev);
        else setStep("cant-confirm");
        return;
      }
      // No sign-in on this device at all. A device that HAD an organization's data is swept clean
      // — a shared computer must never keep it (classic's own autosave can race the sign-out's
      // clearing, so it is finished here) — with ONE exception: work that was never uploaded and
      // that nobody chose to give up (the server ended the sign-in while the device was offline).
      // That stays until its owner signs back in. (Never-synced local data is kept, as always.)
      const signedOutOnPurpose = localStorage.getItem(SIGNOUT_PENDING_KEY) !== null;
      if (signedOutOnPurpose) sweepDevice();
      else if (localStorage.getItem(SYNC_META_KEY) !== null) {
        if (hasUnsavedWork()) setKeptWork(true);
        else sweepDevice();
      }
      cameToSignIn.current = true; setWho(null); setProfile(null); setStep("signin");
      return;
    }
    setWho({ userId: s.user.id, email: s.user.email ?? "" });
    // MFA: if a verified TOTP factor exists but this session is still aal1,
    // the code must be entered before anything else
    const aal = await within(sb.auth.mfa.getAuthenticatorAssuranceLevel(), 8000, TIMED_OUT as never);
    if (!aal.error && aal.data.nextLevel === "aal2" && aal.data.currentLevel !== "aal2") {
      cameToSignIn.current = true;
      setStep("mfa-challenge");
      return;
    }
    const prof = await within(
      sb.from("profiles").select("organization_id, role, display_name").eq("user_id", s.user.id).maybeSingle(),
      10000, TIMED_OUT as never);
    if (prof.error) {
      // the server can't be asked (weak signal, or it went away mid-question): the device's own
      // word, if it has one for this very person
      const dev = offlineIdentity();
      if (dev && dev.userId === s.user.id) { enterFromDevice(dev); return; }
      setErr(prof.error.message); setStep("error"); return;
    }
    if (!prof.data) { cameToSignIn.current = true; setStep("org-setup"); return; }
    const p = prof.data as Profile;
    // directors must have two-step verification — enroll before entering
    if (p.role === "director" && !(aal.error) && aal.data.nextLevel !== "aal2") {
      setProfile(p);
      cameToSignIn.current = true;
      setStep("mfa-enroll");
      return;
    }
    // this device holds ANOTHER organization's data (its sign-in was lost, someone else signed in)
    const before = keptProfile();
    if (before && before.organization_id !== p.organization_id && localStorage.getItem(SYNC_META_KEY) !== null) {
      if (hasUnsavedWork()) { setProfile(p); setStep("other-org"); return; }
      sweepDevice();
    }
    setProfile(p);
    setKeptWork(false);
    // remembered on the device: who this is, for the next time the server can't be asked
    keepProfile({ userId: s.user.id, organization_id: p.organization_id, role: p.role, display_name: p.display_name ?? "" });
    confirmed.current = true;
    window.dispatchEvent(new CustomEvent(ROLE_EVENT));
    if (cameToSignIn.current && !schedulesOnly) {
      // fresh sign-in → the Dashboard is the front door (the schedules edition has no Dashboard:
      // it stays here, on Max Schedules)
      window.location.replace("./classic.html");
      return;
    }
    cameToSignIn.current = false;
    setStep("ready");
  }, [sb, enterFromDevice]);

  useEffect(() => {
    // A device that knows who it belongs to opens AT ONCE — renewing the sign-in can take half a
    // minute to give up when there is no connection, and a weak one is worse. The server's word
    // follows as soon as it can be had.
    const dev = localStorage.getItem(SIGNOUT_PENDING_KEY) === null ? offlineIdentity() : null;
    if (dev) enterFromDevice(dev);
    const check = () => sb.auth.getSession().then(({ data }) => {
      if (data.session) return resolve(data.session);
      if (!dev || !storedSession()) return resolve(null);
      return undefined; // still offline: stay in, on the device's word
    });
    void check();
    const { data: sub } = sb.auth.onAuthStateChange((event, s) => {
      if (event === "SIGNED_OUT") void resolve(null);
      else if (event === "SIGNED_IN") void resolve(s);
      else if (event === "TOKEN_REFRESHED" && s && !confirmed.current) void resolve(s);
    });
    // the connection is back: have the server confirm who this is (a role can change)
    const online = () => { renewSignInNow(sb); void sb.auth.getSession().then(({ data }) => { if (data.session) void resolve(data.session); }); };
    window.addEventListener("online", online);
    return () => { sub.subscription.unsubscribe(); window.removeEventListener("online", online); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the sync engine runs exactly while the app is visible
  useEffect(() => {
    if (step !== "ready" || !who || !profile) return;
    const engine = new SyncEngine({
      sb,
      orgId: profile.organization_id,
      userId: who.userId,
      role: profile.role,
      // another device's changes just landed in this device's storage: a screen that can show them
      // without restarting says so (the hub's maps and lists — MapsApp); otherwise the page reloads
      onApplied: (keys) => {
        const ev = new CustomEvent(WORKSPACE_APPLIED_EVENT, { detail: { keys }, cancelable: true });
        return !window.dispatchEvent(ev);
      },
      onGuard: (fixed) => setGuardNote("This login can't delete rooms or change settings — " + fixed.join("; ") + "."),
      onState: (s, d) => { setSyncState(s); setSyncDetail(d ?? ""); }
    });
    engineRef.current = engine;
    void engine.start();
    return () => { engine.stop(); engineRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, profile?.organization_id, profile?.role, who?.userId]);

  const signOut = async () => {
    try { await within(engineRef.current?.flush() ?? Promise.resolve(), 15000, undefined); } catch { /* asked below */ }
    // Signing out sweeps the device. Work that hasn't reached the organization would go with it —
    // offline for a week, that is a week of work. Never without the person saying so, knowing it.
    if (hasUnsavedWork()) {
      if (!confirm("STOP — this device has work that has NOT been uploaded yet (it is offline, or the upload has not finished).\n\n" +
        "Signing out now ERASES that work for good.\n\n" +
        "Press Cancel, connect to the internet and wait for “Saved to your organization”.\n\n" +
        "Press OK only if you want to sign out and lose it.")) return;
    } else if (!confirm("Sign out? Synced data is removed from this device (it stays safe in your organization's account).")) return;
    engineRef.current?.stop();
    localStorage.setItem(SIGNOUT_PENDING_KEY, "1");
    try { await within(sb.auth.signOut(), 8000, undefined as never); } catch { /* still sign out locally */ }
    const authKey = authStorageKey();
    if (authKey) localStorage.removeItem(authKey);
    // a shared computer must not keep the previous org's data
    for (const k of WORKSPACE_KEYS) localStorage.removeItem(k);
    clearSyncMeta();
    forgetProfile();
    window.location.reload();
  };

  if (step === "ready") {
    return (
      <>
        {children}
        <SyncPill state={syncState} detail={syncDetail} onSignOut={signOut}
          email={who?.email ?? ""} role={profile?.role ?? ""} sb={sb}
          guardNote={guardNote} onGuardNoteSeen={() => setGuardNote("")} />
      </>
    );
  }
  const retry = () => { setStep("loading"); void sb.auth.getSession().then(({ data }) => resolve(data.session)); };
  return (
    <div className="authshell">
      <div className="authcard">
        <h1>OpsMatrix</h1>
        {step === "loading" && <p className="pnote">Loading…</p>}
        {step === "error" && (<>
          <p className="warntext">⚠ {err}</p>
          <button className="pbtn primary wide" onClick={retry}>Try again</button>
        </>)}
        {step === "cant-confirm" && (<>
          <h2>No connection</h2>
          <p className="pnote">This device is signed in, but OpsMatrix needs to reach the internet once to confirm
            whose it is. Anything already on this device is safe. Connect, then try again.</p>
          <button className="pbtn primary wide" onClick={retry}>Try again</button>
        </>)}
        {step === "other-org" && (<>
          <h2>This device holds someone else's unsaved work</h2>
          <p className="pnote">Work from a different organization was never uploaded from this device. Sign in with
            that organization's login to save it — or erase it to carry on with this one.</p>
          <button className="pbtn primary wide" onClick={() => { void sb.auth.signOut(); }}>Sign out — I'll use the other login</button>
          <button className="pbtn wide danger" onClick={() => {
            if (!confirm("Erase the unsaved work on this device for good?")) return;
            sweepDevice();
            retry();
          }}>Erase that work and continue</button>
        </>)}
        {step === "signin" && (<>
          {keptWork && <p className="pnote keysaved">✓ The work on this device is safe. Sign in again and it uploads by itself.</p>}
          <SignIn sb={sb} />
          <InstallHelp />
        </>)}
        {step === "mfa-challenge" && <MfaChallenge sb={sb} onDone={() => void sb.auth.getSession().then(({ data }) => resolve(data.session))} />}
        {step === "mfa-enroll" && <MfaEnroll sb={sb} onDone={() => void sb.auth.getSession().then(({ data }) => resolve(data.session))} />}
        {step === "org-setup" && <OrgSetup sb={sb} onDone={() => void sb.auth.getSession().then(({ data }) => resolve(data.session))} />}
      </div>
    </div>
  );
}

// ── sign in — INVITE-ONLY: there is no self-serve account creation ──────────
// OpsMatrix administers every login (accounts are provisioned by OpsMatrix;
// teammates join with credentials or an invite code from their
// administrator). The UI offers sign-in only, and the Supabase project has
// public sign-ups DISABLED (SETUP_PRODUCTION.md §1) — so this is enforced
// server-side, not just hidden here.
function SignIn({ sb }: { sb: SupabaseClient }) {
  const [email, setEmail] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true); setMsg("");
    try {
      const r = await sb.auth.signInWithPassword({ email: email.trim(), password: pw });
      if (r.error) {
        setMsg(/invalid login credentials/i.test(r.error.message)
          ? "That email and password don't match. Check them and try again."
          : r.error.message);
      }
    } finally { setBusy(false); }
  };

  return (
    <>
      <p className="pnote">Sign in with the credentials from your OpsMatrix administrator.</p>
      <label className="pfield">Email
        <input type="email" value={email} autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="pfield">Password
        <input type="password" value={pw} autoComplete="current-password"
          onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void go(); }} />
      </label>
      {msg && <p className="warntext">⚠ {msg}</p>}
      <button className="pbtn primary wide" disabled={busy || !email.trim() || !pw} onClick={() => void go()}>
        Sign in
      </button>
      <p className="pnote">Accounts are set up by OpsMatrix — if you don't have one, ask your administrator.</p>
    </>
  );
}

// ── two-step verification: enter the 6-digit code ───────────────────────────
function MfaChallenge({ sb, onDone }: { sb: SupabaseClient; onDone: () => void }) {
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const verify = async () => {
    setBusy(true); setMsg("");
    try {
      const factors = await sb.auth.mfa.listFactors();
      const totp = factors.data?.totp?.[0];
      if (!totp) { setMsg("No authenticator is set up on this account."); return; }
      const ch = await sb.auth.mfa.challenge({ factorId: totp.id });
      if (ch.error) { setMsg(ch.error.message); return; }
      const ver = await sb.auth.mfa.verify({ factorId: totp.id, challengeId: ch.data.id, code: code.trim() });
      if (ver.error) setMsg("That code didn't match — check the app and try again.");
      else onDone();
    } finally { setBusy(false); }
  };

  return (
    <>
      <h2>Two-step verification</h2>
      <p className="pnote">Enter the 6-digit code from your authenticator app.</p>
      <label className="pfield">Code
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") void verify(); }} autoFocus />
      </label>
      {msg && <p className="warntext">⚠ {msg}</p>}
      <button className="pbtn primary wide" disabled={busy || code.length !== 6} onClick={() => void verify()}>Verify</button>
      <button className="plink" onClick={() => void sb.auth.signOut()}>Sign out</button>
    </>
  );
}

// ── two-step verification: first-time setup (required for directors) ────────
function MfaEnroll({ sb, onDone }: { sb: SupabaseClient; onDone: () => void }) {
  const [qr, setQr] = useState("");
  const [secret, setSecret] = useState("");
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      // clear any half-finished enrollment, then start fresh
      const existing = await sb.auth.mfa.listFactors();
      for (const f of existing.data?.all ?? []) {
        if (f.factor_type === "totp" && f.status === "unverified") {
          await sb.auth.mfa.unenroll({ factorId: f.id });
        }
      }
      const r = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Authenticator app" });
      if (r.error) { setMsg(r.error.message); return; }
      setFactorId(r.data.id);
      setSecret(r.data.totp.secret);
      const QRCode = await import("qrcode");
      setQr(await QRCode.toDataURL(r.data.totp.uri, { margin: 1, width: 180 }));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const verify = async () => {
    setBusy(true); setMsg("");
    try {
      const ch = await sb.auth.mfa.challenge({ factorId });
      if (ch.error) { setMsg(ch.error.message); return; }
      const ver = await sb.auth.mfa.verify({ factorId, challengeId: ch.data.id, code: code.trim() });
      if (ver.error) setMsg("That code didn't match — check the app and try again.");
      else onDone();
    } finally { setBusy(false); }
  };

  return (
    <>
      <h2>Protect this account</h2>
      <p className="pnote">
        As an administrator, your account needs two-step verification. Open any authenticator app
        (Google Authenticator, Microsoft Authenticator, 1Password…), scan this code, then type the
        6 digits it shows.
      </p>
      {qr ? <img className="authqr" src={qr} alt="Scan with your authenticator app" /> : <p className="pnote">Preparing…</p>}
      {secret && <p className="pnote">Can't scan? Enter this key by hand: <code>{secret}</code></p>}
      <label className="pfield">6-digit code
        <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
          onKeyDown={(e) => { if (e.key === "Enter") void verify(); }} />
      </label>
      {msg && <p className="warntext">⚠ {msg}</p>}
      <button className="pbtn primary wide" disabled={busy || code.length !== 6 || !factorId} onClick={() => void verify()}>
        Turn on two-step verification
      </button>
      <button className="plink" onClick={() => void sb.auth.signOut()}>Sign out</button>
    </>
  );
}

// ── first run: create the organization or join with an invite code ──────────
function OrgSetup({ sb, onDone }: { sb: SupabaseClient; onDone: () => void }) {
  const [mode, setMode] = useState<"create" | "join">("create");
  const [orgName, setOrgName] = useState("");
  const [name, setName] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const go = async () => {
    setBusy(true); setMsg("");
    try {
      const r = mode === "create"
        ? await sb.rpc("create_organization", { org_name: orgName.trim(), user_display_name: name.trim() })
        : await sb.rpc("redeem_invite", { invite_code: inviteCode.trim(), user_display_name: name.trim() });
      if (r.error) setMsg(r.error.message);
      else onDone();
    } finally { setBusy(false); }
  };

  return (
    <>
      <h2>{mode === "create" ? "Set up your organization" : "Join your organization"}</h2>
      <label className="pfield">Your name
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Josh Wakely" />
      </label>
      {mode === "create" ? (
        <label className="pfield">Organization name
          <input value={orgName} onChange={(e) => setOrgName(e.target.value)} placeholder="e.g. Demo Medical Center EVS" />
        </label>
      ) : (
        <label className="pfield">Invite code <small>from your administrator</small>
          <input value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} />
        </label>
      )}
      {msg && <p className="warntext">⚠ {msg}</p>}
      <button className="pbtn primary wide"
        disabled={busy || (mode === "create" ? !orgName.trim() : !inviteCode.trim())}
        onClick={() => void go()}>
        {mode === "create" ? "Create organization" : "Join with this code"}
      </button>
      <button className="plink" onClick={() => { setMode(mode === "create" ? "join" : "create"); setMsg(""); }}>
        {mode === "create" ? "Have an invite code instead?" : "Setting up a new organization?"}
      </button>
    </>
  );
}

// ── the little status pill: sync state + sign out, never in the way ─────────
function lastInStep(): string {
  try {
    const at = JSON.parse(localStorage.getItem(SYNC_META_KEY) ?? "null")?.at;
    if (!at) return "";
    const d = new Date(at);
    const today = new Date().toDateString() === d.toDateString();
    return (today ? "today " : d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) + ", ") +
      d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  } catch { return ""; }
}

function SyncPill({ state, detail, email, role, sb, onSignOut, guardNote, onGuardNoteSeen }: {
  state: SyncState; detail: string; email: string; role: string;
  sb: SupabaseClient; onSignOut: () => void;
  guardNote: string; onGuardNoteSeen: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [inviteRole, setInviteRole] = useState<"supervisor" | "staff">("supervisor");
  const [inviteCode, setInviteCode] = useState("");
  const [inviteMsg, setInviteMsg] = useState("");
  const label =
    state === "synced" ? "☁ Saved to your organization" :
    state === "syncing" ? "☁ Saving…" :
    state === "view-only" ? "👁 View-only account" :
    state === "offline" ? "📴 Offline — your work is saved on this device and uploads when you're back online" :
    state === "error" ? "⚠ Sync problem" : "☁";

  const makeInvite = async () => {
    setInviteMsg(""); setInviteCode("");
    const r = await sb.rpc("create_invite", { invite_role: inviteRole });
    if (r.error) setInviteMsg(r.error.message);
    else setInviteCode(String(r.data));
  };
  const waiting = open && state !== "synced" && state !== "view-only" && hasUnsavedWork();
  const last = open ? lastInStep() : "";

  return (
    <div className={"syncpill " + state}>
      {guardNote && (
        <p className="syncpill-note" role="status">
          ↩ {guardNote} <button className="plink" onClick={onGuardNoteSeen}>OK</button>
        </p>
      )}
      <button onClick={() => setOpen(!open)}>{label}</button>
      {open && (
        <div className="syncpill-menu">
          <p>{email}{role ? ` · ${roleName(role) || role}` : ""}</p>
          {state === "error" && detail && <p className="warntext">{detail}</p>}
          {waiting && <p className="warntext">Changes on this device are waiting to upload. Don't sign out until this says “Saved”.</p>}
          {last && <p>Last in step with your organization: {last}</p>}
          {role === "director" && (
            <div className="invitebox">
              <b>Invite a teammate</b>
              <div className="prow">
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as "supervisor" | "staff")}>
                  <option value="supervisor">Scheduler</option>
                  <option value="staff">View only</option>
                </select>
                <button className="pbtn small primary" onClick={() => void makeInvite()}>Create code</button>
              </div>
              <p className="pnote">{inviteRole === "supervisor"
                ? "Scheduler: rooms and schedules. No Scope, no Admin Settings, no importing, no deleting."
                : "View only: can look, can't change anything."}</p>
              {inviteCode && (
                <p className="pnote keysaved">
                  Code: <code>{inviteCode}</code>{" "}
                  <button className="plink" onClick={() => void navigator.clipboard?.writeText(inviteCode)}>copy</button>
                  <br />Give it to your teammate with their sign-in credentials — it works once and expires in 7 days.
                </p>
              )}
              {inviteMsg && <p className="warntext">⚠ {inviteMsg}</p>}
            </div>
          )}
          <OfflineReady />
          <InstallHelp compact />
          <button className="pbtn small" onClick={onSignOut}>Sign out</button>
        </div>
      )}
    </div>
  );
}
