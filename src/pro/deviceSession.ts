// IS THIS DEVICE SIGNED IN — WHEN THE SERVER CAN'T BE ASKED? (Josh, 2026-12-07: "I want the ability
// to work offline without losing information, and then upload when it goes back online — there may
// be periods where I work offline for a long time.")
//
// A sign-in lasts about an hour before it has to be renewed with the server. Offline it can't be
// renewed, and the sign-in library then answers "no session" — which the app used to read as
// "signed out", and a signed-out device is swept clean. Opening the app in a basement after lunch
// would have erased the morning's work. So the question is answered here, from the device itself:
//
//   • storedSession()   — the sign-in this device is holding, renewable or not. It is only removed
//                         by a real sign-out or by the server refusing it.
//   • the kept profile  — whose device this is: the organization and the role, written every time
//                         the server confirms them, removed at sign-out. Offline, this stands in.
//   • hasUnsavedWork()  — does this device hold changes the organization hasn't received? Then
//                         nothing may erase them except the person signing out on purpose.
//
// No sign-in library here (cloudConfig only), so every page can afford to import it.
import { supabaseUrl, cloudConfigured } from "./cloudConfig";
import { collectWorkspace, snapshotFingerprint } from "./workspaceStore";

export const PROFILE_KEY = "opsmatrix_cloud_profile";
const SYNC_META = "opsmatrix_sync_meta"; // syncEngine.SYNC_META_KEY (kept apart: no library import here)

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface KeptProfile {
  userId: string;
  organization_id: string;
  role: string;
  display_name: string;
}

export interface StoredSession {
  userId: string;
  email: string;
  /** "aal2" once two-step verification was passed on this sign-in */
  aal: string;
}

/** where the sign-in library keeps the session on this device */
export function sessionStorageKey(url: string | undefined = supabaseUrl): string | null {
  try { return url ? "sb-" + new URL(url).hostname.split(".")[0] + "-auth-token" : null; }
  catch { return null; }
}

function claims(token: string): Record<string, unknown> {
  try {
    const part = token.split(".")[1] ?? "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))) ?? {};
  } catch { return {}; }
}

/** the sign-in this device is holding (expired or not), or null when there is none */
export function storedSession(store: Store = localStorage, key: string | null = sessionStorageKey()): StoredSession | null {
  if (!key) return null;
  try {
    const s = JSON.parse(store.getItem(key) ?? "null");
    if (!s || typeof s !== "object" || !s.refresh_token || !s.user?.id) return null;
    return {
      userId: String(s.user.id),
      email: String(s.user.email ?? ""),
      aal: String(claims(String(s.access_token ?? "")).aal ?? "")
    };
  } catch { return null; }
}

export function keepProfile(p: KeptProfile, store: Store = localStorage): void {
  try { store.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* storage full — the next sign-in writes it */ }
}

export function keptProfile(store: Store = localStorage): KeptProfile | null {
  try {
    const p = JSON.parse(store.getItem(PROFILE_KEY) ?? "null");
    return p && p.userId && p.organization_id && p.role
      ? { userId: String(p.userId), organization_id: String(p.organization_id), role: String(p.role), display_name: String(p.display_name ?? "") }
      : null;
  } catch { return null; }
}

export function forgetProfile(store: Store = localStorage): void {
  try { store.removeItem(PROFILE_KEY); } catch { /* nothing to forget */ }
}

/**
 * Who this device belongs to when the server can't be reached: the stored sign-in AND the kept
 * profile, for the same person. An administrator's device also needs its two-step verification to
 * have been passed on this sign-in — being offline never skips that step.
 */
export function offlineIdentity(store: Store = localStorage, key: string | null = sessionStorageKey()): (KeptProfile & { email: string }) | null {
  const s = storedSession(store, key);
  const p = keptProfile(store);
  if (!s || !p || s.userId !== p.userId) return null;
  if (p.role === "director" && s.aal !== "aal2") return null;
  return { ...p, email: s.email };
}

/** does this device hold changes the organization hasn't received yet? */
export function hasUnsavedWork(store: Store = localStorage): boolean {
  try {
    const stores = collectWorkspace((k) => store.getItem(k)).stores;
    if (Object.keys(stores).length === 0) return false;
    const meta = JSON.parse(store.getItem(SYNC_META) ?? "null");
    if (!meta || typeof meta.fingerprint !== "string") return true; // never uploaded at all
    return snapshotFingerprint(stores) !== meta.fingerprint;
  } catch { return true; } // can't tell — treat it as unsaved, never as disposable
}

/** a failure that is the connection's fault, not the account's */
export function looksOffline(message: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return /failed to fetch|networkerror|load failed|network request failed|fetch failed|timed? ?out|aborted/i.test(String(message ?? ""));
}

/** the answer, or `fallback` when it takes longer than `ms` (a weak signal must not hang the app) */
export function within<T>(p: PromiseLike<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((done) => {
    const t = setTimeout(() => done(fallback), ms);
    Promise.resolve(p).then((v) => { clearTimeout(t); done(v); }, () => { clearTimeout(t); done(fallback); });
  });
}

export { cloudConfigured };
