import type { WriteBatch } from 'firebase-admin/firestore'
import type { AudibleAsin } from '~/domain/audible/types'
import { inItsEdition, mediaFor, shelfDateOf } from '~/domain/book/business-rules'
import {
  type BookName,
  beginWriteSession,
  endWriteSession,
  evictCachedLibrary,
  forgetLastWrittenVersion,
  hasActiveWriteSession,
  type LibraryTier,
  lastWrittenVersionOf,
  peekCachedLibrary,
  readCachedLibrary,
  recordLocalLibraryWrite,
  storeCachedLibrary,
  writeEpochOf,
} from '~/domain/book/infrastructure/library-cache'
import type {
  Book,
  BookFormat,
  BookId,
  BookMedium,
  ReadingStatus,
  ShelfBook,
  SyncedBookRemoval,
  SyncSource,
} from '~/domain/book/types'
import type { SagaKey, SeriesId } from '~/domain/series/types'
import type { UserId } from '~/domain/shared/types'
import { db } from '~/system/firebase'
import {
  enlistLibraryVersionStamp,
  evictUserDocCache,
  isUserDocInRequestCache,
  isWritingLibraryVersion,
  newLibraryVersion,
  newWritingLibraryVersion,
  readLibraryVersion,
  stampLibraryVersion,
  stampLibraryVersionInTransaction,
} from '~/system/library-version'
import {
  evictFromRequestCache,
  isInRequestCache,
  isJoinableInFlight,
  memoizedPerRequest,
  reviseInRequestCache,
} from '~/system/request-cache'
import {
  atomically,
  compositeId,
  deleteAllOwnedBy,
  deleteInBatches,
  findDocuments,
  genericDataConverter,
  transactionally,
  withoutAbsentFields,
} from '~/utils/firestore'

// One flat collection for every reader, never a subcollection: a book carries its
// owner in `userId`, and a library is an equality query on that field, which the
// automatic single-field index answers without a composite one.
//
// Stored with the date the Library tab shelves it on, derived on every write: the
// tab pages on it with a Firestore cursor rather than scanning the library for
// each page. A storage field only — it is stripped on the way back to a `Book`.
//
// A record written before paper and screen were told apart from the format —
// `ebook`, and no `media` — reads as one written now: migration 014 rewrites
// them, and this covers the minutes between a deploy and its migration.
type StoredBook = Omit<Book, 'format' | 'media'> & {
  format: BookFormat | 'ebook'
  media?: BookMedium[]
  shelvedAt: Date
}

const books = () => db().collection('books').withConverter(genericDataConverter<StoredBook>())

const stored = (book: Book): StoredBook =>
  withoutAbsentFields({ ...book, shelvedAt: shelfDateOf(book) })

const asBook = ({ shelvedAt: _, format, media, ...book }: StoredBook): Book =>
  format === 'ebook'
    ? { ...book, format: 'book', media: mediaFor('book', [...(media ?? []), 'digital']) }
    : { ...book, format, media: mediaFor(format, media) }

const ownedBy = (userId: UserId) => books().where('userId', '==', userId)

const allCacheKey = (userId: UserId) => `books:all:${userId}`
const namesCacheKey = (userId: UserId) => `books:names:${userId}`
const shelfCacheKey = (userId: UserId) => `books:shelf:${userId}`

/** Every stored field of a book but its synopsis: what the screens that list a
 *  library read. The synopsis is a third of a record and no list draws it.
 *  Checked against the stored record below, so a field added to the book is
 *  read here too, or the build says so. */
const SHELF_FIELDS = [
  'id',
  'userId',
  'title',
  'authors',
  'format',
  'media',
  'publisher',
  'firstPublishedIn',
  'editionYear',
  'genre',
  'subgenres',
  'pageCount',
  'currentPage',
  'currentPageAt',
  'kindlePosition',
  'durationMinutes',
  'narrators',
  'listenedMinutes',
  'listenedAt',
  'isbn13',
  'language',
  'audibleAsin',
  'kindleAsin',
  'kindleCoverUrl',
  'series',
  'coverPath',
  'publishedCoverUrl',
  'chosenCover',
  'awaitingDescription',
  'coverSoughtAt',
  'status',
  'rating',
  'favorite',
  'favoritedAt',
  'ratedAt',
  'note',
  'notedAt',
  'recommendation',
  'origin',
  'hidden',
  'addedAt',
  'updatedAt',
  'statusChangedAt',
  'startedAt',
  'finishedAt',
  'shelvedAt',
] as const satisfies readonly Exclude<keyof StoredBook, 'synopsis'>[]

