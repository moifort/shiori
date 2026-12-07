import type { AudibleAsin } from '~/domain/audible/types'
import {
  copyOf as copyOfBook,
  coverSourcesOf,
  groupedBySeries,
  heartedSagasOf,
  inLibraryView,
  inSagaOrder,
  languageOfIsbn as isbnLanguage,
  isbnsInLanguage,
  isLovedBook,
  lovedRankOfBook,
  outsideHeartedSagas,
  SHELF_STATUSES,
  sagaJudgementsOf,
  seriesRatingsOf,
  shelfKeyOf,
  shelfKeysOf,
  shelfOrder,
  shelfPageOf,
  shelvedOf,
  subgenresOf,
  vocabularyOf,
} from '~/domain/book/business-rules'
import {
  type OpenLibraryEdition,
  type OpenLibraryWork,
  openLibraryCoverByTitle,
  openLibraryEditionOf,
  openLibraryIsbnsOf,
  openLibraryWorksOf,
} from '~/domain/book/infrastructure/open-library'
import {
  publishedCoverOf as publishedCover,
  isImageAt as servesImage,
  shelfCoverOf,
} from '~/domain/book/infrastructure/published-cover'
import * as repository from '~/domain/book/infrastructure/repository'
import type {
  Book,
  BookId,
  BookLanguage,
  BookView,
  CoverUrl,
  Isbn13,
  LibrarySection,
  LibraryView,
  ReadingStatus,
  ShelfBook,
  ShelfVocabulary,
  Subgenre,
  SyncedBookRemoval,
  SyncSource,
} from '~/domain/book/types'
import type { SagaKey } from '~/domain/series/types'
import { SeriesOpinionQuery } from '~/domain/series-opinion/query'
import { lovedFirst } from '~/domain/shared/rating'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import { objectStore } from '~/system/object-store'

const logger = createLogger('book')

/** The statuses a view of the Library tab shows: the one it is narrowed to, or
 *  every one but dropped — a book given up on is listed in "Abandonnés" alone. */
const shownStatusesOf = (view: { status?: ReadingStatus }): readonly ReadingStatus[] =>
  view.status ? [view.status] : SHELF_STATUSES

export namespace BookQuery {
  /** The Kindle ebooks still to be looked up in the free catalogues, every
   *  reader's, at most `limit` of them. */
  export const awaitingCatalogue = (limit: number): Promise<Book[]> =>
    repository.findAwaitingCatalogue(limit)

  /** The titles of one library the reader deleted from Shiori, which its sync
   *  leaves out until it has news of them. */
  export const syncRemovals = (userId: UserId, source: SyncSource): Promise<SyncedBookRemoval[]> =>
    repository.findSyncRemovals(userId, source)

  /** The titles of one library whose book the reader deleted, by ASIN. */
  export const removedAsins = async (userId: UserId, source: SyncSource): Promise<Set<string>> =>
    new Set((await repository.findSyncRemovals(userId, source)).map(({ asin }) => asin))

  export const byId = async (userId: UserId, bookId: BookId): Promise<BookView | undefined> => {
    const book = await repository.findById(userId, bookId)
    return book ? await withCover(book) : undefined
  }

  /** The library, optionally narrowed to one reading status, grouped into series
   *  sections. Filtering happens before grouping so a status filter empties a
   *  saga's section rather than leaving an empty heading behind. */
  export const library = async (
    userId: UserId,
    status?: ReadingStatus,
  ): Promise<LibrarySection[]> => {
    const books = await repository.findAllByUser(userId)
    const kept = status ? books.filter((book) => book.status === status) : books
    const sections = groupedBySeries(await withCovers(kept))
    // One scan of the reader's opinions for every heading, rather than a lookup
    // per saga: a reader with forty sagas would otherwise pay forty reads.
    const opinions = new Map(
      (await SeriesOpinionQuery.all(userId)).map((opinion) => [opinion.seriesId, opinion]),
    )
    return sections.map((section) => {
      const opinion = section.series && opinions.get(section.series.saga)
      return opinion
        ? { ...section, opinion: { rating: opinion.rating, favorite: opinion.favorite ?? false } }
        : section
    })
  }

