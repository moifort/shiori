import { match, P } from 'ts-pattern'
import { datesOnArrival, taggedIn } from '~/domain/book/business-rules'
import type { BookEdit } from '~/domain/book/command'
import { heldAs, ReadingStatusEnum } from '~/domain/book/infrastructure/graphql/enums'
import {
  BookEditInput,
  NewBookInput,
  RecommendationInput,
} from '~/domain/book/infrastructure/graphql/inputs'
import { BookType } from '~/domain/book/infrastructure/graphql/types'
import { MAX_NARRATORS, MAX_SUBGENRES } from '~/domain/book/primitives'
import { BookQuery } from '~/domain/book/query'
import type { BookId } from '~/domain/book/types'
import { BookUseCase } from '~/domain/book/use-case'
import { seriesReferenceOf } from '~/domain/series/primitives'
import { builder } from '~/domain/shared/graphql/builder'
import {
  aiUnavailable,
  badUserInput,
  domainError,
  notFound,
  premiumRequired,
} from '~/domain/shared/graphql/errors'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'
import type { UserId } from '~/domain/shared/types'
import { isTestReader } from '~/system/auth/password-sign-in'
import { config } from '~/system/config'

// Commands answer with the record or a bare 'not-found'. Re-reading through the
// query is what attaches the signed cover URL, which the command layer knows
// nothing about — it deals in records, not in presentation.
const readBack = async (userId: UserId, bookId: BookId) => {
  const view = await BookQuery.byId(userId, bookId)
  return view ?? notFound('Book not found')
}

// What the wire left out stays out of the edit, which leaves it untouched.
const withoutAbsent = <T extends object>(record: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined),
  ) as Partial<T>

// GraphQL tells an omitted field (undefined) from an explicit null. Omitted is
// left alone; null clears, which the command expresses as an undefined value
// the repository then drops from the document.
const clearable = <Key extends keyof BookEdit>(
  key: Key,
  value: BookEdit[Key] | null | undefined,
) => (value === undefined ? {} : { [key]: value ?? undefined })