type FieldsLeftOut = Exclude<keyof StoredBook, 'synopsis' | (typeof SHELF_FIELDS)[number]>
const everyFieldButTheSynopsis: [FieldsLeftOut] extends [never] ? true : FieldsLeftOut = true
void everyFieldButTheSynopsis

/** The books this request read only without their synopsis, by reader. Saving
 *  one of them would write the record back without it, so `save` refuses to;
 *  a book read whole since, by any path, leaves the set. */
const readWithoutSynopsis = (userId: UserId): Set<BookId> =>
  memoizedPerRequest(`books:no-synopsis:${userId}`, () => new Set<BookId>())

/** The books this request read or wrote one by one, by id, as it last saw
 *  them: what `save` measures a write against. Outside a request there is
 *  none, and a save writes the whole record as it always did. */
const seenCopies = (userId: UserId): Map<BookId, Book> =>
  memoizedPerRequest(`books:seen:${userId}`, () => new Map<BookId, Book>())

/** Books a query just read, recorded as seen: a direct save of one of them
 *  later in the request then carries only the fields it changed, as for a
 *  book read by id. Every read path goes through here — a book read some
 *  other way would be written whole over whatever landed since. */
const seen = (read: Book[]): Book[] => {
  for (const book of read) {
    seenCopies(book.userId).set(book.id, book)
    readWithoutSynopsis(book.userId).delete(book.id)
  }
  return read
}

/** Read the reader's library at `tier` through the cross-request cache,
 *  validated on every warm read against `users/{userId}.libraryVersion` (which
 *  shares the per-request profile read already started for the reader's
 *  language). On a cold miss, avoids an extra document read when the profile
 *  is not already in the request cache and this instance holds the version it
 *  last wrote — safe because any write elsewhere writes a distinct UUID. */
async function loadLibrary(
  userId: UserId,
  tier: 'all',
  scan: () => Promise<Book[]>,
): Promise<Book[]>
async function loadLibrary(
  userId: UserId,
  tier: 'shelf',
  scan: () => Promise<ShelfBook[]>,
): Promise<ShelfBook[]>
async function loadLibrary(
  userId: UserId,
  tier: 'names',
  scan: () => Promise<BookName[]>,
): Promise<BookName[]>
async function loadLibrary(
  userId: UserId,
  tier: LibraryTier,
  scan: () => Promise<Book[] | ShelfBook[] | BookName[]>,
): Promise<Book[] | ShelfBook[] | BookName[]> {
  if (hasActiveWriteSession(userId)) return scan()

  const store = (version: string | undefined, scanned: Book[] | ShelfBook[] | BookName[]) => {
    if (tier === 'all')
      storeCachedLibrary(userId, { tier: 'all', version, books: scanned as Book[] })
    else if (tier === 'shelf')
      storeCachedLibrary(userId, { tier: 'shelf', version, books: scanned as ShelfBook[] })
    else storeCachedLibrary(userId, { tier: 'names', version, books: scanned as BookName[] })
  }

  const cached = peekCachedLibrary(userId)
  if (cached) {
    const version = await readLibraryVersion(userId)
    if (isWritingLibraryVersion(version)) {
      evictCachedLibrary(userId)
      forgetLastWrittenVersion(userId)
      return scan()
    }
    const hit =
      tier === 'all'
        ? readCachedLibrary(userId, 'all', version)
        : tier === 'shelf'
          ? readCachedLibrary(userId, 'shelf', version)
          : readCachedLibrary(userId, 'names', version)
    if (hit) return hit
    const epochBefore = writeEpochOf(userId)
    const scanned = await scan()
    if (writeEpochOf(userId) === epochBefore && !hasActiveWriteSession(userId)) {
      store(version, scanned)
    }
    return scanned
  }

  // On a cold miss: if the request already started reading `users/{userId}`
  // (as every GraphQL request does), reuse it at zero cost; else if this
  // instance holds the version it last wrote, tag with that (any write
  // elsewhere wrote a distinct UUID, so the next request safely misses rather
  // than serving stale data); otherwise read `users/{userId}` before scanning
  // so the very next request hits the cache.
  const version = isUserDocInRequestCache(userId)
    ? await readLibraryVersion(userId)
    : (lastWrittenVersionOf(userId) ?? (await readLibraryVersion(userId)))

  if (isWritingLibraryVersion(version)) {
    evictCachedLibrary(userId)
    forgetLastWrittenVersion(userId)
    return scan()
  }

  const epochBefore = writeEpochOf(userId)
  const scanned = await scan()
  if (writeEpochOf(userId) === epochBefore && !hasActiveWriteSession(userId)) {
    store(version, scanned)
  }
  return scanned
}

