/**
 * ReelSpec - VideoProvider abstraction
 * Generic provider interface for video clip generation.
 */

export interface ClipRequest {
  prompt: string;
  durationSec: number;
  aspect: "9:16" | "1:1" | "16:9";
  /** Optional API key for BYOK (bring your own key) providers. */
  apiKey?: string;
  negativePrompt?: string;
}

export interface ClipResult {
  /** Provider id that produced the clip: mock|veo|kling|pika|runway|custom */
  provider: string;
  /** Estimated generation cost in USD. */
  costUsd: number;
  /** Remote URL (provider-hosted) OR raw bytes — exactly one of the two is set. */
  videoUrl?: string;
  videoBytes?: Buffer;
  metadata?: Record<string, unknown>;
}

export interface VideoProvider {
  readonly id: string;
  generateClip(req: ClipRequest): Promise<ClipResult>;
}

export class VideoProviderError extends Error {
  constructor(
    message: string,
    public readonly provider: string,
    public readonly retryable: boolean = true
  ) {
    super(message);
    this.name = "VideoProviderError";
  }
}

/** Thrown when no provider is configured and no mock fallback is available. */
export class ProviderNotConfiguredError extends Error {
  constructor() {
    super(
      "Video generation is not configured. Configure a provider or enable mock mode."
    );
    this.name = "ProviderNotConfiguredError";
  }
}