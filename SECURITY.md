# Security Policy

## Supported Versions

| Version | Supported          |
|---------|--------------------|
| 0.0.1   | :white_check_mark: |
| < 0.0.1 | :x:                |

## Reporting a Vulnerability

ReelSpec is a client-side video rendering library. It does not handle user
authentication, store credentials, or communicate with external services by
default. The only external service integration is the optional OpenAI TTS
provider, which requires you to supply your own `OPENAI_API_KEY`.

### What is in scope

- Vulnerabilities in ReelSpec's own source code
- Path traversal or arbitrary file access through ReelSpec APIs
- Secret leakage in logs or error messages
- Shell injection through FFmpeg arguments

### What is out of scope

- Vulnerabilities in FFmpeg itself (report to the FFmpeg project)
- Vulnerabilities in third-party dependencies (report to the dependency maintainers)
- Misuse of your own `OPENAI_API_KEY`

### How to report

Please email the project maintainer at **mz7123272@gmail.com** (the verified
contact of the npm account that publishes the ReelSpec packages) with:

- A description of the vulnerability
- Steps to reproduce
- The ReelSpec version and environment (Node.js, OS, FFmpeg version)
- Suggested fix (if any)

We will acknowledge receipt within 7 business days and provide an initial
assessment within 14 business days.

## Security Practices

- ReelSpec never logs or returns API keys in error messages.
- All FFmpeg invocations use `spawn` with `shell: false` to prevent shell injection.
- `FileStorage` rejects path traversal outside the configured base directory.
- No secrets are stored in the repository.

## FFmpeg Licensing

ReelSpec requires FFmpeg to be installed on your system. FFmpeg is licensed
under the GNU Lesser General Public License (LGPL) version 2.1 or later.
ReelSpec does not bundle or distribute FFmpeg; users are responsible for
installing it themselves and complying with its license.
