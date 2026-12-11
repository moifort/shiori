import { beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import type { BookId, CoverUrl } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  inConcurrentFakeRequests,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'
import { GOODREADS_EXPORT } from '~/test/goodreads-export'
import { holdsWholeLibrary } from '~/test/library-reads'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

/** The task queue, as Cloud Tasks keeps it: a name asked for twice is one task. */
type QueuedTask = { name: string; path: string; body: unknown; delaySeconds?: number }
let queued: QueuedTask[] = []
let queueRefuses = false
const { taskNameOf } = await import('~/system/cloud-tasks')
mock.module('~/system/cloud-tasks', () => ({
  taskNameOf,
  enqueue: async (task: QueuedTask) => {
    if (queueRefuses) throw new Error('Cloud Tasks answered 503')
    if (queued.some((held) => held.name === task.name)) return 'already-enqueued'
    queued.push(task)
    return 'enqueued'
  },
}))

const { GoodreadsUseCase } = await import('~/domain/goodreads/use-case')
const { BookCommand } = await import('~/domain/book/command')
const { BookQuery } = await import('~/domain/book/query')
const { WishQuery } = await import('~/domain/wish/query')
const { AuthorName, BookTitle } = await import('~/domain/shared/primitives')
const { Synopsis } = await import('~/domain/book/primitives')
const { COVERS_PER_PASS, COVER_CHAIN_IDLE_MS } = await import('~/domain/goodreads/use-case')
const { GoodreadsCommand } = await import('~/domain/goodreads/command')
const { peekCachedLibrary } = await import('~/domain/book/infrastructure/library-cache')

const reader = 'reader-1' as UserId
const now = new Date('2026-11-25T10:00:00Z')
let fake: FakeFirestore

beforeEach(() => {
  fake = resetFakeFirestore()
  queued = []
  queueRefuses = false
})

const allKeys = async () => {
  const preview = await GoodreadsUseCase.preview(reader, GOODREADS_EXPORT)
  if (typeof preview === 'string') throw new Error(preview)
  return preview.rows.map((row) => row.key)
}

const importAll = async (toRead: 'wishlist' | 'pile' = 'wishlist') =>
  GoodreadsUseCase.importExport(
    reader,
    GOODREADS_EXPORT,
    {
      keys: await allKeys(),
      toRead,
      keepRatings: true,
      keepDates: true,
      keepReviews: true,
      sameBooks: [],
    },
    now,
  )

const byTitle = async (title: string) =>
  (await BookQuery.all(reader)).find((book) => book.title === title)

describe('previewing an export', () => {
  test('reads the library in one query and writes nothing', async () => {
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    const preview = await GoodreadsUseCase.preview(reader, GOODREADS_EXPORT)

    expect(typeof preview).not.toBe('string')
    expect(fake.queryReads - before.queries).toBe(1)
    // One `users/{reader}` read to stamp the cold cross-request cache (shared
    // with `languageOfReader` on GraphQL requests).
    expect(fake.docReads - before.docs).toBe(1)
    expect(await BookQuery.all(reader)).toEqual([])
  })

  // A preview saves nothing: the synopses are not decoded for it.
  test('marks the held rows from the library read without its synopses', async () => {
    await BookCommand.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
      synopsis: Synopsis('Kvothe raconte sa vie à un chroniqueur.'),
    })
    startFakeRequest()

    const preview = await GoodreadsUseCase.preview(reader, GOODREADS_EXPORT)

    if (typeof preview === 'string') throw new Error(preview)
    expect(preview.rows.find((row) => row.title === 'Le Nom du vent')?.verdict).toBe('held')
    expect(await holdsWholeLibrary(fake, reader)).toBe(false)
  })
})

