/**
 * ReelSpec - Declarative Spec Schema (Zod)
 * Type-safe validation for the ReelSpec JSON/TypeScript format.
 */
import { z } from "zod";

/** Supported video modes. */
export const VideoModeSchema = z.enum(["showcase", "listicle"]);
export type VideoMode = z.infer<typeof VideoModeSchema>;

/** Supported aspect ratios. */
export const AspectRatioSchema = z.enum(["9:16", "16:9", "1:1"]);
export type AspectRatio = z.infer<typeof AspectRatioSchema>;

/** Scene roles. */
export const SceneRoleSchema = z.enum(["hook", "point", "cta"]);
export type SceneRole = z.infer<typeof SceneRoleSchema>;

/** Scene types. Only "clip" and "color" are implemented in V1. */
export const SceneTypeSchema = z.enum(["clip", "color"]);
export type SceneType = z.infer<typeof SceneTypeSchema>;

/** Provider selection. Only "auto" and "mock" are implemented in V1. */
export const ProviderSelectionSchema = z.enum(["auto", "mock"]);
export type ProviderSelection = z.infer<typeof ProviderSelectionSchema>;

/** TTS provider selection. Only "auto", "mock", and "openai" are implemented in V1. */
export const TtsProviderSelectionSchema = z.enum(["auto", "mock", "openai"]);
export type TtsProviderSelection = z.infer<typeof TtsProviderSelectionSchema>;

/** Output specification. */
export const OutputSpecSchema = z.object({
  format: z.literal("mp4").default("mp4"),
  aspectRatio: AspectRatioSchema.default("9:16"),
  fps: z.number().int().min(15).max(60).default(30),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
});
export type OutputSpec = z.infer<typeof OutputSpecSchema>;

/** Global render options. Only "cut" transition is implemented in V1. Unknown keys rejected. */
export const GlobalsSpecSchema = z.object({
  defaultTransition: z.literal("cut").default("cut"),
}).strict().optional();
export type GlobalsSpec = z.infer<typeof GlobalsSpecSchema>;

/** Caption style. Only ASS captions with default styling are implemented in V1. */
export const CaptionStyleSchema = z.object({
  enabled: z.boolean().default(true),
}).optional();
export type CaptionStyle = z.infer<typeof CaptionStyleSchema>;

/** Transition. Only "cut" is implemented in V1. */
export const TransitionSchema = z.object({
  type: z.literal("cut").default("cut"),
}).optional();
export type Transition = z.infer<typeof TransitionSchema>;

/** Scene specification. */
export const BaseSceneSchema = z.object({
  type: SceneTypeSchema,
  durationSec: z.number().min(0.5).max(30),
  captionStyle: CaptionStyleSchema,
  transition: TransitionSchema,
});

export const ClipSceneSchema = BaseSceneSchema.extend({
  type: z.literal("clip"),
  prompt: z.string().min(1),
  negativePrompt: z.string().optional(),
  narration: z.string().optional(),
  voice: z.string().optional(),
});

export const ColorSceneSchema = BaseSceneSchema.extend({
  type: z.literal("color"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  narration: z.string().optional(),
  voice: z.string().optional(),
});

export const SceneSpecSchema = z.discriminatedUnion("type", [
  ClipSceneSchema,
  ColorSceneSchema,
]);
export type SceneSpec = z.infer<typeof SceneSpecSchema>;

/** Provider configuration. Only mock video and mock/openai TTS are implemented in V1. */
export const ProviderSpecSchema = z.object({
  video: ProviderSelectionSchema.default("auto"),
  tts: TtsProviderSelectionSchema.default("auto"),
}).optional();
export type ProviderSpec = z.infer<typeof ProviderSpecSchema>;

/** Cache configuration. */
export const CacheSpecSchema = z.object({
  enabled: z.boolean().default(true),
  directory: z.string().optional(),
}).optional();
export type CacheSpec = z.infer<typeof CacheSpecSchema>;

/** Cost configuration. */
export const CostSpecSchema = z.object({
  track: z.boolean().default(true),
  limits: z.object({
    maxTotalUsd: z.number().positive().optional(),
    maxPerClipUsd: z.number().positive().optional(),
  }).optional(),
}).optional();
export type CostSpec = z.infer<typeof CostSpecSchema>;

/** Main ReelSpec schema. */
export const ReelSpecSchema = z.object({
  version: z.literal(1).default(1),
  output: OutputSpecSchema.default({ format: "mp4", aspectRatio: "9:16" }),
  globals: GlobalsSpecSchema,
  scenes: z.array(SceneSpecSchema).min(1).max(12),
  providers: ProviderSpecSchema,
  cache: CacheSpecSchema,
  cost: CostSpecSchema,
});
export type ReelSpec = z.infer<typeof ReelSpecSchema>;

/** Validation helper. */
export function validateReelSpec(spec: unknown): { success: true; data: ReelSpec } | { success: false; error: z.ZodError } {
  const result = ReelSpecSchema.safeParse(spec);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, error: result.error };
}

/** Default spec for quick starts. */
export const DEFAULT_REEL_SPEC: ReelSpec = {
  version: 1,
  output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
  scenes: [
    {
      type: "clip",
      durationSec: 4,
      prompt: "Cinematic 9:16 shot of the product, dramatic reveal, premium commercial style",
      narration: "Meet our amazing product.",
    },
    {
      type: "clip",
      durationSec: 4,
      prompt: "Close-up detail shot rotating on a pedestal, studio lighting",
      narration: "Designed with precision and care.",
    },
    {
      type: "clip",
      durationSec: 3,
      prompt: "Product in use, natural lighting, authentic social reel style",
      narration: "Perfect for everyday life.",
    },
    {
      type: "clip",
      durationSec: 3,
      prompt: "Beauty shot with space for captions, vibrant color",
      narration: "Check the link for details.",
    },
  ],
};