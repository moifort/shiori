import { authorKeyOf } from '~/domain/author/primitives'
import type { AuthorKey } from '~/domain/author/types'
import { AwaitedEditionId } from '~/domain/awaited-edition/primitives'
import type {
  AwaitedEdition,
  AwaitedEditionView,
  AwaitedSource,
  AwaitedState,
  EditionPassEntry,
  EditionPassState,
  EditionWatch,
  FoundEdition,
} from '~/domain/awaited-edition/types'
import { isbn10Of, shelfKeyOf } from '~/domain/book/business-rules'
import type { Book, BookFormat, BookLanguage } from '~/domain/book/types'
import { lastDayOf, releaseFormatOf } from '~/domain/discovery/business-rules'
import type { ReleaseFormat } from '~/domain/discovery/types'
import { monthOf, renewsOn } from '~/domain/quota/business-rules'
import { releaseKeyOf } from '~/domain/release/business-rules'
import type {
  Release,
  ReleaseIdentity,
  ReleaseShown,
  TranslatedEdition,
} from '~/domain/release/types'
import { AMAZON_STORES } from '~/domain/shared/amazon-stores'
import type { Language } from '~/domain/shared/language'
import type { BookTitle, UserId } from '~/domain/shared/types'
import { slugify } from '~/utils/slug'

/** How often the web is searched again for an edition awaited and not yet out
 *  or confirmed: every two weeks, as the saga watch did until 2026-10-20. */
const EDITION_WATCH_EVERY_MS = 14 * 86_400_000

/** How many editions one reader may await: each one is a grounded call every
 *  two weeks. */
export const MAX_AWAITED = 100

/** How late an alert may still go out for an edition the morning pass missed:
 *  one already out when its two-weekly look finds it, a week of margin on top. */
const ALERT_GRACE_DAYS = 21

export const editionWatchKeyOf = (
  source: Pick<AwaitedSource, 'title' | 'authors'>,
  format: ReleaseFormat,
  language: BookLanguage,
): string => releaseKeyOf(source.title, source.authors[0], format, language)

export const awaitedIdOf = (userId: UserId, watchKey: string) =>
  AwaitedEditionId(`${userId}--${watchKey}`)

/** The formats a book's edition in the app's language may be awaited in. A
 *  book in another language may be awaited translated, and recorded; a printed
 *  book in the app's language only recorded — a book that names no language is
 *  taken to be in it, as everywhere else. Whether a store sells it already does
 *  not matter: one out when it is awaited is shown out, with its link. */
export const awaitableFormatsOf = (
  book: { language?: BookLanguage; format: BookFormat },
  appLanguage: Language,
): ReleaseFormat[] => {
  if ((book.language ?? appLanguage) !== appLanguage) return ['book', 'audiobook']
  return book.format === 'audiobook' ? [] : ['audiobook']
}

/** The formats a book may be wished for in from its "+ Ajouter": the book
 *  always, as before; its recording once the release watch found it in the
 *  app's language, out or still to come — a recording nobody announced is
 *  awaited, not wished for. Reads only what the watch stored. */
export const wishableFormatsOf = (recording: FoundEdition | undefined): ReleaseFormat[] =>
  recording ? ['book', 'audiobook'] : ['book']

/** The formats a book not held may be wished for in, whatever brought it — a
 *  scan, a friend's recommendation: a recording in the app's language is its
 *  own proof that the recording exists; otherwise `wishableFormatsOf` what the
 *  release watch found of it. */
export const wishableFormatsOfBook = (
  book: { language?: BookLanguage; format: BookFormat },
  appLanguage: Language,
  recording: FoundEdition | undefined,
): ReleaseFormat[] =>
  book.format === 'audiobook' && (book.language ?? appLanguage) === appLanguage
    ? ['book', 'audiobook']
    : wishableFormatsOf(recording)

/** Where an edition stands on a day: out once its date is past, announced
 *  before, or with no date. A recording past its date is out even when
 *  Audible's catalogue did not confirm its ASIN: that catalogue misses French
 *  recordings that exist, and a date gone by drawn as still to come is worse
 *  than a link that searches the store. What only a confirmed recording earns
 *  is the alert — see `isConfirmed`. */