describe('importing an export', () => {
  test('writes each shelf where it belongs, with its stars, date and review', async () => {
    const outcome = await importAll()

    // Every book written waits for its cover, those Goodreads gave no ISBN for
    // included: they are sought by title and author.
    expect(outcome).toEqual({ imported: 4, completed: 0, wished: 1, pendingCovers: 4 })
    const kings = await byTitle('The Way of Kings')
    expect(kings?.status).toBe('read')
    expect(Number(kings?.rating)).toBe(5)
    expect(String(kings?.note)).toBe('Loved it.\n\nKaladin!')
    expect(kings?.finishedAt).toEqual(new Date(Date.UTC(2024, 4, 12, 12)))
    expect(String(kings?.series?.name)).toBe('The Stormlight Archive')
    expect(kings?.origin).toEqual({ kind: 'goodreads' })
    expect((await byTitle('Hypérion'))?.status).toBe('reading')
    expect((await byTitle('Hypérion'))?.media).toEqual(['digital'])
    expect((await byTitle('Le Problème à trois corps'))?.status).toBe('dropped')
    const wishes = await WishQuery.byUser(reader)
    expect(wishes.map((wish) => wish.title)).toEqual([BookTitle('Fondation')])
  })

  test('puts to-read on the pile when the reader owns those books', async () => {
    await importAll('pile')

    expect((await byTitle('Fondation'))?.status).toBe('to-read')
    expect(await WishQuery.byUser(reader)).toEqual([])
  })

  test('adds nothing the second time the same export runs', async () => {
    await importAll()
    const count = (await BookQuery.all(reader)).length

    const outcome = await importAll()

    expect(outcome).toMatchObject({ imported: 0, completed: 0, wished: 0 })
    expect((await BookQuery.all(reader)).length).toBe(count)
  })

  test('completes a book already held with what it lacks, without a second record', async () => {
    await BookCommand.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
    })

    const outcome = await importAll()

    expect(outcome).toMatchObject({ imported: 3, completed: 1 })
    const books = (await BookQuery.all(reader)).filter((book) => book.title === 'Le Nom du vent')
    expect(books).toHaveLength(1)
    expect(Number(books[0].rating)).toBe(4)
    expect(books[0].status).toBe('read')
  })

  // The preview read the shelf in this same request: the record completed is
  // the one read whole, so its synopsis survives the write.
  test('completes a held book after a preview in the same request, its synopsis kept', async () => {
    const held = await BookCommand.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
      synopsis: Synopsis('Kvothe raconte sa vie à un chroniqueur.'),
    })
    startFakeRequest()

    const outcome = await importAll()

    expect(outcome).toMatchObject({ completed: 1 })
    expect(fake.data('books', held.id)).toMatchObject({
      synopsis: 'Kvothe raconte sa vie à un chroniqueur.',
      status: 'read',
    })
  })

  test('leaves out the rows the reader unticked', async () => {
    const keys = await allKeys()
    await GoodreadsUseCase.importExport(
      reader,
      GOODREADS_EXPORT,
      {
        keys: keys.slice(0, 1),
        toRead: 'wishlist',
        keepRatings: true,
        keepDates: true,
        keepReviews: true,
        sameBooks: [],
      },
      now,
    )

    expect((await BookQuery.all(reader)).map((book) => book.title)).toEqual([
      BookTitle('The Way of Kings'),
    ])
  })
})

describe('seeking the covers after an import', () => {
  test('writes the covers a free source has, and forgets the books it looked for', async () => {
    const cover = 'https://covers.example/kings.jpg' as CoverUrl
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => cover)
    await importAll()

    const pass = await GoodreadsUseCase.seekCovers(reader, now)

    expect(pass).toEqual({ remaining: 0, found: 4 })
    expect((await byTitle('The Way of Kings'))?.publishedCoverUrl).toBe(cover)
    expect(await GoodreadsUseCase.seekCovers(reader, now)).toEqual({ remaining: 0, found: 0 })
    lookup.mockRestore()
  })

  test('seeks a book Goodreads gave no ISBN for by its title and author', async () => {
    const cover = 'https://covers.example/hyperion.jpg' as CoverUrl
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async (book) =>
      book.title === 'Hypérion' ? cover : undefined,
    )
    await importAll()

    await GoodreadsUseCase.seekCovers(reader, now)

    const hyperion = await byTitle('Hypérion')
    expect(hyperion?.isbn13).toBeUndefined()
    expect(hyperion?.publishedCoverUrl).toBe(cover)
    expect(lookup).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Hypérion', author: 'Dan Simmons' }),
    )
    lookup.mockRestore()
  })

  test('counts a book no source has as one keeping its stand-in', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()

    await GoodreadsUseCase.seekCovers(reader, now)

    expect((await GoodreadsUseCase.lastImport(reader))?.withoutCover).toBe(4)
    lookup.mockRestore()
  })
})