  /** One page of the Library tab: the reader's books in the order the tab
   *  draws them, optionally narrowed to their favourites or to one status.
   *  Read with a Firestore cursor, so a page costs its own rows rather than the
   *  whole library; covers are signed for the page only.
   *
   *  While a view's index is still building after a deploy, the whole library
   *  is sorted in memory instead: slower, never wrong.
   *
   *  `loved` is the favourites view: every book judged, its own heart or stars
   *  or its saga's, hearts first and then five stars down to one, each rank
   *  newest on the shelf first. Ranked in memory, from the library and the saga
   *  opinions: no index can order on stars a book borrows from its saga. */
  export const libraryPage = async (
    userId: UserId,
    page: { limit: number; after?: BookId },
    view: LibraryView,
  ): Promise<{ books: BookView[]; hasMore: boolean }> => {
    const statuses = shownStatusesOf(view)
    const shown = (book: Book) => inLibraryView(book, view) && statuses.includes(book.status)
    /** One page of books already in shelf order, with their covers signed. */
    const pageOf = async (ordered: readonly Book[]) => {
      const { books, hasMore } = shelfPageOf(ordered, page.limit, page.after)
      return { books: await withCovers(books), hasMore }
    }
    /** The view filtered and shelved in memory, from the whole library. */
    const shelvedInMemory = async () =>
      pageOf(shelvedOf((await repository.findAllByUser(userId)).filter(shown)))
    // "Coups de cœur": no index knows the stars a volume inherits from its
    // saga, and a page filtered after the cursor could come back empty with
    // more to come. The favourites are a small part of the library. An
    // installed build that draws the hearted sagas above the books leaves
    // their volumes out.
    if (view.favorite) {
      const [books, opinions] = await Promise.all([
        repository.findAllByUser(userId),
        SeriesOpinionQuery.all(userId),
      ])
      const sagas = sagaJudgementsOf(opinions)
      const hearted = heartedSagasOf(opinions)
      const kept = books.filter(
        (book) =>
          isLovedBook(book, sagas) &&
          shown(book) &&
          (!view.excludeLovedSeries || outsideHeartedSagas(book, hearted)),
      )
      return pageOf(shelvedOf(kept))
    }
    // A genre or a subgenre has no index: one shelf of a genre is a small part
    // of a library the request scans once, kept in memory for its next page.
    if ((view.genre || view.subgenre) && !view.loved) return shelvedInMemory()
    if (view.loved) {
      const [books, opinions] = await Promise.all([
        repository.findAllByUser(userId),
        SeriesOpinionQuery.all(userId),
      ])
      const seriesRatings = seriesRatingsOf(opinions)
      return pageOf(
        lovedFirst(books.filter(shown), (book) => lovedRankOfBook(book, seriesRatings), shelfOrder),
      )
    }
    try {
      const { books, hasMore } = await repository.findShelfPage(
        userId,
        { statuses, format: view.format },
        page.limit,
        page.after,
      )
      return { books: await withCovers(books), hasMore }
    } catch (error) {
      if (!missingIndex(error)) throw error
      logger.warn('library page index missing, sorted in memory', { error, view })
    }
    return shelvedInMemory()
  }

  /** Every book of the reader, for the search the app runs on the phone: one
   *  query, one document read per book. Covers are not signed — a signature
   *  lives an hour while the app keeps the index for days, and signing the
   *  whole library to draw a dozen rows is the cost the search avoids. The
   *  rows drawn ask `covers`. */
  export const searchIndex = async (userId: UserId): Promise<Book[]> =>
    repository.findAllByUser(userId)

  /** The covers of the reader's books among `ids`, signed for those alone. A
   *  book not theirs is left out rather than refused. */
  export const covers = async (
    userId: UserId,
    ids: readonly BookId[],
  ): Promise<{ id: BookId; coverUrl?: BookView['coverUrl'] }[]> =>
    (await withCovers(await repository.findByIds(userId, ids))).map(({ id, coverUrl }) =>
      coverUrl ? { id, coverUrl } : { id },
    )

  /** The published cover of an edition, from Amazon, Open Library or ePagine,
   *  for any domain that names a book by its ISBN. Never throws. */
  export const publishedCoverOf = (isbn13: Isbn13): Promise<CoverUrl | undefined> =>
    publishedCover(isbn13)

  /** A cover for a book, however little is known of it: the published cover of
   *  its ISBN when it has one, else one found by its title and first author in
   *  its language (`shelfCoverOf`). Keyed on the ISBN alone, a scan the
   *  grounded step found no ISBN for was saved coverless and stayed so
   *  (2026-12-03). Without an author a title alone is too loose a search to
   *  trust a cover from. Free sources only; never throws. */
  export const coverOfBook = async (book: {
    isbn13?: Isbn13
    title: string
    author?: string
    volume?: number
    language: BookLanguage
  }): Promise<CoverUrl | undefined> => {
    const byIsbn = book.isbn13 ? await publishedCover(book.isbn13) : undefined
    if (byIsbn || !book.author) return byIsbn
    return shelfCoverOf({ ...book, author: book.author })
  }

