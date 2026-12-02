/**
 * ReelSpec - Synthetic clip generation (zero-key).
 * Turns a ClipRequest into a real MP4 file using FFmpeg's lavfi color
 * source. The color is derived deterministically from the prompt, so the
 * same spec always renders the same synthetic clips — enough structure to
 * prove the pipeline (provider → file → assemble → captions) without any
 * AI API. Real providers replace this step later; the ClipRequest /
 * ClipResult contract does not change.
 */
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ClipRequest, VideoProviderError } from "../providers/types.js";
import { RenderError, runFfmpeg } from "./ffmpeg.js";

/** Default output resolution per aspect ratio (even dimensions for yuv420p). */
export const ASPECT_DIMENSIONS: Record<string, { width: number; height: number }> = {
  "9:16": { width: 1080, height: 1920 },
  "16:9": { width: 1920, height: 1080 },
  "1:1": { width: 1080, height: 1080 },
};

/**
 * Deterministic scene color derived from a prompt (sha256 → 24-bit hex).
 * Same prompt ⇒ same color, across runs and machines.
 */
export function colorForPrompt(prompt: string): string {
  const h = createHash("sha256").update(prompt).digest();
  const rgb = ((h[0] << 16) | (h[1] << 8) | h[2]) & 0xffffff;
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

/** Resolve output dimensions: explicit width/height win, else aspect default. */
export function dimsForAspect(
  aspect: string,
  width?: number,
  height?: number
): { width: number; height: number } {
  if (width !== undefined && height !== undefined) {
    if (width % 2 !== 0 || height % 2 !== 0) {
      throw new RenderError(
        `output.width/height must be even (yuv420p), got ${width}x${height}`,
        "validate"
      );
    }
    return { width, height };
  }
  if (width !== undefined || height !== undefined) {
    throw new RenderError(
      "output.width and output.height must be provided together",
      "validate"
    );
  }
  const dims = ASPECT_DIMENSIONS[aspect];
  if (!dims) {
    throw new RenderError(`Unsupported aspect ratio: ${aspect}`, "validate");
  }
  return dims;
}

export interface SynthOptions {
  width: number;
  height: number;
  fps: number;
  /** Directory for scratch files (defaults to the OS temp dir). */
  scratchDir?: string;
  timeoutMs?: number;
}

/**
 * Build the synthesizer used by MockProvider in the render pipeline:
 * generates a solid-color H.264 clip of the requested duration/aspect and
 * returns its bytes. Zero-key, zero-network, deterministic.
 */
export function createFfmpegSynthesizer(opts: SynthOptions) {
  const { width, height, fps, scratchDir, timeoutMs } = opts;
  let counter = 0;

  return async function synthesize(req: ClipRequest): Promise<Buffer> {
    const dir = scratchDir ?? (await mkdtemp(path.join(tmpdir(), "reelspec-synth-")));
    // The scratch dir may not exist yet (fresh output folders) — FFmpeg
    // writes the temp clip straight into it, so create it first.
    await mkdir(dir, { recursive: true });
    const outPath = path.join(dir, `synth-${process.pid}-${counter++}.mp4`);
    const color = colorForPrompt(req.prompt).replace("#", "0x");

    try {
      await runFfmpeg(
        [
          "-y",
          "-f", "lavfi",
          "-i", `color=c=${color}:s=${width}x${height}:r=${fps}:d=${req.durationSec}`,
          "-c:v", "libx264",
          "-preset", "ultrafast",
          "-pix_fmt", "yuv420p",
          "-movflags", "+faststart",
          "-an",
          outPath,
        ],
        { timeoutMs }
      );
      return await readFile(outPath);
    } catch (err) {
      if (err instanceof RenderError) {
        throw new VideoProviderError(
          `Mock clip synthesis failed: ${err.message}`,
          "mock",
          false
        );
      }
      throw err;
    } finally {
      // Always remove the scratch clip — its bytes are already in memory, so
      // the file must not linger in a caller-provided scratchDir (work/).
      await rm(outPath, { force: true }).catch(() => undefined);
      if (!scratchDir) {
        await rm(dir, { recursive: true, force: true }).catch(() => undefined);
      }
    }
  };
}
