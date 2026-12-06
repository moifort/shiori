import type { EditionWatch } from '~/domain/awaited-edition/types'
import { type CoversFound, coverSourceOfAddress } from '~/domain/book/business-rules'
import { shelfKeyOf } from '~/domain/book/copies'
import type { BookFormat, BookLanguage, CoverChoice, CoverUrl, Isbn13 } from '~/domain/book/types'
import { lastDayOf } from '~/domain/discovery/business-rules'
import type { ReleaseFormat, ReleaseSeed } from '~/domain/discovery/types'
import type {
  KeptDescription,
  Release,
  ReleaseIdentity,
  ReleaseShown,
  ReleaseView,
  TranslatedEdition,
  TranslationLookup,
} from '~/domain/release/types'
import { seriesIdOf, seriesKeyOf } from '~/domain/series/primitives'
import type { ReleaseDate, SeriesId, SeriesName, VolumeNumber } from '~/domain/series/types'
import type { Language } from '~/domain/shared/language'
import { slugify } from '~/utils/slug'

/** How long a description made before the book was out serves before it is
 *  asked again: an announced book is described thinly, and grows a summary
 *  once it is out. One made after it came out is kept for good. */
export const DESCRIPTION_KEPT_DAYS = 60

/** The key a release is kept under: the book it is looked for from, by its
 *  title and first author, the format and the language of the edition. Every
 *  reader, every list and every page that shows the same edition converge on
 *  it. */
export const releaseKeyOf = (
  title: string,
  author: string | undefined,
  format: ReleaseFormat,
  language: BookLanguage,
): string => `${shelfKeyOf(title, author)}--${format}--${language}`

/** The release as a watch, when the web was ever searched for it. */
export const watchOf = (release: Release | undefined): EditionWatch | undefined =>
  release?.checkedAt ? (release as EditionWatch) : undefined

/** Which shown book a description describes: the original, in its language,
 *  while nobody announced the edition; the edition, by its own title, once
 *  found. A description of the other one no longer serves. */
export const describedFromOf = (seed: Pick<ReleaseSeed, 'title' | 'language'>): string =>
  `${slugify(seed.title)}~${seed.language ?? '-'}`

/** The description kept in the app's language, if it describes the book the
 *  seed shows — stale or not. */
export const keptDescriptionOf = (
  release: Pick<Release, 'descriptions'> | undefined,
  seed: Pick<ReleaseSeed, 'title' | 'language'>,
  appLanguage: Language,
): KeptDescription | undefined => {
  const kept = release?.descriptions?.[appLanguage]
  return kept && kept.describedFrom === describedFromOf(seed) ? kept : undefined
}

/** Whether a kept description still serves as it is: for good once it was
 *  made after the book came out, since nothing about a book out changes; for
 *  `DESCRIPTION_KEPT_DAYS` otherwise, so that an announced book is described
 *  again once it is out. A date known only to the month or the year counts
 *  from its last day. */
export const isDescriptionFresh = (
  kept: Pick<KeptDescription, 'describedAt'>,
  now: Date,
  releasedOn?: ReleaseDate,
): boolean =>
  (releasedOn !== undefined &&
    kept.describedAt.toISOString().slice(0, 10) > lastDayOf(releasedOn)) ||
  now.getTime() - kept.describedAt.getTime() < DESCRIPTION_KEPT_DAYS * 86_400_000

/** The release as one reader is shown it, in a list and on its page alike: the
 *  cover a reader picked by hand first, then the edition found, then what the app knew of the book, then what its page
 *  described. The book stays the one shown — its title, format, edition, saga
 *  and date — whatever the description says. A recording has no pages, and
 *  the ISBN of the print is not its own. */
