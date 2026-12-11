import { AdminCommand } from '~/domain/admin/command'
import { keepsStory } from '~/domain/book/business-rules'
import { BookQuery } from '~/domain/book/query'
import { watchKeyOf } from '~/domain/discovery/business-rules'
import { DiscoveryQuery } from '~/domain/discovery/query'
import { refusalOf, type WebLookup, webLookupFor } from '~/domain/quota/business-rules'
import { QuotaCommand } from '~/domain/quota/command'
import { QuotaQuery } from '~/domain/quota/query'
import { presumedShelfLanguage } from '~/domain/scan/business-rules'
import { ScanCommand } from '~/domain/scan/command'
import { pageTitleOf } from '~/domain/scan/infrastructure/page-title'
import type {
  DetectedBook,
  EditionHints,
  ScanLanguage,
  ScannedSeries,
  ScanResult,
  ScanUsage,
  TitleCandidate,
} from '~/domain/scan/types'
import { SeriesQuery } from '~/domain/series/query'
import type { VolumeKind, VolumeNumber } from '~/domain/series/types'
import { BookTitle } from '~/domain/shared/primitives'
import type { BookTitle as BookTitleValue, Plan, UserId } from '~/domain/shared/types'
import { freeSearchesLeft } from '~/system/gemini/free-searches'
import { isSpendCapReached } from '~/system/gemini/spend-cap'
import { createLogger } from '~/system/logger'
import { isSubscriptionRequired } from '~/system/subscriber-gate'
import { mapWithAtMostInFlight } from '~/utils/concurrency'
import { slugify } from '~/utils/slug'

const logger = createLogger('scan')

/** How many books of a shelf photo have their cover looked up side by side.
 *  Each is up to two Open Library searches, which throttles a burst from one
 *  client; three keep a shelf of thirty within seconds. */
const SHELF_COVERS_IN_FLIGHT = 3

/** Why the model gave no answer: out of credit — our bill, nothing the reader
 *  can act on but wait —, refused because the caller holds no Premium (a path the
 *  allowance gate does not stand in front of), or any other failure, named. */
export type ModelFailure = 'ai-unavailable' | 'premium-required' | { failed: string }

/** What a metered scan answers: the record to review, or why there is none. */
export type ScanOutcome = ScanResult | 'quota-exhausted' | ModelFailure

/** What a shelf photo answers: its books, or why there are none. */
export type ShelfOutcome = DetectedBook[] | 'quota-exhausted' | ModelFailure

/** Every way a reader asks the model for a book — a cover, a typed title, a
 *  shared link — metered the same way: the allowance is checked before the
 *  model is called, spent only once it answered, and what the call cost us is
 *  recorded for the admin screen. One path, so no entry point can forget a step. */
export namespace ScanUseCase {
  /** Read a cover. A cover already scanned is served from the cache and spends
   *  nothing; a model failure spends nothing either. */
  export const scanCover = (userId: UserId, image: Buffer, language: ScanLanguage) =>
    metered(
      userId,
      'cover scan failed',
      async () => ScanCommand.scanWithCache(image, language),
      async () => ScanCommand.scanFromCatalogues(image, language),
    )

  /** Look a book up from a title the reader typed. Never cached, so it always
   *  spends one scan. */
  export const lookUpTitle = (userId: UserId, title: BookTitleValue, language: ScanLanguage) =>
    metered(userId, 'title lookup failed', async () => ({
      ...(await ScanCommand.lookUpTitle(title, language)),
      cacheHit: false,
    }))

  /** Describe a book already named — a volume the release watch announced —
   *  for the reader to look at before adding it. Never cached, so it always
   *  spends one scan. */
  export const lookUpEdition = (
    userId: UserId,
    seen: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ) =>
    metered(userId, 'edition lookup failed', async () => ({
      ...(await ScanCommand.lookUpEdition(seen, language, hints)),
      cacheHit: false,
    }))

  /** Describe one volume of a saga — one added from its page, or refreshed —
   *  with everything already known of it beside its name: the ISBN and date
   *  the release watch found, and the reader's other volumes, whose ISBNs are
   *  not this one's and whose publisher is most likely this one's too. The
   *  volumes of a comic are often all titled after the saga, and the title
   *  alone found volume 1 for each, with its ISBN and its cover. Spends one
   *  scan, as `lookUpEdition` does. */
  export const lookUpVolume = async (
    userId: UserId,
    seen: ScanResult & { series: ScannedSeries },
    language: ScanLanguage,
  ) => {
    const { named, hints } = await volumeKnownAs(userId, seen)
    return lookUpEdition(userId, named, language, hints)
  }

