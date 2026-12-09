import type { WriteBatch } from 'firebase-admin/firestore'
import { AnalyticsUseCase } from '~/domain/analytics/use-case'
import {
  completedByCatalogue,
  coverCandidatesOf,
  coverWorthSeeking,
  mediaFor,
  mendedNames,
  recordJoinedBy,
  refreshedFacts,
} from '~/domain/book/business-rules'
import { BookCommand, type BookEdit, type NewBook } from '~/domain/book/command'
import {
  isbnCoversOf,
  isCoverGone,
  isImageAt,
  otherEditionCoversOf,
  publishedCoverOf,
  shelfCoverOf,
} from '~/domain/book/infrastructure/published-cover'
import { PageCount as PageCountOf } from '~/domain/book/primitives'
import { BookQuery } from '~/domain/book/query'
import type {
  Book,
  BookFormat,
  BookId,
  BookLanguage,
  BookMedium,
  ChosenCover,
  CoverChoice,
  Isbn13 as Isbn13Type,
  PageCount,
  Publisher,
  ReadingNote,
  ReadingStatus,
  Recommendation,
  SeriesEntry,
  StarRating,
} from '~/domain/book/types'
import { DEFAULT_BOOK_LANGUAGE } from '~/domain/book/types'
import { releaseFormatOf } from '~/domain/discovery/business-rules'
import { QuotaQuery } from '~/domain/quota/query'
import { releaseKeyOf } from '~/domain/release/business-rules'
import { ReleaseQuery } from '~/domain/release/query'
import { ScanCommand } from '~/domain/scan/command'
import type { LibraryEdition, ScanResult } from '~/domain/scan/types'
import { logRefusal, ScanUseCase } from '~/domain/scan/use-case'
import { numberInCatalogue } from '~/domain/series/business-rules'
import { seriesKeyOf } from '~/domain/series/primitives'
import type { Series, SeriesId, SeriesName, VolumeNumber } from '~/domain/series/types'
import { SeriesUseCase } from '~/domain/series/use-case'
import type { Language } from '~/domain/shared/language'
import type { AuthorName, BookTitle, UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import { objectStore } from '~/system/object-store'
import { optionally as optional } from '~/utils/input'
import { NIGHTLY_BUDGET_MS } from '~/utils/nightly-pass'
import { slugify } from '~/utils/slug'

const logger = createLogger('book')

/** How long a page opening waits on the free cover sources before it answers
 *  without: each source has its own three seconds, and the page must not hang
 *  on three of them in turn. A cover found later is still written. */
const COVER_ON_OPENING_MS = 4000

/** A book ticked on a shelf photo, as the checklist left it: what its spine
 *  printed, with the title and authors the reader may have corrected. */
export type ShelfPick = {
  title: BookTitle
  authors: AuthorName[]
  publisher?: Publisher
  /** The edition's: printed on the spine, else the language of the app. */
  language: BookLanguage
  format?: BookFormat
  media?: BookMedium[]
  seriesName?: SeriesName
  volume?: VolumeNumber
}

/** How many flagged books one query reads: a run looks up about two dozen in
 *  its two minutes, so a page is rarely read twice. */
const CATALOGUE_PAGE = 30

/** The pause between two lookups of the pass: the BnF and Open Library are
 *  free services, asked one book at a time and never in a burst. */
const CATALOGUE_PAUSE_MS = 1000

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** What one run of the catalogue pass did. */
export type CataloguePassRun = {
  /** Books asked of the catalogues, flag cleared. */
  looked: number
  /** Of those, books that gained at least one fact. */
  completed: number
  /** Lookups that threw, left flagged for the next run. */
  failed: number
}

/** The ISBNs of the reader's other volumes of a saga, which a free catalogue
 *  searched by a title the volumes share answers for this one: volume 1 for
 *  volume 2. A volume is its kind and number; unnumbered, its title, as the
 *  scan tells them apart. One query, only for a book in a saga. */
const otherVolumesIsbnsOf = async (
  userId: UserId,
  book: { title: string; series?: Pick<SeriesEntry, 'saga' | 'volume' | 'kind'> },
): Promise<ReadonlySet<string>> => {
  const { series } = book
  if (!series) return new Set()
  const sameVolume = (other: Book) =>
    other.series?.kind === series.kind &&
    (series.volume !== undefined
      ? other.series.volume === series.volume
      : slugify(other.title) === slugify(book.title))
  const held = await BookQuery.bySaga(userId, series.saga)
  return new Set(
    held.flatMap((other) => (other.isbn13 && !sameVolume(other) ? [other.isbn13] : [])),
  )
}

/** The edition an ISBN the book already holds is filed under on Open Library,
 *  when it is a printed one: its pages and publisher, never another title. */
const editionOfOwnIsbn = async (isbn13: Isbn13Type): Promise<LibraryEdition | undefined> => {
  const record = await BookQuery.editionOfIsbn(isbn13)
  if (!record?.printed) return undefined
  const pageCount = optional(record.pageCount, PageCountOf)
  return {
    isbn13,
    ...(record.title ? { title: record.title } : {}),
    ...(record.publisher ? { publisher: record.publisher } : {}),
    ...(pageCount ? { pageCount } : {}),
  }
}

/** What the free catalogues confirm of a book and it still lacks — never the
 *  ISBN of another volume of its saga the reader holds. A book with an ISBN is
 *  read by it; one without is matched by title, author and language. */
const catalogueFactsOf = async (book: Book) => {
  const edition = book.isbn13
    ? await editionOfOwnIsbn(book.isbn13)
    : await ScanCommand.confirmedEditionOf(
        {
          title: book.title,
          authors: book.authors,
          format: book.format,
          language: book.language ?? DEFAULT_BOOK_LANGUAGE,
          volume: book.series?.volume,
        },
        { taken: await otherVolumesIsbnsOf(book.userId, book) },
      )
  const filled = completedByCatalogue(
    {
      title: book.title,
      authors: book.authors,
      isbn13: book.isbn13,
      pageCount: book.pageCount,
      publisher: book.publisher,
      synopsis: book.synopsis,
    },
    edition,
  )
  const coverless =
    !book.publishedCoverUrl && !book.kindleCoverUrl && !book.coverPath && !book.chosenCover
  const publishedCoverUrl =
    coverless && filled.isbn13
      ? await BookQuery.coverOfBook({
          isbn13: filled.isbn13,
          title: book.title,
          author: book.authors[0],
          volume: book.series?.volume,
          language: book.language ?? DEFAULT_BOOK_LANGUAGE,
        })
      : undefined
  return {
    ...(filled.isbn13 && !book.isbn13 ? { isbn13: filled.isbn13 } : {}),
    ...(filled.pageCount && !book.pageCount ? { pageCount: filled.pageCount } : {}),
    ...(filled.publisher && !book.publisher ? { publisher: filled.publisher } : {}),
    ...(filled.synopsis && !book.synopsis ? { synopsis: filled.synopsis } : {}),
    ...(publishedCoverUrl ? { publishedCoverUrl } : {}),
  }
}

/** Every change a reader makes to their library, kept in step with the analytics
 *  view behind the home dashboard. The GraphQL layer writes books through here,
 *  never through `BookCommand` directly, so no write can forget the view.
 *
 *  The book and the view's stale flag land in one batch: the view can never look
 *  fresh while a book it does not reflect is already stored. */
/** A new book with the cover a reader picked for its release while nobody
 *  here held it — on a wish, a discovery, an announced volume — so the cover
 *  drawn there follows it onto the shelf. */
const withReleaseCover = async (book: NewBook, format: BookFormat): Promise<NewBook> => {
  if (book.chosenCover) return book
  const key = releaseKeyOf(
    book.title,
    book.authors?.[0],
    releaseFormatOf(format),
    book.language ?? DEFAULT_BOOK_LANGUAGE,
  )
  const chosen = (await ReleaseQuery.byKeys([key])).get(key)?.chosenCover
  return chosen ? { ...book, chosenCover: { source: 'url', url: chosen.url } } : book
}

/** A book added from the app with what the free catalogues say of it, when
 *  it came without an ISBN: the edition the BnF or Open Library lists under
 *  its title and author, its page count, publisher and blurb where the
 *  catalogue has them, and the published cover the ISBN leads to. Whatever
 *  the app sent stands (`completedByCatalogue`). A printed book still without
 *  a genre waits for its first opening to be described, as a shelf pick
 *  does: no free source knows genres. No model call here.
 *
 *  A saga volume is searched with its number, and never takes the ISBN of
 *  another volume the reader holds (`otherVolumesIsbnsOf`). */
const withCatalogueFacts = async (userId: UserId, book: NewBook): Promise<NewBook> => {
  const format = book.format ?? 'book'
  const author = book.authors?.[0]
  // A recording has no ISBN, and a title alone is too loose a search to trust.
  if (format === 'audiobook' || !author) return book
  const language = book.language ?? DEFAULT_BOOK_LANGUAGE
  const edition = book.isbn13
    ? undefined
    : await ScanCommand.catalogueEditionOf(
        {
          title: book.title,
          authors: book.authors ?? [],
          format,
          language,
          series: book.series,
          publisher: book.publisher,
          pageCount: book.pageCount,
        },
        // Only stands in when the book names no language, which it always does here.
        language === 'fr' ? 'fr' : 'en',
        await otherVolumesIsbnsOf(userId, book),
      )
  const completed = completedByCatalogue(book, edition)
  const publishedCoverUrl =
    completed.publishedCoverUrl ??
    (completed.chosenCover || completed.kindleCoverUrl || completed.coverPath
      ? undefined
      : await BookQuery.coverOfBook({
          isbn13: completed.isbn13,
          title: completed.title,
          author,
          volume: completed.series?.volume,
          language,
        }))
  return {
    ...completed,
    ...(publishedCoverUrl ? { publishedCoverUrl } : {}),
    ...(completed.genre ? {} : { awaitingDescription: true as const }),
  }
}

export namespace BookUseCase {
  /** A book as its page opens: one that still draws the stand-in has its cover
   *  sought then, from the free sources alone (Amazon, Open Library, ePagine),
   *  whatever brought it — a Goodreads or Kindle import, a scan that found none.
   *  A search that comes back empty is remembered (`coverSoughtAt`), so the
   *  next openings ask nothing until `COVER_RETRY_DAYS` have passed. Never a
   *  paid call, and never more than `COVER_ON_OPENING_MS` of the page's time. */
  export const withCoverOnOpening = async (
    userId: UserId,
    book: Book,
    now = new Date(),
  ): Promise<Book> => {
    if (!coverWorthSeeking(book, now)) return book
    const search = (async () => {
      const cover = await BookQuery.coverOfBook({
        isbn13: book.isbn13,
        title: book.title,
        author: book.authors[0],
        volume: book.series?.volume,
        language: book.language ?? DEFAULT_BOOK_LANGUAGE,
      })
      const edited = await BookCommand.edit(
        userId,
        book.id,
        cover ? { publishedCoverUrl: cover, coverSoughtAt: undefined } : { coverSoughtAt: now },
        now,
      )
      return typeof edited === 'string' ? book : edited
    })().catch((error) => {
      logger.warn('cover on opening failed', { error, bookId: book.id })
      return book
    })
    const late = new Promise<Book>((resolve) =>
      setTimeout(() => resolve(book), COVER_ON_OPENING_MS).unref?.(),
    )
    return Promise.race([search, late])
  }

  /** The quarter-hourly pass over the books still to be looked up
   *  (`awaitingCatalogue`): the Kindle ebooks an import flags, and the older
   *  records migration 054 flagged. A book with an ISBN is read by it on Open
   *  Library; one without is asked of the free catalogues — the BnF for
   *  a French edition, Open Library — by title, author and language, and given
   *  the ISBN, pages, publisher and blurb of the edition they confirm
   *  (`ScanCommand.confirmedEditionOf`), never in place of what the record
   *  holds. A book is asked once: the flag clears whether or not an edition was
   *  confirmed. The Kindle cover stays first (`coverSourcesOf`); a book with no
   *  cover of any kind takes the one its ISBN leads to.
   *
   *  One book at a time, a pause between two, to be a polite caller of two free
   *  services; stopped by the time budget, and resumed by the next run, since a
   *  book looked up has left the list. No model call, nothing billed. */
  export const completeFromCatalogues = async (
    budgetMs = NIGHTLY_BUDGET_MS,
    startedAt = Date.now(),
    pauseMs = CATALOGUE_PAUSE_MS,
  ): Promise<CataloguePassRun> => {
    const run: CataloguePassRun = { looked: 0, completed: 0, failed: 0 }
    const timeLeft = () => Date.now() - startedAt < budgetMs
    while (timeLeft()) {
      const page = await BookQuery.awaitingCatalogue(CATALOGUE_PAGE)
      if (page.length === 0) break
      for (const book of page) {
        if (!timeLeft()) break
        if (run.looked + run.failed > 0) await pause(pauseMs)
        try {
          const filled = await catalogueFactsOf(book)
          await AnalyticsUseCase.whileStale(book.userId, () =>
            BookCommand.fillFromCatalogue(book.userId, book.id, filled),
          )
          run.looked++
          if (Object.keys(filled).length > 0) run.completed++
        } catch (error) {
          // Left flagged: the next run asks again. Counted so a run that only
          // fails stops here rather than spinning on the same page.
          run.failed++
          logger.warn('catalogue lookup failed', { error, bookId: book.id })
        }
      }
      if (run.failed > 0 && run.looked === 0) break
    }
    logger.info('catalogue pass done', { ...run })
    return run
  }

  /** The saga is named as its catalogue names it, when it has one.
   *
   *  A book the reader already keeps on another medium — the paperback of a
   *  Kindle title, the Kindle copy of a paperback — joins that record rather
   *  than landing beside it: paper or screen, it is one book. */
  export const add = async (userId: UserId, input: NewBook) => {
    const [named] = await SeriesUseCase.filedAfterCatalogues([input])
    const format = named.format ?? 'book'
    // A recording joins nothing, so the library is not read for it.
    const joined =
      format !== 'audiobook' &&
      recordJoinedBy(await BookQuery.all(userId), {
        title: named.title,
        authors: named.authors ?? [],
        isbn13: named.isbn13,
        format,
        media: mediaFor(format, named.media),
        language: named.language,
        series: named.series,
      })
    return withAnalytics(userId, async (batch) => {
      if (!joined)
        return BookCommand.add(userId, await withReleaseCover(named, format), undefined, batch)
      const book = await BookCommand.join(userId, joined.id, named, undefined, batch)
      if (book === 'not-found') throw new Error('a book just read from the library is gone')
      return book
    })
  }

  /** A book the reader adds from a screen of the app — typed, taken from a
   *  suggestion, a prize, a wish, a saga — completed by the free catalogues
   *  before it is saved (`withCatalogueFacts`), so it never lands without the
   *  ISBN, pages and cover a catalogue could have given it. */
  export const addFromApp = async (userId: UserId, input: NewBook) =>
    add(userId, await withCatalogueFacts(userId, input))

  export const edit = (userId: UserId, bookId: BookId, edit: BookEdit) =>
    withAnalytics(userId, (batch) => BookCommand.edit(userId, bookId, edit, undefined, batch))

  /** Catalogue a book ticked on a shelf photo from what its spine printed, with
   *  no model call: a cover found by title through Open Library, the saga keyed
   *  from its printed name, and the record flagged until its first opening
   *  describes it (`describe`). Costs nothing and spends nothing since
   *  2026-12-06: a library comes in whole, and only its description may need a
   *  paid web search. Premium only. Like any addition, a book the reader keeps
   *  on another medium joins that record. */
  export const addFromShelf = async (userId: UserId, pick: ShelfPick) => {
    const allowance = await QuotaQuery.allowanceOf(userId)
    if (allowance.plan !== 'premium') {
      logRefusal(userId, allowance)
      return 'quota-exhausted' as const
    }
    const format = pick.format ?? 'book'
    const author = pick.authors[0]
    // Without an author a title alone is too loose a search to trust a cover from.
    const publishedCoverUrl = author
      ? await shelfCoverOf({
          title: pick.title,
          author,
          volume: pick.volume,
          language: pick.language,
        })
      : undefined
    // Keyed as a scan keys it; without an author there is no stable key.
    const series =
      pick.seriesName && author
        ? {
            saga: seriesKeyOf(pick.seriesName, author, format),
            name: pick.seriesName,
            volume: pick.volume,
            kind: 'main' as const,
          }
        : undefined
    const book = await add(userId, {
      title: pick.title,
      authors: pick.authors,
      format,
      media: pick.media,
      publisher: pick.publisher,
      language: pick.language,
      series,
      publishedCoverUrl,
      awaitingDescription: true,
      origin: { kind: 'shelf' },
    })
    return book
  }

  /** Describe a book added from a shelf photo, the first time its page is
   *  opened or while the app prepares an import: looked up as a refresh looks it
   *  up, its facts written, the flag cleared. Its web search is paid for as
   *  `describeOnFirstOpening` says; a book the free catalogues alone cannot
   *  describe comes back as it is, still flagged. A book not flagged comes back
   *  as it is, with no model call: this is never a free refresh. A failed
   *  lookup writes nothing and leaves the flag, for the next opening to retry.
   *
   *  A test reader's book is never looked up: the nightly end-to-end runs sign
   *  in against production and must spend nothing on the model. Its flag
   *  clears and it stays as it was typed. */
  export const describe = async (
    userId: UserId,
    bookId: BookId,
    language: Language,
    { testReader = false }: { testReader?: boolean } = {},
  ) => {
    const book = await BookQuery.byId(userId, bookId)
    if (!book) return 'not-found' as const
    if (!book.awaitingDescription) return book
    if (testReader) return BookUseCase.edit(userId, book.id, { awaitingDescription: undefined })
    const found = await ScanUseCase.describeOnFirstOpening(userId, seenOf(book), language)
    if (found === 'waiting') return book
    if (typeof found === 'string' || 'failed' in found) return found
    return rewrittenFrom(userId, book, found, language)
  }

  /** Bring a record up to date: the book is looked up again, from what names
   *  it, as a volume the release watch announced is, and the facts that
   *  describe the work are rewritten from what was found — see
   *  `refreshedFacts`. Metered like any lookup: one scan, spent only once the
   *  model answered, and nothing written when it did not.
   *
   *  The published cover is sought by the ISBN the lookup found, then by the
   *  one already on the record, which the lookup may not have named. When
   *  neither has one, a stored cover that no longer loads is dropped, so the
   *  app draws its placeholder at once rather than failing on a dead link. */
  export const refresh = async (userId: UserId, bookId: BookId, language: Language) => {
    const book = await BookQuery.byId(userId, bookId)
    if (!book) return 'not-found' as const
    const seen = seenOf(book)
    // A volume is looked up as the volume it is, or a refresh of volume 2 of a
    // saga whose volumes are all titled after it brings back volume 1's ISBN.
    const found = book.series
      ? await ScanUseCase.lookUpVolume(userId, { ...seen, series: book.series }, language)
      : await ScanUseCase.lookUpEdition(userId, seen, language)
    if (typeof found === 'string' || 'failed' in found) return found
    return rewrittenFrom(userId, book, found, language)
  }

  /** The covers the reader may pick for a book, the one drawn now first:
   *  what the record holds, and what Amazon and Open Library have for its
   *  ISBN and for its other editions in its language. Free — no model call,
   *  no scan spent — and a source that fails is a cover not offered. */
  export const coverChoices = async (
    userId: UserId,
    bookId: BookId,
  ): Promise<CoverChoice[] | 'not-found'> => {
    const book = await BookQuery.byId(userId, bookId)
    if (!book) return 'not-found'
    const author = book.authors[0]
    const [byIsbn, otherEditions] = await Promise.all([
      book.isbn13 ? isbnCoversOf(book.isbn13) : {},
      // Without an author a title alone is too loose a search to trust a cover from.
      author
        ? otherEditionCoversOf({
            title: book.title,
            author,
            volume: book.series?.volume,
            language: book.language ?? DEFAULT_BOOK_LANGUAGE,
            isbn13: book.isbn13,
          })
        : [],
    ])
    const { coverPath } = book
    return Promise.all(
      coverCandidatesOf(book, { ...byIsbn, otherEditions }).map(
        async (candidate): Promise<CoverChoice> => {
          if (candidate.source !== 'photo') return candidate
          if (!coverPath) throw new Error('a photo is offered only for a book that has one')
          return { ...candidate, url: await objectStore().downloadUrl(coverPath) }
        },
      ),
    )
  }

  /** Draw the book with the cover the reader picked. An address must serve an
   *  image: a pasted link to a shop's page would leave the placeholder for good. */
  export const chooseCover = async (userId: UserId, bookId: BookId, cover: ChosenCover) => {
    if (cover.source === 'url' && !(await isImageAt(cover.url))) return 'not-an-image' as const
    return withAnalytics(userId, (batch) =>
      BookCommand.chooseCover(userId, bookId, cover, undefined, batch),
    )
  }

  export const setStatus = (userId: UserId, bookId: BookId, status: ReadingStatus) =>
    withAnalytics(userId, (batch) =>
      BookCommand.setStatus(userId, bookId, status, undefined, batch),
    )

  export const recordPage = (userId: UserId, bookId: BookId, page: PageCount) =>
    withAnalytics(userId, (batch) => BookCommand.recordPage(userId, bookId, page, undefined, batch))

  export const rate = (userId: UserId, bookId: BookId, rating: StarRating) =>
    withAnalytics(userId, (batch) => BookCommand.rate(userId, bookId, rating, undefined, batch))

  export const unrate = (userId: UserId, bookId: BookId) =>
    withAnalytics(userId, (batch) => BookCommand.unrate(userId, bookId, undefined, batch))

  export const annotate = (userId: UserId, bookId: BookId, note: ReadingNote | undefined) =>
    withAnalytics(userId, (batch) => BookCommand.annotate(userId, bookId, note, undefined, batch))

  export const recommend = (
    userId: UserId,
    bookId: BookId,
    recommendation: Recommendation | undefined,
  ) =>
    withAnalytics(userId, (batch) =>
      BookCommand.recommend(userId, bookId, recommendation, undefined, batch),
    )

  export const setFavorite = (userId: UserId, bookId: BookId, favorite: boolean) =>
    withAnalytics(userId, (batch) =>
      BookCommand.setFavorite(userId, bookId, favorite, undefined, batch),
    )

  export const setHidden = (userId: UserId, bookId: BookId, hidden: boolean) =>
    withAnalytics(userId, (batch) =>
      BookCommand.setHidden(userId, bookId, hidden, undefined, batch),
    )

  export const remove = (userId: UserId, bookId: BookId) =>
    withAnalytics(userId, (batch) => BookCommand.remove(userId, bookId, new Date(), batch))

  /** Give every reader's volumes of a saga in one edition the name its
   *  catalogue gives it — and, given the catalogue, the number it lists a
   *  volume held unnumbered at (`numberInCatalogue`): a saga catalogued after
   *  its volumes were shelved, by an import above all, would otherwise count
   *  them nowhere, and show finished on its screen but two of three on the
   *  home. Flags the view of each reader rewritten: what they and their
   *  friends are shown names and counts the saga too. Across readers, so not
   *  one batch: each view is flagged once its reader's volumes are written, and
   *  a rebuild that ran meanwhile is flagged again by it. Answers how many
   *  readers were rewritten. */
  export const nameSeries = async (
    seriesId: SeriesId,
    name: SeriesName,
    catalogue?: Pick<Series, 'name' | 'volumes'>,
  ): Promise<number> => {
    const readers = await BookCommand.nameSeries(
      seriesId,
      name,
      (book) => catalogue && numberInCatalogue(catalogue, book, book.language),
    )
    await Promise.all(readers.map((reader) => AnalyticsUseCase.markStale(reader)))
    return readers.length
  }
}

/** What names a book, to look it up again. */
const seenOf = (book: Book): ScanResult => ({
  recognized: true,
  title: book.title,
  authors: book.authors,
  format: book.format,
  publisher: book.publisher,
  language: book.language,
  series: book.series,
  // Said so a lookup that finds no synopsis knows the record keeps its own.
  synopsis: book.synopsis,
  subgenres: [],
})

/** The facts that describe the work rewritten from what a lookup found — see
 *  `refreshedFacts` — and the book described from then on. The published cover
 *  is sought by the ISBN the lookup found, then by the one already on the
 *  record, which the lookup may not have named. When neither has one, a stored
 *  cover that no longer loads is dropped, so the app draws its placeholder at
 *  once rather than failing on a dead link. */
const rewrittenFrom = async (userId: UserId, book: Book, found: ScanResult, language: Language) => {
  const coverUrl =
    found.coverUrl ??
    (book.isbn13 && book.isbn13 !== found.isbn13 ? await publishedCoverOf(book.isbn13) : undefined)
  const facts = refreshedFacts(book, { ...found, coverUrl }, language)
  const coverGone =
    !coverUrl && book.publishedCoverUrl !== undefined && (await isCoverGone(book.publishedCoverUrl))
  return BookUseCase.edit(userId, book.id, {
    ...mendedNames(book, found),
    ...facts,
    ...(coverGone ? { publishedCoverUrl: undefined } : {}),
    awaitingDescription: undefined,
  })
}

// A book that was not found, or an edit refused, wrote nothing, so the view
// stays as it was. A command answers a refusal as a bare string and a write as
// the book it wrote, so any refusal added later is told apart without a list
// to keep in step.
const withAnalytics = <Outcome extends Book | string>(
  userId: UserId,
  write: (batch: WriteBatch) => Promise<Outcome>,
) => AnalyticsUseCase.afterWrite(userId, write, wrote)

const wrote = (outcome: Book | string): boolean => typeof outcome !== 'string'
