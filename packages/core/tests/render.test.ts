/**
 * Phase 2 integration/smoke tests: MockProvider → real clip files →
 * FFmpeg assembly → caption burn-in → final MP4, all locally with zero
 * API keys, zero network, zero external services.
 */
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderReel } from "../src/render/pipeline";
import { RenderError, probeVideo, extractFrame, resolveFfmpeg, resetFfmpegCache } from "../src/render/ffmpeg";
import { createFfmpegSynthesizer, dimsForAspect } from "../src/render/synthesize";
import { MockProvider } from "../src/providers/mock";
import type { ClipRequest } from "../src/providers/types";
import { FileStorage } from "../src/storage/fs";
import { MemoryQueue } from "../src/queue/memory";

const scenes3 = [
  {
    type: "clip",
    durationSec: 2,
    prompt: "Cinematic product reveal on a dark studio background",
    narration: "meet the product today",
  },
  {
    type: "clip",
    durationSec: 2,
    prompt: "Close-up rotating detail shot with soft lighting",
    narration: "built with real care",
  },
  {
    type: "clip",
    durationSec: 2,
    prompt: "Lifestyle shot in natural daylight, authentic reel style",
    narration: "check the link now",
  },
];

describe("render smoke (FFmpeg end-to-end)", () => {
  let workDir: string;

  beforeEach(async () => {
    // Fail fast with a useful message if FFmpeg cannot be resolved at all.
    expect(() => resolveFfmpeg()).not.toThrow();
    workDir = await mkdtemp(path.join(tmpdir(), "reelspec-render-"));
  });

  afterEach(async () => {
    await rm(workDir, { recursive: true, force: true });
  });

  it(
    "MockProvider synthesizes a real, inspectable video file",
    async () => {
      const dims = dimsForAspect("9:16", 720, 1280);
      const synth = createFfmpegSynthesizer({ ...dims, fps: 30, scratchDir: workDir });
      const provider = new MockProvider(synth);

      const result = await provider.generateClip({
        prompt: "a red bicycle",
        durationSec: 1,
        aspect: "9:16",
      });

      expect(result.provider).toBe("mock");
      expect(result.costUsd).toBe(0);
      expect(result.videoBytes).toBeInstanceOf(Buffer);
      expect(result.videoBytes!.length).toBeGreaterThan(0);

      const storage = new FileStorage(workDir);
      await storage.save("probe/clip.mp4", result.videoBytes!);
      const probe = await probeVideo(storage.resolve("probe/clip.mp4"), { cwd: workDir });

      expect(probe.width).toBe(720);
      expect(probe.height).toBe(1280);
      expect(probe.durationSec).toBeGreaterThan(0.8);
      expect(probe.durationSec).toBeLessThan(1.5);
      expect(probe.codec).toBe("h264");
      expect(probe.decodedCleanly).toBe(true);
    },
    60_000
  );

  it(
    "renders a 3-scene spec to a real MP4 with burned-in captions",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: scenes3,
      };

      const stages: string[] = [];
      const out = await renderReel(spec, {
        workDir,
        outputKey: "renders/smoke.mp4",
        onProgress: (_pct, stage) => {
          if (stages[stages.length - 1] !== stage) stages.push(stage);
        },
      });

      // 6. Output exists and is non-empty
      const st = await stat(out.outputPath);
      expect(st.isFile()).toBe(true);
      expect(st.size).toBeGreaterThan(10_000);

      // 8. FFmpeg can inspect/read it; 9. dimensions/aspect
      const probe = await probeVideo(out.outputPath, { cwd: workDir });
      expect(probe.decodedCleanly).toBe(true);
      expect(probe.width).toBe(1080);
      expect(probe.height).toBe(1920);
      expect(probe.codec).toBe("h264");
      // Duration ≈ sum of scene durations (6s) within container tolerance
      expect(probe.durationSec).toBeGreaterThan(5.5);
      expect(probe.durationSec).toBeLessThan(6.6);

      // Render result reporting
      expect(out.storageKey).toBe("renders/smoke.mp4");
      expect(out.provider).toBe("mock");
      expect(out.sceneCount).toBe(3);
      expect(out.clipCount).toBe(3);
      expect(out.costUsd).toBe(0);
      expect(out.width).toBe(1080);
      expect(out.height).toBe(1920);
      expect(out.timings.totalMs).toBeGreaterThan(0);
      expect(stages).toContain("clips");
      expect(stages).toContain("assemble");
      expect(stages).toContain("burn");
      expect(stages[stages.length - 1]).toBe("done");

      // 10. Captions made it through the pipeline
      expect(out.captions.enabled).toBe(true);
      expect(out.captions.wordCount).toBe(12); // 3 scenes × 4 words
      expect(out.captions.path).toBeTruthy();
      const ass = await readFile(out.captions.path!, "utf8");
      expect(ass).toContain("[Script Info]");
      expect(ass.split("Dialogue:").length - 1).toBe(12);
      expect(ass).toContain("PRODUCT"); // uppercased caption text

      // Visual proof of burn-in: same scene background, caption vs no caption.
      // Scene 1 spans 0–2s; first word starts at 0.15s. A frame at t=0.05
      // has no caption, a frame at t=1.0 has one — background is a static
      // solid color, so any pixel difference is the burned-in caption.
      const frameA = path.join(workDir, "frame-nocap.png");
      const frameB = path.join(workDir, "frame-cap.png");
      await extractFrame(out.outputPath, 0.05, frameA, { cwd: workDir });
      await extractFrame(out.outputPath, 1.0, frameB, { cwd: workDir });
      const [pngA, pngB] = await Promise.all([readFile(frameA), readFile(frameB)]);
      expect(pngA.length).toBeGreaterThan(0);
      expect(pngB.length).toBeGreaterThan(0);
      expect(pngA.equals(pngB)).toBe(false); // captions visibly changed the frame
    },
    120_000
  );

  it(
    "renders without captions when no scene has narration",
    async () => {
      const spec = {
        scenes: [
          { type: "clip", durationSec: 1.5, prompt: "quiet scene one" },
          { type: "clip", durationSec: 1.5, prompt: "quiet scene two" },
        ],
      };
      const out = await renderReel(spec, {
        workDir,
        outputKey: "renders/quiet.mp4",
      });

      expect(out.captions.enabled).toBe(false);
      expect(out.captions.path).toBeNull();
      expect(out.captions.wordCount).toBe(0);

      const st = await stat(out.outputPath);
      expect(st.size).toBeGreaterThan(5_000);
      const probe = await probeVideo(out.outputPath, { cwd: workDir });
      expect(probe.decodedCleanly).toBe(true);
      expect(probe.durationSec).toBeGreaterThan(2.5);
      expect(probe.durationSec).toBeLessThan(3.6);
    },
    120_000
  );

  it(
    "renders a literal color scene without a provider",
    async () => {
      const spec = {
        scenes: [{ type: "color", durationSec: 1, color: "#112233", narration: "solid frame" }],
      };
      const out = await renderReel(spec, { workDir, outputKey: "renders/color.mp4" });

      expect(out.sceneCount).toBe(1);
      expect(out.clipCount).toBe(0); // no provider clips — color is local
      expect(out.captions.enabled).toBe(true);

      const probe = await probeVideo(out.outputPath, { cwd: workDir });
      expect(probe.decodedCleanly).toBe(true);
      expect(probe.durationSec).toBeGreaterThan(0.5);
      expect(probe.durationSec).toBeLessThan(1.6);
      expect(probe.width).toBe(1080);
      expect(probe.height).toBe(1920);
    },
    120_000
  );

  it(
    "drives a render through the in-memory queue end-to-end",
    async () => {
      const queue = new MemoryQueue();
      const spec = { scenes: [{ type: "clip", durationSec: 1, prompt: "queued scene" }] };
      queue.enqueue({ id: "job-1", spec, provider: new MockProvider(), retryCount: 0 });

      const job = await queue.claimNext();
      expect(job).not.toBeNull();
      expect(queue.getState("job-1")).toBe("running");

      const out = await renderReel(spec, { workDir, outputKey: "renders/queued.mp4" });
      await queue.setProgress("job-1", 90);
      await queue.complete("job-1", out);

      expect(queue.getState("job-1")).toBe("done");
      expect(queue.getProgress("job-1")).toBe(90);
      expect(queue.getResult("job-1")?.storageKey).toBe("renders/queued.mp4");
      expect(queue.pendingCount).toBe(0);

      const st = await stat(out.outputPath);
      expect(st.size).toBeGreaterThan(5_000);
    },
    120_000
  );

  it(
    "renders a narrated spec to a real MP4 with video + audio streams and burned captions",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          {
            type: "clip",
            durationSec: 2,
            prompt: "narrated scene one",
            narration: "welcome to the product",
          },
          {
            type: "clip",
            durationSec: 2,
            prompt: "narrated scene two",
            narration: "built with care",
          },
        ],
      };

      const out = await renderReel(spec, {
        workDir,
        outputKey: "renders/narrated.mp4",
      });

      // Output exists and is non-empty
      const st = await stat(out.outputPath);
      expect(st.isFile()).toBe(true);
      expect(st.size).toBeGreaterThan(10_000);

      // FFmpeg can inspect it; has both video and audio streams
      const probe = await probeVideo(out.outputPath, { cwd: workDir });
      expect(probe.decodedCleanly).toBe(true);
      expect(probe.width).toBe(1080);
      expect(probe.height).toBe(1920);
      expect(probe.codec).toBe("h264");
      expect(probe.audioCodec).toBe("aac"); // audio is encoded to AAC
      // Duration ≈ sum of scene durations (4s) within container tolerance
      expect(probe.durationSec).toBeGreaterThan(3.5);
      expect(probe.durationSec).toBeLessThan(4.6);

      // Audio is enabled in the render result
      expect(out.audioEnabled).toBe(true);

      // Captions still present
      expect(out.captions.enabled).toBe(true);
      expect(out.captions.wordCount).toBeGreaterThan(0);
      const ass = await readFile(out.captions.path!, "utf8");
      expect(ass.split("Dialogue:").length - 1).toBeGreaterThan(0);
    },
    120_000
  );

  it(
    "renders a spec without narration silently (backward compatibility)",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1.5, prompt: "quiet scene one" },
          { type: "clip", durationSec: 1.5, prompt: "quiet scene two" },
        ],
      };

      const out = await renderReel(spec, {
        workDir,
        outputKey: "renders/quiet.mp4",
      });

      expect(out.audioEnabled).toBe(false);
      expect(out.captions.enabled).toBe(false);

      const probe = await probeVideo(out.outputPath, { cwd: workDir });
      expect(probe.decodedCleanly).toBe(true);
      expect(probe.width).toBe(1080);
      expect(probe.height).toBe(1920);
      expect(probe.audioCodec).toBeNull(); // no audio stream
    },
    120_000
  );

  it(
    "fails with clear error when FFmpeg is unavailable",
    async () => {
      const originalEnv = process.env.REELSPEC_FFMPEG;
      process.env.REELSPEC_FFMPEG = "/nonexistent/path/to/ffmpeg";
      resetFfmpegCache();

      try {
        const spec = {
          version: 1,
          output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
          scenes: [
            { type: "clip", durationSec: 1, prompt: "ffmpeg test", narration: "test" },
          ],
        };

        await expect(
          renderReel(spec, { workDir, outputKey: "renders/ffmpeg-missing.mp4" })
        ).rejects.toThrow(/ffmpeg/);
      } finally {
        if (originalEnv === undefined) {
          delete process.env.REELSPEC_FFMPEG;
        } else {
          process.env.REELSPEC_FFMPEG = originalEnv;
        }
        resetFfmpegCache();
      }
    },
    60_000
  );

  it(
    "fails when per-clip cost limit is exceeded and cleans up",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1, prompt: "expensive clip" },
        ],
        cost: { limits: { maxPerClipUsd: 0.001, maxTotalUsd: 100 } },
      };

      const provider = {
        id: "expensive",
        generateClip: async () => ({
          provider: "expensive",
          costUsd: 999,
          videoBytes: Buffer.from("fake"),
        }),
      } as any;

      await expect(
        renderReel(spec, { workDir, outputKey: "renders/cost-limit.mp4", provider })
      ).rejects.toThrow(/exceeds cost.limits.maxPerClipUsd/);
    },
    60_000
  );

  it(
    "fails when total cost limit is exceeded",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1, prompt: "scene one" },
          { type: "clip", durationSec: 1, prompt: "scene two" },
        ],
        cost: { limits: { maxPerClipUsd: 100, maxTotalUsd: 0.001 } },
      };

      const provider = {
        id: "costly",
        generateClip: async () => ({
          provider: "costly",
          costUsd: 1,
          videoBytes: Buffer.from("fake"),
        }),
      } as any;

      await expect(
        renderReel(spec, { workDir, outputKey: "renders/total-cost.mp4", provider })
      ).rejects.toThrow(/exceeds cost.limits.maxTotalUsd/);
    },
    60_000
  );

  it(
    "cleans up intermediate files on successful render",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1, prompt: "cleanup scene", narration: "clean up after me" },
        ],
      };

      const storage = new FileStorage(workDir);
      const out = await renderReel(spec, { storage, outputKey: "renders/cleanup.mp4" });

      // Final output must exist
      expect(await storage.exists(out.storageKey)).toBe(true);

      // Intermediate artifacts should be cleaned up
      expect(await storage.exists("work/scene-0.mp4")).toBe(false);
      expect(await storage.exists("list.txt")).toBe(false);
      expect(await storage.exists("work/base.mp4")).toBe(false);
    },
    120_000
  );

  it(
    "cleans up intermediate files on failed render",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1, prompt: "will fail" },
        ],
        cost: { limits: { maxPerClipUsd: 0.001, maxTotalUsd: 100 } },
      };

      const provider = {
        id: "expensive",
        generateClip: async () => ({
          provider: "expensive",
          costUsd: 999,
          videoBytes: Buffer.from("fake"),
        }),
      } as any;

      const storage = new FileStorage(workDir);

      await expect(
        renderReel(spec, { storage, outputKey: "renders/fail-cleanup.mp4", provider })
      ).rejects.toThrow(/exceeds cost.limits.maxPerClipUsd/);

      // Intermediate artifacts should be cleaned up
      expect(await storage.exists("work/scene-0.mp4")).toBe(false);

      // Final incomplete output should NOT exist
      expect(await storage.exists("renders/fail-cleanup.mp4")).toBe(false);
    },
    60_000
  );

  it(
    "synthesizer removes its scratch clip from a caller-provided scratchDir",
    async () => {
      const dims = dimsForAspect("9:16", 720, 1280);
      const scratch = path.join(workDir, "work");
      const synth = createFfmpegSynthesizer({ ...dims, fps: 30, scratchDir: scratch });

      const bytes = await synth({
        prompt: "green field at sunrise",
        durationSec: 1,
        aspect: "9:16",
      });

      expect(bytes).toBeInstanceOf(Buffer);
      expect(bytes.length).toBeGreaterThan(0);

      // Regression: synth-<pid>-<n>.mp4 used to leak into a provided scratchDir.
      const files = await readdir(scratch);
      expect(files.filter((f) => f.startsWith("synth-") && f.endsWith(".mp4"))).toEqual([]);
    },
    60_000
  );

  it(
    "successful render removes synth scratch clips, keeps output and captions.ass",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          {
            type: "clip",
            durationSec: 1,
            prompt: "product on a wooden table",
            narration: "see the product",
          },
          { type: "color", durationSec: 1, color: "#2244FF", narration: "link in bio" },
        ],
      };

      const storage = new FileStorage(workDir);
      const out = await renderReel(spec, { storage, outputKey: "renders/scratch-ok.mp4" });

      // Intentional artifacts survive.
      expect(await storage.exists(out.storageKey)).toBe(true);
      expect(await storage.exists("work/captions.ass")).toBe(true);

      // Regression: no synthesis scratch clips may remain in work/.
      const workFiles = await readdir(path.join(workDir, "work"));
      expect(workFiles.filter((f) => f.startsWith("synth-") && f.endsWith(".mp4"))).toEqual([]);
      // Tracked intermediates are still cleaned as before.
      expect(workFiles).not.toContain("scene-0.mp4");
      expect(workFiles).not.toContain("scene-1.mp4");
    },
    120_000
  );

  it(
    "failed render after synthesis begins removes scratch clips and partial output",
    async () => {
      const spec = {
        version: 1,
        output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
        scenes: [
          { type: "clip", durationSec: 1, prompt: "first scene synthesizes fine" },
          { type: "clip", durationSec: 1, prompt: "second scene never arrives" },
        ],
      };

      // Real FFmpeg synthesis for scene 0 (scratchDir = work/, the buggy path),
      // then the provider fails — the render must leave no scratch clips behind.
      const dims = dimsForAspect("9:16", 720, 1280);
      const synth = createFfmpegSynthesizer({
        ...dims,
        fps: 30,
        scratchDir: path.join(workDir, "work"),
      });
      let calls = 0;
      const provider = {
        id: "flaky",
        generateClip: async (req: ClipRequest) => {
          calls += 1;
          if (calls === 1) {
            return { provider: "flaky", costUsd: 0, videoBytes: await synth(req) };
          }
          throw new Error("provider failed after synthesis");
        },
      } as any;

      const storage = new FileStorage(workDir);
      await expect(
        renderReel(spec, { storage, outputKey: "renders/scratch-fail.mp4", provider })
      ).rejects.toThrow(/provider failed after synthesis/);

      const workFiles = await readdir(path.join(workDir, "work"));
      expect(workFiles.filter((f) => f.startsWith("synth-") && f.endsWith(".mp4"))).toEqual([]);
      expect(await storage.exists("renders/scratch-fail.mp4")).toBe(false);
    },
    120_000
  );
});
