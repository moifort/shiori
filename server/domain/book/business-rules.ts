import type { NewBook } from '~/domain/book/command'
import { lettersApart, withoutAbsent } from '~/domain/book/copies'
import {
  Isbn13 as Isbn13Of,
  Publisher as PublisherOf,
  Synopsis as SynopsisOf,
} from '~/domain/book/primitives'
import type {
  Book,
  BookFormat,
  BookId,
  BookLanguage,
  BookMedium,
  BookView,
  CoverCandidate,
  CoverSource,
  CoverUrl,
  DrawnFormat,
  Isbn13,
  LibrarySection,
  LibraryView,
  Publisher,
  ReadingStatus,
  Recommendation,
  SeriesEntry,
  SeriesMembership,
  SeriesPlacement,
  ShelfVocabulary,
  StarRating,
  Subgenre,
  SyncedBookRemoval,
  TaggedSubgenre,
} from '~/domain/book/types'
import { DRAWN_FORMATS, READING_STATUSES } from '~/domain/book/types'
import type { LibraryEdition } from '~/domain/scan/types'
import { compareWithinSeries } from '~/domain/series/business-rules'
import { isAudioSeries, sagaKeyFor, seriesIdOf, seriesKeyOf } from '~/domain/series/primitives'
import type { SagaKey, SeriesName } from '~/domain/series/types'
import { lovedRankOf } from '~/domain/shared/rating'
import type { AuthorName, UserId } from '~/domain/shared/types'
import { ObjectPath } from '~/system/object-store/primitives'
import type { ObjectPath as ObjectPathValue } from '~/system/object-store/types'
import { isPresent, optionally } from '~/utils/input'
import { foldedText, slugify } from '~/utils/slug'

export {
  copyOf,
  keepsCopyOf,
  keepsStory,
  mediaFor,
  mergedCopies,
  recordJoinedBy,
  type Shelf,
  type ShelfCopy,
  sameAuthor,
  sameStory,
  shelfKeyOf,
  shelfKeysOf,
  shelfOf,
  titleWithoutAuthor,
} from '~/domain/book/copies'
export {
  datesAfterCorrection,
  datesAfterStatusChange,
  datesOnArrival,
  statusChangedAtOf,
  statusMoveOf,
  statusStampAfterChange,
} from '~/domain/book/reading-dates'

import { statusChangedAtOf } from '~/domain/book/reading-dates'

/** Arrange a library into the sections the list renders. A book that belongs to a
 *  saga sits under that saga's heading, ordered along the spine; everything else
 *  falls into a single trailing shelf.
 *
 *  A saga gets its own section even when the reader owns one volume of it. The
 *  alternative — grouping only from two volumes up — makes a book move between
 *  sections when an unrelated one is added, which reads as a bug.
 *
 *  Only the reader's own books appear. The catalogue never adds a row here: a
 *  volume the reader does not own is a proposal, and proposals live on the book
 *  and series screens, not in the library.
 *
 *  A saga held in two languages makes two sections, which is what the language
 *  is doing in the key. The volumes of a translation are different objects from
 *  the volumes of the original — other covers, other titles, read at other
 *  times — and one heading over both hid that. Books with no language recorded
 *  gather in a section of their own, which is honest: unknown is not French.
 *
 *  Sections come in three tiers, in the order the reader cares about them:
 *  what is being read, then what waits on the pile, then what is finished. A
 *  saga sits in the tier of its most active volume — one volume in progress
 *  lifts it to the top, whole — and a standalone book in its own status's
 *  tier, on a headless shelf trailing that tier's sagas: the leftovers, which
 *  must not bury the structure the reader came for. Within a tier the saga
 *  whose volume was most recently started, finished or put back on the pile
 *  comes first. Correcting a title or writing a note moves nothing: the list
 *  follows the reading, not the housekeeping. Inside a saga the spine order
 *  holds — a saga is read top to bottom, not by date. */
export const groupedBySeries = (books: readonly BookView[]): LibrarySection[] => {
  const bySeries = new Map<string, { section: LibrarySection['series']; books: SeriesBook[] }>()
  const standalone: BookView[] = []

  for (const book of books) {
    const membership = book.series
    if (!membership) {
      standalone.push(book)
      continue
    }
    // The edition id holds the language: one section per saga and edition.
    const key = membership.id
    const bucket = bySeries.get(key)
    if (bucket) bucket.books.push({ book, membership })
    else
      bySeries.set(key, {
        section: {
          id: membership.id,
          saga: membership.saga,
          name: membership.name,
          language: book.language,
        },
        books: [{ book, membership }],
      })
  }

  const sagas: LibrarySection[] = [...bySeries.values()].map(({ section, books: entries }) => ({
    series: section,
    books: [...entries].sort(compareEntries).map((entry) => entry.book),
  }))

  const sections: LibrarySection[] = []
  for (const status of statusTiers) {
    sections.push(...sagas.filter((saga) => tierOf(saga) === status).sort(compareSections))
    const shelf = sortedByStatusChange(standalone.filter((book) => book.status === status))
    if (shelf.length === 0) continue
    // A tier with no saga of its own would leave two headless shelves back to
    // back, which read as one with a gap in it: they are drawn as one.
    const previous = sections.at(-1)
    if (previous && !previous.series) previous.books.push(...shelf)
    else sections.push({ books: shelf })
  }
  return sections
}

/** The tiers the library is read in, most active first. */
const statusTiers: readonly ReadingStatus[] = ['reading', 'to-read', 'read', 'dropped']

/** The tier of a saga: that of its most active volume. */
const tierOf = (section: LibrarySection): ReadingStatus =>
  statusTiers.find((status) => section.books.some((book) => book.status === status)) ?? 'read'

/** A book paired with its membership, so the ordering below needs no non-null
 *  assertion: the pairing is what proves the book belongs to a saga. */
type SeriesBook = { book: BookView; membership: NonNullable<BookView['series']> }

const compareEntries = (left: SeriesBook, right: SeriesBook): number =>
  compareWithinSeries(
    { kind: left.membership.kind, number: left.membership.volume, title: left.book.title },
    { kind: right.membership.kind, number: right.membership.volume, title: right.book.title },
  )

