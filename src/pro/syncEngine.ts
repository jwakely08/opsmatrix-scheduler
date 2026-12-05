// The workspace sync engine — mirrors this device's localStorage workspace
// (src/pro/workspaceStore.ts) to the organization's `workspaces` rows in
// Supabase, guarded by the org's state_rev (optimistic concurrency, the
// bump_state_rev RPC from migration 0001).
//
// DESIGN: localStorage stays the working copy — every screen keeps reading
// and writing it exactly as before, so nothing about the app's behavior
// changes. The engine is a mirror that runs beside the app: pull-and-decide
// on start, then push whenever the local fingerprint changes (ticked every
// TICK_MS and on tab-hide).
//
// TWO DEVICES EDITING AT ONCE (Josh, 2026-12-05 — he and a partner, a tablet
// each): when another device saved since this one last synced AND this device
// has its own unsaved edits, nobody is asked to pick a side any more (either
// answer threw one person's work away). The server's copy is taken in and
// COMBINED with this device's, room by room and field by field
// (workspaceMerge.ts), against the copy both last agreed on (syncBase.ts);
// the result is saved back with push_workspace (migration 0006), which
// refuses — writing nothing — when yet another save got in first. A page that
// can show new data without restarting (the hub) is told through onApplied;
// any other page reloads, as before.
//
// The decision logic is a pure function (decideSync) so the truth table is
// unit-tested without a server; syncEngine.test.ts also runs two whole
// devices against a pretend server.
import type { SupabaseClient } from "@supabase/supabase-js";
import { reloadWhenSaved } from "./reloadWhenSaved";
import {
  WORKSPACE_KEYS, collectWorkspace, snapshotFingerprint, storeHash
} from "./workspaceStore";
import { mergeStore } from "./workspaceMerge";
import { deviceBase, type BaseStore } from "./syncBase";

export const SYNC_META_KEY = "opsmatrix_sync_meta";
/** one-shot marker: a sign-out happened; the sign-in screen must sweep the
 *  workspace off this device (classic's autosave can race direct clearing) */
export const SIGNOUT_PENDING_KEY = "opsmatrix_signout_pending";
const TICK_MS = 8_000;
/** after another device got its save in first: come back this soon to combine and try again */
const RETRY_MS = 1_200;

export interface SyncMeta {
  rev: number;                     // org state_rev this device last synced at
  fingerprint: string;             // workspace fingerprint at that moment
  hashes: Record<string, string>;  // per-store hash at that moment (delta pushes)
}

export type SyncDecision =
  | "in-sync"        // nothing to do
  | "push"           // local changed, server unchanged → upload
  | "apply-server"   // server changed, local didn't → download
  | "conflict"       // both changed → ask the user
  | "first-pull"     // new device, org already has data → download
  | "first-push";    // new device, org empty → upload

/** The whole sync brain, as a pure truth table. */
export function decideSync(input: {
  meta: SyncMeta | null;
  serverRev: number;
  serverHasData: boolean;
  localFingerprint: string;
}): SyncDecision {
  const { meta, serverRev, serverHasData, localFingerprint } = input;
  if (!meta) return serverHasData ? "first-pull" : "first-push";
  const localChanged = localFingerprint !== meta.fingerprint;
  const serverChanged = serverRev !== meta.rev;
  if (!localChanged && !serverChanged) return "in-sync";
  if (localChanged && !serverChanged) return "push";
  if (!localChanged && serverChanged) return "apply-server";
  return "conflict";
}

/** which stores need uploading, given the last-synced hashes */
export function changedStores(
  stores: Record<string, string>,
  lastHashes: Record<string, string>
): string[] {
  return Object.keys(stores).filter((k) => storeHash(stores[k]) !== lastHashes[k]);
}

export function clearSyncMeta() {
  localStorage.removeItem(SYNC_META_KEY);
  try { void deviceBase().clear(); } catch { /* no IndexedDB here */ }
}

export { WORKSPACE_APPLIED_EVENT, LIVE_STORES } from "./syncEvents";

export type SyncState = "idle" | "syncing" | "synced" | "offline" | "view-only" | "error";

