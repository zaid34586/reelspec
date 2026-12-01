/**
 * ReelSpec - In-memory StoragePort implementation.
 * Useful for unit tests and for artifacts that never touch disk.
 *
 * NOTE: `resolve()` returns a `memory://` pseudo-path — it is NOT usable by
 * FFmpeg. The render pipeline requires the filesystem-backed FileStorage.
 */
import { StoragePort } from "../ports/storage.js";

export class MemoryStorage implements StoragePort {
  private readonly blobs = new Map<string, Buffer>();

  /** Pseudo-path for a key. Not a real filesystem location. */
  resolve(key: string): string {
    return `memory://${key}`;
  }

  async save(key: string, data: Buffer): Promise<string> {
    this.blobs.set(key, Buffer.from(data));
    return key;
  }

  async read(key: string): Promise<Buffer> {
    const buf = this.blobs.get(key);
    if (!buf) throw new Error(`MemoryStorage: key not found: ${key}`);
    return buf;
  }

  async exists(key: string): Promise<boolean> {
    return this.blobs.has(key);
  }

  async delete(key: string): Promise<void> {
    this.blobs.delete(key);
  }

  /** Number of stored artifacts (test helper). */
  get size(): number {
    return this.blobs.size;
  }

  /** All stored keys (test helper). */
  keys(): string[] {
    return [...this.blobs.keys()];
  }
}