// The saga with the most recent status change first; the name, then the
// language, break a tie so two sections never trade places between two reads
// of the same library.
const compareSections = (left: LibrarySection, right: LibrarySection): number => {
  const byStatusChange = lastStatusChangeOf(right) - lastStatusChangeOf(left)
  if (byStatusChange !== 0) return byStatusChange
  const byName = nameOf(left).localeCompare(nameOf(right))
  return byName !== 0 ? byName : languageOf(left).localeCompare(languageOf(right))
}

const lastStatusChangeOf = (section: LibrarySection): number =>
  Math.max(...section.books.map((book) => statusChangedAtOf(book).getTime()))

const nameOf = (section: LibrarySection): string => section.series?.name ?? ''

// An unrecorded language sorts last rather than first: a section that says
// nothing about its editions belongs under the ones that do.
const languageOf = (section: LibrarySection): string => section.series?.language ?? '\uffff'

const sortedByStatusChange = (books: readonly BookView[]): BookView[] =>
  [...books].sort(
    (left, right) =>
      statusChangedAtOf(right).getTime() - statusChangedAtOf(left).getTime() ||
      left.title.localeCompare(right.title),
  )

/** How far into a recording the reader is, as a whole percentage of its
 *  running time, rounded down so a title only reads 100 once the player got
 *  there. Undefined without a running time or a position — a printed book, or
 *  a recording the player never opened. */
export const listeningProgressOf = (
  book: Pick<Book, 'durationMinutes' | 'listenedMinutes'>,
): number | undefined => {
  if (book.durationMinutes === undefined || book.listenedMinutes === undefined) return undefined
  return Math.min(100, Math.floor((book.listenedMinutes / book.durationMinutes) * 100))
}

/** How far into a book the reader is, as a whole percentage of its page
 *  count, rounded down so a book only reads 100 on its last page. Undefined
 *  without a page count or a page reached. */
export const readingProgressOf = (
  book: Pick<Book, 'pageCount' | 'currentPage'>,
): number | undefined => {
  if (book.pageCount === undefined || book.currentPage === undefined) return undefined
  return Math.min(100, Math.floor((book.currentPage / book.pageCount) * 100))
}

/** Whispersync's positions to a printed page, the median over a reader's 24
 *  finished books on 2026-10-31 (1,823 to 3,026 from p10 to p90). Amazon gives no
 *  book's length here, so a page from a position is an estimate. */
export const KINDLE_POSITIONS_PER_PAGE = 2402

/** The page a Kindle position stands for. Short of the last one: the book is
 *  finished when Amazon says so, not when an estimate runs past its end.
 *  Undefined before the first page. */
export const pageAtKindlePosition = (
  position: number,
  pageCount: number | undefined,
): number | undefined => {
  const page = Math.floor(position / KINDLE_POSITIONS_PER_PAGE)
  const capped = pageCount === undefined ? page : Math.min(page, pageCount - 1)
  return capped >= 1 ? capped : undefined
}

/** What a position read from the Kindle changes on a book.
 *
 *  The Kindle takes the progress over when it moves, and only then: a page
 *  typed since the last sync stands until the reader reads on. A first position
 *  says nothing moved, so it only fills a book under way that has no page yet,
 *  and leaves a book on the pile there: anything opened years ago has one. Reading
 *  further takes a book off the pile.
 *
 *  Undefined when nothing changes, so a quiet night writes nothing. */
export const kindleMoveOf = (
  book: Pick<Book, 'status' | 'kindlePosition' | 'currentPage' | 'pageCount'>,
  position: number,
): { status: ReadingStatus; page?: number } | undefined => {
  const known = book.kindlePosition
  const moved = known !== undefined && position !== known
  const status =
    book.status === 'to-read' && known !== undefined && position > known ? 'reading' : book.status
  const fills = book.status === 'reading' && book.currentPage === undefined
  if (position === known && !fills) return undefined
  const page = moved || fills ? pageAtKindlePosition(position, book.pageCount) : undefined
  return page === undefined ? { status } : { status, page }
}

/** The Amazon Associates tag every store link carries. It belongs to amazon.fr
 *  alone — a tag is bound to one store and pays nothing on another — which is
 *  why every link points there, whatever store the reader's Kindle lives on. */
export const AMAZON_ASSOCIATE_TAG = 'polyforms09-21'

/** Where the book can be bought on amazon.fr, tagged. The exact product page
 *  when the record names one — its Kindle title, else the printed edition its
 *  ISBN stands for — and otherwise a search on its title and author, among
 *  recordings for an audiobook and among books for anything else. A 979 ISBN
 *  has no ISBN-10, the form Amazon's product pages answer to, so it is searched. */
export const amazonUrlOf = (
  book: Pick<Book, 'title' | 'authors' | 'format' | 'kindleAsin' | 'isbn13'>,
): string => {
  const page = (id: string) => `https://www.amazon.fr/dp/${id}?tag=${AMAZON_ASSOCIATE_TAG}`
  if (book.kindleAsin) return page(book.kindleAsin)
  const isbn10 = book.isbn13 ? isbn10Of(book.isbn13) : undefined
  if (isbn10) return page(isbn10)
  const search = new URLSearchParams({
    k: [book.title, book.authors[0]].filter(Boolean).join(' '),
    i: book.format === 'audiobook' ? 'audible' : 'stripbooks',
    tag: AMAZON_ASSOCIATE_TAG,
  })
  return `https://www.amazon.fr/s?${search}`
}

/** The ISBN-10 a 978 ISBN-13 was minted from, which is also the ASIN Amazon files
 *  a printed book under. A 979 ISBN never had an ISBN-10, so it has no such ASIN. */
export const isbn10Of = (isbn13: string): string | undefined => {
  if (!isbn13.startsWith('978')) return undefined
  const body = isbn13.slice(3, 12)
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (10 - index), 0)
  const check = (11 - (sum % 11)) % 11
  return `${body}${check === 10 ? 'X' : check}`
}

/** The stars a book shows: its own, else the rating of its saga. A saga rated
 *  as a whole rates each volume the reader read and left unrated — never one
 *  not read yet, which nobody has judged — and a rating given to the book
 *  itself always wins. `seriesRatings` is the reader's saga ratings, keyed by
 *  saga. */
