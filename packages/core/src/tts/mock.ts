/**
 * ReelSpec - Mock TTS provider (zero-key, zero-network).
 *
 * Generates a deterministic synthetic audio artifact using FFmpeg's lavfi
 * sine source. The same text always produces the same audio (duration and
 * frequency are derived from the text content), so the pipeline is fully
 * reproducible on CI with no API keys, no network, and no commercial TTS.
 *
 * The audio is not realistic speech — it is a valid PCM audio stream whose
 * purpose is to exercise the complete audio pipeline (generate → concat →
 * mix → MP4) end-to-end. Real TTS providers implement the same TtsProvider
 * interface and slot in without changing the render pipeline.
 */
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { RenderError, runFfmpeg } from "../render/ffmpeg.js";
import { TtsProvider } from "../ports/provider.js";

/** Estimated speaking rate (words per second), matches captions.ts. */
const WORDS_PER_SEC = 2.6;
/** Minimum audio duration for very short text (avoids zero-length audio). */
const MIN_DURATION_SEC = 0.5;
/** Audio sample rate (Hz) — matches what the pipeline expects. */
const SAMPLE_RATE = 22050;
/** Mono audio. */
const CHANNELS = 1;

/** Frequency range for deterministic "voice" variation (Hz). */
const MIN_FREQ = 150;
const MAX_FREQ = 400;

/** Turns text into a deterministic frequency within [MIN_FREQ, MAX_FREQ]. */
function textToFrequency(text: string): number {
  const h = createHash("sha256").update(text).digest();
  const span = MAX_FREQ - MIN_FREQ;
  return MIN_FREQ + (h[0] % span);
}

/** Estimates audio duration from word count, clamped to a sane minimum. */
function estimateDurationSec(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return Math.max(MIN_DURATION_SEC, words.length / WORDS_PER_SEC);
}

export class MockTtsProvider implements TtsProvider {
  readonly id = "mock";

  /**
   * Synthesize text into a mono PCM WAV audio buffer.
   * Duration is estimated from word count; frequency is derived from a hash
   * of the text so different text sounds different, but the same text always
   * produces identical output.
   */
  async synthesize(text: string): Promise<{ bytes: Buffer; costUsd: number }> {
    if (!text || !text.trim()) {
      throw new RenderError("MockTts: cannot synthesize empty text", "tts");
    }

    const durationSec = estimateDurationSec(text);
    const frequency = textToFrequency(text);

    const dir = await mkdtemp(path.join(tmpdir(), "reelspec-tts-"));
    const outPath = path.join(dir, `tts-${process.pid}.wav`);

    try {
      await runFfmpeg(
        [
          "-y",
          "-f", "lavfi",
          "-i", `sine=frequency=${frequency}:duration=${durationSec}`,
          "-c:a", "pcm_s16le",
          "-ar", String(SAMPLE_RATE),
          "-ac", String(CHANNELS),
          outPath,
        ],
        { timeoutMs: 60_000 }
      );
      const bytes = await readFile(outPath);
      return { bytes, costUsd: 0 };
    } catch (err) {
      if (err instanceof RenderError) {
        throw err;
      }
      throw new RenderError(
        `Mock TTS synthesis failed: ${(err as Error).message}`,
        "tts"
      );
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }
}
