import type { WriteBatch } from 'firebase-admin/firestore'
import {
  analyticsViewOf,
  dashboardOf,
  genreInsightsOf,
  heartsAreFresh,
  localDateOf,
  readingYearsOf,
  sharedShelfTodayOf,
  VIEW_VERSION,
} from '~/domain/analytics/business-rules'
import { AnalyticsCommand } from '~/domain/analytics/command'
import { TimeZone } from '~/domain/analytics/primitives'
import { AnalyticsQuery } from '~/domain/analytics/query'
import type {
  AnalyticsView,
  BookCard,
  Dashboard,
  DashboardBook,
  GenreInsights,
  ReadingYear,
  SeriesProgress,
  SharedHearts,
  SharedShelfToday,
  TimeZone as TimeZoneValue,
} from '~/domain/analytics/types'
import { BookQuery } from '~/domain/book/query'
import type { Book } from '~/domain/book/types'
import { SeriesOpinionQuery } from '~/domain/series-opinion/query'
import { cataloguesOf } from '~/domain/series/business-rules'
import { SeriesQuery } from '~/domain/series/query'
import type { UserId } from '~/domain/shared/types'
import { objectStore } from '~/system/object-store'
import { atomically } from '~/utils/firestore'

/** The home dashboard, and the one way a write reaches it.
 *
 *  A write never rebuilds the view: it only flags it stale, in the batch that
 *  carries the write, and the next dashboard read rebuilds it. A rebuild reads
 *  the whole library, so rebuilding on every write made a single star cost the
 *  whole shelf, and made the mutation wait for it — while ten ratings in a row
 *  only ever needed the last rebuild. */
export namespace AnalyticsUseCase {
  /** Only the widget mosaic requests these covers. */
  export const recentFinishes = (dashboard: Dashboard) =>
    Promise.all(dashboard.recentFinishes.map(withCover))

  /** One document read when the view is fresh; rebuilt first when it is
   *  missing, stale, built by an older rule set, or built in another time zone
   *  than the reader's — so it is never wrong, at worst slow once. */
  export const dashboard = async (
    userId: UserId,
    timeZone: TimeZoneValue,
    now = new Date(),
  ): Promise<Dashboard> => {
    const stored = await AnalyticsQuery.view(userId)
    const view =
      stored && !stored.stale && stored.version === VIEW_VERSION && stored.timeZone === timeZone
        ? stored
        : await rebuild(userId, timeZone, now)
    return withCovers(dashboardOf(view, localDateOf(now, timeZone)))
  }

  /** What the reader's genres say about their tastes. Two queries (library and
   *  saga opinions), nothing stored: the page is opened rarely, and a stored
   *  copy would be marked stale by every write for nobody to read. */
  export const genreInsights = async (userId: UserId): Promise<GenreInsights> => {
    const [books, opinions] = await Promise.all([
      BookQuery.shelf(userId),
      SeriesOpinionQuery.all(userId),
    ])
    return genreInsightsOf(books, opinions)
  }

  /** The years of reading the statistics page draws, a cover per book. One
   *  read of the library, nothing stored, as the genres: the page is opened
   *  rarely, and the dashboard every time the app opens has no use for the
   *  covers of every book read. A photographed cover is signed here, the
   *  publisher's served as it is. */
  export const readingYears = async (
    userId: UserId,
    timeZone: TimeZoneValue,
  ): Promise<ReadingYear[]> => yearsWithCovers(await BookQuery.shelf(userId), timeZone)

