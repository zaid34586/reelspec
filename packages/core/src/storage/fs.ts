/**
 * ReelSpec - Filesystem StoragePort implementation.
 * The storage backend the render pipeline uses: FFmpeg needs real files,
 * so keys resolve to paths under a base directory. No cloud, no database,
 * no auth — plain local files.
 */
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { StoragePort } from "../ports/storage.js";

export class FileStorage implements StoragePort {
  readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  /** Absolute path for a key. Rejects path traversal outside baseDir. */
  resolve(key: string): string {
    const abs = path.resolve(this.baseDir, key);
    const rel = path.relative(this.baseDir, abs);
    if (rel.startsWith("..") || path.isAbsolute(rel)) {
      throw new Error(`FileStorage: key escapes base directory: ${key}`);
    }
    return abs;
  }

  async save(key: string, data: Buffer): Promise<string> {
    const abs = this.resolve(key);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, data);
    return key;
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await stat(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolve(key), { force: true });
  }
}