export interface SyncEngineOptions {
  sb: SupabaseClient;
  orgId: string;
  userId: string;
  role: string; // 'director' | 'supervisor' | 'staff' — staff never push (view-only)
  /** no longer asked: both sides' changes are combined (workspaceMerge.ts) */
  onConflict?: () => Promise<"server" | "local">;
  onState?: (state: SyncState, detail?: string) => void;
  /**
   * Another device's changes were just written into this device's workspace (the stores named).
   * Return true when the page has shown them itself; anything else reloads the page so it reads
   * them fresh. Called in the same breath as the write — nothing the page does can slip between.
   */
  onApplied?: (keys: string[]) => boolean | void;
  /** where the last-agreed copy of each store is kept (this device's IndexedDB by default) */
  base?: BaseStore;
  /** the workspace's storage (this page's localStorage by default) */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** how often to look (default 8 s) */
  tickMs?: number;
}

/**
 * Background sync for pages WITHOUT the AuthGate shell (classic.html): if the
 * build is cloud-configured AND a fully-verified session already exists (the
 * hub is where people sign in — same origin, shared session), mirror this
 * page's workspace too. Signed out, MFA incomplete, or local build → no-op,
 * and the page behaves exactly as it always has.
 */
export async function startBackgroundSync(deps: {
  cloud: () => SupabaseClient | null;
  onState?: (state: SyncState, detail?: string) => void;
}): Promise<SyncEngine | null> {
  const sb = deps.cloud();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  if (!data.session) return null;
  const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (!aal.error && aal.data.nextLevel === "aal2" && aal.data.currentLevel !== "aal2") {
    return null; // finish two-step verification in the hub first
  }
  const prof = await sb.from("profiles").select("organization_id, role")
    .eq("user_id", data.session.user.id).maybeSingle();
  if (prof.error || !prof.data) return null;
  const engine = new SyncEngine({
    sb,
    orgId: prof.data.organization_id,
    userId: data.session.user.id,
    role: String(prof.data.role),
    onState: deps.onState
  });
  await engine.start();
  return engine;
}

/** the API key inside opsmatrix_v7 never leaves the device — and never leaves it when a merged copy comes in */
function keepDeviceKey(currentRaw: string | null, incoming: string): string {
  try {
    const key = currentRaw ? JSON.parse(currentRaw)?.settings?.maxApiKey : undefined;
    if (!key) return incoming;
    const v7 = JSON.parse(incoming);
    if (!v7 || typeof v7 !== "object") return incoming;
    v7.settings = { ...(v7.settings ?? {}), maxApiKey: key };
    return JSON.stringify(v7);
  } catch { return incoming; }
}

/** push_workspace isn't in this database yet (migration 0006 not run) */
function rpcMissing(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = String(err.message ?? "");
  return err.code === "PGRST202" || err.code === "42883" ||
    (/push_workspace/.test(msg) && /(not find|does not exist|schema cache)/i.test(msg));
}

export class SyncEngine {
  private timer: number | null = null;
  private retry: number | null = null;
  private running = false;
  private stopped = false;
  private baseSeeded = false;
  private opts: SyncEngineOptions;
  private base: BaseStore;
  private store: Pick<Storage, "getItem" | "setItem" | "removeItem">;

  constructor(opts: SyncEngineOptions) {
    this.opts = opts;
    this.base = opts.base ?? deviceBase();
    this.store = opts.storage ?? localStorage;
  }

