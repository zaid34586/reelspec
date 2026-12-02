# ReelSpec

**Declarative short-video generation library for Node.js/TypeScript.**

ReelSpec turns a JSON/TypeScript specification into a real MP4 video — designed for
short-form content (Reels, Shorts, TikTok). It runs entirely on your machine with
**zero required API keys**: the built-in mock provider synthesizes clips locally with
FFmpeg, so the full pipeline works offline in development and CI.

> **Status:** the V1 render pipeline is implemented and tested — spec →
> synthetic clips → FFmpeg assembly → word-level caption burn-in → MP4, with Mock
> TTS (zero-key) and OpenAI TTS provider options, usable from the command line or
> as a library. Real video providers and other TTS providers are not implemented yet
> (see [Roadmap](#roadmap)).

## Features (working today)

- **CLI** — `reelspec validate <file>` and `reelspec render <file>` (see below)
- **Declarative spec** — describe your video as JSON/TypeScript, validated by Zod
- **Zero-key local rendering** — MockProvider generates deterministic synthetic clips
  with FFmpeg (no AI API, no network)
- **Word-level captions** — ASS output with per-word timing, burned into the MP4
- **Local storage** — `FileStorage` for filesystem-backed artifact storage (FFmpeg needs real paths)
- **Provider abstraction** — the render pipeline consumes the `VideoProvider` and `TtsProvider` interfaces,
  so real providers slot in later without changing your spec
- **Cost limits** — optional `cost.limits` (max per clip / max total) enforced at render
- **TypeScript first** — full type safety, strict mode, `.d.ts` shipped

## Requirements

- Node.js ≥ 20
- **FFmpeg** available locally, resolved in this order:
  1. `REELSPEC_FFMPEG` environment variable (explicit path to the binary)
  2. the [`ffmpeg-static`](https://www.npmjs.com/package/ffmpeg-static) package, if you installed it
  3. `ffmpeg` on your system `PATH`

**FFmpeg licensing:** FFmpeg is licensed under the GNU LGPL v2.1 or later.
ReelSpec does not bundle or distribute FFmpeg; users are responsible for
installing it themselves and complying with its license.

## Installation

Published on npm — install the library and the CLI (the CLI provides the
`reelspec` binary):

```bash
npm install @reelspec/core reelspec-cli
```

To develop from a clone of this repository instead:

```bash
pnpm install
pnpm build                       # emits dist/cjs (CJS) and dist/esm (ESM)
node packages/cli/dist/cjs/bin.js --help   # CLI from source tree
```

or consume the built packages directly via `file:` or a local tarball (`npm pack`).

## Quick Start

Install both packages:

```bash
npm install @reelspec/core@0.0.1 reelspec-cli@0.0.1
```

Create a ReelSpec JSON file (`reel.json`):

```json
{
  "version": 1,
  "output": { "format": "mp4", "aspectRatio": "9:16", "fps": 30 },
  "scenes": [
    { "type": "clip", "durationSec": 2, "prompt": "Cinematic product reveal", "narration": "Meet our product." },
    { "type": "clip", "durationSec": 2, "prompt": "Close-up detail shot", "narration": "Designed with precision." }
  ]
}
```

Validate:

```bash
npx reelspec validate reel.json
```

Render:

```bash
npx reelspec render reel.json --out ./reelspec-output
```

This produces `reelspec-output/reel.mp4` — a 4-second 9:16 MP4 with H.264 video,
AAC audio, and burned-in word-level captions. Verify with FFmpeg:

```bash
ffmpeg -i reelspec-output/reel.mp4
```

For a complete example with `clip` and `color` scenes, see
[examples/basic-reel/](examples/basic-reel/).

## CLI

The `reelspec` CLI wraps the library — zero API keys, no network, no database.

```bash
reelspec validate video.json   # validate a ReelSpec JSON file
reelspec render video.json     # render it to an MP4 (local FFmpeg, mock provider)
reelspec --help                # usage
reelspec --version             # CLI version
```

From this repository (before global install):

```bash
node packages/cli/dist/cjs/bin.js --help
# or: pnpm reelspec -- --help
```

**Example `video.json`:**

```json
{
  "version": 1,
  "output": { "format": "mp4", "aspectRatio": "9:16", "fps": 30 },
  "scenes": [
    { "type": "clip", "durationSec": 3, "prompt": "Cinematic product reveal", "narration": "Meet our product." },
    { "type": "clip", "durationSec": 3, "prompt": "Close-up detail shot", "narration": "Designed with precision." },
    { "type": "clip", "durationSec": 2, "prompt": "Beauty shot", "narration": "Link in bio." }
  ]
}
```

**TTS provider selection:** The mock TTS provider is used by default (zero-key,
zero-network). To use OpenAI TTS, set `OPENAI_API_KEY` and pass `--tts-provider openai`:

```bash
reelspec render video.json --tts-provider mock        # default, no key needed
reelspec render video.json --tts-provider openai        # requires OPENAI_API_KEY
```

**Output location:** `render` writes to `./reelspec-output/<file>.mp4` relative to your
current directory by default; override with `--out <dir>`. Example:

```bash
reelspec render video.json --out ./my-output
```

**Overwrite protection:** if the output file already exists, `render` exits with
code `6` instead of overwriting it. Pass `--force` to overwrite intentionally:

```bash
reelspec render video.json --out ./my-output --force
```

**Exit codes:** `0` success · `1` unexpected internal error · `2` usage error ·
`3` file error (missing/unreadable) · `4` invalid JSON · `5` invalid ReelSpec ·
`6` render failure (includes TTS provider setup failures).

## Quick Start (library)

```typescript
import { renderReel, type ReelSpec } from "@reelspec/core";

const spec: ReelSpec = {
  version: 1,
  output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
  scenes: [
    {
      type: "clip",
      durationSec: 4,
      prompt: "Cinematic 9:16 shot of the product, dramatic reveal",
      narration: "Meet our amazing product.",
    },
    {
      type: "clip",
      durationSec: 4,
      prompt: "Close-up detail shot, studio lighting",
      narration: "Designed with precision.",
    },
    {
      type: "clip",
      durationSec: 3,
      prompt: "Beauty shot with space for captions",
      narration: "Check the link for details.",
    },
  ],
};

// No API keys: MockProvider + local FFmpeg do the work.
const result = await renderReel(spec, { outputKey: "renders/demo.mp4" });

console.log(result.outputPath);   // absolute path to the finished MP4
console.log(result.durationSec);  // probed duration
console.log(result.captions);     // { enabled: true, wordCount: 12, ... }
```

## Render API

```typescript
renderReel(spec: unknown, options?: RenderOptions): Promise<RenderOutput>
```

`RenderOptions`:

| Option | Default | Purpose |
|---|---|---|
| `storage` | fresh `FileStorage` in a temp dir | filesystem-backed artifact storage (FFmpeg needs real paths) |
| `provider` | `MockProvider` + FFmpeg synthesizer | any `VideoProvider` returning `videoBytes` |
| `ttsProvider` | `MockTtsProvider` (zero-key, zero-network) | any `TtsProvider` returning audio bytes |
| `workDir` | OS temp dir (`mkdtemp`) | scratch directory for intermediates |
| `outputKey` | `"renders/reel.mp4"` | storage key of the final MP4 |
| `onProgress` | – | `(pct, stage) => void` progress callback |
| `ffmpegTimeoutMs` | `120000` | per-command FFmpeg timeout |

`RenderOutput` reports: `outputPath`, `storageKey`, `durationSec` (probed),
`width`/`height`, `sceneCount`, `clipCount`, `costUsd`, `captions`
(`enabled`, `path`, `wordCount`), `audioEnabled` (boolean), `timings`
(total/clip/assemble/caption/probe ms), `workDir`, plus a generic `stats` bag.
It extends the queue's `RenderResult`, so it can be passed straight to
`MemoryQueue.complete()`.

Failures throw `RenderError` with the failing stage and FFmpeg stderr details.

## Architecture (what actually runs)

```
ReelSpec (validated)
   ↓
scene requests (ClipRequest per scene)
   ↓
MockProvider  →  FFmpeg lavfi synthesizer  →  synthetic clip files (H.264)
   ↓
FFmpeg concat (cut joins only)
   ↓
MockTtsProvider  →  per-scene audio → FFmpeg duration-match → concat → narration audio
   ↓
word-level ASS captions (from scene narration) → libass burn-in
   ↓
FFmpeg mix: video + narration audio → final MP4
   ↓
final MP4 → FFmpeg probe (duration/dimensions + clean-decode check)
```

Scene types `clip` and `color` are rendered. Scene types `image`/`text` and
transitions other than `cut` are rejected at validation with a clear error.
Background music is not implemented: unknown keys such as `backgroundMusic`
are currently ignored (stripped by the schema) rather than rejected — do not
rely on them.

## Providers

| Provider | Type | Status |
|----------|------|--------|
| Mock (local FFmpeg synthesis) | Video | **Working** — zero config, zero key |
| OpenAI TTS | Audio | **Working** — requires `OPENAI_API_KEY`, not default |
| Mock TTS (local FFmpeg sine) | Audio | **Working** — default, zero key |
| Veo, Kling, Pika, Runway, … | Video | Planned — not implemented |
| ElevenLabs, … | TTS | Planned — not implemented |

The pipeline only depends on the `VideoProvider` and `TtsProvider` interfaces,
so real providers are additive — no changes to `renderReel()` required.

## Storage

```typescript
import { FileStorage, renderReel } from "@reelspec/core";

const storage = new FileStorage("./artifacts");
const out = await renderReel(spec, { storage, outputKey: "renders/reel.mp4" });
```

`FileStorage` is for filesystem-backed artifact storage. FFmpeg requires real
file paths, so `FileStorage` is the only storage backend that can be used with
`renderReel()`.

## Roadmap

Not implemented yet (future phases): real video providers (Veo, Kling, etc.),
ElevenLabs and other TTS providers, provider resolver, transitions/effects,
background music/audio mixing, persistent storage adapters, thumbnails, clip
cache wiring.

## License

MIT
