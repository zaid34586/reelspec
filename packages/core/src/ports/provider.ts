/**
 * ReelSpec - Provider resolution port interface.
 * Abstracts the logic for selecting which video/TTS provider to use.
 */
import { VideoProvider } from "../providers/types.js";

export interface ProviderChoice {
  mode: "byok" | "platform_pool" | "mock";
  /** API key for the provider (undefined for mock). */
  apiKey?: string;
  providerId: string;
}

export interface ProviderResolverPort {
  /** Resolve provider for a project/context. */
  resolve(projectId: string): Promise<ProviderChoice>;
}

export interface TtsProvider {
  readonly id: string;
  synthesize(text: string): Promise<{ bytes: Buffer; costUsd: number }>;
}

export interface TtsProviderPort {
  readonly id: string;
  synthesize(text: string): Promise<{ bytes: Buffer; costUsd: number }>;
}

export interface TtsResolverPort {
  resolve(projectId: string): Promise<{ provider: TtsProvider; apiKey?: string }>;
}