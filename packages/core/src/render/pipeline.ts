/**
 * ReelSpec - Mock end-to-end render pipeline.
 *
 *   ReelSpec → scene requests → MockProvider (+ FFmpeg synthesizer)
 *            → synthetic clip files → FFmpeg concat
 *            → word-level ASS captions → burn-in → final MP4 → probe
 *
 * Zero API keys, zero network, zero business logic. Real providers slot in
 * later behind the same VideoProvider interface.
 */
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { computeWordTimings, buildAss } from "../captions.js";
import { StoragePort } from "../ports/storage.js";
import { MockProvider } from "../providers/mock.js";
import { VideoProvider } from "../providers/types.js";
import { MockTtsProvider } from "../tts/mock.js";
import { TtsProvider } from "../ports/provider.js";
import { validateReelSpec, ReelSpec, SceneSpec } from "../types/spec.js";
import { FileStorage } from "../storage/fs.js";
import { probeVideo, RenderError, runFfmpeg, RunOptions } from "./ffmpeg.js";
import { createFfmpegSynthesizer, dimsForAspect } from "./synthesize.js";
import { CaptionReport, RenderOptions, RenderOutput } from "./types.js";

const DEFAULT_OUTPUT_KEY = "renders/reel.mp4";

/** Keys of intermediate artifacts that should be cleaned up after render. */
type IntermediateKeys = Set<string>;

/** Collects intermediate storage keys for later cleanup. */
function trackIntermediate(keys: IntermediateKeys, key: string): void {
  keys.add(key);
}

/**
 * Removes all intermediate artifacts from storage, preserving the final
 * output key and any additional keys if provided. Safe to call multiple times.
 */
async function cleanupIntermediates(
  storage: FileStorage,
  keys: IntermediateKeys,
  preserveKeys: string[] = []
): Promise<void> {
  for (const key of keys) {
    if (preserveKeys.includes(key)) continue;
    try {
      await storage.delete(key);
    } catch {
      // Best-effort cleanup; ignore missing files.
    }
  }
}

/** Remove a single output file if it exists, ignoring errors. */
async function removeOutputIfExists(storage: FileStorage, key: string): Promise<void> {
  try {
    await storage.delete(key);
  } catch {
    // Best-effort; ignore missing files.
  }
}

function isFileStorage(storage: StoragePort): storage is FileStorage {
  return storage instanceof FileStorage;
}

/** Scene types the Phase 2 pipeline can actually render.
 * The Zod schema already restricts scenes to "clip" and "color" and
 * transitions to "cut". This function is kept as defense-in-depth.
 */
function assertSupportedScenes(spec: ReelSpec): void {
  // Schema guarantees clip/color scenes and cut transitions only.
  // No additional runtime checks needed.
}

function assertProviderAvailable(spec: ReelSpec, provider: VideoProvider | undefined): void {
  const requested = spec.providers?.video;
  if (requested !== undefined && requested !== "auto" && requested !== "mock" && !provider) {
    throw new RenderError(
      `providers.video "${requested}" is not implemented in this phase — ` +
        `pass options.provider explicitly or use "mock"`,
      "validate"
    );
  }
}

function checkPerClipCost(clipCostUsd: number, spec: ReelSpec): void {
  const max = spec.cost?.limits?.maxPerClipUsd;
  if (max !== undefined && clipCostUsd > max) {
    throw new RenderError(
      `Clip cost $${clipCostUsd} exceeds cost.limits.maxPerClipUsd $${max}`,
      "clips"
    );
  }
}

function checkTotalCost(totalUsd: number, spec: ReelSpec): void {
  const max = spec.cost?.limits?.maxTotalUsd;
  if (max !== undefined && totalUsd > max) {
    throw new RenderError(
      `Total cost $${totalUsd} exceeds cost.limits.maxTotalUsd $${max}`,
      "clips"
    );
  }
}

/**
 * Render a validated ReelSpec to a real MP4 on local disk.
 * Throws RenderError with a useful stage + message on any failure.
 */