export const shownRatingOf = (
  book: Pick<Book, 'rating' | 'series' | 'status'>,
  seriesRatings: ReadonlyMap<SagaKey, StarRating>,
): StarRating | undefined => book.rating ?? lentRatingOf(book, seriesRatings)

/** The rating of its saga a book borrows: only once read. */
export const lentRatingOf = (
  book: Pick<Book, 'series' | 'status'>,
  seriesRatings: ReadonlyMap<SagaKey, StarRating>,
): StarRating | undefined =>
  book.status === 'read' && book.series ? seriesRatings.get(book.series.saga) : undefined

/** Where a book sits in the favourites view: its own heart or stars, else
 *  those of its saga — lent only once the book is read, as a row draws them,
 *  since on a book not yet judged they would pass for a verdict. */
export const lovedRankOfBook = (
  book: Pick<Book, 'favorite' | 'rating' | 'series' | 'status'>,
  seriesRatings: ReadonlyMap<SagaKey, StarRating>,
): number | undefined =>
  lovedRankOf({
    favorite: book.favorite,
    rating: book.rating,
    lentRating: lentRatingOf(book, seriesRatings),
  })

/** The reader's saga ratings, keyed by saga, from their opinions. */
export const seriesRatingsOf = (
  opinions: readonly { seriesId: SagaKey; rating?: StarRating }[],
): Map<SagaKey, StarRating> =>
  new Map(
    opinions.flatMap((opinion) =>
      opinion.rating === undefined ? [] : [[opinion.seriesId, opinion.rating] as const],
    ),
  )

/** The sagas the reader hearted, from their opinions: among the favourites the
 *  saga stands for its volumes, which are then not drawn one by one. */
export const heartedSagasOf = (
  opinions: readonly { seriesId: SagaKey; favorite?: boolean }[],
): Set<SagaKey> =>
  new Set(opinions.flatMap((opinion) => (opinion.favorite === true ? [opinion.seriesId] : [])))

/** The fewest stars that put a book among "Coups de cœur": four and a half. */
export const LOVED_FLOOR = 4.5

/** What the reader said of each saga, keyed by saga: what a volume they left
 *  unrated inherits. */
export const sagaJudgementsOf = (
  opinions: readonly { seriesId: SagaKey; favorite?: boolean; rating?: StarRating }[],
): Map<SagaKey, { favorite?: boolean; rating?: StarRating }> =>
  new Map(opinions.map((opinion) => [opinion.seriesId, opinion]))

/** Whether a book sits among "Coups de cœur": hearted, rated four and a half
 *  stars or more, or — left unrated — a volume read of a saga the reader
 *  hearted or rated four and a half stars or more, whose judgement it
 *  inherits. A volume not read yet inherits nothing: the reader has not
 *  judged it, and the next volume of a loved saga is still on the pile. A
 *  volume rated on its own is judged on its own stars. */
export const isLovedBook = (
  book: Pick<Book, 'favorite' | 'rating' | 'series' | 'status'>,
  sagas: ReadonlyMap<SagaKey, { favorite?: boolean; rating?: StarRating }>,
): boolean => {
  if (book.favorite === true) return true
  if (book.rating !== undefined) return book.rating >= LOVED_FLOOR
  if (book.status !== 'read') return false
  const saga = book.series ? sagas.get(book.series.saga) : undefined
  return saga?.favorite === true || (saga?.rating ?? 0) >= LOVED_FLOOR
}

/** Whether a book is drawn on its own among the favourites: not a volume of a
 *  saga the reader hearted, which the saga's card already stands for. */
export const outsideHeartedSagas = (
  book: Pick<Book, 'series'>,
  heartedSagas: ReadonlySet<SagaKey>,
): boolean => !book.series || !heartedSagas.has(book.series.saga)

/** Which main volumes of a saga the reader has finished — what decides whether
 *  the saga reads as complete. Only `read` counts: a volume in progress is not
 *  done. Only the main spine counts: a related work carries its own numbering,
 *  and novella 2 read is not tome 2 read. */
export const readVolumeNumbersOf = (books: readonly Book[]): Set<number> => {
  const numbers = new Set<number>()
  for (const book of books) {
    if (book.status !== 'read' || book.series?.kind !== 'main') continue
    const volume = book.series.volume
    if (volume !== undefined) numbers.add(volume)
  }
  return numbers
}

/** The recommendation to store: the one given, unless it says nothing. A
 *  reader who empties both the name and the words has taken the recommendation
 *  back, and an empty map on the record would draw a blank section. */
export const storedRecommendation = (
  recommendation: Recommendation | undefined,
): Recommendation | undefined =>
  recommendation?.recommenderName || recommendation?.comment
    ? {
        ...(recommendation.recommenderName
          ? { recommenderName: recommendation.recommenderName }
          : {}),
        ...(recommendation.comment ? { comment: recommendation.comment } : {}),
      }
    : undefined

/** Rating a book means having read it. The app lets a reader rate from anywhere,
 *  and silently leaving such a book in `to-read` would be a lie the library then
 *  repeats in every filter. A dropped book keeps its status: one star is often
 *  exactly why it was dropped. */
export const statusAfterRating = (current: ReadingStatus): ReadingStatus =>
  current === 'dropped' ? 'dropped' : 'read'

/** Where a reader's cover images live in the bucket.
 *
 *  Keyed by owner first so an account deletion can erase every cover with one
 *  prefix sweep, rather than one delete per book it would have to enumerate
 *  after the Firestore records are already gone. */
export const coverPrefixOf = (userId: UserId): ObjectPathValue => ObjectPath(`covers/${userId}/`)

/** Every subgenre the reader has used in `language`, the most used first and
 *  the alphabet breaking ties, folded on case so "Dark fantasy" and "dark
 *  fantasy" are one entry. What the edit form proposes as the reader types: a
 *  vocabulary drawn from their own shelf, in the language they type in, rather
 *  than from a list nobody agreed on. */
