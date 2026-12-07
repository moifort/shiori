import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { type QueryDocumentSnapshot, Timestamp } from 'firebase-admin/firestore'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const {
  compositeId,
  deleteAllOwnedBy,
  findDocuments,
  findDocumentsPerRequest,
  genericDataConverter,
  readDocuments,
  setInBatches,
  withoutAbsentFields,
} = await import('~/utils/firestore')

type Note = { userId: string; text?: string }
type Dated = {
  at: Timestamp
  day: Date
  nested: { text?: string; at: Timestamp }
  list: { at: Timestamp }[]
}

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
})

const notes = () =>
  fakeDb().collection('notes') as unknown as FirebaseFirestore.CollectionReference<Note>

describe('compositeId', () => {
  test('joins the parts with a tilde, in their order', () => {
    expect(compositeId('user-1', '2026-11')).toBe('user-1~2026-11')
    expect(compositeId('user-1', 'dune--frank-herbert')).toBe('user-1~dune--frank-herbert')
  })
})

describe('readDocuments', () => {
  test('answers each id in its order, undefined where nothing is stored', async () => {
    fake.seed('notes', 'b', { userId: 'r', text: 'B' })

    expect(await readDocuments(notes(), ['a', 'b'])).toEqual([
      undefined,
      { userId: 'r', text: 'B' },
    ])
    expect(fake.docReads).toBe(2)
  })

  test('reads nothing for no id', async () => {
    expect(await readDocuments(notes(), [])).toEqual([])
    expect(fake.docReads).toBe(0)
  })
})

describe('findDocuments', () => {
  test('asks each id once and leaves the absent out', async () => {
    fake.seed('notes', 'a', { userId: 'r', text: 'A' })
    fake.seed('notes', 'c', { userId: 'r', text: 'C' })

    const found = await findDocuments(notes(), ['c', 'a', 'c', 'missing'])

    expect(found.map((note) => note.text)).toEqual(['C', 'A'])
    expect(fake.docReads).toBe(3)
  })
})

describe('findDocumentsPerRequest', () => {
  test('reads a document once per request, whoever asks it', async () => {
    startFakeRequest()
    fake.seed('notes', 'a', { userId: 'r', text: 'A' })

    await findDocumentsPerRequest(notes(), ['a', 'b'], (id) => `notes:${id}`)
    const again = await findDocumentsPerRequest(notes(), ['b', 'a'], (id) => `notes:${id}`)

    expect(again.map((note) => note.text)).toEqual(['A'])
    expect(fake.docReads).toBe(2)
  })
})

describe('setInBatches', () => {
  test('writes every document, a few hundred to a batch, without its absent fields', async () => {
    const writes = Array.from({ length: 450 }, (_, index) => ({
      ref: notes().doc(`n${index}`),
      data: { userId: 'r', text: undefined },
    }))

    await setInBatches(writes)

    expect(fake.snapshot('notes').size).toBe(450)
    expect(fake.data('notes', 'n449')).toEqual({ userId: 'r' })
    expect(fake.batches.map((batch) => batch.ops.length)).toEqual([400, 50])
  })
})

describe('withoutAbsentFields', () => {
  test('drops absent fields at any depth and keeps class instances whole', () => {
    const at = Timestamp.fromMillis(1_796_065_721_000)
    const day = new Date('2026-12-07')

    const row: Dated = { at, day, nested: { text: undefined, at }, list: [{ at }] }

    const pruned = withoutAbsentFields(row)

    expect(pruned).toEqual({ at, day, nested: { at }, list: [{ at }] })
    expect(pruned.at).toBeInstanceOf(Timestamp)
    expect(pruned.nested.at).toBeInstanceOf(Timestamp)
    expect(pruned.list[0]?.at).toBeInstanceOf(Timestamp)
  })
})

describe('genericDataConverter', () => {
  const read = (data: Record<string, unknown>) =>
    genericDataConverter<Record<string, unknown>>().fromFirestore({
      data: () => data,
    } as unknown as QueryDocumentSnapshot)

  test('reads a Timestamp as a Date, at any depth', () => {
    const at = new Date('2026-11-30T19:08:41.343Z')

    expect(
      read({ awaitedAt: Timestamp.fromDate(at), source: { at: Timestamp.fromDate(at) } }),
    ).toEqual({ awaitedAt: at, source: { at } })
  })

  test('reads a Timestamp once stored as a map of seconds and nanoseconds as a Date too', () => {
    const stored = { _seconds: 1796065721, _nanoseconds: 343000000 }

    const document = read({ awaitedAt: { ...stored }, looks: [{ at: { ...stored } }] })

    expect(document.awaitedAt).toEqual(new Date('2026-11-30T19:08:41.343Z'))
    expect(document.looks).toEqual([{ at: new Date('2026-11-30T19:08:41.343Z') }])
  })

  test('leaves a map that only looks like one alone', () => {
    expect(read({ span: { _seconds: 12, _nanoseconds: 0, label: 'lap' } })).toEqual({
      span: { _seconds: 12, _nanoseconds: 0, label: 'lap' },
    })
  })
})

describe('deleteAllOwnedBy', () => {
  test('deletes the user’s documents and the ones named beside, never the neighbour’s', async () => {
    fake.seed('notes', 'mine', { userId: 'r' })
    fake.seed('notes', 'theirs', { userId: 'other' })
    fake.seed('balances', 'r', { userId: 'r' })

    await deleteAllOwnedBy(notes(), 'r', [fakeDb().collection('balances').doc('r')])

    expect([...fake.snapshot('notes').keys()]).toEqual(['theirs'])
    expect(fake.snapshot('balances').size).toBe(0)
  })
})
