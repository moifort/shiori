import { mainLanguageOf } from '~/domain/author/business-rules'
import { authorKeyOf } from '~/domain/author/primitives'
import type { AuthorKey, ShelvedAuthor } from '~/domain/author/types'
import type { Book, BookFormat, BookLanguage, NarratorName } from '~/domain/book/types'
import type {
  AnnouncedVolumePreview,
  AudibleRecording,
  AuthorWatch,
  DiscoveryLibraryChange,
  DiscoveryPassState,
  DiscoveryProjectionState,
  DiscoveryReader,
  FoundVolume,
  FoundWork,
  NarratedWork,
  NarratorWatch,
  ReleaseDate,
  ReleaseDescription,
  ReleaseFormat,
  ReleaseSeed,
  SagaReleases,
  SagaWatch,
  ShownVolume,
  WatchedAuthor,
  WatchedNarrator,
  WatchedSaga,
  WatchKeys,
} from '~/domain/discovery/types'
import type { NarratorKey, ShelvedNarrator } from '~/domain/narrator/types'
import { releaseKeyOf } from '~/domain/release/business-rules'
import type { ReleaseIdentity, ReleaseShown } from '~/domain/release/types'
import type { ScanResult } from '~/domain/scan/types'
import {
  type FoundVolume as CatalogueVolume,
  editionOf,
  isForthcoming,
  withReleases,
} from '~/domain/series/business-rules'
import { isAudioSeries, seriesIdOf } from '~/domain/series/primitives'
import type { SagaKey, Series, SeriesId, VolumeNumber } from '~/domain/series/types'
import type { FollowedSeries } from '~/domain/series/use-case'
import { type Language, SUPPORTED_LANGUAGES } from '~/domain/shared/language'
import { Year } from '~/domain/shared/primitives'
import type { AuthorName, BookTitle, UserId } from '~/domain/shared/types'
import { slugify } from '~/utils/slug'

/** How often the web is searched again for one saga, announced or not. A
 *  publisher announces months ahead, so two months apart still catches the
 *  next volume long before its day. Fortnightly while a volume was announced,
 *  until 2026-10-20: a date moved late reaches the alert late now, for a
 *  third of the grounded calls the watch made. */
export const WATCH_EVERY_MS = 60 * 86_400_000
/** How often the web is searched again for one author, announced or not.
 *  Three months is the most it can be: the shelf keeps a work out for three
 *  months, and one found later would never be shown. */
export const AUTHOR_WATCH_EVERY_MS = 90 * 86_400_000
/** The most sagas and authors the hourly passes look up on the web in a day,
 *  those looked up on opening the tab counted. A grounded call bills about
 *  eight searches here, so thirty a day is at most 7,200 searches a month,
 *  about €27 past the 5,000 free, whatever a library imported at once holds:
 *  what is left waits for the next day, the longest unchecked first. */
export const MAX_LOOKS_PER_DAY = 30
/** How often the hourly pass reads a reader's library again to learn which
 *  sagas they follow. Opening the tab does it at once. */
export const SYNC_EVERY_MS = 86_400_000
/** How long a volume out stays among the new releases: a month, longer than
 *  a saga waits to be looked up again, so one only learned of once out still
 *  shows. */
const RECENT_DAYS = 30
/** How late an alert may still go out for a volume the morning pass missed. */
const ALERT_GRACE_DAYS = 14

export const todayOf = (now: Date) => now.toISOString().slice(0, 10)

const dayMinus = (today: string, days: number): string => {
  const [year, month, day] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day) - days * 86_400_000).toISOString().slice(0, 10)
}

// MARK: - What is watched

export const watchKeyOf = ({
  seriesId: saga,
  language,
}: Pick<WatchedSaga, 'seriesId' | 'language'>) => `${saga}--${language}`

/** The format a saga is made of: its recordings for the saga heard, its
 *  printed books for the saga read. */
export const formatOf = (saga: SagaKey): ReleaseFormat =>
  isAudioSeries(saga) ? 'audiobook' : 'book'

/** Whether Discover looks out for a saga's next volumes: not when the reader
 *  set it aside, nor when they gave up on one of its volumes — a volume dropped
 *  says the saga lost them. A saga of books that record no language cannot be
 *  searched for. */
export const isDiscoverable = <Saga extends Pick<FollowedSeries, 'language' | 'state' | 'books'>>(
  saga: Saga,
): saga is Saga & { language: BookLanguage } =>
  saga.language !== undefined &&
  saga.state !== 'unfollowed' &&
  !saga.books.some((book) => book.status === 'dropped')

/** Every saga the reader follows, in the language they hold it in: all of
 *  them Discover looks out for. */
export const watchedSagasOf = (followed: readonly FollowedSeries[]): WatchedSaga[] => {
  const sagas = new Map<string, WatchedSaga>()
  for (const saga of followed) {
    if (!isDiscoverable(saga)) continue
    const language = saga.language
    const asin = isAudioSeries(saga.saga)
      ? saga.books.find((book) => book.audibleAsin && book.language === language)?.audibleAsin
      : undefined
    const furthest = furthestHeldOf(saga.books, language)
    const watched: WatchedSaga = {
      seriesId: saga.saga,
      language,
      name: saga.name,
      ...(saga.author ? { author: saga.author } : {}),
      ...(asin ? { asin } : {}),
      ...(furthest ? { furthest } : {}),
    }
    sagas.set(watchKeyOf(watched), watched)
  }
  return [...sagas.values()]
}

/** The sagas heard an Audible sync lists straight from Audible: every one held
 *  through a recording whose series listing was never asked for, the ones
 *  never looked up at all first, since they have nothing to show yet. A
 *  listing asked for once is not asked again: the hourly pass keeps it. */
export const sagasToListOnAudible = (
  sagas: readonly WatchedSaga[],
  watches: ReadonlyMap<string, SagaWatch>,
): WatchedSaga[] => {
  const unlisted = sagas.filter(
    (saga) =>
      saga.asin !== undefined &&
      isAudioSeries(saga.seriesId) &&
      watches.get(watchKeyOf(saga))?.audibleListed !== true,
  )
  return [
    ...unlisted.filter((saga) => !watches.has(watchKeyOf(saga))),
    ...unlisted.filter((saga) => watches.has(watchKeyOf(saga))),
  ]
}

/** The furthest numbered volume of a saga the reader holds in that language,
 *  and when they added it — a novella or a companion is numbered apart from
 *  the volumes a watch lists. */
const furthestHeldOf = (
  books: readonly Pick<Book, 'series' | 'language' | 'addedAt'>[],
  language: BookLanguage,
): WatchedSaga['furthest'] => {
  let furthest: WatchedSaga['furthest']
  for (const book of books) {
    const number = book.series?.kind === 'main' ? book.series.volume : undefined
    if (number === undefined || book.language !== language) continue
    if (!furthest || number > furthest.number) furthest = { number, addedAt: book.addedAt }
  }
  return furthest
}

/** The furthest volume a look found out by today: the one a fresh look asks
 *  for the volumes after, rather than the whole saga again. Undefined when
 *  none was found out. */
export const lastVolumeOutOf = (
  volumes: readonly Pick<FoundVolume, 'number' | 'date'>[],
  today: string,
): number | undefined => {
  const out = volumes.filter((volume) => !volume.date || volume.date <= today)
  return out.length > 0 ? Math.max(...out.map((volume) => volume.number)) : undefined
}

