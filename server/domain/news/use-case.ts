import { AuthorQuery } from '~/domain/author/query'
import { isHeld } from '~/domain/awaited-edition/business-rules'
import { AwaitedEditionUseCase } from '~/domain/awaited-edition/use-case'
import { shelfKeysOf } from '~/domain/book/business-rules'
import { BookQuery } from '~/domain/book/query'
import type { BookFormat } from '~/domain/book/types'
import { narratorWatchKeyOf, todayOf } from '~/domain/discovery/business-rules'
import { DiscoveryQuery } from '~/domain/discovery/query'
import { RELEASE_FORMATS } from '~/domain/discovery/types'
import { DiscoveryUseCase } from '~/domain/discovery/use-case'
import { FriendshipUseCase } from '~/domain/friendship/use-case'
import { NarratorQuery } from '~/domain/narrator/query'
import {
  feedEventsOf,
  feedPageOf,
  mergedFeed,
  narratedWorksOf,
  recommendedEventsOf,
  releaseKeysOf,
  upcomingOf,
  wishlistReleasesOf,
  withFavoriteAuthorsOf,
  withReleaseViewsOf,
  yearReleasesOf,
} from '~/domain/news/business-rules'
import type { FeedPage, NarratorNews, UpcomingRelease } from '~/domain/news/types'
import { RecommendationUseCase } from '~/domain/recommendation/use-case'
import { ReleaseQuery } from '~/domain/release/query'
import type { Language } from '~/domain/shared/language'
import type { UserId } from '~/domain/shared/types'

export namespace NewsUseCase {
  /** One page of what the reader's friends did lately, newest first: the
   *  friends' shared shelves read once each, the books they recommended to the
   *  reader, and the reader's own library for the "already yours" mark. */
  export const feed = async (
    userId: UserId,
    limit: number,
    after?: string,
    now = new Date(),
  ): Promise<FeedPage> => {
    const [friends, library, received] = await Promise.all([
      FriendshipUseCase.friends(userId),
      BookQuery.shelf(userId),
      RecommendationUseCase.received(userId, {}, now),
    ])
    return feedPageOf(
      mergedFeed(feedEventsOf(friends, shelfKeysOf(library)), recommendedEventsOf(received, now)),
      limit,
      after,
    )
  }

  /** Everything announced across the sagas the reader follows, the authors they
   *  hold and the editions they await — those still unannounced too, undated —
   *  optionally in one format. Read off the
   *  release watches the scheduled passes keep: no web lookup happens here. */
  export const upcoming = async (
    userId: UserId,
    language: Language,
    format?: BookFormat,
    now = new Date(),
  ): Promise<UpcomingRelease[]> => {
    const discoveries = await Promise.all(
      RELEASE_FORMATS.map(async (releaseFormat) => ({
        format: releaseFormat,
        discovery: await DiscoveryUseCase.discover(userId, language, releaseFormat),
      })),
    )
    const [{ upcoming: narrated }, awaited, library] = await Promise.all([
      narratedOf(userId, now),
      AwaitedEditionUseCase.everyAwaited(userId, now),
      BookQuery.shelf(userId),
    ])
    const waiting = awaited.filter(
      (view) => view.state !== 'available' && !isHeld(view, view.found, library),
    )
    const all = upcomingOf(discoveries, narrated, waiting, todayOf(now))
    const releases = format ? all.filter((release) => release.format === format) : all
    return withReleaseViews(releases, userId, language, now)
  }

  /** What came out since the start of the year, for the year's counts. */
  export const yearReleases = async (
    userId: UserId,
    language: Language,
    now = new Date(),
  ): Promise<UpcomingRelease[]> => {
    const { volumes, awaited, today } = await DiscoveryUseCase.yearReleases(userId, now)
    return withReleaseViews(yearReleasesOf(volumes, awaited, today), userId, language, now)
  }

  /** What Actualités' wish list rail shows of the editions the reader awaits:
   *  the ones still to come, then the ones out lately, then the ones already
   *  out when asked for lately (`wishlistReleasesOf`). A story the library
   *  holds is left out. Read off the release watches: no web lookup. */
  export const wishlistReleases = async (
    userId: UserId,
    language: Language,
    now = new Date(),
  ): Promise<UpcomingRelease[]> => {
    const [awaited, library] = await Promise.all([
      AwaitedEditionUseCase.everyAwaited(userId, now),
      BookQuery.shelf(userId),
    ])
    const wanted = awaited.filter((view) => !isHeld(view, view.found, library))
    return withReleaseViews(wishlistReleasesOf(wanted, todayOf(now)), userId, language, now)
  }

  /** The recordings the narrators the reader hearted lent their voice to
   *  in the last year, the newest first. Read off the shared narrator watches the
   *  quarterly pass keeps: no web lookup happens here. */
  export const narratorNews = async (userId: UserId, now = new Date()): Promise<NarratorNews[]> =>
    (await narratedOf(userId, now)).recent
}

/** The shared releases the entries are kept under, in one getAll — the ones
 *  the awaited editions already read this request come from its cache — and
 *  the reader's hearted authors, in one query, so each entry says whether it
 *  is a favourite author's. */
const withReleaseViews = async (
  releases: UpcomingRelease[],
  userId: UserId,
  language: Language,
  now: Date,
): Promise<UpcomingRelease[]> => {
  const [kept, hearted] = await Promise.all([
    ReleaseQuery.byKeys(releaseKeysOf(releases)),
    AuthorQuery.favoriteKeys(userId),
  ])
  return withReleaseViewsOf(withFavoriteAuthorsOf(releases, hearted), kept, language, now)
}

const narratedOf = async (userId: UserId, now: Date) => {
  const [reader, library, hearted] = await Promise.all([
    DiscoveryQuery.reader(userId),
    BookQuery.shelf(userId),
    NarratorQuery.favoriteKeys(userId),
  ])
  const watches = await DiscoveryQuery.narratorWatches(
    (reader?.narrators ?? [])
      .filter((narrator) => hearted.has(narrator.narratorKey))
      .map(narratorWatchKeyOf),
  )
  return narratedWorksOf(
    [...watches.values()],
    shelfKeysOf(library),
    now.toISOString().slice(0, 10),
  )
}