builder.mutationFields((t) => ({
  addBook: t.field({
    type: BookType,
    description:
      'Catalogue a book without scanning it — typed by hand, or taken from a ' +
      'series catalogue. Consumes no scan credit. A printed book sent without an ISBN ' +
      'takes the ISBN, page count, publisher, blurb and cover the free catalogues (BnF, ' +
      'Open Library) list for it, and one sent without a genre is `awaitingDescription` ' +
      'until its page first opens; what was sent always stands. BAD_USER_INPUT when a reading ' +
      'date is in the future, precedes the start, or is one the status does not carry.',
    args: { input: t.arg({ type: NewBookInput, required: true }) },
    resolve: async (_root, args, context) => {
      const dates = datesOnArrival(
        args.input.status ?? 'to-read',
        {
          ...(args.input.startedAt ? { startedAt: args.input.startedAt } : {}),
          ...(args.input.finishedAt ? { finishedAt: args.input.finishedAt } : {}),
        },
        new Date(),
      )
      if (dates === 'bad-dates') return badUserInput('These reading dates cannot be true')
      const book = await BookUseCase.addFromApp(context.userId, {
        ...dates,
        title: args.input.title,
        authors: args.input.authors ?? undefined,
        ...heldAs(args.input.format, args.input.media),
        publisher: args.input.publisher ?? undefined,
        firstPublishedIn: args.input.firstPublishedIn ?? undefined,
        synopsis: args.input.synopsis ?? undefined,
        genre: args.input.genre ?? undefined,
        // A new book's subgenres come from its scan, written in the language of the
        // edition — or of the app, when the scan could not tell the edition's.
        subgenres: args.input.subgenres
          ? taggedIn(
              args.input.subgenres.slice(0, MAX_SUBGENRES),
              args.input.language ?? (await languageOfReader(context)),
            )
          : undefined,
        pageCount: args.input.pageCount ?? undefined,
        narrators: args.input.narrators?.slice(0, MAX_NARRATORS) ?? undefined,
        // An edition nothing names is in the language the reader's app speaks.
        language: args.input.language ?? (await languageOfReader(context)),
        isbn13: args.input.isbn13 ?? undefined,
        series: args.input.series
          ? {
              // The id names the saga; the edition is the book's own language.
              saga: seriesReferenceOf(args.input.series.id).saga,
              name: args.input.series.name,
              volume: args.input.series.volume ?? undefined,
              kind: args.input.series.kind,
            }
          : undefined,
        publishedCoverUrl: args.input.coverUrl ?? undefined,
        status: args.input.status ?? undefined,
        hidden: args.input.hidden ?? undefined,
        origin: args.input.origin
          ? {
              kind: args.input.origin.kind,
              friendName: args.input.origin.friendName ?? undefined,
            }
          : undefined,
      })
      return readBack(context.userId, book.id)
    },
  }),

  updateBook: t.field({
    type: BookType,
    description:
      'Correct a record the scan got wrong. Omitted fields are left alone; an ' +
      'optional field passed as null is cleared. BAD_USER_INPUT when `series` names ' +
      'a saga the reader does not hold and the book has no author to key it with, or ' +
      'when a reading date is in the future, is one the status does not carry, or two ' +
      'typed together are out of order. A typed date that contradicts a stored one ' +
      'is kept, and the stored ones follow it: added, started, finished stay in order.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      input: t.arg({ type: BookEditInput, required: true }),
    },
    resolve: async (_root, args, context) => {
      const { input } = args
      const result = await BookUseCase.edit(context.userId, args.id, {
        // Title and format have no absent state, so a null for them is ignored.
        ...(input.title != null ? { title: input.title } : {}),
        // Nor do the reading dates, which follow from the status: moving the
        // book along the pile is what clears them.
        ...(input.addedAt != null ? { addedAt: input.addedAt } : {}),
        ...(input.startedAt != null ? { startedAt: input.startedAt } : {}),
        ...(input.finishedAt != null ? { finishedAt: input.finishedAt } : {}),
        ...withoutAbsent(heldAs(input.format, input.media?.length ? input.media : undefined)),
        // Lists clear to empty rather than to absent: the record always has them.
        ...(input.authors !== undefined ? { authors: input.authors ?? [] } : {}),
        // Typed by the reader, so in the language of their app — except the labels
        // the book already carried, which the command leaves in their own.
        ...(input.subgenres !== undefined
          ? {
              subgenres: taggedIn(
                (input.subgenres ?? []).slice(0, MAX_SUBGENRES),
                await languageOfReader(context),
              ),
            }
          : {}),
        ...(input.narrators !== undefined
          ? { narrators: (input.narrators ?? []).slice(0, MAX_NARRATORS) }
          : {}),
        ...clearable('genre', input.genre),
        ...clearable('publisher', input.publisher),
        ...clearable('firstPublishedIn', input.firstPublishedIn),
        ...clearable('editionYear', input.editionYear),
        ...clearable('synopsis', input.synopsis),
        ...clearable('pageCount', input.pageCount),
        ...clearable('durationMinutes', input.durationMinutes),
        ...clearable('isbn13', input.isbn13),
        // Cleared, the language goes back to the app's, never to none.
        ...(input.language !== undefined
          ? { language: input.language ?? (await languageOfReader(context)) }
          : {}),
        // A typed address is a cover the reader picked; cleared, the book goes
        // back to the cover it would draw without one, and the publisher's too.
        ...(input.coverUrl === undefined
          ? {}
          : input.coverUrl
            ? { chosenCover: { source: 'url' as const, url: input.coverUrl } }
            : { chosenCover: undefined, publishedCoverUrl: undefined }),
        ...(input.series !== undefined
          ? {
              series: input.series
                ? {
                    name: input.series.name,
                    ...(input.series.volume != null ? { volume: input.series.volume } : {}),
                    ...(input.series.annex != null ? { annex: input.series.annex } : {}),
                    ...(input.series.annexNumber != null
                      ? { annexNumber: input.series.annexNumber }
                      : {}),
                  }
                : undefined,
            }
          : {}),
      })
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .with('no-author', () => badUserInput('A book needs an author to start a new saga'))
        .with('bad-dates', () => badUserInput('These reading dates cannot be true'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  chooseBookCover: t.field({
    type: BookType,
    description:
      'Draw a book with the cover the reader picked, before any other source: the ' +
      'image at `url` — one `bookCoverChoices` offered, or an address the reader ' +
      'pasted — or, with no `url`, the photo taken when the book was scanned. A Kindle ' +
      'sync or a description that later brings another cover leaves it in place, and ' +
      'the other covers stay offered. Free. BAD_USER_INPUT when no `url` is given and ' +
      'the book has no photo; COVER_NOT_AN_IMAGE when `url` does not serve an image — ' +
      'the link to a shop’s page rather than to its picture of the cover.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      url: t.arg({ type: 'CoverUrl', required: false }),
    },
    resolve: async (_root, args, context) =>
      match(
        await BookUseCase.chooseCover(
          context.userId,
          args.id,
          args.url ? { source: 'url', url: args.url } : { source: 'photo' },
        ),
      )
        .with('not-found', () => notFound('Book not found'))
        .with('no-photo', () => badUserInput('This book has no photo to draw its cover from'))
        .with('not-an-image', () =>
          domainError('COVER_NOT_AN_IMAGE', 'This address does not lead to an image'),
        )
        .otherwise((book) => readBack(context.userId, book.id)),
  }),

  refreshBook: t.field({
    type: BookType,
    deprecationReason:
      'The app no longer offers it: a cover is picked with `bookCoverChoices` and ' +
      '`chooseBookCover`, free, and the rest of a record is corrected with `updateBook`.',
    description:
      'Bring a record up to date: the book is looked up again on the web from its ' +
      'title, authors, format, publisher and language, and what describes the work ' +
      'is rewritten from what was found — summary, genre, subgenres, page count, ' +
      'year of first publication, published cover, and the ISBN when the record ' +
      'has none. What names the book, the saga, and everything the reader recorded ' +
      'stay as they were; a field the lookup did not find keeps its value. The ' +
      'published cover is also sought by the ISBN already on the record, and one ' +
      'that no longer loads is dropped when no other is found.\n\n' +
      'Spends one scan of the allowance, only once the model answered. Fails with ' +
      '`QUOTA_EXHAUSTED` once nothing is left, or `SCAN_FAILED` ' +
      '(`AI_UNAVAILABLE` while the AI is out of credit) when the model call ' +
      'errors — the record is then untouched.',
    args: { id: t.arg({ type: 'BookId', required: true }) },
    resolve: async (_root, args, context) =>
      match(await BookUseCase.refresh(context.userId, args.id, await languageOfReader(context)))
        .with('not-found', () => notFound('Book not found'))
        .with('quota-exhausted', () => domainError('QUOTA_EXHAUSTED', 'Scan allowance is used up'))
        .with('ai-unavailable', aiUnavailable)
        .with('premium-required', premiumRequired)
        .with({ failed: P.string }, ({ failed }) => domainError('SCAN_FAILED', failed))
        .with('no-author', 'bad-dates', () => {
          throw new Error('a refresh touches neither the saga nor the dates')
        })
        .otherwise((book) => readBack(context.userId, book.id)),
  }),

  describeBook: t.field({
    type: BookType,
    description:
      'Describe a book saved before anything described it (`awaitingDescription`): ' +
      'a shelf pick, or a book `addBook` took without a genre. The first time ' +
      'its page opens: looked up on the web as `refreshBook` looks it up, and its ' +
      'summary, genre, subgenres, page count, first publication, ISBN and published ' +
      'cover written, the cover sought again by the ISBN found. `awaitingDescription` ' +
      'is then false.\n\n' +
      'Spends nothing while the month keeps free web searches, then one scan of the ' +
      'allowance. With nothing left it is described from the free catalogues alone, and ' +
      'comes back still awaiting when they do not describe it: the app shows it as being ' +
      'prepared, and asks again later. A book not awaiting its description comes back as ' +
      "it is, with no lookup, and so does an end-to-end test reader's book, its flag cleared. " +
      'Fails with `SCAN_FAILED` ' +
      '(`AI_UNAVAILABLE` while the AI is out of credit) when the model call errors — the ' +
      'record is then untouched and still awaiting.',
    args: { id: t.arg({ type: 'BookId', required: true }) },
    resolve: async (_root, args, context) =>
      match(
        await BookUseCase.describe(context.userId, args.id, await languageOfReader(context), {
          testReader: isTestReader(context.event?.context.userEmail, config().testUserEmails),
        }),
      )
        .with('not-found', () => notFound('Book not found'))
        .with('quota-exhausted', 'no-author', 'bad-dates', () => {
          throw new Error('a description is free and touches neither the saga nor the dates')
        })
        .with('ai-unavailable', aiUnavailable)
        .with('premium-required', premiumRequired)
        .with({ failed: P.string }, ({ failed }) => domainError('SCAN_FAILED', failed))
        .otherwise((book) => readBack(context.userId, book.id)),
  }),

  setReadingStatus: t.field({
    type: BookType,
    description:
      'Move a book along the pile. The reading dates are stamped by the move, and ' +
      'only corrected afterwards through updateBook: going back to TO_READ clears them.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      status: t.arg({ type: ReadingStatusEnum, required: true }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.setStatus(context.userId, args.id, args.status)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  recordReadingPage: t.field({
    type: BookType,
    description:
      'Say which page of a book the reader reached. A book on the pile is opened by it: ' +
      'it moves to READING, its start stamped. A read or dropped book keeps its status. ' +
      "BAD_USER_INPUT on an audiobook, whose progress is Audible's, and past the last " +
      'page of a book with a page count.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      page: t.arg({ type: 'PageCount', required: true }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.recordPage(context.userId, args.id, args.page)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .with('audiobook', () => badUserInput('An audiobook has no pages'))
        .with('past-the-end', () => badUserInput('The book has fewer pages'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  rateBook: t.field({
    type: BookType,
    description:
      'Give a book one to five stars. Rating marks it as read: the reader is ' +
      'saying they finished it, and leaving it on the pile would make every ' +
      'filter lie.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      rating: t.arg({ type: 'StarRating', required: true }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.rate(context.userId, args.id, args.rating)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  removeBookRating: t.field({
    type: BookType,
    description:
      'Take a rating back. The book stays read, with its reading dates: withdrawing ' +
      'a judgment is not saying the reading never happened.',
    args: { id: t.arg({ type: 'BookId', required: true }) },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.unrate(context.userId, args.id)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  setBookNote: t.field({
    type: BookType,
    description: 'Write or replace the reader note. Passing null deletes it.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      note: t.arg({ type: 'ReadingNote', required: false }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.annotate(context.userId, args.id, args.note ?? undefined)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  setBookRecommendation: t.field({
    type: BookType,
    description:
      'Record who recommended the book and what they said of it, replacing any ' +
      'recommendation already there. Passing null, or a recommendation with neither ' +
      'a name nor a comment, clears it.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      recommendation: t.arg({ type: RecommendationInput, required: false }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.recommend(
        context.userId,
        args.id,
        args.recommendation
          ? {
              recommenderName: args.recommendation.recommenderName ?? undefined,
              comment: args.recommendation.comment ?? undefined,
            }
          : undefined,
      )
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  setBookFavorite: t.field({
    type: BookType,
    description: 'Keep a book close, or stop. Leaves the star rating alone.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      favorite: t.arg.boolean({ required: true }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.setFavorite(context.userId, args.id, args.favorite)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  setBookHidden: t.field({
    type: BookType,
    description:
      'Mark a book as excluded from any shared view. Sharing is not built yet; ' +
      'the flag exists now so adding it later costs no migration.',
    args: {
      id: t.arg({ type: 'BookId', required: true }),
      hidden: t.arg.boolean({ required: true }),
    },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.setHidden(context.userId, args.id, args.hidden)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise((book) => readBack(context.userId, book.id))
    },
  }),

  deleteBook: t.boolean({
    description: 'Remove a book from the library for good. Returns true when it was there.',
    args: { id: t.arg({ type: 'BookId', required: true }) },
    resolve: async (_root, args, context) => {
      const result = await BookUseCase.remove(context.userId, args.id)
      return match(result)
        .with('not-found', () => notFound('Book not found'))
        .otherwise(() => true)
    },
  }),
}))