export const subgenresOf = (
  books: readonly Pick<Book, 'subgenres'>[],
  language: BookLanguage,
): Subgenre[] => {
  const counts = new Map<string, { subgenre: Subgenre; count: number }>()
  for (const book of books)
    for (const { label: subgenre } of book.subgenres.filter(
      (tagged) => tagged.language === language,
    )) {
      const key = subgenre.toLocaleLowerCase()
      const entry = counts.get(key)
      if (entry) entry.count += 1
      else counts.set(key, { subgenre, count: 1 })
    }
  return [...counts.values()]
    .sort((left, right) => right.count - left.count || left.subgenre.localeCompare(right.subgenre))
    .map((entry) => entry.subgenre)
}

/** Every saga the reader holds a volume of, named once and alphabetically,
 *  folded on case: a saga held in two languages, or spelt two ways, is one
 *  name to propose. The first spelling seen is the one kept. */
export const sagaNamesOf = (books: readonly Pick<Book, 'series'>[]): SeriesName[] => {
  const names = new Map<string, SeriesName>()
  for (const book of books) {
    if (!book.series) continue
    const key = book.series.name.toLocaleLowerCase()
    if (!names.has(key)) names.set(key, book.series.name)
  }
  return [...names.values()].sort((left, right) => left.localeCompare(right))
}

/** What the edit form proposes, from one read of the library. */
export const vocabularyOf = (
  books: readonly Pick<Book, 'series' | 'subgenres'>[],
  language: BookLanguage,
): ShelfVocabulary => ({ subgenres: subgenresOf(books, language), sagas: sagaNamesOf(books) })

/** Subgenres a reader typed, tagged with the language of their app: never
 *  translated, never read back by a model. */
export const taggedIn = (labels: readonly Subgenre[], language: BookLanguage): TaggedSubgenre[] =>
  labels.map((label) => ({ label, language }))

/** The subgenres of a book after the reader edited the list. A label the book
 *  already carried keeps the language it was written in — a scanned English
 *  "Grimdark" left in place stays English — and a new one keeps the language of
 *  the reader's app it was tagged with. Folded on case: retyping a label is not
 *  writing a new one. */
export const retaggedAfterEdit = (
  edited: readonly TaggedSubgenre[],
  current: readonly TaggedSubgenre[],
): TaggedSubgenre[] =>
  edited.map(({ label, language }) => ({
    label,
    language:
      current.find((tagged) => tagged.label.toLocaleLowerCase() === label.toLocaleLowerCase())
        ?.language ?? language,
  }))

/** Where a book lands when the reader names its saga by hand.
 *
 *  A typed name must not start a saga of its own that no catalogue knows and no
 *  other volume ever joins, so it goes, in order: to the saga the reader holds
 *  under the very key a scan would have given it, from the name and the first
 *  author; else to a saga they hold under the same name, folded as keys are —
 *  the volume a scan filed under a misspelled author, which is the one the
 *  reader is gathering; else under that key, new, exactly as a scan would have
 *  filed it, so the catalogue the series screen builds is the shared one.
 *
 *  A joined saga keeps its name as the reader's shelves already show it. An
 *  annex keeps the kind it had in that saga, else becomes a spin-off, and
 *  takes its annex number instead of a volume number; a book no longer an
 *  annex is a main volume. Without the flag — a build that predates it — the
 *  volume kind survives when the book stays in its saga, and a book moved to
 *  another is a main volume. A saga of the other format is never joined, even
 *  under the same name: the saga heard and the saga read are two sagas.
 *  `'no-author'` when a new key is needed and the book has no author to build
 *  it from. */
export const membershipFor = (
  placement: SeriesPlacement,
  authors: readonly AuthorName[],
  format: BookFormat,
  language: BookLanguage | undefined,
  current: SeriesMembership | undefined,
  held: readonly SeriesMembership[],
): SeriesMembership | 'no-author' => {
  const derived = authors[0] ? seriesKeyOf(placement.name, authors[0], format) : undefined
  const folded = slugify(placement.name)
  // The saga heard and the saga read share a name and are still two sagas.
  const heard = format === 'audiobook'
  const joined =
    held.find((series) => series.saga === derived) ??
    held.find((series) => isAudioSeries(series.saga) === heard && slugify(series.name) === folded)
  const saga = joined?.saga ?? derived
  if (!saga) return 'no-author'
  const kept = current?.saga === saga ? current.kind : undefined
  const name = joined?.name ?? placement.name
  if (placement.annex) {
    return membershipIn(
      {
        saga,
        name,
        kind: kept && kept !== 'main' ? kept : 'spin-off',
        ...(placement.annexNumber ? { annexNumber: placement.annexNumber } : {}),
      },
      format,
      language,
    )
  }
  return membershipIn(
    {
      saga,
      name,
      ...(placement.volume ? { volume: placement.volume } : {}),
      kind: placement.annex === false ? 'main' : (kept ?? 'main'),
      ...(placement.annex === undefined && kept && kept !== 'main' && current?.annexNumber
        ? { annexNumber: current.annexNumber }
        : {}),
    },
    format,
    language,
  )
}

/** The membership a book is written with: its saga in the format it is taken
 *  in — a book turned audiobook leaves the saga read for the saga heard, and
 *  back — and the series id of that saga in the book's language. Where every
 *  edition id is built, when the book is written: a reader of the book takes
 *  the id it finds. */
export const membershipIn = (
  series: SeriesEntry,
  format: BookFormat,
  language: BookLanguage | undefined,
): SeriesMembership => {
  const saga = sagaKeyFor(series.saga, format)
  return { ...series, id: seriesIdOf(saga, language), saga }
}

/** A book about to be written, its membership filed under the edition its own
 *  format and language make: what keeps the stored id true when either
 *  changes. */
export const inItsEdition = <B extends Pick<Book, 'series' | 'format' | 'language'>>(book: B): B =>
  book.series ? { ...book, series: membershipIn(book.series, book.format, book.language) } : book

/** The statuses every list of the Library tab shows. A book given up on
 *  leaves them all: only "Abandonnés" lists it, where it can be taken up again. */
export const SHELF_STATUSES = READING_STATUSES.filter(
  (status): status is Exclude<ReadingStatus, 'dropped'> => status !== 'dropped',
)

/** Whether a book sits on the Library tab's lists rather than in "Abandonnés". */
export const isOnShelf = (book: Pick<Book, 'status'>): boolean => book.status !== 'dropped'

