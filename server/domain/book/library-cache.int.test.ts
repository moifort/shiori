import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { Book, ShelfBook } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { BookCommand } = await import('~/domain/book/command')
const { BookQuery } = await import('~/domain/book/query')
const { BookUseCase } = await import('~/domain/book/use-case')
const bookRepository = await import('~/domain/book/infrastructure/repository')
const {
  MAX_CACHED_READERS,
  cachedReaderCount,
  clearLibraryCache,
  peekCachedLibrary,
  storeCachedLibrary,
} = await import('~/domain/book/infrastructure/library-cache')
const { UserCommand } = await import('~/domain/user/command')
const { UserQuery } = await import('~/domain/user/query')
const { runMigrations } = await import('~/system/migration/runner')
const { MigrationName, MigrationVersion } = await import('~/system/migration/primitives')
const { AuthorName, BookTitle, PersonName, StarRating } = await import('~/domain/shared/primitives')
const { ListeningMinutes, ReadingNote, Synopsis } = await import('~/domain/book/primitives')
const { SeriesName, VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')

const reader = 'reader-1' as UserId
const neighbour = 'reader-2' as UserId
const NOW = new Date('2026-12-11T10:00:00.000Z')
const LATER = new Date('2026-12-11T10:05:00.000Z')

let fake: FakeFirestore

beforeEach(() => {
  fake = resetFakeFirestore()
})

const addBook = (
  userId: UserId,
  title: string,
  extra: Partial<Parameters<typeof BookCommand.add>[1]> = {},
) =>
  BookCommand.add(
    userId,
    {
      title: BookTitle(title),
      authors: [AuthorName('Frank Herbert')],
      synopsis: Synopsis('Un classique de la science-fiction.'),
      ...extra,
    },
    NOW,
  )

/** Simulate a write served by a DIFFERENT Cloud Run instance: snapshot this
 *  instance's cached entry for `userId`, run `write()` (which mutates Firestore
 *  and stamps `users/{userId}.libraryVersion`), then restore this instance's
 *  pre-write in-memory cache entry so local eviction cannot hide a missing
 *  Firestore version bump. */
const onAnotherInstance = async (
  userId: UserId,
  cachedBooks: readonly Book[],
  write: () => Promise<unknown>,
) => {
  const before = peekCachedLibrary(userId)
  if (!before) throw new Error('expected reader to be cached on instance B before remote write')
  await write()
  // Put instance B's stale in-memory entry back untouched, as if instance A
  // handled the write and instance B never heard about it locally.
  if (before.tier === 'all') {
    storeCachedLibrary(userId, { tier: 'all', version: before.version, books: cachedBooks })
  } else if (before.tier === 'shelf') {
    const shelf: ShelfBook[] = cachedBooks.map(({ synopsis: _, ...rest }) => rest)
    storeCachedLibrary(userId, { tier: 'shelf', version: before.version, books: shelf })
  } else {
    storeCachedLibrary(userId, {
      tier: 'names',
      version: before.version,
      books: cachedBooks.map(({ title, authors }) => ({ title, authors })),
    })
  }
}

describe('the cross-request library cache', () => {
  test('reads no book on a second request for all, shelf, and names', async () => {
    await addBook(reader, 'Dune')
    await addBook(reader, 'Le Messie de Dune')

    // First request populates the cache (`all` tier).
    startFakeRequest()
    const first = await BookQuery.all(reader)
    expect(first).toHaveLength(2)

    // Second request: whole library hits cache with 0 book queries and 0 queriedDocs.
    startFakeRequest()
    const beforeAll = {
      docs: fake.docReads,
      queries: fake.queryReads,
      queriedDocs: fake.queriedDocs,
    }
    const second = await BookQuery.all(reader)
    expect(second).toEqual(first)
    expect(fake.queryReads - beforeAll.queries).toBe(0)
    expect(fake.queriedDocs - beforeAll.queriedDocs).toBe(0)
    expect(fake.docReads - beforeAll.docs).toBe(1)

    // Third request: shelf hits the same cached `all` entry, strips synopses, and reads no book.
    startFakeRequest()
    const beforeShelf = {
      docs: fake.docReads,
      queries: fake.queryReads,
      queriedDocs: fake.queriedDocs,
    }
    const shelf = await BookQuery.shelf(reader)
    expect(shelf).toHaveLength(2)
    expect(shelf[0]).not.toHaveProperty('synopsis')
    expect(fake.queryReads - beforeShelf.queries).toBe(0)
    expect(fake.queriedDocs - beforeShelf.queriedDocs).toBe(0)
    expect(fake.docReads - beforeShelf.docs).toBe(1)

    // Fourth request: names hits the same cache and reads no book.
    startFakeRequest()
    const beforeNames = {
      docs: fake.docReads,
      queries: fake.queryReads,
      queriedDocs: fake.queriedDocs,
    }
    const keys = await BookQuery.shelfKeys(reader)
    expect(keys.size).toBe(2)
    expect(fake.queryReads - beforeNames.queries).toBe(0)
    expect(fake.queriedDocs - beforeNames.queriedDocs).toBe(0)
    expect(fake.docReads - beforeNames.docs).toBe(1)
  })

  test('shares the single users/{userId} read with the reader profile in the same request', async () => {
    await UserCommand.completeOnboarding(reader, PersonName('Alix'), 'fr')
    await addBook(reader, 'Dune')

    startFakeRequest()
    await BookQuery.shelf(reader)

    startFakeRequest()
    const before = {
      docs: fake.docReads,
      queries: fake.queryReads,
      queriedDocs: fake.queriedDocs,
    }
    const [language, shelf] = await Promise.all([
      UserQuery.languageOf(reader),
      BookQuery.shelf(reader),
    ])
    expect(language).toBe('fr')
    expect(shelf).toHaveLength(1)
    expect(fake.docReads - before.docs).toBe(1)
    expect(fake.queryReads - before.queries).toBe(0)
    expect(fake.queriedDocs - before.queriedDocs).toBe(0)
  })

  test('populates on the first request even on a cold instance with no prior writes', async () => {
    await addBook(reader, 'Dune')
    // Simulate a cold Cloud Run instance that never wrote to `reader`.
    clearLibraryCache()

    startFakeRequest()
    const first = await BookQuery.shelf(reader)
    expect(first).toHaveLength(1)

    startFakeRequest()
    const before = {
      docs: fake.docReads,
      queries: fake.queryReads,
      queriedDocs: fake.queriedDocs,
    }
    const second = await BookQuery.shelf(reader)
    expect(second).toEqual(first)
    expect(fake.queryReads - before.queries).toBe(0)
    expect(fake.queriedDocs - before.queriedDocs).toBe(0)
    expect(fake.docReads - before.docs).toBe(1)
  })

  test('never serves another reader’s library', async () => {
    await addBook(reader, 'Dune')
    await addBook(neighbour, 'Fondation')

    startFakeRequest()
    const readersBooks = await BookQuery.all(reader)
    startFakeRequest()
    const neighboursBooks = await BookQuery.all(neighbour)

    expect(readersBooks.map((b) => String(b.title))).toEqual(['Dune'])
    expect(neighboursBooks.map((b) => String(b.title))).toEqual(['Fondation'])

    startFakeRequest()
    expect((await BookQuery.all(reader)).map((b) => String(b.title))).toEqual(['Dune'])
    startFakeRequest()
    expect((await BookQuery.all(neighbour)).map((b) => String(b.title))).toEqual(['Fondation'])
  })

  test('never hands a caller an object another request can mutate', async () => {
    await addBook(reader, 'Dune')

    startFakeRequest()
    const first = await BookQuery.all(reader)
    // Mutate array, book properties, and nested arrays/objects.
    first[0].title = BookTitle('Corrupted')
    first[0].authors.push(AuthorName('Intruder'))
    first.push({ ...first[0], title: BookTitle('Ghost') })

    startFakeRequest()
    const second = await BookQuery.all(reader)
    expect(second).toHaveLength(1)
    expect(second[0]?.title).toBe(BookTitle('Dune'))
    expect(second[0]?.authors).toEqual([AuthorName('Frank Herbert')])
  })

  test('never serves findAllByUser from a cached shelf, and preserves the readWithoutSynopsis guard', async () => {
    await addBook(reader, 'Dune')

    // Request 1 caches only the shelf (without synopses).
    startFakeRequest()
    const firstShelf = await BookQuery.shelf(reader)
    expect(firstShelf[0]).not.toHaveProperty('synopsis')

    // Request 2 hits the shelf cache: attempting to save a cached shelf book is refused.
    startFakeRequest()
    const beforeHit = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    const [cachedShelfBook] = await BookQuery.shelf(reader)
    expect(fake.queryReads - beforeHit.queryReads).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)
    if (!cachedShelfBook) throw new Error('no book')
    await expect(
      bookRepository.save({ ...cachedShelfBook, note: ReadingNote('Modifié') }),
    ).rejects.toThrow('without its synopsis')

    // Request 3 asks for the whole library: MUST NOT be served from the shelf cache.
    startFakeRequest()
    const beforeAll = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    const whole = await BookQuery.all(reader)
    expect(fake.queryReads - beforeAll.queryReads).toBe(1)
    expect(fake.queriedDocs - beforeAll.queriedDocs).toBe(1)
    expect(whole[0]?.synopsis).toBe(Synopsis('Un classique de la science-fiction.'))

    // Request 4 asks for the shelf (now served from cached `all`): synopsis is stripped
    // and saving back is still refused.
    startFakeRequest()
    const [shelfFromAll] = await BookQuery.shelf(reader)
    if (!shelfFromAll) throw new Error('no book')
    expect(shelfFromAll).not.toHaveProperty('synopsis')
    await expect(
      bookRepository.save({ ...shelfFromAll, note: ReadingNote('Modifié') }),
    ).rejects.toThrow('without its synopsis')
  })

  test('evicts least-recently-used readers once the memory cap is reached', async () => {
    const readers: UserId[] = []
    for (let i = 0; i < MAX_CACHED_READERS + 1; i++) {
      const id = `evict-reader-${i}` as UserId
      readers.push(id)
      await addBook(id, `Book ${i}`)
      startFakeRequest()
      await BookQuery.shelf(id)
    }

    // Cap is enforced.
    expect(cachedReaderCount()).toBe(MAX_CACHED_READERS)

    // Promote reader 1 (currently the oldest remaining) by reading it from cache.
    startFakeRequest()
    const beforeHit = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    await BookQuery.shelf(readers[1] as UserId)
    expect(fake.queryReads - beforeHit.queryReads).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)

    // Reader 0 was evicted: reading it again MUST scan Firestore, which in turn evicts reader 2.
    startFakeRequest()
    const beforeEvicted = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    const reloaded = await BookQuery.shelf(readers[0] as UserId)
    expect(reloaded).toHaveLength(1)
    expect(fake.queryReads - beforeEvicted.queryReads).toBe(1)
    expect(fake.queriedDocs - beforeEvicted.queriedDocs).toBe(1)
    expect(cachedReaderCount()).toBe(MAX_CACHED_READERS)

    // Reader 1 survived because it was promoted; reader 2 was evicted instead.
    startFakeRequest()
    const beforePromoted = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    await BookQuery.shelf(readers[1] as UserId)
    expect(fake.queryReads - beforePromoted.queryReads).toBe(0)
    expect(fake.queriedDocs - beforePromoted.queriedDocs).toBe(0)

    startFakeRequest()
    const beforeSecond = { queryReads: fake.queryReads, queriedDocs: fake.queriedDocs }
    await BookQuery.shelf(readers[2] as UserId)
    expect(fake.queryReads - beforeSecond.queryReads).toBe(1)
    expect(fake.queriedDocs - beforeSecond.queriedDocs).toBe(1)
  })
})

