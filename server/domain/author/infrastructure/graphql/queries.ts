import {
  indexLetterOf,
  preferredFormatOf,
  sagaCountOf,
  sagasNotHeldOf,
  surnameOf,
} from '~/domain/author/business-rules'
import type { Author, AuthorSeries, AuthorWork, PortraitChoice } from '~/domain/author/types'
import { type AuthorPage, AuthorUseCase, type FollowedAuthor } from '~/domain/author/use-case'
import { BookType } from '~/domain/book/infrastructure/graphql/types'
import { BookQuery } from '~/domain/book/query'
import { FollowedSeriesType } from '~/domain/series/infrastructure/graphql/queries'
import { seriesIdOf } from '~/domain/series/primitives'
import type { SeriesId } from '~/domain/series/types'
import { builder } from '~/domain/shared/graphql/builder'
import { pageSizeOf } from '~/domain/shared/graphql/pagination'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'
import { Count } from '~/domain/shared/primitives'
import type { AuthorName } from '~/domain/shared/types'

export const FollowedAuthorType = builder.objectRef<FollowedAuthor>('FollowedAuthor').implement({
  description:
    'An author the reader holds at least one book of. Derived from the books on ' +
    'every request, never stored.',
  fields: (t) => ({
    key: t.field({ type: 'AuthorKey', resolve: (author) => author.key }),
    name: t.field({
      type: 'AuthorName',
      description: 'The spelling most of the reader’s books use.',
      resolve: (author) => author.name,
    }),
    indexLetter: t.string({
      description:
        'The letter of the alphabet index the author is filed under, as a bookshop ' +
        'files them: the surname’s first letter, accent stripped, a lowercase ' +
        'particle set aside — Balzac under B, Le Guin under L. `#` when it is no ' +
        'Latin letter. The sections of the list ordered by `NAME`.',
      resolve: (author) => indexLetterOf(author.name),
    }),
    surname: t.string({
      description:
        'The surname as the name writes it, a lowercase particle set aside — Balzac of ' +
        'Honoré de Balzac, Le Guin of Ursula K. Le Guin: the part the A to Z list sets ' +
        'in bold. The whole name when it is a single word.',
      resolve: (author) => surnameOf(author.name),
    }),
    portraitUrl: t.field({
      type: 'PortraitUrl',
      nullable: true,
      description:
        'Their photograph, once somebody has opened their page and Wikipedia had ' +
        'one. Null until then: the app draws their initials.',
      resolve: (author) => author.portraitUrl ?? null,
    }),
    favorite: t.boolean({
      description:
        'The reader hearted the author themself, apart from the hearts their books and ' +
        'sagas carry: the heart of the author page. `LOVED` lists those authors alone.',
      resolve: (author) => author.favorite === true,
    }),
    bookCount: t.field({
      type: 'Count',
      description: 'Books of theirs in the library. A book with two authors counts for both.',
      resolve: (author) => Count(author.books.length),
    }),
    readCount: t.field({
      type: 'Count',
      description: 'Books of theirs the reader has read.',
      resolve: (author) => Count(author.books.filter((book) => book.status === 'read').length),
    }),
    seriesCount: t.field({
      type: 'Count',
      description: 'Sagas those books belong to, a saga both read and heard counting once.',
      resolve: (author) => Count(sagaCountOf(author.seriesIds)),
    }),
    favoriteCount: t.field({
      type: 'Count',
      description: 'Hearted books plus hearted sagas: what the list is ranked on first.',
      resolve: (author) => author.favoriteCount,
    }),
    averageRating: t.float({
      nullable: true,
      description:
        'The mean of the stars given to their books and sagas, a heart counting ' +
        'as five. Null when nothing of theirs is rated.',
      resolve: (author) => author.averageRating ?? null,
    }),
    shelvedAt: t.field({
      type: 'DateTime',
      description:
        'The date their newest book is shelved on — finished, else started, else ' +
        'added — which the list ordered by `RECENT` is sorted and cut into month sections by.',
      resolve: (author) => author.shelvedAt,
    }),
    books: t.field({
      type: [BookType],
      description:
        'Their books in the library, newest shelved first: what the tab draws as a ' +
        'strip of covers. Covers are signed only for the rows that select this field.',
      resolve: (author) => BookQuery.withSignedCovers(author.books),
    }),
  }),
})

