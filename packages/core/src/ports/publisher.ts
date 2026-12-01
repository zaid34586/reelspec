/**
 * ReelSpec - Publisher port interface.
 * Abstracts post-render publishing (Instagram, YouTube, etc.).
 */
export interface PublisherPort {
  /** Publish a finished render to a platform. */
  publishAfterRender(opts: {
    projectId: string;
    jobId: string;
    platform: string;
  }): Promise<void>;
}