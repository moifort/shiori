import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { SagaKey } from '~/domain/series/types'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({
    downloadUrl: async () => 'https://fake.store/cover',
    removeByPrefix: async () => undefined,
  }),
}))
mock.module('~/system/identity', () => ({
  deleteAuthUser: async () => undefined,
  uidsOfEmails: async () => [],
}))

const { BookUseCase } = await import('~/domain/book/use-case')
const { BookCommand } = await import('~/domain/book/command')
const { AnalyticsUseCase } = await import('~/domain/analytics/use-case')
const { TimeZone } = await import('~/domain/analytics/primitives')
const { BookTitle } = await import('~/domain/shared/primitives')
const { PageCount, StarRating } = await import('~/domain/book/primitives')
const { UserUseCase } = await import('~/domain/user/use-case')
const { SeriesOpinionUseCase } = await import('~/domain/series-opinion/use-case')
const { VIEW_VERSION } = await import('~/domain/analytics/business-rules')

const reader = 'reader-1' as UserId
const paris = TimeZone('Europe/Paris')

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
})

const addBook = async (title: string, status: 'to-read' | 'reading' | 'read' = 'to-read') =>
  BookUseCase.add(reader, { title: BookTitle(title), status, pageCount: PageCount(300) })

// A write only flags the view; the next dashboard read rebuilds it. What the
// reader sees is the dashboard, so that is what these read back.
const viewAfterRead = async () => {
  await AnalyticsUseCase.dashboard(reader, paris)
  return fake.data('analytics', reader)
}

describe('keeping the view in step with the library', () => {
  test('counts a book added, on the next read', async () => {
    await addBook('Le Nom du vent', 'reading')

    expect(fake.data('analytics', reader)?.stale).toBe(true)
    const view = await viewAfterRead()
    expect(view?.stale).toBe(false)
    expect(view?.reading).toHaveLength(1)
  })

  // A story never wished for has no wish to forget in the batch.
  test('marks the view stale in the very batch that writes the book', async () => {
    await addBook('Le Nom du vent')

    const [batch] = fake.batches
    expect(batch.ops.map((op) => [op.type, op.ref.collectionPath])).toEqual([
      ['set', 'books'],
      ['merge', 'users'],
      ['merge', 'analytics'],
      ['merge', 'shared-hearts'],
    ])
  })

  // The point of rebuilding on read: a rating is one book read and one batch,
  // however large the library, rather than a scan of the whole shelf.
  test('does not read the library to write a rating', async () => {
    const book = await addBook('Le Nom du vent', 'reading')
    await viewAfterRead()
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    await BookUseCase.rate(reader, book.id, StarRating(5))

    expect(fake.queryReads).toBe(before.queries)
    expect(fake.docReads).toBe(before.docs + 1)
  })

  test('follows a rating, which finishes the book', async () => {
    const book = await addBook('Le Nom du vent', 'reading')
    await viewAfterRead()

    await BookUseCase.rate(reader, book.id, StarRating(5))

    const view = await viewAfterRead()
    expect(view?.reading).toHaveLength(0)
    expect(view?.finishes).toHaveLength(1)
  })

  test('follows a deletion', async () => {
    const book = await addBook('Le Nom du vent')
    await viewAfterRead()

    await BookUseCase.remove(reader, book.id)

    expect((await viewAfterRead())?.toRead).toHaveLength(0)
  })

  test('leaves the view alone when the book does not exist', async () => {
    await addBook('Le Nom du vent')
    await viewAfterRead()
    const before = fake.data('analytics', reader)

    const outcome = await BookUseCase.setHidden(reader, 'missing' as never, true)

    expect(outcome).toBe('not-found')
    expect(fake.data('analytics', reader)).toEqual(before)
  })

  // A heart on a saga is a figure of the dashboard, so it goes through the same
  // door as a book: flagged in the batch, rebuilt on the next read.
  test('follows a saga hearted, in the very batch that writes the opinion', async () => {
    await addBook('Dune')

    await SeriesOpinionUseCase.setFavorite(reader, 'dune--frank-herbert' as SagaKey, true)

    const batch = fake.batches.at(-1)
    expect(batch?.ops.map((op) => [op.type, op.ref.collectionPath])).toEqual([
      ['set', 'series-opinions'],
      ['merge', 'analytics'],
      ['merge', 'shared-hearts'],
    ])
    expect((await viewAfterRead())?.favoriteSeriesCount).toBe(1)
  })

  test('rebuilds a view stored by an older rule set on its next read', async () => {
    await addBook('Le Nom du vent')
    await viewAfterRead()
    fake.seed('analytics', reader, { ...fake.data('analytics', reader), version: 1 })

    await AnalyticsUseCase.dashboard(reader, paris)

    expect(fake.data('analytics', reader)?.version).toBe(VIEW_VERSION)
  })
})