/** The Library tab's order: newest first on the date that last moved each
 *  book, a flat list the app cuts into month sections wherever the month of
 *  that date changes, so the server alone decides what sits where. Sagas are
 *  not gathered: a volume sits on its own date, and the Series tab is where a
 *  saga is read whole. */
export const shelvedOf = <T extends Book>(books: readonly T[]): T[] => [...books].sort(shelfOrder)

type ShelvedBook = { title: string } & Pick<
  Book,
  'addedAt' | 'startedAt' | 'finishedAt' | 'listenedAt' | 'currentPageAt'
>

/** Which of two books the Library tab shelves first: the newest on its shelf
 *  date, then by title in code-point order — Firestore's own, which the tab's
 *  index pages on, so every list that follows the tab ties the way it does. */
export const shelfOrder = (left: ShelvedBook, right: ShelvedBook): number =>
  shelfDateOf(right).getTime() - shelfDateOf(left).getTime() ||
  shelfTitleOrder(left.title, right.title)

/** How the Library tab ties two books shelved the same day: by title in
 *  code-point order, as Firestore orders strings. */
export const shelfTitleOrder = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0

/** The date a book is shelved on, whatever its status: the day it was
 *  finished, else the day it was last read, else the day it was added. A record
 *  whose reading dates were never stamped — an import, a book from before the
 *  dates existed — falls back to the day it was added.
 *
 *  A started recording is last read the day the player last moved, which
 *  Audible dates: the one the reader is listening to leads the books under way,
 *  however late another was marked started. A status put right by hand is not a
 *  listening. Without a position, the day it was started.
 *
 *  A printed book under way is last read the day its page was last recorded,
 *  or the day it was started when that is later: both are the reader's hand. */
export const shelfDateOf = (
  book: Pick<Book, 'addedAt' | 'startedAt' | 'finishedAt' | 'listenedAt' | 'currentPageAt'>,
): Date =>
  book.finishedAt ??
  (book.startedAt
    ? (book.listenedAt ?? lastPageOrStart(book.startedAt, book.currentPageAt))
    : undefined) ??
  book.addedAt

const lastPageOrStart = (startedAt: Date, currentPageAt?: Date): Date =>
  currentPageAt && currentPageAt > startedAt ? currentPageAt : startedAt

/** One page of the shelved list. The cursor is the last book of the previous
 *  page.
 *
 *  Cursor-less on the wire and in memory here: the list is derived from one
 *  memoized scan, so the page bounds the payload the app decodes and draws,
 *  not what Firestore reads. A cursor that names a book no longer there — it
 *  was deleted between two pages — restarts from the top, as Vinarium's does. */
export const shelfPageOf = <T extends Book>(
  books: readonly T[],
  limit: number,
  after?: BookId,
): { books: T[]; hasMore: boolean } => {
  const start = after ? books.findIndex((book) => book.id === after) + 1 : 0
  return { books: books.slice(start, start + limit), hasMore: start + limit < books.length }
}

/** A saga's volumes in the order the saga runs: the numbered spine, then what
 *  orbits it. */
export const inSagaOrder = <Volume extends Pick<Book, 'series' | 'title'>>(
  books: readonly Volume[],
): Volume[] =>
  [...books].sort((left, right) =>
    compareWithinSeries(
      { kind: left.series?.kind ?? 'main', number: left.series?.volume, title: left.title },
      { kind: right.series?.kind ?? 'main', number: right.series?.volume, title: right.title },
    ),
  )

/** The sources a book's cover is drawn from, folded into the two every drawing
 *  site reads: the cover the reader picked first, then the Kindle cover — it is
 *  the one the reader sees on their Kindle — then the reader's own photo, then
 *  the publisher's. A photo picked that is no longer there picks nothing. */
export const coverSourcesOf = (
  book: Pick<Book, 'chosenCover' | 'kindleCoverUrl' | 'coverPath' | 'publishedCoverUrl'>,
): Pick<Book, 'coverPath' | 'publishedCoverUrl'> => {
  if (book.chosenCover?.source === 'url') return { publishedCoverUrl: book.chosenCover.url }
  if (book.chosenCover?.source === 'photo' && book.coverPath) return { coverPath: book.coverPath }
  if (book.kindleCoverUrl) return { publishedCoverUrl: book.kindleCoverUrl }
  return withoutAbsent({ coverPath: book.coverPath, publishedCoverUrl: book.publishedCoverUrl })
}

const AMAZON_IMAGE_HOSTS = ['m.media-amazon.com', 'images-na.ssl-images-amazon.com']

/** The source an image address belongs to, told by its host: a cover stored
 *  without saying where it came from — the publisher's, or one the reader
 *  picked — is named as the picker names the fresh ones. */
export const coverSourceOfAddress = (
  url: CoverUrl,
): Exclude<CoverSource, 'photo' | 'kindle' | 'other-edition'> => {
  const host = URL.parse(url)?.hostname
  if (host && AMAZON_IMAGE_HOSTS.includes(host)) return 'amazon'
  if (host === 'covers.openlibrary.org') return 'open-library'
  return 'web'
}

/** What a cover lookup found for a book: the sources asked by its own ISBN, and
 *  the covers of its other editions in the same language. */
export type CoversFound = {
  amazon?: CoverUrl
  openLibrary?: CoverUrl
  /** The French booksellers' image server: offered as a web cover, since the
   *  picker names no source for it. */
  epagine?: CoverUrl
  otherEditions: readonly CoverUrl[]
}

/** The covers a reader may pick for a book, each image once, the one drawn now
 *  first: what the record already holds — the Kindle cover, the photo, the
 *  publisher's, the one picked — and what a fresh lookup found. A Kindle cover
 *  also served by Amazon is offered as the Kindle one. */
