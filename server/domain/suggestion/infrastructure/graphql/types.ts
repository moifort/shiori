import { AudibleQuery } from '~/domain/audible/query'
import { storeUrlOf } from '~/domain/awaited-edition/business-rules'
import {
  AwaitedStateEnum,
  READ_RELEASE,
} from '~/domain/awaited-edition/infrastructure/graphql/types'
import { BookLanguageEnum, GenreEnum } from '~/domain/book/infrastructure/graphql/enums'
import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import { ReleaseType, releaseViewFor } from '~/domain/release/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { releaseShownOf } from '~/domain/suggestion/business-rules'
import type {
  MonthlyDiscoveries,
  SuggestionReference,
  SuggestionView,
} from '~/domain/suggestion/types'

export const SuggestionKindEnum = builder.enumType('SuggestionKind', {
  description: 'What a suggested book is, as the model named it.',
  values: {
    NOVEL: { value: 'novel', description: 'A novel, or any prose fiction.' },
    ESSAY: { value: 'essay', description: 'Non-fiction: an essay, history, a biography.' },
    BANDE_DESSINEE: { value: 'bande-dessinee', description: 'A Franco-Belgian bande dessinée.' },
    COMIC: { value: 'comic', description: 'A comic.' },
    MANGA: { value: 'manga', description: 'A manga.' },
  } as const,
})

export const DismissalReasonEnum = builder.enumType('DismissalReason', {
  description: 'Why the reader turned a suggestion down, told to the model next month.',
  values: {
    NOT_INTERESTED: {
      value: 'not-interested',
      description: 'Said “Pas intéressé”: not for now — the model only leaves it out.',
    },
    DISLIKED: {
      value: 'disliked',
      description:
        'Said “Je n’aime pas”: not their kind of book — the model steers clear of its like.',
      deprecationReason: 'The app only offers NOT_INTERESTED now.',
    },
  } as const,
})

const SuggestionReferenceType = builder
  .objectRef<SuggestionReference>('SuggestionReference')
  .implement({
    description:
      'One of the reader’s own books a suggestion was drawn from, with how it ranks for them.',
    fields: (t) => ({
      bookId: t.field({
        type: 'BookId',
        description: 'The reader’s book — a saga’s first volume when the saga was cited.',
        resolve: (reference) => reference.bookId,
      }),
      seriesId: t.field({
        type: 'SeriesId',
        nullable: true,
        resolve: (reference) => reference.seriesId ?? null,
      }),
      title: t.string({
        description: 'The saga’s name when a saga was cited, else the book’s title.',
        resolve: (reference) => reference.title,
      }),
      favorite: t.boolean({ resolve: (reference) => reference.rank.favorite }),
      rating: t.field({
        type: 'StarRating',
        nullable: true,
        resolve: (reference) => reference.rank.rating ?? null,
      }),
      genre: t.field({
        type: GenreEnum,
        nullable: true,
        description: 'The book’s genre — a saga’s, its first volume that has one.',
        deprecationReason:
          'The Discovery sheet no longer draws the genre beside a reference: its row shows ' +
          'the reader’s heart or stars.',
        resolve: (reference) => reference.genre ?? null,
      }),
      coverUrl: t.string({
        nullable: true,
        description: 'The reader’s own cover of the book, signed when it is their photo.',
        resolve: (reference) => reference.coverUrl ?? null,
      }),
      citesSaga: t.boolean({
        description:
          'Whether the reason cites the saga by name rather than one of its books: the ' +
          'reference then opens the saga — `seriesId` — rather than `bookId`.',
        resolve: (reference) => reference.citesSaga,
      }),
      viaSeries: t.boolean({
        description: 'Whether the heart or the stars are the saga’s, the book having none.',
        resolve: (reference) => reference.rank.viaSeries,
      }),
    }),
  })