describe('cross-instance invalidation for every write path', () => {
  test('sees an addition made on another instance (direct and batched)', async () => {
    await addBook(reader, 'Dune')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      startFakeRequest()
      await BookUseCase.add(reader, {
        title: BookTitle('Le Messie de Dune'),
        authors: [AuthorName('Frank Herbert')],
      })
    })

    startFakeRequest()
    const updated = await BookQuery.all(reader)
    expect(updated.map((b) => String(b.title)).sort()).toEqual(['Dune', 'Le Messie de Dune'])
  })

  test('sees a batched update made on another instance', async () => {
    const book = await addBook(reader, 'Dune')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      startFakeRequest()
      await BookUseCase.rate(reader, book.id, StarRating(5))
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.rating).toBe(StarRating(5))
  })

  test('sees a transactional update (savedOver) made on another instance', async () => {
    const book = await addBook(reader, 'Dune', { format: 'audiobook' })
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      startFakeRequest()
      // Direct command (no batch): `findById` populates `seenCopies`, so `save`
      // runs inside `savedOver` (a Firestore transaction).
      await BookCommand.recordListening(
        reader,
        book.id,
        { listenedMinutes: ListeningMinutes(42), listenedAt: LATER },
        LATER,
      )
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.listenedMinutes).toBe(ListeningMinutes(42))
  })

  test('sees a deletion made on another instance (single and full library)', async () => {
    const first = await addBook(reader, 'Dune')
    await addBook(reader, 'Fondation')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      startFakeRequest()
      await BookUseCase.remove(reader, first.id)
    })

    startFakeRequest()
    const afterRemove = await BookQuery.all(reader)
    expect(afterRemove.map((b) => String(b.title))).toEqual(['Fondation'])

    await onAnotherInstance(reader, afterRemove, async () => {
      startFakeRequest()
      await BookCommand.deleteAllForUser(reader)
    })

    startFakeRequest()
    expect(await BookQuery.all(reader)).toEqual([])
  })

  test('sees a direct db.collection("books") write made by a migration on another instance', async () => {
    const book = await addBook(reader, 'Dune  (édition collector)')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      const outcome = await runMigrations([
        {
          version: MigrationVersion(999),
          name: MigrationName('direct-books-update'),
          migrate: async ({ db }) => {
            const snap = await db.collection('books').get()
            const batch = db.batch()
            for (const doc of snap.docs) batch.update(doc.ref, { title: 'Dune' })
            await batch.commit()
            return { ok: true, transformed: snap.docs.length }
          },
        },
      ])
      expect(outcome.outcome).toBe('migrated')
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.id).toBe(book.id)
    expect(reloaded?.title).toBe(BookTitle('Dune'))
  })

  test('sees a db.doc("books/x") write made by a migration on another instance', async () => {
    const book = await addBook(reader, 'Dune (old)')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      const outcome = await runMigrations([
        {
          version: MigrationVersion(1001),
          name: MigrationName('direct-doc-path-update'),
          migrate: async ({ db }) => {
            await db.doc(`books/${book.id}`).update({ title: 'Dune (via doc)' })
            return { ok: true, transformed: 1 }
          },
        },
      ])
      expect(outcome.outcome).toBe('migrated')
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.title).toBe(BookTitle('Dune (via doc)'))
  })

  test('sees a db.getAll-based write made by a migration on another instance', async () => {
    const book = await addBook(reader, 'Dune (before getAll)')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      const outcome = await runMigrations([
        {
          version: MigrationVersion(1002),
          name: MigrationName('getall-books-update'),
          migrate: async ({ db }) => {
            const [snap] = await db.getAll(db.doc(`books/${book.id}`))
            expect(snap?.exists).toBe(true)
            await snap?.ref.update({ title: 'Dune (via getAll)' })
            return { ok: true, transformed: 1 }
          },
        },
      ])
      expect(outcome.outcome).toBe('migrated')
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.title).toBe(BookTitle('Dune (via getAll)'))
  })

  test('passes the real Firestore snapshot to migrations (size, empty, forEach work)', async () => {
    await addBook(reader, 'Dune')
    await addBook(reader, 'Le Messie de Dune')
    const visited: string[] = []
    let seenSize = -1
    let seenEmpty = true
    let emptyQuerySize = -1
    let emptyQueryEmpty = false

    const outcome = await runMigrations([
      {
        version: MigrationVersion(1003),
        name: MigrationName('uses-query-snapshot-members'),
        migrate: async ({ db }) => {
          const allSnap = await db.collection('books').get()
          seenSize = allSnap.size
          seenEmpty = allSnap.empty
          allSnap.forEach((doc) => {
            visited.push(String((doc.data() as { title?: unknown }).title))
          })

          const noneSnap = await db.collection('books').where('userId', '==', 'nobody').get()
          emptyQuerySize = noneSnap.size
          emptyQueryEmpty = noneSnap.empty
          return { ok: true, transformed: 0 }
        },
      },
    ])

    expect(outcome.outcome).toBe('migrated')
    expect(seenSize).toBe(2)
    expect(seenEmpty).toBe(false)
    expect(visited.sort()).toEqual(['Dune', 'Le Messie de Dune'])
    expect(emptyQuerySize).toBe(0)
    expect(emptyQueryEmpty).toBe(true)
  })

  test('bumps nothing and keeps the cache warm when no migration is pending', async () => {
    await addBook(reader, 'Dune')
    fake.seed('migration-meta', 'state', {
      version: MigrationVersion(10),
      appliedAt: NOW,
    })
    startFakeRequest()
    await BookQuery.all(reader)

    const versionBefore = fake.data('users', reader)?.libraryVersion
    const userWritesBefore = fake.writesTo('users')

    const outcome = await runMigrations([
      {
        version: MigrationVersion(10),
        name: MigrationName('already-applied'),
        migrate: async () => ({ ok: true, transformed: 0 }),
      },
    ])

    expect(outcome).toEqual({ outcome: 'up-to-date' })
    expect(fake.writesTo('users') - userWritesBefore).toBe(0)
    expect(fake.data('users', reader)?.libraryVersion).toBe(versionBefore)

    // Local cache stayed warm: next request reads no book.
    startFakeRequest()
    const before = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    expect(await BookQuery.all(reader)).toHaveLength(1)
    expect(fake.queryReads - before.queries).toBe(0)
    expect(fake.queriedDocs - before.queriedDocs).toBe(0)
  })

  test('invalidates even when a migration writes to books and then fails partway', async () => {
    await addBook(reader, 'Before')
    startFakeRequest()
    const cached = await BookQuery.all(reader)

    await onAnotherInstance(reader, cached, async () => {
      const outcome = await runMigrations([
        {
          version: MigrationVersion(1000),
          name: MigrationName('partial-books-migration'),
          migrate: async ({ db }) => {
            const snap = await db.collection('books').get()
            for (const doc of snap.docs) await doc.ref.update({ title: 'Partially Migrated' })
            throw new Error('simulated crash mid-migration')
          },
        },
      ])
      expect(outcome.outcome).toBe('failed')
    })

    startFakeRequest()
    const [reloaded] = await BookQuery.all(reader)
    expect(reloaded?.title).toBe(BookTitle('Partially Migrated'))
  })

  test('leaves reader profile semantics intact when libraryVersion is stamped before onboarding', async () => {
    await addBook(reader, 'Dune')

    // A bare `{ libraryVersion }` doc must never look like a completed profile.
    startFakeRequest()
    const me = await UserQuery.me(reader)
    expect(me.onboardingCompletedAt).toBeUndefined()
    expect(me.firstName).toBeUndefined()
    expect(await UserQuery.total()).toBe(0 as never)
    expect((await UserQuery.allLanguages()).size).toBe(0)
    expect(await UserCommand.changeAvatar(reader, { kind: 'hero', hero: 'alice' })).toBe(
      'no-profile',
    )

    // Completing onboarding and revising the profile must preserve libraryVersion.
    const versionBefore = fake.data('users', reader)?.libraryVersion
    expect(typeof versionBefore).toBe('string')
    await UserCommand.completeOnboarding(reader, PersonName('Alix'), 'fr')
    expect(fake.data('users', reader)?.libraryVersion).toBe(versionBefore)
    await UserCommand.changeAvatar(reader, { kind: 'hero', hero: 'alice' })
    expect(fake.data('users', reader)?.libraryVersion).toBe(versionBefore)
  })
})

