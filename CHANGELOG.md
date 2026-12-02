# Changelog

All notable changes to ReelSpec will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.0.1] - 2026-12-01

### Added

- Initial release of ReelSpec core and CLI
- Declarative ReelSpec schema validated by Zod
- Mock video provider with FFmpeg lavfi color synthesizer
- Mock TTS provider with FFmpeg lavfi sine source (zero-key, deterministic)
- OpenAI TTS provider adapter (requires `OPENAI_API_KEY`)
- Word-level ASS caption burn-in via libass
- FFmpeg-based render pipeline: clip synthesis → concat → audio mix → caption burn-in → probe
- `renderReel()` programmatic API
- `validateReelSpec()` schema validation
- `FileStorage` filesystem-backed artifact storage
- `MemoryStorage` and `MemoryQueue` implementations
- CLI with `validate`, `render`, `--help`, `--version` commands
- CLI `--tts-provider mock|openai` option
- CLI `--force` overwrite option
- CJS and ESM builds for both packages
- Cost limits (`maxPerClipUsd`, `maxTotalUsd`)
- FFmpeg binary resolution via `REELSPEC_FFMPEG` env → `ffmpeg-static` → PATH
- Strict FFmpeg decode verification on rendered output

### Changed

- N/A (initial release)

### Deprecated

- N/A

### Removed

- N/A

### Fixed

- N/A

### Security

- API keys never logged or returned in error messages
- FFmpeg invoked with `shell: false` to prevent shell injection
- Path traversal protection in `FileStorage`

## [Unreleased]

### Changed

- README: corrected npm installation instructions (packages are published as
  `@reelspec/core` and `reelspec-cli`), documented `--force` and overwrite
  protection, and corrected the background-music behavior description
- README/example docs: corrected output filename to `reel.mp4`
- CONTRIBUTING: corrected default branch (`master`) and real clone URL
- SECURITY/CODE_OF_CONDUCT: added an actionable maintainer contact

### Fixed

- Root `pnpm reelspec` script now points at the built CLI entry
  (`packages/cli/dist/cjs/bin.js`)
- CI workflow now triggers on `master`, installs pnpm before configuring the
  pnpm cache, runs on Node 22.x/24.x (pnpm 11 requires Node >=22.13), and
  installs FFmpeg on both runners so render tests execute; dependency install
  is frozen
- Workspace/lockfile consistency: `pnpm install --frozen-lockfile` no longer
  rewrites repository files, and the CLI resolves the workspace
  `@reelspec/core` instead of the registry copy
- Packaging: `README.md` and `LICENSE` are now included in both packages
  (applies to the next npm release; the published 0.0.1 tarballs are unchanged)

### Planned for V1

- Real video providers (Veo, Kling, etc.) and additional TTS providers
- Transitions/effects and background music/audio mixing
- Persistent storage adapters, thumbnails, clip cache wiring