/** Whether a saga is due for another look on the web: every two months. */
export const watchIsStale = (watch: SagaWatch | undefined, now: Date): boolean =>
  !watch || now.getTime() - watch.checkedAt.getTime() > WATCH_EVERY_MS

/** How many more sagas and authors may be looked up today: the watches
 *  checked in the last day count against `MAX_LOOKS_PER_DAY`. */
export const looksLeftToday = (watches: readonly { checkedAt: Date }[], now: Date): number => {
  const dayAgo = now.getTime() - 86_400_000
  const done = watches.filter((watch) => watch.checkedAt.getTime() > dayAgo).length
  return Math.max(0, MAX_LOOKS_PER_DAY - done)
}

/** Whether the hourly pass must read this reader's library again. */
export const readerIsStale = (reader: DiscoveryReader | undefined, now: Date): boolean =>
  !reader || now.getTime() - reader.syncedAt.getTime() > SYNC_EVERY_MS

/** Whether a reader added a volume of the saga since its last look that the
 *  look did not find: the web is searched again rather than in two weeks. Once
 *  looked up again, the watch is newer than the volume, so a volume the web
 *  still does not know costs one look, not one an hour. */
export const watchIsBehind = (watch: SagaWatch | undefined, saga: WatchedSaga): boolean => {
  const { furthest } = saga
  if (!watch || !furthest || furthest.addedAt <= watch.checkedAt) return false
  return !watch.volumes.some((volume) => volume.number === furthest.number)
}

/** The sagas every reader follows, each once, the ones never looked up first,
 *  then the longest unchecked: every one two weeks old, and every one a reader
 *  holds further than it found. */
export const dueWatches = (
  readers: readonly DiscoveryReader[],
  watches: ReadonlyMap<string, SagaWatch>,
  now: Date,
): WatchedSaga[] => {
  const sagas = new Map<string, WatchedSaga>()
  const behind = new Set<string>()
  for (const reader of readers)
    for (const saga of reader.sagas) {
      const key = watchKeyOf(saga)
      sagas.set(key, saga)
      if (watchIsBehind(watches.get(key), saga)) behind.add(key)
    }
  const checkedAt = (saga: WatchedSaga) => watches.get(watchKeyOf(saga))?.checkedAt.getTime() ?? 0
  return [...sagas.values()]
    .filter((saga) => {
      const key = watchKeyOf(saga)
      return behind.has(key) || watchIsStale(watches.get(key), now)
    })
    .sort((left, right) => checkedAt(left) - checkedAt(right))
}

// MARK: - The authors watched

export const authorWatchKeyOf = ({
  authorKey,
  format,
  language,
}: Pick<WatchedAuthor, 'authorKey' | 'format' | 'language'>) =>
  `${authorKey}--${format}--${language}`

/** The way a book reaches the reader, as Découvrir sorts them: heard, or read
 *  on paper or on a screen. */
export const releaseFormatOf = (format: BookFormat | undefined): ReleaseFormat =>
  format === 'audiobook' ? 'audiobook' : 'book'

type HeldBook = Pick<Book, 'format' | 'language' | 'status'> & {
  series?: Pick<NonNullable<Book['series']>, 'id'>
}

/** Whether the reader cares for an author enough to have the web searched for
 *  them: two of their books held, or one rated four stars or more, or loved.
 *  An author held by one book alone, unrated — most often a title an Audible
 *  or Kindle import brought in — is not: on 2026-10-20 that was 252 of the 538
 *  authors held, each searched for every one to three months, for a shelf that
 *  showed news for 45 of all 608 watched. Their page still shows a look made
 *  before. */
export const isFollowedAuthor = (
  author: Pick<ShelvedAuthor<Pick<Book, 'status' | 'rating' | 'favorite'>>, 'books'>,
): boolean => {
  const kept = author.books.filter((book) => book.status !== 'dropped')
  return kept.length >= 2 || kept.some((book) => (book.rating ?? 0) >= 4 || book.favorite === true)
}

/** Every author the reader holds, in each format they hold them in and the
 *  language most of those books are in: an author only heard is watched among
 *  the recordings, one only read among the books, one both in both. The
 *  language is counted on the books the reader still cares for: a book given
 *  up on, or a volume of a saga edition set aside, says nothing of the
 *  language they read the author in now — a reader who stopped following
 *  Dungeon Crawler Carl in English is watched for Matt Dinniman in French. Not
 *  an author whose every book the reader gave up on, nor a format whose books
 *  record no language — it cannot be searched for. */
export const watchedAuthorsOf = (
  authors: readonly Pick<ShelvedAuthor<HeldBook>, 'key' | 'name' | 'books'>[],
  setAside: ReadonlySet<SeriesId> = new Set(),
): WatchedAuthor[] =>
  authors.flatMap((author) => {
    if (author.books.every((book) => book.status === 'dropped')) return []
    const kept = author.books.filter(
      (book) => book.status !== 'dropped' && !(book.series && setAside.has(book.series.id)),
    )
    return (['book', 'audiobook'] as const).flatMap((format): WatchedAuthor[] => {
      const language = mainLanguageOf(
        kept.filter((book) => releaseFormatOf(book.format) === format),
      )
      return language ? [{ authorKey: author.key, name: author.name, format, language }] : []
    })
  })

/** Whether an author is due for another look on the web: every three months. */
export const authorWatchIsStale = (watch: AuthorWatch | undefined, now: Date): boolean =>
  !watch || now.getTime() - watch.checkedAt.getTime() > AUTHOR_WATCH_EVERY_MS

/** The authors every reader holds, each once, the ones never looked up first,
 *  then the longest unchecked. */
export const dueAuthorWatches = (
  readers: readonly DiscoveryReader[],
  watches: ReadonlyMap<string, AuthorWatch>,
  now: Date,
): WatchedAuthor[] => {
  const authors = new Map<string, WatchedAuthor>()
  for (const reader of readers)
    for (const author of reader.authors ?? []) authors.set(authorWatchKeyOf(author), author)
  const checkedAt = (author: WatchedAuthor) =>
    watches.get(authorWatchKeyOf(author))?.checkedAt.getTime() ?? 0
  return [...authors.values()]
    .filter((author) => authorWatchIsStale(watches.get(authorWatchKeyOf(author)), now))
    .sort((left, right) => checkedAt(left) - checkedAt(right))
}

// MARK: - The narrators

/** How often a narrator is looked up on the web again: every three months, as
 *  an author is. */
export const NARRATOR_WATCH_EVERY_MS = 90 * 86_400_000

export const narratorWatchKeyOf = ({
  narratorKey,
  language,
}: Pick<WatchedNarrator, 'narratorKey' | 'language'>) => `${narratorKey}--${language}`

/** Every narrator the reader hearted, in the language most of their recordings
 *  are in. A narrator whose recordings record no language cannot be searched
 *  for, nor one whose every recording the reader gave up on. */
