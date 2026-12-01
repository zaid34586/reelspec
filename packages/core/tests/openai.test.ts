/**
 * Phase 5B tests: OpenAITtsProvider — mocked HTTP, no real API calls.
 * Tests verify provider behavior deterministically without touching the
 * OpenAI network API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpenAITtsProvider } from "../src/tts/openai";

// Mock fetch globally for all tests in this file.
const mockFetch = vi.fn() as ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  mockFetch.mockReset();
  delete process.env.OPENAI_API_KEY;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function mockFetchResponse(
  status: number,
  body: unknown,
  contentType = "application/json"
): Response {
  const bodyStr = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(bodyStr, {
    status,
    headers: { "content-type": contentType },
  });
}

function mockFetchAudio(audioBytes: Uint8Array): Response {
  return new Response(audioBytes, {
    status: 200,
    headers: { "content-type": "audio/mpeg" },
  });
}

describe("OpenAITtsProvider", () => {
  it("has provider id 'openai'", () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    const tts = new OpenAITtsProvider();
    expect(tts.id).toBe("openai");
  });

  it("throws when no API key is set", () => {
    delete process.env.OPENAI_API_KEY;
    expect(() => new OpenAITtsProvider()).toThrow("OPENAI_API_KEY");
  });

  it("accepts apiKey from options", () => {
    delete process.env.OPENAI_API_KEY;
    const tts = new OpenAITtsProvider({ apiKey: "sk-test-abc" });
    expect(tts.id).toBe("openai");
  });

  it("synthesizes audio successfully from mocked fetch", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    const audioBytes = new Uint8Array([0xff, 0xfb, 0x90, 0x44, 0x00]); // fake MP3-ish bytes
    mockFetch.mockResolvedValue(mockFetchAudio(audioBytes));

    const tts = new OpenAITtsProvider();
    const result = await tts.synthesize("hello world");

    expect(result.costUsd).toBeGreaterThan(0);
    expect(result.bytes).toBeInstanceOf(Buffer);
    expect(Buffer.from(result.bytes).equals(Buffer.from(audioBytes))).toBe(true);

    // Verify fetch was called with the right shape.
    const call = mockFetch.mock.calls[0];
    expect(call[0]).toBe("https://api.openai.com/v1/audio/speech");
    const opts = call[1] as { method: string; headers: Record<string, string>; body: string };
    expect(opts.method).toBe("POST");
    const payload = JSON.parse(opts.body);
    expect(payload.input).toBe("hello world");
    expect(payload.model).toBe("tts-1");
    expect(payload.voice).toBe("alloy");
    expect(opts.headers.Authorization).toBe("Bearer test-key-123");
    expect(opts.headers["Content-Type"]).toBe("application/json");
  });

  it("uses custom model and voice", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockResolvedValue(mockFetchAudio(new Uint8Array([1, 2, 3])));

    const tts = new OpenAITtsProvider({ model: "tts-1-hd", voice: "nova" });
    await tts.synthesize("test");

    const call = mockFetch.mock.calls[0];
    const payload = JSON.parse((call[1] as { body: string }).body);
    expect(payload.model).toBe("tts-1-hd");
    expect(payload.voice).toBe("nova");
  });

  it("rejects unsupported model", () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    expect(() => new OpenAITtsProvider({ model: "invalid-model" as any })).toThrow(
      "unsupported model"
    );
  });

  it("throws on empty text", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("")).rejects.toThrow();
    await expect(tts.synthesize("   ")).rejects.toThrow();
  });

  it("handles 401 authentication failure", async () => {
    process.env.OPENAI_API_KEY = "bad-key";
    mockFetch.mockResolvedValue(
      mockFetchResponse(401, { error: { message: "Invalid API key" } })
    );

    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("hello")).rejects.toThrow("Invalid API key");
  });

  it("handles 429 rate limit", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockResolvedValue(
      mockFetchResponse(429, { error: { message: "Rate limit reached" } })
    );

    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("hello")).rejects.toThrow("Rate limit reached");
  });

  it("handles generic HTTP error", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockResolvedValue(mockFetchResponse(500, { error: { message: "server error" } }));

    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("hello")).rejects.toThrow("server error");
  });

  it("handles empty audio response", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockResolvedValue(
      new Response(new Uint8Array(0), { status: 200, headers: { "content-type": "audio/mpeg" } })
    );

    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("hello")).rejects.toThrow("empty audio response");
  });

  it("handles network failure", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockRejectedValue(new Error("DNS lookup failed"));

    const tts = new OpenAITtsProvider();
    await expect(tts.synthesize("hello")).rejects.toThrow("network request failed");
  });

  it("does not expose API key in error messages", async () => {
    process.env.OPENAI_API_KEY = "sk-secret-key-12345";
    mockFetch.mockResolvedValue(mockFetchResponse(401, { error: { message: "Invalid key" } }));

    const tts = new OpenAITtsProvider();
    try {
      await tts.synthesize("hello");
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).not.toContain("sk-secret-key-12345");
    }
  });

  it("calculates cost based on input length", async () => {
    process.env.OPENAI_API_KEY = "test-key-123";
    mockFetch.mockResolvedValue(mockFetchAudio(new Uint8Array([1, 2, 3])));

    const tts = new OpenAITtsProvider({ model: "tts-1" });
    const result = await tts.synthesize("hello world"); // 11 chars

    // tts-1: $0.015 per 1K chars → 11/1000 * 0.015 = 0.000165
    expect(result.costUsd).toBeCloseTo(0.000165, 7);
  });
});
