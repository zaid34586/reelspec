/**
 * ReelSpec CLI - command runner.
 * Returns a deterministic exit code instead of calling process.exit(),
 * so every path is unit-testable. The bin entry maps the code to exit.
 *
 * Exit codes:
 *   0 success · 1 unexpected internal error · 2 usage error ·
 *   3 file error · 4 invalid JSON · 5 invalid ReelSpec · 6 render failure
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  RenderError,
  VideoProviderError,
  renderReel,
  validateReelSpec,
  FileStorage,
} from "@reelspec/core";
import { HELP_TEXT, parseArgs } from "./args.js";
import { OpenAITtsProvider } from "@reelspec/core";
import { MockTtsProvider } from "@reelspec/core";

export const EXIT = {
  OK: 0,
  UNEXPECTED: 1,
  USAGE: 2,
  FILE: 3,
  JSON: 4,
  VALIDATION: 5,
  RENDER: 6,
} as const;

export interface CliEnv {
  /** Base directory for resolving relative file/output paths. */
  cwd: string;
  log: (line: string) => void;
  error: (line: string) => void;
  /** Overrides the version read from package.json (tests). */
  version?: string;
}

function defaultEnv(): CliEnv {
  return {
    cwd: process.cwd(),
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  };
}

/** Version comes from this package's package.json (single source). Walks up
 * from __dirname so it works whether the CLI is loaded from source
 * (.../packages/cli/src/cli.ts) or from compiled output
 * (.../packages/cli/dist/cjs/bin.js, or node_modules/reelspec-cli/dist/cjs/bin.js). */
function findPackageJson(startDir: string): string | undefined {
  let dir = startDir;
  const root = path.parse(dir).root;
  while (dir !== root) {
    const candidate = path.join(dir, "package.json");
    if (existsSync(candidate)) return candidate;
    const next = path.dirname(dir);
    if (next === dir) break;
    dir = next;
  }
  return undefined;
}

function packageVersion(): string {
  try {
    const pkgPath = findPackageJson(__dirname);
    if (!pkgPath) return "0.0.0";
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version?: string };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

type LoadResult =
  | { ok: true; spec: unknown }
  | { ok: false; code: number; message: string };

/** Read + parse + validate a spec file. Never modifies the file. */
function loadSpec(file: string, env: CliEnv): LoadResult {
  const abs = path.resolve(env.cwd, file);

  let raw: string;
  try {
    raw = readFileSync(abs, "utf8");
    // Tolerate a UTF-8 BOM (Windows editors add one) — JSON.parse rejects it.
    if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    if (e.code === "ENOENT") {
      return { ok: false, code: EXIT.FILE, message: `File not found: ${abs}` };
    }
    if (e.code === "EISDIR") {
      return { ok: false, code: EXIT.FILE, message: `Not a file: ${abs}` };
    }
    return {
      ok: false,
      code: EXIT.FILE,
      message: `Cannot read ${abs}: ${e.message}`,
    };
  }

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch (err) {
    return {
      ok: false,
      code: EXIT.JSON,
      message: `Invalid JSON in ${abs}: ${(err as Error).message}`,
    };
  }

  const parsed = validateReelSpec(json);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .slice(0, 10)
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    return {
      ok: false,
      code: EXIT.VALIDATION,
      message: `Invalid ReelSpec in ${abs}:\n${issues}`,
    };
  }

  return { ok: true, spec: parsed.data };
}

function formatSeconds(sec: number): string {
  const rounded = Math.round(sec * 10) / 10;
  return `${rounded}s`;
}

