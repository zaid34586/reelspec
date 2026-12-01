/**
 * ReelSpec - Bounded-concurrency map.
 * Runs `fn` over `items` with at most `limit` in flight, preserving order.
 * Ported verbatim from the affiliate pipeline's ffmpeg.ts helper (pure —
 * no FFmpeg dependency) so parallel clip generation behaves identically.
 */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = new Array(Math.max(1, Math.min(limit, items.length)))
    .fill(null)
    .map(async () => {
      while (cursor < items.length) {
        const i = cursor++;
        results[i] = await fn(items[i], i);
      }
    });
  await Promise.all(workers);
  return results;
}
