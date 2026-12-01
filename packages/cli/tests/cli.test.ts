/**
 * ReelSpec CLI tests — both in-process (runCli) and real process spawns
 * of the built dist/bin.js, asserting actual exit codes.
 * All fixtures live in per-test temp dirs; no network, no API keys.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCli, EXIT, type CliEnv } from "../src/cli";

const execFileP = promisify(execFile);
const BIN = path.join(__dirname, "..", "dist", "cjs", "bin.js");
const CLI_PKG = path.join(__dirname, "..", "package.json");

const VALID_SPEC = {
  version: 1,
  output: { format: "mp4", aspectRatio: "9:16", fps: 30 },
  scenes: [
    { type: "clip", durationSec: 2, prompt: "cli test scene one", narration: "hello from the cli" },
    { type: "clip", durationSec: 2, prompt: "cli test scene two" },
    { type: "clip", durationSec: 2, prompt: "cli test scene three" },
  ],
};

interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
}

function makeEnv(cwd: string): CliEnv & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return {
    cwd,
    log: (l) => out.push(l),
    error: (l) => err.push(l),
    out,
    err,
  };
}

async function runBin(args: string[], cwd: string): Promise<RunResult> {
  try {
    const { stdout, stderr } = await execFileP(process.execPath, [BIN, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof e.code === "number" ? e.code : -1,
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
    };
  }
}

async function expectMp4(filePath: string): Promise<void> {
  const st = await stat(filePath);
  expect(st.isFile()).toBe(true);
  expect(st.size).toBeGreaterThan(1000);
  const buf = await readFile(filePath);
  expect(buf.subarray(4, 8).toString("latin1")).toBe("ftyp"); // real ISO-BMFF MP4
}

describe("CLI (in-process runCli)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "reelspec-cli-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("validate: valid JSON → exit 0 with scene/aspect/duration report", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["validate", "video.json"], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("✓ Valid ReelSpec");
    expect(env.out.join("\n")).toContain("Scenes: 3");
    expect(env.out.join("\n")).toContain("Aspect ratio: 9:16");
    expect(env.out.join("\n")).toContain("Duration: 6s");
    expect(env.err).toHaveLength(0);
  });

  it("validate: does not modify the input file", async () => {
    const file = path.join(dir, "video.json");
    const before = JSON.stringify(VALID_SPEC);
    await writeFile(file, before);
    await runCli(["validate", "video.json"], makeEnv(dir));
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("validate: tolerates a UTF-8 BOM (Windows-edited files)", async () => {
    await writeFile(path.join(dir, "bom.json"), "\uFEFF" + JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["validate", "bom.json"], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("✓ Valid ReelSpec");
  });

  it("validate: invalid JSON → exit 4 with readable error", async () => {
    await writeFile(path.join(dir, "bad.json"), "{ not json !!");
    const env = makeEnv(dir);
    const code = await runCli(["validate", "bad.json"], env);
    expect(code).toBe(EXIT.JSON);
    expect(env.err.join("\n")).toContain("Invalid JSON");
    expect(env.err.join("\n")).not.toContain("at Object."); // no stack trace
  });

  it("validate: invalid ReelSpec → exit 5 with issue list", async () => {
    await writeFile(path.join(dir, "spec.json"), JSON.stringify({ version: 1 }));
    const env = makeEnv(dir);
    const code = await runCli(["validate", "spec.json"], env);
    expect(code).toBe(EXIT.VALIDATION);
    expect(env.err.join("\n")).toContain("Invalid ReelSpec");
    expect(env.err.join("\n")).toContain("scenes");
  });

  it("validate: missing file → exit 3 with path", async () => {
    const env = makeEnv(dir);
    const code = await runCli(["validate", "nope.json"], env);
    expect(code).toBe(EXIT.FILE);
    expect(env.err.join("\n")).toContain("File not found");
    expect(env.err.join("\n")).toContain("nope.json");
  });

  it("render: valid spec → exit 0 and a real MP4 in ./reelspec-output", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["render", "video.json"], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("✓ Rendered");
    expect(env.out.join("\n")).toContain("Scenes: 3");
    await expectMp4(path.join(dir, "reelspec-output", "video.mp4"));
  }, 120_000);

  it("render: --out flag selects the output directory", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["render", "video.json", "--out", "custom-out"], env);
    expect(code).toBe(EXIT.OK);
    await expectMp4(path.join(dir, "custom-out", "video.mp4"));
  }, 120_000);

  it("render: invalid input → exit 5, no MP4 created", async () => {
    await writeFile(path.join(dir, "spec.json"), JSON.stringify({ version: 1 }));
    const env = makeEnv(dir);
    const code = await runCli(["render", "spec.json"], env);
    expect(code).toBe(EXIT.VALIDATION);
    expect(env.err.join("\n")).toContain("Invalid ReelSpec");
    await expect(
      stat(path.join(dir, "reelspec-output", "spec.mp4")).then(
        () => true,
        () => false
      )
    ).resolves.toBe(false);
  });

  it("render: invalid scene type → exit 5 with validation error, no stack trace", async () => {
    // Unsupported scene type fails validation in loadSpec (exit 5).
    await writeFile(
      path.join(dir, "img.json"),
      JSON.stringify({ scenes: [{ type: "image", durationSec: 2, source: "https://x.com/a.png" }] })
    );
    const env = makeEnv(dir);
    const code = await runCli(["render", "img.json"], env);
    expect(code).toBe(EXIT.VALIDATION);
    expect(env.err.join("\n")).toContain("Invalid ReelSpec");
    expect(env.err.join("\n")).not.toContain("    at "); // no stack frames
  });

  it("--help → exit 0 listing real commands", async () => {
    const env = makeEnv(dir);
    const code = await runCli(["--help"], env);
    expect(code).toBe(EXIT.OK);
    const text = env.out.join("\n");
    expect(text).toContain("reelspec validate <file>");
    expect(text).toContain("reelspec render <file>");
    expect(text).toContain("reelspec --version");
  });

  it("--version → exit 0 printing the package.json version", async () => {
    const pkg = JSON.parse(await readFile(CLI_PKG, "utf8")) as { version: string };
    const env = makeEnv(dir);
    const code = await runCli(["--version"], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("")).toBe(pkg.version);
  });

  it("no args → help, exit 0", async () => {
    const env = makeEnv(dir);
    const code = await runCli([], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("Usage:");
  });

  it("unknown command → exit 2", async () => {
    const env = makeEnv(dir);
    const code = await runCli(["frobnicate"], env);
    expect(code).toBe(EXIT.USAGE);
    expect(env.err.join("\n")).toContain("Unknown command: frobnicate");
  });

  it("missing file argument → exit 2", async () => {
    const env = makeEnv(dir);
    expect(await runCli(["validate"], env)).toBe(EXIT.USAGE);
    expect(await runCli(["render"], env)).toBe(EXIT.USAGE);
    expect(env.err.join("\n")).toContain("Missing <file>");
  });

  it("unknown option → exit 2", async () => {
    const env = makeEnv(dir);
    const code = await runCli(["render", "x.json", "--frobnicate"], env);
    expect(code).toBe(EXIT.USAGE);
    expect(env.err.join("\n")).toContain("Unknown option: --frobnicate");
  });

  it("render with --tts-provider mock → exit 0 and renders", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["render", "video.json", "--tts-provider", "mock"], env);
    expect(code).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("TTS: mock");
    expect(env.out.join("\n")).toContain("Audio: enabled");
  }, 120_000);

  it("render with --tts-provider openai and no key → exit 6 with clear error", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    delete process.env.OPENAI_API_KEY;
    const code = await runCli(["render", "video.json", "--tts-provider", "openai"], env);
    expect(code).toBe(EXIT.RENDER);
    expect(env.err.join("\n")).toContain("OPENAI_API_KEY");
  });

  it("render with --tts-provider=openai (equals syntax) and no key → exit 6", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    delete process.env.OPENAI_API_KEY;
    const code = await runCli(["render", "video.json", "--tts-provider=openai"], env);
    expect(code).toBe(EXIT.RENDER);
    expect(env.err.join("\n")).toContain("OPENAI_API_KEY");
  });

  it("render with invalid --tts-provider value → exit 2", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);
    const code = await runCli(["render", "video.json", "--tts-provider", "elevenlabs"], env);
    expect(code).toBe(EXIT.USAGE);
    expect(env.err.join("\n")).toContain("Invalid value");
  });

  it("render with existing output and no --force → exit 6", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);

    // First render succeeds
    const code1 = await runCli(["render", "video.json"], env);
    expect(code1).toBe(EXIT.OK);

    // Second render without --force should fail
    const code2 = await runCli(["render", "video.json"], env);
    expect(code2).toBe(EXIT.RENDER);
    expect(env.err.join("\n")).toContain("already exists");
  }, 120_000);

  it("render with existing output and --force → exit 0", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const env = makeEnv(dir);

    // First render succeeds
    const code1 = await runCli(["render", "video.json"], env);
    expect(code1).toBe(EXIT.OK);

    // Second render with --force should succeed
    const code2 = await runCli(["render", "video.json", "--force"], env);
    expect(code2).toBe(EXIT.OK);
    expect(env.out.join("\n")).toContain("✓ Rendered");
  }, 120_000);
});

describe("CLI (spawned dist/bin.js — real exit codes)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "reelspec-cli-spawn-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("--help exits 0 and prints usage", async () => {
    const r = await runBin(["--help"], dir);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("ReelSpec");
    expect(r.stdout).toContain("reelspec render <file>");
  });

  it("--version exits 0 and prints the package version", async () => {
    const pkg = JSON.parse(await readFile(CLI_PKG, "utf8")) as { version: string };
    const r = await runBin(["--version"], dir);
    expect(r.code).toBe(0);
    expect(r.stdout.trim()).toBe(pkg.version);
  });

  it("validate on a valid file exits 0", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const r = await runBin(["validate", "video.json"], dir);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("✓ Valid ReelSpec");
  });

  it("validate on broken JSON exits 4", async () => {
    await writeFile(path.join(dir, "bad.json"), "{{{");
    const r = await runBin(["validate", "bad.json"], dir);
    expect(r.code).toBe(4);
    expect(r.stderr).toContain("Invalid JSON");
  });

  it("validate on a missing file exits 3", async () => {
    const r = await runBin(["validate", "missing.json"], dir);
    expect(r.code).toBe(3);
    expect(r.stderr).toContain("File not found");
  });

  it("render produces a real MP4 and exits 0", async () => {
    await writeFile(path.join(dir, "video.json"), JSON.stringify(VALID_SPEC));
    const r = await runBin(["render", "video.json"], dir);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("✓ Rendered");
    await expectMp4(path.join(dir, "reelspec-output", "video.mp4"));
  }, 120_000);

  it("render with missing file exits 3", async () => {
    const r = await runBin(["render", "missing.json"], dir);
    expect(r.code).toBe(3);
    expect(r.stderr).toContain("File not found");
  });

  it("no args prints help and exits 0", async () => {
    const r = await runBin([], dir);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain("Usage:");
  });
});
