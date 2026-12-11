import { randomUUID } from 'node:crypto'
import type { WriteBatch } from 'firebase-admin/firestore'
import type { AudibleAsin } from '~/domain/audible/types'
import { AwaitedEditionQuery } from '~/domain/awaited-edition/query'
import {
  datesAfterCorrection,
  datesAfterStatusChange,
  kindleLinkUnder,
  kindleMoveOf,
  mediaFor,
  membershipFor,
  membershipIn,
  mergedCopies,
  retaggedAfterEdit,
  statusAfterRating,
  statusMoveOf,
  storedRecommendation,
  syncRemovalsOf,
  titleWithoutAuthor,
} from '~/domain/book/business-rules'
import * as repository from '~/domain/book/infrastructure/repository'
import { BookId as BookIdOf, PageCount as PageCountOf } from '~/domain/book/primitives'
import type {
  Book,
  BookFormat,
  BookId,
  BookLanguage,
  BookMedium,
  BookOrigin,
  ChosenCover,
  CoverUrl,
  DrawnFormat,
  Genre,
  Isbn13,
  KindlePosition,
  ListeningMinutes,
  NarratorName,
  PageCount,
  Publisher,
  ReadingNote,
  ReadingStatus,
  Recommendation,
  SeriesEntry,
  SeriesMembership,
  SeriesPlacement,
  StarRating,
  SyncSource,
  Synopsis,
  TaggedSubgenre,
} from '~/domain/book/types'
import { DEFAULT_BOOK_LANGUAGE } from '~/domain/book/types'
import type { KindleAsin } from '~/domain/kindle/types'
import type { SagaKey, SeriesId, SeriesName, VolumeNumber } from '~/domain/series/types'
import { PersonName } from '~/domain/shared/primitives'
import { favoriteAfterRating, ratingUnderHeart } from '~/domain/shared/rating'
import { bareTitleOf } from '~/domain/shared/saga-title'
import type { AuthorName, BookTitle, UserId, Year } from '~/domain/shared/types'
import { UserQuery } from '~/domain/user/query'
import { WishCommand } from '~/domain/wish/command'
import { WishQuery } from '~/domain/wish/query'
import type { ObjectPath } from '~/system/object-store/types'

/** Everything a book can be created with. Only a title is required: a book added
 *  by hand from a half-remembered recommendation is still a book, and refusing it
 *  for want of an author would push the reader back to a notes app. */
