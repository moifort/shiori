import { CoverUrl } from '~/domain/book/primitives'
import type { CoverUrl as CoverUrlType, Isbn13 } from '~/domain/book/types'
import { createLogger } from '~/system/logger'
import {
  openLibraryCoverOfId,
  probeOpenLibraryImage,
  searchOpenLibrary,
} from '~/system/open-library'
import { isTimeout, USER_AGENT } from '~/utils/fetch'

const logger = createLogger('open-library')

/** The medium size, 180 × ~300 px and around 20 KB. The small one is 58 px tall
 *  and blurs on a Retina list row; the app scales this one down instead. */
const coverUrlOf = (isbn13: Isbn13) => `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg`

/** A slow answer costs the reader a longer scan for a cosmetic field. Past this,
 *  the book is added without a cover rather than kept waiting. */
const LOOKUP_TIMEOUT_MS = 3000

/** Open Library's cover for an ISBN, or undefined when it has none.
 *
 *  Checked once, at scan time, so a library of 300 books never probes 300 URLs.
 *  `default=false` is what makes the check possible: without it a missing cover
 *  answers 200 with a blank 1×1 image, which the app would draw as an empty frame
 *  instead of the placeholder. With it, a missing cover is a 404.
 *
 *  The redirect is not followed. A found cover answers 302 to an archive.org
 *  mirror that takes two seconds to serve; the redirect alone is the answer, in
 *  a fraction of that. The URL kept is the stable one, not the mirror's, and it
 *  carries `default=false` too: a cover that later disappears then fails to load,
 *  and the app falls back to its placeholder rather than a blank frame.
 *
 *  Never throws: a failed lookup is a book without a cover, not a failed scan. */
export const openLibraryCoverOf = async (isbn13: Isbn13): Promise<CoverUrlType | undefined> => {
  const url = `${coverUrlOf(isbn13)}?default=false`
  try {
    const probed = await probeOpenLibraryImage(url, AbortSignal.timeout(LOOKUP_TIMEOUT_MS))
    if (probed === 'missing') return undefined
    if (probed === 'found') return CoverUrl(url)
    logger.warn('Open Library cover lookup failed', { isbn13, status: probed.status })
    return undefined
  } catch (error) {
    // Running out of time is the cutoff above doing its job, not a failure to look into.
    if (isTimeout(error)) logger.info('Open Library cover lookup timed out', { isbn13 })
    else logger.warn('Open Library cover lookup failed', { error, isbn13 })
    return undefined
  }
}

type SearchAnswer = { docs?: { cover_i?: number }[] }

/** Open Library's cover for a work named by its title and author, or undefined
 *  when the search finds none. For a book known by title alone — an author's
 *  bibliography, which the model cannot give ISBNs for.
 *
 *  Asked with the ORIGINAL title: Open Library files a work under it, and finds
 *  "The End of Eternity" where "La Fin de l'Éternité" finds nothing. The cover
 *  is therefore the edition Open Library shows for the work, often the original
 *  one rather than the reader's translation.
 *
 *  Throws when Open Library cannot be reached or answers an error: a whole
 *  bibliography is looked up at once, and the caller stops asking at the first
 *  failure rather than logging and waiting on each of forty. */
export const openLibraryCoverByTitle = async (
  title: string,
  author: string,
): Promise<CoverUrlType | undefined> => {
  const answer = await searchOpenLibrary<SearchAnswer>(
    'search.json',
    { title, author, fields: 'cover_i', limit: '1' },
    AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
  )
  const coverId = answer.docs?.[0]?.cover_i
  return coverId ? CoverUrl(openLibraryCoverOfId(coverId)) : undefined
}

/** What names a book on a spine, to search Open Library with. */
export type PrintedBook = {
  title: string
  author: string
  /** The volume number printed beside a saga's name: without it, a search for
   *  "Naruto" answers volume 33. */
  volume?: number
  /** ISO 639-1, the edition's language: Open Library ranks that edition first. */
  language: string
}

type IsbnAnswer = { docs?: { isbn?: string[] }[] }

/** The ISBNs Open Library files under the work a spine names, every edition and
 *  language mixed, in the order Open Library gives them; empty when it finds
 *  nothing. For a book added from a shelf photo, whose cover is looked up
 *  without the model that would otherwise name its ISBN.
 *
 *  Asked twice at most: by title and author fields first, which finds a volume
 *  by its number ("ONE PIECE 5"), then, when that finds nothing, by a query on
 *  both, which finds a translated title the fields miss ("L'Apprenti assassin").
 *
 *  Never throws: a failed search is a book without a cover, not a failed add. */
