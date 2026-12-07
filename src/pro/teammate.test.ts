import { describe, it, expect } from "vitest";
import { makePassword, checkTeammate, createTeammate, teammateRoleName, type TeammateInput } from "./teammate";

const good: TeammateInput = { name: " Maria Lopez ", email: " Maria@Example.com ", password: "maple-river-stone-4821", role: "supervisor" };
const deps = (fetchImpl: typeof fetch, online = true) =>
  ({ url: "https://proj.supabase.co/", anonKey: "anon", token: "tok", fetch: fetchImpl, online });
const answer = (status: number, body: unknown) =>
  (async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe("the password that is suggested", () => {
  it("is three everyday words and four digits, easy to read out", () => {
    for (let i = 0; i < 200; i++) expect(makePassword()).toMatch(/^[a-z]{4,8}-[a-z]{4,8}-[a-z]{4,8}-\d{4}$/);
  });
  it("is long enough for the server, and different each time", () => {
    const seen = new Set(Array.from({ length: 200 }, () => makePassword()));
    expect(seen.size).toBeGreaterThan(195);
    for (const p of seen) expect(checkTeammate({ ...good, password: p })).toBeNull();
  });
  it("keeps leading zeros in the digits", () => {
    const rolls = [0, 1, 2, 7];
    expect(makePassword(() => rolls.shift()!)).toBe("maple-river-stone-0007");
  });
});

describe("checks before anything is sent", () => {
  it("passes a filled-in form", () => expect(checkTeammate(good)).toBeNull());
  it("names the first thing wrong, in plain words", () => {
    expect(checkTeammate({ ...good, name: "  " })).toEqual({ field: "name", message: "Enter their name." });
    expect(checkTeammate({ ...good, email: "maria@" })?.field).toBe("email");
    expect(checkTeammate({ ...good, email: "maria example.com" })?.field).toBe("email");
    expect(checkTeammate({ ...good, password: "short" })?.field).toBe("password");
    expect(checkTeammate({ ...good, password: "x".repeat(73) })?.field).toBe("password");
  });
  it("a form that fails the check is never sent", async () => {
    let called = 0;
    const r = await createTeammate({ ...good, email: "nope" }, deps((async () => { called++; return new Response("{}"); }) as unknown as typeof fetch));
    expect(called).toBe(0);
    expect(r).toMatchObject({ ok: false, reason: "refused", field: "email" });
  });
});

describe("asking the server", () => {
  it("sends the tidy form, signed with the Admin's session, to the function", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const f = (async (url: string, init: RequestInit) => { seen = { url, init }; return new Response(JSON.stringify({ ok: true }), { status: 200 }); }) as unknown as typeof fetch;
    const r = await createTeammate(good, deps(f));
    expect(r).toEqual({ ok: true, name: "Maria Lopez", email: "maria@example.com", role: "supervisor" });
    expect(seen!.url).toBe("https://proj.supabase.co/functions/v1/create-teammate");
    expect(seen!.init.method).toBe("POST");
    expect(seen!.init.headers).toMatchObject({ authorization: "Bearer tok", apikey: "anon" });
    expect(JSON.parse(String(seen!.init.body))).toEqual({
      display_name: "Maria Lopez", email: "maria@example.com", password: "maple-river-stone-4821", role: "supervisor"
    });
  });

  it("offline: says so, and sends nothing", async () => {
    let called = 0;
    const r = await createTeammate(good, deps((async () => { called++; return new Response("{}"); }) as unknown as typeof fetch, false));
    expect(called).toBe(0);
    expect(r).toMatchObject({ ok: false, reason: "offline" });
  });

  it("the function's own refusal is passed on word for word, pointing at the field", async () => {
    const r = await createTeammate(good, deps(answer(409, { ok: false, code: "email-taken", message: "That email already has an OpsMatrix login." })));
    expect(r).toEqual({ ok: false, reason: "refused", message: "That email already has an OpsMatrix login.", field: "email" });
    const n = await createTeammate(good, deps(answer(403, { ok: false, code: "not-admin", message: "Only the Admin login can add teammates." })));
    expect(n).toMatchObject({ ok: false, reason: "refused", message: "Only the Admin login can add teammates." });
    expect((n as { field?: string }).field).toBeUndefined();
  });

  it("the function was never switched on for this site: says so, and points at the invite code", async () => {
    const notFound = await createTeammate(good, deps(answer(404, { code: "NOT_FOUND", message: "Requested function was not found" })));
    expect(notFound).toMatchObject({ ok: false, reason: "not-set-up" });
    expect((notFound as { message: string }).message).toMatch(/invite code/);
    // …which a browser usually reports as nothing coming back at all
    const blocked = await createTeammate(good, deps((async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch));
    expect(blocked).toMatchObject({ ok: false, reason: "not-set-up" });
    expect((blocked as { message: string }).message).toMatch(/invite code/);
  });

  it("the platform turning the session away (not the function): sign in again", async () => {
    const r = await createTeammate(good, deps(answer(401, { msg: "Invalid JWT" })));
    expect(r).toMatchObject({ ok: false, reason: "refused" });
    expect((r as { message: string }).message).toMatch(/sign in again/i);
  });

  it("an answer that isn't even JSON never throws", async () => {
    const r = await createTeammate(good, deps(answer(502, "<html>Bad gateway</html>")));
    expect(r).toMatchObject({ ok: false, reason: "refused" });
    expect((r as { message: string }).message).toMatch(/502/);
  });

  it("a 200 that doesn't say ok is not taken for success", async () => {
    const r = await createTeammate(good, deps(answer(200, { hello: "world" })));
    expect(r.ok).toBe(false);
  });
});

describe("the names the app uses", () => {
  it("matches the status pill", () => {
    expect(teammateRoleName("director")).toBe("Admin");
    expect(teammateRoleName("supervisor")).toBe("Scheduler");
    expect(teammateRoleName("staff")).toBe("View only");
  });
});