describe('the cover chain', () => {
  test('an import queues one link for its reader, and none when no cover waits', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()

    expect(queued).toEqual([
      expect.objectContaining({ path: '/admin/seek-goodreads-covers', body: { userId: reader } }),
    ])

    await GoodreadsUseCase.seekCovers(reader, now)
    queued = []
    await importAll()
    expect(queued).toEqual([])
    lookup.mockRestore()
  })

  test('an import whose queue refuses still answers, the books in', async () => {
    queueRefuses = true
    const outcome = await importAll()

    expect(outcome).toMatchObject({ imported: 4, pendingCovers: 4 })
    expect((await GoodreadsUseCase.lastImport(reader))?.pendingCovers.length).toBe(4)
  })

  test('a link seeks every waiting cover, then queues nothing', async () => {
    const cover = 'https://covers.example/any.jpg' as CoverUrl
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => cover)
    await importAll()
    queued = []

    const link = await GoodreadsUseCase.seekCoversInTheBackground(reader, 60_000, Date.now(), now)

    expect(link).toEqual({ remaining: 0, found: 4, passes: 1 })
    expect(queued).toEqual([])
    expect((await byTitle('Le Nom du vent'))?.publishedCoverUrl).toBe(cover)
    lookup.mockRestore()
  })

  test('a link out of time queues the next, under a new name', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()
    const first = queued[0]?.name
    const { COVERS_PER_PASS } = await import('~/domain/goodreads/use-case')
    const record = await GoodreadsUseCase.lastImport(reader)
    if (!record) throw new Error('no import')
    // More covers than one pass seeks, so one remains after it.
    const { GoodreadsCommand } = await import('~/domain/goodreads/command')
    await GoodreadsCommand.recordImport({
      ...record,
      pendingCovers: [
        ...record.pendingCovers,
        ...Array.from(
          { length: COVERS_PER_PASS + 1 - record.pendingCovers.length },
          (_, index) => `gone-${index}` as BookId,
        ),
      ],
    })

    const link = await GoodreadsUseCase.seekCoversInTheBackground(reader, 0, Date.now() - 1, now)

    expect(link.remaining).toBe(1)
    expect(link.passes).toBe(1)
    expect(queued).toHaveLength(2)
    expect(queued[1]).toMatchObject({ body: { userId: reader }, delaySeconds: 5 })
    expect(queued[1]?.name).not.toBe(first)
    lookup.mockRestore()
  })

  test('a link that cannot queue the next fails, for the queue to retry it', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()
    const record = await GoodreadsUseCase.lastImport(reader)
    if (!record) throw new Error('no import')
    const { COVERS_PER_PASS } = await import('~/domain/goodreads/use-case')
    const { GoodreadsCommand } = await import('~/domain/goodreads/command')
    await GoodreadsCommand.recordImport({
      ...record,
      pendingCovers: [
        ...record.pendingCovers,
        ...Array.from(
          { length: COVERS_PER_PASS + 1 - record.pendingCovers.length },
          (_, index) => `gone-${index}` as BookId,
        ),
      ],
    })
    queueRefuses = true

    await expect(
      GoodreadsUseCase.seekCoversInTheBackground(reader, 0, Date.now() - 1, now),
    ).rejects.toThrow('Cloud Tasks')
    lookup.mockRestore()
  })

  test('the settings page and the restart make no second chain for the same import', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()

    await GoodreadsUseCase.lastImport(reader)
    expect(await GoodreadsUseCase.resumeEveryReadersCovers(now)).toBe(0)
    expect(queued).toHaveLength(1)
    lookup.mockRestore()
  })

  test('the restart starts the chain a failure ended, and reads nothing when none waits', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()
    queued = []
    // The chain the import started showed no sign of life since.
    const idle = new Date(now.getTime() + COVER_CHAIN_IDLE_MS + 1)

    expect(await GoodreadsUseCase.resumeEveryReadersCovers(idle)).toBe(1)
    expect(queued).toEqual([expect.objectContaining({ body: { userId: reader } })])

    await GoodreadsUseCase.seekCovers(reader, now)
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }
    expect(await GoodreadsUseCase.resumeEveryReadersCovers(idle)).toBe(0)
    expect(fake.queryReads - before.queries).toBe(1)
    expect(fake.docReads - before.docs).toBe(0)
    lookup.mockRestore()
  })
})