/** Run a bulk sequence of book writes for one reader without stamping
 *  `users/{userId}.libraryVersion` on every write, avoiding Firestore's ~1/s
 *  single-document write contention ceiling. Stamps `writing:<uuid>` on entry
 *  so every instance bypasses the library cache while writes are in flight,
 *  skips per-book stamps on this instance (nested and concurrent sessions for
 *  the same reader share the outermost stamps), and stamps a fresh plain UUID
 *  in `finally`.
 *
 *  Known acceptable edge: a single interactive write on another instance
 *  during the session overwrites the `writing:` marker with a plain UUID, so
 *  another instance may cache a mid-session library until this session's final
 *  stamp invalidates it. */
export const withLibraryWrites = async <T>(userId: UserId, run: () => Promise<T>): Promise<T> => {
  await beginWriteSession(userId, async () => {
    const marker = newWritingLibraryVersion()
    await stampLibraryVersion(userId, marker)
    recordLocalLibraryWrite(userId, marker)
  })
  try {
    return await run()
  } finally {
    if (endWriteSession(userId)) {
      const version = newLibraryVersion()
      await stampLibraryVersion(userId, version)
      recordLocalLibraryWrite(userId, version)
    }
  }
}

// The library list, the series sections and the home screen all want the same
// rows in one request. Memoizing the scan means they cost one query between
// them rather than one each. Shared in flight too: the app opens on some ten
// requests at once — Découvrir's sections, the dashboard — each of which wants
// the whole library, and a friend's shelf is read by two of them. Across
// requests, `loadLibrary` serves the cached copy when `libraryVersion` matches.
export const findAllByUser = (userId: UserId): Promise<Book[]> =>
  memoizedPerRequest(
    allCacheKey(userId),
    async () => {
      const read = await loadLibrary(userId, 'all', async () => {
        const snapshot = await ownedBy(userId).get()
        return snapshot.docs.map((doc) => asBook(doc.data()))
      })
      readWithoutSynopsis(userId).clear()
      return read
    },
    { shareInFlight: true },
  )

/** Every book of the reader without its synopsis: what the screens that list a
 *  library — the shelves, the home, Découvrir, the Actu tab — read. A library
 *  of five hundred books decodes in about half the time without it, on the one
 *  vCPU the requests of an opening share. Taken from the whole library when
 *  this request already holds it, or another one is reading it right now.
 *
 *  Never to be saved back: a record written from one of these would lose its
 *  synopsis, and `save` refuses them. */
export const findShelfByUser = async (userId: UserId): Promise<ShelfBook[]> => {
  if (isInRequestCache(allCacheKey(userId)) || isJoinableInFlight(allCacheKey(userId)))
    return findAllByUser(userId)
  return memoizedPerRequest(
    shelfCacheKey(userId),
    async () => {
      const read = await loadLibrary(userId, 'shelf', async () => {
        // `select` drops the converter: put back, or the dates would come back raw.
        const snapshot = await ownedBy(userId)
          .select(...SHELF_FIELDS)
          .withConverter(genericDataConverter<StoredBook>())
          .get()
        return snapshot.docs.map((doc) => asBook(doc.data()))
      })
      const withoutSynopsis = readWithoutSynopsis(userId)
      for (const book of read) if (!seenCopies(userId).has(book.id)) withoutSynopsis.add(book.id)
      return read
    },
    { shareInFlight: true },
  )
}

/** The title and authors of every book of the reader, and nothing else: what
 *  "do they already own it?" asks, read without the rest of each record. A
 *  library of five hundred books is some 2 MB whole and a seventh of that here,
 *  and the app opens on requests that each asked it whole side by side, on one
 *  instance, where decoding it three times over took the home seconds. Taken
 *  from the whole library, or the shelf, when this request already holds it,
 *  or another one is reading it right now. */
