/**
 * ReelSpec Core - Public API (V1)
 * Declarative short-video generation library
 */

// Validation
export { validateReelSpec } from "./types/spec.js";
export type { ReelSpec } from "./types/spec.js";
export * from "./types/spec.js";

// Storage
export { FileStorage } from "./storage/fs.js";
export type { StoragePort } from "./ports/storage.js";

// Providers (video)
export { ClipRequest, ClipResult, VideoProvider, VideoProviderError } from "./providers/types.js";
export { MockProvider } from "./providers/mock.js";

// Providers (TTS)
export { MockTtsProvider } from "./tts/mock.js";
export { OpenAITtsProvider } from "./tts/openai.js";
export type { TtsProvider } from "./ports/provider.js";

// Render pipeline
export { renderReel } from "./render/pipeline.js";
export { RenderError, probeVideo, resolveFfmpeg } from "./render/ffmpeg.js";
export type {
  RenderOptions,
  RenderOutput,
  RenderTimings,
  CaptionReport,
} from "./render/types.js";

// Captions
export { WordTiming, CaptionSceneInput, computeWordTimings, buildAss } from "./captions.js";