export const stateOf = (
  found: FoundEdition | undefined,
  _format: ReleaseFormat,
  today: string,
): AwaitedState => {
  if (!found) return 'unannounced'
  if (!found.date) return 'announced'
  const out = found.date.length === 10 ? found.date <= today : lastDayOf(found.date) < today
  return out ? 'available' : 'announced'
}

/** Whether a store confirmed the edition: always for print, whose date Amazon
 *  gives; for a recording, once Audible's catalogue answered for its ASIN. An
 *  edition out but not confirmed is still looked up, and never alerted. */
export const isConfirmed = (found: FoundEdition | undefined, format: ReleaseFormat): boolean =>
  format !== 'audiobook' || found?.asin !== undefined

/** Whether a recording is out on its date but Audible never confirmed it:
 *  the web named no ASIN, or one Audible does not know. Nothing a web search
 *  says of it can change where it stands; only Audible's catalogue can bring
 *  its ASIN, and its alert with it. */
export const isOutUnconfirmed = (
  watch: Pick<EditionWatch, 'found' | 'format'>,
  today: string,
): boolean =>
  watch.format === 'audiobook' &&
  stateOf(watch.found, watch.format, today) === 'available' &&
  !isConfirmed(watch.found, watch.format)

/** The titles a recording is sought under in Audible's catalogue when the web
 *  brought no ASIN for it: the edition the web found, the translation the
 *  free catalogue lists, the book's own title when it is in the language
 *  awaited — each once. A translation is left out for a saga's volume: one
 *  volume is often split into two in translation, and the catalogue then
 *  names a neighbour (Fool's Fate listed as « Le dragon des glaces », the
 *  volume before it). */
