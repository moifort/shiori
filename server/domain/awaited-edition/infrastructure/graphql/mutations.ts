import { match, P } from 'ts-pattern'
import { AwaitedEditionType } from '~/domain/awaited-edition/infrastructure/graphql/types'
import { AwaitedEditionUseCase, type AwaitOutcome } from '~/domain/awaited-edition/use-case'
import {
  BookFormatEnum,
  BookLanguageEnum,
  GenreEnum,
  heldAs,
} from '~/domain/book/infrastructure/graphql/enums'
import { SeriesPlacementInput } from '~/domain/book/infrastructure/graphql/inputs'
import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { badUserInput, domainError, notFound } from '~/domain/shared/graphql/errors'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'
import { WishOriginEnum } from '~/domain/wish/infrastructure/graphql/types'

/** An awaited edition, or the error its outcome maps to. */
export const awaitedOrError = (outcome: AwaitOutcome) =>
  match(outcome)
    .with('not-found', () => notFound('No such book'))
    .with('not-awaitable', () => badUserInput('This book cannot be awaited in that format'))
    .with('too-many', () => domainError('TOO_MANY_AWAITED', 'Too many editions awaited'))
    .with({ id: P.string }, (view) => view)
    .exhaustive()

export const AWAIT_DESCRIPTION =
  'Look it up on the web at once when nobody did — one grounded call, about ten ' +
  'seconds — so the answer says whether it is announced or already out. Awaiting ' +
  'it twice answers the first. Once the month’s free searches are spent the search is ' +
  'taken from the reader’s web-search allowance, as a scan’s is; with nothing left the ' +
  'edition is awaited all the same, silently, and its search waits for the month the ' +
  'allowance renews. Fails with `BAD_USER_INPUT` for a format the book’s ' +
  'page does not offer, and `TOO_MANY_AWAITED` past a hundred editions.'

/** A book a scan proposed, as its review shows it. */
export const ScannedBookInput = builder.inputType('ScannedBookInput', {
  description:
    'A book a scan proposed, as the reader reviewed it, awaited without being added; or ' +
    'any book nobody here holds, as its page shows it.',
  fields: (t) => ({
    title: t.field({ type: 'BookTitle', required: true }),
    authors: t.field({ type: ['AuthorName'], required: false }),
    format: t.field({ type: BookFormatEnum, required: true }),
    language: t.field({
      type: BookLanguageEnum,
      required: false,
      description: 'The language of this edition. Absent, it is taken to be the app’s.',
    }),
    series: t.field({ type: SeriesPlacementInput, required: false }),
    coverUrl: t.field({ type: 'CoverUrl', required: false }),
    genre: t.field({ type: GenreEnum, required: false }),
  }),
})

builder.mutationFields((t) => ({
  awaitBookEdition: t.field({
    type: AwaitedEditionType,
    description:
      'Await one of the reader’s own books in the language of the app, in one format: ' +
      `translated into print, or recorded. ${AWAIT_DESCRIPTION} \`NOT_FOUND\` for a ` +
      'book that is not theirs.',
    args: {
      bookId: t.arg({ type: 'BookId', required: true }),
      format: t.arg({ type: ReleaseFormatEnum, required: true }),
    },
    resolve: async (_root, { bookId, format }, context) =>
      awaitedOrError(
        await AwaitedEditionUseCase.awaitOwnBook(
          context.userId,
          bookId,
          format,
          await languageOfReader(context),
        ),
      ),
  }),
  awaitScannedEdition: t.field({
    type: AwaitedEditionType,
    description:
      'Await a book a scan proposed, from its review, without adding it to the ' +
      `library: in the language of the app, translated into print or recorded. ${AWAIT_DESCRIPTION}`,
    args: {
      book: t.arg({ type: ScannedBookInput, required: true }),
      format: t.arg({ type: ReleaseFormatEnum, required: true }),
      origin: t.arg({
        type: WishOriginEnum,
        required: false,
        description:
          'Where the book was awaited from — Découvrir, an award, an author’s news, a ' +
          'scan —, which files it on the wishlist as a wish from there is. `FRIEND` and ' +
          '`GOODREADS` are refused: a friend’s book is awaited with `awaitFriendBookEdition`.',
      }),
    },
    resolve: async (_root, { book, format, origin }, context) => {
      if (origin === 'friend' || origin === 'goodreads')
        return badUserInput('Await a friend’s book with awaitFriendBookEdition')
      return awaitedOrError(
        await AwaitedEditionUseCase.awaitScannedBook(
          context.userId,
          {
            title: book.title,
            authors: book.authors ?? [],
            format: heldAs(book.format).format ?? 'book',
            ...(book.language ? { language: book.language } : {}),
            ...(book.series
              ? {
                  series: {
                    name: book.series.name,
                    ...(book.series.volume != null ? { volume: book.series.volume } : {}),
                  },
                }
              : {}),
            ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
            ...(book.genre ? { genre: book.genre } : {}),
          },
          format,
          await languageOfReader(context),
          new Date(),
          origin ?? undefined,
        ),
      )
    },
  }),
  stopAwaitingEdition: t.boolean({
    description:
      'Stop awaiting an edition: no more searches for the reader, no alert. False ' +
      'when the reader awaits nothing by that id.',
    args: { id: t.arg({ type: 'AwaitedEditionId', required: true }) },
    resolve: (_root, { id }, context) => AwaitedEditionUseCase.stopAwaiting(context.userId, id),
  }),
}))
