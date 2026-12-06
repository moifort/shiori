import { AdminCommand } from '~/domain/admin/command'
import { AnalyticsUseCase } from '~/domain/analytics/use-case'
import { inSagaOrder, readVolumeNumbersOf, shelfDateOf } from '~/domain/book/business-rules'
import { BookCommand, type NewBook } from '~/domain/book/command'
import { BookQuery } from '~/domain/book/query'
import {
  type Book,
  type BookFormat,
  type BookLanguage,
  DEFAULT_BOOK_LANGUAGE,
  type Genre,
} from '~/domain/book/types'
import { BookUseCase } from '~/domain/book/use-case'
import { CatalogueCorrectionCommand } from '~/domain/catalogue-correction/command'
import {
  catalogueVolumesOf,
  releasesOf,
  todayOf,
  watchKeyOf,
} from '~/domain/discovery/business-rules'
import { DiscoveryQuery } from '~/domain/discovery/query'
import type { SagaWatch, ShownVolume } from '~/domain/discovery/types'
import { ScanCommand } from '~/domain/scan/command'
import type { ScanLanguage } from '~/domain/scan/types'
import {
  cataloguesOf,
  type FollowedSaga,
  followedSagasOf,
  followedStateOf,
  genreOf,
  inLovedOrder,
  inTabOrder,
  isRecentMiss,
  matchingFilter,
  mayRecatalogue,
  numberInCatalogue,
  progressOf,
  provisionalCatalogueOf,
  withShelvedVolumes,
} from '~/domain/series/business-rules'
import { SeriesCommand } from '~/domain/series/command'
import {
  isAudioSeries,
  keyWithAuthorReversed,
  sagaKeyFor,
  seriesIdOf,
  seriesKeyOf,
  VolumeNumber,
} from '~/domain/series/primitives'
import { SeriesQuery } from '~/domain/series/query'
import type {
  SagaKey,
  Series,
  SeriesCorrection,
  SeriesEdition,
  SeriesId,
  SeriesName,
  SeriesState,
} from '~/domain/series/types'
import { editionUnfollowed } from '~/domain/series-opinion/business-rules'
import { SeriesOpinionCommand } from '~/domain/series-opinion/command'
import { SeriesOpinionQuery } from '~/domain/series-opinion/query'
import type { SeriesOpinion } from '~/domain/series-opinion/types'
import { pageAfter } from '~/domain/shared/page'
import { Count, Year } from '~/domain/shared/primitives'
import type { AuthorName, Count as CountValue, UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'

const logger = createLogger('series')

/** A saga the reader follows.
 *
 *  Its identity comes from the reader's own books, not from the catalogue: a
 *  saga named by an Audible import or by a book added by hand has no catalogue
 *  document, and reading the catalogue first made every one of those disappear
 *  from the Series tab.
 *
 *  So `catalogue` is what may be missing, never the saga. */
export type FollowedSeries = {
  /** The edition, as its books name it: what the row opens. */
  id: SeriesId
  /** The saga, whatever the language: what the opinion is of. */
  saga: SagaKey
  name: SeriesName
  author?: AuthorName
  language?: BookLanguage
  genre?: Genre
  catalogue: Series | undefined
  opinion: SeriesOpinion | undefined
  state: SeriesState | null
  progress: SagaProgress | null
  ownedCount: CountValue
  /** The owned volumes, in the order the saga itself runs. */
  books: Book[]
  /** The latest date any owned volume is shelved on: what the tab is ordered
   *  and cut into month sections by. */
  shelvedAt: Date
  /** The soonest volume announced that the reader does not hold, by the rule
   *  the saga screen's release card follows: the release watch laid over the
   *  catalogue. Read only for the Series tab's rows (`withReleases`). */
  nextRelease?: ShownVolume
}

export type SagaProgress = { readCount: number; totalCount: number }

export namespace SeriesUseCase {
  /** Books about to be added, each filed in its saga as the catalogue in that
   *  book's language files it: under the name the saga screen and the Series
   *  tab show, rather than as the scan or the import wrote it, and at the
   *  number the catalogue gives the volume it lists under that title — a saga
   *  published in cycles prints "cycle 2, tome 2" on its volume 5 (see
   *  `numberInCatalogue`). A saga catalogued only under its author's names in
   *  the other order — "Tsuchiya Garon" for "Garon Tsuchiya" — is that one,
   *  and the book joins it (`keyWithAuthorReversed`). The catalogues in one
   *  getAll, those of the other order in a second for the sagas the first
   *  missed; a saga with none in that edition keeps the name and the numbers
   *  it came with. */
  export const filedAfterCatalogues = async <
    Input extends Pick<NewBook, 'title' | 'series' | 'format' | 'language'>,
  >(
    inputs: readonly Input[],
  ): Promise<Input[]> => {
    const editionOf = (input: Input): SeriesEdition | undefined =>
      input.series && {
        saga: sagaKeyFor(input.series.saga, input.format ?? 'book'),
        // The edition the book is written in, as `BookCommand.add` writes it.
        language: input.language ?? DEFAULT_BOOK_LANGUAGE,
      }
    const editions = inputs.flatMap((input) => editionOf(input) ?? [])
    if (editions.length === 0) return [...inputs]
    const catalogues = new Map<SeriesId, Series>()
    const read = async (wanted: readonly SeriesEdition[]) => {
      if (wanted.length === 0) return
      for (const catalogue of await SeriesQuery.byIds(wanted))
        catalogues.set(catalogue.id, catalogue)
    }
    const catalogueOf = (edition: SeriesEdition) =>
      catalogues.get(seriesIdOf(edition.saga, edition.language))
    await read(editions)
    const reversedOf = (edition: SeriesEdition): SeriesEdition | undefined => {
      const saga = keyWithAuthorReversed(edition.saga)
      return saga && { ...edition, saga }
    }
    await read(
      editions.flatMap((edition) => (catalogueOf(edition) ? [] : (reversedOf(edition) ?? []))),
    )
    return inputs.map((input) => {
      const edition = editionOf(input)
      if (!input.series || !edition) return input
      const reversed = reversedOf(edition)
      const catalogue = catalogueOf(edition) ?? (reversed && catalogueOf(reversed))
      if (!catalogue) return input
      const volume = numberInCatalogue(catalogue, input, edition.language)
      return {
        ...input,
        series: {
          ...input.series,
          saga: sagaKeyFor(catalogue.saga, input.format ?? 'book'),
          name: catalogue.name,
          ...(volume !== undefined ? { volume } : {}),
        },
      }
    })
  }

  /** Every saga the reader follows, one row per saga and language: a reader who
   *  holds Dune in French and in English follows two rows, because those are
   *  two sets of books.
   *
   *  Taken from the books, then matched against the catalogue in one getAll and
   *  against the reader's opinions in one scan — never a lookup per saga. */
  export const followed = async (userId: UserId): Promise<FollowedSeries[]> => {
    const shelf = await shelfOf(userId)
    return described(shelf, shelf.sagas)
  }

  /** One row of the Series tab — a saga in one edition, `language` absent for
   *  the volumes that record none — as the page it sits in would draw it: what
   *  the tab asks again once the reader has changed that saga, rather than a
   *  page of every saga to find it in. Only its own catalogue is read.
   *
   *  Null when the reader no longer holds a volume of that edition. */
  export const followedOne = async (
    userId: UserId,
    saga: SagaKey,
    language?: BookLanguage,
  ): Promise<FollowedSeries | undefined> => {
    const shelf = await shelfOf(userId)
    const held = shelf.sagas.find((row) => row.saga === saga && row.language === language)
    if (!held) return undefined
    const [row] = await described(shelf, [held], { withReleases: true })
    return row ?? null
  }

  /** The rows of the sagas given, every edition of each, as the Series tab
   *  draws them: what an author's page shows of the sagas the reader holds.
   *  Only those sagas' catalogues are read, in one getAll. */
  export const followedAmong = async (
    userId: UserId,
    sagas: ReadonlySet<SagaKey>,
  ): Promise<FollowedSeries[]> => {
    if (sagas.size === 0) return []
    const shelf = await shelfOf(userId)
    return described(
      shelf,
      shelf.sagas.filter((row) => sagas.has(row.saga)),
    )
  }

  /** The sagas the reader follows that hold a book `keep` keeps, the one
   *  shelved last first, as many as `limit`: the Library tab's rail of series,
   *  narrowed to its format or genre. A saga set aside is left out. Only those
   *  sagas' catalogues are read, in one getAll. */
  export const followedRecent = async (
    userId: UserId,
    keep: (book: Book) => boolean,
    limit: number,
  ): Promise<FollowedSeries[]> => {
    const shelf = await shelfOf(userId)
    const kept = shelf.sagas.filter((saga) => !saga.unfollowed && saga.books.some(keep))
    return described(shelf, inTabOrder(kept).slice(0, limit))
  }

  /** The sagas the reader hearted that hold a book `keep` keeps, the one
   *  shelved last first: the series of "Coups de cœur", narrowed to its format
   *  or genre. A saga set aside stays, as the heart was given to the work.
   *  Only those sagas' catalogues are read, in one getAll. */
  export const loved = async (
    userId: UserId,
    keep: (book: Book) => boolean,
  ): Promise<FollowedSeries[]> => {
    const shelf = await shelfOf(userId)
    const kept = shelf.sagas.filter((saga) => saga.favorite && saga.books.some(keep))
    return described(shelf, inTabOrder(kept))
  }

  /** One page of the Series tab, newest first on `shelvedAt`, narrowed to the
   *  hearted sagas or to one state — or, `loved`, the sagas the reader judged,
   *  hearts first and then five stars down to one.
   *
   *  Without a state filter, which sagas a page holds depends on the books and
   *  the opinions alone — a saga set aside is the reader's own flag — so only
   *  the page's sagas have their catalogue read. A state filter needs every
   *  saga's state, and so every catalogue. */
  export const followedPage = async (
    userId: UserId,
    page: { limit: number; after?: string; offset?: number },
    filter: { favorite?: boolean; loved?: boolean; state?: SeriesState },
  ): Promise<{ items: FollowedSeries[]; hasMore: boolean; endCursor: string | null }> => {
    const shelf = await shelfOf(userId)
    if (filter.state !== undefined) {
      const all = (await described(shelf, shelf.sagas)).map((saga) => ({
        ...saga,
        favorite: saga.opinion?.favorite === true,
      }))
      const kept = matchingFilter(all, filter)
      // The state needs every saga's catalogue; the release watches are read
      // for the page's rows alone, as on the other branch.
      const { items, ...rest } = pageAfter(
        filter.loved ? inLovedOrder(kept) : inTabOrder(kept),
        page,
        rowCursorOf,
      )
      return { items: await withNextReleases(items), ...rest }
    }
    const kept = matchingFilter(
      shelf.sagas.map((saga) => ({ ...saga, state: saga.unfollowed ? 'unfollowed' : null })),
      filter,
    )
    const { items, ...rest } = pageAfter(
      filter.loved ? inLovedOrder(kept) : inTabOrder(kept),
      page,
      rowCursorOf,
    )
    return { items: await described(shelf, items, { withReleases: true }), ...rest }
  }

  /** Take a saga off the shelf: every volume the reader holds, or only those
   *  of one edition when `edition` names a language — the Series tab shows a
   *  saga held in two languages as two rows, and the reader removes the row
   *  they see. Their opinion is of the work, not of an edition, so it is
   *  forgotten only once no volume of the saga remains. The shared catalogue
   *  stays, as it belongs to nobody.
   *
   *  One batch, so the library never shows half a saga. Returns how many books
   *  went; zero when the reader held none. */
  export const removeFromLibrary = (
    userId: UserId,
    saga: SagaKey,
    edition?: BookLanguage,
  ): Promise<number> =>
    AnalyticsUseCase.afterWrite(
      userId,
      async (batch) => {
        const { removed, remaining } = await BookCommand.removeSeries(
          userId,
          saga,
          edition,
          new Date(),
          batch,
        )
        if (remaining === 0) await SeriesOpinionCommand.forget(userId, saga, batch)
        return removed
      },
      (removed) => removed > 0,
    )

  /** Fold a duplicate saga into the one the reader keeps: every volume they
   *  hold of it — only those of one edition when `edition` names a language —
   *  is filed under `targetId`, at its own number, and the duplicate leaves the
   *  Series tab with its last volume. Two sagas a scan and an import named
   *  apart, "Assassin Royal" and "L'Assassin royal (French Edition)", become one.
   *
   *  The volumes take the name the kept saga's own volumes carry, in their
   *  language when it holds that edition. Its opinion stands; the duplicate's
   *  goes once no volume of it remains, as on a removal. The shared catalogues
   *  stay, as they belong to nobody.
   *
   *  One batch, so the library never shows a saga half moved. `not-found` when
   *  the reader holds nothing of the kept saga, `same-series` when it is the
   *  duplicate itself, `other-format` when one saga is heard and the other read:
   *  a recording has a spine of its own. Returns how many books moved. */
  export const mergeInto = async (
    userId: UserId,
    sagaKey: SagaKey,
    edition: BookLanguage | undefined,
    targetId: SagaKey,
  ): Promise<number | 'not-found' | 'same-series' | 'other-format'> => {
    if (sagaKey === targetId) return 'same-series'
    if (isAudioSeries(sagaKey) !== isAudioSeries(targetId)) return 'other-format'
    const kept = await BookQuery.bySaga(userId, targetId)
    const named = (
      kept.find((book) => book.language === edition && book.series) ??
      kept.find((book) => book.series)
    )?.series
    if (!named) return 'not-found'
    return AnalyticsUseCase.afterWrite(
      userId,
      async (batch) => {
        const { moved, remaining } = await BookCommand.moveSeries(
          userId,
          sagaKey,
          edition,
          { saga: targetId, name: named.name },
          new Date(),
          batch,
        )
        if (moved > 0 && remaining === 0) await SeriesOpinionCommand.forget(userId, sagaKey, batch)
        return moved
      },
      (moved) => moved > 0,
    )
  }

  /** Correct an edition by hand, where the model was wrong or said nothing.
   *
   *  The name and the description are the catalogue's, so they are corrected
   *  there, for every reader of the edition, and kept from every later
   *  catalogue call; the new name is written into every reader's volumes, as a
   *  catalogue call writes its own. An edition nobody catalogued has no
   *  catalogue to correct: its name is the reader's volumes', renamed alone,
   *  and it takes no description — a document written for one would mark the
   *  edition catalogued, and its volumes would never be listed. Every change
   *  to a catalogue is logged under the reader's name, apart from it.
   *
   *  The format is the reader's books', every volume of the edition they
   *  hold. A recording is another edition with a spine of its own, so a saga
   *  is never moved to or from one here.
   *
   *  Answers the edition as the saga screen draws it, `not-found` when the
   *  reader holds no volume of it, `audio-format` and `not-catalogued` for the
   *  two refusals. */
  export const correct = async (
    userId: UserId,
    sagaKey: SagaKey,
    language: ScanLanguage,
    edition: BookLanguage | undefined,
    { format, ...correction }: SeriesCorrection & { format?: BookFormat },
  ): Promise<Series | undefined | 'not-found' | 'audio-format' | 'not-catalogued'> => {
    const shelf = await BookQuery.bySaga(userId, sagaKey)
    const opened = { saga: sagaKey, language: editionOpened(shelf, language, edition) }
    if (!shelf.some((book) => book.language === opened.language)) return 'not-found'
    if (format && (format === 'audiobook' || isAudioSeries(sagaKey))) return 'audio-format'
    const known = await SeriesQuery.byId(opened)
    if ('description' in correction && !known) return 'not-catalogued'

    if (known && Object.keys(correction).length > 0) {
      await SeriesCommand.correct(known, correction)
      await CatalogueCorrectionCommand.record(userId, 'series', known.id, [
        ...(correction.name ? [{ field: 'name', before: known.name, after: correction.name }] : []),
        ...('description' in correction
          ? [
              {
                field: 'description',
                before: known.description ?? null,
                after: correction.description ?? null,
              },
            ]
          : []),
      ])
      if (correction.name && correction.name !== known.name)
        await BookUseCase.nameSeries(known.id, correction.name)
    }
    const name = known ? undefined : correction.name
    if (name || format)
      await AnalyticsUseCase.afterWrite(
        userId,
        (batch) =>
          BookCommand.correctSeries(
            userId,
            sagaKey,
            opened.language,
            { name, format },
            new Date(),
            batch,
          ),
        (changed) => changed > 0,
      )
    return describe(userId, sagaKey, language, opened.language, undefined, {
      waitForCatalogue: false,
    })
  }

  /** One saga's catalogue in one edition, built the first time somebody asks
   *  for it.
   *
   *  A scan catalogues the saga of every volume it reads, but an Audible import
   *  names sagas without describing them, and a scan's catalogue call can fail.
   *  Either way the saga sat in the Series tab with a screen saying it was not
   *  catalogued, for good. So the screen catalogues it, from the name and the
   *  author of a volume the reader holds: one grounded call, paid once for
   *  everyone, and only for sagas somebody actually opens — an import of a whole
   *  library must not pay one call per saga inside a single request.
   *
   *  `edition` is the language of the row the reader opened, for a saga they
   *  hold in more than one: each edition has its own catalogue, listing the
   *  volumes out in that language under their titles there. Absent, the
   *  edition of whichever volume they hold answers — see `editionOpened`.
   *
   *  A saga the reader counted themselves answers with a provisional catalogue
   *  drawn from that count, and the model is not asked: `recatalogue` is how
   *  they ask for the world's.
   *
   *  A saga the reader holds nothing of — offered on an author's page — is
   *  catalogued from the `proposed` name and author instead, in the reader's
   *  language, provided they fold into this very id: the catalogue is shared,
   *  and a pair naming another saga must not write over it.
   *
   *  Null when the reader holds no volume of the saga and no proposal names it,
   *  since there is then nothing to ask about, and when the model fails or
   *  finds no volumes. A failure is tried again on the next opening; an empty
   *  answer is not asked again for a month, so a saga with nothing to find
   *  opens at once. */
  export const describe = async (
    userId: UserId,
    sagaKey: SagaKey,
    language: ScanLanguage,
    edition?: BookLanguage,
    proposed?: ProposedSaga,
    { waitForCatalogue = true }: { waitForCatalogue?: boolean } = {},
  ): Promise<Series | undefined> => {
    const shelf = await BookQuery.bySaga(userId, sagaKey)
    const opened = { saga: sagaKey, language: editionOpened(shelf, language, edition) }
    const held = shelf.filter((book) => book.language === opened.language)
    const known = await SeriesQuery.byId(opened)
    if (known) return withShelvedVolumes(known, held)
    // The reader counted the volumes themselves: their spine is drawn from
    // that, and the world is only asked again when they ask for it — every
    // opening would otherwise wait on a model call that already failed once.
    const opinion = await SeriesOpinionQuery.of(userId, sagaKey)
    if (opinion?.volumeCount !== undefined) {
      const provisional = cataloguesOf(held, [], [opinion]).get(
        seriesIdOf(sagaKey, opened.language),
      )
      if (provisional) return provisional
    }
    // The model found nothing on this saga lately — a saga heard that Audible
    // lists no recording of: asking again would make every opening wait on the
    // same empty answer. `recatalogue` asks regardless.
    if (isRecentMiss(await SeriesQuery.lastMiss(opened), new Date())) return undefined
    if (!waitForCatalogue) return awaitingCatalogue(sagaKey, held, opened.language, proposed)
    return catalogueFromLibrary(userId, sagaKey, held, language, opened.language, proposed)
  }

  /** A saga nobody catalogued, for a screen that draws at once and asks for
   *  the catalogue next: the reader's own volumes at their numbers and nothing
   *  between them — a gap would be a volume to add under the saga's name, for
   *  the few seconds before the catalogue names it — under the name and author
   *  the catalogue would be asked for with. Null when there is nothing to ask
   *  with, as the catalogue call would answer. */
  const awaitingCatalogue = (
    sagaKey: SagaKey,
    held: readonly Book[],
    edition: BookLanguage | undefined,
    proposed?: ProposedSaga,
  ): Series | undefined => {
    const source = catalogueAskedFor(sagaKey, held, proposed)
    if (!source) return undefined
    const { provisional: _, ...drawn } = provisionalCatalogueOf(
      {
        id: seriesIdOf(sagaKey, edition),
        saga: sagaKey,
        name: source.name,
        author: source.author,
      },
      held,
      VolumeNumber(1),
    )
    const numbers = new Set(
      held.flatMap((book) =>
        book.series?.kind === 'main' && book.series.volume !== undefined
          ? [Number(book.series.volume)]
          : [],
      ),
    )
    return {
      ...drawn,
      volumes: drawn.volumes.filter((volume) => numbers.has(Number(volume.number))),
      ...(edition ? { language: edition } : {}),
      awaitingCatalogue: true,
    }
  }

  /** The catalogue of one edition asked of the world again, replacing the
   *  stored one.
   *
   *  A catalogue is written once and read by everyone, so a volume out since
   *  that call never showed. The reader asks for a fresh one; the write
   *  replaces the stale list for everyone reading that edition, as the command
   *  allows.
   *
   *  Null when the reader holds no volume of the saga, and when the model fails
   *  or finds no volumes — the previous catalogue is then left untouched, so a
   *  refresh never costs the reader what they had. Asked once a day per edition
   *  at most: within a day of the last build the stored catalogue answers. */
  export const recatalogue = async (
    userId: UserId,
    saga: SagaKey,
    language: ScanLanguage,
    edition?: BookLanguage,
    now = new Date(),
  ): Promise<Series | undefined> => {
    const shelf = await BookQuery.bySaga(userId, saga)
    const opened = editionOpened(shelf, language, edition)
    // Once a day per edition: a catalogue built within the day answers as it is.
    if (shelf.length > 0) {
      const stored = await SeriesQuery.byId({ saga, language: opened })
      if (stored && !mayRecatalogue(stored.catalogedAt, now)) return stored
    }
    return catalogueFromLibrary(
      userId,
      saga,
      shelf.filter((book) => book.language === opened),
      language,
      opened,
    )
  }

  /** Ask the model for one edition's catalogue, named after a volume of that
   *  edition the reader holds, or after the saga proposed when they hold none.
   *  `held` is the reader's volumes of that edition. */
  const catalogueFromLibrary = async (
    userId: UserId,
    sagaKey: SagaKey,
    held: readonly Book[],
    language: ScanLanguage,
    edition: BookLanguage | undefined,
    proposed?: ProposedSaga,
  ): Promise<Series | undefined> => {
    const source = catalogueAskedFor(sagaKey, held, proposed)
    if (!source) return undefined

    const { series: catalogued, usage } = await ScanCommand.catalogueSeries(
      sagaKey,
      source.name,
      source.author,
      language,
      edition,
    )
    const series =
      catalogued && edition ? await withWatchWrittenIn(catalogued, edition) : catalogued
    // Telemetry: the catalogue is already built, so a failed counter write is
    // logged rather than turned into an error the reader has to read.
    if (usage)
      await AdminCommand.recordCatalogueUsage(usage).catch((error) =>
        logger.warn('AI usage not recorded', { error }),
      )
    // The dashboard measures a saga against its catalogue, and this saga had
    // none until now: flagged here, or the progress bar would wait for the next
    // unrelated book write to appear.
    if (series) await AnalyticsUseCase.markStale(userId)
    return series ? withShelvedVolumes(series, held) : undefined
  }
}

/** The name and author a saga's catalogue is asked with: a volume of the
 *  edition the reader holds names it, else the saga proposed when it is this
 *  one. Nothing when neither does. */
const catalogueAskedFor = (
  saga: SagaKey,
  held: readonly Book[],
  proposed: ProposedSaga | undefined,
): { name: SeriesName; author: AuthorName } | undefined => {
  const volume = held.find((book) => book.series && book.authors.length > 0)
  if (volume?.series) return { name: volume.series.name, author: volume.authors[0] }
  return proposed && namesSaga(proposed, saga) ? proposed : undefined
}

/** A catalogue just built, with what the release watch already found of that
 *  edition written in. The watch writes into a catalogue only when it looks,
 *  so a saga watched before anyone opened it — every saga an Audible sync
 *  lists — would otherwise wait weeks for its next look to show the covers and
 *  dates already found. The catalogue as built when nothing was watched or the
 *  write fails: it stands either way. */
const withWatchWrittenIn = async (series: Series, edition: BookLanguage): Promise<Series> => {
  try {
    const key = watchKeyOf({ seriesId: series.saga, language: edition })
    const watch = (await DiscoveryQuery.watches([key])).get(key)
    if (!watch) return series
    return (
      (await SeriesCommand.recordReleases(series.saga, edition, catalogueVolumesOf(watch))) ??
      series
    )
  } catch (error) {
    logger.warn('release dates not recorded', { error, saga: series.id })
    return series
  }
}

/** The edition a saga screen was opened on: the one the row names, else the
 *  language of a volume the reader holds, else — they hold only volumes that
 *  record none — none. A saga the reader holds nothing of, offered on an
 *  author's page, is opened in the reader's own language. */
const editionOpened = (
  shelf: readonly Book[],
  language: ScanLanguage,
  edition: BookLanguage | undefined,
): BookLanguage | undefined => {
  if (edition) return edition
  if (shelf.length === 0) return language
  return shelf.find((book) => book.language !== undefined)?.language
}

/** A saga the reader holds nothing of, as whoever offered it names it: what
 *  its catalogue is asked for with, since no volume of theirs can say. */
export type ProposedSaga = { name: SeriesName; author: AuthorName }

/** Whether a proposed name and author fold into this saga's key, in its format. */
const namesSaga = (proposed: ProposedSaga, saga: SagaKey): boolean =>
  seriesKeyOf(proposed.name, proposed.author, isAudioSeries(saga) ? 'audiobook' : 'book') === saga

/** A saga as the books and the opinions describe it, before any catalogue is
 *  read: enough to filter and order the Series tab. */
type ShelvedSaga = FollowedSaga<Book> & {
  opinion: SeriesOpinion | undefined
  favorite: boolean
  unfollowed: boolean
  shelvedAt: Date
}

type Shelf = { books: Book[]; opinions: SeriesOpinion[]; sagas: ShelvedSaga[] }

const shelfOf = async (userId: UserId): Promise<Shelf> => {
  const [books, opinions] = await Promise.all([
    BookQuery.shelf(userId),
    SeriesOpinionQuery.all(userId),
  ])
  const bySaga = new Map(opinions.map((opinion) => [opinion.seriesId, opinion]))
  const sagas = followedSagasOf(books).map((saga) => {
    const opinion = bySaga.get(saga.saga)
    return {
      ...saga,
      opinion,
      favorite: opinion?.favorite === true,
      unfollowed: editionUnfollowed(opinion, saga.language),
      shelvedAt: new Date(Math.max(...saga.books.map((book) => shelfDateOf(book).getTime()))),
    }
  })
  return { books, opinions, sagas }
}

/** The sagas given, with what the catalogue says of them: their catalogue in
 *  one getAll, and the state and progress it decides. Every edition's volumes
 *  of those sagas are passed on, since a count the reader typed draws its
 *  spine from all of them. */
const described = async (
  shelf: Shelf,
  sagas: readonly ShelvedSaga[],
  { withReleases = false }: { withReleases?: boolean } = {},
): Promise<FollowedSeries[]> => {
  const ids = new Set(sagas.map((saga) => saga.id))
  // Read beside the catalogues rather than after them.
  const watches = withReleases ? watchesOf(sagas) : undefined
  const catalogues = await SeriesQuery.byIds(
    sagas.map(({ saga, language }) => ({ saga, language })),
  )
  const catalogued = cataloguesOf(
    shelf.books.filter((book) => book.series && ids.has(book.series.id)),
    catalogues,
    shelf.opinions,
  )
  const currentYear = Year(new Date().getUTCFullYear())
  const rows = sagas.map((saga): FollowedSeries => {
    const catalogue = catalogued.get(saga.id)
    const read = readVolumeNumbersOf(saga.books)
    return {
      id: saga.id,
      saga: saga.saga,
      // The saga screen shows the catalogue's name, which the world gave it;
      // the books carry whatever a scan or an import wrote.
      name: catalogue?.name ?? saga.name,
      author: saga.author,
      language: saga.language,
      genre: genreOf(saga.books),
      catalogue,
      opinion: saga.opinion,
      state: followedStateOf(
        saga.books.map((book) => book.status),
        catalogue,
        read,
        currentYear,
        saga.unfollowed,
        { language: saga.language },
      ),
      progress: catalogue
        ? progressOf(catalogue, read, currentYear, { language: saga.language })
        : null,
      ownedCount: Count(saga.books.length),
      books: inSagaOrder(saga.books),
      shelvedAt: saga.shelvedAt,
    }
  })
  return watches ? nextReleasesIn(rows, await watches) : rows
}

/** The release watches of these sagas, in one read. */
const watchesOf = async (
  sagas: readonly { saga: SagaKey; language?: BookLanguage }[],
): Promise<Map<string, SagaWatch>> => {
  const keys = sagas.flatMap(({ saga, language }) =>
    language ? [watchKeyOf({ seriesId: saga, language })] : [],
  )
  return keys.length > 0 ? DiscoveryQuery.watches(keys) : new Map()
}

/** The rows given, each with the soonest volume announced that the reader does
 *  not hold, by the rule the saga screen's release card follows. */
const nextReleasesIn = (
  rows: readonly FollowedSeries[],
  watches: Map<string, SagaWatch>,
): FollowedSeries[] => {
  const today = todayOf(new Date())
  return rows.map((row) => {
    const watch = row.language
      ? watches.get(watchKeyOf({ seriesId: row.saga, language: row.language }))
      : undefined
    const nextRelease = watch && releasesOf(row.books, watch, row.catalogue, today).next
    return nextRelease ? { ...row, nextRelease } : row
  })
}

/** The rows given with their next release: the watches of those rows alone. */
const withNextReleases = async (rows: readonly FollowedSeries[]): Promise<FollowedSeries[]> =>
  nextReleasesIn(rows, await watchesOf(rows))

/** A row of the Series tab named for the next page to start after: its
 *  series id — a saga held in two languages is two rows, two editions. */
const rowCursorOf = (saga: { id: SeriesId }) => saga.id