describe('one chain per reader', () => {
  const later = (ms: number) => new Date(now.getTime() + ms)

  // A link is running: it marked the chain active and has shrunk the list since
  // it was queued, so the list's length no longer names the queued task.
  const linkRunning = async () => {
    const record = await GoodreadsUseCase.lastImport(reader, now)
    if (!record) throw new Error('no import')
    await GoodreadsCommand.recordImport({
      ...record,
      pendingCovers: record.pendingCovers.slice(1),
      coverChainActiveAt: later(60_000),
    })
  }

  test('the settings page queues nothing while a link runs', async () => {
    await importAll()
    await linkRunning()
    queued = []

    await GoodreadsUseCase.lastImport(reader, later(90_000))
    expect(await GoodreadsUseCase.resumeEveryReadersCovers(later(90_000))).toBe(0)

    expect(queued).toEqual([])
  })

  test('the settings page restarts a chain idle for longer than a link and its delay', async () => {
    await importAll()
    await linkRunning()
    queued = []

    await GoodreadsUseCase.lastImport(reader, later(60_000 + COVER_CHAIN_IDLE_MS + 1))

    expect(queued).toEqual([expect.objectContaining({ body: { userId: reader } })])
    // The restart marks the chain, so a second opening of the page queues nothing.
    await GoodreadsUseCase.lastImport(reader, later(60_000 + COVER_CHAIN_IDLE_MS + 2))
    expect(queued).toHaveLength(1)
  })

  test('the restart of every reader starts a chain idle for longer than the margin', async () => {
    await importAll()
    await linkRunning()
    queued = []

    expect(
      await GoodreadsUseCase.resumeEveryReadersCovers(later(60_000 + COVER_CHAIN_IDLE_MS + 1)),
    ).toBe(1)
    expect(queued).toHaveLength(1)
  })

  test('a link marks the chain active when it starts and when it queues the next', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()
    const record = await GoodreadsUseCase.lastImport(reader, now)
    if (!record) throw new Error('no import')
    await GoodreadsCommand.recordImport({
      ...record,
      pendingCovers: [
        ...record.pendingCovers,
        ...Array.from(
          { length: COVERS_PER_PASS + 1 - record.pendingCovers.length },
          (_, index) => `gone-${index}` as BookId,
        ),
      ],
      coverChainActiveAt: undefined,
    })
    const startedAt = later(COVER_CHAIN_IDLE_MS * 3)

    await GoodreadsUseCase.seekCoversInTheBackground(reader, 0, Date.now() - 1, startedAt)

    const active = (await GoodreadsUseCase.lastImport(reader, startedAt))?.coverChainActiveAt
    expect(active?.getTime()).toBeGreaterThanOrEqual(startedAt.getTime())
    lookup.mockRestore()
  })

  // A slow pass (another chain, or the app's own loop) read the list before a
  // faster one sought two batches of it: writing back what it read would put the
  // second batch on the list again, to be sought and counted a second time.
  test('a slow pass over a list another pass has emptied counts each missed book once', async () => {
    const total = COVERS_PER_PASS + 5
    const pendingCovers = []
    for (let index = 0; index < total; index += 1) {
      const book = await BookCommand.add(reader, {
        title: BookTitle(`Livre ${index}`),
        authors: [AuthorName(`Auteur ${index}`)],
      })
      pendingCovers.push(book.id)
    }
    await GoodreadsCommand.recordImport({
      userId: reader,
      importedAt: now,
      imported: total,
      completed: 0,
      wished: 0,
      pendingCovers,
      withoutCover: 0,
    })
    let calls = 0
    let open = () => {}
    const gate = new Promise<void>((resolve) => {
      open = resolve
    })
    // The slow pass's first lookups wait at the gate; every later one answers.
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => {
      calls += 1
      if (calls <= 6) await gate
      return undefined
    })

    const slow = GoodreadsUseCase.seekCovers(reader, now)
    while (calls < 6) await new Promise((resolve) => setTimeout(resolve, 1))
    await GoodreadsUseCase.seekCovers(reader, now)
    await GoodreadsUseCase.seekCovers(reader, now)
    open()
    await slow

    const record = await GoodreadsUseCase.lastImport(reader, now)
    expect(record?.pendingCovers).toEqual([])
    expect(record?.withoutCover).toBe(total)
    lookup.mockRestore()
  })

  test('a pass leaves the books added to the list while it ran', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(async () => undefined)
    await importAll()
    const record = await GoodreadsUseCase.lastImport(reader, now)
    if (!record) throw new Error('no import')
    const [first, ...rest] = record.pendingCovers
    await GoodreadsCommand.recordImport({ ...record, pendingCovers: [first] })
    lookup.mockImplementation(async () => {
      // Another pass or an import rewrote the list meanwhile.
      await GoodreadsCommand.recordImport({ ...record, pendingCovers: [first, ...rest] })
      return undefined
    })

    await GoodreadsUseCase.seekCovers(reader, now)

    const after = await GoodreadsUseCase.lastImport(reader, now)
    expect(after?.pendingCovers).toEqual(rest)
    expect(after?.withoutCover).toBe(1)
    lookup.mockRestore()
  })
})

