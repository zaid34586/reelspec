# Contributing to ReelSpec

Thank you for your interest in contributing to ReelSpec! This document outlines
how to report issues, suggest enhancements, and submit pull requests.

## Getting Started

1. Clone the repository:
   ```bash
   git clone https://github.com/zaid34586/reelspec.git
   cd reelspec
   ```

2. Install dependencies:
   ```bash
   pnpm install
   ```

3. Build the packages:
   ```bash
   pnpm build
   ```

4. Run tests:
   ```bash
   pnpm test
   ```

## Reporting Issues

When reporting a bug, please include:

- ReelSpec version (`node packages/cli/dist/cjs/bin.js --version`)
- Node.js version (`node --version`)
- Operating system
- FFmpeg version (`ffmpeg -version`)
- A minimal ReelSpec JSON that reproduces the issue
- Expected vs. actual behavior

## Submitting Pull Requests

1. Fork the repository and create a feature branch from `master`.
2. Make your changes.
3. Ensure all tests pass: `pnpm test`
4. Ensure typecheck passes: `pnpm typecheck`
5. Ensure build passes: `pnpm build`
6. Ensure npm pack is clean: `pnpm --filter @reelspec/core pack --dry-run` and `pnpm --filter reelspec-cli pack --dry-run`
7. Submit a pull request with a clear description of your changes.

CI (GitHub Actions) runs typecheck, tests, build, and `npm pack` dry-runs on
Ubuntu and Windows with Node.js 20 for pushes and pull requests to `master`.

## Coding Standards

- TypeScript strict mode is enabled; all new code must typecheck cleanly.
- Use 2-space indentation.
- Prefer named exports over default exports.
- Document public APIs with JSDoc comments.
- No external API keys, network calls, or cloud services in core code.

## Semantic Versioning

ReelSpec follows [Semantic Versioning](https://semver.org/):

- **0.x** — Development version. Breaking changes may occur in any release.
- **1.0.0** — First stable release. Public API is frozen for minor/patch changes.
- **1.x.y** — Patch: bug fixes, no API changes.
- **1.y.z** — Minor: backward-compatible new features.
- **x.y.z** (x > 1) — Major: breaking API changes.

Until version 1.0.0, the public API is considered unstable and may change
without a major version bump.

## License

By contributing to ReelSpec, you agree that your contributions will be licensed
under the MIT License.

## Code of Conduct

Please read and follow our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please read our [Security Policy](SECURITY.md) before reporting vulnerabilities.