export type NewBook = {
  title: BookTitle
  authors?: AuthorName[]
  format?: BookFormat
  /** Where the reader holds it. Defaults to paper for a read book; ignored on
   *  an audiobook, which is heard. */
  media?: BookMedium[]
  publisher?: Publisher
  firstPublishedIn?: Year
  /** The year of this edition, which only an Audible import knows. */
  editionYear?: Year
  synopsis?: Synopsis
  genre?: Genre
  subgenres?: TaggedSubgenre[]
  pageCount?: PageCount
  /** An audiobook's running time, which only an Audible import knows. */
  durationMinutes?: ListeningMinutes
  /** Where the Audible player last stopped, which only an import knows. */
  listenedMinutes?: ListeningMinutes
  /** When the player saved that position. */
  listenedAt?: Date
  /** Who reads the recording. An import knows them; a scan reads a cover, which
   *  does not name its narrator. */
  narrators?: NarratorName[]
  isbn13?: Isbn13
  /** The language of the edition, which the scan reads off the cover. */
  language?: BookLanguage
  /** The Audible title the record stands for. Only an import supplies it, and it
   *  is what lets the nightly sync find this very book again. */
  audibleAsin?: AudibleAsin
  /** The Kindle title the record stands for. Only a Kindle import supplies it,
   *  and it is what lets the nightly Kindle sync find this very book again. */
  kindleAsin?: KindleAsin
  /** The cover Amazon shows for that Kindle title, drawn before any other. */
  kindleCoverUrl?: CoverUrl
  /** The saga the book goes into; the edition is its own language's. */
  series?: SeriesEntry
  coverPath?: ObjectPath
  publishedCoverUrl?: CoverUrl
  /** The cover a reader picked for the book before it was theirs — on its
   *  release, shown to every reader — drawn before any other. */
  chosenCover?: ChosenCover
  /** A book saved before anything described it: a shelf pick, or a book added
   *  from the app without a genre (`addFromApp`). Its first opening describes it. */
  awaitingDescription?: true
  status?: ReadingStatus
  hidden?: boolean
  /** Who put the book in the reader's hands — a friend whose shelf it was
   *  copied from. */
  recommendation?: Recommendation
  /** How the book reached the library: the screen it was added from, or the
   *  import that brought it. */
  origin?: BookOrigin
  /** When the reading ended, for a book catalogued as already read. An import
   *  knows it and a scan does not: without it, a decade of Audible listening
   *  would land on today's date and rewrite every reading statistic. Ignored
   *  unless the status says the book is read. */
  finishedAt?: Date
  /** When the reading began, for a book catalogued as already being read or
   *  read: the reader may say so on the scan review. Ignored on the pile. */
  startedAt?: Date
  /** When the book entered the reader's hands, for a book catalogued from
   *  elsewhere. An Audible import knows the day the title was bought, and the
   *  library is cut into months on that date: without it, a decade of purchases
   *  would all sit in the month of the import. Defaults to the moment of the
   *  write. */
  addedAt?: Date
  /** The stars the reader gave elsewhere, which only an import from another
   *  reading app knows. Ignored on a book not finished or given up. */
  rating?: StarRating
  /** What the reader wrote of it elsewhere: an import's review. */
  note?: ReadingNote
}

/** The fields a reader may correct after the fact. Absent means untouched; the
 *  caller clears a field by passing null, which the GraphQL layer maps to
 *  undefined — Firestore rejects undefined, and the repository drops the key.
 *
 *  The saga is named rather than keyed: `series` says where the reader wants the
 *  book, and `membershipFor` decides which saga that is. Undefined takes the book
 *  out of its saga. */
export type BookEdit = Partial<
  Pick<
    Book,
    | 'title'
    | 'authors'
    | 'format'
    | 'media'
    | 'publisher'
    | 'firstPublishedIn'
    | 'editionYear'
    | 'synopsis'
    | 'genre'
    | 'subgenres'
    | 'pageCount'
    | 'durationMinutes'
    | 'narrators'
    | 'isbn13'
    | 'language'
    | 'publishedCoverUrl'
    | 'chosenCover'
    | 'awaitingDescription'
    | 'coverSoughtAt'
    | 'addedAt'
    | 'startedAt'
    | 'finishedAt'
  > & { series: SeriesPlacement }
>

/** The record a new book makes, before it is stored — or folded into the copy
 *  the reader already keeps on another medium. */