export const watchedNarratorsOf = (
  narrators: readonly Pick<
    ShelvedNarrator<Pick<Book, 'status' | 'rating' | 'favorite' | 'language'>>,
    'key' | 'name' | 'books'
  >[],
  hearted: ReadonlySet<NarratorKey>,
): WatchedNarrator[] =>
  narrators.flatMap((narrator) => {
    if (!hearted.has(narrator.key)) return []
    const language = mainLanguageOf(narrator.books.filter((book) => book.status !== 'dropped'))
    return language ? [{ narratorKey: narrator.key, name: narrator.name, language }] : []
  })

export const narratorWatchIsStale = (watch: NarratorWatch | undefined, now: Date): boolean =>
  !watch || now.getTime() - watch.checkedAt.getTime() > NARRATOR_WATCH_EVERY_MS

/** The narrators every reader follows, each once, the ones never looked up
 *  first, then the longest unchecked. */
export const dueNarratorWatches = (
  readers: readonly DiscoveryReader[],
  watches: ReadonlyMap<string, NarratorWatch>,
  now: Date,
): WatchedNarrator[] => {
  const narrators = new Map<string, WatchedNarrator>()
  for (const reader of readers)
    for (const narrator of reader.narrators ?? [])
      narrators.set(narratorWatchKeyOf(narrator), narrator)
  const checkedAt = (narrator: WatchedNarrator) =>
    watches.get(narratorWatchKeyOf(narrator))?.checkedAt.getTime() ?? 0
  return [...narrators.values()]
    .filter((narrator) => narratorWatchIsStale(watches.get(narratorWatchKeyOf(narrator)), now))
    .sort((left, right) => checkedAt(left) - checkedAt(right))
}

// MARK: - What the hourly pass reads

/** Every watch key the readers follow, each once, by kind. */
export const followedKeysOf = (readers: readonly DiscoveryReader[]): WatchKeys => ({
  sagas: [...new Set(readers.flatMap((reader) => reader.sagas.map(watchKeyOf)))],
  authors: [...new Set(readers.flatMap((reader) => (reader.authors ?? []).map(authorWatchKeyOf)))],
  narrators: [
    ...new Set(readers.flatMap((reader) => (reader.narrators ?? []).map(narratorWatchKeyOf))),
  ],
})

/** Whether a pass leaves the next one nothing the last state did not say
 *  already: the same keys followed, the same ones still without a watch. Most
 *  hours nothing is due, and writing the same state back would be the pass's
 *  only write. The date it was saved is read by nobody. */
export const passStateUnchanged = (
  before: DiscoveryPassState | undefined,
  after: DiscoveryPassState,
): boolean => {
  if (!before) return false
  const same = (left: readonly string[], right: readonly string[]) => {
    const keys = new Set(left)
    return keys.size === new Set(right).size && right.every((key) => keys.has(key))
  }
  const sameKeys = (left: WatchKeys, right: WatchKeys) =>
    same(left.sagas, right.sagas) &&
    same(left.authors, right.authors) &&
    same(left.narrators, right.narrators)
  return sameKeys(before.followed, after.followed) && sameKeys(before.unwatched, after.unwatched)
}

/** The followed keys that may have no watch: the ones the last pass found
 *  without one, and the ones it did not know were followed. Every followed key
 *  when no pass left anything. A watch is never deleted, so any other key had a
 *  watch then and still has one. */
export const possiblyUnwatchedOf = (
  followed: WatchKeys,
  state: DiscoveryPassState | undefined,
): WatchKeys => {
  if (!state) return followed
  const among = (now: string[], then: string[], unwatched: string[]) => {
    const known = new Set(then)
    return [...new Set([...unwatched, ...now.filter((key) => !known.has(key))])]
  }
  return {
    sagas: among(followed.sagas, state.followed.sagas, state.unwatched.sagas),
    authors: among(followed.authors, state.followed.authors, state.unwatched.authors),
    narrators: among(followed.narrators, state.followed.narrators, state.unwatched.narrators),
  }
}

/** The sagas a fresh watch may be behind on: a reader added their furthest
 *  volume within the watch interval. A watch older than that is stale, due
 *  anyway; one looked up after the volume was added is not behind. */
export const mayBeBehindOf = (readers: readonly DiscoveryReader[], now: Date): string[] => {
  const since = now.getTime() - WATCH_EVERY_MS
  return [
    ...new Set(
      readers.flatMap((reader) =>
        reader.sagas
          .filter((saga) => saga.furthest && saga.furthest.addedAt.getTime() > since)
          .map(watchKeyOf),
      ),
    ),
  ]
}

/** The readers following only these keys: what the due rules are handed, so
 *  that a key whose watch was not read is never taken for one never looked
 *  up. Each reader keeps its order, so a saga two readers follow is described
 *  as the last of them describes it, as before. */
export const followingOnly = (
  readers: readonly DiscoveryReader[],
  keys: {
    sagas: ReadonlySet<string>
    authors: ReadonlySet<string>
    narrators: ReadonlySet<string>
  },
): DiscoveryReader[] =>
  readers.map((reader) => ({
    ...reader,
    sagas: reader.sagas.filter((saga) => keys.sagas.has(watchKeyOf(saga))),
    authors: reader.authors?.filter((author) => keys.authors.has(authorWatchKeyOf(author))),
    narrators: reader.narrators?.filter((narrator) =>
      keys.narrators.has(narratorWatchKeyOf(narrator)),
    ),
  }))

/** The works of a narrator watch merged with the last look's, as an author's. */
export const mergedNarratedWorks = (
  previous: readonly NarratedWork[],
  found: readonly NarratedWork[],
  today: string,
): NarratedWork[] => {
  const since = dayMinus(today, KEPT_DAYS)
  const merged = new Map(
    previous
      .filter((work) => work.date !== undefined && lastDayOf(work.date) > since)
      .map((work) => [slugify(work.title), work]),
  )
  for (const work of found) {
    const known = merged.get(slugify(work.title))
    merged.set(slugify(work.title), {
      ...work,
      ...(work.coverUrl || !known?.coverUrl ? {} : { coverUrl: known.coverUrl }),
      ...(work.asin || !known?.asin ? {} : { asin: known.asin }),
    })
  }
  return [...merged.values()].sort((left, right) =>
    (left.date ?? '').localeCompare(right.date ?? ''),
  )
}

/** The language a reader is written to in, until they open the tab and their
 *  request says: the app's language they read most sagas in, else English. */
export const likelyLanguageOf = (sagas: readonly WatchedSaga[]): Language => {
  const count = (language: Language) => sagas.filter((saga) => saga.language === language).length
  return [...SUPPORTED_LANGUAGES].sort(
    (left, right) => count(right) - count(left) || (left === 'en' ? -1 : 1),
  )[0]
}

// MARK: - The catalogue

/** What a watch writes into the saga's shared catalogue: every volume found,
 *  with its date, title and cover in that language, so the Series tab, the
 *  saga screen and the dashboard say when the next one comes out. */
export const catalogueVolumesOf = (watch: SagaWatch): CatalogueVolume[] =>
  watch.volumes.map((volume) => ({
    volume: volume.number,
    title: volume.title,
    date: volume.date,
    coverUrl: volume.coverUrl,
  }))

// MARK: - Dates

/** The last day a date can mean: a book announced for "2027" may come out on
 *  December 31st, and is not out before then. */
export const lastDayOf = (date: ReleaseDate): string =>
  date.length === 10 ? date : date.length === 7 ? `${date}-31` : `${date}-12-31`

