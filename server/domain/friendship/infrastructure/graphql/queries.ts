import { EditionOfferType } from '~/domain/awaited-edition/infrastructure/graphql/types'
import {
  BookFormatEnum,
  BookLanguageEnum,
  heldAs,
  ReadingStatusEnum,
} from '~/domain/book/infrastructure/graphql/enums'
import { AudioAvailabilityEnum } from '~/domain/friendship/infrastructure/graphql/enums'
import {
  FriendBookOpinionsType,
  FriendBookType,
  FriendFavoriteType,
  FriendLibraryPageType,
  FriendOpinionType,
  FriendProfileType,
  FriendRecommendationsType,
  FriendSagaPageType,
  FriendSagaType,
  FriendStatisticsType,
  FriendsShelfType,
  FriendType,
} from '~/domain/friendship/infrastructure/graphql/types'
import { FriendshipUseCase } from '~/domain/friendship/use-case'
import { SeriesStateEnum } from '~/domain/series/infrastructure/graphql/enums'
import { DEPRECATED_EDITION_LANGUAGE } from '~/domain/series/infrastructure/graphql/types'
import { seriesReferenceOf } from '~/domain/series/primitives'
import { builder } from '~/domain/shared/graphql/builder'
import { pageSizeOf } from '~/domain/shared/graphql/pagination'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.queryFields((t) => ({
  friendOpinions: t.field({
    type: [FriendOpinionType],
    description:
      'What each friend who keeps the same story as one of the reader’s books said of ' +
      'it — their stars, heart and note — the oldest first, as a conversation reads. ' +
      'Friends only, never other readers; a copy marked "do not share" is never read, ' +
      'and a friend who said nothing of it is not among them.\n\n' +
      'The same story is the same title by the same first author, whatever the format: ' +
      'a friend’s recording of a novel the reader holds on paper counts. Empty for a ' +
      'book that is not the reader’s.\n\n' +
      'Read apart from the book, so the page draws first: the friends’ copies are found ' +
      'by title, never by reading their libraries.',
    args: { bookId: t.arg({ type: 'BookId', required: true }) },
    resolve: (_root, args, context) => FriendshipUseCase.opinionsOn(context.userId, args.bookId),
  }),

  friendBookOpinions: t.field({
    type: FriendBookOpinionsType,
    description:
      'The same conversation under a friend’s book: what every friend who keeps the story ' +
      'said of it, that friend among them, and the reader’s own note when they keep it too. ' +
      'Empty for a stranger’s book or a copy marked "do not share".',
    args: {
      friendId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      bookId: t.arg({ type: 'BookId', required: true }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.opinionsOnFriendBook(context.userId, args.friendId, args.bookId),
  }),

  friends: t.field({
    type: [FriendType],
    description:
      'Everybody the reader shares libraries with, by first name.\n\n' +
      "Friendship is symmetric: each of these can see the reader's shelf on " +
      'the same terms. Their books are a separate read — a list of six friends ' +
      'must not fetch six libraries.',
    resolve: (_root, _args, context) => FriendshipUseCase.friends(context.userId),
  }),

  friendFavorites: t.field({
    type: [FriendFavoriteType],
    description:
      "Each friend's last heart of the last thirty days, a saga or a book, the newest " +
      'first, twelve at most: the news the dashboard shows from the people the reader ' +
      'shares with.\n\n' +
      'Only a dated heart counts. A book marked "do not share" is never among them.',
    deprecationReason: "The dashboard no longer shows friends' hearts.",
    resolve: (_root, _args, context) => FriendshipUseCase.recentFavorites(context.userId),
  }),

  friendRecommendations: t.field({
    type: FriendRecommendationsType,
    deprecationReason:
      'Découvrir left the iOS app: no screen asks for the friends’ picks any more.',
    description:
      'What the reader’s friends hearted and the reader does not hold, for Découvrir: ' +
      'books, sagas and the authors of both, the newest heart first, twenty of each at ' +
      'most. Held is judged on the story, whatever the format — a friend’s recording ' +
      'is a story the reader may take on paper.\n\n' +
      'A book marked "do not share" is never among them.',
    resolve: (_root, _args, context) => FriendshipUseCase.recommendations(context.userId),
  }),

  friendProfile: t.field({
    type: FriendProfileType,
    nullable: true,
    deprecationReason:
      'The friend page is gone: the Amis tab draws a friend from `friendsShelf`, and their ' +
      'books and sagas from `friendLibraryPage` and `friendSagaPage`.',
    description:
      "One friend's shelf: what they are reading, their pile, their favourites " +
      'and the sagas they are working through.\n\n' +
      'Null for anybody the reader is not friends with, which is also the answer ' +
      'for an id that names nobody: a stranger must not be able to tell an ' +
      'account that refused them from one that does not exist.\n\n' +
      'A book marked "do not share" appears nowhere here, and no reading note is ' +
      'exposed at all.',
    args: { userId: t.arg({ type: 'UserId', required: true }) },
    resolve: async (_root, args, context) => {
      const profile = await FriendshipUseCase.profile(context.userId, args.userId)
      return profile === 'not-friends' ? null : profile
    },
  }),

  friendsShelf: t.field({
    type: FriendsShelfType,
    description:
      'The friends’ page: what the chosen friends are reading, have hearted, have ' +
      'finished and mean to read, each rail every chosen friend’s books together, the ' +
      'most recent first.\n\n' +
      'No `friendIds`, or an empty list, means every friend. An id that is not a ' +
      'friend is left out, so a stranger’s shelf never comes through. A book marked ' +
      '"do not share" appears nowhere here.',
    args: {
      friendIds: t.arg({
        type: ['UserId'],
        required: false,
        description: 'The friends chosen on the page; none means every friend.',
      }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.friendsShelf(context.userId, args.friendIds ?? []),
  }),

  myShelf: t.field({
    type: FriendProfileType,
    description:
      "The reader's own shelf exactly as their friends see it: the same lists, " +
      'the same order, the books marked "do not share" left out. Uncut, where a ' +
      "friend's view stops at thirty of each.",
    resolve: (_root, _args, context) => FriendshipUseCase.ownShelf(context.userId),
  }),

  friendBook: t.field({
    type: FriendBookType,
    nullable: true,
    description:
      "One book of a friend's shelf, for the read-only page a row opens — or " +
      "of the reader's own, previewing what their friends are shown.\n\n" +
      'Null for a stranger, a book that does not exist and a book marked "do ' +
      'not share" alike — none of the three may be told apart.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      bookId: t.arg({ type: 'BookId', required: true }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.book(context.userId, args.userId, args.bookId),
  }),

  friendBookAudio: t.field({
    type: AudioAvailabilityEnum,
    nullable: true,
    description:
      "Whether the reader may take one book of a friend's shelf as an audiobook: a " +
      'recording is, a printed book is when Audible sells it in its language under the ' +
      'same title and author. Asks Audible, so a page asks it only when it opens.\n\n' +
      'Null for a stranger, a book that does not exist and a book marked "do not ' +
      'share" alike.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      bookId: t.arg({ type: 'BookId', required: true }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.audio(context.userId, args.userId, args.bookId),
  }),

  friendBookEditionOffer: t.field({
    type: EditionOfferType,
    nullable: true,
    description:
      "What the page of a friend's book offers to await in the app's language: its " +
      'translation or its recording — and, for a printed book already in that ' +
      'language, its recording.\n\n' +
      'Null for a stranger, a book that does not exist and a book marked "do not ' +
      'share" alike.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      bookId: t.arg({ type: 'BookId', required: true }),
    },
    resolve: async (_root, args, context) =>
      FriendshipUseCase.editionOffer(
        context.userId,
        args.userId,
        args.bookId,
        await languageOfReader(context),
      ),
  }),

  friendStatistics: t.field({
    type: FriendStatisticsType,
    nullable: true,
    description:
      "One friend's statistics page: their figures and the years they read, worked out " +
      'from the books they share only, so a book marked "do not share" counts nowhere. ' +
      'Reads their shared library on each call: ask it from that page only. Null for a ' +
      'stranger.\n\n' +
      'Pass the device time zone: every day, month and year is counted in it.\n\n' +
      '```graphql\n' +
      'query {\n' +
      '  friendStatistics(userId: "…", timeZone: "Europe/Paris") {\n' +
      '    dashboard { readCount booksPerYear { year count } }\n' +
      '    years { year count books { id coverUrl } }\n' +
      '  }\n' +
      '}\n' +
      '```',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      timeZone: t.arg({ type: 'TimeZone', required: true }),
    },
    resolve: async (_root, args, context) => {
      const statistics = await FriendshipUseCase.statistics(
        context.userId,
        args.userId,
        args.timeZone,
      )
      return statistics === 'not-friends' ? null : statistics
    },
  }),

  friendLibraryPage: t.field({
    type: FriendLibraryPageType,
    nullable: true,
    description:
      "One page of a friend's library — or of the reader's own, previewing what " +
      "their friends are shown — drawn as the Library tab draws the reader's: " +
      'newest first on `shelvedAt`, the dropped books left out unless asked for. ' +
      'A book marked "do not share" never appears. Null for a stranger.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      status: t.arg({
        type: ReadingStatusEnum,
        required: false,
        description: 'Keep only books in this status. Omit for the whole library.',
      }),
      loved: t.arg.boolean({
        required: false,
        description:
          'The favourites view: the books they hearted or rated, hearts first, then ' +
          'five stars down to one, each rank newest on the shelf first.',
      }),
      format: t.arg({
        type: BookFormatEnum,
        required: false,
        description: 'Keep only books of this format. Omit for every format.',
      }),
      limit: t.arg.int({ defaultValue: 60, description: 'Maximum books in the page' }),
      after: t.arg({
        type: 'BookId',
        required: false,
        description: 'Cursor: the last book of the previous page',
      }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.libraryPage(
        context.userId,
        args.userId,
        {
          limit: pageSizeOf(args.limit, { fallback: 60, ceiling: 200 }),
          after: args.after ?? undefined,
        },
        {
          status: args.status ?? undefined,
          loved: args.loved ?? undefined,
          format: heldAs(args.format).format,
        },
      ),
  }),

  friendSagaPage: t.field({
    type: FriendSagaPageType,
    nullable: true,
    description:
      "One page of a friend's sagas — or of the reader's own, previewed — drawn " +
      "as the Series tab draws the reader's: the saga shelved last first, every " +
      'volume on the shelf as a cover. Null for a stranger.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      state: t.arg({
        type: SeriesStateEnum,
        required: false,
        description: 'Keep only the sagas where they stand so. Omit for all of them.',
      }),
      loved: t.arg.boolean({
        required: false,
        description:
          'The favourites view: the sagas they hearted or rated, hearts first, then ' +
          'five stars down to one, each rank shelved last first.',
      }),
      limit: t.arg.int({ defaultValue: 30, description: 'Maximum sagas in the page' }),
      after: t.arg.string({
        required: false,
        description: 'Cursor: the id of the last saga of the previous page',
      }),
    },
    resolve: (_root, args, context) =>
      FriendshipUseCase.sagaPage(
        context.userId,
        args.userId,
        {
          limit: pageSizeOf(args.limit, { fallback: 30, ceiling: 100 }),
          after: args.after ?? undefined,
        },
        {
          state: args.state ?? undefined,
          loved: args.loved ?? undefined,
        },
      ),
  }),

  friendSaga: t.field({
    type: FriendSagaType,
    nullable: true,
    description:
      "One saga of a friend's shelf — or of the reader's own, previewed — with every " +
      'volume of it they share, in reading order: what the saga screen draws against ' +
      'its catalogue when opened from their shelf, so where it stands is theirs, not ' +
      "the reader's.\n\n" +
      'Null for a stranger and for a saga they share no volume of alike. A book marked ' +
      '"do not share" is never among the volumes.',
    args: {
      userId: t.arg({ type: 'UserId', required: true, description: 'The friend' }),
      seriesId: t.arg({ type: 'SeriesId', required: true }),
      language: t.arg({
        type: BookLanguageEnum,
        required: false,
        description:
          'Beside a bare saga key: the edition opened. Absent, the first edition by ' +
          'name answers.',
        deprecationReason: DEPRECATED_EDITION_LANGUAGE,
      }),
    },
    resolve: (_root, args, context) => {
      const { saga, language } = seriesReferenceOf(args.seriesId, args.language ?? undefined)
      return FriendshipUseCase.saga(context.userId, args.userId, saga, language)
    },
  }),
}))
