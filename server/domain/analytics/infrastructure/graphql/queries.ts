import {
  DashboardType,
  GenreInsightsType,
  ReadingYearType,
} from '~/domain/analytics/infrastructure/graphql/types'
import { AnalyticsUseCase } from '~/domain/analytics/use-case'
import { builder } from '~/domain/shared/graphql/builder'

builder.queryField('dashboard', (t) =>
  t.field({
    type: DashboardType,
    description:
      'The home dashboard of the signed-in reader.\n\n' +
      'Pass the device time zone: every day, month and year is counted in it.\n\n' +
      '```graphql\n' +
      'query {\n' +
      '  dashboard(timeZone: "Europe/Paris") {\n' +
      '    booksPerYear { year count }\n' +
      '    reading { id title coverUrl startedAt }\n' +
      '    booksRead { current previous }\n' +
      '  }\n' +
      '}\n' +
      '```',
    args: { timeZone: t.arg({ type: 'TimeZone', required: true }) },
    resolve: (_root, args, { userId }) => AnalyticsUseCase.dashboard(userId, args.timeZone),
  }),
)

builder.queryField('genreInsights', (t) =>
  t.field({
    type: GenreInsightsType,
    description:
      "What the signed-in reader's books say about their tastes, genre by genre: the " +
      "page the dashboard's genre card opens. Worked out from the library on each " +
      'read; a figure with fewer than three books behind it is left out.\n\n' +
      '```graphql\n' +
      'query {\n' +
      '  genreInsights {\n' +
      '    shares { genre count }\n' +
      '    tasteMap { genre readCount averageRating }\n' +
      '    gem { genre }\n' +
      '  }\n' +
      '}\n' +
      '```',
    resolve: (_root, _args, { userId }) => AnalyticsUseCase.genreInsights(userId),
  }),
)

builder.queryField('readingYears', (t) =>
  t.field({
    type: [ReadingYearType],
    description:
      'The years the signed-in reader finished books in, the latest first, each with the ' +
      'covers of its books: what the statistics page draws. Read from the library on each ' +
      'call, so ask it from that page only, never with the home.\n\n' +
      "Pass the device time zone: a book finished on New Year's Eve belongs to its year there.\n\n" +
      '```graphql\n' +
      'query {\n' +
      '  readingYears(timeZone: "Europe/Paris") {\n' +
      '    year count books { id title coverUrl }\n' +
      '  }\n' +
      '}\n' +
      '```',
    args: { timeZone: t.arg({ type: 'TimeZone', required: true }) },
    resolve: (_root, args, { userId }) => AnalyticsUseCase.readingYears(userId, args.timeZone),
  }),
)