async function cmdValidate(file: string, env: CliEnv): Promise<number> {
  const loaded = loadSpec(file, env);
  if (!loaded.ok) {
    env.error(`✗ ${loaded.message}`);
    return loaded.code;
  }

  const spec = loaded.spec as {
    scenes: Array<{ durationSec: number }>;
    output: { aspectRatio: string };
  };
  const totalSec = spec.scenes.reduce((n, s) => n + s.durationSec, 0);

  env.log("✓ Valid ReelSpec");
  env.log(`Scenes: ${spec.scenes.length}`);
  env.log(`Aspect ratio: ${spec.output.aspectRatio}`);
  env.log(`Duration: ${formatSeconds(totalSec)}`);
  return EXIT.OK;
}

async function cmdRender(file: string, outDir: string | undefined, ttsProviderName: "mock" | "openai" | undefined, force: boolean | undefined, env: CliEnv): Promise<number> {
  const loaded = loadSpec(file, env);
  if (!loaded.ok) {
    env.error(`✗ ${loaded.message}`);
    return loaded.code;
  }

  const outAbs = path.resolve(env.cwd, outDir ?? "./reelspec-output");
  const baseName = path.basename(file, path.extname(file)) || "reel";
  const outputKey = `${baseName}.mp4`;
  const storage = new FileStorage(outAbs);

  // Check for existing output unless --force is specified.
  if (!force) {
    const exists = await storage.exists(outputKey);
    if (exists) {
      env.error(`✗ Output already exists: ${storage.resolve(outputKey)}`);
      env.error("  Use --force to overwrite.");
      return EXIT.RENDER;
    }
  }

  // Resolve TTS provider: default mock, or OpenAI when explicitly requested.
  let ttsProvider;
  try {
    ttsProvider = ttsProviderName === "openai"
      ? new OpenAITtsProvider()
      : new MockTtsProvider();
  } catch (err) {
    const e = err as Error;
    env.error(`✗ TTS provider setup failed: ${e.message}`);
    return EXIT.RENDER;
  }

  const started = Date.now();
  let result;
  try {
    result = await renderReel(loaded.spec, { storage, outputKey, ttsProvider });
  } catch (err) {
    if (err instanceof RenderError || err instanceof VideoProviderError) {
      env.error(`✗ Render failed: ${err.message}`);
      return EXIT.RENDER;
    }
    throw err; // unexpected → handled by runCli as internal error
  }

  const elapsed = ((Date.now() - started) / 1000).toFixed(1);
  env.log(`✓ Rendered ${result.outputPath}`);
  const codec = typeof result.stats.codec === "string" ? result.stats.codec : "h264";
  env.log(
    `Duration: ${formatSeconds(result.durationSec)} · Resolution: ${result.width}x${result.height} (${codec})`
  );
  env.log(`Scenes: ${result.sceneCount} · Provider clips: ${result.clipCount}`);
  env.log(
    `Captions: ${result.captions.enabled ? `${result.captions.wordCount} words` : "disabled"}`
  );
  env.log(
    `Audio: ${result.audioEnabled ? "enabled" : "disabled"} · TTS: ${ttsProvider.id}`
  );
  env.log(`Time: ${elapsed}s`);
  return EXIT.OK;
}

/** Run the CLI. Returns the process exit code; never throws for user errors. */
export async function runCli(argv: string[], env: CliEnv = defaultEnv()): Promise<number> {
  try {
    const parsed = parseArgs(argv);
    if (!parsed.ok) {
      env.error(`✗ ${parsed.message}`);
      return EXIT.USAGE;
    }

    const { command, file, outDir, ttsProvider, force } = parsed.args;

    if (command === "help") {
      env.log(HELP_TEXT);
      return EXIT.OK;
    }
    if (command === "version") {
      env.log(env.version ?? packageVersion());
      return EXIT.OK;
    }
    if (command === "validate") {
      return await cmdValidate(file!, env);
    }
    return await cmdRender(file!, outDir, ttsProvider, force, env);
  } catch (err) {
    // Unexpected internal error — keep it distinguishable (stack shown).
    const e = err as Error;
    env.error(`✗ Unexpected internal error: ${e.message}`);
    if (e.stack) env.error(e.stack);
    return EXIT.UNEXPECTED;
  }
}