const recordOf = (userId: UserId, input: NewBook, now: Date): Book => {
  const addedAt = input.addedAt ?? now
  // A known finishing date stands in for the start as well. The reader never
  // told us when they began, and stamping today would put the start after the
  // end — which every statistic reads as a book finished before it was opened.
  // Failing that, the day the book arrived is the honest lower bound.
  const dates = datesAfterStatusChange(
    {
      status: 'to-read',
      startedAt: input.startedAt ?? input.finishedAt ?? addedAt,
      finishedAt: input.finishedAt,
    },
    input.status ?? 'to-read',
    now,
  )
  // Stars judge a reading: one finished, or given up on.
  const rating = input.status === 'read' || input.status === 'dropped' ? input.rating : undefined
  const book: Book = {
    id: BookIdOf(randomUUID()),
    userId,
    // The saga, the volume number and the authors are fields of their own,
    // shown beside it.
    title: titleWithoutAuthor(bareTitleOf(input.title, input.series?.name), input.authors ?? []),
    authors: input.authors ?? [],
    format: input.format ?? 'book',
    media: mediaFor(input.format ?? 'book', input.media),
    publisher: input.publisher,
    firstPublishedIn: input.firstPublishedIn,
    editionYear: input.editionYear,
    synopsis: input.synopsis,
    genre: input.genre,
    subgenres: input.subgenres ?? [],
    pageCount: input.pageCount,
    durationMinutes: input.durationMinutes,
    listenedMinutes: input.listenedMinutes,
    listenedAt: input.listenedAt,
    narrators: input.narrators ?? [],
    isbn13: input.isbn13,
    language: input.language ?? DEFAULT_BOOK_LANGUAGE,
    audibleAsin: input.audibleAsin,
    kindleAsin: input.kindleAsin,
    kindleCoverUrl: input.kindleCoverUrl,
    // The scan keyed the saga from the format it read off the cover; the
    // reader may have saved another.
    series:
      input.series &&
      membershipIn(input.series, input.format ?? 'book', input.language ?? DEFAULT_BOOK_LANGUAGE),
    coverPath: input.coverPath,
    publishedCoverUrl: input.publishedCoverUrl,
    chosenCover: input.chosenCover,
    awaitingDescription: input.awaitingDescription,
    // A book lands on the "to read" pile unless the reader says otherwise. It is
    // the only status that is true of every book the moment it is catalogued.
    status: input.status ?? 'to-read',
    hidden: input.hidden ?? false,
    rating,
    // Brought in with the book, an import's verdict dates from the reading.
    ratedAt: rating === undefined ? undefined : (input.finishedAt ?? addedAt),
    note: input.note,
    notedAt: input.note === undefined ? undefined : (input.finishedAt ?? addedAt),
    recommendation: storedRecommendation(input.recommendation),
    origin: input.origin && {
      kind: input.origin.kind,
      ...(input.origin.kind === 'friend' && input.origin.friendName
        ? { friendName: input.origin.friendName }
        : {}),
    },
    addedAt,
    updatedAt: now,
    // The status was set when the date it implies says so — finished, else
    // started, else added — not on the night a record was written about it.
    statusChangedAt: dates.finishedAt ?? dates.startedAt ?? addedAt,
    ...dates,
  }
  return book
}

/** Rewrite one of the reader's books: `change` reads the record and answers the
 *  fields that move, a refusal, or nothing when there is nothing to write — the
 *  book then comes back as it is. Every write stamps `updatedAt`. A command that
 *  may refuse names its refusals as the type argument. */
const rewrite = async <Refusal extends string = never>(
  userId: UserId,
  bookId: BookId,
  now: Date,
  batch: WriteBatch | undefined,
  change: (book: Book) => Partial<Book> | NoInfer<Refusal> | undefined,
): Promise<Book | 'not-found' | NoInfer<Refusal>> => {
  const book = await repository.findById(userId, bookId)
  if (!book) return 'not-found'
  const changes = change(book)
  if (changes === undefined) return book
  if (typeof changes === 'string') return changes
  return repository.save({ ...book, ...changes, updatedAt: now }, batch)
}

/** The record as it reaches the library, saying which friend it came from: a
 *  book wished for or awaited at a friend's is recommended by that friend
 *  from its first day, however it arrives — a scan, an import, a sync. Read
 *  here, before the arrival deletes the wish and ends the wait. The name is
 *  the one the wish kept, else the friend's as it is now. A recommendation the
 *  record already carries is the reader's own word and stays. */
const advisedByFriend = async (userId: UserId, book: Book): Promise<Book> => {
  if (book.recommendation) return book
  const [wished, awaitedAt] = await Promise.all([
    WishQuery.friendBehind(userId, book),
    AwaitedEditionQuery.friendBehind(userId, book),
  ])
  const friendId = wished?.friendId ?? awaitedAt
  const name =
    wished?.label ?? (friendId ? (await UserQuery.namesOf([friendId])).get(friendId) : undefined)
  return name ? { ...book, recommendation: { recommenderName: PersonName(name) } } : book
}

