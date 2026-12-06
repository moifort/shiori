import {
  isbnCoversOf,
  isImageAt,
  otherEditionCoversOf,
  publishedCoverOf,
} from '~/domain/book/infrastructure/published-cover'
import type { CoverChoice, CoverUrl } from '~/domain/book/types'
import { CatalogueCorrectionCommand } from '~/domain/catalogue-correction/command'
import { releaseDescriptionOf, releaseEditionOf } from '~/domain/discovery/business-rules'
import type { ReleaseSeed } from '~/domain/discovery/types'
import { DiscoveryUseCase } from '~/domain/discovery/use-case'
import {
  coverIsbnOf,
  describedFromOf,
  isDescriptionFresh,
  keptDescriptionOf,
  knownCoversOf,
  releaseCoverChoicesOf,
  releaseViewOf,
  translationWorkOf,
  wantsTranslation,
} from '~/domain/release/business-rules'
import { ReleaseCommand } from '~/domain/release/command'
import { ReleaseQuery } from '~/domain/release/query'
import type {
  Release,
  ReleaseIdentity,
  ReleaseShown,
  ReleaseView,
  TranslatedEdition,
} from '~/domain/release/types'
import { bnfTranslationsOf, type CataloguedTranslation } from '~/domain/scan/infrastructure/bnf'
import type { ScanResult } from '~/domain/scan/types'
import { type ScanOutcome, ScanUseCase } from '~/domain/scan/use-case'
import { SeriesName, VolumeNumber } from '~/domain/series/primitives'
import type { Language } from '~/domain/shared/language'
import { BookTitle } from '~/domain/shared/primitives'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import { optionally } from '~/utils/input'
import { slugify } from '~/utils/slug'

const logger = createLogger('release')

/** Why a release could not be described: the reader's allowance, the model. */
export type DescribeRefusal = Exclude<ScanOutcome, ScanResult>

export namespace ReleaseUseCase {
  /** Describe a release for its page, as a scan describes a book: the
   *  grounded model fills in its summary, genre, pages and publisher, and
   *  Audible its narrators and running time for a recording. Kept in the
   *  release, for every reader and every list that shows it, so the call is
   *  paid once and spends nobody's scan; a reader whose allowance is used up
   *  is refused one nobody described yet. The release as it now stands, or
   *  why it could not be described. */
  export const describe = async (
    userId: UserId,
    identity: ReleaseIdentity,
    seed: ReleaseSeed,
    appLanguage: Language,
    now = new Date(),
  ): Promise<Release | DescribeRefusal> => {
    const told = await describeTelling(userId, identity, seed, appLanguage, now)
    return typeof told === 'string' || 'failed' in told ? told : told.release
  }

  /** `describe`, saying whether this call asked the model (`described`) or answered a
   *  description already kept — what a caller that meters the call needs to know. */
  export const describeTelling = async (
    userId: UserId,
    identity: ReleaseIdentity,
    seed: ReleaseSeed,
    appLanguage: Language,
    now = new Date(),
  ): Promise<{ release: Release; described: boolean } | DescribeRefusal> => {
    const release = (await ReleaseQuery.byKeys([identity.key])).get(identity.key)
    const kept = keptDescriptionOf(release, seed, appLanguage)
    if (release && kept && isDescriptionFresh(kept, now, seed.releasedOn))
      return { release, described: false }
    const edition = seed.language
    const [described, heard] = await Promise.all([
      ScanUseCase.describeShown(userId, releaseEditionOf(seed), appLanguage, {
        watchedIsbn13: seed.isbn13,
        releasedOn: seed.releasedOn,
        siblings: [],
      }),
      seed.format === 'audiobook' && edition
        ? DiscoveryUseCase.audioEditionOf(seed.title, seed.authors[0], edition)
        : undefined,
    ])
    if (typeof described === 'string' || 'failed' in described) return described
    const description = releaseDescriptionOf(
      seed,
      described,
      typeof heard === 'object' ? heard : undefined,
    )
    return {
      release: await ReleaseCommand.keepDescription(identity, appLanguage, {
        description,
        describedAt: now,
        describedFrom: describedFromOf(seed),
      }),
      described: true,
    }
  }

  /** Describe what a list shows — an awaited edition, a winner, a discovery,
   *  a saga's volume — and answer it as the list and its page now draw it. */
  export const describeShown = async (
    userId: UserId,
    identity: ReleaseIdentity,
    shown: ReleaseShown,
    appLanguage: Language,
    now = new Date(),
  ): Promise<ReleaseView | DescribeRefusal> => {
    const release = await describe(userId, identity, shown.seed, appLanguage, now)
    if (typeof release === 'string' || 'failed' in release) return release
    return releaseViewOf(shown, release, appLanguage, now)
  }

  /** The covers a reader may pick for a release, the one drawn now first:
   *  what the release knows, and what Amazon and Open Library have for its
   *  ISBN and for its other editions in its language. Free — no model call,
   *  no scan spent — and a source that fails is a cover not offered.
   *  `not-found` when nothing is kept under the key yet. */
  export const coverChoices = async (
    key: string,
    drawn: CoverUrl | undefined,
  ): Promise<CoverChoice[] | 'not-found'> => {
    const release = (await ReleaseQuery.byKeys([key])).get(key)
    if (!release) return 'not-found'
    const isbn13 = coverIsbnOf(release)
    const [byIsbn, otherEditions] = await Promise.all([
      isbn13 ? isbnCoversOf(isbn13) : {},
      // Without an author a title alone is too loose a search to trust a cover from.
      release.author
        ? otherEditionCoversOf({
            title: release.title,
            author: release.author,
            volume: release.series?.volume,
            language: release.language,
            isbn13,
          })
        : [],
    ])
    return releaseCoverChoicesOf(drawn, knownCoversOf(release), { ...byIsbn, otherEditions })
  }

