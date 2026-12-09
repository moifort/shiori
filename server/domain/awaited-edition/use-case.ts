import { AdminCommand } from '~/domain/admin/command'
import {
  alertIsDue,
  alertMayStillBeDue,
  alertOf,
  audibleTitlesOf,
  awaitableFormatsOf,
  awaitedIdOf,
  dueWatchesOf,
  editionWatchKeyOf,
  foundAtOf,
  inShelfOrder,
  isNoLongerAwaited,
  isOutUnconfirmed,
  lookupDeferredUntilOf,
  MAX_AWAITED,
  PASS_CLOCK_MARGIN_MS,
  PASS_REBUILT_EVERY_MS,
  passCandidatesOf,
  passEntryOf,
  passStateUnchanged,
  releaseIdentityOf,
  releaseShownOf,
  viewOf,
  wishableFormatsOfBook,
} from '~/domain/awaited-edition/business-rules'
import { AwaitedEditionCommand } from '~/domain/awaited-edition/command'
import { editionFrom } from '~/domain/awaited-edition/parsing'
import { editionPrompt } from '~/domain/awaited-edition/prompts'
import { AwaitedEditionQuery } from '~/domain/awaited-edition/query'
import { EDITION_SCHEMA, type EditionOutput } from '~/domain/awaited-edition/schemas'
import type {
  AwaitedEdition,
  AwaitedEditionId,
  AwaitedEditionView,
  AwaitedSource,
  EditionOffer,
  EditionPassState,
  EditionWatch,
  FoundEdition,
  ScannedBook,
} from '~/domain/awaited-edition/types'
import { coverSourcesOf, drawnFormatOf } from '~/domain/book/business-rules'
import { BookQuery } from '~/domain/book/query'
import type { BookFormat, BookId, BookView } from '~/domain/book/types'
import { todayOf } from '~/domain/discovery/business-rules'
import type { ReleaseFormat } from '~/domain/discovery/types'
import { DiscoveryUseCase } from '~/domain/discovery/use-case'
import { EntitlementQuery } from '~/domain/entitlement/query'
import { NotificationUseCase } from '~/domain/notification/use-case'
import { QuotaCommand } from '~/domain/quota/command'
import { correctedOriginalLanguage, watchOf } from '~/domain/release/business-rules'
import { ReleaseQuery } from '~/domain/release/query'
import type { Release, ReleaseView, TranslatedEdition } from '~/domain/release/types'
import { type DescribeRefusal, ReleaseUseCase } from '~/domain/release/use-case'
import { ScanUseCase } from '~/domain/scan/use-case'
import type { Language } from '~/domain/shared/language'
import type { UserId } from '~/domain/shared/types'
import { SuggestionQuery } from '~/domain/suggestion/query'
import { UserQuery } from '~/domain/user/query'
import type { WishOriginKind } from '~/domain/wish/types'
import { generate } from '~/system/gemini'
import { isSpendCapReached } from '~/system/gemini/spend-cap'
import { createLogger } from '~/system/logger'

const logger = createLogger('awaited-edition')

/** How many grounded calls run side by side, as the release watches run theirs. */
const CALLS_AT_ONCE = 5

/** What the hourly pass may spend on the awaited editions before the sagas
 *  have their turn: the two share one function run. */
const SCHEDULED_BUDGET_MS = 40_000

export type AwaitOutcome = AwaitedEditionView | 'not-found' | 'not-awaitable' | 'too-many'

export namespace AwaitedEditionUseCase {
  /** What the page of one of the reader's own books offers. Null for a book
   *  that is not theirs. */
  export const offerForBook = async (
    userId: UserId,
    bookId: BookId,
    appLanguage: Language,
    now = new Date(),
  ): Promise<EditionOffer | undefined> => {
    const book = await BookQuery.byId(userId, bookId)
    return book ? offerFor(userId, book, book.userId, appLanguage, now) : undefined
  }

  /** The formats a book not added yet — the one a scan proposes — may be
   *  awaited in once added: what its page will offer, so the review can offer
   *  it before the book is saved. */
  export const formatsForDraft = (
    draft: Pick<BookView, 'language' | 'format'>,
    appLanguage: Language,
  ): ReleaseFormat[] => awaitableFormatsOf(draft, appLanguage)

