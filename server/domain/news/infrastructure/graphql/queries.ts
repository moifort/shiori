import { AwaitedEditionUseCase } from '~/domain/awaited-edition/use-case'
import { BookFormatEnum } from '~/domain/book/infrastructure/graphql/enums'
import {
  FeedPageType,
  NarratorNewsType,
  UpcomingReleaseType,
} from '~/domain/news/infrastructure/graphql/types'
import { NewsUseCase } from '~/domain/news/use-case'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.queryFields((t) => ({
  newsFeed: t.field({
    type: FeedPageType,
    description:
      'What the reader’s friends did lately — picked a book up, finished it, loved it — ' +
      'newest first, one page at a time. A book a friend keeps to themselves is never in it.',
    args: {
      limit: t.arg.int({ defaultValue: 20, description: 'Maximum events in the page' }),
      after: t.arg.string({
        required: false,
        description: 'Cursor: `nextCursor` of the previous page',
      }),
    },
    resolve: async (_root, args, context) => {
      const [page, language] = await Promise.all([
        NewsUseCase.feed(
          context.userId,
          Math.max(1, Math.min(args.limit ?? 20, 50)),
          args.after ?? undefined,
        ),
        languageOfReader(context),
      ])
      const wishable = await AwaitedEditionUseCase.wishableFormatsForBooks(
        page.events.map((event) => event.book),
        language,
      )
      return {
        ...page,
        events: page.events.map((event, index) => ({
          ...event,
          wishableFormats: wishable[index],
        })),
      }
    },
  }),

  narratorNews: t.field({
    type: [NarratorNewsType],
    description:
      'The recordings the narrators the reader follows lent their voice to in the last ' +
      'year, the newest first, the ones the reader holds left out. Read off the shared ' +
      'narrator watches a quarterly pass keeps: no web lookup.',
    resolve: (_root, _args, context) => NewsUseCase.narratorNews(context.userId),
  }),

  yearReleases: t.field({
    type: [UpcomingReleaseType],
    description:
      'What came out since the start of the year: the volumes of the sagas the reader ' +
      'follows, held or not, and the editions they await. The newest first. Read off the ' +
      'release watches: no web lookup.',
    resolve: async (_root, _args, context) =>
      NewsUseCase.yearReleases(context.userId, await languageOfReader(context)),
  }),

  wishlistReleases: t.field({
    type: [UpcomingReleaseType],
    description:
      'What the wish list rail of Actualités shows of the editions the reader awaits: the ' +
      'ones announced for a date to come, the soonest first; the ones out in the last 30 ' +
      'days, the newest first; then the ones already out when the reader asked for them in ' +
      'the last 30 days, the latest asked first. Undated ones are left out. Read off the ' +
      'release watches: no web lookup.',
    resolve: async (_root, _args, context) =>
      NewsUseCase.wishlistReleases(context.userId, await languageOfReader(context)),
  }),

  upcomingReleases: t.field({
    type: [UpcomingReleaseType],
    description:
      'Everything announced across the sagas the reader follows, the authors they hold and ' +
      'the editions they await, the soonest first and the undated last. Read off the ' +
      'release watches: no web lookup.',
    args: {
      format: t.arg({
        type: BookFormatEnum,
        required: false,
        description: 'Keep only this format. Omit for all of them.',
      }),
    },
    resolve: async (_root, args, context) =>
      NewsUseCase.upcoming(
        context.userId,
        await languageOfReader(context),
        args.format === 'ebook' ? 'book' : (args.format ?? undefined),
      ),
  }),
}))
