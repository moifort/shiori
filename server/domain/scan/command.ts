import { isbnsInLanguage } from '~/domain/book/business-rules'
import { PageCount } from '~/domain/book/primitives'
import { BookQuery } from '~/domain/book/query'
import type { BookFormat, BookLanguage, Isbn13 as Isbn13Type } from '~/domain/book/types'
import { BookUseCase } from '~/domain/book/use-case'
import {
  editionsToShow,
  inChecklistOrder,
  inReadingOrder,
  isConfirmedEdition,
  isSameAuthor,
  isSamePublisher,
  isSameTitle,
  likeliestEdition,
  MAX_DETECTED_BOOKS,
  searchedQueryOf,
  typedQueryOf,
  withoutRepeats,
  withTypedCandidate,
} from '~/domain/scan/business-rules'
import { bnfEditionsOf } from '~/domain/scan/infrastructure/bnf'
import * as repository from '~/domain/scan/infrastructure/repository'
import {
  authorsFrom,
  candidatesFrom,
  catalogueVolumeFrom,
  coverReadingFrom,
  type Described,
  enrichmentFrom,
  libraryDescriptionFrom,
  shelfBookFrom,
} from '~/domain/scan/parsing'
import { hashImage } from '~/domain/scan/primitives'
import {
  audioCataloguePrompt,
  candidatesPrompt,
  cataloguePrompt,
  editionsPrompt,
  enrichmentPrompt,
  MAX_CANDIDATES,
  shelfPrompt,
  visionPrompt,
} from '~/domain/scan/prompts'
import {
  CANDIDATES_SCHEMA,
  CATALOGUE_SCHEMA,
  type CandidatesOutput,
  type CatalogueOutput,
  EDITIONS_SCHEMA,
  type EditionsOutput,
  ENRICHMENT_SCHEMA,
  type EnrichmentOutput,
  SHELF_SCHEMA,
  type ShelfOutput,
  VISION_SCHEMA,
  type VisionOutput,
} from '~/domain/scan/schemas'
import { STUBBED_SCAN, STUBBED_SHELF } from '~/domain/scan/stub'
import type {
  EditionHints,
  LibraryEdition,
  ScanLanguage,
  ScanResult,
  ScanUsage,
  SeenOnShelf,
  TitleCandidate,
} from '~/domain/scan/types'
import { withoutDuplicateVolumes } from '~/domain/series/business-rules'
import { SeriesCommand } from '~/domain/series/command'
import {
  isAudioSeries,
  SeriesDescription,
  SeriesName,
  seriesIdOf,
} from '~/domain/series/primitives'
import type { SagaKey, Series, SeriesName as SeriesNameValue } from '~/domain/series/types'
import { AuthorName, BookTitle } from '~/domain/shared/primitives'
import type {
  AuthorName as AuthorNameValue,
  BookTitle as BookTitleValue,
} from '~/domain/shared/types'
import { config } from '~/system/config'
import { generate } from '~/system/gemini'
import { type AiStepUsage, summedUsage } from '~/system/gemini/usage'
import { createLogger } from '~/system/logger'
import { isSubscriptionRequired } from '~/system/subscriber-gate'
import { isPresent, optionally as optional } from '~/utils/input'
import { slugify } from '~/utils/slug'

/** What names a printed book to a free catalogue. */
type CataloguedEdition = Pick<
  ScanResult,
  'title' | 'authors' | 'format' | 'language' | 'series' | 'publisher' | 'pageCount'
>

const logger = createLogger('scan')

/** A described book and what describing it cost. */
type Enriched = Described & { usage?: AiStepUsage }