export const audibleTitlesOf = (
  watch: Pick<EditionWatch, 'title' | 'originalLanguage' | 'language' | 'series'>,
  found: Pick<FoundEdition, 'title'> | undefined,
  translated: Pick<TranslatedEdition, 'title'> | undefined,
): BookTitle[] => {
  const titles = [
    found?.title,
    watch.series ? undefined : translated?.title,
    watch.originalLanguage === watch.language ? watch.title : undefined,
  ].filter((title): title is BookTitle => title !== undefined)
  const seen = new Set<string>()
  return titles.filter((title) => {
    const key = slugify(title)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** An awaited edition as it stands, read off its release: where the web
 *  found it, and what its page described. A release only described was never
 *  looked for: not watched. */
export const viewOf = (
  awaited: AwaitedEdition,
  release: Release | undefined,
  today: string,
): AwaitedEditionView => {
  const found = release?.checkedAt ? release.found : undefined
  const state = stateOf(found, awaited.format, today)
  const seenAt = seenAtOf(found, release?.checkedAt ? release.foundAt : undefined, state)
  const availableSince = availableSinceOf(state, awaited, seenAt)
  return {
    ...awaited,
    state,
    ...(found ? { found } : {}),
    watched: release?.checkedAt !== undefined,
    ...(seenAt ? { seenAt } : {}),
    ...(availableSince ? { availableSince } : {}),
  }
}

/** When an edition out became one the reader could have: the latest of the day
 *  they awaited it, the last time something new was seen of it — its day of
 *  release — and the alert that told them. An edition already out when it was
 *  awaited is theirs from that day; one that came out while awaited, from its
 *  release or the alert that followed it. Nothing for one not out. */
export const availableSinceOf = (
  state: AwaitedState,
  awaited: Pick<AwaitedEdition, 'awaitedAt' | 'notifiedAt'>,
  seenAt: Date | undefined,
): Date | undefined => {
  if (state !== 'available') return undefined
  return [awaited.awaitedAt, seenAt, awaited.notifiedAt]
    .filter((moment): moment is Date => moment !== undefined)
    .reduce((latest, moment) => (moment > latest ? moment : latest))
}

/** When a look last found something new of an edition: now when it is found
 *  for the first time or its date is given or moved, else the moment the
 *  look before kept. A cover or an ISBN found later is nothing new to a
 *  reader. */
export const foundAtOf = (
  previous: Pick<Release, 'found' | 'foundAt'> | undefined,
  found: FoundEdition | undefined,
  now: Date,
): Date | undefined => {
  if (!found) return previous?.foundAt
  if (!previous?.found || previous.found.date !== found.date) return now
  return previous.foundAt
}

/** The last time something new was seen of an edition: the look that found
 *  it or its date, or, once out, its day of release when that is later. A
 *  release dated to the month or the year has no day to stand on. */
export const seenAtOf = (
  found: FoundEdition | undefined,
  foundAt: Date | undefined,
  state: AwaitedState,
): Date | undefined => {
  if (!found) return undefined
  const released =
    state === 'available' && found.date?.length === 10
      ? new Date(`${found.date}T00:00:00Z`)
      : undefined
  if (!released) return foundAt
  if (!foundAt) return released
  return released > foundAt ? released : foundAt
}

/** What the server knows of an awaited edition before its description: the
 *  original while nobody announced it, the edition once found. It is drawn in
 *  the language awaited whatever it stands at: a recording awaited in French
 *  never reads as the English original whose cover stands in for it. */
export const releaseShownOf = (view: AwaitedEditionView): ReleaseShown => {
  const { source } = view
  const unannounced = view.state === 'unannounced'
  return {
    key: view.watchKey,
    seed: {
      title: unannounced ? source.title : (view.found?.title ?? source.title),
      authors: source.authors,
      format: view.format === 'audiobook' ? 'audiobook' : (source.drawnFormat ?? 'book'),
      ...(unannounced ? { language: source.language } : {}),
      ...(view.found?.date ? { releasedOn: view.found.date } : {}),
      ...(source.coverUrl ? { coverUrl: source.coverUrl } : {}),
      ...(source.genre ? { genre: source.genre } : {}),
    },
    originalTitle: source.title,
    originalLanguage: source.language,
    language: view.language,
    drawnLanguage: view.language,
    releaseFormat: view.format,
    state: view.state,
    watched: view.watched,
    ...(view.found ? { found: view.found } : {}),
    ...(source.coverPath && !source.coverUrl ? { coverPath: source.coverPath } : {}),
    ...(source.catalogueCoverUrl ? { fallbackCoverUrl: source.catalogueCoverUrl } : {}),
    ...(source.series ? { series: source.series } : {}),
  }
}

/** The book an awaited edition's release is of, as its watch names it. */
export const releaseIdentityOf = ({
  watchKey,
  source,
  format,
  language,
}: AwaitedEdition): ReleaseIdentity => ({
  key: watchKey,
  title: source.title,
  ...(source.authors[0] ? { author: source.authors[0] } : {}),
  originalLanguage: source.language,
  ...(source.series ? { series: source.series } : {}),
  format,
  language,
})

/** Whether the reader now holds the edition awaited: a book of its format, in
 *  its language, that is the recording or the printed edition found, or bears
 *  its title and author. The source copy itself never ends the wait, being in
 *  another language. */
export const isHeld = (
  awaited: Pick<AwaitedEdition, 'format' | 'language' | 'source'>,
  found: FoundEdition | undefined,
  books: readonly Pick<
    Book,
    'format' | 'language' | 'title' | 'authors' | 'audibleAsin' | 'isbn13'
  >[],
): boolean => {
  if (!found) return false
  const key = shelfKeyOf(found.title, awaited.source.authors[0])
  return books.some(
    (book) =>
      releaseFormatOf(book.format) === awaited.format &&
      book.language === awaited.language &&
      ((found.asin !== undefined && book.audibleAsin === found.asin) ||
        (found.isbn13 !== undefined && book.isbn13 === found.isbn13) ||
        shelfKeyOf(book.title, book.authors[0]) === key),
  )
}

/** The friend whose book an arriving one was awaited at, if any: an edition
 *  awaited from a friend's shelf that tells the same story — the book as the
 *  friend holds it, or the edition found of it, whose title a translation
 *  changes. Whatever the format: a recording awaited and then bought in print
 *  still came from that friend. */
export const friendAwaitedAt = (
  awaited: readonly AwaitedEdition[],
  releases: ReadonlyMap<string, Pick<Release, 'found' | 'checkedAt'>>,
  userId: UserId,
  book: Pick<Book, 'title' | 'authors' | 'audibleAsin' | 'isbn13'>,
): UserId | undefined => {
  const key = shelfKeyOf(book.title, book.authors[0])
  return awaited.find((edition) => {
    if (edition.source.ownerId === userId) return false
    const author = edition.source.authors[0]
    if (shelfKeyOf(edition.source.title, author) === key) return true
    const release = releases.get(edition.watchKey)
    const found = release?.checkedAt ? release.found : undefined
    return (
      found !== undefined &&
      ((found.asin !== undefined && book.audibleAsin === found.asin) ||
        (found.isbn13 !== undefined && book.isbn13 === found.isbn13) ||
        shelfKeyOf(found.title, author) === key)
    )
  })?.source.ownerId
}

/** Whether an edition held stops being awaited: once the library holds it,
 *  but never on the day it comes out — a recording pre-ordered reaches the
 *  library that very morning, and the home screen still says it is out
 *  today. */
export const isNoLongerAwaited = (
  view: Pick<AwaitedEditionView, 'format' | 'language' | 'source' | 'found'>,
  books: Parameters<typeof isHeld>[2],
  today: string,
): boolean => view.found?.date !== today && isHeld(view, view.found, books)

/** The watches the hourly pass looks up: the ones never looked up first, then
 *  the ones two weeks old, each once however many readers await it. An edition
 *  out and confirmed is not looked up again: there is nothing left to learn. A
 *  recording out that Audible never confirmed still is, for its ASIN. */
/** Until when the first search of an edition awaited now waits, once the
 *  reader's allowance is spent: the month the allowance renews. */
export const lookupDeferredUntilOf = (now: Date): Date => renewsOn(monthOf(now))

/** Whether an edition's first search still waits for the reader's allowance. */
export const isLookupDeferred = (
  edition: Pick<AwaitedEdition, 'lookupDeferredUntil'>,
  now: Date,
): boolean =>
  edition.lookupDeferredUntil !== undefined && now.getTime() < edition.lookupDeferredUntil.getTime()

export const dueWatchesOf = (
  awaited: readonly AwaitedEdition[],
  watches: ReadonlyMap<string, EditionWatch>,
  now: Date,
  today: string,
): AwaitedEdition[] => {
  const due = new Map<string, AwaitedEdition>()
  for (const edition of awaited) {
    if (due.has(edition.watchKey)) continue
    const watch = watches.get(edition.watchKey)
    if (!watch && isLookupDeferred(edition, now)) continue
    if (
      watch &&
      stateOf(watch.found, watch.format, today) === 'available' &&
      isConfirmed(watch.found, watch.format)
    )
      continue
    if (watch && now.getTime() - watch.checkedAt.getTime() < EDITION_WATCH_EVERY_MS) continue
    due.set(edition.watchKey, edition)
  }
  return [...due.values()].sort(
    (left, right) =>
      Number(watches.has(left.watchKey)) - Number(watches.has(right.watchKey)) ||
      (watches.get(left.watchKey)?.checkedAt.getTime() ?? 0) -
        (watches.get(right.watchKey)?.checkedAt.getTime() ?? 0),
  )
}

// MARK: - What the hourly pass reads

/** How long the pass trusts the state it left before reading every edition
 *  again: a day, so entries of editions no longer awaited do not pile up and a
 *  state gone wrong mends itself. */
export const PASS_REBUILT_EVERY_MS = 86_400_000

/** How far before the last pass an edition awaited since is looked for: the
 *  instances' clocks are a few milliseconds apart, this is minutes. */
export const PASS_CLOCK_MARGIN_MS = 10 * 60_000

/** Where a key stands for the next pass, from its watch as read now. */
export const passEntryOf = (
  key: string,
  watch: EditionWatch | undefined,
  today: string,
): EditionPassEntry => {
  if (!watch) return { key }
  if (
    stateOf(watch.found, watch.format, today) === 'available' &&
    isConfirmed(watch.found, watch.format)
  )
    return { key, done: true }
  return { key, dueFrom: new Date(watch.checkedAt.getTime() + EDITION_WATCH_EVERY_MS) }
}

/** Whether a pass leaves the next one what the last state already said: the
 *  same build, and every key with the same entry, in whatever order. Most
 *  hours nothing is looked up, and the state written back would be the pass's
 *  only write. Not saving it leaves its date behind, so the next pass reads
 *  the editions awaited since that older date: the same, at worst a few more. */
export const passStateUnchanged = (
  before: EditionPassState | undefined,
  after: EditionPassState,
): boolean => {
  if (!before || before.rebuiltAt.getTime() !== after.rebuiltAt.getTime()) return false
  if (before.entries.length !== after.entries.length) return false
  const entryOf = ({ dueFrom, done }: EditionPassEntry) =>
    `${dueFrom?.getTime() ?? ''}|${done ?? ''}`
  const known = new Map(before.entries.map((entry) => [entry.key, entryOf(entry)]))
  return (
    known.size === after.entries.length &&
    after.entries.every((entry) => known.get(entry.key) === entryOf(entry))
  )
}

/** The keys that may be due now: no watch at the last pass, or one whose two
 *  weeks are up, and every key an edition was awaited under since. A key
 *  `done`, or not due before a later moment, cannot have become due: its
 *  watch is only ever made younger. */
export const passCandidatesOf = (
  entries: readonly EditionPassEntry[],
  awaitedSince: readonly Pick<AwaitedEdition, 'watchKey'>[],
  now: Date,
): string[] => [
  ...new Set([
    ...entries
      .filter(
        (entry) => !entry.done && (!entry.dueFrom || entry.dueFrom.getTime() <= now.getTime()),
      )
      .map((entry) => entry.key),
    ...awaitedSince.map((awaited) => awaited.watchKey),
  ]),
]

/** Whether the alert for an edition out is due: never sent, confirmed by its
 *  store, and out on a known day in the last three weeks. An edition out
 *  earlier is passed over. */
export const alertIsDue = (view: AwaitedEditionView, today: string): boolean =>
  isInGrace(view, today) && isConfirmed(view.found, view.format)

/** Whether an edition out whose alert is not due today may still become due:
 *  a recording Audible has not confirmed yet, out on a known day inside the
 *  grace. Its two-weekly look may still bring the ASIN, so it is not marked
 *  notified; anything else out and not due never will be, and is. */
export const alertMayStillBeDue = (view: AwaitedEditionView, today: string): boolean =>
  isInGrace(view, today) && !isConfirmed(view.found, view.format)

const isInGrace = (view: AwaitedEditionView, today: string): boolean => {
  if (view.notifiedAt || view.state !== 'available') return false
  const date = view.found?.date
  return date !== undefined && date.length === 10 && date >= dayMinus(today, ALERT_GRACE_DAYS)
}

/** The alert for an edition out, in the reader's language. */
export const alertOf = (
  { format, found, source }: AwaitedEditionView,
  language: Language,
): { title: string; body: string } => {
  const title = found?.title ?? source.title
  const author = source.authors[0]
  const audio = format === 'audiobook'
  if (language === 'fr')
    return {
      title: audio ? 'Sorti en audio' : 'Sorti en français',
      body: `« ${title} »${author ? ` de ${author}` : ''} est sorti${audio ? ' en livre audio' : ''}.`,
    }
  return {
    title: audio ? 'Out as an audiobook' : 'Out in English',
    body: `"${title}"${author ? ` by ${author}` : ''} is out${audio ? ' as an audiobook' : ''}.`,
  }
}

/** How long an edition just awaited leads the strip, whatever it stands at:
 *  the reader who just asked sees it where they look first, rather than at
 *  the far end behind every dated one. */
export const JUST_AWAITED_MS = 48 * 3_600_000

/** The order the shelf draws them in: with `now`, the editions awaited in the
 *  last two days first, the latest awaited first; then the editions out, the
 *  newest first; then the ones announced, the soonest first and the undated
 *  last; then the ones not announced, the latest awaited first. */
export const inShelfOrder = (
  views: readonly AwaitedEditionView[],
  now?: Date,
): AwaitedEditionView[] => {
  const rank = { available: 0, announced: 1, unannounced: 2 } as const
  const dayOf = (view: AwaitedEditionView) => (view.found?.date ? lastDayOf(view.found.date) : '')
  const isFresh = (view: AwaitedEditionView) =>
    now !== undefined && now.getTime() - view.awaitedAt.getTime() < JUST_AWAITED_MS
  return [...views].sort((left, right) => {
    const [freshLeft, freshRight] = [isFresh(left), isFresh(right)]
    if (freshLeft !== freshRight) return freshLeft ? -1 : 1
    if (freshLeft) return right.awaitedAt.getTime() - left.awaitedAt.getTime()
    if (left.state !== right.state) return rank[left.state] - rank[right.state]
    if (left.state === 'available') return dayOf(right).localeCompare(dayOf(left))
    if (left.state === 'announced') {
      const [l, r] = [dayOf(left), dayOf(right)]
      if (l !== r) return !l ? 1 : !r ? -1 : l.localeCompare(r)
    }
    return right.awaitedAt.getTime() - left.awaitedAt.getTime()
  })
}

/** The editions awaited in one format that are announced or out, under the
 *  key of each of their authors, in the shelf's order — what an author's page
 *  and their row on Découvrir's Authors shelf add to the works the web found.
 *  One the reader holds now is left out: the next read of the list ends it. */
export const awaitedByAuthorOf = (
  views: readonly AwaitedEditionView[],
  format: ReleaseFormat,
  books: readonly Pick<
    Book,
    'format' | 'language' | 'title' | 'authors' | 'audibleAsin' | 'isbn13'
  >[],
): Map<AuthorKey, AwaitedEditionView[]> => {
  const byAuthor = new Map<AuthorKey, AwaitedEditionView[]>()
  const shown = views.filter(
    (view) =>
      view.format === format && view.state !== 'unannounced' && !isHeld(view, view.found, books),
  )
  for (const view of inShelfOrder(shown))
    for (const key of new Set(view.source.authors.map(authorKeyOf)))
      byAuthor.set(key, [...(byAuthor.get(key) ?? []), view])
  return byAuthor
}

/** The Audible store that sells the recordings of each language, for a reader
 *  with no Audible account to take the store from. */
const AUDIBLE_DOMAINS: Partial<Record<BookLanguage, string>> = {
  fr: 'audible.fr',
  en: 'audible.com',
  de: 'audible.de',
  es: 'audible.es',
  it: 'audible.it',
  ja: 'audible.co.jp',
}

/** Where to get an edition found, in its language's store: a recording's page
 *  on Audible once its ASIN is confirmed, else a search for its title and
 *  author on that store, out or still announced; a printed edition's page on
 *  Amazon, reached by the ISBN-10 Amazon files it under or else searched by its
 *  ISBN, and searched by its title and author among books while no ISBN is
 *  known — an edition announced often has none yet. */
export const storeUrlOf = (
  format: ReleaseFormat,
  language: BookLanguage,
  found: Pick<FoundEdition, 'asin' | 'isbn13'> & { title?: string },
  author?: string,
): string | undefined => {
  if (format === 'audiobook') {
    const domain = AUDIBLE_DOMAINS[language]
    if (!domain) return undefined
    if (found.asin) return `https://www.${domain}/pd/${found.asin}`
    const keywords = [found.title, author].filter(Boolean).join(' ')
    return `https://www.${domain}/search?keywords=${encodeURIComponent(keywords)}`
  }
  const store = AMAZON_STORES[language]
  if (!store) return undefined
  if (!found.isbn13) {
    const keywords = [found.title, author].filter(Boolean).join(' ')
    if (!keywords) return undefined
    return `https://www.${store}/s?${new URLSearchParams({ k: keywords, i: 'stripbooks' })}`
  }
  const isbn10 = isbn10Of(found.isbn13)
  return isbn10 ? `https://www.${store}/dp/${isbn10}` : `https://www.${store}/s?k=${found.isbn13}`
}

const dayMinus = (today: string, days: number): string => {
  const [year, month, day] = today.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day) - days * 86_400_000).toISOString().slice(0, 10)
}