/** Whether a volume is still to come: a day after today, or a month or a year
 *  not over yet. A volume with no date was found out already. */
export const isUpcoming = (date: ReleaseDate | undefined, today: string): boolean =>
  date !== undefined && (date.length === 10 ? date > today : lastDayOf(date) >= today)

// MARK: - What the reader sees

/** The numbered volumes the reader holds of the saga, in its language. */
const heldNumbersOf = (books: readonly Pick<Book, 'series'>[]): Set<number> =>
  new Set(
    books.flatMap((book) =>
      book.series?.volume !== undefined && book.series.kind === 'main' ? [book.series.volume] : [],
    ),
  )

/** A volume of the saga in the watch's language, and whether it is still to
 *  come. */
type Candidate = { volume: FoundVolume; upcoming: boolean }

/** Every numbered volume of the saga, as the Series tab lays it out: the
 *  catalogue's spine — whose volumes the watch appends to — with what the watch
 *  found of each laid over it, and any volume the watch found that the
 *  catalogue does not hold yet. A volume in the catalogue is out or not by the
 *  catalogue's rule, the one its strip is drawn by, so the two tabs count the
 *  same volumes; a volume only the watch knows, by the watch's date. */
const candidatesOf = (watch: SagaWatch, stored: Series | undefined, today: string): Candidate[] => {
  const found = new Map(watch.volumes.map((volume) => [Number(volume.number), volume]))
  // The catalogue as the watch leaves it once written in: one created after
  // the watch last looked has none of its dates yet, and would take a volume
  // announced to the day for one out since January.
  const catalogue = stored && withReleases(stored, watch.language, catalogueVolumesOf(watch))
  const edition = catalogue
    ? editionOf(catalogue, { language: watch.language, today })
    : { language: watch.language, today }
  const currentYear = Year(Number(today.slice(0, 4)))
  const candidates = new Map<number, Candidate>()
  for (const entry of catalogue?.volumes ?? []) {
    if (entry.kind !== 'main' || entry.number === undefined) continue
    const number = Number(entry.number)
    if (candidates.has(number)) continue
    const title = entry.titles?.[watch.language] ?? entry.title
    const date = entry.releases?.[watch.language]
    const coverUrl = entry.covers?.[watch.language]
    const known = found.get(number)
    candidates.set(number, {
      volume: {
        number: entry.number,
        title,
        ...(date ? { date } : {}),
        ...(coverUrl ? { coverUrl } : {}),
        ...known,
      },
      upcoming: isForthcoming(entry, currentYear, edition),
    })
  }
  for (const volume of watch.volumes) {
    if (candidates.has(Number(volume.number))) continue
    candidates.set(Number(volume.number), { volume, upcoming: isUpcoming(volume.date, today) })
  }
  const kept = withoutRepeatedEditions([...candidates.values()].map(({ volume }) => volume))
  return [...candidates.values()].filter(({ volume }) => kept.includes(volume))
}

/** The volumes, each edition once: the web sometimes lists one book under two
 *  numbers — the same title and ISBN as volumes 12 and 13 — and the lowest
 *  number is the one kept. A volume with no ISBN repeats nothing, nor does one
 *  sharing only its ISBN, which a hallucinated ISBN would. */
export const withoutRepeatedEditions = <
  Volume extends Pick<FoundVolume, 'number' | 'title' | 'isbn13'>,
>(
  volumes: readonly Volume[],
): Volume[] => {
  const seen = new Set<string>()
  return [...volumes]
    .sort((left, right) => left.number - right.number)
    .filter((volume) => {
      if (volume.isbn13 === undefined) return true
      const edition = `${volume.isbn13}~${slugify(volume.title)}`
      if (seen.has(edition)) return false
      seen.add(edition)
      return true
    })
}

/** What a saga has for the reader: the soonest volume announced that they do
 *  not hold. `books` are the ones they hold of that saga in the watch's
 *  language; `catalogue` the saga's catalogue, whose spine the Series tab
 *  draws — a volume counts as announced by the same rule its strip is drawn
 *  by. */
export const releasesOf = (
  books: readonly Pick<Book, 'series'>[],
  watch: SagaWatch | undefined,
  catalogue: Series | undefined,
  today: string,
): SagaReleases => {
  if (!watch) return { watched: false }
  const held = heldNumbersOf(books)
  // The soonest to come out: a volume dated before one announced for a year
  // only by the catalogue, which says less.
  const whenOf = ({ volume }: Candidate) => (volume.date ? lastDayOf(volume.date) : '\uffff')
  const next = candidatesOf(watch, catalogue, today)
    .filter(({ volume, upcoming }) => upcoming && !held.has(volume.number))
    .sort(
      (left, right) =>
        whenOf(left).localeCompare(whenOf(right)) || left.volume.number - right.volume.number,
    )[0]?.volume
  return next ? { watched: true, next: shownVolumeOf(watch, next) } : { watched: true }
}

/** A volume with the saga it is of, as a list shows it. */
export const shownVolumeOf = (watch: SagaWatch, volume: FoundVolume): ShownVolume => ({
  ...volume,
  saga: {
    seriesId: watch.seriesId,
    name: watch.name,
    ...(watch.author ? { author: watch.author } : {}),
    language: watch.language,
  },
})

/** A saga's volume as its catalogue lists it in one edition, with the saga it is
 *  of: what a scan's review offers for a volume the reader lacks, which no watch
 *  may have announced (an older volume, a saga nobody follows). Undefined when
 *  the catalogue lists no main volume at that number. */
