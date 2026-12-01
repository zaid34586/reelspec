/**
 * ReelSpec - FFmpeg process layer.
 * Resolves a local FFmpeg binary and runs the minimal commands the render
 * pipeline needs: synthetic clip generation, concat, caption burn-in,
 * inspection/probe and frame extraction. Zero network, zero API keys.
 *
 * Binary resolution order:
 *   1. REELSPEC_FFMPEG environment variable (explicit path)
 *   2. `ffmpeg-static` package, if the consumer installed it
 *   3. `ffmpeg` on PATH
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

/** Error thrown for any FFmpeg failure, with the failing stage + stderr tail. */
export class RenderError extends Error {
  constructor(
    message: string,
    public readonly stage: string,
    public readonly detail?: string
  ) {
    super(detail ? `${message}\n[${stage}] ${detail}` : `[${stage}] ${message}`);
    this.name = "RenderError";
  }
}

let cachedFfmpegPath: string | null | undefined;

/** Locate the FFmpeg binary (cached after first successful resolution). */
export function resolveFfmpeg(): string {
  if (cachedFfmpegPath !== undefined && cachedFfmpegPath !== null) {
    return cachedFfmpegPath;
  }

  const fromEnv = process.env.REELSPEC_FFMPEG?.trim();
  if (fromEnv) {
    if (!existsSync(fromEnv)) {
      throw new RenderError(
        `REELSPEC_FFMPEG points to a file that does not exist: ${fromEnv}`,
        "ffmpeg-resolve"
      );
    }
    cachedFfmpegPath = fromEnv;
    return fromEnv;
  }

  try {
    // Optional dependency: only present if the consumer installed it.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const staticPath: unknown = require("ffmpeg-static");
    if (typeof staticPath === "string" && existsSync(staticPath)) {
      cachedFfmpegPath = staticPath;
      return staticPath;
    }
  } catch {
    // ffmpeg-static not installed — fall through to PATH.
  }

  // System PATH fallback. Existence is verified lazily on first spawn.
  cachedFfmpegPath = "ffmpeg";
  return "ffmpeg";
}

/** Reset the cached binary (tests). */
export function resetFfmpegCache(): void {
  cachedFfmpegPath = undefined;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

export interface RunOptions {
  /** Working directory for the FFmpeg process (used for relative paths). */
  cwd?: string;
  /** Kill the process after this many ms. Default 120_000. */
  timeoutMs?: number;
  /** Throw RenderError on non-zero exit. Default true. */
  throwOnError?: boolean;
}

/** Run FFmpeg with the given argv. Never uses a shell. */
export function runFfmpeg(args: string[], opts: RunOptions = {}): Promise<RunResult> {
  const { cwd, timeoutMs = 120_000, throwOnError = true } = opts;
  const bin = resolveFfmpeg();

  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd, shell: false, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(
        new RenderError(
          `FFmpeg timed out after ${timeoutMs}ms`,
          "ffmpeg",
          `args: ${args.join(" ")}`
        )
      );
    }, timeoutMs);

    child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
    child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));

    child.on("error", (err: NodeJS.ErrnoException) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(
        new RenderError(
          err.code === "ENOENT"
            ? `FFmpeg binary not found ('${bin}'). Install FFmpeg, put it on PATH, or set REELSPEC_FFMPEG.`
            : `Failed to start FFmpeg: ${err.message}`,
          "ffmpeg-resolve",
          `binary: ${bin}`
        )
      );
    });

    child.on("close", (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const exitCode = code ?? -1;
      if (exitCode !== 0 && throwOnError) {
        const tail = stderr.split(/\r?\n/).filter(Boolean).slice(-12).join("\n");
        reject(
          new RenderError(
            `FFmpeg exited with code ${exitCode}`,
            "ffmpeg",
            `args: ${args.join(" ")}\n${tail}`
          )
        );
      }
      resolve({ stdout, stderr, exitCode });
    });
  });
}

export interface VideoProbe {
  durationSec: number;
  width: number;
  height: number;
  codec: string;
  fps: number;
  /** Audio codec string when an audio stream is present, else null. */
  audioCodec: string | null;
  /** True when a full decode pass reported no errors. */
  decodedCleanly: boolean;
}

/**
 * Inspect a video file with FFmpeg: parse stream info and run a full
 * decode pass to prove the file is readable.
 */
export async function probeVideo(filePath: string, opts: RunOptions = {}): Promise<VideoProbe> {
  // Pass 1: info parse (also proves ffmpeg can open the container).
  const info = await runFfmpeg(["-i", filePath, "-f", "null", "-"], opts);
  const lines = info.stderr.split(/\r?\n/);

  const durationLine = lines.find((l) => l.includes("Duration:"));
  const durationMatch = durationLine?.match(/Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (!durationMatch) {
    throw new RenderError("Could not parse video duration", "probe", durationLine);
  }
  const durationSec =
    Number(durationMatch[1]) * 3600 + Number(durationMatch[2]) * 60 + Number(durationMatch[3]);

  const videoLine = lines.find((l) => l.includes("Video:"));
  const dimMatch = videoLine?.match(/,\s(\d{2,5})x(\d{2,5})\b/);
  if (!dimMatch) {
    throw new RenderError("Could not parse video dimensions", "probe", videoLine);
  }
  const fpsMatch = videoLine?.match(/(\d+(?:\.\d+)?)\s*fps/);

  const codecMatch = videoLine?.match(/Video:\s*([a-z0-9_]+)/);

  const audioLine = lines.find((l) => l.includes("Audio:"));
  const audioMatch = audioLine?.match(/Audio:\s*([a-z0-9_]+)/);

  // Pass 2: strict decode — at error verbosity, any corrupt frame prints.
  const decode = await runFfmpeg(["-v", "error", "-i", filePath, "-f", "null", "-"], opts);
  const decodeErrors = decode.stderr.trim();

  return {
    durationSec: Number(durationSec.toFixed(3)),
    width: Number(dimMatch[1]),
    height: Number(dimMatch[2]),
    codec: codecMatch?.[1] ?? "unknown",
    fps: fpsMatch ? Number(fpsMatch[1]) : 0,
    audioCodec: audioMatch?.[1] ?? null,
    decodedCleanly: decodeErrors.length === 0,
  };
}

/** Extract a single PNG frame at `atSec` (accurate input seeking). */
export async function extractFrame(
  filePath: string,
  atSec: number,
  outPng: string,
  opts: RunOptions = {}
): Promise<void> {
  await runFfmpeg(
    ["-v", "error", "-ss", String(atSec), "-i", filePath, "-frames:v", "1", "-y", outPng],
    opts
  );
}