export const coverCandidatesOf = (
  book: Pick<Book, 'chosenCover' | 'kindleCoverUrl' | 'coverPath' | 'publishedCoverUrl'>,
  found: CoversFound,
): CoverCandidate[] => {
  const drawn = coverSourcesOf(book)
  const offered: CoverCandidate[] = []
  const seen = new Set<string>()
  const offer = (source: Exclude<CoverSource, 'photo'>, url: CoverUrl | undefined) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    offered.push({ source, url, current: !drawn.coverPath && drawn.publishedCoverUrl === url })
  }
  offer('kindle', book.kindleCoverUrl)
  if (book.coverPath) offered.push({ source: 'photo', current: drawn.coverPath !== undefined })
  if (book.publishedCoverUrl)
    offer(coverSourceOfAddress(book.publishedCoverUrl), book.publishedCoverUrl)
  offer('amazon', found.amazon)
  offer('open-library', found.openLibrary)
  offer('web', found.epagine)
  for (const url of found.otherEditions) offer('other-edition', url)
  if (book.chosenCover?.source === 'url')
    offer(coverSourceOfAddress(book.chosenCover.url), book.chosenCover.url)
  return [
    ...offered.filter((choice) => choice.current),
    ...offered.filter((choice) => !choice.current),
  ]
}

/** What a record keeps of its Kindle title once its media are settled: a book
 *  no longer held on a screen is no Kindle title's, so the nightly sync can
 *  never move its status again, and its Kindle cover goes with it. */
export const kindleLinkUnder = (
  book: Pick<Book, 'kindleAsin' | 'kindleCoverUrl'>,
  media: readonly BookMedium[],
): Pick<Book, 'kindleAsin' | 'kindleCoverUrl'> =>
  media.includes('digital')
    ? { kindleAsin: book.kindleAsin, kindleCoverUrl: book.kindleCoverUrl }
    : { kindleAsin: undefined, kindleCoverUrl: undefined }

/** What a fresh lookup of the book found, as the scan answers it. */
export type LookedUp = Partial<
  Pick<Book, 'firstPublishedIn' | 'synopsis' | 'genre' | 'pageCount' | 'isbn13'>
> & { subgenres?: readonly Subgenre[]; coverUrl?: Book['publishedCoverUrl'] }

/** What a fresh lookup named the book: title, authors, publisher, saga. */
export type NamedByLookup = {
  /** Empty when the lookup named no title. */
  title?: Book['title'] | ''
  authors?: readonly AuthorName[]
  publisher?: Publisher
  series?: { name: SeriesName }
}

/** The spelling a lookup found for a name the record holds, when it does no
 *  more than mend a misread: a spine read puts a space inside a word, before
 *  the accented letter — "La vall ée de la peur", "Le Myst ère de la chambre
 *  jaune", "Henri L üvenbruck" — and a lookup made from that name finds it
 *  whole. Only a name the lookup writes in fewer words, and otherwise the same
 *  but for one letter, is taken: anything further apart is another name, and
 *  the record's stays. Undefined when there is nothing to mend. */
export const mendedSpelling = <Name extends string>(
  held: Name | undefined,
  found: Name | undefined,
): Name | undefined => {
  if (!held || !found || wordsIn(found) >= wordsIn(held)) return undefined
  return lettersApart(spaceless(held), spaceless(found)) <= 1 ? found : undefined
}

const wordsIn = (name: string) => name.trim().split(/\s+/u).length

const spaceless = (name: string) => name.normalize('NFC').replace(/\s+/gu, '').toLowerCase()

/** The record's authors, each one a lookup spelled whole put in its place. */
const mendedAuthors = (
  held: readonly AuthorName[],
  found: readonly AuthorName[],
): AuthorName[] | undefined => {
  const mended = held.map(
    (author) => found.map((other) => mendedSpelling(author, other)).find(isPresent) ?? author,
  )
  return mended.some((author, index) => author !== held[index]) ? mended : undefined
}

/** The names a book takes from a fresh lookup: none, but those its record
 *  holds misread with a space inside a word (`mendedSpelling`) — the title,
 *  each author, the publisher, the saga's name. Everything else that names the
 *  book is what the lookup was made from, and stays the reader's.
 *
 *  A saga is keyed on its name and its first author, so when either is mended
 *  the book is placed in its saga again, under the name it now has, for the
 *  edit to key it as a reader's correction would. */
export const mendedNames = (
  book: Pick<Book, 'title' | 'authors' | 'publisher' | 'series'>,
  found: NamedByLookup,
): Partial<Pick<Book, 'title' | 'authors' | 'publisher'>> & { series?: SeriesPlacement } => {
  const authors = mendedAuthors(book.authors, found.authors ?? [])
  const seriesName = mendedSpelling(book.series?.name, found.series?.name)
  const series =
    book.series && (seriesName || (authors?.[0] !== undefined && authors[0] !== book.authors[0]))
      ? { name: seriesName ?? book.series.name, volume: book.series.volume }
      : undefined
  return Object.fromEntries(
    Object.entries({
      title: mendedSpelling(book.title, found.title || undefined),
      authors,
      publisher: mendedSpelling(book.publisher, found.publisher),
      series,
    }).filter(([, value]) => value !== undefined),
  )
}

/** The facts a book takes from a fresh lookup when the reader asks for its
 *  record to be brought up to date.
 *
 *  Only what describes the work is rewritten: summary, genre, subgenres, page
 *  count, year, published cover. What names the book — title, authors, format,
 *  language, publisher, saga — is what the lookup was made from, so it stays
 *  the reader's, misreads aside (`mendedNames`). So does an ISBN already on the record: it names the edition on
 *  the shelf, where the lookup only guesses one, and is filled in only when
 *  missing. A field the lookup did not find keeps what the book had: a refresh
 *  fills and corrects, it never empties. A recording has no page count,
 *  whatever the lookup says of the printed book. */
export const refreshedFacts = (
  book: Pick<Book, 'format' | 'language' | 'isbn13'>,
  found: LookedUp,
  language: BookLanguage,
): Partial<
  Pick<
    Book,
    | 'firstPublishedIn'
    | 'synopsis'
    | 'genre'
    | 'pageCount'
    | 'isbn13'
    | 'publishedCoverUrl'
    | 'subgenres'
  >
> => {
  const subgenres = found.subgenres ?? []
  return Object.fromEntries(
    Object.entries({
      firstPublishedIn: found.firstPublishedIn,
      synopsis: found.synopsis,
      genre: found.genre,
      pageCount: book.format === 'audiobook' ? undefined : found.pageCount,
      isbn13: book.isbn13 ? undefined : found.isbn13,
      publishedCoverUrl: found.coverUrl,
      subgenres: subgenres.length > 0 ? taggedIn(subgenres, book.language ?? language) : undefined,
    }).filter(([, value]) => value !== undefined),
  )
}