  /** A friend's statistics page: their figures and their years read, worked out
   *  from the books they share only. A book marked "do not share" is dropped
   *  before anything is counted, so no figure, genre or cover can betray it,
   *  and an opinion on a saga they share no volume of is left out with it. One
   *  read of their shared library, nothing stored, as the reader's own years:
   *  the page is opened rarely, and a stored copy would be marked stale by
   *  every write of theirs for nobody to read. The access check is the
   *  caller's. */
  export const sharedStatistics = async (
    ownerId: UserId,
    timeZone: TimeZoneValue,
    now = new Date(),
  ): Promise<{ dashboard: Dashboard; years: ReadingYear[] }> => {
    const [books, opinions] = await Promise.all([
      BookQuery.shared(ownerId),
      SeriesOpinionQuery.all(ownerId),
    ])
    const sagas = new Set(books.flatMap((book) => (book.series ? [book.series.saga] : [])))
    const view = analyticsViewOf({
      userId: ownerId,
      books,
      // No catalogue: the sagas in progress are not on the page, and their
      // catalogues would cost a read each.
      catalogues: [],
      opinions: opinions.filter((opinion) => sagas.has(opinion.seriesId)),
      timeZone,
      now,
    })
    const [dashboard, years] = await Promise.all([
      withCovers(dashboardOf(view, localDateOf(now, timeZone))),
      yearsWithCovers(books, timeZone),
    ])
    return { dashboard, years }
  }

  /** Run a write the dashboard reflects, with the view's stale flag in the same
   *  batch. `wrote` tells an outcome that changed nothing (a book not found, an
   *  edit refused) from one that did: the former leaves the view alone. */
  export const afterWrite = async <Outcome>(
    userId: UserId,
    write: (batch: WriteBatch) => Promise<Outcome>,
    wrote: (outcome: Outcome) => boolean = () => true,
  ): Promise<Outcome> =>
    atomically(async (batch) => {
      const outcome = await write(batch)
      if (wrote(outcome)) await AnalyticsCommand.markStale(userId, batch)
      return outcome
    })

  /** Run writes too many for one batch — an import, a nightly sync — with the
   *  view flagged stale before the first of them lands, so it can never look
   *  fresh over books it does not count. Flagged again once the last has
   *  landed, or the writes have thrown: a dashboard read while they ran
   *  rebuilt the view from part of them and stored it as fresh. */
  export const whileStale = async <Outcome>(
    userId: UserId,
    write: () => Promise<Outcome>,
  ): Promise<Outcome> => {
    await AnalyticsCommand.markStale(userId)
    try {
      return await write()
    } finally {
      await AnalyticsCommand.markStale(userId)
    }
  }

  /** What each of these readers' friends may see of their shelf, keyed by
   *  reader. One batched read of the views; a view that is missing, stale or
   *  built by an older rule set is rebuilt first, in the time zone it was last
   *  built in, so a friend is never shown a count their last write did not
   *  reach. The year of the reading challenge is each reader's own, in the
   *  time zone their view was built in. */
  export const sharedShelves = async (
    userIds: readonly UserId[],
    now = new Date(),
  ): Promise<Map<UserId, SharedShelfToday>> => {
    const stored = new Map((await AnalyticsQuery.views(userIds)).map((view) => [view.userId, view]))
    const views = await Promise.all(
      [...new Set(userIds)].map(async (userId) => {
        const view = stored.get(userId)
        if (view && !view.stale && view.version === VIEW_VERSION && view.shared) return view
        return rebuild(userId, view?.timeZone ?? FALLBACK_TIME_ZONE, now)
      }),
    )
    return new Map(
      views.flatMap((view) =>
        view.shared
          ? [
              [
                view.userId,
                sharedShelfTodayOf(view.shared, localDateOf(now, view.timeZone)),
              ] as const,
            ]
          : [],
      ),
    )
  }

  /** What each of these readers' friends' feeds need of their shelf — their
   *  hearts — keyed by reader. One batched read of the projections; one that
   *  is missing, flagged by a write since it was built, or built by an older
   *  rule set is rebuilt first from the reader's books and opinions, so a
   *  friend is never shown a heart taken back. */
  export const sharedHearts = async (
    userIds: readonly UserId[],
    now = new Date(),
  ): Promise<Map<UserId, SharedHearts>> => {
    const stored = new Map(
      (await AnalyticsQuery.hearts(userIds)).map((state) => [state.userId, state]),
    )
    return new Map(
      await Promise.all(
        [...new Set(userIds)].map(async (userId) => {
          const state = stored.get(userId)
          if (state?.shared && heartsAreFresh(state)) return [userId, state.shared] as const
          return [userId, await rebuildHearts(userId, state?.writes ?? 0, now)] as const
        }),
      ),
    )
  }