  /** The formats a book not added yet — the one a scan proposes — may be
   *  wished for in: see `wishableFormatsForBooks`. */
  export const wishableFormatsForDraft = async (
    draft: Pick<ScannedBook, 'title' | 'authors' | 'language' | 'format'>,
    appLanguage: Language,
  ): Promise<ReleaseFormat[]> =>
    (await wishableFormatsForBooks([draft], appLanguage))[0] ?? ['book']

  /** The formats books the reader does not hold — a scan's, a friend's
   *  recommendations — may be wished for in, in order: the book, and its
   *  recording in the app's language once the release watch found it, or when
   *  the book is that recording. One read of what the watch stored for them
   *  all; never looks anything up. */
  export const wishableFormatsForBooks = async (
    books: Pick<ScannedBook, 'title' | 'authors' | 'language' | 'format'>[],
    appLanguage: Language,
  ): Promise<ReleaseFormat[][]> => {
    const keys = books.map((book) => editionWatchKeyOf(book, 'audiobook', appLanguage))
    const releases = keys.length ? await ReleaseQuery.byKeys([...new Set(keys)]) : new Map()
    return books.map((book, index) =>
      wishableFormatsOfBook(book, appLanguage, watchOf(releases.get(keys[index]))?.found),
    )
  }

  /** What the page of a book nobody here holds offers — a volume a saga
   *  lacks, a wish —: the formats its edition in the app's language may be
   *  awaited in, and the ones the reader awaits already, known by the edition
   *  they watch as a scan's are. Reads the reader's awaited editions and their
   *  releases; never looks anything up. */
  export const offerForDraft = async (
    userId: UserId,
    draft: Pick<ScannedBook, 'title' | 'authors' | 'language' | 'format'>,
    appLanguage: Language,
    now = new Date(),
  ): Promise<EditionOffer> => {
    const ids = new Set(
      (['book', 'audiobook'] as const).map((format) =>
        awaitedIdOf(userId, editionWatchKeyOf(draft, format, appLanguage)),
      ),
    )
    const mine = (await AwaitedEditionQuery.byUser(userId)).filter((awaited) => ids.has(awaited.id))
    const releases = mine.length
      ? await ReleaseQuery.byKeys(mine.map((awaited) => awaited.watchKey))
      : new Map()
    const today = todayOf(now)
    return {
      formats: awaitableFormatsOf(draft, appLanguage),
      awaited: await named(
        userId,
        mine.map((awaited) => viewOf(awaited, releases.get(awaited.watchKey), today)),
      ),
    }
  }

  /** What a book's page offers: the formats its edition in the app's language
   *  may be awaited in, and the ones the reader awaits already. */
  export const offerFor = async (
    userId: UserId,
    book: BookView,
    ownerId: UserId,
    appLanguage: Language,
    now = new Date(),
  ): Promise<EditionOffer> => {
    const awaited = await awaitedOf(userId, now)
    // One awaited from the book's scan, before it was added, is this book's
    // too: it carries no record, so it is known by the edition it watches.
    const source = sourceOf(book, ownerId, userId, appLanguage)
    const unshelved = new Set(
      (['book', 'audiobook'] as const).map((format) =>
        editionWatchKeyOf(source, format, appLanguage),
      ),
    )
    return {
      formats: awaitableFormatsOf(book, appLanguage),
      awaited: awaited.filter((view) =>
        view.source.bookId
          ? view.source.bookId === book.id && view.source.ownerId === ownerId
          : unshelved.has(view.watchKey),
      ),
    }
  }

  /** Await one of the reader's own books in the app's language. */
  export const awaitOwnBook = async (
    userId: UserId,
    bookId: BookId,
    format: ReleaseFormat,
    appLanguage: Language,
    now = new Date(),
  ): Promise<AwaitOutcome> => {
    const book = await BookQuery.byId(userId, bookId)
    if (!book) return 'not-found'
    return awaitBook(userId, book, book.userId, format, appLanguage, now)
  }

