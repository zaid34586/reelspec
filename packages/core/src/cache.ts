/**
 * ReelSpec - Clip cache key.
 * Content-addressed cache: same prompt + provider + duration + aspect = same clip.
 * Enables clip reuse when script edits don't change the visual prompt.
 */
import { createHash } from "node:crypto";

export interface ClipCacheKey {
  provider: string;
  prompt: string;
  durationSec: number;
  aspect: string;
}

export function clipPromptHash(key: ClipCacheKey): string {
  return createHash("sha256")
    .update([key.provider, key.prompt, String(key.durationSec), key.aspect].join("|"))
    .digest("hex");
}