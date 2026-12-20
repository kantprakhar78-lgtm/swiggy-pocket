import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeBrief } from "./brief";

const logged: Array<{ source: string; reason?: string }> = [];
const reply = { text: "" };

vi.mock("@/lib/swiggy/mcp", () => ({ logCopilot: (e: { source: string; reason?: string }) => logged.push(e) }));
vi.mock("@anthropic-ai/sdk", () => {
  class APIError extends Error {
    status = 500;
  }
  class Anthropic {
    static APIError = APIError;
    static AuthenticationError = class extends APIError {};
    static RateLimitError = class extends APIError {};
    beta = {
      messages: {
        create: async () => ({ stop_reason: "end_turn", model: "test-model", content: [{ type: "text", text: reply.text }] }),
      },
    };
  }
  return { default: Anthropic };
});

const brief = (streak: number): HomeBrief => ({
  task: "home_nudge",
  on_track_streak_days: streak,
  pots: [{ name: "Meals", left: "₹700", safe_per_day_till_month_end: "₹70", runs_out_on: "29 Dec", days_short_of_month_end: 2, lasts_the_month: false }],
});

describe("copilot source label", () => {
  beforeEach(() => {
    logged.length = 0;
    vi.stubEnv("POCKET_COPILOT", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("uses Claude's words when a key is set and every ₹ checks out", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    reply.text = "Meals runs out 29 Dec at this pace. Keep it under ₹70 a day.";
    const { copilotMessage } = await import("./copilot");
    const r = await copilotMessage(brief(1));
    expect(r).toMatchObject({ source: "llm", text: reply.text });
    expect(logged).toEqual([expect.objectContaining({ source: "llm" })]);
  });

  it("falls back to the template when Claude invents an amount, and logs why without the text", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    reply.text = "Keep it under ₹75 a day.";
    const { copilotMessage } = await import("./copilot");
    const r = await copilotMessage(brief(2));
    expect(r.source).toBe("template");
    expect(logged[0].source).toBe("template");
    expect(logged[0].reason).toMatch(/₹ check failed/);
    expect(logged[0].reason).not.toContain("₹75 a day");
  });

  it("uses the template when there is no key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { copilotMessage } = await import("./copilot");
    const r = await copilotMessage(brief(3));
    expect(r.source).toBe("template");
    expect(logged[0].reason).toBe("no ANTHROPIC_API_KEY set");
  });
});