const AuthorSeriesType = builder
  .objectRef<AuthorSeries & { id: SeriesId; author: AuthorName; audio: boolean }>('AuthorSeries')
  .implement({
    description: 'A saga the author wrote that the reader holds nothing of.',
    fields: (t) => ({
      id: t.field({
        type: 'SeriesId',
        description:
          'The edition in the reader’s own language, as its catalogue is keyed: what ' +
          'to open with `series` and `proposed`, and a volume added with this saga ' +
          'membership joins the saga the Series tab and the saga screen know.',
        resolve: (saga) => saga.id,
      }),
      name: t.field({ type: 'SeriesName', resolve: (saga) => saga.name }),
      audio: t.boolean({
        description: 'Offered among the recordings: `id` names the saga heard.',
        resolve: (saga) => saga.audio,
      }),
      author: t.field({
        type: 'AuthorName',
        description:
          'The author as the catalogue spells them: with `name`, what `series` needs ' +
          'to describe a saga the reader holds nothing of.',
        resolve: (saga) => saga.author,
      }),
      volumeCount: t.field({
        type: 'VolumeNumber',
        nullable: true,
        description: 'Main volumes out or announced.',
        resolve: (saga) => saga.volumeCount ?? null,
      }),
      firstVolumeTitle: t.field({
        type: 'BookTitle',
        nullable: true,
        description: 'What the saga is started with.',
        resolve: (saga) => saga.firstVolumeTitle ?? null,
      }),
      coverUrl: t.field({
        type: 'CoverUrl',
        nullable: true,
        description:
          'The first volume’s cover as Open Library shows the work, often the original ' +
          'edition’s. Null when it has none: the app draws its placeholder.',
        resolve: (saga) => saga.coverUrl ?? null,
      }),
    }),
  })

const AuthorWorkType = builder.objectRef<AuthorWork>('AuthorWork').implement({
  description: 'A book the author wrote outside any saga, that the reader does not hold.',
  fields: (t) => ({
    title: t.field({ type: 'BookTitle', resolve: (work) => work.title }),
    publishedIn: t.field({
      type: 'Year',
      nullable: true,
      resolve: (work) => work.publishedIn ?? null,
    }),
    coverUrl: t.field({
      type: 'CoverUrl',
      nullable: true,
      description:
        'Its cover as Open Library shows the work, often the original edition’s. Null ' +
        'when it has none: the app draws its placeholder.',
      resolve: (work) => work.coverUrl ?? null,
    }),
  }),
})

export const AuthorCatalogueType = builder.objectRef<Author>('Author').implement({
  description:
    'What the world knows of an author, shared by every reader and built the first ' +
    'time somebody opens their page. Holds nothing of any reader.',
  fields: (t) => ({
    key: t.field({ type: 'AuthorKey', resolve: (author) => author.key }),
    name: t.field({ type: 'AuthorName', resolve: (author) => author.name }),
    nationality: t.field({
      type: 'Nationality',
      nullable: true,
      resolve: (author) => author.nationality ?? null,
    }),
    birthYear: t.field({ type: 'Year', nullable: true, resolve: (a) => a.birthYear ?? null }),
    deathYear: t.field({ type: 'Year', nullable: true, resolve: (a) => a.deathYear ?? null }),
    biography: t.field({
      type: 'AuthorBiography',
      nullable: true,
      resolve: (author) => author.biography ?? null,
    }),
    portraitUrl: t.field({
      type: 'PortraitUrl',
      nullable: true,
      resolve: (author) => author.portraitUrl ?? null,
    }),
  }),
})

