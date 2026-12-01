/**
 * ReelSpec CLI - minimal argument parser (zero dependencies).
 * Supported: `validate <file>`, `render <file> [--out <dir>]`,
 * `--help`, `--version`.
 */

export type Command = "validate" | "render" | "help" | "version";

export interface CliArgs {
  command: Command;
  /** Input spec file (for validate/render). */
  file?: string;
  /** Output directory for render (default ./reelspec-output). */
  outDir?: string;
  /** TTS provider: "mock" (default, zero-key) or "openai" (requires OPENAI_API_KEY). */
  ttsProvider?: "mock" | "openai";
  /** Overwrite existing output file if it exists. Default false. */
  force?: boolean;
}

export type ParseResult =
  | { ok: true; args: CliArgs }
  | { ok: false; message: string };

const USAGE = "Usage: reelspec <validate|render> <file> [--out <dir>] [--tts-provider mock|openai]  (see: reelspec --help)";

export function parseArgs(argv: string[]): ParseResult {
  if (argv.length === 0) return { ok: true, args: { command: "help" } };

  // Global flags win wherever they appear.
  if (argv.includes("--help") || argv.includes("-h")) {
    return { ok: true, args: { command: "help" } };
  }
  if (argv.includes("--version") || argv.includes("-v")) {
    return { ok: true, args: { command: "version" } };
  }

  const [cmd, ...rest] = argv;

  if (cmd !== "validate" && cmd !== "render") {
    if (cmd.startsWith("-")) {
      return { ok: false, message: `Unknown option: ${cmd}\n${USAGE}` };
    }
    return { ok: false, message: `Unknown command: ${cmd}\n${USAGE}` };
  }

  let file: string | undefined;
  let outDir: string | undefined;
  let ttsProvider: "mock" | "openai" | undefined;
  let force = false;

  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];

    if (arg === "--out" || arg === "-o") {
      const value = rest[++i];
      if (!value || value.startsWith("-")) {
        return { ok: false, message: `Missing value for ${arg}\n${USAGE}` };
      }
      outDir = value;
      continue;
    }
    if (arg.startsWith("--out=")) {
      const value = arg.slice("--out=".length);
      if (!value) return { ok: false, message: `Missing value for --out\n${USAGE}` };
      outDir = value;
      continue;
    }
    if (arg === "--tts-provider") {
      const value = rest[++i];
      if (!value || value.startsWith("-")) {
        return { ok: false, message: `Missing value for ${arg}\n${USAGE}` };
      }
      if (value === "mock" || value === "openai") {
        ttsProvider = value;
      } else {
        return { ok: false, message: `Invalid value for ${arg}: ${value} (expected "mock" or "openai")\n${USAGE}` };
      }
      continue;
    }
    if (arg.startsWith("--tts-provider=")) {
      const value = arg.slice("--tts-provider=".length);
      if (value === "mock" || value === "openai") {
        ttsProvider = value;
      } else {
        return { ok: false, message: `Invalid value for ${arg}: ${value} (expected "mock" or "openai")\n${USAGE}` };
      }
      continue;
    }
    if (arg === "--force") {
      force = true;
      continue;
    }
    if (arg.startsWith("-")) {
      return { ok: false, message: `Unknown option: ${arg}\n${USAGE}` };
    }
    if (file !== undefined) {
      return { ok: false, message: `Unexpected extra argument: ${arg}\n${USAGE}` };
    }
    file = arg;
  }

  if (!file) {
    return { ok: false, message: `Missing <file> for '${cmd}'\n${USAGE}` };
  }

  return { ok: true, args: { command: cmd, file, outDir, ttsProvider, force } };
}

export const HELP_TEXT = `ReelSpec — declarative short-video generation with zero API keys.

Usage:
  reelspec validate <file>   Validate a ReelSpec JSON file
  reelspec render <file>     Render a ReelSpec JSON file to MP4 (local FFmpeg, mock provider)
  reelspec --help            Show this help
  reelspec --version         Show the CLI version

Options:
  -o, --out <dir>            Output directory for 'render' (default: ./reelspec-output)
      --tts-provider <name>  TTS provider: "mock" (default, zero-key) or "openai" (requires OPENAI_API_KEY)
      --force                Overwrite existing output file if it exists

Examples:
  reelspec validate video.json
  reelspec render video.json
  reelspec render video.json --out ./my-output
  reelspec render video.json --tts-provider mock
  reelspec render video.json --tts-provider openai
  reelspec render video.json --force

Requirements: Node.js >= 20 and FFmpeg on PATH (or REELSPEC_FFMPEG set).
No API keys, no network, no database are needed for the mock render pipeline.`;