  /** Await a book's edition in the app's language, in one format, and look it
   *  up on the web at once when nobody did — one grounded call — so its page
   *  says straight away whether it is announced or already out. Awaiting it
   *  twice answers the first. An edition already out when it is awaited is
   *  never pushed: the reader sees it there and then. */
  export const awaitBook = async (
    userId: UserId,
    book: BookView,
    ownerId: UserId,
    format: ReleaseFormat,
    appLanguage: Language,
    now = new Date(),
  ): Promise<AwaitOutcome> => {
    if (!awaitableFormatsOf(book, appLanguage).includes(format)) return 'not-awaitable'
    return awaitSource(
      userId,
      sourceOf(book, ownerId, userId, appLanguage),
      format,
      appLanguage,
      now,
    )
  }

  /** Await a book a scan proposed, from its review, without adding it to the
   *  library: the reader saw it in a shop and wants to know when it comes out
   *  in their language. Answered as an edition awaited from a shelf is. */
  export const awaitScannedBook = async (
    userId: UserId,
    scanned: ScannedBook,
    format: ReleaseFormat,
    appLanguage: Language,
    now = new Date(),
    origin?: WishOriginKind,
  ): Promise<AwaitOutcome> => {
    if (!awaitableFormatsOf(scanned, appLanguage).includes(format)) return 'not-awaitable'
    const source: AwaitedSource = {
      ownerId: userId,
      title: scanned.title,
      authors: scanned.authors,
      language: scanned.language ?? appLanguage,
      ...drawnSourceOf(scanned.format),
      ...(scanned.series ? { series: scanned.series } : {}),
      ...(scanned.coverUrl ? { coverUrl: scanned.coverUrl } : {}),
      ...(scanned.genre ? { genre: scanned.genre } : {}),
    }
    return awaitSource(userId, source, format, appLanguage, now, origin)
  }

  const awaitSource = async (
    userId: UserId,
    source: AwaitedSource,
    format: ReleaseFormat,
    appLanguage: Language,
    now: Date,
    origin?: WishOriginKind,
  ): Promise<AwaitOutcome> => {
    const watchKey = editionWatchKeyOf(source, format, appLanguage)
    const id = awaitedIdOf(userId, watchKey)
    const already = await AwaitedEditionQuery.byUser(userId)
    const today = todayOf(now)
    const watches = await AwaitedEditionQuery.watches([watchKey])
    const known = already.find((awaited) => awaited.id === id)
    if (known) return (await named(userId, [viewOf(known, watches.get(watchKey), today)]))[0]
    if (already.length >= MAX_AWAITED) return 'too-many'
    // The first web search of an edition nobody looked up is the reader's to
    // pay once searches are paid, as a scan is: taken from their allowance, or,
    // with nothing left, put off to the month it renews.
    const lookup = watches.has(watchKey) ? undefined : await ScanUseCase.webLookupOf(userId)
    const saved = await AwaitedEditionCommand.save({
      id,
      userId,
      format,
      language: appLanguage,
      source: await withCatalogueCover(source),
      watchKey,
      awaitedAt: now,
      ...(origin ? { origin } : {}),
      ...(lookup?.mode === 'catalogue-only'
        ? { lookupDeferredUntil: lookupDeferredUntilOf(now) }
        : {}),
    })
    // Its title and cover in the language awaited while nobody announced it:
    // a free catalogue lookup, kept for every reader of the same book. It
    // runs before the web is searched, whose prompt names the language the
    // book was written in, which the catalogue may correct.
    await ReleaseUseCase.translate([releaseIdentityOf(saved)], now)
    const releases = await ReleaseQuery.byKeys([watchKey])
    const [awaited = saved] = await correctedLanguages([saved], releases)
    let watch = watches.get(watchKey)
    if (!watch && (lookup?.mode === 'free' || lookup?.mode === 'metered'))
      try {
        const translated = releases.get(watchKey)?.translation?.edition
        watch = await lookUp(seedOf(awaited), undefined, now, translated)
        if (lookup.mode === 'metered') await QuotaCommand.record(userId, lookup.plan)
      } catch (error) {
        logger.warn('edition lookup failed', { error, watchKey })
      }
    const [view] = await named(userId, [viewOf(awaited, watch, today)])
    if (view.state !== 'available') return view
    return { ...view, ...(await AwaitedEditionCommand.markNotified(awaited, now)) }
  }

