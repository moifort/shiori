import { AudibleQuery } from '~/domain/audible/query'
import { authorKeyOf } from '~/domain/author/primitives'
import {
  amazonUrlOf,
  listeningProgressOf,
  readingProgressOf,
  shelfDateOf,
  statusChangedAtOf,
} from '~/domain/book/business-rules'
import {
  BookFormatEnum,
  BookLanguageEnum,
  BookMediumEnum,
  BookOriginKindEnum,
  CoverSourceEnum,
  GenreEnum,
  ReadingStatusEnum,
} from '~/domain/book/infrastructure/graphql/enums'
import type {
  BookId,
  BookOrigin,
  BookView,
  CoverChoice,
  LibrarySection,
  Recommendation,
  SeriesMembership,
  ShelfVocabulary,
} from '~/domain/book/types'
import { narratorKeyOf } from '~/domain/narrator/primitives'
import { isHeldVolumeForthcoming } from '~/domain/series/business-rules'
import { VolumeKindEnum } from '~/domain/series/infrastructure/graphql/enums'
import { SeriesQuery } from '~/domain/series/query'
import { SeriesOpinionQuery } from '~/domain/series-opinion/query'
import { builder } from '~/domain/shared/graphql/builder'
import { Percentage, Year } from '~/domain/shared/primitives'

export const RecommendationType = builder.objectRef<Recommendation>('Recommendation').implement({
  description:
    'Who recommended a book to the reader, and what they said of it. Either field ' +
    'may be null, never both: a recommendation that says nothing is not kept.\n\n' +
    'Private like the note: a friend browsing the library never sees it.',
  fields: (t) => ({
    recommenderName: t.field({
      type: 'PersonName',
      nullable: true,
      description: 'Who recommended the book, as the reader recorded them.',
      resolve: (recommendation) => recommendation.recommenderName ?? null,
    }),
    comment: t.field({
      type: 'RecommendationComment',
      nullable: true,
      description: 'What they said of it.',
      resolve: (recommendation) => recommendation.comment ?? null,
    }),
  }),
})

export const BookOriginType = builder.objectRef<BookOrigin>('BookOrigin').implement({
  description:
    'How a book reached the library, written once when it was added. Private: a ' +
    'friend browsing the library never sees it.',
  fields: (t) => ({
    kind: t.field({ type: BookOriginKindEnum, resolve: (origin) => origin.kind }),
    friendName: t.field({
      type: 'PersonName',
      nullable: true,
      description: 'For FRIEND: the first name of the friend whose shelf it was taken from.',
      resolve: (origin) => origin.friendName ?? null,
    }),
  }),
})

export const SeriesMembershipType = builder
  .objectRef<SeriesMembership>('SeriesMembership')
  .implement({
    description:
      'A book place in a saga, carried on the book itself.\n\n' +
      'The series name is denormalized here on purpose: grouping a 300-book ' +
      'library into sections must not read one catalogue document per row.',
    fields: (t) => ({
      id: t.field({
        type: 'SeriesId',
        description:
          'The edition the book belongs to — its saga in its own language and ' +
          'format: what to open, and to pass back wherever a series id is asked. ' +
          'Two editions of one saga have two ids.',
        resolve: (membership) => membership.id,
      }),
      name: t.field({ type: 'SeriesName', resolve: (membership) => membership.name }),
      volume: t.field({
        type: 'VolumeNumber',
        nullable: true,
        description: 'Null for a spin-off or companion, which sit outside the numbering.',
        resolve: (membership) => membership.volume ?? null,
      }),
      kind: t.field({ type: VolumeKindEnum, resolve: (membership) => membership.kind }),
      annexNumber: t.field({
        type: 'VolumeNumber',
        nullable: true,
        description:
          "Where the reader files an annex among the saga's annexes, apart from the " +
          'volume numbering. Null on a main volume, and on an annex never numbered.',
        resolve: (membership) => membership.annexNumber ?? null,
      }),
    }),
  })