export const SuggestionType = builder.objectRef<SuggestionView>('Suggestion').implement({
  description:
    'A book chosen for the reader from their library’s hearts and stars, with why, as its ' +
    'edition stands in one format and the app’s language.',
  fields: (t) => ({
    id: t.string({
      description: 'Stable for a book: what `dismissSuggestion` takes.',
      resolve: (view) => view.suggestion.key,
    }),
    format: t.field({ type: ReleaseFormatEnum, resolve: (view) => view.format }),
    title: t.field({
      type: 'BookTitle',
      description:
        'Its title in the app’s language: the edition’s once found, else the model’s, ' +
        'which may be a guess for a recent translation.',
      deprecationReason: READ_RELEASE,
      resolve: (view) => view.watch?.found?.title ?? view.suggestion.title,
    }),
    originalTitle: t.field({
      type: 'BookTitle',
      deprecationReason: READ_RELEASE,
      resolve: (view) => view.suggestion.originalTitle,
    }),
    originalLanguage: t.field({
      type: BookLanguageEnum,
      deprecationReason: READ_RELEASE,
      resolve: (view) => view.suggestion.language,
    }),
    authors: t.field({
      type: ['AuthorName'],
      deprecationReason: READ_RELEASE,
      resolve: (view) => view.suggestion.authors,
    }),
    release: t.field({
      type: ReleaseType,
      description:
        'Its edition as every list and its page show it, described or not: what to draw.',
      resolve: (view, _args, context) => releaseViewFor(releaseShownOf(view), context),
    }),
    kind: t.field({ type: SuggestionKindEnum, resolve: (view) => view.suggestion.kind }),
    reason: t.string({
      description: 'Why, in one sentence citing a book of the reader’s.',
      resolve: (view) => view.suggestion.reason,
    }),
    short: t.string({
      description: 'Two or three words: "comme Gagner la guerre".',
      resolve: (view) => view.suggestion.short,
    }),
    references: t.field({
      type: [SuggestionReferenceType],
      description: 'The reader’s books the reason draws on, in the order it cites them.',
      resolve: (view) => view.references,
    }),
    state: t.field({
      type: AwaitedStateEnum,
      description:
        'Where its edition stands: out, announced, or not found — not found also while ' +
        'nobody awaited it, which `watched` tells apart.',
      resolve: (view) => view.state,
    }),
    watched: t.boolean({ resolve: (view) => view.watch !== undefined }),
    date: t.string({
      nullable: true,
      deprecationReason: READ_RELEASE,
      description: 'When the edition came out or comes out, once found.',
      resolve: (view) => view.watch?.found?.date ?? null,
    }),
    coverUrl: t.string({
      nullable: true,
      description: 'The edition’s cover once found, else a catalogue’s.',
      deprecationReason: READ_RELEASE,
      resolve: (view) => view.watch?.found?.coverUrl ?? view.suggestion.coverUrl ?? null,
    }),
    storeUrl: t.string({
      nullable: true,
      deprecationReason: READ_RELEASE,
      description: 'Where to get it once its edition is found, as an award winner’s.',
      resolve: async (view, _args, { userId }) => {
        const found = view.watch?.found
        if (!found) return null
        const asin = view.format === 'audiobook' ? found.asin : undefined
        const own = asin ? await AudibleQuery.recordingUrlOf(userId, asin) : undefined
        return (
          own ?? storeUrlOf(view.format, view.language, found, view.suggestion.authors[0]) ?? null
        )
      },
    }),
    awaitableFormats: t.field({
      type: [ReleaseFormatEnum],
      description:
        'The formats its edition may be awaited in from its page, with `awaitScannedEdition`.',
      resolve: (view) => view.awaitableFormats,
    }),
    wishableFormats: t.field({
      type: [ReleaseFormatEnum],
      description:
        'The formats it may be wished for in from its "+ Ajouter", each in its own section: ' +
        'the book always, its recording once found in the app’s language, out or to come.',
      resolve: (view) => view.wishableFormats,
    }),
    awaitedEditionId: t.field({
      type: 'AwaitedEditionId',
      nullable: true,
      resolve: (view) => view.awaitedId ?? null,
    }),
  }),
})

const DiscoveriesStatusEnum = builder.enumType('DiscoveriesStatus', {
  description: 'Where the month’s selection of discoveries stands.',
  values: {
    READY: {
      value: 'ready',
      description: 'Made for this month: its suggestions, or none once they ran out.',
    },
    SEARCHING: {
      value: 'searching',
      description: 'Being made by another request: ask again in a few seconds.',
    },
    NONE: {
      value: 'none',
      description:
        'Not made for this month: Découvrir was not opened yet, the model failed, or the ' +
        'server has no model key.',
    },
  } as const,
})

export const MonthlyDiscoveriesType = builder
  .objectRef<MonthlyDiscoveries>('MonthlyDiscoveries')
  .implement({
    description:
      'Découvrir’s discoveries of the month: books chosen for the reader by Claude from ' +
      'their hearts and stars, each with why.',
    fields: (t) => ({
      month: t.string({
        description: '`YYYY-MM`: the month the line is titled after.',
        resolve: (discoveries) => discoveries.month,
      }),
      status: t.field({
        type: DiscoveriesStatusEnum,
        resolve: (discoveries) => discoveries.status,
      }),
      suggestions: t.field({
        type: [SuggestionType],
        description:
          'Every one of the month’s selection the reader neither holds, dismissed nor awaits. Empty when none ' +
          'are left, or the server has no model key.',
        resolve: (discoveries) => discoveries.suggestions,
      }),
      needsRatings: t.boolean({
        description:
          'Nothing in the library rated, loved, dropped or dismissed: no selection is made until ' +
          'the reader rates a book, so the app asks for one instead of waiting.',
        resolve: (discoveries) => discoveries.needsRatings,
      }),
    }),
  })
