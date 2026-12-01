import { describe, expect, it } from "vitest";
import { clipPromptHash } from "../src/cache";
import { evaluateQuota, monthStart, dayStart, type QuotaInput } from "../src/quota";
import { VideoProviderError, ProviderNotConfiguredError } from "../src/providers/types";
import { MockProvider } from "../src/providers/mock";

describe("evaluateQuota", () => {
  const baseInput = {
    limits: {
      dailyRenderCap: 10,
      dailySpendCapUsd: 25,
      monthlyQuota: 30,
      creditsBalance: 0,
    },
    usedThisMonth: 5,
    rendersToday: 2,
    platformSpendTodayUsd: 4,
    provider: "platform_pool" as const,
  } satisfies QuotaInput;

  it("allows a render within quota", () => {
    const d = evaluateQuota(baseInput);
    expect(d.allowed).toBe(true);
    if (d.allowed) expect(d.source).toBe("plan");
  });

  it("denies when monthly quota is exhausted (no credits)", () => {
    const d = evaluateQuota({ ...baseInput, usedThisMonth: 30 });
    expect(d.allowed).toBe(false);
    if (!d.allowed) {
      expect(d.reason).toBe("monthly_quota_exceeded");
    }
  });

  it("falls back to top-up credits after monthly quota", () => {
    const d = evaluateQuota({
      ...baseInput,
      usedThisMonth: 30,
      limits: { ...baseInput.limits, creditsBalance: 3 },
    });
    expect(d.allowed).toBe(true);
    if (d.allowed) expect(d.source).toBe("topup");
  });

  it("enforces daily render cap before quota", () => {
    const d = evaluateQuota({ ...baseInput, rendersToday: 10 });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toBe("daily_render_cap");
  });

  it("trips the daily $ circuit breaker for platform-pool renders", () => {
    const d = evaluateQuota({ ...baseInput, platformSpendTodayUsd: 25 });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.reason).toBe("daily_spend_circuit_breaker");
  });

  it("BYOK renders bypass the platform-pool spend breaker but still count daily cap", () => {
    const byok = evaluateQuota({ ...baseInput, provider: "byok", platformSpendTodayUsd: 999 });
    expect(byok.allowed).toBe(true);
    const byokDaily = evaluateQuota({
      ...baseInput,
      provider: "byok",
      rendersToday: 10,
    });
    expect(byokDaily.allowed).toBe(false);
  });

  it("zero monthly quota with no credits = deny", () => {
    const noQuota = {
      ...baseInput,
      limits: { ...baseInput.limits, monthlyQuota: 0, creditsBalance: 0 },
    };
    const d = evaluateQuota({ ...noQuota, usedThisMonth: 0 });
    expect(d.allowed).toBe(false);
  });
});

describe("clipPromptHash (clip cache)", () => {
  const key = { provider: "veo", prompt: "hero shot of a red sneaker", durationSec: 6, aspect: "9:16" };

  it("is stable for identical inputs", () => {
    expect(clipPromptHash(key)).toBe(clipPromptHash({ ...key }));
  });

  it("changes when any input changes", () => {
    const h = clipPromptHash(key);
    expect(clipPromptHash({ ...key, prompt: "other" })).not.toBe(h);
    expect(clipPromptHash({ ...key, aspect: "1:1" })).not.toBe(h);
    expect(clipPromptHash({ ...key, durationSec: 8 })).not.toBe(h);
    expect(clipPromptHash({ ...key, provider: "kling" })).not.toBe(h);
  });
});

describe("MockProvider", () => {
  it("returns synthetic clip with mock metadata", async () => {
    const provider = new MockProvider();
    const result = await provider.generateClip({
      prompt: "test prompt",
      durationSec: 4,
      aspect: "9:16",
    });
    expect(result.provider).toBe("mock");
    expect(result.costUsd).toBe(0);
    expect(result.metadata?.mock).toBe(true);
    expect(result.metadata?.prompt).toBe("test prompt");
    expect(result.metadata?.durationSec).toBe(4);
    expect(result.metadata?.aspect).toBe("9:16");
  });

  it("ignores apiKey (mock doesn't need it)", async () => {
    const provider = new MockProvider();
    const result = await provider.generateClip({
      prompt: "test",
      durationSec: 2,
      aspect: "16:9",
      apiKey: "some-key",
    });
    expect(result.provider).toBe("mock");
    expect(result.costUsd).toBe(0);
  });
});

describe("Provider error classes", () => {
  it("VideoProviderError includes provider and retryable", () => {
    const err = new VideoProviderError("failed", "veo", true);
    expect(err.message).toBe("failed");
    expect(err.provider).toBe("veo");
    expect(err.retryable).toBe(true);
  });

  it("ProviderNotConfiguredError has helpful message", () => {
    const err = new ProviderNotConfiguredError();
    expect(err.message).toContain("not configured");
  });
});

describe("monthStart / dayStart", () => {
  it("monthStart returns first day of month UTC", () => {
    const d = new Date("2026-06-15T12:00:00Z");
    const ms = monthStart(d);
    expect(ms).toEqual(new Date("2026-06-01T00:00:00Z"));
  });

  it("dayStart returns start of day UTC", () => {
    const d = new Date("2026-06-15T12:00:00Z");
    const ds = dayStart(d);
    expect(ds).toEqual(new Date("2026-06-15T00:00:00Z"));
  });
});