describe('reading the dashboard', () => {
  test('costs one document read and no query when the view is fresh', async () => {
    await addBook('Le Nom du vent', 'reading')
    await AnalyticsUseCase.dashboard(reader, paris)
    const before = { docs: fake.docReads, queries: fake.queryReads }

    const dashboard = await AnalyticsUseCase.dashboard(reader, paris)

    expect(dashboard.reading).toHaveLength(1)
    expect(fake.docReads - before.docs).toBe(1)
    expect(fake.queryReads - before.queries).toBe(0)
  })

  test('rebuilds a view a write left stale', async () => {
    await addBook('Le Nom du vent', 'reading')
    await AnalyticsUseCase.dashboard(reader, paris)
    fake.seed('analytics', reader, { ...fake.data('analytics', reader), stale: true, reading: [] })

    const dashboard = await AnalyticsUseCase.dashboard(reader, paris)

    expect(dashboard.reading).toHaveLength(1)
    expect(fake.data('analytics', reader)?.stale).toBe(false)
  })

  test('builds the view on first read', async () => {
    const dashboard = await AnalyticsUseCase.dashboard(reader, paris)

    expect(dashboard.libraryIsEmpty).toBe(true)
    expect(fake.data('analytics', reader)?.timeZone).toBe('Europe/Paris')
  })

  test('draws the covers it serves from their source', async () => {
    await BookUseCase.add(reader, {
      title: BookTitle('Le Nom du vent'),
      status: 'reading',
      publishedCoverUrl: 'https://covers.openlibrary.org/b/isbn/9782352943556-M.jpg' as never,
    })

    const dashboard = await AnalyticsUseCase.dashboard(reader, paris)

    expect(String(dashboard.reading[0].coverUrl)).toContain('openlibrary')
  })
})

describe('deleting the account', () => {
  test('removes the view with the books', async () => {
    await addBook('Le Nom du vent')

    await UserUseCase.deleteAccount(reader)

    expect(fake.data('analytics', reader)).toBeNull()
  })
})

describe('writing a long import', () => {
  // What an import or a sync writes: the book alone, the view left to whileStale.
  const importBook = (title: string) =>
    BookCommand.add(reader, {
      title: BookTitle(title),
      status: 'reading',
      pageCount: PageCount(300),
    })

  test('leaves the view stale when a dashboard read in the middle of it stored a fresh one', async () => {
    await addBook('Le Nom du vent', 'reading')

    await AnalyticsUseCase.whileStale(reader, async () => {
      await importBook('Le Silence de Rose')
      startFakeRequest()
      await AnalyticsUseCase.dashboard(reader, paris)
      await importBook('La Peur du sage')
    })

    expect(fake.data('analytics', reader)?.stale).toBe(true)
    startFakeRequest()
    expect((await AnalyticsUseCase.dashboard(reader, paris)).reading).toHaveLength(3)
  })

  test('leaves the view stale when the writes throw part-way', async () => {
    await addBook('Le Nom du vent', 'reading')

    const failed = AnalyticsUseCase.whileStale(reader, async () => {
      await importBook('Le Silence de Rose')
      startFakeRequest()
      await AnalyticsUseCase.dashboard(reader, paris)
      throw new Error('Amazon went away')
    })

    await expect(failed).rejects.toThrow('Amazon went away')
    expect(fake.data('analytics', reader)?.stale).toBe(true)
  })
})

describe('an edit refused', () => {
  test('for its dates leaves the view fresh', async () => {
    const book = await addBook('Le Nom du vent', 'read')
    await AnalyticsUseCase.dashboard(reader, paris)
    startFakeRequest()

    const outcome = await BookUseCase.edit(reader, book.id, {
      startedAt: new Date('2026-05-02T00:00:00.000Z'),
      finishedAt: new Date('2026-05-01T00:00:00.000Z'),
    })

    expect(outcome).toBe('bad-dates')
    expect(fake.data('analytics', reader)?.stale).toBe(false)
  })
})

describe('the years of reading', () => {
  test('cost one query over the library and no view, however many books', async () => {
    for (const title of ['Dune', 'Hypérion', 'Silo']) await addBook(title, 'read')
    await addBook('Fondation', 'reading')

    const before = { docs: fake.docReads, queries: fake.queryReads }
    const years = await AnalyticsUseCase.readingYears(reader, paris)

    expect(fake.queryReads - before.queries).toBe(1)
    expect(fake.docReads - before.docs).toBe(0)
    expect(years).toHaveLength(1)
    expect(years[0]?.count).toBe(3)
  })
})