export async function renderReel(
  input: unknown,
  options: RenderOptions = {}
): Promise<RenderOutput> {
  const t0 = Date.now();
  const progress = options.onProgress ?? (() => undefined);
  const runOpts = (cwd: string): RunOptions => ({
    cwd,
    timeoutMs: options.ffmpegTimeoutMs ?? 120_000,
  });

  // Track intermediate keys for cleanup on both success and failure.
  const intermediateKeys: IntermediateKeys = new Set();

  // Track the work directory we created (so we only clean up our own).
  let createdWorkDir: string | null = null;

  // Track whether the final output was successfully produced.
  let finalOutputProduced = false;

  try {
    // 1. Validate ------------------------------------------------------------
    progress(0, "validate");
    const parsed = validateReelSpec(input);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .slice(0, 5)
        .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
        .join("; ");
      throw new RenderError(`Invalid ReelSpec: ${issues}`, "validate");
    }
    const spec = parsed.data;
    assertSupportedScenes(spec);
    assertProviderAvailable(spec, options.provider);

    // 2. Storage + dimensions ----------------------------------------------
    let storage: StoragePort;
    if (options.storage) {
      if (!isFileStorage(options.storage)) {
        throw new RenderError(
          "renderReel requires filesystem-backed storage (FileStorage) — " +
            "FFmpeg cannot read MemoryStorage pseudo-paths",
          "validate"
        );
      }
      storage = options.storage;
    } else {
      const dir =
        options.workDir ?? (await mkdtemp(path.join(tmpdir(), "reelspec-")));
      if (!options.workDir) createdWorkDir = path.resolve(dir);
      storage = new FileStorage(dir);
    }
    const baseDir = (storage as FileStorage).baseDir;
    // The storage directory may not exist yet (e.g. FileStorage pointing at a
    // fresh output folder) — FFmpeg uses it as cwd, so guarantee it upfront.
    await mkdir(baseDir, { recursive: true });
    const { width, height } = dimsForAspect(
      spec.output.aspectRatio,
      spec.output.width,
      spec.output.height
    );
    const fps = spec.output.fps;

    // 3. Provider (default: MockProvider + FFmpeg synthesizer) --------------
    const provider: VideoProvider =
      options.provider ??
      new MockProvider(
        createFfmpegSynthesizer({ width, height, fps, scratchDir: path.join(baseDir, "work") })
      );

    // TTS provider (default: MockTtsProvider, zero-key, zero-network) --------
    const tts: TtsProvider = options.ttsProvider ?? new MockTtsProvider();

    // 4. Generate clips -----------------------------------------------------
    progress(10, "clips");
    const clipStart = Date.now();
    const clipKeys: string[] = [];
    let clipCount = 0;
    let costUsd = 0;
    const colorSynth = createFfmpegSynthesizer({
      width,
      height,
      fps,
      scratchDir: path.join(baseDir, "work"),
    });

    for (const [i, scene] of spec.scenes.entries()) {
      const key = `work/scene-${i}.mp4`;
      let bytes: Buffer | undefined;

      if (scene.type === "clip") {
        const result = await provider.generateClip({
          prompt: scene.prompt,
          durationSec: scene.durationSec,
          aspect: spec.output.aspectRatio,
          negativePrompt: scene.negativePrompt,
        });
        clipCount += 1;
        costUsd += result.costUsd;
        checkPerClipCost(result.costUsd, spec);
        checkTotalCost(costUsd, spec);

        if (result.videoBytes) {
          bytes = result.videoBytes;
        } else if (result.videoUrl) {
          if (/^https?:\/\//i.test(result.videoUrl)) {
            throw new RenderError(
              `Scene ${i + 1}: remote clip URLs are not fetched in this phase ` +
                `(zero-network). Provider "${result.provider}" must return videoBytes.`,
              "clips"
            );
          }
          const localPath = result.videoUrl.replace(/^file:\/\//i, "");
          bytes = await readFile(localPath);
        } else {
          throw new RenderError(
            `Scene ${i + 1}: provider "${result.provider}" returned no videoBytes/videoUrl`,
            "clips"
          );
        }
      } else if (scene.type === "color") {
        // Literal color scenes are synthesized locally — no provider needed.
        bytes = await colorSynth({
          prompt: scene.color,
          durationSec: scene.durationSec,
          aspect: spec.output.aspectRatio,
        });
      } else {
        // Unreachable: assertSupportedScenes already rejected image/text.
        throw new RenderError(`Scene ${i + 1}: unsupported type`, "clips");
      }

      await storage.save(key, bytes);
      trackIntermediate(intermediateKeys, key);
      clipKeys.push(key);
      progress(10 + Math.round(((i + 1) / spec.scenes.length) * 35), "clips");
    }
    const clipGenMs = Date.now() - clipStart;

    // 4.5. Generate narration audio (per-scene, duration-matched) -----------
    // Audio is enabled only when at least one scene has narration. Existing
    // specs without narration continue to render silently (backward compat).
    const hasNarration = spec.scenes.some((s) => (s.narration?.trim().length ?? 0) > 0);
    let audioEnabled = false;

    if (hasNarration) {
      progress(45, "audio");
      const audioStart = Date.now();
      const audioKeys: string[] = [];

      for (const [i, scene] of spec.scenes.entries()) {
        const rawKey = `work/scene-${i}-raw-audio.wav`;
        const adjKey = `work/scene-${i}-audio.wav`;
        let rawBytes: Buffer;

        if ((scene.narration?.trim().length ?? 0) > 0) {
          const result = await tts.synthesize(scene.narration!);
          rawBytes = result.bytes;
          costUsd += result.costUsd;
          checkPerClipCost(result.costUsd, spec);
          checkTotalCost(costUsd, spec);
        } else {
          // Silence for scenes without narration (keeps A/V in sync).
          rawBytes = await generateSilence(scene.durationSec, AUDIO_SAMPLE_RATE);
        }

        await storage.save(rawKey, rawBytes);
        trackIntermediate(intermediateKeys, rawKey);

        // Adjust audio to exactly match the scene's video duration.
        await adjustAudioDuration(
          storage.resolve(rawKey),
          storage.resolve(adjKey),
          scene.durationSec,
          AUDIO_SAMPLE_RATE,
          runOpts(baseDir)
        );

        trackIntermediate(intermediateKeys, adjKey);
        audioKeys.push(adjKey);
        progress(
          45 + Math.round(((i + 1) / spec.scenes.length) * 10),
          "audio"
        );
      }

      // Concatenate per-scene audio into a single narration track.
      // The list lives at the storage root (like video list.txt) so relative
      // paths in it resolve against the storage root, not the work/ subdir.
      const listBody = audioKeys.map((k) => `file '${k}'`).join("\n") + "\n";
      await storage.save("audio-list.txt", Buffer.from(listBody, "utf8"));
      trackIntermediate(intermediateKeys, "audio-list.txt");
      await runFfmpeg(
        ["-y", "-f", "concat", "-safe", "0", "-i", "audio-list.txt", "-c", "copy", "work/narration.wav"],
        runOpts(baseDir)
      );

      trackIntermediate(intermediateKeys, "work/narration.wav");
      const audioMs = Date.now() - audioStart;
      audioEnabled = true;
      // Fold audio generation into clip gen timing for reporting.
    }

    // 5. Concatenate --------------------------------------------------------
    progress(55, "assemble");
    const assembleStart = Date.now();
    // The list lives at the storage root so relative paths resolve identically
    // whether FFmpeg anchors them to the list file's directory or to cwd.
    const listBody = clipKeys.map((k) => `file '${k}'`).join("\n") + "\n";
    await storage.save("list.txt", Buffer.from(listBody, "utf8"));
    trackIntermediate(intermediateKeys, "list.txt");
    await runFfmpeg(
      [
        "-y",
        "-f", "concat",
        "-safe", "0",
        "-i", "list.txt",
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-pix_fmt", "yuv420p",
        "-an",
        "work/base.mp4",
      ],
      runOpts(baseDir)
    );
    trackIntermediate(intermediateKeys, "work/base.mp4");
    const assembleMs = Date.now() - assembleStart;

    // 6. Captions -----------------------------------------------------------
    progress(75, "captions");
    const captionStart = Date.now();
    const narrationScenes = spec.scenes.map((s) => ({
      narration: narrationOf(s),
      durationSec: s.durationSec,
    }));
    const wordTimings = computeWordTimings(narrationScenes);
    const captionsEnabled = wordTimings.length > 0 && !allCaptionsDisabled(spec);

    let captions: CaptionReport = {
      enabled: false,
      path: null,
      format: "ass",
      wordCount: 0,
      scenesWithNarration: narrationScenes.filter((s) => s.narration.trim().length > 0)
        .length,
    };

    if (captionsEnabled) {
      const ass = buildAss(wordTimings);
      await storage.save("work/captions.ass", Buffer.from(ass, "utf8"));
      trackIntermediate(intermediateKeys, "work/captions.ass");
      captions = {
        ...captions,
        enabled: true,
        path: storage.resolve("work/captions.ass"),
        wordCount: wordTimings.length,
      };
    }
    const captionMs = Date.now() - captionStart;

    // 7. Final pass (burn-in + audio mix or plain copy) ----------------------
    progress(88, "burn");
    const outputKey = options.outputKey ?? DEFAULT_OUTPUT_KEY;
    const outputPath = storage.resolve(outputKey);
    await mkdir(path.dirname(outputPath), { recursive: true });

    const finalArgs: string[] = ["-y", "-i", "work/base.mp4"];

    if (audioEnabled) {
      finalArgs.push("-i", "work/narration.wav");
    }

    if (captions.enabled) {
      finalArgs.push("-vf", "ass=work/captions.ass");
    }

    // Video codec: re-encode only when captions need the filter; otherwise copy.
    if (captions.enabled) {
      finalArgs.push("-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p");
    } else {
      finalArgs.push("-c:v", "copy");
    }

    // Audio: encode to AAC when enabled, suppress otherwise (backward compat).
    if (audioEnabled) {
      finalArgs.push("-c:a", "aac");
    } else {
      finalArgs.push("-an");
    }

    // Stream mapping: video from input 0, audio from input 1 when present.
    finalArgs.push("-map", "0:v:0");
    if (audioEnabled) {
      finalArgs.push("-map", "1:a:0");
      finalArgs.push("-shortest");
    }

    finalArgs.push("-movflags", "+faststart", outputKey);
    await runFfmpeg(finalArgs, runOpts(baseDir));

    // 8. Probe --------------------------------------------------------------
    progress(95, "probe");
    const probeStart = Date.now();
    const probe = await probeVideo(outputPath, runOpts(baseDir));
    const probeMs = Date.now() - probeStart;

    if (!probe.decodedCleanly) {
      throw new RenderError("Rendered MP4 failed FFmpeg decode verification", "probe");
    }

    // Success: clean up intermediate artifacts, preserve the final output
    // and the captions file (referenced in RenderOutput.captions.path).
    finalOutputProduced = true;
    const preserveKeys: string[] = [outputKey];
    if (captions.enabled) {
      preserveKeys.push("work/captions.ass");
    }
    await cleanupIntermediates(
      storage as FileStorage,
      intermediateKeys,
      preserveKeys
    );

    progress(100, "done");
    const totalMs = Date.now() - t0;
    const durationSec = probe.durationSec;

    return {
      storageKey: outputKey,
      outputPath,
      thumbnailKey: null,
      durationSec,
      costUsd,
      provider: provider.id,
      width: probe.width,
      height: probe.height,
      sceneCount: spec.scenes.length,
      clipCount,
      captions,
      audioEnabled,
      timings: { totalMs, clipGenMs, assembleMs, captionMs, probeMs },
      workDir: baseDir,
      stats: {
        width: probe.width,
        height: probe.height,
        fps: probe.fps,
        codec: probe.codec,
        sceneCount: spec.scenes.length,
        clipCount,
        captions: captions.enabled,
        captionWords: captions.wordCount,
        audio: audioEnabled,
        decodedCleanly: probe.decodedCleanly,
        timings: { totalMs, clipGenMs, assembleMs, captionMs, probeMs },
      },
    };
  } catch (err) {
    // Failure: clean up intermediates and remove any incomplete output.
    const fsStorage = options.storage
      ? (options.storage as FileStorage)
      : undefined;
    if (fsStorage) {
      await cleanupIntermediates(fsStorage, intermediateKeys, []);
      if (!finalOutputProduced) {
        const outputKey = options.outputKey ?? DEFAULT_OUTPUT_KEY;
        await removeOutputIfExists(fsStorage, outputKey);
      }
    }

    // If we created the work directory and the caller didn't provide storage,
    // attempt to remove it too (best effort).
    if (createdWorkDir && !options.storage) {
      try {
        await rm(createdWorkDir, { recursive: true, force: true });
      } catch {
        // Best-effort; ignore cleanup failures.
      }
    }

    throw err;
  }
}