export namespace BookCommand {
  /** Run a bulk sequence of book writes for one reader without stamping
   *  `users/{userId}.libraryVersion` on every book. Nested sessions share the
   *  outermost entry (`writing:<uuid>`) and exit (plain UUID) stamps. */
  export const withLibraryWrites = <T>(userId: UserId, run: () => Promise<T>): Promise<T> =>
    repository.withLibraryWrites(userId, run)

  export const add = async (
    userId: UserId,
    input: NewBook,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book> => {
    const book = await repository.save(
      await advisedByFriend(userId, recordOf(userId, input, now)),
      batch,
    )
    await WishCommand.forgetHeld(userId, [book], batch)
    return book
  }

  /** Fold a book arriving on another medium into the record the reader already
   *  keeps of it — the paperback scanned after the Kindle copy — rather than
   *  shelving it twice. See `mergedCopies` for what each side keeps. */
  export const join = async (
    userId: UserId,
    bookId: BookId,
    input: NewBook,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => {
    const book = await repository.findById(userId, bookId)
    if (!book) return 'not-found'
    const joined = await repository.save(
      await advisedByFriend(userId, mergedCopies(book, recordOf(userId, input, now), now)),
      batch,
    )
    await WishCommand.forgetHeld(userId, [joined], batch)
    return joined
  }

  /** Move the dates a record was stamped with on arrival back to the day the
   *  book was in fact acquired.
   *
   *  Its own command rather than a field of `BookEdit`: the reader never types
   *  these dates, and the only thing that moves them is a machine learning,
   *  after the fact, when a title it imported was bought. `updatedAt` moves to
   *  now like any write; the reading dates are what is being corrected. */
  export const backdate = (
    userId: UserId,
    bookId: BookId,
    dates: { addedAt: Date; startedAt?: Date; statusChangedAt?: Date },
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => rewrite(userId, bookId, now, batch, () => dates)

  /** File a book with no genre under the one a store's shelves give it — the
   *  nightly Audible pass, for a recording imported before its shelves were
   *  known. That book alone: unlike a reader's edit, the genre is not carried
   *  to the other volumes of its saga, whose genre may be the reader's own
   *  choice. A genre set since the pass read the shelf is left as it is. */
  export const fillGenre = (
    userId: UserId,
    bookId: BookId,
    genre: Genre,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) =>
      book.genre === undefined ? { genre } : undefined,
    )

  export const edit = async (
    userId: UserId,
    bookId: BookId,
    edit: BookEdit,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found' | 'no-author' | 'bad-dates'> => {
    const book = await repository.findById(userId, bookId)
    if (!book) return 'not-found'
    const { series: placement, addedAt, startedAt, finishedAt, ...facts } = edit
    const dates = datesAfterCorrection(
      book,
      {
        ...(addedAt ? { addedAt } : {}),
        ...(startedAt ? { startedAt } : {}),
        ...(finishedAt ? { finishedAt } : {}),
      },
      now,
    )
    if (dates === 'bad-dates') return 'bad-dates'
    const retagged =
      'subgenres' in facts
        ? { subgenres: retaggedAfterEdit(facts.subgenres ?? [], book.subgenres) }
        : {}
    let membership: { series?: SeriesMembership } = {}
    if ('series' in edit) {
      const placed = placement
        ? membershipFor(
            placement,
            facts.authors ?? book.authors,
            facts.format ?? book.format,
            ('language' in facts ? facts.language : book.language) ?? DEFAULT_BOOK_LANGUAGE,
            book.series,
            (await repository.findAllByUser(userId)).flatMap((other) =>
              other.series ? [other.series] : [],
            ),
          )
        : undefined
      if (placed === 'no-author') return 'no-author'
      membership = { series: placed }
    } else if (facts.format && facts.format !== book.format) {
      membership = {
        series: book.series && membershipIn(book.series, facts.format, book.language),
      }
    }
    // A genre is a fact about the saga, not about one of its volumes: the
    // reader who corrects it on one book expects the whole shelf to follow,
    // rather than fixing fourteen records one by one. The volumes are looked up
    // before anything is written, so the scan never sees a half-written batch.
    const series = 'series' in edit ? membership.series : book.series
    const siblings =
      series && ('genre' in edit || 'subgenres' in edit)
        ? (await repository.findBySaga(userId, series.saga)).filter((other) => other.id !== book.id)
        : []
    // A recording is heard, so it is held on no medium; a book taken off the
    // screen is no Kindle title's any more, and the sync lets go of it.
    const format = facts.format ?? book.format
    const media = mediaFor(format, facts.media ?? book.media)
    const renamed = 'title' in facts || 'authors' in facts
    const corrected: Book = {
      ...book,
      ...facts,
      // Clearing the language says nothing of the edition: it reads as the
      // default again, never as an edition of its own.
      language: ('language' in facts ? facts.language : book.language) ?? DEFAULT_BOOK_LANGUAGE,
      media,
      ...kindleLinkUnder(book, media),
      ...retagged,
      ...membership,
      ...dates,
      updatedAt: now,
    }
    // A book renamed after a story wished for or awaited at a friend's takes
    // that friend with it, as an arrival does, before the wish is deleted.
    const writeAll = async () => {
      const edited = await repository.save(
        renamed ? await advisedByFriend(userId, corrected) : corrected,
        batch,
      )
      if (renamed) await WishCommand.forgetHeld(userId, [edited], batch)
      const classification = {
        ...('genre' in edit ? { genre: edit.genre } : {}),
        ...('subgenres' in edit ? { subgenres: edited.subgenres } : {}),
      }
      for (const sibling of siblings)
        await repository.save({ ...sibling, ...classification, updatedAt: now }, batch)
      return edited
    }
    return !batch && siblings.length > 0
      ? repository.withLibraryWrites(userId, writeAll)
      : writeAll()
  }

  /** Record which Audible title a book stands for.
   *
   *  Its own command rather than a field of `BookEdit`: the reader never types an
   *  ASIN, and the only thing that fills it is a machine recognizing a book it
   *  imported before the link existed. */
  export const linkToAudible = (
    userId: UserId,
    bookId: BookId,
    audibleAsin: AudibleAsin,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => rewrite(userId, bookId, now, batch, () => ({ audibleAsin }))

  /** Record which Kindle title a book stands for, and so that the reader holds
   *  it on a screen — a paperback whose Kindle copy the sync just found is now
   *  held both ways — with the cover Amazon shows for it.
   *
   *  Its own command, as `linkToAudible` is: the reader never types an ASIN, and
   *  the only thing that fills it is the sync recognizing a book catalogued
   *  before the link existed — from a scan, the data export, or by hand. */
  export const linkToKindle = (
    userId: UserId,
    bookId: BookId,
    kindle: { asin: KindleAsin; coverUrl?: CoverUrl },
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => ({
      media: mediaFor(book.format, [...book.media, 'digital']),
      kindleAsin: kindle.asin,
      kindleCoverUrl: kindle.coverUrl ?? book.kindleCoverUrl,
    }))

  /** Give a book its rank in the saga it is already filed under.
   *
   *  Its own command rather than a field of `BookEdit`: an edit names the saga
   *  as the reader types it and keys it afresh, where this only fills the rank
   *  a machine learned after the fact — the volume an imported part was cut
   *  from. The saga itself is left exactly as it is. A book in no saga is
   *  `not-found`, as one that is gone. */
  export const numberInSeries = (
    userId: UserId,
    bookId: BookId,
    volume: VolumeNumber,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite<'not-found'>(userId, bookId, now, batch, (book) =>
      book.series ? { series: { ...book.series, volume } } : 'not-found',
    )

  /** Record where the Audible player last stopped in a recording, and when.
   *
   *  Its own command rather than a field of `BookEdit`: the reader never types
   *  a position, and the only things that move it are the sync reading the
   *  player's own and Shiori's player saving one. `status`, from the player,
   *  moves the book with it, its reading dates stamped as any move does. */
  export const recordListening = (
    userId: UserId,
    bookId: BookId,
    position: { listenedMinutes?: ListeningMinutes; listenedAt: Date; status?: ReadingStatus },
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => {
      const { status, ...heard } = position
      return { ...heard, ...(status ? statusMoveOf(book, status, now) : {}) }
    })

  /** Record the page the reader says they reached in a book, and so that they
   *  are reading it: a book on the pile is opened by it, with its start stamped
   *  as a move would. A read or dropped book keeps its status — the reader is
   *  correcting where they stopped, not taking the book up again.
   *
   *  Refused on an audiobook, whose progress is the player's, and past the last
   *  page when the book has a page count. */
  export const recordPage = (
    userId: UserId,
    bookId: BookId,
    page: PageCount,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found' | 'audiobook' | 'past-the-end'> =>
    rewrite<'audiobook' | 'past-the-end'>(userId, bookId, now, batch, (book) => {
      if (book.format === 'audiobook') return 'audiobook'
      if (book.pageCount !== undefined && page > book.pageCount) return 'past-the-end'
      return {
        currentPage: page,
        currentPageAt: now,
        ...statusMoveOf(book, book.status === 'to-read' ? 'reading' : book.status, now),
      }
    })

  /** Keep where the Kindle found the reader, and what that moves: see
   *  `kindleMoveOf`. A position that changes nothing writes nothing. */
  export const recordKindlePosition = (
    userId: UserId,
    bookId: BookId,
    position: KindlePosition,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => {
      const move = kindleMoveOf(book, position)
      if (!move) return undefined
      return {
        kindlePosition: position,
        ...(move.page === undefined
          ? {}
          : { currentPage: PageCountOf(move.page), currentPageAt: now }),
        ...statusMoveOf(book, move.status, now),
      }
    })

  /** Going back to the pile clears the page reached with the reading dates:
   *  the book was never opened, as far as the record says. */
  export const setStatus = (
    userId: UserId,
    bookId: BookId,
    status: ReadingStatus,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => ({
      ...(status === 'to-read' ? { currentPage: undefined, currentPageAt: undefined } : {}),
      ...statusMoveOf(book, status, now),
    }))

  /** Rating a book marks it read: the reader is telling us they finished it, and
   *  leaving it on the "to read" pile would make every filter lie. */
  export const rate = (
    userId: UserId,
    bookId: BookId,
    rating: StarRating,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => {
      const favorite = favoriteAfterRating(book.favorite, rating)
      return {
        rating,
        // Rating it again the same is not news: the date stays that of the verdict.
        ratedAt: rating === book.rating ? (book.ratedAt ?? now) : now,
        favorite,
        favoritedAt: favorite ? book.favoritedAt : undefined,
        ...statusMoveOf(book, statusAfterRating(book.status), now),
      }
    })

  /** Taking the stars back leaves the book read, with its dates: the reader is
   *  withdrawing a judgment, not saying the reading never happened. The heart
   *  goes with the stars it stood for. */
  export const unrate = (
    userId: UserId,
    bookId: BookId,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, () => ({
      rating: undefined,
      ratedAt: undefined,
      favorite: undefined,
      favoritedAt: undefined,
    }))

  /** Passing no note clears it. An emptied note is a deletion, not an empty
   *  string to store and later render as a blank block. */
  export const annotate = (
    userId: UserId,
    bookId: BookId,
    note: ReadingNote | undefined,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) => ({
      note,
      // The same words saved again keep the day they were written.
      notedAt: note === undefined ? undefined : note === book.note ? (book.notedAt ?? now) : now,
    }))

  /** Record who recommended the book, or forget it: passing none — or one that
   *  names nobody and says nothing — clears it. */
  export const recommend = (
    userId: UserId,
    bookId: BookId,
    recommendation: Recommendation | undefined,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, () => ({
      recommendation: storedRecommendation(recommendation),
    }))

  /** A heart sits on three stars or more: giving it keeps the reader's rating
   *  when it can hold one, else rates the book five — which marks it read, as
   *  any rating does. Taking it back leaves the stars: they were the reader's
   *  judgement before the heart and stay it after. Stored
   *  only when true: a `false` on every record would be a field that means "the
   *  reader once looked at this and moved on". */
  export const setFavorite = (
    userId: UserId,
    bookId: BookId,
    favorite: boolean,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> =>
    rewrite(userId, bookId, now, batch, (book) =>
      favorite
        ? {
            favorite: true,
            // Hearting it again is not news: the date stays that of the first heart.
            favoritedAt: book.favorite === true ? book.favoritedAt : now,
            rating: ratingUnderHeart(book.rating),
            ratedAt: ratingUnderHeart(book.rating) === book.rating ? (book.ratedAt ?? now) : now,
            ...statusMoveOf(book, statusAfterRating(book.status), now),
          }
        : { favorite: undefined, favoritedAt: undefined },
    )

  export const setHidden = (
    userId: UserId,
    bookId: BookId,
    hidden: boolean,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => rewrite(userId, bookId, now, batch, () => ({ hidden }))

  /** Draw the book with the cover the reader picked, before any other source.
   *  The others stay on the record, so the reader can pick one of them back. */
  export const chooseCover = (
    userId: UserId,
    bookId: BookId,
    chosenCover: ChosenCover,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found' | 'no-photo'> =>
    rewrite<'no-photo'>(userId, bookId, now, batch, (book) =>
      chosenCover.source === 'photo' && !book.coverPath ? 'no-photo' : { chosenCover },
    )

  /** File a book as a drawn story: same saga, same media. */
  export const fileAsDrawn = (
    userId: UserId,
    bookId: BookId,
    format: DrawnFormat,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => rewrite(userId, bookId, now, batch, () => ({ format }))

  /** Delete a book the reader no longer wants. One a Kindle or Audible title
   *  stands for leaves a removal behind, so the nightly pass does not bring it
   *  back. */
  export const remove = async (
    userId: UserId,
    bookId: BookId,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<Book | 'not-found'> => {
    const book = await repository.findById(userId, bookId)
    if (!book) return 'not-found'
    await repository.remove(userId, bookId, batch)
    await repository.saveSyncRemovals(syncRemovalsOf(book, now), batch)
    return book
  }

  /** The reader's volumes of one saga — only those of one edition when
   *  `edition` names a language — and how many of the saga's stay behind. */
  const editionOf = async (userId: UserId, saga: SagaKey, edition: BookLanguage | undefined) => {
    const volumes = await repository.findBySaga(userId, saga)
    const going = edition ? volumes.filter((volume) => volume.language === edition) : volumes
    return { going, remaining: volumes.length - going.length }
  }

  /** Remove every volume of one saga from the reader's library, in one batch —
   *  or only the volumes of one edition, when `edition` names a language: a
   *  saga held in two languages is two sets of books, removed apart. Returns
   *  how many books went, and how many volumes of the saga remain. */
  export const removeSeries = async (
    userId: UserId,
    saga: SagaKey,
    edition: BookLanguage | undefined,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<{ removed: number; remaining: number }> => {
    const { going, remaining } = await editionOf(userId, saga, edition)
    for (const volume of going) {
      await repository.remove(userId, volume.id, batch)
      await repository.saveSyncRemovals(syncRemovalsOf(volume, now), batch)
    }
    return { removed: going.length, remaining }
  }

  /** File the reader's volumes of one saga under another — only those of one
   *  edition when `edition` names a language. Each keeps its number, its kind
   *  and everything else; only the saga it names changes. Returns how many
   *  books moved, and how many volumes of the first saga remain. */
  export const moveSeries = async (
    userId: UserId,
    from: SagaKey,
    edition: BookLanguage | undefined,
    to: Pick<SeriesMembership, 'saga' | 'name'>,
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<{ moved: number; remaining: number }> => {
    // The series id follows the saga as the book is written.
    const { going, remaining } = await editionOf(userId, from, edition)
    for (const volume of going)
      if (volume.series)
        await repository.save(
          { ...volume, series: { ...volume.series, ...to }, updatedAt: now },
          batch,
        )
    return { moved: going.length, remaining }
  }

  /** Correct the reader's volumes of one saga all at once — only those of one
   *  edition when `edition` names a language: the name they carry, for a saga
   *  no catalogue names; the kind of object they are, for a saga scanned as
   *  novels that is a manga. Each keeps its saga, its number and its media; a
   *  format that changes the saga — a recording — is the caller's to refuse.
   *  Returns how many books changed. */
  export const correctSeries = async (
    userId: UserId,
    saga: SagaKey,
    edition: BookLanguage | undefined,
    { name, format }: { name?: SeriesName; format?: BookFormat },
    now = new Date(),
    batch?: WriteBatch,
  ): Promise<number> => {
    const { going } = await editionOf(userId, saga, edition)
    const changing = going.filter(
      (volume) =>
        (format && volume.format !== format) ||
        (name && volume.series && volume.series.name !== name),
    )
    for (const volume of changing)
      await repository.save(
        {
          ...volume,
          ...(format ? { format, media: mediaFor(format, volume.media) } : {}),
          ...(name && volume.series ? { series: { ...volume.series, name } } : {}),
          updatedAt: now,
        },
        batch,
      )
    return changing.length
  }

  /** Give every reader's volumes of a saga in one edition the name that
   *  edition's catalogue gives it: a book carries whatever a scan or an import
   *  wrote — "Red Rising [French Edition]" — where the saga screen shows the
   *  catalogue's "Red Rising". Volumes in another language keep theirs, as
   *  their own catalogue names the saga. A volume held with no number takes
   *  the one `numberOf` finds for it, when it finds one: a book shelved before
   *  its saga was catalogued was never filed at its place. Only the name and
   *  that number move; the book is otherwise untouched, `updatedAt` too: every
   *  reader's books are rewritten at once, and none of them did anything.
   *  Answers the readers whose volumes were rewritten, each once, for their
   *  views to be flagged: `BookUseCase.nameSeries` does both. */
  export const nameSeries = async (
    seriesId: SeriesId,
    name: SeriesName,
    numberOf: (book: Book) => VolumeNumber | undefined = () => undefined,
  ): Promise<UserId[]> => {
    const rewritten = (await repository.findInSeries(seriesId)).flatMap((book) => {
      if (!book.series) return []
      const volume = book.series.volume ?? numberOf(book)
      if (book.series.name === name && volume === book.series.volume) return []
      return [
        { ...book, series: { ...book.series, name, ...(volume !== undefined ? { volume } : {}) } },
      ]
    })
    const byReader = new Map<UserId, Book[]>()
    for (const book of rewritten) {
      const list = byReader.get(book.userId)
      if (list) list.push(book)
      else byReader.set(book.userId, [book])
    }
    for (const [readerId, volumes] of byReader) {
      if (volumes.length === 1) {
        await repository.save(volumes[0])
      } else {
        await repository.withLibraryWrites(readerId, async () => {
          for (const volume of volumes) await repository.save(volume)
        })
      }
    }
    return [...byReader.keys()]
  }

  /** The removals a sync has to honour are forgotten once it brings the title
   *  back, or once the reader imports it themselves. */
  export const forgetSyncRemovals = async (
    userId: UserId,
    source: SyncSource,
    asins: readonly string[],
  ): Promise<void> => repository.removeSyncRemovals(userId, source, asins)

  /** Erase the reader's whole library — an account deletion wipes it outright. */
  export const deleteAllForUser = async (userId: UserId): Promise<void> => {
    await repository.removeAllByUser(userId)
    await repository.removeAllSyncRemovalsByUser(userId)
  }
}
