/**
 * ReelSpec - Storage port interface.
 * Abstracts artifact storage (rendered videos, thumbnails, cache).
 */
export interface StoragePort {
  /** Resolve a storage key to an absolute path for FFmpeg. */
  resolve(key: string): string;
  /** Save a buffer to storage, return the storage key. */
  save(key: string, data: Buffer): Promise<string>;
  /** Read a buffer from storage. */
  read(key: string): Promise<Buffer>;
  /** Check if an artifact exists. */
  exists(key: string): Promise<boolean>;
  /** Delete an artifact. */
  delete(key: string): Promise<void>;
}