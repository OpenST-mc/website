/** Bound file operations while preserving result order. */
export async function mapConcurrent<T, R>(
  values: readonly T[],
  limit: number,
  map: (value: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  async function work(): Promise<void> {
    const index = next++;
    if (index >= values.length) return;
    results[index] = await map(values[index]!);
    return work();
  }
  await Promise.all(Array.from({ length: Math.min(values.length, Math.max(1, limit)) }, work));
  return results;
}