  /** Describe a book added from a shelf photo, the first time its page is opened or while
   *  the app prepares an import: the lookup a refresh runs, a saga volume with what is known
   *  of its saga beside it. Adding it spent nothing, so the web search follows `webLookupFor`:
   *  free while the month's free searches last, then taken from the reader's allowance, then
   *  the free catalogues alone. `waiting` when they do not describe it either: the book keeps
   *  its flag, and is described once searches are free again. */
  export const describeOnFirstOpening = async (
    userId: UserId,
    seen: ScanResult,
    language: ScanLanguage,
  ): Promise<ScanOutcome | 'waiting'> => {
    const lookup = await lookupFor(userId)
    if (lookup.mode === 'refused') return 'premium-required'
    const { series } = seen
    const { named, hints } = series
      ? await volumeKnownAs(userId, { ...seen, series })
      : { named: seen, hints: undefined }
    try {
      if (lookup.mode === 'catalogue-only') {
        const { result, usage } = await ScanCommand.describedWithoutSearch(named, language, hints)
        await AdminCommand.recordAiUsage({ cacheHit: false, usage: { enrichment: usage } }).catch(
          (error) => logger.warn('AI usage not recorded', { error }),
        )
        return result ?? 'waiting'
      }
      const { result, usage } = await ScanCommand.lookUpEdition(named, language, hints)
      if (lookup.mode === 'metered') await QuotaCommand.record(userId, lookup.plan)
      await AdminCommand.recordAiUsage({ cacheHit: false, usage }).catch((error) =>
        logger.warn('AI usage not recorded', { error }),
      )
      return result
    } catch (error) {
      reportFailure('shelf book description failed', error, userId)
      return failureOf(error, 'Scan failed')
    }
  }

  /** A saga volume as it is looked up: with the ISBN and date the release watch
   *  found, and the reader's other volumes, whose ISBNs are not this one's and
   *  whose publisher is most likely this one's too. */
  const volumeKnownAs = async (
    userId: UserId,
    seen: ScanResult & { series: ScannedSeries },
  ): Promise<{ named: ScanResult; hints: EditionHints }> => {
    const { series } = seen
    // Numbered, a volume is its number; unnumbered, its title.
    const sameVolume = (other: { kind: VolumeKind; volume?: VolumeNumber; title: string }) =>
      other.kind === series.kind &&
      (series.volume !== undefined
        ? other.volume === series.volume
        : slugify(other.title) === slugify(seen.title))
    const edition = seen.language
    const key = edition ? watchKeyOf({ seriesId: series.saga, language: edition }) : undefined
    const [held, catalogue, watches] = await Promise.all([
      BookQuery.bySaga(userId, series.saga),
      SeriesQuery.byId({ saga: series.saga, language: edition }),
      key ? DiscoveryQuery.watches([key]) : undefined,
    ])
    const others = held.filter(
      (book) => book.series && !sameVolume({ ...book.series, title: book.title }),
    )
    const volume = catalogue?.volumes.find((entry) =>
      sameVolume({ kind: entry.kind, volume: entry.number, title: entry.title }),
    )
    const watched = key
      ? watches
          ?.get(key)
          ?.volumes.find((entry) => series.kind === 'main' && entry.number === series.volume)
      : undefined
    const siblings = others.flatMap((book) =>
      book.isbn13 && book.series
        ? [{ volume: book.series.volume, kind: book.series.kind, isbn13: book.isbn13 }]
        : [],
    )
    const hints: EditionHints = {
      watchedIsbn13: watched?.isbn13,
      releasedOn: (edition && volume?.releases?.[edition]) || watched?.date,
      siblings,
    }
    // The reader's other volumes in this edition name its publisher.
    const publisher =
      seen.publisher ??
      others.find((book) => book.publisher && book.language === edition)?.publisher
    return { named: { ...seen, publisher }, hints }
  }

