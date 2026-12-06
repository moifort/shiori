import { afterEach, describe, expect, test } from 'bun:test'
import { meterFirestoreReads, startReadMeter } from './read-meter'

// Stand-ins for the Firestore client classes: the meter wraps their prototypes
// exactly as it wraps the real ones.
class DocumentReference {
  constructor(readonly path: string) {}
}
class Query {
  constructor(
    readonly size: number,
    // How long the answer takes, and whether it fails, to time the meter against.
    readonly delayMs = 0,
    readonly fails = false,
  ) {}
  async get() {
    if (this.delayMs) await Bun.sleep(this.delayMs)
    if (this.fails) throw new Error('unavailable')
    return { size: this.size }
  }
}
class AggregateQuery {
  async get() {
    return { data: () => ({ count: 12 }) }
  }
}
class Firestore {
  async getAll(...refs: unknown[]) {
    return refs
  }
}
class Transaction {
  async get(target: unknown) {
    return target instanceof Query ? { size: target.size } : { exists: true }
  }
  async getAll(...refs: unknown[]) {
    return refs
  }
}

meterFirestoreReads({ Firestore, Query, AggregateQuery, Transaction, DocumentReference })
// A second call wraps nothing again, or every read would count twice.
meterFirestoreReads({ Firestore, Query, AggregateQuery, Transaction, DocumentReference })

// The meter reads the current H3 event via the auto-imported useEvent().
const inRequest = (context: Record<string, unknown>) => {
  ;(globalThis as unknown as { useEvent: () => unknown }).useEvent = () => ({ context })
}

describe('meterFirestoreReads', () => {
  afterEach(() => {
    delete (globalThis as unknown as { useEvent?: unknown }).useEvent
  })

  test('counts documents read by reference and the documents queries return', async () => {
    const context = {}
    const meter = startReadMeter(context)
    inRequest(context)

    await new Firestore().getAll(new DocumentReference('a/1'), new DocumentReference('a/2'), {
      fieldMask: ['title'],
    })
    await new Query(7).get()
    await new Query(0).get()
    await new AggregateQuery().get()

    expect(meter).toMatchObject({ docReads: 2, queryReads: 3, queryDocs: 7 })
  })

  test('counts a transaction reading a document, a query and a batch', async () => {
    const context = {}
    const meter = startReadMeter(context)
    inRequest(context)
    const tx = new Transaction()

    await tx.get(new DocumentReference('a/1'))
    await tx.get(new Query(4))
    await tx.getAll(new DocumentReference('a/2'), new DocumentReference('a/3'))

    expect(meter).toMatchObject({ docReads: 3, queryReads: 1, queryDocs: 4 })
  })

  test('keeps concurrent requests apart', async () => {
    const first = {}
    const second = {}
    const firstMeter = startReadMeter(first)
    const secondMeter = startReadMeter(second)

    // Each read is attributed to the request it started in, even when the two
    // interleave and finish in the other order.
    inRequest(first)
    const slow = new Query(5).get()
    inRequest(second)
    const fast = new Firestore().getAll(new DocumentReference('a/1'))
    await Promise.all([fast, slow])

    expect(firstMeter).toMatchObject({ docReads: 0, queryReads: 1, queryDocs: 5 })
    expect(secondMeter).toMatchObject({ docReads: 1, queryReads: 0, queryDocs: 0 })
  })

  test('reads outside a request still answer, counted nowhere', async () => {
    expect(await new Query(3).get()).toEqual({ size: 3 })
  })

  test('times the reads, those running side by side counted once', async () => {
    const context = {}
    const meter = startReadMeter(context)
    inRequest(context)

    await Promise.all([new Query(1, 40).get(), new Query(1, 40).get()])
    await Bun.sleep(30)
    await new Query(1, 40).get()

    // Two overlapping 40 ms reads, a 30 ms pause, one 40 ms read: about 80 ms,
    // never the 120 ms the three reads sum to, nor the pause.
    expect(meter.readMs).toBeGreaterThanOrEqual(75)
    expect(meter.readMs).toBeLessThan(110)
  })

  test('stops the clock on a read that fails', async () => {
    const context = {}
    const meter = startReadMeter(context)
    inRequest(context)

    await new Query(0, 20, true).get().catch(() => undefined)
    await Bun.sleep(30)

    expect(meter.readMs).toBeGreaterThanOrEqual(15)
    expect(meter.readMs).toBeLessThan(45)
  })
})
