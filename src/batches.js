/** Runs `work` for every item, at most `atOnce` at a time, and keeps the order. */
export async function inBatches(items, atOnce, work) {
  const results = Array.from({ length: items.length });
  let next = 0;
  let stopped = false;
  const worker = async () => {
    while (next < items.length && !stopped) {
      const index = next++;
      try {
        results[index] = await work(items[index]);
      } catch (error) {
        stopped = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
  return results;
}
