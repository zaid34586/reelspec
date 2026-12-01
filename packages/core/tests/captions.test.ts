import { describe, expect, it } from "vitest";
import { assTime, buildAss, computeWordTimings } from "../src/captions";

describe("captions (word-level)", () => {
  const scenes = [
    { narration: "Meet the AeroRun earbuds today", durationSec: 4 },
    { narration: "Rated four point six out of five", durationSec: 5 },
    { narration: "Check the link for details", durationSec: 2.5 },
  ];

  it("covers every word within its scene window", () => {
    const timings = computeWordTimings(scenes);
    const wordCount = scenes.reduce(
      (n, s) => n + s.narration.split(/\s+/).filter(Boolean).length,
      0
    );
    expect(timings).toHaveLength(wordCount);

    let offset = 0;
    scenes.forEach((scene, i) => {
      const inScene = timings.filter((t) => t.sceneIndex === i);
      for (const t of inScene) {
        expect(t.startSec).toBeGreaterThanOrEqual(offset);
        expect(t.endSec).toBeLessThanOrEqual(offset + scene.durationSec + 0.001);
        expect(t.endSec).toBeGreaterThan(t.startSec);
      }
      offset += scene.durationSec;
    });
  });

  it("builds a valid ASS document with one dialogue per word", () => {
    const timings = computeWordTimings(scenes);
    const ass = buildAss(timings);
    expect(ass).toContain("[Script Info]");
    expect(ass).toContain("PlayResX: 1080");
    expect(ass).toContain("PlayResY: 1920");
    expect(ass.split("Dialogue:").length - 1).toBe(timings.length);
    expect(ass).toContain("MEET"); // uppercased caption text
  });

  it("formats ASS timestamps", () => {
    expect(assTime(0)).toBe("0:00:00.00");
    expect(assTime(65.5)).toBe("0:01:05.50");
    expect(assTime(3661.25)).toBe("1:01:01.25");
  });
});