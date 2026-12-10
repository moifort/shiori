// Run `work` on every item with never more than `limit` of them in flight: a
// new one starts as one ends. For calls to a service that must not see a burst
// — Amazon's firewall refuses some Kindle endpoints to the few addresses every
// call leaves from — where `bulkSave`'s fifty at once suits Firestore only.
// Items are taken in order; the first rejection rejects the whole run.
export const eachWithAtMostInFlight = async <T>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<unknown>,
): Promise<void> => {
  let next = 0
  const lane = async () => {
    while (next < items.length) {
      const item = items[next] as T
      next += 1
      await work(item)
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane))
}

// `eachWithAtMostInFlight` that keeps what `work` answers, in the order of
// `items` whatever order they finish in: a bounded `Promise.all`.
export const mapWithAtMostInFlight = async <T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> => {
  const results = new Array<R>(items.length)
  await eachWithAtMostInFlight([...items.keys()], limit, async (index) => {
    results[index] = await work(items[index] as T)
  })
  return results
}
