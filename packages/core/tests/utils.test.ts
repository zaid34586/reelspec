import { describe, expect, it } from "vitest";
import { mapLimit } from "../src/utils/concurrency";

describe("mapLimit utility", () => {
  it("preserves order and never exceeds the concurrency limit", async () => {
    let active = 0;
    let peak = 0;
    const results = await mapLimit([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 20));
      active--;
      return n * 10;
    });
    expect(results).toEqual([10, 20, 30, 40, 50, 60, 70]);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("handles empty array", async () => {
    const results = await mapLimit([], 3, async (n: number) => n * 2);
    expect(results).toEqual([]);
  });

  it("handles single item", async () => {
    const results = await mapLimit([5], 3, async (n) => n * 2);
    expect(results).toEqual([10]);
  });

  it("propagates errors", async () => {
    await expect(
      mapLimit([1, 2, 3], 2, async (n) => {
        if (n === 2) throw new Error("fail");
        return n * 2;
      })
    ).rejects.toThrow("fail");
  });
});
