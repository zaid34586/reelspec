import { describe, expect, it } from "vitest";
import { SCENE_COUNT, SCENE_MAX_DURATION_SEC } from "../src/constants";
import { buildScenePrompt, NEGATIVE_PROMPT } from "../src/prompts";
import { generateScript, type ScriptContext } from "../src/scripts";
import { splitScriptIntoScenes } from "../src/scenes";

const richInput: ScriptContext = {
  title: "AeroRun Wireless Earbuds",
  price: "49.99",
  currency: "USD",
  category: "electronics",
  rating: "4.6",
  reviewCount: 1284,
};

const bareInput: ScriptContext = { title: "Classic Leather Wallet" };

describe("generateScript (no fake numbers)", () => {
  it("showcase: states price/rating only when real fields exist", () => {
    const doc = generateScript(richInput, "showcase");
    expect(doc.fullText).toContain("AeroRun Wireless Earbuds");
    expect(doc.fullText).toContain("$49.99");
    expect(doc.fullText).toContain("4.6");
    expect(doc.fullText).toContain("1284");
    expect(doc.points.length).toBeGreaterThanOrEqual(3);
    expect(doc.points.length).toBeLessThanOrEqual(4);
  });

  it("bare input: no invented price or ratings", () => {
    for (const mode of ["showcase", "listicle"] as const) {
      const doc = generateScript(bareInput, mode);
      expect(doc.fullText).not.toMatch(/\$\d/);
      expect(doc.fullText).not.toMatch(/\d\.\d out of 5/);
      expect(doc.fullText).not.toMatch(/\d+ reviews/);
    }
  });

  it("listicle points are numbered", () => {
    const doc = generateScript(richInput, "listicle");
    expect(doc.points[0]).toMatch(/^1\./);
    expect(doc.points[1]).toMatch(/^2\./);
    expect(doc.fullText).toContain("Quick list");
  });
});

describe("splitScriptIntoScenes", () => {
  it("produces 5–6 scenes, hook first and cta last", () => {
    const script = generateScript(richInput, "showcase");
    const { scenes, totalDurationSec } = splitScriptIntoScenes(script, richInput.title);
    expect(scenes.length).toBeGreaterThanOrEqual(SCENE_COUNT.min);
    expect(scenes.length).toBeLessThanOrEqual(SCENE_COUNT.max);
    expect(scenes[0].role).toBe("hook");
    expect(scenes[scenes.length - 1].role).toBe("cta");
    expect(scenes.map((s) => s.index)).toEqual(scenes.map((_, i) => i + 1));
    expect(totalDurationSec).toBeGreaterThan(0);
    expect(totalDurationSec).toBeLessThanOrEqual(SCENE_COUNT.max * SCENE_MAX_DURATION_SEC);
  });

  it("every scene respects the 8s cap and carries prompts", () => {
    const script = generateScript(richInput, "listicle");
    const { scenes } = splitScriptIntoScenes(script, richInput.title);
    for (const scene of scenes) {
      expect(scene.durationSec).toBeLessThanOrEqual(SCENE_MAX_DURATION_SEC);
      expect(scene.durationSec).toBeGreaterThanOrEqual(2);
      expect(scene.visualPrompt).toContain(richInput.title);
      expect(scene.visualPrompt).toContain("9:16");
      expect(scene.negativePrompt).toBe(NEGATIVE_PROMPT);
      expect(scene.captionText.length).toBeGreaterThan(0);
    }
  });

  it("pads short scripts up to 5 scenes by splitting long points", () => {
    const script = {
      mode: "showcase" as const,
      hook: "Take a close look at this everyday essential right here.",
      points: [
        "It is lightweight, portable, and comfortable to carry everywhere.",
        "The build quality feels solid and the price stays friendly.",
      ],
      cta: "Check the link for full details.",
      fullText: "",
    };
    const short = splitScriptIntoScenes(script, "Tiny Product");
    expect(short.scenes.length).toBeGreaterThanOrEqual(SCENE_COUNT.min);

    const full = splitScriptIntoScenes(generateScript(richInput, "showcase"), "X");
    expect(full.scenes.length).toBeLessThanOrEqual(SCENE_COUNT.max);
  });

  it("handles tiny scripts without crashing (returns every segment)", () => {
    const tiny = {
      mode: "showcase" as const,
      hook: "Look at this.",
      points: ["Nice.", "Cheap."],
      cta: "Check the link.",
      fullText: "Look at this. Nice. Cheap. Check the link.",
    };
    const out = splitScriptIntoScenes(tiny, "Tiny Product");
    expect(out.scenes.length).toBe(4);
    expect(out.scenes.every((s) => s.narration.length > 0)).toBe(true);
  });
});

describe("buildScenePrompt", () => {
  it("mode-specific style and role-specific framing", () => {
    const showcase = buildScenePrompt({ mode: "showcase", role: "hook", subject: "Mug" });
    const listicle = buildScenePrompt({ mode: "listicle", role: "cta", subject: "Mug" });
    expect(showcase).toContain("commercial");
    expect(listicle).toContain("UGC");
    expect(showcase).toContain("Mug");
    expect(showcase).toContain("no text");
  });
});