/** The format a subgenre names, if it names one: "Bande dessinée", "BD",
 *  "Manga", "Comics". */
const FORMAT_SUBGENRES: Record<string, BookFormat> = {
  'bande dessinee': 'bande-dessinee',
  bd: 'bande-dessinee',
  manga: 'manga',
  comic: 'comic',
  comics: 'comic',
}

const formatNamedBy = (subgenre: string): BookFormat | undefined =>
  FORMAT_SUBGENRES[
    foldedText(subgenre)
      .replace(/[^a-z]+/g, ' ')
      .trim()
  ]

/** The drawn format a model named, anything else being no format at all. */
export const drawnFormatOf = (named: unknown): DrawnFormat | undefined =>
  DRAWN_FORMATS.find((format) => format === named)

/** A book's format once a lookup named one: a drawn format corrects a printed
 *  book or a format left unsettled, never what the cover already told apart. */
export const formatNamedByLookup = (
  seen: BookFormat | undefined,
  named: unknown,
): BookFormat | undefined =>
  seen !== undefined && seen !== 'book' ? seen : (drawnFormatOf(named) ?? seen)

/** A book's format settled by its subgenres: a web search that files a book
 *  under "Bande dessinée" says what the object is, where a cover read as a
 *  book, or not settled at all, did not. Only a printed book is corrected —
 *  a manga, a comic or a recording read on the cover is kept — and the
 *  subgenre that named the format leaves the list, the format having its own
 *  tile. */
export const formatSettledBySubgenres = <S extends string>(
  format: BookFormat | undefined,
  subgenres: readonly S[],
): { format: BookFormat | undefined; subgenres: S[] } => {
  if (format !== undefined && format !== 'book') return { format, subgenres: [...subgenres] }
  const named = subgenres.map(formatNamedBy).find(isPresent)
  if (!named) return { format, subgenres: [...subgenres] }
  return {
    format: named,
    subgenres: subgenres.filter((subgenre) => formatNamedBy(subgenre) === undefined),
  }
}

/** The book belongs to the format, genre and subgenre a view of the Library
 *  tab is narrowed to. A subgenre matches whatever its case, as the reader
 *  typed it or a scan wrote it. */
export const inLibraryView = (
  book: Pick<Book, 'format' | 'genre' | 'subgenres'>,
  view: Pick<LibraryView, 'format' | 'genre' | 'subgenre'>,
): boolean => {
  if (view.format && book.format !== view.format) return false
  if (view.genre && book.genre !== view.genre) return false
  if (view.subgenre) {
    const wanted = view.subgenre.toLocaleLowerCase()
    if (!book.subgenres.some((tagged) => tagged.label.toLocaleLowerCase() === wanted)) return false
  }
  return true
}

/** What deleting a book leaves for the nightly passes: one removal per library
 *  title the record stood for, so neither sync catalogues it again. A book no
 *  sync brought in leaves nothing. */
export const syncRemovalsOf = (book: Book, now: Date): SyncedBookRemoval[] => [
  ...(book.kindleAsin
    ? [{ userId: book.userId, source: 'kindle' as const, asin: book.kindleAsin, removedAt: now }]
    : []),
  ...(book.audibleAsin
    ? [{ userId: book.userId, source: 'audible' as const, asin: book.audibleAsin, removedAt: now }]
    : []),
]

/** The titles a sync offers, those whose book the reader deleted marked so: the
 *  import screen shows them apart, and ticking one takes the deletion back. */
export const markedRemovedByReader = <
  Importable extends { asin: string; removedByReader?: boolean },
>(
  importables: readonly Importable[],
  removed: ReadonlySet<string>,
): Importable[] =>
  importables.map((importable) =>
    removed.has(importable.asin) ? { ...importable, removedByReader: true } : importable,
  )

/** When the reader last did anything with a book: added it, picked it up,
 *  moved its status, reached a page or listened on. What "most recently
 *  active first" orders on. Only the reader's own acts count: `updatedAt`
 *  moves on every write, a catalogue pass or a cover fill included, and would
 *  bring an untouched book back to the front. */
export const lastActivityOf = (
  book: Pick<Book, 'addedAt' | 'statusChangedAt' | 'startedAt' | 'currentPageAt' | 'listenedAt'>,
): Date =>
  new Date(
    Math.max(
      book.addedAt.getTime(),
      book.statusChangedAt?.getTime() ?? 0,
      book.startedAt?.getTime() ?? 0,
      book.currentPageAt?.getTime() ?? 0,
      book.listenedAt?.getTime() ?? 0,
    ),
  )

/** The book finished most recently: the one a friend coming back would ask
 *  about. Only a book with a finishing date counts — one filed as read with no
 *  date says nothing about when. */
export const lastFinishedOf = <Finished extends Pick<Book, 'status' | 'finishedAt'>>(
  books: readonly Finished[],
): Finished | undefined =>
  books
    .filter((book) => book.status === 'read' && book.finishedAt !== undefined)
    .reduce<Finished | undefined>(
      (latest, book) =>
        !latest || (book.finishedAt?.getTime() ?? 0) > (latest.finishedAt?.getTime() ?? 0)
          ? book
          : latest,
      undefined,
    )

/** The book dropped most recently, on the day its status last moved — the
 *  last time anything was done with it, for a record written before that
 *  stamp existed. */
export const lastDroppedOf = <
  Dropped extends Pick<
    Book,
    'status' | 'addedAt' | 'statusChangedAt' | 'startedAt' | 'currentPageAt' | 'listenedAt'
  >,
>(
  books: readonly Dropped[],
): Dropped | undefined =>
  books
    .filter((book) => book.status === 'dropped')
    .reduce<Dropped | undefined>(
      (latest, book) =>
        !latest || lastActivityOf(book).getTime() > lastActivityOf(latest).getTime()
          ? book
          : latest,
      undefined,
    )

/** What moved last on a shelf, one book per kind, always in this order: the
 *  book in progress the dashboard leads with — the one last listened to, else
 *  last started — the last one finished, the last one hearted,
 *  the last one shelved and the last one dropped — each with its day. A kind
 *  with no book, or a finish or a heart with no date, is left out. */