export namespace ScanCommand {
  /** Read a cover and produce a reviewable record.
   *
   *  `cacheHit` is what the quota is metered on: a cover already scanned costs
   *  nothing, so it must not spend anyone's allowance. Only a scan that really
   *  reached Gemini is billed to us, and only that one is billed to the caller.
   */
  export const scanWithCache = async (
    image: Buffer,
    language: ScanLanguage,
  ): Promise<{ result: ScanResult; cacheHit: boolean; usage: ScanUsage }> => {
    // End-to-end runs answer with a fixed book instead of calling Gemini: the
    // models cost money, take seconds and never answer twice the same, none of
    // which a release gate can rely on. Counted as a real scan (cacheHit false)
    // so the quota path stays the one production takes.
    //
    // `import.meta.dev` is compile-time, so this branch is tree-shaken out of a
    // built bundle: no environment variable can turn the stub on in production.
    if (import.meta.dev && config().scanStub)
      return { result: STUBBED_SCAN, cacheHit: false, usage: {} }

    const imageHash = hashImage(image)
    const cached = await repository.findBy(imageHash, language)
    if (cached) return { result: cached.result, cacheHit: true, usage: {} }

    const { result: seen, usage: vision } = await readCover(image, language)
    // Nothing recognized: skip enrichment (pointless) and skip caching, so a
    // fresh attempt on a better photo starts over rather than reusing a miss.
    if (!seen.recognized) return { result: seen, cacheHit: false, usage: { vision } }

    const { result: enriched, regularEdition, usage: enrichment } = await enrich(seen, language)
    // Cached with the rest, so the same cover scanned again probes nothing.
    const result = await withPublishedCover(enriched, regularEdition, language)

    // Best-effort cache: a failed write only costs a re-scan on the next hit.
    repository
      .save({ imageHash, language, result, cachedAt: new Date() })
      .catch((error) => logger.warn('scan cache write failed', { error }))

    // The saga's page and the author's wait for their first opening: the review
    // shows neither, and a reader who never taps them never pays for them.
    return { result, cacheHit: false, usage: { vision, enrichment } }
  }

  /** Read a cover without a web search, for a reader whose lookups would be paid and who has
   *  none left: the cover read, then described from the BnF when it lists the book, its ISBN
   *  and published cover found by the free catalogues. A cover already scanned is served
   *  whole from the cache. What this leaves out is never cached, so the next scan of the
   *  same cover, once lookups are free again, gets the full record. */
  export const scanFromCatalogues = async (
    image: Buffer,
    language: ScanLanguage,
  ): Promise<{ result: ScanResult; cacheHit: boolean; usage: ScanUsage }> => {
    if (import.meta.dev && config().scanStub)
      return { result: STUBBED_SCAN, cacheHit: false, usage: {} }

    const cached = await repository.findBy(hashImage(image), language)
    if (cached) return { result: cached.result, cacheHit: true, usage: {} }

    const { result: seen, usage: vision } = await readCover(image, language)
    if (!seen.recognized) return { result: seen, cacheHit: false, usage: { vision } }
    const { result, usage: enrichment } = await describedWithoutSearch(seen, language)
    return {
      result: result ?? (await withPublishedCover(seen, undefined, language)),
      cacheHit: false,
      usage: { vision, enrichment },
    }
  }