  /** The address of the cover a book is drawn with wherever it shows — its
   *  owner's page, a friend's, a feed — from one rule (`coverSourcesOf`): the
   *  one picked, the Kindle's, the photo, then the publisher's. Every reader of
   *  a cover goes through here, so a friend never sees another cover than the
   *  owner does. */
  export const coverUrlOf = async (
    book: Pick<Book, 'chosenCover' | 'kindleCoverUrl' | 'coverPath' | 'publishedCoverUrl'>,
  ): Promise<string | undefined> => {
    const { coverPath, publishedCoverUrl } = coverSourcesOf(book)
    return coverPath ? objectStore().downloadUrl(coverPath) : publishedCoverUrl
  }

  /** The ISBNs Open Library files under a work's title and author, in its
   *  edition's language: for a book no other lookup found an ISBN for. Never
   *  throws. */
  export const isbnsOfWork = async (book: {
    title: string
    author: string
    volume?: number
    language: BookLanguage
  }): Promise<Isbn13[]> => isbnsInLanguage(await openLibraryIsbnsOf(book), book.language)

  /** The works Open Library files under a title and an author, each with its
   *  authors and its ISBNs: for a match the caller confirms. Never throws. */
  export const worksOf = (book: {
    title: string
    author: string
    volume?: number
    language: BookLanguage
  }): Promise<OpenLibraryWork[]> => openLibraryWorksOf(book)

  /** What Open Library records of the edition an ISBN names. Never throws. */
  export const editionOfIsbn = (isbn13: Isbn13): Promise<OpenLibraryEdition | undefined> =>
    openLibraryEditionOf(isbn13)

  /** The language an ISBN's registration group publishes in, if it says. */
  export const languageOfIsbn = (isbn: string): BookLanguage | undefined => isbnLanguage(isbn)

  /** The cover Open Library files under a work's title and author: the
   *  original edition's, for a bibliography. Throws when Open Library fails. */
  export const coverByTitle = (title: string, author: string): Promise<CoverUrl | undefined> =>
    openLibraryCoverByTitle(title, author)

  /** Whether an address a reader pasted serves an image. Never throws. */
  export const isImageAt = (url: CoverUrl): Promise<boolean> => servesImage(url)

  /** The reader's volumes of a saga, every edition of it. */
  export const bySaga = async (userId: UserId, saga: SagaKey): Promise<Book[]> =>
    repository.findBySaga(userId, saga)

  /** The volumes of one saga the reader holds, in the order the saga runs, with
   *  their covers — only one edition's when `edition` names it. Covers are
   *  signed for these volumes alone, not for the whole library. */
  export const sagaVolumes = async (
    userId: UserId,
    saga: SagaKey,
    edition?: BookLanguage,
  ): Promise<BookView[]> => {
    const held = await repository.findBySaga(userId, saga)
    const kept = edition ? held.filter((book) => book.language === edition) : held
    return withCovers(inSagaOrder(kept))
  }

  /** The reader's books linked to one Audible title — one, as a recording is
   *  its own record — without reading the whole library. */
  export const byAudibleAsin = (userId: UserId, asin: AudibleAsin): Promise<Book[]> =>
    repository.findByAudibleAsin(userId, asin)

  export const all = async (userId: UserId): Promise<Book[]> => repository.findAllByUser(userId)

  /** The reader's books without their synopsis: what a screen listing the
   *  library reads, at about half the cost of `all`. Read only — a book from
   *  here is never saved back. */
  export const shelf = async (userId: UserId): Promise<ShelfBook[]> =>
    repository.findShelfByUser(userId)

  /** A reader's books as somebody else may see them: everything they did not
   *  mark "do not share". The one place the `hidden` flag is enforced, so a
   *  shared view cannot forget it.
   *
   *  Covers are not signed here: a profile draws three shortlists out of a whole
   *  library, and signing four hundred URLs to show thirty is four hundred calls
   *  for nothing. Pass what will actually be drawn through `withSignedCovers`.
   *
   *  Without the synopses, as `shelf`: every view built from here is a list, and
   *  a friend's book opened on its page is read whole by `sharedById`. */
  export const shared = async (userId: UserId): Promise<ShelfBook[]> =>
    (await repository.findShelfByUser(userId)).filter((book) => !book.hidden)

  /** The volumes of one saga a reader holds, as somebody else may see them:
   *  the ones marked "do not share" left out. Covers unsigned. */
  export const sharedInSaga = async (userId: UserId, saga: SagaKey): Promise<Book[]> =>
    (await repository.findBySaga(userId, saga)).filter((book) => !book.hidden)

  /** One of a reader's books as somebody else may see it: null when it is not
   *  theirs, does not exist, or is marked "do not share" — three answers a
   *  friend must not be able to tell apart. */
  export const sharedById = async (
    userId: UserId,
    bookId: BookId,
  ): Promise<BookView | undefined> => {
    const book = await repository.findById(userId, bookId)
    return book && !book.hidden ? await withCover(book) : undefined
  }

