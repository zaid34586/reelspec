/**
 * ReelSpec - OpenAI TTS provider.
 *
 * Calls OpenAI's Text-to-Speech API (POST /v1/audio/speech) using Node's
 * built-in fetch. Returns the audio as a Buffer with an estimated cost.
 *
 * Zero provider-specific code leaks into the render pipeline — the pipeline
 * only knows about the generic TtsProvider interface. Real providers slot in
 * without changing renderReel().
 *
 * Requires OPENAI_API_KEY environment variable (or apiKey option).
 * Never logs, commits, or returns the API key.
 */
import { RenderError } from "../render/ffmpeg.js";
import { TtsProvider } from "../ports/provider.js";

const DEFAULT_MODEL = "tts-1";
const DEFAULT_VOICE = "alloy";
const BASE_URL = "https://api.openai.com/v1/audio/speech";

/** OpenAI TTS pricing per 1,000 input characters (publicly documented). */
const PRICE_PER_1K_CHARS: Record<string, number> = {
  "tts-1": 0.015,
  "tts-1-hd": 0.030,
};

export interface OpenAITtsOptions {
  /** TTS model: "tts-1" or "tts-1-hd". Default "tts-1". */
  model?: string;
  /** Voice: "alloy" | "echo" | "fable" | "onyx" | "nova" | "shimmer". Default "alloy". */
  voice?: string;
  /** API key. Defaults to OPENAI_API_KEY environment variable. */
  apiKey?: string;
}

export class OpenAITtsProvider implements TtsProvider {
  readonly id = "openai";
  private readonly apiKey: string;
  private readonly model: string;
  private readonly voice: string;

  constructor(opts: OpenAITtsOptions = {}) {
    this.apiKey = opts.apiKey ?? process.env.OPENAI_API_KEY ?? "";
    if (!this.apiKey) {
      throw new RenderError(
        "OpenAITtsProvider: OPENAI_API_KEY is not set. Set the environment variable or pass apiKey.",
        "tts"
      );
    }
    this.model = opts.model ?? DEFAULT_MODEL;
    this.voice = opts.voice ?? DEFAULT_VOICE;

    if (!(this.model in PRICE_PER_1K_CHARS)) {
      throw new RenderError(
        `OpenAITtsProvider: unsupported model "${this.model}"`,
        "tts"
      );
    }
  }

  /**
   * Synthesize text to speech via OpenAI TTS.
   * Returns MP3 audio bytes plus an estimated cost based on input length.
   * Throws RenderError on missing key, auth failure, rate limit, or network error.
   * Never exposes the API key in error messages.
   */
  async synthesize(text: string): Promise<{ bytes: Buffer; costUsd: number }> {
    if (!text || !text.trim()) {
      throw new RenderError("OpenAITts: cannot synthesize empty text", "tts");
    }

    let resp: Response;
    try {
      resp = await fetch(BASE_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: this.model,
          input: text,
          voice: this.voice,
          response_format: "mp3",
        }),
      });
    } catch (err) {
      throw new RenderError(
        `OpenAITts: network request failed: ${(err as Error).message}`,
        "tts"
      );
    }

    if (!resp.ok) {
      let detail = `HTTP ${resp.status}`;
      try {
        const errBody = await resp.text();
        const parsed = JSON.parse(errBody);
        detail = parsed.error?.message ?? detail;
      } catch {
        // Non-JSON error body — use status only.
      }
      throw new RenderError(
        `OpenAITts: TTS request failed: ${detail}`,
        "tts",
        `status: ${resp.status}`
      );
    }

    const arrayBuffer = await resp.arrayBuffer();
    const bytes = Buffer.from(arrayBuffer);

    if (bytes.length === 0) {
      throw new RenderError("OpenAITts: empty audio response", "tts");
    }

    const pricePer1K = PRICE_PER_1K_CHARS[this.model];
    const costUsd = Number(((text.length / 1000) * pricePer1K).toFixed(6));

    return { bytes, costUsd };
  }
}
