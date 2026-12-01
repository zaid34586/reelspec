import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderReel } from "../src/render/pipeline";
import { colorForPrompt, dimsForAspect } from "../src/render/synthesize";
import { RenderError } from "../src/render/ffmpeg";
import { MemoryStorage } from "../src/storage/memory";
import { MockProvider } from "../src/providers/mock";
import { ClipRequest, ClipResult, VideoProvider } from "../src/providers/types";
import { ReelSpec } from "../src/types/spec";

const clipScene = (overrides: Record<string, unknown> = {}) => ({
  type: "clip",
  durationSec: 2,
  prompt: "test prompt",
  ...overrides,
});

describe("renderReel validation (no FFmpeg reached)", () => {
  let workDir: string;
  beforeEach(async () => {
    workDir = await mkdtemp(path.join(tmpdir(), "reelspec-val-"));
  });
  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  const opts = () => ({ workDir });

  it("rejects an invalid spec with zod issue details", async () => {
    await expect(renderReel({ version: 1 }, opts())).rejects.toThrow(/Invalid ReelSpec/);
    await expect(renderReel({ scenes: [] }, opts())).rejects.toThrow(/scenes/);
  });

  it("rejects image scenes (not implemented in V1)", async () => {
    const spec = { scenes: [{ type: "image", durationSec: 2, source: "https://x.com/a.png" }] };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects text scenes (not implemented in V1)", async () => {
    const spec = { scenes: [{ type: "text", durationSec: 2, text: "hello" }] };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects non-cut scene transitions", async () => {
    const spec = { scenes: [clipScene({ transition: { type: "crossfade", durationSec: 0.5 } })] };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects non-cut globals transition", async () => {
    const spec = { globals: { defaultTransition: "slide" }, scenes: [clipScene()] };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects background music", async () => {
    const spec = {
      globals: { backgroundMusic: "https://example.com/music.mp3" },
      scenes: [clipScene()],
    };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects a real video provider without explicit provider", async () => {
    const spec = { providers: { video: "veo" }, scenes: [clipScene()] };
    await expect(renderReel(spec, opts())).rejects.toThrow(/Invalid ReelSpec/);
  });

  it("rejects non-filesystem storage", async () => {
    await expect(renderReel({ scenes: [clipScene()] }, { storage: new MemoryStorage() })).rejects.toThrow(
      /FileStorage/
    );
  });

  it("rejects a provider that returns no bytes/url", async () => {
    const empty: VideoProvider = {
      id: "empty",
      generateClip: async (): Promise<ClipResult> => ({ provider: "empty", costUsd: 0 }),
    };
    await expect(
      renderReel({ scenes: [clipScene()] }, { ...opts(), provider: empty })
    ).rejects.toThrow(/no videoBytes\/videoUrl/);
  });

  it("rejects remote clip URLs (zero-network phase)", async () => {
    const remote: VideoProvider = {
      id: "remote",
      generateClip: async (): Promise<ClipResult> => ({
        provider: "remote",
        costUsd: 0,
        videoUrl: "https://cdn.example.com/clip.mp4",
      }),
    };
    await expect(
      renderReel({ scenes: [clipScene()] }, { ...opts(), provider: remote })
    ).rejects.toThrow(/remote clip URLs are not fetched/);
  });

  it("enforces cost limits when provided", async () => {
    const costly: VideoProvider = {
      id: "costly",
      generateClip: async (): Promise<ClipResult> => ({
        provider: "costly",
        costUsd: 5,
        videoBytes: Buffer.from("x"),
      }),
    };
    const spec: ReelSpec = {
      version: 1,
      output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
      scenes: [{ type: "clip", durationSec: 2, prompt: "p" }],
      cost: { track: true, limits: { maxPerClipUsd: 1 } },
    };
    await expect(renderReel(spec, { ...opts(), provider: costly })).rejects.toThrow(
      /maxPerClipUsd/
    );
  });
});

describe("synthesis helpers", () => {
  it("dimsForAspect resolves defaults and rejects bad input", () => {
    expect(dimsForAspect("9:16")).toEqual({ width: 1080, height: 1920 });
    expect(dimsForAspect("16:9")).toEqual({ width: 1920, height: 1080 });
    expect(dimsForAspect("1:1")).toEqual({ width: 1080, height: 1080 });
    expect(dimsForAspect("9:16", 720, 1280)).toEqual({ width: 720, height: 1280 });
    expect(() => dimsForAspect("9:16", 721, 1280)).toThrow(/must be even/);
    expect(() => dimsForAspect("9:16", 720)).toThrow(/together/);
    expect(() => dimsForAspect("4:3")).toThrow(/Unsupported aspect ratio/);
  });

  it("colorForPrompt is deterministic and prompt-sensitive", () => {
    const a = colorForPrompt("hero shot of a red sneaker");
    expect(colorForPrompt("hero shot of a red sneaker")).toBe(a);
    expect(a).toMatch(/^#[0-9a-f]{6}$/);
    expect(colorForPrompt("different prompt")).not.toBe(a);
  });

  it("MockProvider keeps Phase 1 behavior without a synthesizer", async () => {
    const p = new MockProvider();
    const r = await p.generateClip({ prompt: "x", durationSec: 2, aspect: "9:16" });
    expect(r.videoBytes).toBeUndefined();
    expect(r.costUsd).toBe(0);
    expect(r.metadata?.mock).toBe(true);
  });

  it("MockProvider returns real bytes when a synthesizer is injected", async () => {
    const fake = async (req: ClipRequest): Promise<Buffer> =>
      Buffer.from(`synthetic:${req.prompt}:${req.durationSec}`);
    const p = new MockProvider(fake);
    const r = await p.generateClip({ prompt: "x", durationSec: 2, aspect: "9:16" });
    expect(r.videoBytes?.toString()).toBe("synthetic:x:2");
  });
});
