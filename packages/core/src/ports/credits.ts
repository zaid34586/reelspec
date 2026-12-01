/**
 * ReelSpec - Credits/quota port interface.
 * Abstracts quota checking and credit consumption.
 */
import { QuotaLimits, QuotaInput, QuotaDecision } from "../quota.js";

export interface RenderUsage {
  usedThisMonth: number;
  rendersToday: number;
  platformSpendTodayUsd: number;
}

export interface QuotaCheck {
  decision: QuotaDecision;
  usage: RenderUsage;
  /** True when this render must consume one top-up credit. */
  chargeCredit: boolean;
}

export interface CreditsPort {
  /** Get current usage for a project/context. */
  getUsage(projectId: string): Promise<RenderUsage>;
  /** Full quota check for queuing one more render. */
  checkQuota(projectId: string, provider: "platform_pool" | "byok"): Promise<QuotaCheck>;
  /** Atomically consume one top-up credit. Returns false if none left. */
  consumeTopup(projectId: string, jobId: string): Promise<boolean>;
  /** Refund a top-up credit when a render fails terminally. */
  refundTopup(projectId: string, jobId: string): Promise<void>;
  /** Check if a job consumed a top-up credit. */
  hasCharge(projectId: string, jobId: string): Promise<boolean>;
}