  /** Draw a release with the cover a reader picked, for every reader: a
   *  shared correction, logged with who made it. An address must serve an
   *  image: a pasted link to a shop's page would leave every reader a broken
   *  cover. */
  export const chooseCover = async (
    userId: UserId,
    key: string,
    url: CoverUrl,
    now = new Date(),
  ): Promise<'chosen' | 'not-found' | 'not-an-image'> => {
    if (!(await isImageAt(url))) return 'not-an-image'
    const chosen = await ReleaseCommand.chooseCover(key, url, now)
    if (chosen === 'not-found') return 'not-found'
    await CatalogueCorrectionCommand.record(
      userId,
      'release',
      key,
      [{ field: 'cover', before: chosen.before ?? null, after: url }],
      now,
    )
    return 'chosen'
  }

  /** Look up, in a free catalogue, the book of each release in its edition's
   *  language — its translation's title, cover and saga — for those never
   *  looked up yet, and keep it on the release for every reader. One lookup
   *  per book, whatever the formats asked. Only French is looked up, in the
   *  BnF: the legal deposit lists every book printed in France. Never throws:
   *  a catalogue out of reach leaves the release as it was, to be asked again
   *  next time. Free: no model, no search billed. */
  export const translate = async (
    identities: readonly ReleaseIdentity[],
    now: Date = new Date(),
  ): Promise<void> => {
    const wanted = identities.filter(wantsTranslation)
    if (wanted.length === 0) return
    const kept = await ReleaseQuery.byKeys(wanted.map((identity) => identity.key))
    const works = new Map<string, ReleaseIdentity[]>()
    for (const identity of wanted) {
      if (kept.get(identity.key)?.translation) continue
      const work = translationWorkOf(identity)
      works.set(work, [...(works.get(work) ?? []), identity])
    }
    const pending = [...works.values()]
    for (let start = 0; start < pending.length; start += LOOKUPS_AT_ONCE)
      await Promise.all(
        pending.slice(start, start + LOOKUPS_AT_ONCE).map(async (sameWork) => {
          const [first] = sameWork
          if (!first?.author) return
          try {
            const found = await bnfTranslationsOf({ title: first.title, author: first.author })
            // A catalogue out of reach says nothing: the book is asked again next time.
            if (found === 'unreachable') return
            const edition = await translatedEditionOf(found)
            // A translation published under the original's own title ("Spin",
            // "Indian Creek") leaves the label unsure: the book the reader
            // holds may be that very translation, rightly labelled French.
            const underItsOwnTitle = found.some(
              (record) => slugify(record.title) === slugify(first.title),
            )
            const originalLanguage = underItsOwnTitle
              ? undefined
              : found.find((record) => record.translatedFrom)?.translatedFrom
            await Promise.all(
              sameWork.map((identity) =>
                ReleaseCommand.keepTranslation(identity, {
                  lookedUpAt: now,
                  ...(edition ? { edition } : {}),
                  ...(originalLanguage ? { originalLanguage } : {}),
                }),
              ),
            )
          } catch (error) {
            logger.warn('translation not kept', { error, key: first.key })
          }
        }),
      )
  }
}

/** How many books are looked up in the catalogue at once. */
const LOOKUPS_AT_ONCE = 4

/** How many of a translation's printings are tried for a cover. */
const PRINTINGS_TRIED = 3

/** The translation as kept: the surest record's title and saga, and the cover
 *  of the latest printing a cover is found for. */
const translatedEditionOf = async (
  found: readonly CataloguedTranslation[],
): Promise<TranslatedEdition | undefined> => {
  const [first] = found
  const title = optionally(first?.title, BookTitle)
  if (!first || !title) return undefined
  let covered: { isbn13: NonNullable<typeof first.isbn13>; coverUrl: CoverUrl } | undefined
  // The latest printings first: an old ISBN-10 may now lead a store to
  // another book's cover ("Au guet !" of 1998 to "La saison de la Couleuvre").
  const latest = found
    .filter((candidate) => candidate.isbn13)
    .toSorted((a, b) => (b.year ?? 0) - (a.year ?? 0))
  for (const printing of latest.slice(0, PRINTINGS_TRIED)) {
    const isbn13 = printing.isbn13
    if (!isbn13) continue
    const coverUrl = await publishedCoverOf(isbn13)
    if (coverUrl) {
      covered = { isbn13, coverUrl }
      break
    }
  }
  const seriesName = optionally(first.series?.name, SeriesName)
  const volume = optionally(first.series?.volume, VolumeNumber)
  return {
    title,
    ...(covered ?? (first.isbn13 ? { isbn13: first.isbn13 } : {})),
    ...(seriesName ? { series: { name: seriesName, ...(volume ? { volume } : {}) } } : {}),
  }
}
