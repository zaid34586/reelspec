/**
 * ReelSpec - Generic quota/cost-control decisions (pure logic, fully testable).
 * Consumers provide their own limits; this module only implements the decision logic.
 */

export type RenderProvider = "platform_pool" | "byok";
export type QuotaSource = "plan" | "topup";

export interface QuotaLimits {
  /** Max renders per day (any provider). */
  dailyRenderCap: number;
  /** Max platform-pool spend per day (USD). Only applies when provider === "platform_pool". */
  dailySpendCapUsd: number;
  /** Max renders per month (plan quota). */
  monthlyQuota: number;
  /** Top-up credits available. */
  creditsBalance: number;
}

export interface QuotaInput {
  limits: QuotaLimits;
  /** Non-failed videos (queued|rendering|done) created this calendar month. */
  usedThisMonth: number;
  /** Renders queued today (any provider). */
  rendersToday: number;
  /** Sum of cost_usd for platform-pool videos created today. */
  platformSpendTodayUsd: number;
  provider: RenderProvider;
}

export type QuotaDenialReason =
  | "monthly_quota_exceeded"
  | "daily_render_cap"
  | "daily_spend_circuit_breaker";

export type QuotaDecision =
  | { allowed: true; source: QuotaSource }
  | { allowed: false; reason: QuotaDenialReason; message: string };

/**
 * Decide whether one more video render may be queued.
 * Order: daily count cap → daily $ circuit breaker (platform pool only)
 *        → monthly plan quota → top-up credits → deny.
 */
export function evaluateQuota(input: QuotaInput): QuotaDecision {
  const { limits } = input;

  if (input.rendersToday >= limits.dailyRenderCap) {
    return {
      allowed: false,
      reason: "daily_render_cap",
      message: `Daily render limit reached (${limits.dailyRenderCap} per day).`,
    };
  }

  if (input.provider === "platform_pool") {
    if (input.platformSpendTodayUsd >= limits.dailySpendCapUsd) {
      return {
        allowed: false,
        reason: "daily_spend_circuit_breaker",
        message: `Daily video cost limit reached ($${limits.dailySpendCapUsd}/day).`,
      };
    }
  }

  if (input.usedThisMonth < limits.monthlyQuota) {
    return { allowed: true, source: "plan" };
  }

  if (limits.creditsBalance > 0) {
    return { allowed: true, source: "topup" };
  }

  return {
    allowed: false,
    reason: "monthly_quota_exceeded",
    message: `Monthly video quota used (${limits.monthlyQuota} of ${limits.monthlyQuota}).`,
  };
}

/** Calendar-month start (UTC) for "used this month" counting. */
export function monthStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Start of UTC day (for daily caps / circuit breaker windows). */
export function dayStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}