export const releaseViewOf = (
  shown: ReleaseShown,
  release: Pick<Release, 'descriptions' | 'chosenCover' | 'translation'> | undefined,
  appLanguage: Language,
  now: Date,
): ReleaseView => {
  const { seed, found } = shown
  const kept = keptDescriptionOf(release, seed, appLanguage)
  const described = kept?.description
  const book = described?.book
  const heard = shown.releaseFormat === 'audiobook'
  const translated = translatedEditionShown(shown, release)
  const coverUrl = found?.coverUrl ?? translated?.coverUrl ?? seed.coverUrl
  const date = found?.date ?? seed.releasedOn
  const isbn13 = heard
    ? undefined
    : (found?.isbn13 ?? translated?.isbn13 ?? seed.isbn13 ?? book?.isbn13)
  const named =
    translated?.series ??
    shown.series ??
    (book?.series ? { name: book.series.name, volume: book.series.volume } : undefined)
  const author = seed.authors[0] ?? book?.authors[0]
  const series =
    named && seriesOfEdition(named, author, heard ? 'audiobook' : seed.format, shown.language)
  return {
    key: shown.key,
    title: translated?.title ?? seed.title,
    originalTitle: shown.originalTitle,
    authors: seed.authors.length > 0 ? seed.authors : (book?.authors ?? []),
    format: seed.format,
    releaseFormat: shown.releaseFormat,
    language: translated
      ? shown.language
      : (shown.drawnLanguage ?? seed.language ?? shown.language),
    editionLanguage: shown.language,
    originalLanguage: shown.originalLanguage,
    state: shown.state,
    watched: shown.watched,
    ...(date ? { date } : {}),
    ...(isbn13 ? { isbn13 } : {}),
    ...(found?.asin ? { asin: found.asin } : {}),
    ...(release?.chosenCover ? { chosenCoverUrl: release.chosenCover.url } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    // The reader's photo of the original gives way to the translation's cover.
    ...(shown.coverPath && !translated?.coverUrl ? { coverPath: shown.coverPath } : {}),
    ...(book?.coverUrl ? { describedCoverUrl: book.coverUrl } : {}),
    ...(shown.fallbackCoverUrl ? { fallbackCoverUrl: shown.fallbackCoverUrl } : {}),
    ...(series ? { series } : {}),
    ...(book?.publisher ? { publisher: book.publisher } : {}),
    ...(book?.firstPublishedIn ? { firstPublishedIn: book.firstPublishedIn } : {}),
    ...(book?.synopsis ? { synopsis: book.synopsis } : {}),
    ...((book?.genre ?? seed.genre) ? { genre: book?.genre ?? seed.genre } : {}),
    subgenres: book?.subgenres ?? [],
    ...(!heard && book?.pageCount ? { pageCount: book.pageCount } : {}),
    narrators: described?.narrators ?? [],
    ...(described?.durationMinutes ? { durationMinutes: described.durationMinutes } : {}),
    described: kept !== undefined && isDescriptionFresh(kept, now, date),
    ...(found ? { found } : {}),
  }
}

/** The translation a release is drawn as: what a catalogue lists of its book
 *  in the edition's language, while nobody found the edition itself — whose
 *  own title and cover then come first. None when the catalogue lists no
 *  translation, and the original stands in, rightly. */
export const translatedEditionShown = (
  shown: Pick<ReleaseShown, 'found'>,
  release: Pick<Release, 'translation'> | undefined,
): TranslatedEdition | undefined => (shown.found ? undefined : release?.translation?.edition)

/** Whether a release's book is looked up in its edition's language: only in
 *  French, the language a free catalogue (the BnF) answers for, and only with
 *  an author to search it by. */
export const wantsTranslation = (identity: Pick<ReleaseIdentity, 'language' | 'author'>) =>
  identity.language === 'fr' && Boolean(identity.author)

/** The language a book was written in, as its translation's catalogue
 *  corrects it: only for a book labelled in the very language its edition is
 *  awaited in — an English novel a draft sent without its language, taken to
 *  be French — and only when the catalogue names it as the original of a
 *  translation. Undefined when there is nothing to correct. */
export const correctedOriginalLanguage = (
  identity: Pick<ReleaseIdentity, 'originalLanguage' | 'language'>,
  translation: Pick<TranslationLookup, 'originalLanguage'> | undefined,
): BookLanguage | undefined => {
  const written = translation?.originalLanguage
  if (!written || identity.originalLanguage !== identity.language) return undefined
  return written !== identity.originalLanguage ? written : undefined
}

/** One book in one language, whatever the format: the releases of its print
 *  and its recording share one lookup of its translation. */
export const translationWorkOf = (
  identity: Pick<ReleaseIdentity, 'title' | 'author' | 'language'>,
): string => `${shelfKeyOf(identity.title, identity.author)}~${identity.language}`

/** The saga a release is a volume of, in the edition shown: its id built from
 *  the name and first author as a scanned volume's would be, in the edition's
 *  format and language, so its page opens that saga's row and page — the
 *  catalogue already built, or built on first sight from that name and author.
 *  The id stays unknown without an author to key it on. */
export const seriesOfEdition = (
  series: { seriesId?: SeriesId; name: SeriesName; volume?: VolumeNumber },
  author: string | undefined,
  format: BookFormat,
  language: BookLanguage,
): { seriesId?: SeriesId; name: SeriesName; volume?: VolumeNumber } => {
  if (series.seriesId || !author) return series
  return { ...series, seriesId: seriesIdOf(seriesKeyOf(series.name, author, format), language) }
}

/** The covers a release already knows: the one picked for it, its edition's,
 *  and those its descriptions found, each once. */
export const knownCoversOf = (
  release: Pick<Release, 'chosenCover' | 'found' | 'descriptions'>,
): CoverUrl[] => [
  ...new Set(
    [
      release.chosenCover?.url,
      release.found?.coverUrl,
      ...Object.values(release.descriptions ?? {}).map((kept) => kept?.description.book?.coverUrl),
    ].filter((url): url is CoverUrl => url !== undefined),
  ),
]

/** The ISBN a release's covers are sought by: its edition's once found, else
 *  the one a description found. A recording has none of its own. */
export const coverIsbnOf = (
  release: Pick<Release, 'format' | 'found' | 'descriptions'>,
): Isbn13 | undefined =>
  release.format === 'audiobook'
    ? undefined
    : (release.found?.isbn13 ??
      Object.values(release.descriptions ?? {}).find((kept) => kept?.description.book?.isbn13)
        ?.description.book?.isbn13)

/** The covers a reader may pick for a release, each image once, the one drawn
 *  now first: what the release knows, then what the sources found by its ISBN
 *  and for its other editions in its language. */
export const releaseCoverChoicesOf = (
  drawn: CoverUrl | undefined,
  known: readonly CoverUrl[],
  found: CoversFound,
): CoverChoice[] => {
  const offered: CoverChoice[] = []
  const seen = new Set<string>()
  const offer = (source: CoverChoice['source'], url: CoverUrl | undefined) => {
    if (!url || seen.has(url)) return
    seen.add(url)
    offered.push({ source, url, current: url === drawn })
  }
  if (drawn) offer(coverSourceOfAddress(drawn), drawn)
  for (const url of known) offer(coverSourceOfAddress(url), url)
  offer('amazon', found.amazon)
  offer('open-library', found.openLibrary)
  offer('web', found.epagine)
  for (const url of found.otherEditions) offer('other-edition', url)
  return offered
}
