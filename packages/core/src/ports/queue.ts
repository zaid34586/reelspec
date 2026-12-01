/**
 * ReelSpec - Queue port interface.
 * Abstracts the render queue (claim, progress, complete, fail/retry).
 */
import { VideoProvider } from "../providers/types.js";

export interface VideoJob {
  id: string;
  /** The spec to render */
  spec: unknown; // Will be ReelSpec type
  /** Current provider assignment */
  provider: VideoProvider;
  /** Current retry count */
  retryCount: number;
  /** Optional metadata */
  metadata?: Record<string, unknown>;
}

export interface RenderResult {
  storageKey: string;
  thumbnailKey: string | null;
  durationSec: number;
  costUsd: number;
  provider: string;
  stats: Record<string, unknown>;
}

export interface QueuePort {
  /** Atomically claim the next queued job. */
  claimNext(): Promise<VideoJob | null>;
  /** Claim up to `limit` jobs for parallel processing. */
  claimBatch(limit: number): Promise<VideoJob[]>;
  /** Update progress percentage (0-100). */
  setProgress(jobId: string, pct: number): Promise<void>;
  /** Mark job as successfully completed. */
  complete(jobId: string, result: RenderResult): Promise<void>;
  /** Handle a render error: retry if possible, otherwise mark failed. */
  failOrRetry(job: VideoJob, error: Error): Promise<"retrying" | "failed">;
  /** Manually requeue a failed job. */
  requeue(jobId: string): Promise<boolean>;
}