export const AuthorPageType = builder.objectRef<AuthorPage>('AuthorPage').implement({
  description: 'Everything an author’s page draws, in one answer.',
  fields: (t) => ({
    author: t.field({ type: FollowedAuthorType, resolve: (page) => page.author }),
    catalogue: t.field({
      type: AuthorCatalogueType,
      nullable: true,
      description:
        'Null when the model could not describe the author: the page still shows the ' +
        'reader’s own books, and only `refreshAuthor` asks again.',
      resolve: (page) => page.catalogue,
    }),
    awaitingCatalogue: t.boolean({
      description:
        'Answered to `authorPage(waitForCatalogue: false)` when nobody has described ' +
        'the author yet: `catalogue` is null and the page shows the reader’s own ' +
        'books. The app asks `authorPage` again with the default, which builds it.',
      resolve: (page) => page.awaitingCatalogue,
    }),
    sagas: t.field({
      type: [FollowedSeriesType],
      description:
        'The reader’s sagas of this author as the Series tab draws them: the ones read ' +
        'into first, then those not started, then those set aside.',
      resolve: (page) => page.sagas,
    }),
    sagasNotHeld: t.field({
      type: [AuthorSeriesType],
      description:
        'The author’s sagas the reader holds nothing of, in any format, offered on ' +
        'paper, or heard when `audio` is set. Without `audio`, offered in the format ' +
        'most of the reader’s books of the author are in. Each with the id its ' +
        'catalogue is keyed on in that format, in the reader’s language.',
      args: { audio: t.arg.boolean({ required: false }) },
      resolve: async ({ author, catalogue, sagas }, args, context) => {
        if (!catalogue) return []
        const audio = args.audio ?? preferredFormatOf(author.books) === 'audiobook'
        const format = audio ? 'audiobook' : 'book'
        const language = await languageOfReader(context)
        return sagasNotHeldOf(catalogue, sagas, format).map((saga) => ({
          ...saga,
          // Offered in the reader's language, the edition its catalogue is asked in.
          id: seriesIdOf(saga.saga, language),
          // The spelling the saga's key was folded from.
          author: catalogue.name,
          audio,
        }))
      },
    }),
    books: t.field({
      type: [BookType],
      description: 'The reader’s books of this author outside any saga, read ones first.',
      resolve: (page) => BookQuery.withSignedCovers(page.books),
    }),
    booksNotHeld: t.field({
      type: [AuthorWorkType],
      description: 'The author’s other books outside any saga, which the reader does not hold.',
      resolve: (page) => page.booksNotHeld,
    }),
  }),
})

const PortraitSourceEnum = builder.enumType('PortraitSource', {
  description: 'Where a portrait offered for an author comes from.',
  values: {
    WIKIPEDIA: { value: 'wikipedia', description: 'The photo of the author’s Wikipedia page.' },
    WIKIDATA: { value: 'wikidata', description: 'The image Wikidata records for the writer.' },
    OPEN_LIBRARY: { value: 'openLibrary', description: 'Open Library’s photo of the author.' },
    WEB: { value: 'web', description: 'An image no known source serves: most often one pasted.' },
  } as const,
})

export const PortraitChoiceType = builder.objectRef<PortraitChoice>('PortraitChoice').implement({
  description: 'A portrait the reader may give an author, as the portrait picker offers it.',
  fields: (t) => ({
    source: t.field({ type: PortraitSourceEnum, resolve: (choice) => choice.source }),
    url: t.field({ type: 'PortraitUrl', resolve: (choice) => choice.url }),
    isCurrent: t.boolean({
      description: 'The portrait the author is drawn with now.',
      resolve: (choice) => choice.isCurrent,
    }),
  }),
})

export const AuthorOrderEnum = builder.enumType('AuthorOrder', {
  description:
    'How `myAuthorsPage` lists the authors, and `myNarratorsPage` the narrators, ' +
    'counted on their recordings.',
  values: {
    LOVED: {
      value: 'loved',
      description:
        'Only the ones the reader hearted themself, the most hearts on their books ' +
        'and sagas first, then the best mean of stars, then the most books, then by name.',
    },
    NAME: {
      value: 'name',
      description:
        'Alphabetical, as a contact list: by surname (see `indexLetter`), the ' +
        'authors under `#` last.',
    },
    RECENT: {
      value: 'recent',
      description:
        'By activity, as the Books and Series lists: the author whose newest book is ' +
        'shelved most recently first (see `shelvedAt`), then by name.',
    },
  } as const,
})