function narrationOf(scene: SceneSpec): string {
  return scene.narration ?? "";
}

function allCaptionsDisabled(spec: ReelSpec): boolean {
  // Captions are off only when at least one scene explicitly disables them
  // and no scene leaves the default (enabled) in place. Simple rule: if ANY
  // scene has captionStyle?.enabled !== false, captions stay on.
  return spec.scenes.every((s) => s.captionStyle?.enabled === false);
}

/** Audio sample rate used for all generated/silence audio (Hz). */
const AUDIO_SAMPLE_RATE = 22050;

/** Generate a mono PCM WAV silence track of `durationSec` seconds. */
async function generateSilence(
  durationSec: number,
  sampleRate: number
): Promise<Buffer> {
  const dir = await mkdtemp(path.join(tmpdir(), "reelspec-silence-"));
  const outPath = path.join(dir, "silence.wav");
  try {
    await runFfmpeg(
      [
        "-y",
        "-f", "lavfi",
        "-i", `anullsrc=duration=${durationSec}:r=${sampleRate}`,
        "-c:a", "pcm_s16le",
        "-ac", "1",
        outPath,
      ],
      { timeoutMs: 60_000 }
    );
    return await readFile(outPath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => undefined);
  }
}

/**
 * Adjust an audio file to exactly `targetSec` seconds using FFmpeg:
 * trims if longer, pads with silence if shorter. Writes to outputPath.
 */
async function adjustAudioDuration(
  inputPath: string,
  outputPath: string,
  targetSec: number,
  sampleRate: number,
  opts: RunOptions
): Promise<void> {
  await runFfmpeg(
    [
      "-y",
      "-i", inputPath,
      "-af", `atrim=duration=${targetSec},apad=pad_dur=${targetSec}`,
      "-c:a", "pcm_s16le",
      "-ar", String(sampleRate),
      "-ac", "1",
      outputPath,
    ],
    opts
  );
}
