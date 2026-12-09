import { ScannedBookInput } from '~/domain/awaited-edition/infrastructure/graphql/mutations'
import {
  AwaitedEditionType,
  EditionOfferType,
} from '~/domain/awaited-edition/infrastructure/graphql/types'
import { AwaitedEditionUseCase } from '~/domain/awaited-edition/use-case'
import {
  BookFormatEnum,
  BookLanguageEnum,
  heldAs,
} from '~/domain/book/infrastructure/graphql/enums'
import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.queryFields((t) => ({
  awaitedEditions: t.field({
    type: [AwaitedEditionType],
    description:
      'The editions the reader awaits in one format: the ones out first, the newest ' +
      'first; then the ones announced, the soonest first; then the ones not announced, ' +
      'the latest awaited first. One the library now holds is no longer awaited and is ' +
      'left out.',
    args: { format: t.arg({ type: ReleaseFormatEnum, required: true }) },
    resolve: (_root, { format }, context) => AwaitedEditionUseCase.awaited(context.userId, format),
  }),
  bookEditionOffer: t.field({
    type: EditionOfferType,
    nullable: true,
    description:
      'What the page of one of the reader’s own books offers to await in the app’s ' +
      'language. Null for a book that is not theirs.',
    args: { bookId: t.arg({ type: 'BookId', required: true }) },
    resolve: async (_root, { bookId }, context) =>
      AwaitedEditionUseCase.offerForBook(context.userId, bookId, await languageOfReader(context)),
  }),
  draftEditionOffer: t.field({
    type: EditionOfferType,
    description:
      'What the page of a book nobody here holds — a volume a saga lacks, a wish — offers ' +
      'to await in the app’s language, and the editions of it the reader awaits already. ' +
      'Never looks anything up: awaiting it does.',
    args: { book: t.arg({ type: ScannedBookInput, required: true }) },
    resolve: async (_root, { book }, context) =>
      AwaitedEditionUseCase.offerForDraft(
        context.userId,
        {
          title: book.title,
          authors: book.authors ?? [],
          format: heldAs(book.format).format ?? 'book',
          ...(book.language ? { language: book.language } : {}),
        },
        await languageOfReader(context),
      ),
  }),
  draftWishableFormats: t.field({
    type: [ReleaseFormatEnum],
    description:
      'The formats a book not added yet — the one a scan proposes — may be wished for in: ' +
      'the book, and its recording in the app’s language once the release watch found it. ' +
      'Reads what the watch stored; never looks anything up.',
    args: {
      title: t.arg({ type: 'BookTitle', required: true }),
      author: t.arg({ type: 'AuthorName', required: true }),
      language: t.arg({ type: BookLanguageEnum, required: true }),
      format: t.arg({ type: BookFormatEnum, required: true }),
    },
    resolve: async (_root, { title, author, language, format }, context) =>
      AwaitedEditionUseCase.wishableFormatsForDraft(
        { title, authors: [author], language, format: heldAs(format).format ?? 'book' },
        await languageOfReader(context),
      ),
  }),
  draftEditionFormats: t.field({
    type: [ReleaseFormatEnum],
    description:
      'The formats a book not added yet — the one a scan proposes — may be awaited in, ' +
      'in the app’s language, once added: what its page will offer, so the review ' +
      'offers it before saving.',
    args: {
      language: t.arg({ type: BookLanguageEnum, required: true }),
      format: t.arg({ type: BookFormatEnum, required: true }),
    },
    resolve: async (_root, { language, format }, context) =>
      AwaitedEditionUseCase.formatsForDraft(
        { language, format: heldAs(format).format ?? 'book' },
        await languageOfReader(context),
      ),
  }),
}))