export const openLibraryIsbnsOf = async (book: PrintedBook): Promise<string[]> => {
  const title = book.volume ? `${book.title} ${book.volume}` : book.title
  const narrow = { title, author: book.author }
  const broad = { q: `title:(${title}) author:(${book.author})` }
  try {
    const first = await isbnsFound(narrow, book.language)
    return first.length > 0 ? first : await isbnsFound(broad, book.language)
  } catch (error) {
    if (isTimeout(error)) logger.info('Open Library ISBN search timed out', { title: book.title })
    else logger.warn('Open Library ISBN search failed', { error, title: book.title })
    return []
  }
}

const isbnsFound = async (search: Record<string, string>, language: string) =>
  (
    await searchOpenLibrary<IsbnAnswer>(
      'search.json',
      { ...search, lang: language, fields: 'isbn', limit: '1' },
      AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    )
  ).docs?.[0]?.isbn ?? []

/** A work Open Library's search answers, with what tells it from another. */
export type OpenLibraryWork = {
  title: string
  authors: string[]
  isbns: string[]
  /** The median page count of its editions, when any states one. */
  pageCount?: number
}

type WorkAnswer = {
  docs?: {
    title?: string
    author_name?: string[]
    isbn?: string[]
    number_of_pages_median?: number
  }[]
}

/** The works Open Library files under a title and an author, with their
 *  authors as it names them and every ISBN of every edition, in the order it
 *  ranks them. For a book known by title, author and language alone, whose
 *  match the caller checks rather than trusts. Never throws. */
export const openLibraryWorksOf = async (book: PrintedBook): Promise<OpenLibraryWork[]> => {
  const title = book.volume ? `${book.title} ${book.volume}` : book.title
  try {
    const answer = await searchOpenLibrary<WorkAnswer>(
      'search.json',
      {
        title,
        author: book.author,
        lang: book.language,
        fields: 'title,author_name,isbn,number_of_pages_median',
        limit: '5',
      },
      AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    )
    return (answer.docs ?? []).flatMap((doc) =>
      doc.title
        ? [
            {
              title: doc.title,
              authors: doc.author_name ?? [],
              isbns: doc.isbn ?? [],
              ...(doc.number_of_pages_median ? { pageCount: doc.number_of_pages_median } : {}),
            },
          ]
        : [],
    )
  } catch (error) {
    if (isTimeout(error)) logger.info('Open Library work search timed out', { title: book.title })
    else logger.warn('Open Library work search failed', { error, title: book.title })
    return []
  }
}

/** One edition as Open Library records it under its ISBN. */
export type OpenLibraryEdition = {
  title?: string
  pageCount?: number
  publisher?: string
  /** False for a recording or a digital file filed under a work's ISBNs — an
   *  audio CD of "The Stopover" from Brilliance Audio (2026-12-03). */
  printed: boolean
}

/** What a recording or a file calls its format or its house on Open Library. */
const NOT_PRINTED = /audio|\bcd\b|mp3|cassette|e-?book|kindle|digital|electronic/i

/** What Open Library writes for a publisher it does not know. */
const UNKNOWN_PUBLISHER = /^(?:unknown|\[?s\.\s?n\.?\]?|n\/a)$/i

type EditionAnswer = {
  title?: string
  subtitle?: string
  number_of_pages?: number
  publishers?: string[]
  physical_format?: string
}

/** What Open Library records of the edition an ISBN names — its own title,
 *  which a work's ISBN list does not give, so a box set filed under one of its
 *  volumes shows as one. Undefined when it has no record. Never throws. */
export const openLibraryEditionOf = async (
  isbn13: Isbn13,
): Promise<OpenLibraryEdition | undefined> => {
  try {
    const response = await fetch(`https://openlibrary.org/isbn/${isbn13}.json`, {
      headers: { 'user-agent': USER_AGENT },
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    })
    if (response.status === 404) return undefined
    if (!response.ok) {
      logger.warn('Open Library edition lookup failed', { isbn13, status: response.status })
      return undefined
    }
    const edition = (await response.json()) as EditionAnswer
    const publisher = edition.publishers?.find((name) => !UNKNOWN_PUBLISHER.test(name.trim()))
    return {
      ...(edition.title ? { title: edition.title } : {}),
      ...(edition.number_of_pages ? { pageCount: edition.number_of_pages } : {}),
      ...(publisher ? { publisher } : {}),
      printed: ![edition.physical_format, ...(edition.publishers ?? [])].some(
        (said) => said !== undefined && NOT_PRINTED.test(said),
      ),
    }
  } catch (error) {
    if (isTimeout(error)) logger.info('Open Library edition lookup timed out', { isbn13 })
    else logger.warn('Open Library edition lookup failed', { error, isbn13 })
    return undefined
  }
}