  /** initial reconcile, then background ticks; resolves after the first sync */
  async start(): Promise<void> {
    await this.tick();
    if (this.stopped) return;
    this.timer = window.setInterval(() => { void this.tick(); }, this.opts.tickMs ?? TICK_MS);
    document.addEventListener("visibilitychange", this.onHide);
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    if (this.retry !== null) window.clearTimeout(this.retry);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onHide);
  }

  private onHide = () => {
    if (document.visibilityState === "hidden") void this.tick();
  };

  /** push-now (used before sign-out) */
  async flush(): Promise<void> { await this.tick(); }

  /** one look at the server, now (tests drive the engine with this) */
  async syncNow(): Promise<void> { await this.tick(); }

  private setState(s: SyncState, detail?: string) { this.opts.onState?.(s, detail); }

  private collect() { return collectWorkspace((k) => this.store.getItem(k)); }
  private loadMeta(): SyncMeta | null {
    try {
      const m = JSON.parse(this.store.getItem(SYNC_META_KEY) ?? "null");
      return m && typeof m.rev === "number" && typeof m.fingerprint === "string"
        ? { rev: m.rev, fingerprint: m.fingerprint, hashes: m.hashes ?? {} }
        : null;
    } catch { return null; }
  }
  private saveMeta(meta: SyncMeta) { this.store.setItem(SYNC_META_KEY, JSON.stringify(meta)); }

  /** another device got in first, or this device was edited mid-sync: look again shortly */
  private soon() {
    if (this.stopped || this.retry !== null || typeof window === "undefined") return;
    this.retry = window.setTimeout(() => { this.retry = null; void this.tick(); }, RETRY_MS);
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      const sb = this.opts.sb;
      let local = this.collect();
      let localFp = snapshotFingerprint(local.stores);
      let meta = this.loadMeta();

      const org = await sb.from("organizations").select("state_rev").eq("id", this.opts.orgId).single();
      if (org.error) { this.setState("offline", org.error.message); return; }
      const serverRev = Number(org.data.state_rev) || 0;

      // cheap existence probe — full rows are fetched only when applying
      const probe = await sb.from("workspaces").select("key").limit(1);
      if (probe.error) { this.setState("offline", probe.error.message); return; }
      const serverHasData = (probe.data ?? []).length > 0;

      const decision = decideSync({ meta, serverRev, serverHasData, localFingerprint: localFp });
      // a tablet that synced with the older app has no last-agreed copy yet: while it holds
      // exactly what it last synced, that IS the copy — keep it before anything changes
      if (meta && localFp === meta.fingerprint && !this.baseSeeded) {
        for (const k of Object.keys(local.stores)) {
          if (meta.hashes[k] === storeHash(local.stores[k]) && (await this.base.get(k)) === null) await this.base.set(k, local.stores[k]);
        }
        this.baseSeeded = true;
      }
      if (decision === "in-sync") { this.setState("synced"); return; }

      if (decision === "apply-server" || decision === "first-pull" || decision === "conflict") {
        // the server moved on (or this device is new to the organization): take its copy in —
        // combined with this device's own unsaved changes when it has some
        this.setState("syncing", "downloading");
        const took = await this.absorb(local.stores, serverRev, decision === "conflict");
        if (!took) { this.soon(); return; }
        local = this.collect();
        localFp = snapshotFingerprint(local.stores);
        meta = this.loadMeta();
        if (meta && localFp === meta.fingerprint) { this.setState("synced"); return; }
        // this device still holds changes the server doesn't: save them, below
      }

      if (this.opts.role === "staff") {
        // the server would reject the write anyway — say it honestly instead
        this.setState("view-only");
        return;
      }
      this.setState("syncing", "uploading");
      await this.push(local.stores, localFp, meta, serverRev);
    } catch (e) {
      this.setState("error", String((e as Error)?.message ?? e));
    } finally {
      this.running = false;
    }
  }

  /**
   * Take the server's copy into this device. With `combine`, a store this device also changed is
   * merged with the server's against the last-agreed copy; otherwise the server's replaces it.
   * False = something moved while it was being fetched; nothing was written, try again.
   */
  private async absorb(localStores: Record<string, string>, serverRev: number, combine: boolean): Promise<boolean> {
    const sb = this.opts.sb;
    const rows = await sb.from("workspaces").select("key, content");
    if (rows.error) throw new Error(rows.error.message);
    // the rows must be the ones serverRev describes
    const again = await sb.from("organizations").select("state_rev").eq("id", this.opts.orgId).single();
    if (again.error) throw new Error(again.error.message);
    if ((Number(again.data.state_rev) || 0) !== serverRev) return false;

    const server: Record<string, string> = {};
    for (const row of rows.data ?? []) {
      if ((WORKSPACE_KEYS as readonly string[]).includes(row.key)) server[row.key] = String(row.content);
    }
    const next: Record<string, string | null> = {};
    for (const key of WORKSPACE_KEYS) {
      const l = localStores[key] ?? null;
      const s = server[key] ?? null;
      if (s === null) { next[key] = l; continue; }           // the server has no such store: this device's stays
      next[key] = combine ? mergeStore(await this.base.get(key), l, s) : s;
    }

    // ── from here to the end of the writes nothing waits: no edit can land in between ──
    const now = this.collect().stores;
    if (snapshotFingerprint(now) !== snapshotFingerprint(localStores)) return false; // edited while fetching
    const written: string[] = [];
    for (const key of WORKSPACE_KEYS) {
      const want = next[key];
      if (want === (localStores[key] ?? null)) continue;
      if (want === null) this.store.removeItem(key);
      else this.store.setItem(key, key === "opsmatrix_v7" ? keepDeviceKey(this.store.getItem(key), want) : want);
      written.push(key);
    }
    // this device now holds everything the server had at serverRev (plus its own unsaved changes,
    // which the fingerprint below — the SERVER's — leaves showing as "still to save")
    const hashes: Record<string, string> = {};
    for (const k of Object.keys(server)) hashes[k] = storeHash(server[k]);
    this.saveMeta({ rev: serverRev, fingerprint: snapshotFingerprint(server), hashes });
    if (written.length) {
      // the page shows the new data itself, or is reloaded to read it fresh
      let shown: boolean | void = false;
      try { shown = this.opts.onApplied?.(written); } catch { shown = false; }
      if (shown !== true) reloadWhenSaved();
    }
    // ── the base follows LAST: an older base than the device's data only ever merges cautiously;
    // a newer one would make the server's changes look like this device's deletions ──
    for (const k of Object.keys(server)) await this.base.set(k, server[k]);
    return true;
  }

  private async push(
    stores: Record<string, string>,
    localFp: string,
    meta: SyncMeta | null,
    serverRev: number
  ): Promise<void> {
    const sb = this.opts.sb;
    const dirty = changedStores(stores, meta?.hashes ?? {});
    if (dirty.length === 0) {
      // fingerprint moved only because a store vanished locally (rare) —
      // re-baseline the meta without touching the server
      const hashes: Record<string, string> = {};
      for (const k of Object.keys(stores)) hashes[k] = storeHash(stores[k]);
      this.saveMeta({ rev: serverRev, fingerprint: localFp, hashes });
      this.setState("synced");
      return;
    }
    // one step on the server: checked against serverRev FIRST, written only if nobody saved since
    const sending: Record<string, string> = {};
    for (const k of dirty) sending[k] = stores[k];
    let newRev: number;
    const pushed = await sb.rpc("push_workspace", { expected_rev: serverRev, stores: sending });
    if (pushed.error && rpcMissing(pushed.error)) {
      // migration 0006 hasn't been run on this database: the old two steps (safe for one device
      // at a time; two saving in the same second can overwrite each other)
      const rows = dirty.map((key) => ({
        organization_id: this.opts.orgId,
        key,
        content: stores[key],
        updated_at: new Date().toISOString(),
        updated_by: this.opts.userId
      }));
      const up = await sb.from("workspaces").upsert(rows);
      if (up.error) throw new Error(up.error.message);
      const bump = await sb.rpc("bump_state_rev", { expected_rev: serverRev });
      if (bump.error) throw new Error(bump.error.message);
      newRev = Number(bump.data);
    } else if (pushed.error) {
      throw new Error(pushed.error.message);
    } else {
      newRev = Number(pushed.data);
    }
    if (newRev === -1) {
      // another device saved between our look and our save — nothing of ours was written;
      // the next look takes theirs in, combines, and saves again
      this.setState("syncing", "combining with another device's changes");
      this.soon();
      return;
    }
    const hashes = { ...(meta?.hashes ?? {}) };
    for (const k of dirty) hashes[k] = storeHash(stores[k]);
    this.saveMeta({ rev: newRev, fingerprint: localFp, hashes });
    for (const k of dirty) await this.base.set(k, stores[k]);
    await sb.from("audit_log").insert({
      organization_id: this.opts.orgId,
      user_id: this.opts.userId,
      action: "workspace_push",
      detail: { stores: dirty, rev: newRev }
    });
    this.setState("synced");
  }
}
