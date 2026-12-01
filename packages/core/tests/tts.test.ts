/**
 * Phase 5A tests: MockTtsProvider — deterministic, zero-key, zero-network
 * audio synthesis using FFmpeg's lavfi sine source.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { MockTtsProvider } from "../src/tts/mock";

describe("MockTtsProvider", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "reelspec-tts-test-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("synthesizes a valid WAV audio buffer from text", async () => {
    const tts = new MockTtsProvider();
    const result = await tts.synthesize("hello world");

    expect(result.costUsd).toBe(0);
    expect(result.bytes).toBeInstanceOf(Buffer);
    expect(result.bytes.length).toBeGreaterThan(0);

    // WAV files start with "RIFF" header
    const header = result.bytes.subarray(0, 4).toString("latin1");
    expect(header).toBe("RIFF");
  });

  it("is deterministic: same text produces identical output", async () => {
    const tts = new MockTtsProvider();
    const a = await tts.synthesize("deterministic test phrase");
    const b = await tts.synthesize("deterministic test phrase");

    expect(Buffer.compare(a.bytes, b.bytes)).toBe(0);
  });

  it("produces different audio for different text", async () => {
    const tts = new MockTtsProvider();
    const a = await tts.synthesize("first narration text");
    const b = await tts.synthesize("second narration text");

    // Different text → different frequency → different bytes
    expect(Buffer.compare(a.bytes, b.bytes)).not.toBe(0);
  });

  it("produces audio with duration proportional to word count", async () => {
    const tts = new MockTtsProvider();
    const short = await tts.synthesize("hi");
    const long = await tts.synthesize("this is a much longer piece of narration text with many words");

    // Longer text → longer audio → more bytes (same sample rate, PCM)
    expect(long.bytes.length).toBeGreaterThan(short.bytes.length);
  });

  it("throws on empty text", async () => {
    const tts = new MockTtsProvider();
    await expect(tts.synthesize("")).rejects.toThrow();
    await expect(tts.synthesize("   ")).rejects.toThrow();
  });

  it("has provider id 'mock'", () => {
    const tts = new MockTtsProvider();
    expect(tts.id).toBe("mock");
  });
});
