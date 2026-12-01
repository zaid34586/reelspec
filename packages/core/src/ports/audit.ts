/**
 * ReelSpec - Audit port interface.
 * Abstracts job audit logging.
 */
export interface JobAuditInput {
  projectId: string;
  jobType: string;
  status: "running" | "success" | "failed";
  input: Record<string, unknown>;
}

export interface JobAuditResult {
  jobId: string;
  status: "success" | "failed";
  costUsd: number;
  error?: string;
  output?: Record<string, unknown>;
}

export interface AuditPort {
  /** Log job start. */
  logStart(input: JobAuditInput): Promise<void>;
  /** Log job finish (success or terminal failure). */
  logFinish(jobId: string, outcome: JobAuditResult): Promise<void>;
}