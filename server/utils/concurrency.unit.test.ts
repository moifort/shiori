import { describe, expect, test } from 'bun:test'
import { eachWithAtMostInFlight, mapWithAtMostInFlight } from '~/utils/concurrency'

describe('eachWithAtMostInFlight', () => {
  test('never has more than the limit in flight, and reaches every item', async () => {
    let inFlight = 0
    let most = 0
    const done: number[] = []

    await eachWithAtMostInFlight(
      Array.from({ length: 20 }, (_, index) => index),
      3,
      async (item) => {
        inFlight += 1
        most = Math.max(most, inFlight)
        await Bun.sleep(1)
        done.push(item)
        inFlight -= 1
      },
    )

    expect(most).toBe(3)
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, index) => index))
  })

  test('does nothing for no item', async () => {
    let calls = 0
    await eachWithAtMostInFlight([], 3, async () => {
      calls += 1
    })
    expect(calls).toBe(0)
  })
})

describe('mapWithAtMostInFlight', () => {
  test('answers in the order of the items, whatever order they finish in', async () => {
    let inFlight = 0
    let most = 0

    const doubled = await mapWithAtMostInFlight([5, 1, 4, 2, 3], 2, async (item) => {
      inFlight += 1
      most = Math.max(most, inFlight)
      await Bun.sleep(item)
      inFlight -= 1
      return item * 2
    })

    expect(doubled).toEqual([10, 2, 8, 4, 6])
    expect(most).toBe(2)
  })
})
