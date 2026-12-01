/**
 * MockProvider — development/demo stand-in when no real provider is configured.
 * Produces a deterministic synthetic clip result so the full pipeline
 * (clips → assemble → captions) can run end-to-end without spend.
 *
 * Zero-key by construction. An optional `synthesizer` can be injected (the
 * render pipeline wires in the local FFmpeg synthesizer) so the mock also
 * returns real video bytes — still with no AI API, no network, no keys.
 */
import { ClipRequest, ClipResult, VideoProvider } from "./types.js";

/** Turns a clip request into raw video bytes (e.g. the FFmpeg synthesizer). */
export type ClipSynthesizer = (req: ClipRequest) => Promise<Buffer>;

export class MockProvider implements VideoProvider {
  readonly id = "mock";
  private readonly synthesizer?: ClipSynthesizer;

  constructor(synthesizer?: ClipSynthesizer) {
    this.synthesizer = synthesizer;
  }

  async generateClip(req: ClipRequest): Promise<ClipResult> {
    const result: ClipResult = {
      provider: this.id,
      costUsd: 0,
      metadata: {
        mock: true,
        prompt: req.prompt,
        durationSec: req.durationSec,
        aspect: req.aspect,
        note: "Synthetic clip — configure a real provider (Veo, Kling, etc.) for actual video generation.",
      },
    };

    if (this.synthesizer) {
      result.videoBytes = await this.synthesizer(req);
    }

    return result;
  }
}