  /** These awaited editions, each with the language its book was written in
   *  as the catalogue of its translation corrects it — an English novel a
   *  draft sent without its language, taken to be in the language awaited —
   *  saved when corrected. Run once its release's translation was looked up. */
  export const inCatalogueLanguage = async (
    editions: readonly AwaitedEdition[],
  ): Promise<AwaitedEdition[]> =>
    correctedLanguages(
      editions,
      await ReleaseQuery.byKeys(editions.map((awaited) => awaited.watchKey)),
    )
  /** Stop awaiting an edition. False when the reader awaits nothing by that id. */
  export const stopAwaiting = async (userId: UserId, id: AwaitedEditionId): Promise<boolean> => {
    const awaited = await AwaitedEditionQuery.byUser(userId)
    if (!awaited.some((edition) => edition.id === id)) return false
    await AwaitedEditionCommand.remove(userId, [id])
    return true
  }

  /** Describe one of the reader's awaited editions for its page, as its
   *  release: `not-found` for an edition they do not await. */
  export const describe = async (
    userId: UserId,
    id: AwaitedEditionId,
    appLanguage: Language,
    now = new Date(),
  ): Promise<ReleaseView | DescribeRefusal | 'not-found'> => {
    const view = (await awaitedOf(userId, now)).find((awaited) => awaited.id === id)
    if (!view) return 'not-found'
    return ReleaseUseCase.describeShown(
      userId,
      releaseIdentityOf(view),
      releaseShownOf(view),
      appLanguage,
      now,
    )
  }

  /** The editions the reader awaits in one format, in the shelf's order, the
   *  ones just awaited first. */
  export const awaited = async (
    userId: UserId,
    format: ReleaseFormat,
    now = new Date(),
  ): Promise<AwaitedEditionView[]> =>
    inShelfOrder(
      (await awaitedOf(userId, now)).filter((view) => view.format === format),
      now,
    )

  /** Every edition the reader awaits, in both formats, in the shelf's order:
   *  what the wishlist draws beside the wishes. */
  export const everyAwaited = async (
    userId: UserId,
    now = new Date(),
  ): Promise<AwaitedEditionView[]> => inShelfOrder(await awaitedOf(userId, now), now)

  /** The hourly pass's share: every edition anybody awaits whose watch was
   *  never looked up, then every one two weeks old, until the budget is spent;
   *  whatever is not reached goes first next hour. A refusal for want of
   *  Gemini credit ends the pass the same way: every edition after it would be
   *  refused too, each its own Sentry event. */
  export const watchDue = async (
    now = new Date(),
    budgetMs = SCHEDULED_BUDGET_MS,
    startedAt = Date.now(),
  ): Promise<{
    watched: number
    failed: number
    deferred: number
    /** The readers awaiting an edition looked up: what they await changed. */
    changedReaders: UserId[]
  }> => {
    const overBudget = () => Date.now() - startedAt > budgetMs
    const [{ all, watches, stateBefore, stateAfter }, subscribers] = await Promise.all([
      editionsForThePass(now),
      EntitlementQuery.subscribers(now),
    ])
    const lookedUp = new Set<string>()
    // Looked up for subscribers only: there is no free plan.
    const due = dueWatchesOf(all, watches, now, todayOf(now)).filter((awaited) =>
      subscribers.has(awaited.userId),
    )
    let watched = 0
    let failed = 0
    let refusal: unknown
    const lookUpDue = async (): Promise<{ watched: number; failed: number; deferred: number }> => {
      for (let start = 0; start < due.length; start += CALLS_AT_ONCE) {
        if (refusal || overBudget()) {
          if (refusal) logger.warn('edition watch stopped, AI credit spent', { error: refusal })
          return { watched, failed, deferred: due.length - start }
        }
        await Promise.all(
          due.slice(start, start + CALLS_AT_ONCE).map(async (awaited) => {
            try {
              const watch = await lookUp(seedOf(awaited), watches.get(awaited.watchKey), now)
              watches.set(watch.key, watch)
              lookedUp.add(watch.key)
              watched += 1
            } catch (error) {
              failed += 1
              if (isSpendCapReached(error)) refusal = error
              else logger.warn('edition lookup failed', { error, watchKey: awaited.watchKey })
            }
          }),
        )
      }
      if (refusal) logger.warn('edition watch stopped, AI credit spent', { error: refusal })
      return { watched, failed, deferred: 0 }
    }
    const result = await lookUpDue()
    // Best effort: without it, the next pass reads every edition awaited.
    const next = stateAfter()
    if (!passStateUnchanged(stateBefore, next))
      await AwaitedEditionCommand.savePassState(next).catch((error) =>
        logger.warn('edition pass state not saved', { error }),
      )
    const changedReaders = [
      ...new Set(
        all.filter((awaited) => lookedUp.has(awaited.watchKey)).map((awaited) => awaited.userId),
      ),
    ]
    return { ...result, changedReaders }
  }