export const findNamesByUser = async (
  userId: UserId,
): Promise<Pick<Book, 'title' | 'authors'>[]> => {
  if (isInRequestCache(allCacheKey(userId)) || isJoinableInFlight(allCacheKey(userId)))
    return findAllByUser(userId)
  if (isInRequestCache(shelfCacheKey(userId)) || isJoinableInFlight(shelfCacheKey(userId)))
    return findShelfByUser(userId)
  return memoizedPerRequest(
    namesCacheKey(userId),
    async () =>
      loadLibrary(userId, 'names', async () => {
        const snapshot = await books()
          .where('userId', '==', userId)
          .select('title', 'authors')
          .get()
        return snapshot.docs.map((doc) => {
          const { title, authors } = doc.data()
          return { title, authors }
        })
      }),
    { shareInFlight: true },
  )
}

/** How many readers one `in` filter may name: Firestore's own limit. */
const IN_FILTER_LIMIT = 30

/** Every copy, among the given readers, of a book under exactly this title,
 *  without its synopsis: one query per thirty readers, which reads only the
 *  copies found — never the readers' whole libraries. */
export const findCopiesByTitle = async (
  userIds: readonly UserId[],
  title: string,
): Promise<ShelfBook[]> => {
  const chunks: UserId[][] = []
  for (let start = 0; start < userIds.length; start += IN_FILTER_LIMIT)
    chunks.push(userIds.slice(start, start + IN_FILTER_LIMIT))
  const snapshots = await Promise.all(
    chunks.map((chunk) =>
      books()
        .where('userId', 'in', chunk)
        .where('title', '==', title)
        .select(...SHELF_FIELDS)
        .withConverter(genericDataConverter<StoredBook>())
        .get(),
    ),
  )
  return snapshots.flatMap((snapshot) => snapshot.docs.map((doc) => asBook(doc.data())))
}

/** One page of the Library tab, newest on the shelf first, read with a cursor:
 *  `limit + 1` documents a page, whatever the size of the library, the extra
 *  one only saying whether more follow. `after` is the last book of the page
 *  before; one that is gone restarts from the top.
 *
 *  Ties on the shelf date fall to the title in Firestore's own order, which is
 *  by code point rather than by locale.
 *
 *  Each filter combination needs its composite index (firestore.indexes.json). */
export const findShelfPage = async (
  userId: UserId,
  view: { statuses?: readonly ReadingStatus[]; format?: BookFormat },
  limit: number,
  after?: BookId,
): Promise<{ books: Book[]; hasMore: boolean }> => {
  let query = ownedBy(userId)
  // `in` is served by the same composite index as an equality on the status.
  if (view.statuses?.length === 1) query = query.where('status', '==', view.statuses[0])
  else if (view.statuses) query = query.where('status', 'in', [...view.statuses])
  if (view.format) query = query.where('format', '==', view.format)
  query = query.orderBy('shelvedAt', 'desc').orderBy('title', 'asc')
  if (after) {
    const cursor = await books().doc(after).get()
    if (cursor.exists && cursor.data()?.userId === userId) query = query.startAfter(cursor)
  }
  const snapshot = await query.limit(limit + 1).get()
  const rows = seen(snapshot.docs.map((doc) => asBook(doc.data())))
  return { books: rows.slice(0, limit), hasMore: rows.length > limit }
}

// The id alone reaches any reader's book now that the collection is shared, so
// a book owned by someone else answers exactly like one that does not exist.
//
// Taken from the library when this request already holds it: a sync that loaded
// the shelf and then moves forty books would otherwise read each of them twice.
export const findById = async (userId: UserId, bookId: BookId): Promise<Book | undefined> => {
  if (isInRequestCache(allCacheKey(userId)))
    return (await findAllByUser(userId)).find((book) => book.id === bookId)
  const book = (await books().doc(bookId).get()).data()
  if (book?.userId !== userId) return undefined
  const read = asBook(book)
  seenCopies(userId).set(bookId, read)
  readWithoutSynopsis(userId).delete(bookId)
  return read
}

/** The reader's books among `ids`, in the order asked, by id: one document read
 *  each. A book owned by someone else, or gone, is left out. */
export const findByIds = async (userId: UserId, ids: readonly BookId[]): Promise<Book[]> =>
  seen((await findDocuments(books(), ids)).filter((book) => book.userId === userId).map(asBook))

// Every edition's volumes of one saga, by a query on the saga key stored beside
// the id: what removing or merging a whole saga, and a build older than the
// edition ids, ask for.
export const findBySaga = async (userId: UserId, saga: SagaKey): Promise<Book[]> => {
  if (isInRequestCache(allCacheKey(userId)))
    return (await findAllByUser(userId)).filter((book) => book.series?.saga === saga)
  const snapshot = await ownedBy(userId).where('series.saga', '==', saga).get()
  return seen(snapshot.docs.map((doc) => asBook(doc.data())))
}