export const BookType = builder.objectRef<BookView>('Book').implement({
  description:
    'A book as one reader holds it.\n\n' +
    'Private and owned by exactly one reader: two people who scan the same novel ' +
    'keep two independent records. Public facts (title, synopsis, series) and ' +
    'personal judgment (status, rating, note) sit side by side, because the ' +
    'record belongs to the reader rather than to the world.',
  fields: (t) => ({
    id: t.field({ type: 'BookId', resolve: (book) => book.id }),
    title: t.field({ type: 'BookTitle', resolve: (book) => book.title }),
    authors: t.field({
      type: ['AuthorName'],
      description: 'Empty when nothing legible was found, never null.',
      resolve: (book) => book.authors,
    }),
    authorKeys: t.field({
      type: ['AuthorKey'],
      description:
        'The key of each author, in the order of `authors`: what opens their page ' +
        'from the book, folded as the author pages are keyed.',
      resolve: (book) => book.authors.map(authorKeyOf),
    }),
    format: t.field({ type: BookFormatEnum, resolve: (book) => book.format }),
    media: t.field({
      type: [BookMediumEnum],
      description:
        'Where the reader holds it: PRINT, DIGITAL, or both, in that order. Empty on ' +
        'an AUDIOBOOK, never empty otherwise.',
      resolve: (book) => book.media,
    }),
    publisher: t.field({
      type: 'Publisher',
      nullable: true,
      resolve: (book) => book.publisher ?? null,
    }),
    firstPublishedIn: t.field({
      type: 'Year',
      nullable: true,
      description: 'Year the work first appeared, not the year of this edition.',
      resolve: (book) => book.firstPublishedIn ?? null,
    }),
    editionYear: t.field({
      type: 'Year',
      nullable: true,
      description:
        "Year this edition came out — an audiobook's recording, where firstPublishedIn " +
        'dates the work. Filled from Audible for an imported audiobook.',
      resolve: (book) => book.editionYear ?? null,
    }),
    synopsis: t.field({
      type: 'Synopsis',
      nullable: true,
      resolve: (book) => book.synopsis ?? null,
    }),
    genre: t.field({
      type: GenreEnum,
      nullable: true,
      description: 'Null for a book added by hand, or when the reader cleared it.',
      resolve: (book) => book.genre ?? null,
    }),
    subgenres: t.field({
      type: ['Subgenre'],
      description:
        'Zero to three free labels refining the genre, most representative first — a ' +
        'list shows only that one — each as it was written, never translated: in the ' +
        'language of the edition when a scan wrote it, of the app when the reader ' +
        'typed it. Empty, never null.',
      resolve: (book) => book.subgenres.map(({ label }) => label),
    }),
    language: t.field({
      type: BookLanguageEnum,
      nullable: true,
      description:
        'The language of this edition, read off the cover at scan time. Null on ' +
        'a book catalogued before the scan started reading it, and on any edition ' +
        'in a language the closed list does not carry.',
      resolve: (book) => book.language ?? null,
    }),
    durationMinutes: t.int({
      nullable: true,
      description:
        "An audiobook's running time in whole minutes. Null on anything else, " +
        'and null on an audiobook no import ever timed — a scanned cover does ' +
        'not say how long the recording is.',
      resolve: (book) => book.durationMinutes ?? null,
    }),
    listeningProgress: t.field({
      type: 'Percentage',
      nullable: true,
      description:
        'How far into the recording the Audible player last stopped, as a whole ' +
        'percentage of `durationMinutes`, rounded down. Kept current by the ' +
        'import and the nightly sync. Null on anything but an audiobook linked ' +
        'to Audible, and on one the player never opened.',
      resolve: (book) => {
        const progress = listeningProgressOf(book)
        return progress === undefined ? null : Percentage(progress)
      },
    }),
    amazonUrl: t.string({
      description:
        "Where the book can be bought on amazon.fr, carrying Shiori's Associates tag: " +
        'the Kindle title when the record names one, else the edition its ISBN stands ' +
        'for, else a search on its title and author. Never null — every book has a ' +
        'title to search.',
      resolve: (book) => amazonUrlOf(book),
    }),
    audibleUrl: t.string({
      nullable: true,
      description:
        "The recording's page on the owner's Audible store, `https://www.audible.{marketplace}/pd/{asin}`. " +
        'Audible claims that path as a universal link: opened on an iPhone with the ' +
        'Audible app, it lands in the app on the title rather than on the website. ' +
        'Null on anything but an audiobook imported from Audible, and once the ' +
        'account is unlinked — the ASIN belongs to a store no longer known.',
      resolve: async (book) =>
        book.audibleAsin
          ? ((await AudibleQuery.recordingUrlOf(book.userId, book.audibleAsin)) ?? null)
          : null,
    }),
    audibleAsin: t.field({
      type: 'AudibleAsin',
      nullable: true,
      description:
        "The recording's ASIN, for an audiobook imported from Audible: what " +
        '`startAudiblePlayback` plays. Null on anything else and once the account is ' +
        'unlinked, when there is nothing to play it with.',
      resolve: async (book) =>
        book.audibleAsin && (await AudibleQuery.accountOf(book.userId)) ? book.audibleAsin : null,
    }),
    narrators: t.field({
      type: ['NarratorName'],
      description:
        'Who reads the recording, at most five. Empty on anything but an ' +
        'audiobook, and empty on an audiobook no import ever named.',
      resolve: (book) => book.narrators ?? [],
    }),
    narratorKeys: t.field({
      type: ['NarratorKey'],
      description:
        'The key of each narrator, in the order of `narrators`: what opens their ' +
        'page from the book.',
      resolve: (book) => (book.narrators ?? []).map(narratorKeyOf),
    }),
    pageCount: t.field({
      type: 'PageCount',
      nullable: true,
      resolve: (book) => book.pageCount ?? null,
    }),
    currentPage: t.field({
      type: 'PageCount',
      nullable: true,
      description:
        'The page the reader last said they reached, through `recordReadingPage`. ' +
        'Null on an audiobook, on a book whose reader never said, and on one back on the pile.',
      resolve: (book) => book.currentPage ?? null,
    }),
    readingProgress: t.field({
      type: 'Percentage',
      nullable: true,
      description:
        'How far into the book the reader is, as a whole percentage of `pageCount`, ' +
        'rounded down. Null without a page count or a `currentPage`.',
      resolve: (book) => {
        const progress = readingProgressOf(book)
        return progress === undefined ? null : Percentage(progress)
      },
    }),
    isbn13: t.field({ type: 'Isbn13', nullable: true, resolve: (book) => book.isbn13 ?? null }),
    series: t.field({
      type: SeriesMembershipType,
      nullable: true,
      description: 'Null for a standalone book.',
      resolve: (book) => book.series ?? null,
    }),
    forthcoming: t.boolean({
      description:
        'Whether the book is a volume not out yet in its own edition, as the ' +
        "saga's catalogue in that language says: a volume out in English that " +
        'no French publisher has brought out, on a French record. False for a ' +
        'standalone book and for a volume its catalogue does not list.\n\n' +
        'Reads the catalogue, one document per book: asked for by the book page, ' +
        'never by a list.',
      resolve: async (book) => {
        if (!book.series) return false
        const series = await SeriesQuery.byId({ saga: book.series.saga, language: book.language })
        if (!series) return false
        const today = new Date().toISOString().slice(0, 10)
        const currentYear = Year(Number(today.slice(0, 4)))
        return isHeldVolumeForthcoming(series, { ...book, series: book.series }, currentYear, today)
      },
    }),
    coverUrl: t.field({
      type: 'CoverUrl',
      nullable: true,
      description:
        'The cover to draw: the reader own photo when there is one, otherwise the ' +
        'publisher cover found by ISBN at scan time. Null when neither exists, and ' +
        'the app draws a typographic placeholder — as it must when the URL fails to ' +
        'load, since a published cover can disappear from its source.',
      resolve: (book) => book.coverUrl ?? null,
    }),
    status: t.field({ type: ReadingStatusEnum, resolve: (book) => book.status }),
    rating: t.field({
      type: 'StarRating',
      nullable: true,
      description: 'One to five whole stars. Null until the reader rates it.',
      resolve: (book) => book.rating ?? null,
    }),
    seriesRating: t.field({
      type: 'StarRating',
      nullable: true,
      description:
        "The rating the reader gave the book's saga, lent to every volume they " +
        'read and left unrated: the stars a row draws are `rating`, else this. Kept ' +
        'apart from `rating` so a screen still knows whether the book itself was ' +
        'rated. Null for a standalone book, for a saga the reader has not rated, and ' +
        'for a volume not read yet: nobody has judged it.\n\n' +
        "Read off the reader's saga opinions, scanned once per request whatever " +
        'the number of rows.',
      resolve: async (book, _args, context) =>
        book.series && book.status === 'read'
          ? ((await SeriesOpinionQuery.of(context.userId, book.series.saga))?.rating ?? null)
          : null,
    }),
    note: t.field({
      type: 'ReadingNote',
      nullable: true,
      resolve: (book) => book.note ?? null,
    }),
    notedAt: t.field({
      type: 'DateTime',
      nullable: true,
      description:
        'When the note was written, else the day the book was finished or shelved for a ' +
        'note older than its date, so the page can set it among the friends’ words. Null ' +
        'without a note.',
      resolve: (book) => (book.note ? (book.notedAt ?? book.finishedAt ?? book.addedAt) : null),
    }),
    recommendation: t.field({
      type: RecommendationType,
      nullable: true,
      description: 'Who recommended the book to the reader. Null when nobody was recorded.',
      resolve: (book) => book.recommendation ?? null,
    }),
    origin: t.field({
      type: BookOriginType,
      nullable: true,
      description:
        'How the book reached the library. Null on books added before origins were ' + 'recorded.',
      resolve: (book) => book.origin ?? null,
    }),
    favorite: t.boolean({
      description:
        'A book the reader keeps close. Decoupled from the rating: a five-star ' +
        'novel one never wants to open again and a three-star one kept for what ' +
        'it meant are both real, and one field cannot say both.',
      resolve: (book) => book.favorite ?? false,
    }),
    hidden: t.boolean({
      description: 'Excluded from any shared view. Sharing itself is not built yet.',
      resolve: (book) => book.hidden,
    }),
    awaitingDescription: t.boolean({
      description:
        'Not described yet: added from a shelf photo, holding what its spine printed ' +
        "— no summary, genre or ISBN — and maybe another printing's cover, or added " +
        'through `addBook` without a genre. The app calls `describeBook` when its page opens.',
      resolve: (book) => book.awaitingDescription ?? false,
    }),
    addedAt: t.field({ type: 'DateTime', resolve: (book) => book.addedAt }),
    updatedAt: t.field({
      type: 'DateTime',
      description:
        'When the record was last written, by the reader or by a sync. Falls back to ' +
        '`addedAt` on a record never touched since.',
      resolve: (book) => book.updatedAt ?? book.addedAt,
    }),
    statusChangedAt: t.field({
      type: 'DateTime',
      description:
        'When the book last moved between the pile, the reading and the read. On a ' +
        'record from before the stamp existed, the date its status implies: finished, ' +
        'started, or added.',
      resolve: (book) => statusChangedAtOf(book),
    }),
    shelvedAt: t.field({
      type: 'DateTime',
      description:
        'The date the Library tab shelves the book on, newest first, and cuts its month ' +
        'sections by: when it was finished, else started, else added.',
      resolve: (book) => shelfDateOf(book),
    }),
    startedAt: t.field({
      type: 'DateTime',
      nullable: true,
      resolve: (book) => book.startedAt ?? null,
    }),
    finishedAt: t.field({
      type: 'DateTime',
      nullable: true,
      resolve: (book) => book.finishedAt ?? null,
    }),
  }),
})