  /** A book already named, described from the free catalogues alone: the BnF's edition and
   *  blurb, then the ISBN and published cover they give. `result` is absent when the BnF
   *  does not describe it, for the caller to leave the book waiting rather than half
   *  written. */
  export const describedWithoutSearch = async (
    seen: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<{ result?: ScanResult; usage?: AiStepUsage }> => {
    if (import.meta.dev && config().scanStub) return { result: STUBBED_SCAN }
    const library = await describedFromLibrary(seen, language, hints)
    if (!library.found) return { usage: library.usage }
    const { result: described, regularEdition } = library.found
    return {
      result: await withPublishedCover(described, regularEdition, language, hints),
      usage: library.usage,
    }
  }

  /** A book named rather than photographed: the reader typed a title, and the
   *  grounded step does the rest, exactly as it does after a cover was read.
   *  Never cached — a typed string has no image to hash and is rarely typed
   *  twice — and always metered as a real scan, since it always calls the model.
   *  The saga's page and the author's wait for their first opening, as a
   *  cover's do. */
  export const lookUpTitle = async (
    title: BookTitleValue,
    language: ScanLanguage,
  ): Promise<{ result: ScanResult; usage: ScanUsage }> => {
    if (import.meta.dev && config().scanStub) return { result: STUBBED_SCAN, usage: {} }

    const typed = typedQueryOf(title)
    const named: ScanResult = {
      recognized: true,
      title: BookTitle(typed.title),
      authors: authorsFrom(typed.author ? [typed.author] : []),
      subgenres: [],
    }
    const {
      result: enriched,
      regularEdition,
      usage: enrichment,
    } = await enrich(named, language, 'typed')
    const result = await withPublishedCover(enriched, regularEdition, language)
    return { result, usage: { enrichment } }
  }

  /** A book already named — its title, author, format and edition language
   *  known, as a volume the release watch announced is — described as a
   *  scanned one is: its summary, genre, pages and ISBN filled in, and its
   *  published cover looked up. Nothing else is built: the saga it belongs to
   *  is already known, and its author's page is left to its first opening,
   *  since the reader is only looking.
   *
   *  A French edition is described from the BnF's catalogue first, which costs
   *  half a thousandth of a euro where the grounded step bills six Google
   *  searches, eight cents. The grounded step runs only when the catalogue
   *  left the book undescribed — see `describedFromLibrary`. */
  export const lookUpEdition = async (
    seen: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<{ result: ScanResult; usage: ScanUsage }> => {
    if (import.meta.dev && config().scanStub) return { result: STUBBED_SCAN, usage: {} }

    const library = await describedFromLibrary(seen, language, hints)
    const described = library.found ?? (await enrich(seen, language, 'cover', hints))
    const { result: enriched, regularEdition } = described
    const result = await withPublishedCover(enriched, regularEdition, language, hints)
    const enrichment = library.found ? library.usage : summedUsage(library.usage, described.usage)
    return { result, usage: { enrichment } }
  }

  /** A book described from the editions the BnF lists for it, with no web
   *  search: the model, ungrounded, picks the edition by its index and writes
   *  the synopsis from the publishers' blurbs. `found` is absent whenever the
   *  grounded step should run instead — and `usage` says what asking cost.
   *
   *  Only a printed French edition is asked about: the BnF is the French legal
   *  deposit, and holds no recording. The description stands only with an
   *  edition picked, and with a synopsis — the catalogue's, or the one the
   *  record already carries, which a lookup that found none leaves in place.
   *  A book never described, with no blurb at the BnF, is looked up on the web,
   *  so it is never left without a summary. */
  const describedFromLibrary = async (
    seen: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<{ found?: Enriched; usage?: AiStepUsage }> => {
    const author = seen.authors[0]
    const edition = seen.language ?? language
    if (!seen.title || !author || edition !== 'fr' || seen.format === 'audiobook') return {}

    const { series } = seen
    const titledAfterSaga = series !== undefined && slugify(series.name) === slugify(seen.title)
    const editions = editionsToShow(
      await bnfEditionsOf({
        title: seen.title,
        author,
        volume: titledAfterSaga ? series.volume : undefined,
      }),
      seen,
      hints,
    )
    if (editions.length === 0) return {}

    try {
      const { value, usage } = await generate<EditionsOutput>({
        step: 'enrichment-library',
        parts: [{ text: editionsPrompt(seen, editions, language, hints) }],
        responseSchema: EDITIONS_SCHEMA,
      })
      const found = libraryDescriptionFrom(value, seen, editions)
      return found ? { usage, found: { ...found, usage } } : { usage }
    } catch (error) {
      // A caller without Premium is refused here first, and told so.
      if (isSubscriptionRequired(error)) throw error
      // The grounded step is asked next; a refusal it shares, it reports.
      logger.warn('library description failed', { error, title: seen.title })
      return {}
    }
  }

  /** A book ticked on a shelf photo, described as a scanned cover is once it
   *  was read: the grounded step and the published cover. Its saga's and
   *  author's pages are left to their first opening, as an Audible import
   *  leaves them: a shelf names twenty books at once, and building both pages
   *  for each doubled what the shelf cost. Never cached: there is no image of
   *  this one book to hash.
   *
   *  Only builds that predate `addDetectedBook` still ask. */
  export const describeDetected = async (
    seen: ScanResult,
    language: ScanLanguage,
  ): Promise<{ result: ScanResult; usage: ScanUsage }> => {
    if (import.meta.dev && config().scanStub) return { result: STUBBED_SCAN, usage: {} }

    const { result: enriched, regularEdition, usage: enrichment } = await enrich(seen, language)
    const result = await withPublishedCover(enriched, regularEdition, language)
    return { result, usage: { enrichment } }
  }

  /** Every book of a shelf photo, read as the cover's first step reads one:
   *  ungrounded, printed text only. Nothing is enriched here — the reader
   *  first says which books they want, and only those are paid for. */
  export const detectBooks = async (
    image: Buffer,
    language: ScanLanguage,
  ): Promise<{ books: SeenOnShelf[]; usage?: AiStepUsage }> => {
    if (import.meta.dev && config().scanStub) return { books: STUBBED_SHELF }

    const { value, usage } = await generate<ShelfOutput>({
      step: 'shelf',
      parts: [
        { inline_data: { mime_type: 'image/jpeg', data: image.toString('base64') } },
        { text: shelfPrompt(language) },
      ],
      responseSchema: SHELF_SCHEMA,
    })
    const read = (value.books ?? []).map(shelfBookFrom).filter(isPresent)
    const books = inChecklistOrder(withoutRepeats(inReadingOrder(read))).slice(
      0,
      MAX_DETECTED_BOOKS,
    )
    if (books.length !== read.length)
      logger.info('shelf books collapsed', { read: read.length, kept: books.length })
    return { books, usage }
  }

  /** The books a typed title may mean, for the reader to pick one before the
   *  full lookup runs. One ungrounded call, so it answers in seconds; the book
   *  picked is then looked up by `lookUpTitle` as "title — author", which names
   *  it without ambiguity. An empty list is an ordinary answer: nothing matched. */
  export const findCandidates = async (
    title: BookTitleValue,
    language: ScanLanguage,
  ): Promise<{ candidates: TitleCandidate[]; usage?: AiStepUsage }> => {
    if (import.meta.dev && config().scanStub)
      return {
        candidates: [
          {
            title: BookTitle(STUBBED_SCAN.title || 'Le Nom du vent'),
            authors: STUBBED_SCAN.authors,
            firstPublishedIn: STUBBED_SCAN.firstPublishedIn,
            seriesName: STUBBED_SCAN.series?.name,
            volume: STUBBED_SCAN.series?.volume,
          },
        ],
      }

    const { value, usage } = await generate<CandidatesOutput>({
      step: 'candidates',
      parts: [{ text: candidatesPrompt(title, language) }],
      responseSchema: CANDIDATES_SCHEMA,
    })
    const candidates = candidatesFrom(value)
    const searched = searchedQueryOf(title)
    const typed: TitleCandidate = {
      title: BookTitle(searched.title),
      authors: authorsFrom(searched.author ? [searched.author] : []),
    }
    return {
      candidates: withTypedCandidate(
        candidates,
        typed,
        searched.author !== undefined,
        MAX_CANDIDATES,
      ),
      usage,
    }
  }

  /** Step 1. Not grounded: the answer is in the image, and letting the model
   *  search here invites it to "correct" a cover it read correctly. */
  const readCover = async (image: Buffer, language: ScanLanguage) => {
    const { value, usage } = await generate<VisionOutput>({
      step: 'vision',
      parts: [
        { inline_data: { mime_type: 'image/jpeg', data: image.toString('base64') } },
        { text: visionPrompt(language) },
      ],
      responseSchema: VISION_SCHEMA,
    })

    return { result: coverReadingFrom(value), usage }
  }

  /** Step 2. Grounded, and the only step that can find a series the cover never
   *  mentioned — which most of them do not. */
  const enrich = async (
    seen: ScanResult,
    language: ScanLanguage,
    source: 'cover' | 'typed' = 'cover',
    hints?: EditionHints,
  ) => {
    const { value, usage } = await generate<EnrichmentOutput>({
      step: 'enrichment',
      parts: [{ text: enrichmentPrompt(seen, language, source, hints) }],
      responseSchema: ENRICHMENT_SCHEMA,
      grounded: true,
    })

    return { ...enrichmentFrom(value, seen, hints), usage }
  }

  /** The published cover of the edition the reader holds, drawn with its regular
   *  edition's cover when it is a special one. A collector's own cover is often a
   *  3D shot of the object, served identically by every source, where the regular
   *  edition shows the same artwork flat. Its own cover stays the fallback, and
   *  a book the grounded step found no ISBN for is sought by its title and
   *  author in its edition's language (`coverOfBook`): keyed on the ISBN alone,
   *  such a book was saved coverless and stayed so. */
  const coverOf = async (
    enriched: ScanResult,
    regularEdition: Isbn13Type | undefined,
    language: ScanLanguage,
  ) => {
    if (regularEdition && regularEdition !== enriched.isbn13) {
      const regularCover = await BookQuery.publishedCoverOf(regularEdition)
      if (regularCover) return regularCover
    }
    return BookQuery.coverOfBook({
      isbn13: enriched.isbn13,
      title: enriched.title,
      author: enriched.authors[0],
      volume: enriched.series?.volume,
      language: enriched.language ?? language,
    })
  }

  /** The ISBN of a printed book the grounded step found none for — told to
   *  leave it null rather than guess, it does so for editions it cannot pin
   *  down: the one a free catalogue lists under its title and author, the
   *  BnF's for a French edition (`likeliestEdition`), else Open Library's first
   *  in its language. Without it the book had no cover and no edition to
   *  refresh from (2026-12-03). No model call, no search billed. Undefined for
   *  a recording, which has no ISBN to find, for a book with no author, too
   *  loose a search, and when no catalogue lists one. Never throws. */
  export const isbnOf = async (
    book: CataloguedEdition,
    language: ScanLanguage,
    taken?: ReadonlySet<string>,
  ): Promise<Isbn13Type | undefined> => (await catalogueEditionOf(book, language, taken))?.isbn13

  /** The edition a free catalogue lists for a printed book, as `isbnOf` finds
   *  it, with what the catalogue says of it: the BnF's record brings its page
   *  count, its publisher and often the publisher's blurb; Open Library's
   *  brings the ISBN alone. No model call, no search billed. Never throws.
   *
   *  The match is `confirmedEditionOf`'s, strict: a guessed ISBN brings another
   *  edition's cover, pages and blurb, and the scan's looser pick gave a reader's
   *  « L'Heure du loup », a 2026 two-volume edition no free catalogue lists yet,
   *  Milady's 2008 cover (2026-12-03). The publisher the scan read stands
   *  against an edition from another house.
   *
   *  `taken` holds the ISBNs of the reader's other volumes of the saga: a
   *  comic's volumes are often all titled after it, and a search by title
   *  answers volume 1 for each. An edition that is one of them is no answer. */
  export const catalogueEditionOf = async (
    book: CataloguedEdition,
    language: ScanLanguage,
    taken?: ReadonlySet<string>,
  ): Promise<LibraryEdition | undefined> => {
    if (!book.title) return undefined
    const found = await confirmedEditionOf(
      {
        title: book.title,
        authors: book.authors,
        format: book.format ?? 'book',
        language: book.language ?? language,
        volume: book.series?.volume,
      },
      { publisher: book.publisher, pageCount: book.pageCount, taken },
    )
    if (found) logger.info('ISBN found by catalogue', { title: book.title, isbn13: found.isbn13 })
    return found
  }

  /** The edition a free catalogue lists for a book known by its title, its
   *  author and its language alone — a Kindle ebook, which carries an ASIN and
   *  no ISBN — but only one that shows itself to be that book
   *  (`isConfirmedEdition`): the same title proper, the same author, an ISBN of
   *  the book's language, its own volume, and for a novel the length of the
   *  text rather than of its comic. Undefined rather than a guess: a wrong ISBN
   *  brings another book's pages and blurb. The BnF first for a French edition,
   *  whose record brings pages, publisher and blurb; else Open Library, each
   *  ISBN read back as its own edition so a box set filed under a volume is
   *  seen for what it is. No model call, no search billed. Never throws.
   *
   *  `seen` is what a scan read of the edition: an edition from another house
   *  than its publisher is not it (`isSamePublisher`), and among the rest the
   *  nearest page count, then the most recent, is taken (`likeliestEdition`).
   *  `taken` holds ISBNs that are known to be other books — the reader's other
   *  volumes of the saga, as for `catalogueEditionOf`: an edition that states
   *  no number passes the volume check, and one of them is no answer. */
  export const confirmedEditionOf = async (
    book: {
      title: string
      authors: readonly string[]
      format: BookFormat
      language: BookLanguage
      volume?: number
    },
    seen: {
      publisher?: ScanResult['publisher']
      pageCount?: ScanResult['pageCount']
      taken?: ReadonlySet<string>
    } = {},
  ): Promise<LibraryEdition | undefined> => {
    const author = book.authors[0]
    if (!author || !book.title || book.format === 'audiobook') return undefined
    const wanted = { ...book, title: book.title }
    const fits = (edition: LibraryEdition) =>
      isConfirmedEdition(edition, wanted) &&
      !seen.taken?.has(edition.isbn13) &&
      isSamePublisher(edition, seen.publisher)
    // A novel's title is its own, "Glint" and not "Glint 2": the number goes in
    // the search only for a drawn volume, titled after its saga. It is still
    // checked against an edition that states one.
    const volume = book.format === 'book' ? undefined : book.volume
    if (book.language === 'fr') {
      const editions = await bnfEditionsOf({ title: book.title, author, volume })
      const found = likeliestEdition(editions.filter(fits), { pageCount: seen.pageCount })
      if (found) return found
    }
    const works = await BookQuery.worksOf({
      title: book.title,
      author,
      volume,
      language: book.language,
    })
    const work = works.find(
      (candidate) =>
        isSameTitle(candidate.title, book.title) && isSameAuthor(candidate.authors, author),
    )
    if (!work) return undefined
    // Three editions read back at most: past them the work's list is other
    // languages and printings, and each read is one more call to a free service.
    const untaken = work.isbns.filter((isbn13) => !seen.taken?.has(isbn13))
    for (const isbn13 of isbnsInLanguage(untaken, book.language).slice(0, 3)) {
      const record = await BookQuery.editionOfIsbn(isbn13)
      if (!record?.printed) continue
      const edition: LibraryEdition = {
        isbn13,
        title: record.title,
        ...(record.publisher ? { publisher: record.publisher } : {}),
      }
      const pageCount = optional(record.pageCount ?? work.pageCount, PageCount)
      if (pageCount) edition.pageCount = pageCount
      if (fits(edition)) return edition
    }
    return undefined
  }

  /** A described book with an ISBN, when the grounded step named none, and
   *  its published cover: see `withIsbnFound` and `coverOf`. */
  const withPublishedCover = async (
    enriched: ScanResult,
    regularEdition: Isbn13Type | undefined,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<ScanResult> => {
    const described = await withIsbnFound(enriched, language, hints)
    return { ...described, coverUrl: await coverOf(described, regularEdition, language) }
  }

  /** A book with the ISBN `isbnOf` finds, when it had none — never one of the
   *  reader's other volumes, the very ISBN the model's answer was stripped of. */
  const withIsbnFound = async (
    enriched: ScanResult,
    language: ScanLanguage,
    hints?: EditionHints,
  ): Promise<ScanResult> => {
    if (enriched.isbn13) return enriched
    const taken = new Set(hints?.siblings.map((sibling) => sibling.isbn13))
    const isbn13 = await isbnOf(enriched, language, taken)
    return isbn13 ? { ...enriched, isbn13 } : enriched
  }

  /** The catalogue call on its own, for a saga named but never described — or
   *  described once and asked again. The series screen runs it for a saga an Audible import named, since an import
   *  describes nothing, and again when the reader asks for a fresh catalogue.
   *
   *  `editionLanguage` is the edition on the shelf, whose catalogue this is:
   *  the volumes out in that language, under their titles there. Absent — a
   *  volume that records no language — the reader's language stands in for
   *  the model, and the catalogue is stored as that of no language, the one
   *  such volumes read.
   *
   *  Never throws: a failed catalogue must not fail the scan that asked for it.
   *  The reader still gets their book, and the saga is catalogued by the next
   *  scan or opening that touches it. An empty catalogue is not stored either:
   *  it would mask the saga as known and stop any later attempt with better
   *  grounding. The empty answer is remembered beside it instead, so the next
   *  opening does not wait on the same call. `usage` says what the call cost whenever it answered, stored or
   *  not. */
  export const catalogueSeries = async (
    saga: SagaKey,
    name: SeriesNameValue,
    author: AuthorNameValue,
    language: ScanLanguage,
    editionLanguage?: BookLanguage,
  ): Promise<{ series?: Series; usage?: AiStepUsage }> => {
    try {
      const { value, usage } = await generate<CatalogueOutput>({
        step: 'catalogue',
        parts: [
          {
            text: isAudioSeries(saga)
              ? audioCataloguePrompt(name, author, language, editionLanguage)
              : cataloguePrompt(name, author, language, editionLanguage),
          },
        ],
        responseSchema: CATALOGUE_SCHEMA,
        grounded: true,
      })

      const volumes = withoutDuplicateVolumes(
        value.volumes.map(catalogueVolumeOrDropped).filter(isPresent),
      )
      if (volumes.length === 0) {
        await SeriesCommand.recordNothingFound({ saga, language: editionLanguage }, new Date())
        return { usage }
      }

      const series = await SeriesCommand.catalogue({
        id: seriesIdOf(saga, editionLanguage),
        saga,
        ...(editionLanguage ? { language: editionLanguage } : {}),
        name: SeriesName(value.name),
        author: AuthorName(value.author),
        description: optional(value.description, SeriesDescription),
        volumes,
        catalogedAt: new Date(),
      } satisfies Series)
      await nameBooksAfter(series)
      return { series, usage }
    } catch (error) {
      // A caller without Premium was refused before anything was asked: the gate working.
      if (isSubscriptionRequired(error)) return {}
      logger.error('series catalogue generation failed', { error, series: name })
      return {}
    }
  }

  /** Every reader's volumes of a saga just catalogued in one edition take the
   *  name that edition's catalogue gives it, as the saga screen shows it — and
   *  only those: the same saga is called otherwise in another language. Those
   *  held unnumbered take the number it lists them at. A failure leaves them
   *  as they were, and the catalogue stands. */
  const nameBooksAfter = async (series: Series) => {
    try {
      await BookUseCase.nameSeries(series.id, series.name, series)
    } catch (error) {
      logger.warn('saga name not written into its books', { error, series: series.id })
    }
  }

  /** One malformed volume drops out rather than losing the whole catalogue,
   *  and the model output that produced it is reported. */
  const catalogueVolumeOrDropped = (raw: CatalogueOutput['volumes'][number]) => {
    try {
      return catalogueVolumeFrom(raw)
    } catch (error) {
      logger.warn('malformed catalogue volume dropped', { error, volume: raw })
      return undefined
    }
  }
}
