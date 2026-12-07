import { describe, expect, it } from "vitest";
import {
  storedSession, keepProfile, keptProfile, forgetProfile, offlineIdentity, hasUnsavedWork, sessionStorageKey, looksOffline, within
} from "./deviceSession";
import { snapshotFingerprint, collectWorkspace } from "./workspaceStore";

function store(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); }
  };
}
const KEY = "sb-abc-auth-token";
const jwt = (claims: Record<string, unknown>) =>
  "h." + Buffer.from(JSON.stringify(claims)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") + ".s";
const session = (userId: string, aal = "aal1", extra: Record<string, unknown> = {}) => JSON.stringify({
  access_token: jwt({ sub: userId, aal, exp: 1 }), refresh_token: "r", expires_at: 1, // long expired
  user: { id: userId, email: userId + "@example.test" }, ...extra
});

describe("is this device signed in, when the server can't be asked", () => {
  it("knows where the sign-in is kept", () => {
    expect(sessionStorageKey("https://abc.supabase.co")).toBe(KEY);
    expect(sessionStorageKey(undefined)).toBeNull();
    expect(sessionStorageKey("not a url")).toBeNull();
  });

  it("an EXPIRED sign-in is still a sign-in — only its absence is 'signed out'", () => {
    const s = store({ [KEY]: session("u1", "aal2") });
    expect(storedSession(s, KEY)).toEqual({ userId: "u1", email: "u1@example.test", aal: "aal2" });
    expect(storedSession(store(), KEY)).toBeNull();
    expect(storedSession(store({ [KEY]: "garbage" }), KEY)).toBeNull();
    expect(storedSession(store({ [KEY]: JSON.stringify({ user: { id: "u1" } }) }), KEY)).toBeNull(); // nothing to renew it with
  });

  it("the kept profile comes back as it was written, and goes at sign-out", () => {
    const s = store();
    expect(keptProfile(s)).toBeNull();
    keepProfile({ userId: "u1", organization_id: "o1", role: "supervisor", display_name: "Sam" }, s);
    expect(keptProfile(s)).toEqual({ userId: "u1", organization_id: "o1", role: "supervisor", display_name: "Sam" });
    forgetProfile(s);
    expect(keptProfile(s)).toBeNull();
  });

  it("offline, the device opens for the person it was last confirmed for — and nobody else", () => {
    const s = store({ [KEY]: session("u1") });
    expect(offlineIdentity(s, KEY)).toBeNull(); // never confirmed on this device
    keepProfile({ userId: "u1", organization_id: "o1", role: "supervisor", display_name: "Sam" }, s);
    expect(offlineIdentity(s, KEY)).toMatchObject({ userId: "u1", organization_id: "o1", role: "supervisor", email: "u1@example.test" });
    keepProfile({ userId: "someone-else", organization_id: "o1", role: "supervisor", display_name: "" }, s);
    expect(offlineIdentity(s, KEY)).toBeNull();
    expect(offlineIdentity(store(), KEY)).toBeNull(); // signed out
  });

  it("being offline never skips an admin's two-step verification", () => {
    const s = store({ [KEY]: session("boss", "aal1") });
    keepProfile({ userId: "boss", organization_id: "o1", role: "director", display_name: "Josh" }, s);
    expect(offlineIdentity(s, KEY)).toBeNull();
    s.setItem(KEY, session("boss", "aal2"));
    expect(offlineIdentity(s, KEY)).toMatchObject({ role: "director" });
  });
});

describe("does this device hold work the organization hasn't received", () => {
  const v7 = (n: number) => JSON.stringify({ spaces: Array.from({ length: n }, (_, i) => ({ id: "r" + i })) });
  const metaFor = (s: ReturnType<typeof store>) =>
    JSON.stringify({ rev: 3, fingerprint: snapshotFingerprint(collectWorkspace((k) => s.getItem(k)).stores), hashes: {} });

  it("nothing on the device: nothing unsaved", () => {
    expect(hasUnsavedWork(store())).toBe(false);
  });
  it("in step with the server: nothing unsaved", () => {
    const s = store({ opsmatrix_v7: v7(2) });
    s.setItem("opsmatrix_sync_meta", metaFor(s));
    expect(hasUnsavedWork(s)).toBe(false);
  });
  it("one more room since the last upload: unsaved", () => {
    const s = store({ opsmatrix_v7: v7(2) });
    s.setItem("opsmatrix_sync_meta", metaFor(s));
    s.setItem("opsmatrix_v7", v7(3));
    expect(hasUnsavedWork(s)).toBe(true);
  });
  it("data that was never uploaded at all: unsaved", () => {
    expect(hasUnsavedWork(store({ opsmatrix_v7: v7(1) }))).toBe(true);
  });
  it("when it can't tell, it says unsaved — never disposable", () => {
    const s = store({ opsmatrix_v7: v7(1), opsmatrix_sync_meta: "{broken" });
    expect(hasUnsavedWork(s)).toBe(true);
  });
  it("the API key alone is not 'work' (it never leaves the device)", () => {
    const s = store({ opsmatrix_v7: JSON.stringify({ spaces: [], settings: {} }) });
    s.setItem("opsmatrix_sync_meta", metaFor(s));
    s.setItem("opsmatrix_v7", JSON.stringify({ spaces: [], settings: { maxApiKey: "sk-secret" } }));
    expect(hasUnsavedWork(s)).toBe(false);
  });
});

describe("small helpers", () => {
  it("tells a connection failure from an account failure", () => {
    expect(looksOffline("TypeError: Failed to fetch")).toBe(true);
    expect(looksOffline("Load failed")).toBe(true);
    expect(looksOffline("timed out")).toBe(true);
    expect(looksOffline("permission denied for table profiles")).toBe(false);
  });
  it("a slow answer gives way to the fallback; a quick one is used; a failure is the fallback", async () => {
    expect(await within(new Promise((r) => setTimeout(() => r("late"), 200)), 20, "fallback")).toBe("fallback");
    expect(await within(Promise.resolve("quick"), 200, "fallback")).toBe("quick");
    expect(await within(Promise.reject(new Error("x")), 200, "fallback")).toBe("fallback");
  });
});