export const LibrarySectionType = builder.objectRef<LibrarySection>('LibrarySection').implement({
  description:
    'One heading of the library list.\n\n' +
    'A section holds only books the reader owns: the catalogue never adds a row ' +
    'here. A saga gets its own section from the first volume owned, so a book ' +
    'never migrates between sections when an unrelated one is added.\n\n' +
    'A saga held in two languages makes two sections, one per language. They ' +
    'share a `seriesId` and differ by `language`, so a client keying rows on the ' +
    'saga alone must key on the pair instead.\n\n' +
    'Sections come in three tiers: reading, then to read, then read. A saga sits ' +
    'in the tier of its most active volume, kept whole; standalone books sit on a ' +
    "headless shelf trailing their own status's tier, so more than one section " +
    'can have no series. Within a tier, the most recently modified saga comes first.',
  fields: (t) => ({
    series: t.field({
      type: 'SeriesName',
      nullable: true,
      description: 'Null on a shelf of standalone books.',
      resolve: (section) => section.series?.name ?? null,
    }),
    seriesId: t.field({
      type: 'SeriesId',
      nullable: true,
      resolve: (section) => section.series?.id ?? null,
    }),
    language: t.field({
      type: BookLanguageEnum,
      nullable: true,
      description:
        'The language its volumes are in. Null on the standalone shelf, and null ' +
        'on a saga whose volumes carry no recorded language.',
      resolve: (section) => section.series?.language ?? null,
    }),
    opinion: t.field({
      type: LibrarySectionOpinionType,
      nullable: true,
      description:
        'What the reader makes of the saga, for the heading. Null on the standalone ' +
        'shelf and on a saga they have said nothing about.',
      resolve: (section) => section.opinion ?? null,
    }),
    books: t.field({
      type: [BookType],
      description:
        'Ordered along the spine, then related works; most recently modified first ' +
        'on the shelf.',
      resolve: (section) => section.books,
    }),
  }),
})

