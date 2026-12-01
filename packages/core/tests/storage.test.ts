import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FileStorage } from "../src/storage/fs";
import { MemoryStorage } from "../src/storage/memory";

describe("MemoryStorage", () => {
  it("saves, reads, exists, deletes", async () => {
    const s = new MemoryStorage();
    expect(await s.exists("a.bin")).toBe(false);

    await s.save("a.bin", Buffer.from("hello"));
    expect(await s.exists("a.bin")).toBe(true);
    expect((await s.read("a.bin")).toString()).toBe("hello");
    expect(s.size).toBe(1);

    await s.delete("a.bin");
    expect(await s.exists("a.bin")).toBe(false);
    expect(s.size).toBe(0);
  });

  it("overwrites existing keys", async () => {
    const s = new MemoryStorage();
    await s.save("k", Buffer.from("one"));
    await s.save("k", Buffer.from("two"));
    expect((await s.read("k")).toString()).toBe("two");
    expect(s.size).toBe(1);
  });

  it("copies buffers on save (no external mutation)", async () => {
    const s = new MemoryStorage();
    const data = Buffer.from("abc");
    await s.save("k", data);
    data.write("zzz");
    expect((await s.read("k")).toString()).toBe("abc");
  });

  it("throws a useful error for missing keys", async () => {
    const s = new MemoryStorage();
    await expect(s.read("nope")).rejects.toThrow(/key not found: nope/);
  });

  it("resolve() returns a memory:// pseudo-path", () => {
    const s = new MemoryStorage();
    expect(s.resolve("renders/x.mp4")).toBe("memory://renders/x.mp4");
  });
});

describe("FileStorage", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "reelspec-fsstore-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("saves into nested keys (creates directories)", async () => {
    const s = new FileStorage(dir);
    await s.save("work/scene-0.mp4", Buffer.from("fake-video"));
    expect(await s.exists("work/scene-0.mp4")).toBe(true);
    expect((await s.read("work/scene-0.mp4")).toString()).toBe("fake-video");
  });

  it("resolve() returns an absolute path inside baseDir", () => {
    const s = new FileStorage(dir);
    const abs = s.resolve("renders/reel.mp4");
    expect(path.isAbsolute(abs)).toBe(true);
    expect(abs.startsWith(s.baseDir)).toBe(true);
    expect(abs.endsWith(path.join("renders", "reel.mp4"))).toBe(true);
  });

  it("rejects path traversal outside baseDir", () => {
    const s = new FileStorage(dir);
    expect(() => s.resolve("../escape.txt")).toThrow(/escapes base directory/);
    expect(() => s.resolve("a/../../b")).toThrow(/escapes base directory/);
  });

  it("exists() is false for missing files; delete() is idempotent", async () => {
    const s = new FileStorage(dir);
    expect(await s.exists("missing.bin")).toBe(false);
    await expect(s.delete("missing.bin")).resolves.toBeUndefined();
  });
});