describe('bulk library version writes', () => {
  const largeGoodreadsCsv = (count: number) => {
    const header =
      'Book Id,Title,Author,Author l-f,Additional Authors,ISBN,ISBN13,My Rating,Average Rating,Publisher,Binding,Number of Pages,Year Published,Original Publication Year,Date Read,Date Added,Bookshelves,Bookshelves with positions,Exclusive Shelf,My Review,Spoiler,Private Notes,Read Count,Owned Copies'
    const rows = Array.from(
      { length: count },
      (_, i) =>
        `${100000 + i},Roman ${i + 1},Auteur ${i + 1},"Auteur ${i + 1}",,"=""""","=""""",4,4.1,Folio,Paperback,300,2020,2020,2024/05/12,2024/04/01,,,read,,,,1,0`,
    )
    return `${header}\n${rows.join('\n')}\n`
  }

  test('importing 200+ rows writes users/{userId} at most twice, bypasses cache during import, and caches cleanly after', async () => {
    const count = 210
    const csv = largeGoodreadsCsv(count)
    const preview = await GoodreadsUseCase.preview(reader, csv)
    if (typeof preview === 'string') throw new Error(preview)
    expect(preview.rows).toHaveLength(count)

    // Warm the cache before import so we can verify a concurrent request during
    // the import never serves stale cached data.
    startFakeRequest()
    expect(await BookQuery.all(reader)).toEqual([])

    const userWritesBefore = fake.writesTo('users', reader)
    let checkedMidImport = false
    let midImportCount = 0
    let midImportCachedAfter: unknown = 'unchecked'
    const origAdd = BookCommand.add
    const addSpy = spyOn(BookCommand, 'add').mockImplementation(async (...args) => {
      const added = await origAdd(...args)
      if (!checkedMidImport) {
        checkedMidImport = true
        expect(String(fake.data('users', reader)?.libraryVersion)).toStartWith('writing:')
        const [midShelf] = await inConcurrentFakeRequests([() => BookQuery.shelf(reader)])
        midImportCount = midShelf?.length ?? 0
        midImportCachedAfter = peekCachedLibrary(reader)
      }
      return added
    })

    startFakeRequest()
    const outcome = await GoodreadsUseCase.importExport(
      reader,
      csv,
      {
        keys: preview.rows.map((row) => row.key),
        toRead: 'pile',
        keepRatings: true,
        keepDates: true,
        keepReviews: true,
        sameBooks: [],
      },
      now,
    )
    addSpy.mockRestore()

    expect(outcome).toEqual({ imported: count, completed: 0, wished: 0, pendingCovers: count })
    expect(checkedMidImport).toBe(true)
    // Pre-import cache held 0 books; seeing >= 1 book proves the second request
    // bypassed the cache rather than serving stale data, and left nothing cached.
    expect(midImportCount).toBeGreaterThanOrEqual(1)
    expect(midImportCachedAfter).toBeUndefined()
    expect(fake.writesTo('users', reader) - userWritesBefore).toBeLessThanOrEqual(2)
    expect(String(fake.data('users', reader)?.libraryVersion)).not.toStartWith('writing:')

    // Next request sees every imported book.
    startFakeRequest()
    const allBooks = await BookQuery.all(reader)
    expect(allBooks).toHaveLength(count)

    // The request after that hits the cache and reads no book.
    startFakeRequest()
    const beforeHit = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    const again = await BookQuery.all(reader)
    expect(again).toHaveLength(count)
    expect(fake.queryReads - beforeHit.queries).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)
  })

  test('seeking covers across a full pass writes users/{userId} at most twice', async () => {
    const lookup = spyOn(BookQuery, 'coverOfBook').mockImplementation(
      async ({ title }) => `https://covers.example/${encodeURIComponent(title)}.jpg` as CoverUrl,
    )
    const pendingCovers: BookId[] = []
    for (let i = 0; i < COVERS_PER_PASS; i += 1) {
      const book = await BookCommand.add(reader, {
        title: BookTitle(`Livre ${i}`),
        authors: [AuthorName(`Auteur ${i}`)],
      })
      pendingCovers.push(book.id)
    }
    await GoodreadsCommand.recordImport({
      userId: reader,
      importedAt: now,
      imported: COVERS_PER_PASS,
      completed: 0,
      wished: 0,
      pendingCovers,
      withoutCover: 0,
    })

    const userWritesBefore = fake.writesTo('users', reader)
    startFakeRequest()
    const pass = await GoodreadsUseCase.seekCovers(reader, now)
    lookup.mockRestore()

    expect(pass).toEqual({ remaining: 0, found: COVERS_PER_PASS })
    expect(fake.writesTo('users', reader) - userWritesBefore).toBeLessThanOrEqual(2)
  })
})