describe('bulk library write sessions', () => {
  test('stamps users/{userId} twice across nested sessions and bypasses the cache while active', async () => {
    await addBook(reader, 'Dune')
    startFakeRequest()
    const warm = await BookQuery.all(reader)
    expect(warm).toHaveLength(1)

    const userWritesBefore = fake.writesTo('users', reader)

    await BookCommand.withLibraryWrites(reader, async () => {
      const duringVersion = fake.data('users', reader)?.libraryVersion
      expect(typeof duringVersion).toBe('string')
      expect(String(duringVersion).startsWith('writing:')).toBe(true)

      await BookCommand.withLibraryWrites(reader, async () => {
        for (let i = 0; i < 15; i += 1) {
          await addBook(reader, `Volume ${i + 1}`)
        }
      })

      // A second request during the session never serves from cache and never
      // populates it (neither on this instance nor on another instance seeing
      // the `writing:` marker).
      startFakeRequest()
      const beforeMid = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
      const midRead = await BookQuery.all(reader)
      expect(midRead).toHaveLength(16)
      expect(fake.queryReads - beforeMid.queries).toBe(1)
      expect(fake.queriedDocs - beforeMid.queriedDocs).toBe(16)
      expect(peekCachedLibrary(reader)).toBeUndefined()
    })

    // Exactly two writes to users/{reader}: entry marker + final plain UUID.
    expect(fake.writesTo('users', reader) - userWritesBefore).toBe(2)
    const afterVersion = fake.data('users', reader)?.libraryVersion
    expect(typeof afterVersion).toBe('string')
    expect(String(afterVersion).startsWith('writing:')).toBe(false)

    // Next request sees all 16 books and populates the cache.
    startFakeRequest()
    const reloaded = await BookQuery.all(reader)
    expect(reloaded).toHaveLength(16)

    // Request after that hits the cache with 0 book reads.
    startFakeRequest()
    const beforeHit = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    const cachedAgain = await BookQuery.all(reader)
    expect(cachedAgain).toHaveLength(16)
    expect(fake.queryReads - beforeHit.queries).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)
  })

  test('still stamps a fresh plain UUID in finally when the session throws', async () => {
    await addBook(reader, 'Dune')
    const versionBefore = fake.data('users', reader)?.libraryVersion

    await expect(
      BookCommand.withLibraryWrites(reader, async () => {
        await addBook(reader, 'Partial Book')
        throw new Error('boom mid-session')
      }),
    ).rejects.toThrow('boom mid-session')

    const versionAfter = fake.data('users', reader)?.libraryVersion
    expect(typeof versionAfter).toBe('string')
    expect(String(versionAfter).startsWith('writing:')).toBe(false)
    expect(versionAfter).not.toBe(versionBefore)

    // Next request sees the book written before the throw, and the one after hits cache.
    startFakeRequest()
    const after = await BookQuery.all(reader)
    expect(after.map((b) => String(b.title)).sort()).toEqual(['Dune', 'Partial Book'])

    startFakeRequest()
    const beforeHit = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    expect(await BookQuery.all(reader)).toHaveLength(2)
    expect(fake.queryReads - beforeHit.queries).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)
  })

  test('disables the cache when a crash leaves a writing: marker behind, and re-enables on next write', async () => {
    await addBook(reader, 'Dune')
    startFakeRequest()
    await BookQuery.all(reader)
    expect(peekCachedLibrary(reader)).toBeDefined()

    // Simulate a crash mid-session leaving `writing:x` on users/{reader}.
    fake.seed('users', reader, { libraryVersion: 'writing:x' })

    // Warm instance sees the marker: never serves from cache, evicts it, never stores.
    startFakeRequest()
    const beforeFirst = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    expect(await BookQuery.all(reader)).toHaveLength(1)
    expect(fake.queryReads - beforeFirst.queries).toBe(1)
    expect(fake.queriedDocs - beforeFirst.queriedDocs).toBe(1)
    expect(peekCachedLibrary(reader)).toBeUndefined()

    // Cold instance also sees the marker: scans Firestore and never stores into cache.
    clearLibraryCache()
    startFakeRequest()
    const beforeSecond = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    expect(await BookQuery.all(reader)).toHaveLength(1)
    expect(fake.queryReads - beforeSecond.queries).toBe(1)
    expect(fake.queriedDocs - beforeSecond.queriedDocs).toBe(1)
    expect(peekCachedLibrary(reader)).toBeUndefined()

    // The next interactive write stamps a fresh plain UUID and re-enables caching.
    startFakeRequest()
    await addBook(reader, 'Le Messie de Dune')
    const recoveredVersion = fake.data('users', reader)?.libraryVersion
    expect(typeof recoveredVersion).toBe('string')
    expect(String(recoveredVersion).startsWith('writing:')).toBe(false)

    startFakeRequest()
    expect(await BookQuery.all(reader)).toHaveLength(2)

    startFakeRequest()
    const beforeHit = { queries: fake.queryReads, queriedDocs: fake.queriedDocs }
    expect(await BookQuery.all(reader)).toHaveLength(2)
    expect(fake.queryReads - beforeHit.queries).toBe(0)
    expect(fake.queriedDocs - beforeHit.queriedDocs).toBe(0)
  })

  test('nameSeries writes users/{userId} at most twice when renaming many volumes of one reader', async () => {
    const saga = seriesKeyOf('Dune', 'Frank Herbert', 'book')
    let seriesId: NonNullable<Book['series']>['id'] | undefined
    for (let i = 1; i <= 12; i += 1) {
      const book = await addBook(reader, `Dune ${i}`, {
        series: { saga, name: SeriesName('Dune [Old]'), volume: VolumeNumber(i), kind: 'main' },
      })
      if (book.series) seriesId = book.series.id
    }
    if (!seriesId) throw new Error('expected seriesId')

    const userWritesBefore = fake.writesTo('users', reader)
    startFakeRequest()
    const readers = await BookCommand.nameSeries(seriesId, SeriesName('Dune'))
    expect(readers).toEqual([reader])
    expect(fake.writesTo('users', reader) - userWritesBefore).toBeLessThanOrEqual(2)
  })
})