export const catalogueVolumeOf = (
  catalogue: Series,
  language: BookLanguage,
  number: VolumeNumber,
): ShownVolume | undefined => {
  const entry = catalogue.volumes.find(
    (volume) => volume.kind === 'main' && volume.number === number,
  )
  if (!entry?.number) return undefined
  const date = entry.releases?.[language]
  const coverUrl = entry.covers?.[language]
  return {
    number: entry.number,
    title: entry.titles?.[language] ?? entry.title,
    ...(date ? { date } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    saga: { seriesId: catalogue.saga, name: catalogue.name, author: catalogue.author, language },
  }
}

/** What the server knows of a saga's volume before its description: the
 *  volume as its saga's watch found it, in the saga's edition. */
export const volumeShownOf = (volume: ShownVolume, today: string): ReleaseShown => {
  const { saga } = volume
  const format = formatOf(saga.seriesId)
  const found = {
    title: volume.title,
    ...(volume.date ? { date: volume.date } : {}),
    ...(volume.isbn13 ? { isbn13: volume.isbn13 } : {}),
    ...(volume.asin ? { asin: volume.asin } : {}),
    ...(volume.coverUrl ? { coverUrl: volume.coverUrl } : {}),
  }
  return {
    key: volumeReleaseKeyOf(volume),
    seed: {
      title: volume.title,
      authors: saga.author ? [saga.author] : [],
      format,
      language: saga.language,
      series: { saga: saga.seriesId, name: saga.name, volume: volume.number, kind: 'main' },
      ...(volume.isbn13 ? { isbn13: volume.isbn13 } : {}),
      ...(volume.date ? { releasedOn: volume.date } : {}),
      ...(volume.coverUrl ? { coverUrl: volume.coverUrl } : {}),
    },
    originalTitle: volume.title,
    originalLanguage: saga.language,
    language: saga.language,
    releaseFormat: format,
    state: volume.date && lastDayOf(volume.date) < today ? 'available' : 'announced',
    watched: true,
    found,
    series: {
      seriesId: seriesIdOf(saga.seriesId, saga.language),
      name: saga.name,
      volume: volume.number,
    },
  }
}

/** The release a saga's volume is kept under. */
export const volumeReleaseKeyOf = (volume: ShownVolume): string =>
  releaseKeyOf(
    volume.title,
    volume.saga.author,
    formatOf(volume.saga.seriesId),
    volume.saga.language,
  )

/** The book a saga's volume's release is of. */
export const volumeIdentityOf = (volume: ShownVolume): ReleaseIdentity => ({
  key: volumeReleaseKeyOf(volume),
  title: volume.title,
  ...(volume.saga.author ? { author: volume.saga.author } : {}),
  originalLanguage: volume.saga.language,
  series: { name: volume.saga.name, volume: volume.number },
  format: formatOf(volume.saga.seriesId),
  language: volume.saga.language,
})

/** The numbers of the volumes out that the reader does not hold, in order, by
 *  the same rule the Series tab's strip draws them missing: what Découvrir says
 *  can be added. Nothing before the saga was ever looked up. */
export const missingVolumesOf = (
  books: readonly Pick<Book, 'series'>[],
  watch: SagaWatch | undefined,
  catalogue: Series | undefined,
  today: string,
): VolumeNumber[] => {
  if (!watch) return []
  const held = heldNumbersOf(books)
  return candidatesOf(watch, catalogue, today)
    .filter(({ volume, upcoming }) => !upcoming && !held.has(volume.number))
    .map(({ volume }) => volume.number)
    .sort((left, right) => left - right)
}

/** Whether a volume can be had now: a recording once Audible's own catalogue
 *  confirmed it, a printed book once it has an ISBN Amazon did not turn
 *  down. */
const isAvailable = (
  volume: Pick<FoundVolume, 'asin' | 'isbn13'>,
  format: ReleaseFormat,
): boolean => (format === 'audiobook' ? volume.asin !== undefined : volume.isbn13 !== undefined)

/** The volumes the saga brought out in the last month that the reader does not
 *  hold and can have now, the newest first: out on a known day — a month
 *  alone does not say it was this fortnight — as the same shared watch the next
 *  volume is read off dates it. A volume announced moves here on its day,
 *  with no new look on the web, and stays that day even held already or not
 *  yet in a store: the home screen always says what comes out today. */
export const recentReleasesOf = (
  books: readonly Pick<Book, 'series'>[],
  watch: SagaWatch | undefined,
  catalogue: Series | undefined,
  today: string,
): ShownVolume[] => {
  if (!watch) return []
  const held = heldNumbersOf(books)
  const since = dayMinus(today, RECENT_DAYS)
  const format = formatOf(watch.seriesId)
  return candidatesOf(watch, catalogue, today)
    .map(({ volume }) => volume)
    .filter(
      (volume) =>
        volume.date === today ||
        (volume.date?.length === 10 &&
          volume.date < today &&
          volume.date > since &&
          !held.has(volume.number) &&
          isAvailable(volume, format)),
    )
    .sort(
      (left, right) =>
        (right.date as string).localeCompare(left.date as string) || right.number - left.number,
    )
    .map((volume) => shownVolumeOf(watch, volume))
}

/** The volumes of a saga out since the start of the year, held or not: out on
 *  a known day, or in a month that is over. A year alone does not say it. */
export const yearVolumesOf = (
  watch: SagaWatch,
  catalogue: Series | undefined,
  today: string,
): FoundVolume[] =>
  candidatesOf(watch, catalogue, today)
    .map(({ volume }) => volume)
    .filter(
      ({ date }) =>
        date !== undefined &&
        date.length >= 7 &&
        date.startsWith(today.slice(0, 4)) &&
        !isUpcoming(date, today),
    )

/** The tab: every row — a saga, or an author — with something announced for
 *  a known date, the soonest first, then every row with nothing announced but
 *  something just out, the newest first. */
export const inDiscoveryOrder = <
  Row extends { next?: { date?: ReleaseDate }; recent: readonly { date?: ReleaseDate }[] },
>(
  rows: readonly Row[],
): Row[] => {
  const announced = rows
    .filter((row) => row.next?.date)
    .sort((left, right) =>
      lastDayOf(left.next?.date as ReleaseDate).localeCompare(
        lastDayOf(right.next?.date as ReleaseDate),
      ),
    )
  const justOut = rows
    .filter((row) => !row.next?.date && row.recent.length > 0)
    .sort((left, right) =>
      (right.recent[0].date as string).localeCompare(left.recent[0].date as string),
    )
  return [...announced, ...justOut]
}

/** The saga rows of each author: an author's news carries the volumes
 *  announced or just out of the sagas of theirs the Books shelf lists. Who
 *  wrote a saga is read off the reader's own volumes — a saga of two authors
 *  is on both — else off the saga itself. In the rows' order. */
export const sagasByAuthorOf = <
  Row extends { series: Pick<FollowedSeries, 'author'> & { books: Pick<Book, 'authors'>[] } },
>(
  rows: readonly Row[],
): Map<AuthorKey, Row[]> => {
  const byAuthor = new Map<AuthorKey, Row[]>()
  for (const row of rows) {
    const names = row.series.books.flatMap((book) => book.authors)
    const keys = new Set(
      (names.length > 0 ? names : row.series.author ? [row.series.author] : []).map(authorKeyOf),
    )
    for (const key of keys) byAuthor.set(key, [...(byAuthor.get(key) ?? []), row])
  }
  return byAuthor
}

/** How far back an author's works count as news, and are asked for: an author
 *  publishes a few times a year, so a week would leave the shelf empty on its
 *  first look and most weeks after. */
export const AUTHOR_RECENT_DAYS = 90

/** What an author has for the reader in one format: the soonest work
 *  announced, to the day, the month or the year, and the works out in the
 *  last three months, the newest first — dated to the day or to a month over,
 *  and a recording Audible never confirmed too, offered without its link. Left
 *  out, a work the reader holds in that format or that is drawn elsewhere —
 *  an edition they await, a volume of a saga they hold, which the web may file
 *  under another saga name — matched on the folded title, and a volume of a
 *  saga they hold anything of, which the Séries shelf already watches or which
 *  they set aside. A new saga's first volume is the author's news. */
export const authorReleasesOf = (
  held: readonly Pick<Book, 'title' | 'format'>[],
  sagaNames: ReadonlySet<string>,
  watch: AuthorWatch | undefined,
  today: string,
  shownTitles: ReadonlySet<string> = new Set(),
): { next?: FoundWork; recent: FoundWork[] } => {
  if (!watch) return { recent: [] }
  const titles = new Set([
    ...held
      .filter((book) => releaseFormatOf(book.format) === watch.format)
      .map((book) => slugify(book.title)),
    ...shownTitles,
  ])
  const since = dayMinus(today, AUTHOR_RECENT_DAYS)
  const news = watch.works.filter(
    (work) =>
      !titles.has(slugify(work.title)) &&
      !(work.seriesName && sagaNames.has(slugify(work.seriesName))),
  )
  const next = news
    .filter((work) => isUpcoming(work.date, today))
    .sort((left, right) =>
      lastDayOf(left.date as ReleaseDate).localeCompare(lastDayOf(right.date as ReleaseDate)),
    )[0]
  // A month over is out as surely as a day past; a year alone says nothing of
  // the last three months, and one not over is still coming.
  const recent = news
    .filter(
      (work) =>
        work.date !== undefined &&
        work.date.length >= 7 &&
        !isUpcoming(work.date, today) &&
        lastDayOf(work.date) > since,
    )
    .sort((left, right) =>
      lastDayOf(right.date as ReleaseDate).localeCompare(lastDayOf(left.date as ReleaseDate)),
    )
  return next ? { next, recent } : { recent }
}

// MARK: - Alerts

export type DueAlert = { key: string; watch: SagaWatch; volume: FoundVolume }

/** The volumes whose alert is due for a reader: out on a known day, today or
 *  in the last two weeks, of a saga they still follow, not pushed yet. */
export const dueAlertsOf = (
  reader: DiscoveryReader,
  watches: ReadonlyMap<string, SagaWatch>,
  today: string,
): DueAlert[] => {
  const since = dayMinus(today, ALERT_GRACE_DAYS)
  const notified = new Set(reader.notified)
  return reader.sagas.flatMap((saga) => {
    const watch = watches.get(watchKeyOf(saga))
    if (!watch) return []
    return watch.volumes.flatMap((volume) => {
      const key = `${watch.key}--${volume.number}`
      const date = volume.date
      return date && date.length === 10 && date <= today && date >= since && !notified.has(key)
        ? [{ key, watch, volume }]
        : []
    })
  })
}

/** The alert for one volume, in the reader's language. Worded for the day it
 *  goes out, which may be a little after the volume did. */
export const alertOf = (
  { watch, volume }: DueAlert,
  language: Language,
): { title: string; body: string } => {
  const audio = formatOf(watch.seriesId) === 'audiobook'
  if (language === 'fr')
    return {
      title: 'Nouveau tome',
      body: `« ${volume.title} », tome ${volume.number} de ${watch.name}, est sorti${audio ? ' en livre audio' : ''}.`,
    }
  return {
    title: 'New volume',
    body: `"${volume.title}", book ${volume.number} of ${watch.name}, is out${audio ? ' as an audiobook' : ''}.`,
  }
}

/** What tells a work the reader cares for from one already named elsewhere:
 *  the sagas they hold anything of — whose volumes the saga alerts and the
 *  Séries shelf watch, or which they set aside — the titles they hold in each
 *  format, and the editions they await, alerted on their own. Folded names
 *  and titles throughout. */
export type WorkContext = {
  sagaNames: ReadonlySet<string>
  heldTitles: Readonly<Record<ReleaseFormat, ReadonlySet<string>>>
  awaitedTitles: ReadonlySet<string>
}

export const NO_WORK_CONTEXT: WorkContext = {
  sagaNames: new Set(),
  heldTitles: { book: new Set(), audiobook: new Set() },
  awaitedTitles: new Set(),
}

/** A work out or announced outside the sagas: by an author the reader holds,
 *  or read by a narrator they follow. */
export type WorkRelease = {
  /** `{watchKey}--{folded title}`: named once. */
  key: string
  work: FoundWork
  format: ReleaseFormat
} & ({ by: 'author'; author: AuthorName } | { by: 'narrator'; narrator: NarratorName })

/** Every work the reader's authors and narrators have, each once — the
 *  author's watch first, so a recording found by both is the author's — left
 *  out a volume of a saga they hold and an edition they await, named by their
 *  own alerts. */
const worksOf = (
  reader: DiscoveryReader,
  authorWatches: ReadonlyMap<string, AuthorWatch>,
  narratorWatches: ReadonlyMap<string, NarratorWatch>,
  context: WorkContext,
): WorkRelease[] => {
  const seen = new Set<string>()
  const fresh = (work: FoundWork, format: ReleaseFormat) => {
    const title = `${format}--${slugify(work.title)}`
    if (seen.has(title)) return false
    if (work.seriesName && context.sagaNames.has(slugify(work.seriesName))) return false
    if (context.awaitedTitles.has(slugify(work.title))) return false
    seen.add(title)
    return true
  }
  const byAuthors = (reader.authors ?? []).flatMap((author): WorkRelease[] => {
    const watch = authorWatches.get(authorWatchKeyOf(author))
    if (!watch) return []
    return watch.works
      .filter((work) => fresh(work, watch.format))
      .map((work) => ({
        key: `${watch.key}--${slugify(work.title)}`,
        work,
        format: watch.format,
        by: 'author' as const,
        author: watch.name,
      }))
  })
  const byNarrators = (reader.narrators ?? []).flatMap((narrator): WorkRelease[] => {
    const watch = narratorWatches.get(narratorWatchKeyOf(narrator))
    if (!watch) return []
    return watch.works
      .filter((work) => fresh(work, 'audiobook'))
      .map((work) => ({
        key: `${watch.key}--${slugify(work.title)}`,
        work,
        format: 'audiobook' as const,
        by: 'narrator' as const,
        narrator: watch.name,
      }))
  })
  return [...byAuthors, ...byNarrators]
}

/** The works whose alert is due for a reader: out on a known day, today or in
 *  the last two weeks, by an author they hold or read by a narrator they
 *  follow, not pushed yet. A work they already hold is still news the day it
 *  comes out: a pre-order lands on the shelf that morning. */
export const dueWorkAlertsOf = (
  reader: DiscoveryReader,
  authorWatches: ReadonlyMap<string, AuthorWatch>,
  narratorWatches: ReadonlyMap<string, NarratorWatch>,
  context: WorkContext,
  today: string,
): WorkRelease[] => {
  const since = dayMinus(today, ALERT_GRACE_DAYS)
  const notified = new Set(reader.notified)
  return worksOf(reader, authorWatches, narratorWatches, context).filter(
    ({ key, work: { date } }) =>
      date !== undefined &&
      date.length === 10 &&
      date <= today &&
      date >= since &&
      !notified.has(key),
  )
}

/** The alert for a work out, in the reader's language. */
export const workAlertOf = (
  release: WorkRelease,
  language: Language,
): { title: string; body: string } => {
  const audio = release.format === 'audiobook'
  const { title } = release.work
  if (language === 'fr') {
    const by = release.by === 'author' ? ` de ${release.author}` : `, lu par ${release.narrator},`
    return {
      title: 'Nouvelle sortie',
      body: `« ${title} »${by} est sorti${audio ? ' en livre audio' : ''}.`,
    }
  }
  const by = release.by === 'author' ? ` by ${release.author}` : `, read by ${release.narrator},`
  return { title: 'Out now', body: `"${title}"${by} is out${audio ? ' as an audiobook' : ''}.` }
}

// MARK: - The weekly digest

/** How many volumes the digest names before it counts the rest. */
const DIGEST_NAMED = 4

/** One release named in the weekly digest: a volume of a saga the reader
 *  follows, a work by an author they hold or read by a narrator they follow,
 *  or an edition they await. */
export type Announcement = { key: string; date: ReleaseDate } & (
  | { kind: 'volume'; watch: SagaWatch; volume: FoundVolume }
  | { kind: 'work'; release: WorkRelease }
  | { kind: 'edition'; title: BookTitle; author?: AuthorName }
)

export type VolumeAnnouncement = Extract<Announcement, { kind: 'volume' }>

/** The volumes to name in a reader's weekly digest: announced for a known
 *  date — a day, a month or a year — by the rule Découvrir lists them by, of a
 *  saga they follow, not held, and never named in a digest before. The
 *  soonest first. */
export const newAnnouncementsOf = (
  followed: readonly FollowedSeries[],
  watches: ReadonlyMap<string, SagaWatch>,
  announced: ReadonlySet<string>,
  today: string,
): VolumeAnnouncement[] =>
  followed
    .flatMap((series): VolumeAnnouncement[] => {
      if (!isDiscoverable(series)) return []
      const watch = watches.get(watchKeyOf({ seriesId: series.saga, language: series.language }))
      if (!watch) return []
      const held = heldNumbersOf(series.books)
      return candidatesOf(watch, series.catalogue, today).flatMap(({ volume, upcoming }) => {
        const key = `${watch.key}--${volume.number}`
        return upcoming && volume.date && !held.has(volume.number) && !announced.has(key)
          ? [{ key, date: volume.date, kind: 'volume' as const, watch, volume }]
          : []
      })
    })
    .sort(
      (left, right) =>
        lastDayOf(left.date).localeCompare(lastDayOf(right.date)) ||
        left.volume.number - right.volume.number,
    )

const MONTHS: Record<Language, readonly string[]> = {
  fr: [
    'janvier',
    'février',
    'mars',
    'avril',
    'mai',
    'juin',
    'juillet',
    'août',
    'septembre',
    'octobre',
    'novembre',
    'décembre',
  ],
  en: [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
}

/** When a volume comes out, as precisely as it was announced, the year left
 *  out when it is this one: "le 8 octobre", "en novembre", "en 2027". */
const whenOf = (date: ReleaseDate, language: Language, today: string): string => {
  const [year, month, day] = date.split('-')
  const thisYear = year === today.slice(0, 4)
  const monthName = month ? MONTHS[language][Number(month) - 1] : undefined
  if (language === 'fr') {
    const suffix = thisYear ? '' : ` ${year}`
    if (day) return `le ${Number(day) === 1 ? '1er' : Number(day)} ${monthName}${suffix}`
    return monthName ? `en ${monthName}${suffix}` : `en ${year}`
  }
  const suffix = thisYear ? '' : `, ${year}`
  if (day) return `on ${monthName} ${Number(day)}${suffix}`
  return monthName ? `in ${monthName}${thisYear ? '' : ` ${year}`}` : `in ${year}`
}

/** The works newly announced for the weekly digest: dated — a day, a month
 *  or a year — and still to come, by an author the reader holds or read by a
 *  narrator they follow, not held in that format, never named before. */
export const newWorkAnnouncementsOf = (
  reader: DiscoveryReader,
  authorWatches: ReadonlyMap<string, AuthorWatch>,
  narratorWatches: ReadonlyMap<string, NarratorWatch>,
  context: WorkContext,
  announced: ReadonlySet<string>,
  today: string,
): Announcement[] =>
  worksOf(reader, authorWatches, narratorWatches, context).flatMap((release): Announcement[] => {
    const { date, title } = release.work
    if (!date || !isUpcoming(date, today) || announced.has(release.key)) return []
    if (context.heldTitles[release.format].has(slugify(title))) return []
    return [{ key: release.key, date, kind: 'work', release }]
  })

/** The digest's order: the soonest first, a month or a year counted from its
 *  last day, as Découvrir lists them. */
export const inAnnouncementOrder = (announcements: readonly Announcement[]): Announcement[] =>
  [...announcements].sort((left, right) =>
    lastDayOf(left.date).localeCompare(lastDayOf(right.date)),
  )

/** One digest line, without its date. */
const announcedOf = (announcement: Announcement, language: Language): string => {
  const fr = language === 'fr'
  switch (announcement.kind) {
    case 'volume':
      return `${announcement.watch.name}, ${fr ? 'tome' : 'book'} ${announcement.volume.number}`
    case 'edition':
      return announcement.author
        ? `${announcement.title}, ${announcement.author}`
        : announcement.title
    case 'work': {
      const { release } = announcement
      if (release.by === 'author') return `${release.work.title}, ${release.author}`
      return `${release.work.title}, ${fr ? 'lu par' : 'read by'} ${release.narrator}`
    }
  }
}

/** The weekly digest: one notification naming the releases newly announced,
 *  one per line, in the order given, and counting the ones past the fourth. */
export const digestOf = (
  announcements: readonly Announcement[],
  language: Language,
  today: string,
): { title: string; body: string } => {
  const named = announcements
    .slice(0, DIGEST_NAMED)
    .map(
      (announcement) =>
        `${announcedOf(announcement, language)}, ${whenOf(announcement.date, language, today)}`,
    )
  const rest = announcements.length - named.length
  if (rest > 0)
    named.push(language === 'fr' ? `et ${rest} autre${rest > 1 ? 's' : ''}` : `and ${rest} more`)
  return {
    title: language === 'fr' ? 'Prochaines sorties' : 'Coming soon',
    body: named.join('\n'),
  }
}

// MARK: - A fresh look

/** What a fresh search found, laid over the last one: a volume found again
 *  takes what was found of it now, keeping the cover and the confirmed ASIN
 *  the new answer lacks; a volume missed this time stays — a search that misses
 *  a volume does not unmake it — and one edition listed under two numbers is
 *  kept under the first. */
export const mergedVolumes = (
  previous: readonly FoundVolume[],
  found: readonly FoundVolume[],
): FoundVolume[] => {
  const merged = new Map(previous.map((volume) => [volume.number, volume]))
  for (const volume of found) {
    const known = merged.get(volume.number)
    merged.set(volume.number, {
      ...volume,
      ...(volume.coverUrl || !known?.coverUrl ? {} : { coverUrl: known.coverUrl }),
      ...(volume.asin || !known?.asin ? {} : { asin: known.asin }),
    })
  }
  return withoutRepeatedEditions([...merged.values()])
}

/** How long a work out stays on an author's watch: past a year it is no
 *  longer news, and the watch must not grow with every look. */
const KEPT_DAYS = 365

/** What a fresh search of an author found, laid over the last one, as
 *  `mergedVolumes` does for a saga but matched on the folded title: a work
 *  found again takes what was found of it now, keeping the cover and the
 *  confirmed ASIN the new answer lacks; a work missed this time stays while it
 *  is less than a year old. */
export const mergedWorks = (
  previous: readonly FoundWork[],
  found: readonly FoundWork[],
  today: string,
): FoundWork[] => {
  const since = dayMinus(today, KEPT_DAYS)
  const merged = new Map(
    previous
      .filter((work) => work.date !== undefined && lastDayOf(work.date) > since)
      .map((work) => [slugify(work.title), work]),
  )
  for (const work of found) {
    const known = merged.get(slugify(work.title))
    merged.set(slugify(work.title), {
      ...work,
      ...(work.coverUrl || !known?.coverUrl ? {} : { coverUrl: known.coverUrl }),
      ...(work.asin || !known?.asin ? {} : { asin: known.asin }),
    })
  }
  return [...merged.values()].sort((left, right) =>
    (left.date ?? '').localeCompare(right.date ?? ''),
  )
}

/** A saga heard as Audible lists it: every recording Audible sells or has on
 *  preorder, with Audible's own day — a recording is out when Audible sells
 *  it, not when the book or another language's recording came out. What the
 *  web found beyond Audible's list is kept only while it is announced: nothing
 *  Audible does not sell counts as out. */
export const onAudible = (
  listed: readonly FoundVolume[],
  found: readonly FoundVolume[],
  today: string,
): FoundVolume[] => {
  const numbers = new Set(listed.map((volume) => volume.number))
  const announced = found.filter(
    (volume) => !numbers.has(volume.number) && isUpcoming(volume.date, today),
  )
  return [...listed, ...announced].sort((left, right) => left.number - right.number)
}

/** What an announced volume's page is built from, before anything is
 *  described: the title and author the watch found, the recording's own when
 *  Audible sells it, in the saga's format and the edition's language. */
export const announcedEditionOf = (
  watch: SagaWatch,
  volume: FoundVolume,
  recording: AudibleRecording | undefined,
): ScanResult => ({
  recognized: true,
  title: recording?.title ?? volume.title,
  authors: recording?.authors.length ? recording.authors : watch.author ? [watch.author] : [],
  format: formatOf(watch.seriesId),
  publisher: recording?.publisher,
  language: watch.language,
  // Named, so the lookup describes this volume and not another titled the same.
  series: { saga: watch.seriesId, name: watch.name, volume: volume.number, kind: 'main' },
  subgenres: [],
})

/** An announced volume's page: what the model described, over what the watch
 *  and Audible already knew. Audible's facts about its own recording — cover,
 *  narrators, running time, publisher — win over the model's; the model's
 *  summary wins over Audible's blurb, which is marketing copy. The volume stays
 *  where the watch found it, in its saga and edition, whatever the model says. */
export const announcedPreviewOf = (
  watch: SagaWatch,
  volume: FoundVolume,
  recording: AudibleRecording | undefined,
  described: ScanResult,
): AnnouncedVolumePreview => {
  const seen = announcedEditionOf(watch, volume, recording)
  const heard = seen.format === 'audiobook'
  return {
    book: {
      ...described,
      recognized: true,
      title: seen.title,
      authors: seen.authors.length > 0 ? seen.authors : described.authors,
      format: seen.format,
      publisher: recording?.publisher ?? described.publisher,
      synopsis: described.synopsis ?? recording?.synopsis,
      language: watch.language,
      // A recording has no pages, and the ISBN the model finds is the print's.
      pageCount: heard ? undefined : described.pageCount,
      isbn13: heard ? undefined : (volume.isbn13 ?? described.isbn13),
      coverUrl: recording?.coverUrl ?? volume.coverUrl ?? described.coverUrl,
      series: { saga: watch.seriesId, name: watch.name, volume: volume.number, kind: 'main' },
    },
    narrators: recording?.narrators ?? [],
    durationMinutes: recording?.durationMinutes,
    releaseDate: volume.date,
    asin: volume.asin,
  }
}

/** What the model is told of a book Découvrir shows: what the app already
 *  knows, named so it describes this book and not another titled the same. */
export const releaseEditionOf = (seed: ReleaseSeed): ScanResult => ({
  recognized: true,
  title: seed.title,
  authors: seed.authors,
  format: seed.format,
  ...(seed.language ? { language: seed.language } : {}),
  ...(seed.series ? { series: seed.series } : {}),
  subgenres: [],
})

/** A shown book's page: what the model described, over what the app and
 *  Audible already knew. The book stays the one the app showed — its title,
 *  format, edition, saga and cover — whatever the model says. Audible's facts
 *  about its own recording win over the model's; the model's summary wins over
 *  Audible's blurb, which is marketing copy. */
export const releaseDescriptionOf = (
  seed: ReleaseSeed,
  described: ScanResult,
  recording: AudibleRecording | undefined,
): ReleaseDescription => {
  const heard = seed.format === 'audiobook'
  const series = seed.series ?? described.series
  const language = seed.language ?? described.language
  const isbn13 = heard ? undefined : (seed.isbn13 ?? described.isbn13)
  const coverUrl = seed.coverUrl ?? recording?.coverUrl ?? described.coverUrl
  const publisher = recording?.publisher ?? described.publisher
  const synopsis = described.synopsis ?? recording?.synopsis
  const pageCount = heard ? undefined : described.pageCount
  return {
    book: {
      ...described,
      recognized: true,
      title: seed.title,
      authors: seed.authors.length > 0 ? seed.authors : described.authors,
      format: seed.format,
      publisher,
      synopsis,
      language,
      pageCount,
      isbn13,
      coverUrl,
      series,
    },
    narrators: recording?.narrators ?? [],
    ...(recording?.durationMinutes ? { durationMinutes: recording.durationMinutes } : {}),
  }
}

/** How long after the reader last opened the tab the hourly pass still
 *  rewrites their projection: past that they have left the tab, and their next
 *  opening works it out. Counted from the opening, never from the pass's own
 *  rewrite, or a projection once rewritten would be rewritten every day. */
export const PROJECTION_KEPT_FRESH_MS = 14 * 86_400_000

/** A projection still says what the tab would: worked out today, in the app's
 *  language, and after the last change to anything it is drawn from. */
export const isProjectionFresh = (
  projection: DiscoveryProjectionState,
  change: DiscoveryLibraryChange | undefined,
  language: Language,
  today: string,
) =>
  projection.day === today &&
  projection.language === language &&
  // A change stamped in the very millisecond the work started is taken as read
  // by it: the stamp is written once the change is committed.
  (change === undefined || projection.builtAt.getTime() >= change.changedAt.getTime())

/** When the reader last opened the tab: the build stands for it on a
 *  projection stored before the openings were. */
export const projectionOpenedAt = (projection: DiscoveryProjectionState) =>
  projection.openedAt ?? projection.builtAt

/** The projections the hourly pass rewrites: the stale ones of readers who
 *  opened the tab lately. */
export const projectionsToRefreshOf = (
  states: readonly DiscoveryProjectionState[],
  changes: ReadonlyMap<UserId, DiscoveryLibraryChange>,
  now: Date,
) =>
  states.filter(
    (state) =>
      now.getTime() - projectionOpenedAt(state).getTime() < PROJECTION_KEPT_FRESH_MS &&
      !isProjectionFresh(state, changes.get(state.userId), state.language, todayOf(now)),
  )

/** The readers who follow a saga or an author among the watches looked up:
 *  their tab changed with them. */
export const readersFollowingOf = (
  readers: readonly DiscoveryReader[],
  sagaKeys: ReadonlySet<string>,
  authorKeys: ReadonlySet<string>,
): UserId[] =>
  readers
    .filter(
      (reader) =>
        reader.sagas.some((saga) => sagaKeys.has(watchKeyOf(saga))) ||
        (reader.authors ?? []).some((author) => authorKeys.has(authorWatchKeyOf(author))),
    )
    .map((reader) => reader.userId)
