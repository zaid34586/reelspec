/**
 * ReelSpec - Core constants.
 * Generic configuration defaults that can be overridden by consumers.
 */

/**
 * Estimated unit costs (USD).
 * These are rough defaults; consumers should provide their own cost model
 * based on their actual provider pricing.
 */
export const DEFAULT_COST_MODEL = {
  /** Veo Fast clip ~$/second */
  veoClipPerSec: 0.05,
  /** Cheap fallback clip */
  fallbackClip: 0.15,
  /** TTS voiceover per reel */
  voiceoverReel: 0.2,
  /** FFmpeg render compute per reel */
  ffmpegRender: 0.03,
  /** Script generation per reel */
  script: 0.03,
} as const;

export type CostModel = typeof DEFAULT_COST_MODEL;

/** Render queue failure handling. */
export const RENDER_MAX_RETRIES = 3;

/** Scene splitter targets. */
export const SCENE_COUNT = { min: 5, max: 6 } as const;
export const SCENE_MAX_DURATION_SEC = 8;

/** Planned reel shape for MVP modes. */
export const REEL_DEFAULT = {
  aspect: "9:16",
  durationSec: 30,
  scenes: 6,
} as const;

/**
 * Video modes (showcase | listicle) are defined in ./scripts.ts — the single
 * source of truth used by both the script generator and this constants module.
 */

/** Aspect ratios supported. */
export const ASPECT_RATIOS = ["9:16", "16:9", "1:1"] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];