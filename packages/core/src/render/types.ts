/**
 * ReelSpec - Render pipeline types.
 * Generic render results — no billing/account concepts.
 */
import { StoragePort } from "../ports/storage.js";
import { RenderResult } from "../ports/queue.js";
import { TtsProvider } from "../ports/provider.js";
import { VideoProvider } from "../providers/types.js";
import { ReelSpec } from "../types/spec.js";

export interface RenderTimings {
  totalMs: number;
  clipGenMs: number;
  assembleMs: number;
  captionMs: number;
  probeMs: number;
}

export interface CaptionReport {
  enabled: boolean;
  /** Caption file written for burn-in (null when captions disabled). */
  path: string | null;
  format: "ass";
  wordCount: number;
  scenesWithNarration: number;
}

/**
 * Result of a successful render. Extends the generic queue RenderResult so
 * it can be passed straight to QueuePort.complete().
 */
export interface RenderOutput extends RenderResult {
  /** Absolute path of the final MP4. */
  outputPath: string;
  width: number;
  height: number;
  sceneCount: number;
  /** Clips produced by the video provider (type:"clip" scenes). */
  clipCount: number;
  captions: CaptionReport;
  /** Whether the output MP4 contains an audio stream. */
  audioEnabled: boolean;
  timings: RenderTimings;
  /** Directory holding intermediate artifacts (clips, concat, ass, audio). */
  workDir: string;
}

export interface RenderOptions {
  /**
   * Storage backend. Must be filesystem-backed (FileStorage) because
   * FFmpeg needs real paths. Defaults to a FileStorage in a fresh temp dir.
   */
  storage?: StoragePort;
  /**
   * Video provider. Defaults to MockProvider wired to the local FFmpeg
   * synthesizer (zero-key). Custom providers must return videoBytes or a
   * local file URL from generateClip().
   */
  provider?: VideoProvider;
  /**
   * TTS provider. Defaults to MockTtsProvider (zero-key, zero-network).
   * Pass an OpenAITtsProvider instance to use OpenAI TTS instead.
   */
  ttsProvider?: TtsProvider;
  /** Scratch directory for intermediates. Ignored when `storage` is given. */
  workDir?: string;
  /** Storage key for the final MP4. Default "renders/reel.mp4". */
  outputKey?: string;
  /** Emit progress updates (0-100 + stage name). */
  onProgress?: (pct: number, stage: string) => void;
  /** Per-command FFmpeg timeout in ms. Default 120_000. */
  ffmpegTimeoutMs?: number;
}

/** Convenience shape for building a spec in code. */
export type { ReelSpec };