// The reader's books linked to one Audible title: what a position saved by
// Shiori's player moves. Two equalities, merged from their single-field indexes.
export const findByAudibleAsin = async (userId: UserId, asin: AudibleAsin): Promise<Book[]> => {
  if (isInRequestCache(allCacheKey(userId)))
    return (await findAllByUser(userId)).filter((book) => book.audibleAsin === asin)
  const snapshot = await ownedBy(userId).where('audibleAsin', '==', asin).get()
  return seen(snapshot.docs.map((doc) => asBook(doc.data())))
}

// Every reader's volumes of one edition: what a saga renamed by its catalogue
// writes its new name into. An equality on the series id alone, served by its
// automatic single-field index.
export const findInSeries = async (seriesId: SeriesId): Promise<Book[]> => {
  const snapshot = await books().where('series.id', '==', seriesId).get()
  return seen(snapshot.docs.map((doc) => asBook(doc.data())))
}

// A direct write revises the memoized scan in place, so a read later in the same
// request sees it without scanning the library again — a sync writing book after
// book, then reading the shelf, does exactly that.
//
// A batched write drops the scan instead. Until the batch commits, Firestore
// still answers with the old document, so a scan taken in between would keep
// the pre-write book for the rest of the request; dropped on every batched
// write, the next read after the commit sees it.
//
// Filed under the edition its own saga, format and language make, whatever the
// caller built: a book whose language or format was corrected moves to the
// series id of its new edition here, so no write can leave a stale id behind.
//
// Two writers never overwrite each other. The nightly Audible and Kindle passes
// read a shelf once and write its books minutes later, and a reader's mutation
// may land in between: a direct write of a book this request read is applied,
// inside a transaction, to the record as it stands now, carrying only the fields
// the writer changed from the copy it read. The pass's listening position and
// the reader's rating both survive; the same field written by both keeps the
// last. A book deleted meanwhile stays deleted. A book never read here — a new
// one — and a batched write, which a transaction cannot join, are written whole.
export const save = async (written: Book, batch?: WriteBatch): Promise<Book> => {
  if (written.synopsis === undefined && readWithoutSynopsis(written.userId).has(written.id))
    throw new Error('A book read without its synopsis cannot be saved: read it whole first')
  const book = inItsEdition(written)
  const ref = books().doc(book.id)
  const inSession = hasActiveWriteSession(book.userId)
  if (batch) {
    batch.set(ref, stored(book))
    const version = inSession ? undefined : enlistLibraryVersionStamp(book.userId, batch)
    recordLocalLibraryWrite(book.userId, version)
    seenCopies(book.userId).delete(book.id)
    forgetLibrary(book.userId)
    return book
  }
  const base = await copyRead(book.userId, book.id)
  const version = inSession ? undefined : newLibraryVersion()
  const saved = base
    ? await savedOver(base, book, version)
    : version === undefined
      ? await ref.set(stored(book)).then(() => book)
      : await atomically(async (own) => {
          own.set(ref, stored(book))
          enlistLibraryVersionStamp(book.userId, own, version)
          return book
        })
  if (!saved) return book
  if (version !== undefined) evictUserDocCache(book.userId)
  recordLocalLibraryWrite(book.userId, version)
  seenCopies(book.userId).set(saved.id, saved)
  reviseLibrary(book.userId, (library) =>
    library.some((other) => other.id === saved.id)
      ? library.map((other) => (other.id === saved.id ? saved : other))
      : [...library, saved],
  )
  return saved
}

/** The copy of a book this request last read or wrote: its library when it
 *  holds it, else the book read alone. */
const copyRead = async (userId: UserId, bookId: BookId): Promise<Book | undefined> => {
  if (isInRequestCache(allCacheKey(userId))) {
    const held = (await findAllByUser(userId)).find((book) => book.id === bookId)
    if (held) return held
  }
  return seenCopies(userId).get(bookId)
}

/** The fields the writer changed from the copy it read, applied to the record
 *  as it stands, in one transaction — with `libraryVersion` stamped atomically
 *  beside it outside a bulk write session. Undefined when the book is gone. */