const LibrarySectionOpinionType = builder
  .objectRef<NonNullable<LibrarySection['opinion']>>('LibrarySectionOpinion')
  .implement({
    description:
      'The rating and the heart a reader gave a saga, as its library heading shows them.',
    fields: (t) => ({
      rating: t.field({
        type: 'StarRating',
        nullable: true,
        resolve: (opinion) => opinion.rating ?? null,
      }),
      favorite: t.boolean({ resolve: (opinion) => opinion.favorite }),
    }),
  })

export const LibraryPageType = builder
  .objectRef<{ books: BookView[]; hasMore: boolean }>('LibraryPage')
  .implement({
    description:
      'One page of the Library tab. Cursor-less: the page carries its books plus a ' +
      '`hasMore` signal, and the id of its last book is the cursor for the next one.',
    fields: (t) => ({
      books: t.field({
        type: [BookType],
        description:
          'In the order the tab draws them. The app opens a section wherever the month ' +
          'of `shelvedAt` changes from one book to the next.',
        resolve: (page) => page.books,
      }),
      hasMore: t.exposeBoolean('hasMore', {
        description: 'Whether more books follow this page',
      }),
    }),
  })

export const ShelfVocabularyType = builder.objectRef<ShelfVocabulary>('ShelfVocabulary').implement({
  description:
    'The words the reader has already used, for the edit form to propose as they ' +
    'type. Both lists come from one read of the library.',
  fields: (t) => ({
    subgenres: t.field({
      type: ['Subgenre'],
      description:
        'Every subgenre the reader has used in their language, ' + 'the most used first.',
      resolve: (vocabulary) => vocabulary.subgenres,
    }),
    sagas: t.field({
      type: ['SeriesName'],
      description:
        'Every saga the reader holds a volume of, alphabetically, each named once: ' +
        'a saga held in two languages is two rows of the Series tab but one name here.',
      resolve: (vocabulary) => vocabulary.sagas,
    }),
  }),
})

export const BookCoverType = builder
  .objectRef<{ id: BookId; coverUrl?: BookView['coverUrl'] }>('BookCover')
  .implement({
    description: "One book's cover, signed for the row about to draw it.",
    fields: (t) => ({
      id: t.field({ type: 'BookId', resolve: (cover) => cover.id }),
      coverUrl: t.field({
        type: 'CoverUrl',
        nullable: true,
        description: 'Null when the book has no cover, as on `Book.coverUrl`.',
        resolve: (cover) => cover.coverUrl ?? null,
      }),
    }),
  })

export const CoverChoiceType = builder.objectRef<CoverChoice>('CoverChoice').implement({
  description: 'A cover the reader may pick for a book.',
  fields: (t) => ({
    source: t.field({ type: CoverSourceEnum, resolve: (choice) => choice.source }),
    url: t.field({
      type: 'CoverUrl',
      description: 'The image, the photo signed like `Book.coverUrl`.',
      resolve: (choice) => choice.url,
    }),
    current: t.boolean({
      description: 'The cover the book is drawn with now.',
      resolve: (choice) => choice.current,
    }),
  }),
})