  /** The morning pass's share: every edition awaited that came out, pushed to
   *  its reader once. No model is called; the hourly pass knows the dates. An
   *  edition found out too long ago is passed over silently; a recording out
   *  that Audible has not confirmed yet is left unmarked while its grace lasts,
   *  so the look that confirms it still brings its alert. */
  export const sendAlerts = async (now = new Date()): Promise<{ readers: number }> => {
    const subscribers = await EntitlementQuery.subscribers(now)
    // Told to subscribers only: there is no free plan.
    const all = (await AwaitedEditionQuery.all()).filter((awaited) =>
      subscribers.has(awaited.userId),
    )
    const [watches, languages] = await Promise.all([
      AwaitedEditionQuery.watches(all.map((awaited) => awaited.watchKey)),
      // The alert is written in the reader's language of today, not the one
      // the edition was awaited in: one getAll for the pass.
      UserQuery.languagesOf(all.map((awaited) => awaited.userId)),
    ])
    const today = todayOf(now)
    const reached = new Set<UserId>()
    for (const awaited of all) {
      const view = viewOf(awaited, watches.get(awaited.watchKey), today)
      if (view.notifiedAt || view.state !== 'available') continue
      try {
        if (alertIsDue(view, today)) {
          const delivery = await NotificationUseCase.notify(awaited.userId, {
            kind: 'translation',
            ...alertOf(
              view,
              languages.get(awaited.userId) ?? (awaited.language === 'fr' ? 'fr' : 'en'),
            ),
            link: 'shiori://discover',
          })
          // No device heard it: it stays due while its grace lasts.
          if (delivery === 'undelivered') continue
          if (delivery === 'delivered') reached.add(awaited.userId)
        } else if (alertMayStillBeDue(view, today)) continue
        await AwaitedEditionCommand.markNotified(awaited, now)
      } catch (error) {
        logger.warn('edition alert failed', { error, userId: awaited.userId })
      }
    }
    return { readers: reached.size }
  }
}

/** The editions the hourly pass decides on, read by what can be due rather
 *  than whole. The state the last pass left says, for each key awaited, when
 *  its watch may be due again, or that its edition is out and confirmed; a
 *  watch is only ever written by that pass, and by an edition's first await
 *  when its key has none, so a key can only become due later than it says,
 *  never sooner. This pass reads the keys that may be due now and the ones
 *  awaited since the last pass, a range on `awaitedAt`, and every edition
 *  awaited under them: `dueWatchesOf` then decides exactly as it would over
 *  every edition, in the same order. Without a state, or once a day, every
 *  edition is read and the state rebuilt. */
const editionsForThePass = async (now: Date) => {
  const today = todayOf(now)
  const state = await AwaitedEditionQuery.passState()
  const entriesOf = (keys: Iterable<string>, watches: ReadonlyMap<string, EditionWatch>) =>
    [...new Set(keys)].map((key) => passEntryOf(key, watches.get(key), today))
  if (!state || now.getTime() - state.rebuiltAt.getTime() > PASS_REBUILT_EVERY_MS) {
    const all = await AwaitedEditionQuery.all()
    const watches = await AwaitedEditionQuery.watches(all.map((awaited) => awaited.watchKey))
    return {
      all,
      watches,
      stateBefore: state,
      stateAfter: (): EditionPassState => ({
        entries: entriesOf(
          all.map((awaited) => awaited.watchKey),
          watches,
        ),
        savedAt: now,
        rebuiltAt: now,
      }),
    }
  }
  const since = await AwaitedEditionQuery.awaitedSince(
    new Date(state.savedAt.getTime() - PASS_CLOCK_MARGIN_MS),
  )
  const candidates = passCandidatesOf(state.entries, since, now)
  const [all, watches] = await Promise.all([
    AwaitedEditionQuery.byWatchKeys(candidates),
    AwaitedEditionQuery.watches(candidates),
  ])
  const read = new Set(candidates)
  return {
    all,
    watches,
    stateBefore: state,
    // A key read and awaited by nobody now leaves the state; one not read
    // keeps what the last pass knew of it.
    stateAfter: (): EditionPassState => ({
      entries: [
        ...state.entries.filter((entry) => !read.has(entry.key)),
        ...entriesOf(
          all.map((awaited) => awaited.watchKey),
          watches,
        ),
      ],
      savedAt: now,
      rebuiltAt: state.rebuiltAt,
    }),
  }
}

