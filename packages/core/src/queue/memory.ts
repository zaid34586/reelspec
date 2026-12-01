/**
 * ReelSpec - In-memory QueuePort implementation.
 * Deterministic FIFO job queue for tests and single-process runs.
 * No database, no worker service, no external broker.
 */
import { QueuePort, RenderResult, VideoJob } from "../ports/queue.js";

export type JobState = "queued" | "running" | "done" | "failed";

export interface MemoryQueueOptions {
  /** Retries allowed before a job is marked failed. Default 3. */
  maxRetries?: number;
}

export class MemoryQueue implements QueuePort {
  private readonly jobs = new Map<string, VideoJob>();
  private readonly order: string[] = []; // queued job ids, FIFO
  private readonly states = new Map<string, JobState>();
  private readonly progress = new Map<string, number>();
  private readonly results = new Map<string, RenderResult>();
  private readonly errors = new Map<string, string>();
  private readonly maxRetries: number;

  constructor(opts: MemoryQueueOptions = {}) {
    this.maxRetries = opts.maxRetries ?? 3;
  }

  /** Add a job to the queue (FIFO). */
  enqueue(job: VideoJob): void {
    if (this.jobs.has(job.id)) throw new Error(`MemoryQueue: duplicate job id: ${job.id}`);
    this.jobs.set(job.id, job);
    this.states.set(job.id, "queued");
    this.progress.set(job.id, 0);
    this.order.push(job.id);
  }

  async claimNext(): Promise<VideoJob | null> {
    const id = this.order.shift();
    if (!id) return null;
    this.states.set(id, "running");
    return this.jobs.get(id)!;
  }

  async claimBatch(limit: number): Promise<VideoJob[]> {
    const batch: VideoJob[] = [];
    while (batch.length < limit) {
      const job = await this.claimNext();
      if (!job) break;
      batch.push(job);
    }
    return batch;
  }

  async setProgress(jobId: string, pct: number): Promise<void> {
    if (!this.jobs.has(jobId)) throw new Error(`MemoryQueue: unknown job: ${jobId}`);
    this.progress.set(jobId, Math.max(0, Math.min(100, pct)));
  }

  async complete(jobId: string, result: RenderResult): Promise<void> {
    if (!this.jobs.has(jobId)) throw new Error(`MemoryQueue: unknown job: ${jobId}`);
    this.states.set(jobId, "done");
    this.results.set(jobId, result);
  }

  async failOrRetry(job: VideoJob, error: Error): Promise<"retrying" | "failed"> {
    if (job.retryCount < this.maxRetries) {
      job.retryCount += 1;
      this.states.set(job.id, "queued");
      // Dedupe: the job may still be in the queue if failOrRetry was called
      // before it was ever claimed.
      const existing = this.order.indexOf(job.id);
      if (existing >= 0) this.order.splice(existing, 1);
      this.order.push(job.id);
      return "retrying";
    }
    this.states.set(job.id, "failed");
    this.errors.set(job.id, error.message);
    return "failed";
  }

  async requeue(jobId: string): Promise<boolean> {
    const state = this.states.get(jobId);
    if (!state || state === "done") return false;
    if (state === "queued") return false;
    this.states.set(jobId, "queued");
    this.order.push(jobId);
    return true;
  }

  // --- test/inspection helpers (not part of QueuePort) ---

  getState(jobId: string): JobState | undefined {
    return this.states.get(jobId);
  }

  getProgress(jobId: string): number | undefined {
    return this.progress.get(jobId);
  }

  getResult(jobId: string): RenderResult | undefined {
    return this.results.get(jobId);
  }

  getError(jobId: string): string | undefined {
    return this.errors.get(jobId);
  }

  get pendingCount(): number {
    return this.order.length;
  }

  get jobCount(): number {
    return this.jobs.size;
  }
}