const FollowedAuthorPageType = builder
  .objectRef<{ items: FollowedAuthor[]; hasMore: boolean; endCursor: string | null }>(
    'FollowedAuthorPage',
  )
  .implement({
    description: 'One page of the authors the reader holds books of, plus whether more follow.',
    fields: (t) => ({
      items: t.field({ type: [FollowedAuthorType], resolve: (page) => page.items }),
      hasMore: t.exposeBoolean('hasMore', { description: 'Whether more authors follow this page' }),
      endCursor: t.string({
        nullable: true,
        description:
          'The last author of the page, to pass as `after` for the next. Null on an empty page.',
        resolve: (page) => page.endCursor,
      }),
    }),
  })

builder.queryFields((t) => ({
  myAuthorsPage: t.field({
    type: FollowedAuthorPageType,
    description:
      'One page of the authors in the library, in the `order` asked — the ones the ' +
      'reader loves first unless told otherwise. `favorite` keeps the authors hearted or with at least one heart on their books. Read `hasMore`, ' +
      'then pass `endCursor` as `after` for the next page; a cursor naming an author no ' +
      'longer there restarts from the top. Reads the page’s author catalogues, for ' +
      'their portraits, in one getAll.',
    args: {
      limit: t.arg.int({ defaultValue: 40, description: 'Maximum authors in the page' }),
      after: t.arg.string({
        required: false,
        description: 'Cursor: the `endCursor` of the previous page',
      }),
      offset: t.arg.int({
        defaultValue: 0,
        description: 'Rows to skip',
        deprecationReason:
          'Use `after`, which an author added or removed between two pages does not shift.',
      }),
      favorite: t.arg.boolean({ required: false, description: 'Only the authors with a heart' }),
      order: t.arg({ type: AuthorOrderEnum, defaultValue: 'loved', description: 'Row order' }),
    },
    resolve: (_root, args, context) =>
      AuthorUseCase.followedPage(
        context.userId,
        {
          limit: pageSizeOf(args.limit, { fallback: 40, ceiling: 200 }),
          after: args.after ?? undefined,
          offset: Math.max(0, args.offset ?? 0),
        },
        { favorite: args.favorite ?? undefined },
        args.order ?? 'loved',
      ),
  }),

  authorPortraitChoices: t.field({
    type: [PortraitChoiceType],
    nullable: true,
    description:
      'The portraits the reader may give an author, for `correctAuthor`: the one drawn ' +
      'now first, then what Wikipedia, Wikidata and Open Library find for their name. ' +
      'Free: no model call, three lookups at once. Null when the reader holds no book ' +
      'of the author.',
    args: { key: t.arg({ type: 'AuthorKey', required: true }) },
    resolve: (_root, args, { userId }) => AuthorUseCase.portraitChoices(userId, args.key),
  }),

  authorPage: t.field({
    type: AuthorPageType,
    nullable: true,
    description:
      'One author’s page. Built on first sight when nobody has opened it yet: one ' +
      'web-grounded model call for the facts and the bibliography — titles as the ' +
      'edition the reader holds titles them, the rest in the reader’s ' +
      'language — and Wikipedia for the portrait. That first opening takes ' +
      'a few seconds; every later one, by anyone, reads the stored catalogue. Null ' +
      'when the reader holds no book of the author and no `offered` names them.',
    args: {
      key: t.arg({ type: 'AuthorKey', required: true }),
      offered: t.arg({
        type: 'AuthorName',
        required: false,
        description:
          'The author as Découvrir offers one a friend loves, for an author the reader ' +
          'holds nothing of: their catalogue is asked for with this name, and all of it ' +
          'is something to add. Ignored unless it folds into `key`, and whenever the ' +
          'reader holds a book of theirs.',
      }),
      waitForCatalogue: t.arg.boolean({
        required: false,
        defaultValue: true,
        description:
          'False answers at once when nobody has described the author: the reader’s ' +
          'books with `awaitingCatalogue` set, and no model call. The app draws ' +
          'them, then asks again with the default to build the catalogue.',
      }),
    },
    resolve: async (_root, args, { userId, event }) =>
      AuthorUseCase.page(
        userId,
        args.key,
        await languageOfReader({ event, userId }),
        args.offered ?? undefined,
        {
          waitForCatalogue: args.waitForCatalogue ?? true,
        },
      ),
  }),
}))
