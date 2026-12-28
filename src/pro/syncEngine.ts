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
import { guardMainStore, isGuarded, mayPush } from "./roleGuard";
import { offlineIdentity, keepProfile } from "./deviceSession";
import { ALLOW_SHRINK_KEY, lostMostOfIt, mainCounts, type MainCounts } from "./emptyGuard";

/**
 * The connection just came back. The sign-in library, after a renewal fails (no connection), will
 * not try the same renewal again for a minute — so a tablet back in signal would sit "offline" with
 * its work unsent for up to a minute more. Forget that wait: the very next request renews. Reaches
 * into the library's own bookkeeping, so it is strictly best-effort — if a future version renames
 * the field this does nothing and the upload simply starts within the minute, as before.
 */
export function renewSignInNow(sb: SupabaseClient): void {
  try {
    const auth = sb.auth as unknown as { lastRefreshFailure?: unknown };
    if (auth && "lastRefreshFailure" in auth) auth.lastRefreshFailure = null;
  } catch { /* the library's own timing applies */ }
}

const MAIN_STORE = "opsmatrix_v7";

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
  at?: string;                     // when this device last took in or sent a copy (shown to the person)
  /** when this device last held EXACTLY the server's copy, nothing unsent — by its own clock.
   *  Without a last-agreed copy to merge against, a record stamped before this is the server's to
   *  decide (workspaceMerge.ts). */
  cleanAt?: string;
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
  // 'director' (admin) | 'supervisor' (scheduler — held to roleGuard.ts) | 'staff' (view-only, never pushes)
  role: string;
  /** a scheduler's device had something put back (a deleted room, a setting) — say so, in plain words */
  onGuard?: (fixed: string[]) => void;
  /** this device held a copy that had lost most of its rooms or schedules: it was NOT sent, and the
   *  organization's copy was put back on the device (emptyGuard.ts) */
  onRefused?: (before: MainCounts, after: MainCounts) => void;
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
  // The device's own word first (deviceSession.ts): who it belongs to, as the hub's sign-in last
  // confirmed it. Offline there is nobody else to ask — and the engine must still be running, so
  // that the work done on this page uploads by itself when the connection returns.
  let who: { userId: string; organization_id: string; role: string } | null = offlineIdentity();
  if (!who) {
    const { data } = await sb.auth.getSession();
    if (!data.session) return null;
    const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (!aal.error && aal.data.nextLevel === "aal2" && aal.data.currentLevel !== "aal2") {
      return null; // finish two-step verification in the hub first
    }
    const prof = await sb.from("profiles").select("organization_id, role")
      .eq("user_id", data.session.user.id).maybeSingle();
    if (prof.error || !prof.data) return null;
    who = { userId: data.session.user.id, organization_id: String(prof.data.organization_id), role: String(prof.data.role) };
    // fully confirmed by the server: remembered on the device, and told to the page (its menus
    // follow the role — accountRole.ts)
    keepProfile({ ...who, display_name: "" });
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("opsmatrix:role"));
  }
  const engine = new SyncEngine({
    sb,
    orgId: who.organization_id,
    userId: who.userId,
    role: who.role,
    onState: deps.onState
  });
  // not waited for: with no connection the first look can take a long time to give up
  void engine.start();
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
    // the connection is back (Josh, 2026-12-07: long stretches offline): don't wait for the next look
    window.addEventListener("online", this.onOnline);
    window.addEventListener("offline", this.onOffline);
  }

  stop() {
    this.stopped = true;
    if (this.timer !== null) window.clearInterval(this.timer);
    if (this.retry !== null) window.clearTimeout(this.retry);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", this.onHide);
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.onOnline);
      window.removeEventListener("offline", this.onOffline);
    }
  }

  private onHide = () => {
    if (document.visibilityState === "hidden") void this.tick();
  };

  private onOnline = () => { renewSignInNow(this.opts.sb); void this.tick(); };
  /** say so at once — the next look at the server can take half a minute to give up */
  private onOffline = () => { this.setState("offline"); };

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
        ? {
            rev: m.rev, fingerprint: m.fingerprint, hashes: m.hashes ?? {},
            at: typeof m.at === "string" ? m.at : undefined,
            cleanAt: typeof m.cleanAt === "string" ? m.cleanAt : undefined
          }
        : null;
    } catch { return null; }
  }
  /** `clean`: this device holds exactly the server's copy at this moment — nothing of its own unsent */
  private saveMeta(meta: SyncMeta, clean: boolean) {
    const now = new Date().toISOString();
    const cleanAt = clean ? now : meta.cleanAt ?? this.loadMeta()?.cleanAt;
    this.store.setItem(SYNC_META_KEY, JSON.stringify({ ...meta, at: now, ...(cleanAt ? { cleanAt } : {}) }));
  }

  // ── THE LAST-AGREED COPIES (syncBase.ts) ──
  // Each is kept under the store's name and its own hash, and asked for by the hash the sync
  // bookkeeping holds. A copy written just before the device was cut off can therefore never be
  // taken for the one the bookkeeping describes, and a missing one is known to be missing — the
  // merge is then told it has no base, instead of being handed the wrong one (2026-12-17: an older
  // copy merged as if it were the agreed one puts old schedules back over new ones).
  private async baseFor(key: string, hash: string | undefined): Promise<string | null> {
    if (!hash) return null;
    try {
      const exact = await this.base.get(key + "#" + hash);
      if (exact !== null && storeHash(exact) === hash) return exact;
      const old = await this.base.get(key); // kept by the app before 2026-12-17, under the name alone
      return old !== null && storeHash(old) === hash ? old : null;
    } catch { return null; }
  }
  private async keepBase(key: string, content: string): Promise<void> {
    try { await this.base.set(key + "#" + storeHash(content), content); } catch { /* merged without one */ }
  }
  /** let go of every copy the bookkeeping no longer points at */
  private async pruneBase(hashes: Record<string, string>): Promise<void> {
    try {
      const names = await this.base.keys();
      const held = new Set(names);
      for (const name of names) {
        const cut = name.lastIndexOf("#");
        if (cut < 0) { if (hashes[name] && held.has(name + "#" + hashes[name])) await this.base.set(name, null); continue; }
        if (hashes[name.slice(0, cut)] !== name.slice(cut + 1)) await this.base.set(name, null);
      }
    } catch { /* tidied next time */ }
  }

  /**
   * A scheduler's device: put back anything in the main store this login may not change (a deleted
   * room, the shifts, a setting — roleGuard.ts), on the device itself, before anything is sent.
   * Only against a last-agreed copy that is known to be the server's at the rev this device holds.
   * True = the device's copy was corrected.
   */
  private async guard(stores: Record<string, string>, meta: SyncMeta | null): Promise<boolean> {
    if (!isGuarded(this.opts.role) || !meta) return false;
    const cur = stores[MAIN_STORE];
    if (cur === undefined) return false;
    const base = await this.baseFor(MAIN_STORE, meta.hashes[MAIN_STORE]);
    if (base === null) return false;
    const g = guardMainStore(cur, base);
    if (g.content === cur) return false;
    // ── nothing waits from here: no edit can land between the check and the write ──
    if (this.collect().stores[MAIN_STORE] !== cur) return false; // edited meanwhile — next look
    this.store.setItem(MAIN_STORE, keepDeviceKey(this.store.getItem(MAIN_STORE), g.content));
    try { this.opts.onGuard?.(g.fixed); } catch { /* telling is a courtesy */ }
    let shown: boolean | void = false;
    try { shown = this.opts.onApplied?.([MAIN_STORE]); } catch { shown = false; }
    if (shown !== true) reloadWhenSaved();
    return true;
  }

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

      // While this device holds exactly what it last synced, that IS the last-agreed copy: make
      // sure it is kept before anything changes. No connection is needed for this, and it heals a
      // copy the device lost (a tablet that synced with an older app, storage the tablet cleared).
      if (meta && localFp === meta.fingerprint) {
        const kept = new Set(await this.base.keys().catch(() => [] as string[]));
        for (const k of Object.keys(local.stores)) {
          const hash = storeHash(local.stores[k]);
          if (meta.hashes[k] !== hash || !mayPush(this.opts.role, k) || kept.has(k + "#" + hash)) continue;
          await this.keepBase(k, local.stores[k]);
        }
      }

      if (await this.guard(local.stores, meta)) {
        local = this.collect();
        localFp = snapshotFingerprint(local.stores);
      }

      // no connection: say so NOW (the question below can take half a minute to give up while the
      // sign-in is also due for renewal). It is still asked — a device can be wrong about being
      // offline, and must never be stuck not syncing because of it.
      if (typeof navigator !== "undefined" && navigator.onLine === false) this.setState("offline");

      const org = await sb.from("organizations").select("state_rev").eq("id", this.opts.orgId).single();
      if (org.error) { this.setState("offline", org.error.message); return; }
      const serverRev = Number(org.data.state_rev) || 0;

      // cheap existence probe — full rows are fetched only when applying
      const probe = await sb.from("workspaces").select("key").limit(1);
      if (probe.error) { this.setState("offline", probe.error.message); return; }
      const serverHasData = (probe.data ?? []).length > 0;

      const decision = decideSync({ meta, serverRev, serverHasData, localFingerprint: localFp });
      if (decision === "in-sync") {
        // nothing unsent, nothing new: this is a moment the device holds exactly the server's copy
        if (meta && !meta.cleanAt) this.saveMeta(meta, true);
        this.setState("synced");
        return;
      }

      if (decision === "apply-server" || decision === "first-pull" || decision === "conflict") {
        // the server moved on (or this device is new to the organization): take its copy in —
        // combined with this device's own unsaved changes when it has some
        this.setState("syncing", "downloading");
        const took = await this.absorb(local.stores, serverRev, decision === "conflict", meta);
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
  private async absorb(localStores: Record<string, string>, serverRev: number, combine: boolean, meta: SyncMeta | null): Promise<boolean> {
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
      // a store this login may not change is the organization's, whatever this device holds
      if (!combine || !mayPush(this.opts.role, key)) { next[key] = s; continue; }
      const agreed = meta?.hashes[key];
      // this device has not touched this store since the two last agreed: the organization's, as it is
      if (l !== null && agreed !== undefined && storeHash(l) === agreed) { next[key] = s; continue; }
      next[key] = mergeStore(await this.baseFor(key, agreed), l, s, { main: key === MAIN_STORE, since: meta?.cleanAt ?? meta?.at });
    }
    // The server's copies are kept as last-agreed copies FIRST, each under its own hash: until the
    // bookkeeping below names them they are only spare, and if the device is cut off anywhere from
    // here on, the copy the bookkeeping names is still there.
    const kept = new Set(await this.base.keys().catch(() => [] as string[]));
    for (const k of Object.keys(server)) if (!kept.has(k + "#" + storeHash(server[k]))) await this.keepBase(k, server[k]);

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
    // "clean": nothing of this device's own is left unsent (a store this login never sends does not count)
    const held = this.collect().stores;
    const clean = WORKSPACE_KEYS.every((k) => !mayPush(this.opts.role, k) ||
      (held[k] === undefined ? server[k] === undefined : server[k] !== undefined && storeHash(held[k]) === hashes[k]));
    this.saveMeta({ rev: serverRev, fingerprint: snapshotFingerprint(server), hashes, cleanAt: meta?.cleanAt }, clean);
    if (written.length) {
      // the page shows the new data itself, or is reloaded to read it fresh
      let shown: boolean | void = false;
      try { shown = this.opts.onApplied?.(written); } catch { shown = false; }
      if (shown !== true) reloadWhenSaved();
    }
    await this.pruneBase(hashes);
    return true;
  }

  private async push(
    stores: Record<string, string>,
    localFp: string,
    meta: SyncMeta | null,
    serverRev: number
  ): Promise<void> {
    const sb = this.opts.sb;
    // a scheduler's device never sends Scope, the floor plans… (roleGuard.ts): whatever it holds
    // there stays on the device, and is replaced the next time the organization's copy changes
    const dirty = changedStores(stores, meta?.hashes ?? {}).filter((k) => mayPush(this.opts.role, k));
    // THE LAST LOCK (emptyGuard.ts, 2026-12-28): a main store that has lost most of the
    // organization's rooms or schedules is never sent — whatever emptied this device, the
    // organization's copy is put back on it instead. (A missing main store counts as empty.)
    const mainGone = stores[MAIN_STORE] === undefined && meta?.hashes[MAIN_STORE] !== undefined && mayPush(this.opts.role, MAIN_STORE);
    if ((dirty.includes(MAIN_STORE) || mainGone) && !this.shrinkAllowed()) {
      const before = await this.organizationsMain(meta);
      if (lostMostOfIt(before, stores[MAIN_STORE] ?? null)) {
        await this.refuseEmptied(stores, serverRev, meta, before);
        return;
      }
    }
    if (dirty.length === 0) {
      // nothing this device may send (or a store vanished locally — rare):
      // re-baseline the meta without touching the server
      const hashes: Record<string, string> = {};
      for (const k of Object.keys(stores)) hashes[k] = storeHash(stores[k]);
      this.saveMeta({ rev: serverRev, fingerprint: localFp, hashes, cleanAt: meta?.cleanAt }, true);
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
    for (const k of Object.keys(stores)) {
      if (dirty.includes(k) || !mayPush(this.opts.role, k)) hashes[k] = storeHash(stores[k]);
    }
    // what was sent is the new last-agreed copy — kept before the bookkeeping names it
    for (const k of dirty) await this.keepBase(k, stores[k]);
    this.saveMeta({ rev: newRev, fingerprint: localFp, hashes, cleanAt: meta?.cleanAt }, true);
    await this.pruneBase(hashes);
    // a restore's one-time leave to send a much smaller workspace is used up
    if (dirty.includes(MAIN_STORE)) { try { this.store.removeItem(ALLOW_SHRINK_KEY); } catch { /* asked again next time */ } }
    await sb.from("audit_log").insert({
      organization_id: this.opts.orgId,
      user_id: this.opts.userId,
      action: "workspace_push",
      detail: { stores: dirty, rev: newRev }
    });
    this.setState("synced");
  }

  private shrinkAllowed(): boolean {
    try { return this.store.getItem(ALLOW_SHRINK_KEY) !== null; } catch { return false; }
  }

  /** the organization's main store as it stands: the last-agreed copy when this device has it, else asked for */
  private async organizationsMain(meta: SyncMeta | null): Promise<string | null> {
    const kept = await this.baseFor(MAIN_STORE, meta?.hashes[MAIN_STORE]);
    if (kept !== null) return kept;
    const rows = await this.opts.sb.from("workspaces").select("key, content");
    if (rows.error) throw new Error(rows.error.message);
    const row = (rows.data ?? []).find((r: { key: string }) => r.key === MAIN_STORE);
    return row ? String((row as { content: unknown }).content) : null;
  }

  /** not sent: say so in the organization's log, and put the organization's copy back on this device */
  private async refuseEmptied(stores: Record<string, string>, serverRev: number, meta: SyncMeta | null, before: string | null): Promise<void> {
    const was = mainCounts(before) ?? { rooms: 0, schedules: 0 };
    const now = mainCounts(stores[MAIN_STORE] ?? null) ?? { rooms: 0, schedules: 0 };
    try {
      await this.opts.sb.from("audit_log").insert({
        organization_id: this.opts.orgId,
        user_id: this.opts.userId,
        action: "push_refused",
        detail: { store: MAIN_STORE, rev: serverRev, organization: was, device: now }
      });
    } catch { /* the log is a courtesy; the refusal is not */ }
    this.setState("syncing", "downloading");
    const took = await this.absorb(stores, serverRev, false, meta);
    if (!took) { this.soon(); return; }
    try { this.opts.onRefused?.(was, now); } catch { /* telling is a courtesy */ }
    this.setState("synced");
  }
}