export const recentActivityOf = <
  Moved extends Pick<
    Book,
    | 'status'
    | 'addedAt'
    | 'statusChangedAt'
    | 'startedAt'
    | 'finishedAt'
    | 'currentPageAt'
    | 'listenedAt'
    | 'favorite'
    | 'favoritedAt'
  >,
>(
  books: readonly Moved[],
): { kind: 'reading' | 'read' | 'hearted' | 'added' | 'dropped'; at: Date; book: Moved }[] => {
  const latest = (candidates: readonly Moved[], dateOf: (book: Moved) => Date | undefined) =>
    candidates.reduce<{ book: Moved; at: Date } | undefined>((found, book) => {
      const at = dateOf(book)
      return at && (!found || at > found.at) ? { book, at } : found
    }, undefined)
  const finished = lastFinishedOf(books)
  const dropped = lastDroppedOf(books)
  const added = lastAddedOf(books)
  const moves = [
    {
      kind: 'reading' as const,
      ...latest(
        books.filter((book) => book.status === 'reading'),
        shelfDateOf,
      ),
    },
    { kind: 'read' as const, book: finished, at: finished?.finishedAt },
    {
      kind: 'hearted' as const,
      ...latest(
        books.filter((book) => book.favorite === true),
        (book) => book.favoritedAt,
      ),
    },
    { kind: 'added' as const, book: added, at: added?.addedAt },
    { kind: 'dropped' as const, book: dropped, at: dropped && lastActivityOf(dropped) },
  ]
  return moves.flatMap(({ kind, book, at }) => (book && at ? [{ kind, at, book }] : []))
}

/** The book shelved most recently, whatever it became since. */
export const lastAddedOf = <Added extends Pick<Book, 'addedAt'>>(
  books: readonly Added[],
): Added | undefined =>
  books.reduce<Added | undefined>(
    (latest, book) => (!latest || book.addedAt > latest.addedAt ? book : latest),
    undefined,
  )

/** The ISBN registration groups an edition in each language is published under:
 *  978-2 and 979-10 are French-speaking publishers, 978-0 and 978-1 English-
 *  speaking ones. A language missing here has no group a cover can be trusted
 *  from, and its shelf books keep the placeholder until they are described.
 *
 *  Spanish counts Latin America's groups beside Spain's, and Serbian
 *  Montenegro's beside Serbia's: a Serbian shelf found no cover at all while its
 *  language had no group (2026-12-11). */
const ISBN_GROUPS: Partial<Record<BookLanguage, string[]>> = {
  fr: ['9782', '97910'],
  en: ['9780', '9781', '9798'],
  de: ['9783'],
  ja: ['9784'],
  es: ['97884', '978950', '978987', '978607', '978968', '978970', '978958', '978956', '978612'],
  it: ['97888', '97912'],
  pt: ['97885', '97865', '978972', '978989'],
  nl: ['97890', '97894'],
  ru: ['9785'],
  pl: ['97883'],
  cs: ['97880'],
  sr: ['97886', '9789940'],
  hr: ['978953'],
  bs: ['9789958', '9789926'],
}

/** The language an ISBN's registration group publishes in, when the group
 *  says one: 978-2 is French, 978-0 and 978-1 English. */
export const languageOfIsbn = (isbn: string): BookLanguage | undefined =>
  (Object.entries(ISBN_GROUPS) as [BookLanguage, string[]][]).find(([, groups]) =>
    groups.some((group) => isbn.startsWith(group)),
  )?.[0]

/** The ISBNs of a work that belong to an edition in this language, in the order
 *  given. A work's list mixes every edition Open Library knows — the English
 *  omnibus, the Japanese original — and a cover from one of those is a wrong
 *  cover, which reads worse than the placeholder. */
export const isbnsInLanguage = (isbns: readonly string[], language: BookLanguage): Isbn13[] => {
  const groups = ISBN_GROUPS[language] ?? []
  return isbns
    .filter((isbn) => groups.some((group) => isbn.startsWith(group)))
    .map((isbn) => optionally(isbn, Isbn13Of))
    .filter(isPresent)
}

/** A new book with what a free catalogue lists for its edition laid under it:
 *  the ISBN, page count, publisher and blurb fill only what the book lacks —
 *  what the reader's screen sent is never overwritten. */
export const completedByCatalogue = (book: NewBook, edition?: LibraryEdition): NewBook => {
  if (!edition) return book
  const publisher = optionally(edition.publisher, PublisherOf)
  const synopsis = optionally(edition.summary, SynopsisOf)
  return {
    ...book,
    isbn13: book.isbn13 ?? edition.isbn13,
    ...(book.pageCount || !edition.pageCount ? {} : { pageCount: edition.pageCount }),
    ...(book.publisher || !publisher ? {} : { publisher }),
    ...(book.synopsis || !synopsis ? {} : { synopsis }),
  }
}

/** How long a book no free source had a cover for waits before its page seeks
 *  one again: a publisher's cover reaches Amazon or Open Library within weeks. */
export const COVER_RETRY_DAYS = 30

/** A book that still draws the app's stand-in: no cover of any kind, and an
 *  ISBN or an author to seek one by (`BookQuery.coverOfBook`). */
export const drawsStandIn = (
  book: Pick<
    Book,
    'isbn13' | 'authors' | 'publishedCoverUrl' | 'kindleCoverUrl' | 'coverPath' | 'chosenCover'
  >,
): boolean =>
  (book.isbn13 !== undefined || book.authors.length > 0) &&
  !book.publishedCoverUrl &&
  !book.kindleCoverUrl &&
  !book.coverPath &&
  !book.chosenCover

/** Whether opening a book's page seeks its cover: it draws the stand-in, and
 *  no search came back empty in the last `COVER_RETRY_DAYS`. */
export const coverWorthSeeking = (
  book: Parameters<typeof drawsStandIn>[0] & Pick<Book, 'coverSoughtAt'>,
  now: Date,
): boolean =>
  drawsStandIn(book) &&
  (!book.coverSoughtAt ||
    now.getTime() - book.coverSoughtAt.getTime() >= COVER_RETRY_DAYS * 86_400_000)
