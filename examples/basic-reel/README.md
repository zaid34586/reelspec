# ReelSpec Basic Example

A minimal working example using only the public ReelSpec API and mock providers.
Zero API keys required.

## Prerequisites

- Node.js >= 20
- FFmpeg installed on your system (or set `REELSPEC_FFMPEG` environment variable)
  - FFmpeg is licensed under GNU LGPL v2.1+; it is not bundled with ReelSpec

## Install

```bash
npm install @reelspec/core@0.0.1 reelspec-cli@0.0.1
```

## Validate

```bash
npx reelspec validate reel.json
```

## Render

```bash
npx reelspec render reel.json --out ./reelspec-output
```

This produces `reelspec-output/reel-spec.mp4` — a 5-second 9:16 MP4 with:

- 2 synthetic video clips (clip scenes)
- 1 solid-color scene (color scene)
- Mock TTS narration burned as captions
- AAC audio stream

## Verify with FFmpeg

```bash
ffmpeg -i reelspec-output/reel-spec.mp4
```

Expected output:
- Video: h264, 1080x1920, 30 fps
- Audio: aac, mono
- Duration: 5.00s

## Using OpenAI TTS

Set your OpenAI API key:

```bash
export OPENAI_API_KEY="sk-..."
npx reelspec render reel.json --tts-provider openai
```

## Limitations

- Mock video provider generates solid-color synthetic clips (not real AI video)
- Mock TTS generates synthetic audio tones (not realistic speech)
- Scene types `image` and `text` are not supported in v0.0.1
- Transitions other than `cut` are not supported in v0.0.1
- Background music is not supported in v0.0.1