  /** Describe a book Découvrir shows, for its page: the grounded step
   *  `lookUpEdition` runs, but kept for every reader by the caller, so it
   *  spends no scan. Refused once the allowance is used up, as `searchTitle`
   *  is: a reader with nothing left keeps the plain page. */
  export const describeShown = async (
    userId: UserId,
    seen: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<ScanOutcome> => {
    if (await isExhausted(userId)) return 'quota-exhausted'
    try {
      const { result, usage } = await ScanCommand.lookUpEdition(seen, language, hints)
      await AdminCommand.recordAiUsage({ cacheHit: false, usage }).catch((error) =>
        logger.warn('AI usage not recorded', { error }),
      )
      return result
    } catch (error) {
      reportFailure('shown book description failed', error, userId)
      return failureOf(error, 'Scan failed')
    }
  }

  /** Describe a book the reader ticked on a shelf photo. Never cached, so it
   *  always spends one scan — and only once the model answered. */
  export const describeDetected = (userId: UserId, seen: ScanResult, language: ScanLanguage) =>
    metered(userId, 'detected book lookup failed', async () => ({
      ...(await ScanCommand.describeDetected(seen, language)),
      cacheHit: false,
    }))

  /** The books a typed title may mean, for the reader to pick before
   *  `lookUpTitle` runs. Refused once the allowance is used up, like every call
   *  to the model, but spends nothing: the scan is the lookup that follows, and
   *  a reader choosing between three books still pays for one. */
  export const searchTitle = async (
    userId: UserId,
    title: BookTitleValue,
    language: ScanLanguage,
  ): Promise<TitleCandidate[] | 'quota-exhausted' | ModelFailure> => {
    if (await isExhausted(userId)) return 'quota-exhausted'
    try {
      const { candidates, usage } = await ScanCommand.findCandidates(title, language)
      if (usage)
        await AdminCommand.recordTitleSearchUsage(usage).catch((error) =>
          logger.warn('AI usage not recorded', { error }),
        )
      return candidates
    } catch (error) {
      reportFailure('title search failed', error, userId)
      return failureOf(error, 'Search failed')
    }
  }

  /** The books of a shelf photo, each flagged when the reader already owns it.
   *  Premium only, and asked before anything else so a reader without it is told
   *  what would open it. Never refused for a spent allowance: a shelf book costs
   *  nothing when it is added, and is described as searches allow
   *  (`describeOnFirstOpening`). */
  export const detectBooks = async (
    userId: UserId,
    image: Buffer,
    language: ScanLanguage,
  ): Promise<ShelfOutcome> => {
    const lookup = await lookupFor(userId)
    if (lookup.mode === 'refused') return 'premium-required'
    try {
      const [{ books, usage }, owned] = await Promise.all([
        ScanCommand.detectBooks(image, language),
        // Owned or not is a title and an author: read without the synopses.
        BookQuery.shelf(userId),
      ])
      if (usage)
        await AdminCommand.recordShelfUsage(usage).catch((error) =>
          logger.warn('AI usage not recorded', { error }),
        )
      // Each named book with the cover the free catalogues find for it, for the checklist to
      // show covers rather than spines: Open Library and the cover sources, nothing billed. A
      // cover not found is a placeholder there, never a failure. A few books at a time: a
      // shelf asked all at once is a burst Open Library answers with 429 (SHIORI-NODE-1W).
      // A spine that named no language is presumed in the photo's, else the library's.
      const presumed = presumedShelfLanguage(
        books.map((book) => book.language),
        owned.map((book) => book.language),
      )
      return mapWithAtMostInFlight(books, SHELF_COVERS_IN_FLIGHT, async (seen) => {
        const book = { ...seen, language: seen.language ?? presumed }
        const author = book.authors[0]
        const coverUrl =
          book.title && author
            ? await BookQuery.coverOfBook({
                title: book.title,
                author,
                volume: book.volume,
                language: book.language ?? language,
              })
            : undefined
        return {
          ...book,
          ...(coverUrl ? { coverUrl } : {}),
          owned: book.title !== undefined && keepsStory(owned, { title: book.title, author }),
        }
      })
    } catch (error) {
      reportFailure('shelf detection failed', error, userId)
      return failureOf(error, 'Detection failed')
    }
  }

  /** How a web search the reader asks for elsewhere — an edition awaited — is served:
   *  free, taken from their allowance, left to the free catalogues, or refused. A
   *  refusal, or one served from the catalogues alone, is logged as a scan's is. */
  export const webLookupOf = (userId: UserId) => lookupFor(userId)

  /** Look a book up from a page the reader shared. A page with no title falls
   *  back to an unrecognized result and costs nothing: a shared link is a
   *  convenience, not a contract. */
  export const lookUpLink = async (
    userId: UserId,
    url: string,
    language: ScanLanguage,
  ): Promise<ScanOutcome> => {
    if (await isExhausted(userId)) return 'quota-exhausted'
    const title = await pageTitleOf(url)
    if (!title) return { recognized: false, title: '', authors: [], subgenres: [] }
    return lookUpTitle(userId, BookTitle(title), language)
  }
}

/** How the next web lookup is served, and on which plan. A lookup the reader cannot have is
 *  logged as a refusal; one served from the catalogues alone is not refused, and not logged. */
const lookupFor = async (userId: UserId): Promise<{ mode: WebLookup; plan: Plan }> => {
  const [allowance, free] = await Promise.all([QuotaQuery.allowanceOf(userId), freeSearchesLeft()])
  const mode = webLookupFor(allowance.plan, allowance.quota, allowance.credit, free)
  if (mode === 'refused' || mode === 'catalogue-only') logRefusal(userId, allowance)
  return { mode, plan: allowance.plan }
}

/** One line per refused scan, at info: a refusal is the gate working, never a Sentry
 *  issue, and this is where they are counted — who, why, and what was left. */
export const logRefusal = (
  userId: UserId,
  { plan, quota, credit }: Awaited<ReturnType<typeof QuotaQuery.allowanceOf>>,
) =>
  logger.info('scan refused', {
    userId,
    reason: refusalOf(plan),
    plan,
    used: quota.scans,
    credit: credit.scans,
  })

// The reads are memoized for the request, so checking twice — once before a
// link is fetched, once before the model is called — costs one set of reads. A lookup
// with no catalogue fallback is refused when its web search could not be paid for.
const isExhausted = async (userId: UserId) => {
  const { mode } = await lookupFor(userId)
  return mode === 'refused' || mode === 'catalogue-only'
}

/** One lookup, served as `lookupFor` says: with its web search, spending the reader's
 *  allowance only when that search is paid and only once the model answered (a cache hit
 *  costs nothing), or from the free catalogues when it has a way to be. */
const metered = async (
  userId: UserId,
  failure: string,
  scan: () => Promise<{ result: ScanResult; cacheHit: boolean; usage: ScanUsage }>,
  withoutSearch?: () => Promise<{ result: ScanResult; cacheHit: boolean; usage: ScanUsage }>,
): Promise<ScanOutcome> => {
  const { mode, plan } = await lookupFor(userId)
  if (mode === 'refused') return 'quota-exhausted'
  if (mode === 'catalogue-only' && !withoutSearch) return 'quota-exhausted'
  try {
    const { result, cacheHit, usage } =
      mode === 'catalogue-only' && withoutSearch ? await withoutSearch() : await scan()
    if (mode === 'metered' && !cacheHit) await QuotaCommand.record(userId, plan)
    // Pure telemetry: the scan already succeeded, so a failed counter write is
    // logged rather than turned into an error the reader has to read.
    await AdminCommand.recordAiUsage({ cacheHit, usage }).catch((error) =>
      logger.warn('AI usage not recorded', { error }),
    )
    return result
  } catch (error) {
    // The reader is told the scan failed; we are told why.
    reportFailure(failure, error, userId)
    return failureOf(error, 'Scan failed')
  }
}

/** A failed model call, reported: an error for Sentry, except a refusal for want of
 *  Premium, which is the gate working and is logged as information. */
const reportFailure = (message: string, error: unknown, userId: UserId) => {
  if (isSubscriptionRequired(error)) logger.info('paid call refused', { userId, reason: message })
  else logger.error(message, { error, userId })
}

/** What a reader is told of a model call that threw. Still logged by the
 *  caller: an empty credit is ours to top up, and Sentry is where we hear it. */
export const failureOf = (error: unknown, fallback: string): ModelFailure =>
  isSpendCapReached(error)
    ? 'ai-unavailable'
    : isSubscriptionRequired(error)
      ? 'premium-required'
      : { failed: error instanceof Error ? error.message : fallback }