  /** The title and first author of one of the reader's books: the story it
   *  tells, for finding other copies of it. No cover signed. */
  export const storyOf = async (
    userId: UserId,
    bookId: BookId,
  ): Promise<{ title: string; author?: string } | undefined> => {
    const book = await repository.findById(userId, bookId)
    return book && { title: book.title, author: book.authors[0] }
  }

  /** The copies other readers keep of one story, as somebody else may see
   *  them: the ones marked "do not share" left out. Found on the exact title,
   *  then held to the same story on the shelf key, so a namesake by another
   *  author is not one. Covers unsigned. The `viewerId`'s own copies are
   *  kept even when marked: what they hide, they hide from others. */
  export const sharedCopiesOf = async (
    userIds: readonly UserId[],
    story: { title: string; author?: string },
    viewerId?: UserId,
  ): Promise<ShelfBook[]> => {
    if (userIds.length === 0) return []
    const key = shelfKeyOf(story.title, story.author)
    return (await repository.findCopiesByTitle(userIds, story.title)).filter(
      (book) =>
        (!book.hidden || book.userId === viewerId) &&
        shelfKeyOf(book.title, book.authors[0]) === key,
    )
  }

  /** The story a friend's book tells, as the reader may see it: undefined
   *  for a copy marked "do not share", as for a book that does not exist. */
  export const sharedStoryOf = async (
    userId: UserId,
    bookId: BookId,
  ): Promise<{ title: string; author?: string } | undefined> => {
    const book = await repository.findById(userId, bookId)
    return book && !book.hidden ? { title: book.title, author: book.authors[0] } : undefined
  }

  /** The stories the reader already owns, as shelf keys: whether a book seen
   *  elsewhere — a friend's copy, a suggestion — is one they have. */
  export const shelfKeys = async (userId: UserId): Promise<Set<string>> =>
    shelfKeysOf(await repository.findNamesByUser(userId))

  /** The record the reader already keeps of a book they are about to add, for
   *  the scan to warn before a second copy lands on the shelf. */
  export const copyOf = async (
    userId: UserId,
    candidate: { title: string; authors: readonly string[]; isbn13?: string },
  ): Promise<BookView | undefined> => {
    const copy = copyOfBook(await repository.findAllByUser(userId), candidate)
    return copy ? await withCover(copy) : undefined
  }

  /** Sign the covers of the books that are about to be drawn. */
  export const withSignedCovers = (books: readonly Book[]): Promise<BookView[]> => withCovers(books)

  /** The reader's own subgenre vocabulary, for the edit form to propose. */
  export const subgenres = async (userId: UserId, language: BookLanguage): Promise<Subgenre[]> =>
    subgenresOf(await repository.findShelfByUser(userId), language)

  /** The reader's subgenres and sagas together, for the edit form: one scan of
   *  the library where asking for each apart would cost two. */
  export const vocabulary = async (
    userId: UserId,
    language: BookLanguage,
  ): Promise<ShelfVocabulary> => vocabularyOf(await repository.findShelfByUser(userId), language)
}

// Firestore refuses a query whose composite index does not exist, or is still
// building. Over gRPC, the transport here, that is FAILED_PRECONDITION (code 9).
// Over REST, the transport from 2026-11-10 to 2026-12-06, Firestore answers HTTP 400 and
// google-gax maps the HTTP status rather than the body's `status`, so the error
// carries INVALID_ARGUMENT (code 3), no status at all, and only its message
// says an index is wanted. The message is what the two shapes share.
const INDEX_WANTED = /requires an index|index is currently building/i

const missingIndex = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false
  const { code, status, message } = error as { code?: unknown; status?: unknown; message?: unknown }
  if (code === 9 || status === 'FAILED_PRECONDITION') return true
  return typeof message === 'string' && INDEX_WANTED.test(message)
}

// Cover URLs are signed one by one because each signature is a separate call, but
// a page of them is signed concurrently rather than in sequence: a 40-row library
// would otherwise pay 40 round trips end to end.
const withCovers = (books: readonly Book[]): Promise<BookView[]> =>
  Promise.all(books.map(withCover))

// The Kindle cover first, then the reader's own photo, then the publisher's —
// see `coverSourcesOf`. None is a guarantee the image loads, so the app keeps
// its placeholder for a URL that fails.
const withCover = async (book: Book): Promise<BookView> => {
  const { coverPath, publishedCoverUrl } = coverSourcesOf(book)
  if (coverPath) return { ...book, coverUrl: await objectStore().downloadUrl(coverPath) }
  return publishedCoverUrl ? { ...book, coverUrl: publishedCoverUrl } : book
}
