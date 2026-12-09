import { awaitableFormatsOf } from '~/domain/awaited-edition/business-rules'
import { BookFormatEnum, BookLanguageEnum } from '~/domain/book/infrastructure/graphql/enums'
import { BookQuery } from '~/domain/book/query'
import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import type { ReleaseFormat } from '~/domain/discovery/types'
import type { ReceivedRecommendation } from '~/domain/recommendation/types'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'
import { AvatarColorEnum, AvatarHeroEnum } from '~/domain/user/infrastructure/graphql/enums'

export const ReceivedRecommendationType = builder
  .objectRef<ReceivedRecommendation>('ReceivedRecommendation')
  .implement({
    description:
      'A book a friend finished and recommended to the reader. Only the catalogue facts ' +
      'of their copy travel — never their stars, status or remarks.',
    fields: (t) => ({
      id: t.field({ type: 'RecommendationId', resolve: (item) => item.id }),
      sentAt: t.field({ type: 'DateTime', resolve: (item) => item.sentAt }),
      friendId: t.field({ type: 'UserId', resolve: (item) => item.from.userId }),
      friendFirstName: t.string({
        nullable: true,
        description: 'Null for an account that never finished its onboarding.',
        resolve: (item) => item.from.firstName ?? null,
      }),
      friendAvatarHero: t.field({
        type: AvatarHeroEnum,
        nullable: true,
        resolve: (item) => (item.from.avatar?.kind === 'hero' ? item.from.avatar.hero : null),
      }),
      friendAvatarColor: t.field({
        type: AvatarColorEnum,
        nullable: true,
        resolve: (item) => (item.from.avatar?.kind === 'initials' ? item.from.avatar.color : null),
      }),
      bookId: t.field({
        type: 'BookId',
        description: 'The friend’s copy: open it with `friendBook`.',
        resolve: (item) => item.book.id,
      }),
      title: t.field({ type: 'BookTitle', resolve: (item) => item.book.title }),
      authors: t.field({ type: ['AuthorName'], resolve: (item) => item.book.authors }),
      format: t.field({ type: BookFormatEnum, resolve: (item) => item.book.format }),
      language: t.field({
        type: BookLanguageEnum,
        nullable: true,
        resolve: (item) => item.book.language ?? null,
      }),
      seriesName: t.field({
        type: 'SeriesName',
        nullable: true,
        resolve: (item) => item.book.series?.name ?? null,
      }),
      volume: t.field({
        type: 'VolumeNumber',
        nullable: true,
        resolve: (item) => item.book.series?.volume ?? null,
      }),
      coverUrl: t.string({
        nullable: true,
        description:
          'The cover its owner’s page draws: the one they picked, else their photo, else the publisher’s.',
        resolve: async ({ book }) => (await BookQuery.coverUrlOf(book)) ?? null,
      }),
      inLibrary: t.boolean({
        description: 'Whether the reader holds the story, on any shelf.',
        resolve: (item) => item.inLibrary,
      }),
      wished: t.boolean({
        description: 'Whether the reader wishes for the story.',
        resolve: (item) => item.wished,
      }),
      awaitableFormats: t.field({
        type: [ReleaseFormatEnum],
        description:
          'The formats its edition in the app’s language may be awaited in from the ' +
          'home’s "+ Ajouter", with `awaitFriendBookEdition`: as the page of the friend’s ' +
          'book offers them.',
        resolve: async (item, _args, context) =>
          awaitableFormatsOf(item.book, await languageOfReader(context)),
      }),
      wishableFormats: t.field({
        type: [ReleaseFormatEnum],
        description:
          'The formats it may be wished for in from the home’s "+ Ajouter": the book, and ' +
          'its recording in the app’s language once that recording exists, out or announced. ' +
          'A recording nobody announced is awaited, not wished for.',
        resolve: (item): ReleaseFormat[] => item.wishableFormats ?? ['book'],
      }),
    }),
  })
