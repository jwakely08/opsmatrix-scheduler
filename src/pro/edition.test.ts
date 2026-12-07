import { afterEach, describe, expect, it, vi } from "vitest";
import { readEdition, hiddenWhen, aiEnabled, schedulesOnly, menuHidden, AI_OFF_MESSAGE } from "./edition";

describe("edition switches", () => {
  it("with nothing set — tests, the dev server, the demo — it is the full product", () => {
    expect(readEdition({})).toEqual({ aiEnabled: true, schedulesOnly: false });
    // and that is what this very test run is
    expect(aiEnabled).toBe(true);
    expect(schedulesOnly).toBe(false);
    expect(menuHidden("Dashboard")).toBe(false);
  });

  it("VITE_AI=off switches AI off — and only that word does", () => {
    expect(readEdition({ VITE_AI: "off" }).aiEnabled).toBe(false);
    expect(readEdition({ VITE_AI: " OFF " }).aiEnabled).toBe(false);
    expect(readEdition({ VITE_AI: "on" }).aiEnabled).toBe(true);
    expect(readEdition({ VITE_AI: "" }).aiEnabled).toBe(true);
    expect(readEdition({ VITE_AI: "false" }).aiEnabled).toBe(true);
  });

  it("VITE_FOCUS=schedules is the schedules-only menu — and only that word is", () => {
    expect(readEdition({ VITE_FOCUS: "schedules" }).schedulesOnly).toBe(true);
    expect(readEdition({ VITE_FOCUS: "Schedules " }).schedulesOnly).toBe(true);
    expect(readEdition({ VITE_FOCUS: "all" }).schedulesOnly).toBe(false);
    expect(readEdition({}).schedulesOnly).toBe(false);
  });

  it("the two switches are independent", () => {
    expect(readEdition({ VITE_FOCUS: "schedules" })).toEqual({ aiEnabled: true, schedulesOnly: true });
    expect(readEdition({ VITE_AI: "off" })).toEqual({ aiEnabled: false, schedulesOnly: false });
  });

  it("schedules-only hides the management pages and keeps everything that builds a schedule", () => {
    for (const gone of ["Dashboard", "Max Calendar", "Max Inspections", "Max Logs", "Max Reports", "Max Notes"]) {
      expect(hiddenWhen(true, gone)).toBe(true);
      expect(hiddenWhen(false, gone)).toBe(false);
    }
    for (const kept of ["Max Space", "Max Schedules", "Max Floor Care", "Max Sanitation", "Max Policing", "Max Team",
      "Workload Intelligence", "Scope", "Exporting", "Admin Settings"]) {
      expect(hiddenWhen(true, kept)).toBe(false);
    }
    expect(hiddenWhen(true, "  Dashboard ")).toBe(true); // a label with stray spaces is still that page
  });
});

describe("a build with AI off calls nobody", () => {
  afterEach(() => { vi.doUnmock("./edition"); vi.doUnmock("../pro/edition"); vi.resetModules(); vi.unstubAllGlobals(); });

  const withAiOff = () => {
    vi.resetModules();
    const off = { aiEnabled: false, schedulesOnly: true, AI_OFF_MESSAGE, menuHidden: () => false };
    vi.doMock("./edition", () => off);
    vi.doMock("../pro/edition", () => off);
  };

  it("the one door every AI request goes through refuses — with a key, and with the cloud relay", async () => {
    withAiOff();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { anthropicRequest } = await import("../bridge/aiPlanImport");
    expect(() => anthropicRequest("a-real-looking-key")).toThrow(AI_OFF_MESSAGE);
    expect(() => anthropicRequest("", { url: "https://example.test/claude-proxy", token: "t" } as never)).toThrow(AI_OFF_MESSAGE);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("the cloud relay is not offered", async () => {
    withAiOff();
    const { aiProxy } = await import("./aiTransport");
    await expect(aiProxy()).resolves.toBeNull();
  });

  it("with AI on, the same door opens (the full product is untouched)", async () => {
    vi.resetModules();
    const { anthropicRequest } = await import("../bridge/aiPlanImport");
    expect(anthropicRequest("a-real-looking-key").url).toContain("api.anthropic.com");
  });
});
