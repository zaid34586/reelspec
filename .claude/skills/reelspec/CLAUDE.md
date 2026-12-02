# ReelSpec Skill

Use this skill to help users create, validate, and render ReelSpec specs using the ReelSpec CLI and library.

## About ReelSpec

ReelSpec is a declarative short-video generation library for Node.js/TypeScript. It turns a JSON/TypeScript specification (ReelSpec) into a real MP4 video — designed for short-form content (Reels, Shorts, TikTok). It runs entirely on the user's machine with zero required API keys: the built-in mock provider synthesizes clips locally with FFmpeg.

**Package:** `@reelspec/core@0.0.1` and `reelspec-cli@0.0.1` on npm
**Repository:** https://github.com/zaid34586/reelspec

## Supported V1 Features (DO NOT claim anything beyond this)

### Scene types
- `clip` — synthetic clip generated from a text prompt
- `color` — solid-color scene

### Aspect ratios
- `9:16`, `16:9`, `1:1`

### TTS providers
- `mock` — deterministic synthetic audio (default, zero-key)
- `openai` — requires `OPENAI_API_KEY` environment variable

### Output format
- MP4 (h264 video, AAC audio when narration is present)

### Cost limits
- Optional `cost.limits.maxPerClipUsd` and `maxTotalUsd`

## Commands

### `reelspec validate <file>`
Validates a ReelSpec JSON file. Exits 0 on success, non-zero on failure.

### `reelspec render <file>`
Renders a ReelSpec JSON file to an MP4. Uses Mock TTS by default (zero-key).

Options:
- `--out <dir>` — Output directory (default: `./reelspec-output`)
- `--tts-provider mock\|openai` — TTS provider (default: `mock`)
- `--force` — Overwrite existing output file

### `reelspec --help`
Shows usage information.

### `reelspec --version`
Prints the CLI version.

## How to Create a ReelSpec

A ReelSpec is a JSON object with these fields:

```json
{
  "version": 1,
  "output": {
    "format": "mp4",
    "aspectRatio": "9:16",
    "fps": 30
  },
  "scenes": [
    {
      "type": "clip",
      "durationSec": 2,
      "prompt": "Cinematic product reveal",
      "narration": "Meet our amazing product."
    },
    {
      "type": "color",
      "durationSec": 1,
      "color": "#FF0000",
      "narration": "Link in bio."
    }
  ]
}
```

Key fields:
- `version` — Must be `1`
- `output.format` — `"mp4"`
- `output.aspectRatio` — `"9:16"`, `"16:9"`, or `"1:1"` (default `"9:16"`)
- `output.fps` — Number between 15 and 60 (default `30`)
- `scenes[]` — Array of scene objects (minimum 1, maximum 12)

Each scene must have:
- `type` — `"clip"` or `"color"`
- `durationSec` — Number between 0.5 and 30
- For `clip` scenes: `prompt` (non-empty string)
- For `color` scenes: `color` (hex string like `"#FF0000"`)
- Optional for any scene: `narration` (string) — text for captions/audio

## Workflow

1. **Create the spec:** Write a JSON file following the schema above.
2. **Validate:** `npx reelspec validate <file>`
3. **Render:** `npx reelspec render <file> --out ./reelspec-output`
4. **Verify:** The output MP4 will be at `reelspec-output/<filename>.mp4`

## Example

See `examples/basic-reel/reel.json` for a complete working example:

```json
{
  "version": 1,
  "output": { "format": "mp4", "aspectRatio": "9:16", "fps": 30 },
  "scenes": [
    { "type": "clip", "durationSec": 2, "prompt": "Cinematic product reveal", "narration": "Meet our amazing product." },
    { "type": "clip", "durationSec": 2, "prompt": "Close-up detail shot", "narration": "Designed with precision." },
    { "type": "color", "durationSec": 1, "color": "#FF0000", "narration": "Link in bio." }
  ]
}
```

## Using OpenAI TTS

By default, the mock TTS provider is used (synthetic tones, no API key required). To use OpenAI TTS:

1. Set `OPENAI_API_KEY` environment variable
2. Run: `npx reelspec render reel.json --tts-provider openai`

## Errors

The CLI exits with non-zero codes on failure:
- Exit 3: File error (missing/unreadable)
- Exit 4: Invalid JSON
- Exit 5: Invalid ReelSpec (schema validation failed)
- Exit 6: Render failure (FFmpeg error, TTS error, etc.)

Always print the full error message — it contains useful debugging information.

## Explicitly NOT Supported (Do NOT Suggest These)

- Scene types: `image`, `text`
- Transitions: `crossfade`, `slide` (only `cut` is supported)
- Background music (`globals.backgroundMusic`)
- TTS providers: ElevenLabs, or any provider other than `mock`/`openai`
- Video providers: Veo, Kling, Pika, Runway, or any provider other than `mock`/`auto`
- Caption formats: SRT (only ASS is supported)
- Caption styling: fontSize, color, position, outline (only `enabled` is honored)
- Remote clip URLs (must return videoBytes, not URLs)
- Real AI-generated video (mock provider creates solid-color synthetic clips)
- Real speech (mock TTS generates synthetic tones, not realistic speech)