/** Every edition the reader awaits, as it stands. The ones the library now
 *  holds — bought and brought in by the Audible sync, or added by hand — are
 *  no longer awaited, and go. */
const awaitedOf = async (userId: UserId, now: Date): Promise<AwaitedEditionView[]> => {
  const all = await AwaitedEditionQuery.byUser(userId)
  if (all.length === 0) return []
  const releases = await ReleaseQuery.byKeys(all.map((awaited) => awaited.watchKey))
  const today = todayOf(now)
  const views = await named(
    userId,
    all.map((awaited) => viewOf(awaited, releases.get(awaited.watchKey), today)),
  )
  if (!views.some((view) => view.found)) return views
  const books = await BookQuery.shelf(userId)
  const held = views.filter((view) => isNoLongerAwaited(view, books, today))
  if (held.length === 0) return views
  await AwaitedEditionCommand.remove(
    userId,
    held.map((view) => view.id),
  )
  return views.filter((view) => !held.includes(view))
}

/** The editions with the friend each was awaited at named: one getAll for
 *  every friend at once, and none for a reader who awaits only their own. */
const named = async <View extends AwaitedEditionView>(
  userId: UserId,
  views: readonly View[],
): Promise<View[]> => {
  const friendIds = [
    ...new Set(views.map((view) => view.source.ownerId).filter((id) => id !== userId)),
  ]
  if (friendIds.length === 0) return [...views]
  const names = await UserQuery.namesOf(friendIds)
  return views.map((view) => {
    const name = names.get(view.source.ownerId)
    return name ? { ...view, recommendedBy: name } : view
  })
}

/** The book as the awaited edition remembers it. The reader's own photo is
 *  kept by its path, to be signed when drawn; a friend's never is. */
const drawnSourceOf = (format: BookFormat) => {
  const drawnFormat = drawnFormatOf(format)
  return drawnFormat ? { drawnFormat } : {}
}

const sourceOf = (
  book: BookView,
  ownerId: UserId,
  userId: UserId,
  appLanguage: Language,
): AwaitedSource => {
  const covers = coverSourcesOf(book)
  return {
    bookId: book.id,
    ownerId,
    title: book.title,
    authors: book.authors,
    language: book.language ?? appLanguage,
    ...drawnSourceOf(book.format),
    ...(book.series
      ? {
          series: {
            name: book.series.name,
            ...(book.series.volume !== undefined ? { volume: book.series.volume } : {}),
          },
        }
      : {}),
    ...(covers.publishedCoverUrl ? { coverUrl: covers.publishedCoverUrl } : {}),
    ...(covers.coverPath && ownerId === userId ? { coverPath: covers.coverPath } : {}),
    ...(book.genre ? { genre: book.genre } : {}),
  }
}

/** The source with the free catalogue's cover when it brings none of its
 *  own: a book awaited from Découvrir, an award or a scan whose page drew the
 *  catalogue's cover, which the app does not send back. Every screen that
 *  awaits a book is covered at once, installed builds included. */
const withCatalogueCover = async (source: AwaitedSource): Promise<AwaitedSource> => {
  if (source.coverUrl || source.coverPath || !source.authors[0]) return source
  const catalogueCoverUrl = await SuggestionQuery.catalogueCoverOf(source.title, source.authors[0])
  return catalogueCoverUrl ? { ...source, catalogueCoverUrl } : source
}

type WatchSeed = Omit<EditionWatch, 'checkedAt' | 'found'>

const seedOf = ({ watchKey, source, format, language }: AwaitedEdition): WatchSeed => ({
  key: watchKey,
  title: source.title,
  ...(source.authors[0] ? { author: source.authors[0] } : {}),
  originalLanguage: source.language,
  ...(source.series ? { series: source.series } : {}),
  format,
  language,
})

