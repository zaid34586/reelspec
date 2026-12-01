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

### Planned for V1

- GitHub repository creation
- npm publication
- CI workflow
- CONTRIBUTING, SECURITY, CODE_OF_CONDUCT documentation
- CHANGELOG maintenance