  /** Flag the view after something it is built from changed outside the
   *  reader's library — a saga they hold gaining its catalogue. */
  export const markStale = (userId: UserId): Promise<void> => AnalyticsCommand.markStale(userId)
}

/** The zone a view is built in when its reader never opened their dashboard:
 *  the counts a friend sees do not depend on it, and the reader's own first
 *  dashboard read rebuilds the view in theirs. */
const FALLBACK_TIME_ZONE = TimeZone('Europe/Paris')

const rebuild = async (
  userId: UserId,
  timeZone: TimeZoneValue,
  now: Date,
): Promise<AnalyticsView> => {
  const [books, opinions] = await Promise.all([
    BookQuery.shelf(userId),
    SeriesOpinionQuery.all(userId),
  ])
  const editions = books.flatMap((book) =>
    book.series ? [{ saga: book.series.saga, language: book.language }] : [],
  )
  // The world's catalogues, and the reader's own count where the world has
  // none: a saga they counted themselves has a bar on the dashboard too.
  const catalogues = [...cataloguesOf(books, await SeriesQuery.byIds(editions), opinions).values()]
  return AnalyticsCommand.rebuild({ userId, books, catalogues, opinions, timeZone, now })
}

// Built from the count of flagging writes read before the sources: a write that
// lands while they are read leaves the projection stale for the next feed.
// Only the books shared are read into it.
const rebuildHearts = async (
  userId: UserId,
  builtFrom: number,
  now: Date,
): Promise<SharedHearts> => {
  const [books, opinions] = await Promise.all([
    BookQuery.shared(userId),
    SeriesOpinionQuery.all(userId),
  ])
  return AnalyticsCommand.rebuildHearts({ userId, books, opinions, builtFrom, now })
}

const yearsWithCovers = (books: readonly Book[], timeZone: TimeZoneValue): Promise<ReadingYear[]> =>
  Promise.all(
    readingYearsOf(books, timeZone).map(async (year) => ({
      ...year,
      books: await Promise.all(year.books.map(withCover)),
    })),
  )

// Signed here rather than stored: a signed URL expires. A dozen covers at most,
// signed concurrently.
const withCovers = async (dashboard: Dashboard<BookCard, SeriesProgress>): Promise<Dashboard> => {
  const [reading, toRead, lastFinished, series] = await Promise.all([
    Promise.all(dashboard.reading.map(withCover)),
    Promise.all(dashboard.toRead.map(withCover)),
    dashboard.lastFinished ? withCover(dashboard.lastFinished) : undefined,
    Promise.all(dashboard.series.map(withCover)),
  ])
  const signed = new Map(reading.map((card) => [card.id, card]))
  const listening = await Promise.all(
    dashboard.listening.map((card) => signed.get(card.id) ?? withCover(card)),
  )
  return { ...dashboard, reading, listening, toRead, lastFinished, series }
}

// The reader's own photo wins over the publisher's cover, as on the book itself.
const withCover = async <Card extends Pick<BookCard, 'coverPath' | 'publishedCoverUrl'>>({
  coverPath,
  publishedCoverUrl,
  ...card
}: Card): Promise<
  Omit<Card, 'coverPath' | 'publishedCoverUrl'> & Pick<DashboardBook, 'coverUrl'>
> => {
  if (coverPath) return { ...card, coverUrl: await objectStore().downloadUrl(coverPath) }
  return publishedCoverUrl ? { ...card, coverUrl: publishedCoverUrl } : card
}
