import { describe, expect, it } from "vitest";
import { validateReelSpec, ReelSpecSchema, DEFAULT_REEL_SPEC } from "../src/types/spec";

describe("ReelSpec schema validation", () => {
  it("accepts the default spec", () => {
    const result = validateReelSpec(DEFAULT_REEL_SPEC);
    expect(result.success).toBe(true);
  });

  it("accepts a minimal valid spec", () => {
    const spec = {
      version: 1,
      output: { format: "mp4", aspectRatio: "9:16" },
      scenes: [
        {
          type: "clip",
          durationSec: 4,
          prompt: "A beautiful product shot",
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(true);
  });

  it("rejects missing scenes", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects invalid aspect ratio", () => {
    const spec = {
      version: 1,
      output: { format: "mp4", aspectRatio: "4:3" },
      scenes: [{ type: "clip", durationSec: 4, prompt: "test" }],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects scene duration too long", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [{ type: "clip", durationSec: 60, prompt: "test" }],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects too many scenes", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: Array(13).fill({ type: "clip", durationSec: 4, prompt: "test" }),
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects image scene type", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "image",
          durationSec: 3,
          source: "https://example.com/image.jpg",
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects text scene type", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "text",
          durationSec: 3,
          text: "Hello World",
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("accepts color scene type", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "color",
          durationSec: 2,
          color: "#FF0000",
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(true);
  });

  it("accepts provider configuration with mock only", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [{ type: "clip", durationSec: 4, prompt: "test" }],
      providers: {
        video: "mock",
        tts: "mock",
      },
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(true);
  });

  it("rejects real video provider without explicit provider", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [{ type: "clip", durationSec: 4, prompt: "test" }],
      providers: {
        video: "veo",
      },
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("accepts globals with cut transition only", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [{ type: "clip", durationSec: 4, prompt: "test" }],
      globals: {
        defaultTransition: "cut",
      },
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(true);
  });

  it("accepts caption style with enabled only", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "clip",
          durationSec: 4,
          prompt: "test",
          captionStyle: { enabled: true },
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(true);
  });

  it("rejects non-cut transition", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "clip",
          durationSec: 4,
          prompt: "test",
          transition: { type: "crossfade", durationSec: 0.5 },
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects background music", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [{ type: "clip", durationSec: 4, prompt: "test" }],
      globals: {
        backgroundMusic: "https://example.com/music.mp3",
      },
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });

  it("rejects invalid color format", () => {
    const spec = {
      version: 1,
      output: { format: "mp4" },
      scenes: [
        {
          type: "color",
          durationSec: 2,
          color: "red",
        },
      ],
    };
    const result = validateReelSpec(spec);
    expect(result.success).toBe(false);
  });
});