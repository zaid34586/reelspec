import { describe, expect, it } from "vitest";
import { MemoryQueue } from "../src/queue/memory";
import { RenderResult, VideoJob } from "../src/ports/queue";
import { MockProvider } from "../src/providers/mock";

function job(id: string): VideoJob {
  return { id, spec: {}, provider: new MockProvider(), retryCount: 0 };
}

const result: RenderResult = {
  storageKey: "renders/reel.mp4",
  thumbnailKey: null,
  durationSec: 6,
  costUsd: 0,
  provider: "mock",
  stats: {},
};

describe("MemoryQueue", () => {
  it("claims jobs in FIFO order", async () => {
    const q = new MemoryQueue();
    q.enqueue(job("a"));
    q.enqueue(job("b"));
    q.enqueue(job("c"));

    expect(q.pendingCount).toBe(3);
    expect((await q.claimNext())?.id).toBe("a");
    expect((await q.claimNext())?.id).toBe("b");
    expect((await q.claimNext())?.id).toBe("c");
    expect(await q.claimNext()).toBeNull();
  });

  it("claimBatch respects the limit and preserves order", async () => {
    const q = new MemoryQueue();
    for (const id of ["a", "b", "c"]) q.enqueue(job(id));
    const batch = await q.claimBatch(2);
    expect(batch.map((j) => j.id)).toEqual(["a", "b"]);
    expect(q.pendingCount).toBe(1);
    expect((await q.claimNext())?.id).toBe("c");
  });

  it("rejects duplicate job ids", () => {
    const q = new MemoryQueue();
    q.enqueue(job("a"));
    expect(() => q.enqueue(job("a"))).toThrow(/duplicate job id: a/);
  });

  it("tracks progress", async () => {
    const q = new MemoryQueue();
    q.enqueue(job("a"));
    await q.setProgress("a", 50);
    expect(q.getProgress("a")).toBe(50);
    await q.setProgress("a", 200); // clamped
    expect(q.getProgress("a")).toBe(100);
    await expect(q.setProgress("unknown", 10)).rejects.toThrow(/unknown job/);
  });

  it("completes a job and stores its result", async () => {
    const q = new MemoryQueue();
    q.enqueue(job("a"));
    await q.claimNext();
    await q.complete("a", result);
    expect(q.getState("a")).toBe("done");
    expect(q.getResult("a")?.storageKey).toBe("renders/reel.mp4");
    expect(q.pendingCount).toBe(0);
  });

  it("retries up to maxRetries, then fails", async () => {
    const q = new MemoryQueue({ maxRetries: 2 });
    const j = job("a");
    q.enqueue(j);

    expect(await q.failOrRetry(j, new Error("boom"))).toBe("retrying");
    expect(q.getState("a")).toBe("queued");
    expect((await q.claimNext())?.id).toBe("a");

    expect(await q.failOrRetry(j, new Error("boom"))).toBe("retrying");
    expect((await q.claimNext())?.id).toBe("a");

    expect(await q.failOrRetry(j, new Error("fatal"))).toBe("failed");
    expect(q.getState("a")).toBe("failed");
    expect(q.getError("a")).toBe("fatal");
    expect(await q.claimNext()).toBeNull();
  });

  it("requeue moves a failed/running job back to queued", async () => {
    const q = new MemoryQueue();
    q.enqueue(job("a"));
    await q.claimNext(); // running
    expect(await q.requeue("a")).toBe(true);
    expect(q.getState("a")).toBe("queued");
    expect((await q.claimNext())?.id).toBe("a");

    await q.complete("a", result);
    expect(await q.requeue("a")).toBe(false); // done jobs stay done
    expect(await q.requeue("missing")).toBe(false);
  });

  it("is deterministic across repeated runs", async () => {
    const run = async () => {
      const q = new MemoryQueue();
      for (const id of ["1", "2", "3", "4"]) q.enqueue(job(id));
      const claimed: string[] = [];
      for (;;) {
        const j = await q.claimNext();
        if (!j) break;
        claimed.push(j.id);
      }
      return claimed;
    };
    expect(await run()).toEqual(["1", "2", "3", "4"]);
    expect(await run()).toEqual(["1", "2", "3", "4"]);
  });
});