/** Look one edition up on the web and keep what was found, confirmed by the
 *  store that sells it. A week that finds nothing keeps what an earlier one
 *  found: the web forgets an announcement more often than it retracts one.
 *  A recording the web missed, or named without an ASIN Audible knows, is
 *  then sought in Audible's own catalogue by its title, for free. A recording
 *  already out that Audible never confirmed is sought there alone: a web
 *  search, paid, cannot bring what only Audible's catalogue holds. */
const lookUp = async (
  seed: WatchSeed,
  previous: EditionWatch | undefined,
  now: Date,
  translated = previous?.translation?.edition,
): Promise<EditionWatch> => {
  const audio = seed.format === 'audiobook'
  const searched =
    previous && isOutUnconfirmed(previous, todayOf(now))
      ? previous.found
      : await searchedOnTheWeb(seed, previous, now)
  const found =
    audio && !searched?.asin
      ? ((await onAudibleByTitle(seed, searched, translated)) ?? searched)
      : searched
  const foundAt = foundAtOf(previous, found, now)
  const watch: EditionWatch = {
    ...seed,
    checkedAt: now,
    ...(found ? { found } : {}),
    ...(foundAt ? { foundAt } : {}),
  }
  await AwaitedEditionCommand.saveWatch(watch)
  return watch
}

/** What one grounded call finds of the edition, confirmed by its store; what
 *  an earlier look found when it finds nothing. */
const searchedOnTheWeb = async (
  seed: WatchSeed,
  previous: EditionWatch | undefined,
  now: Date,
): Promise<FoundEdition | undefined> => {
  const { value, usage } = await generate<EditionOutput>({
    step: 'awaited-edition',
    parts: [{ text: editionPrompt(seed, todayOf(now)) }],
    responseSchema: EDITION_SCHEMA,
    grounded: true,
  })
  if (usage)
    try {
      await AdminCommand.recordDiscoveryUsage(usage)
    } catch (error) {
      logger.warn('edition usage not recorded', { error })
    }
  const raw = editionFrom(value)
  if (!raw) return previous?.found
  return seed.format === 'audiobook'
    ? DiscoveryUseCase.confirmedRecording(raw, previous?.found, seed.language)
    : DiscoveryUseCase.confirmedPrinting(raw, previous?.found, seed.language)
}

/** The recording Audible's catalogue sells under one of the titles it may
 *  carry, as found: its ASIN, Audible's release day and cover over what the
 *  web said. Nothing when Audible sells none under them, or the book names
 *  no author to tell it from a namesake. */
const onAudibleByTitle = async (
  seed: WatchSeed,
  found: FoundEdition | undefined,
  translated: TranslatedEdition | undefined,
): Promise<FoundEdition | undefined> => {
  if (!seed.author) return undefined
  for (const title of audibleTitlesOf(seed, found, translated)) {
    const recording = await DiscoveryUseCase.recordingTitled(title, seed.author, seed.language)
    if (recording === 'unreachable') return undefined
    if (recording === 'unknown') continue
    logger.info('recording found on Audible by its title', { key: seed.key, title })
    return {
      ...found,
      title: found?.title ?? recording.title,
      asin: recording.asin,
      ...((recording.releaseDate ?? found?.date)
        ? { date: recording.releaseDate ?? found?.date }
        : {}),
      ...((recording.coverUrl ?? found?.coverUrl)
        ? { coverUrl: recording.coverUrl ?? found?.coverUrl }
        : {}),
    }
  }
  return undefined
}

/** These awaited editions with their language corrected by their releases'
 *  translations, as read: see `inCatalogueLanguage`. */
const correctedLanguages = (
  editions: readonly AwaitedEdition[],
  releases: ReadonlyMap<string, Release>,
): Promise<AwaitedEdition[]> =>
  Promise.all(
    editions.map(async (awaited) => {
      const language = correctedOriginalLanguage(
        releaseIdentityOf(awaited),
        releases.get(awaited.watchKey)?.translation,
      )
      if (!language) return awaited
      logger.info('awaited source language corrected', {
        id: awaited.id,
        from: awaited.source.language,
        to: language,
      })
      return AwaitedEditionCommand.save({ ...awaited, source: { ...awaited.source, language } })
    }),
  )