const savedOver = (
  base: Book,
  written: Book,
  version: string | undefined,
): Promise<Book | undefined> =>
  transactionally(async (transaction) => {
    const ref = books().doc(written.id)
    const current = (await transaction.get(ref)).data()
    if (current?.userId !== written.userId) return undefined
    const book = inItsEdition(withChangesOf(base, written, asBook(current)))
    transaction.set(ref, stored(book))
    if (version !== undefined)
      stampLibraryVersionInTransaction(written.userId, version, transaction)
    return book
  })

/** `current` with every field `written` changed from `base`, removals included. */
const withChangesOf = (base: Book, written: Book, current: Book): Book => {
  const merged: Record<string, unknown> = { ...current }
  const from = base as Record<string, unknown>
  const to = written as Record<string, unknown>
  for (const field of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (JSON.stringify(from[field]) === JSON.stringify(to[field])) continue
    if (to[field] === undefined) delete merged[field]
    else merged[field] = to[field]
  }
  return merged as Book
}

export const remove = async (userId: UserId, bookId: BookId, batch?: WriteBatch): Promise<void> => {
  const ref = books().doc(bookId)
  const inSession = hasActiveWriteSession(userId)
  if (batch) {
    batch.delete(ref)
    const version = inSession ? undefined : enlistLibraryVersionStamp(userId, batch)
    recordLocalLibraryWrite(userId, version)
    seenCopies(userId).delete(bookId)
    forgetLibrary(userId)
    return
  }
  const version = inSession ? undefined : newLibraryVersion()
  if (version === undefined) {
    await ref.delete()
  } else {
    await atomically(async (own) => {
      own.delete(ref)
      enlistLibraryVersionStamp(userId, own, version)
    })
  }
  recordLocalLibraryWrite(userId, version)
  seenCopies(userId).delete(bookId)
  reviseLibrary(userId, (library) => library.filter((book) => book.id !== bookId))
}

const reviseLibrary = (userId: UserId, revise: (library: Book[]) => Book[]) => {
  evictFromRequestCache(namesCacheKey(userId))
  evictFromRequestCache(shelfCacheKey(userId))
  reviseInRequestCache<Promise<Book[]>>(allCacheKey(userId), (library) => library.then(revise))
}

/** A write this request made: neither the library nor its names, as read
 *  before it, may answer again. */
const forgetLibrary = (userId: UserId) => {
  evictFromRequestCache(allCacheKey(userId))
  evictFromRequestCache(namesCacheKey(userId))
  evictFromRequestCache(shelfCacheKey(userId))
}

// In batches of a few hundred: a library imported from Audible easily runs past
// the 500 writes one batch accepts.
export const removeAllByUser = async (userId: UserId): Promise<void> => {
  await deleteAllOwnedBy(books(), userId)
  if (hasActiveWriteSession(userId)) {
    recordLocalLibraryWrite(userId)
  } else {
    const version = newLibraryVersion()
    await stampLibraryVersion(userId, version)
    recordLocalLibraryWrite(userId, version)
  }
  forgetLibrary(userId)
}

// Flat too, keyed by reader, source and ASIN: deleting the same title twice
// writes one document, and the pass that brings it back deletes that one.
const syncRemovals = () =>
  db().collection('book-sync-removals').withConverter(genericDataConverter<SyncedBookRemoval>())

const removalId = (userId: UserId, source: SyncSource, asin: string) =>
  compositeId(userId, source, asin)

export const saveSyncRemovals = async (
  removals: readonly SyncedBookRemoval[],
  batch?: WriteBatch,
): Promise<void> => {
  for (const removal of removals) {
    const ref = syncRemovals().doc(removalId(removal.userId, removal.source, removal.asin))
    if (batch) batch.set(ref, withoutAbsentFields(removal))
    else await ref.set(withoutAbsentFields(removal))
  }
}

// Two equality filters, which Firestore merges from the single-field indexes.
export const findSyncRemovals = async (
  userId: UserId,
  source: SyncSource,
): Promise<SyncedBookRemoval[]> =>
  (await syncRemovals().where('userId', '==', userId).where('source', '==', source).get()).docs.map(
    (doc) => doc.data(),
  )

export const removeSyncRemovals = async (
  userId: UserId,
  source: SyncSource,
  asins: readonly string[],
): Promise<void> => {
  await deleteInBatches(asins.map((asin) => syncRemovals().doc(removalId(userId, source, asin))))
}

export const removeAllSyncRemovalsByUser = (userId: UserId): Promise<void> =>
  deleteAllOwnedBy(syncRemovals(), userId)
