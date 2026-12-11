import { isbnsInLanguage } from '~/domain/book/business-rules'
import { BookFormatValue } from '~/domain/book/primitives'
import type { BookFormat, BookLanguage, BookMedium } from '~/domain/book/types'
import { BOOK_FORMATS } from '~/domain/book/types'
import type {
  DetectedBox,
  EditionHints,
  LibraryEdition,
  ScanResult,
  SeenOnShelf,
} from '~/domain/scan/types'
import { optionally } from '~/utils/input'
import { foldedText } from '~/utils/slug'

/** What the model may say an object is. `ebook` is not a format of the
 *  library — paper or screen is where a book is held, not what it is — but it
 *  is what a cover shown on a reader looks like, so the model keeps the word
 *  and `heldFormatOf` reads it. */
export const SEEN_FORMATS = [...BOOK_FORMATS, 'ebook'] as const

/** The format and media of what was seen: a cover on an e-reader is a book held
 *  on a screen; anything else says nothing of the medium, and the reader's
 *  save files it on paper. Also reads the scans cached when `ebook` was still a
 *  format. */
export const heldFormatOf = (
  seen: string | null | undefined,
): { format?: BookFormat; media?: BookMedium[] } => {
  if (seen === 'ebook') return { format: 'book', media: ['digital'] }
  const format = optionally(seen, BookFormatValue)
  return format ? { format } : {}
}

/** How many books one photo answers at most: a safety net, never a limit a reader meets.
 *  Detection is one ungrounded call whatever the count (about 65 output tokens a book,
 *  ~20 s and ~0.002 EUR for a hundred), and what a book costs later is capped by the
 *  reader's allowance, not here. The net only stops a model answer that loops, repeating
 *  the same spines until its output runs out. Was 30 until 2026-12-09: a 65-book shelf
 *  lost half its books. */
export const MAX_DETECTED_BOOKS = 150

/** Gemini's `box_2d` — `[ymin, xmin, ymax, xmax]` on a 0–1000 grid — as the
 *  fractions the app crops with. Converted here, once, so no client ever learns
 *  the model's convention. A box without area is no box: the book is dropped
 *  rather than drawn as a dot. */
export const boxOf = (box2d: readonly number[]): DetectedBox | undefined => {
  if (box2d.length !== 4 || box2d.some((value) => !Number.isFinite(value))) return undefined
  const [ymin, xmin, ymax, xmax] = box2d.map((value) => Math.min(Math.max(value, 0), 1000) / 1000)
  if (xmax <= xmin || ymax <= ymin) return undefined
  return {
    x: rounded(xmin),
    y: rounded(ymin),
    width: rounded(xmax - xmin),
    height: rounded(ymax - ymin),
  }
}

/** Four decimals: a tenth of a pixel on a 2000 px photo, and no float noise
 *  (0.25 − 0.2 is 0.04999999999999999) shipped through the API. */
const rounded = (value: number) => Math.round(value * 10_000) / 10_000

/** Left to right, top to bottom, as the reader's eye goes along a bookcase.
 *  A book joins the row of the book above it when its vertical centre falls
 *  within that row's first book: spines of uneven height stay on one shelf. */
export const inReadingOrder = <T extends { box: DetectedBox }>(books: readonly T[]): T[] => {
  const rows: T[][] = []
  for (const book of [...books].sort((a, b) => a.box.y - b.box.y)) {
    const row = rows.at(-1)
    const centre = book.box.y + book.box.height / 2
    if (row && centre < row[0].box.y + row[0].box.height) row.push(book)
    else rows.push([book])
  }
  return rows.flatMap((row) => row.sort((a, b) => a.box.x - b.box.x))
}

/** How much of the smaller of two frames the other must cover for both to be one object
 *  read twice. Neighbouring spines touch along an edge, they never share half their area. */
const SAME_OBJECT_OVERLAP = 0.5

const overlapOf = (a: DetectedBox, b: DetectedBox) => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  if (width <= 0 || height <= 0) return 0
  return (width * height) / Math.min(a.width * a.height, b.width * b.height)
}

/** Whether two books of a photo are one: one object framed twice, or one title, volume and
 *  author read on two spines (an author missing on either side does not tell them apart).
 *  Volumes 1 and 2 of a saga are two books; two real copies of one book on a shelf are rare
 *  enough to collapse. */
export const isSameShelfBook = (a: SeenOnShelf, b: SeenOnShelf): boolean => {
  if (overlapOf(a.box, b.box) > SAME_OBJECT_OVERLAP) return true
  if (!a.title || !b.title || foldedText(a.title) !== foldedText(b.title)) return false
  if (a.volume !== b.volume) return false
  const [authorA, authorB] = [a.authors[0], b.authors[0]]
  return !authorA || !authorB || foldedText(authorA) === foldedText(authorB)
}

/** Every book of a photo once. The model is told not to repeat a book and still does, a
 *  spine framed twice or the same title read on two boxes: on 2026-12-09 a shelf answered
 *  about 65 entries. The first one read is kept, completed with whatever its repeat read
 *  that it did not, so the checklist and what « Ajouter » saves agree. */
export const withoutRepeats = (books: readonly SeenOnShelf[]): SeenOnShelf[] => {
  const kept: SeenOnShelf[] = []
  for (const book of books) {
    const index = kept.findIndex((other) => isSameShelfBook(other, book))
    const first = kept[index]
    if (!first) {
      kept.push(book)
      continue
    }
    const named = first.title ? first : { ...first, title: book.title }
    kept[index] = {
      ...book,
      ...Object.fromEntries(Object.entries(named).filter(([, value]) => value !== undefined)),
      authors: named.authors.length > 0 ? named.authors : book.authors,
      box: first.box,
    } as SeenOnShelf
  }
  return kept
}

/** The checklist's order: the books read first, the spines to name after them, each group
 *  in the order of the shelf. An unreadable spine among the named ones only interrupts the
 *  list; at its end it is the one thing left to do. */
export const inChecklistOrder = <T extends { title?: unknown }>(books: readonly T[]): T[] => [
  ...books.filter(({ title }) => title !== undefined),
  ...books.filter(({ title }) => title === undefined),
]

/** The separator the app puts between a picked title and its author. */
const TYPED_AUTHOR_SEPARATOR = ' — '

/** A typed title and the author the app names beside it. Picking a candidate,
 *  or adding a book from a saga or author page, asks "La Horde du Contrevent —
 *  Alain Damasio": the author tells the book apart, but is no part of its
 *  title. Handed over whole, the model kept the string as the title, and the
 *  record no longer matched the same book scanned on a shelf later. */
export const typedQueryOf = (query: string): { title: string; author?: string } => {
  const at = query.lastIndexOf(TYPED_AUTHOR_SEPARATOR)
  const title = query.slice(0, at).trim()
  const author = query.slice(at + TYPED_AUTHOR_SEPARATOR.length).trim()
  return at > 0 && title && author ? { title, author } : { title: query }
}

/** A title and author as the reader typed them into the search, split at the
 *  last spaced dash — "Le mensonge suffit - Christopher Bouix" — whichever dash
 *  their keyboard made. A hyphen inside a word ("Spider-Man") is no separator. */
export const searchedQueryOf = (query: string): { title: string; author?: string } => {
  const separators = [...query.matchAll(/\s[-–—]\s/g)]
  const last = separators.at(-1)
  if (last?.index === undefined) return { title: query.trim() }
  const title = query.slice(0, last.index).trim()
  const author = query.slice(last.index + last[0].length).trim()
  return title && author ? { title, author } : { title: query.trim() }
}

/** The candidates offered for a typed search, with what the reader typed among
 *  them unless one already bears that title. The candidates come from a model
 *  that does not search the web: a book too recent for it is missing, or worse
 *  "corrected" into one that does not exist — "Le mensonge suffit" came back as
 *  "Le mensonge". The typed book leads when the reader named its author too,
 *  since they then know exactly what they want; it trails otherwise, as typing
 *  from memory is often wrong. Either way it is never cut by the `limit`. */
export const withTypedCandidate = <Candidate extends { title: string }>(
  candidates: Candidate[],
  typed: Candidate,
  authorNamed: boolean,
  limit: number,
): Candidate[] => {
  if (candidates.some(({ title }) => foldedText(title) === foldedText(typed.title)))
    return candidates.slice(0, limit)
  const kept = candidates.slice(0, limit - 1)
  return authorNamed ? [typed, ...kept] : [...kept, typed]
}

/** Past this many editions, the prompt grows and the right one is no likelier
 *  to be among them: the catalogue ranks the closest first. */
export const EDITIONS_SHOWN = 25

/** The editions shown to the model: never one the reader holds as another
 *  volume, and only this volume's when the catalogue numbers any of them. */
export const editionsToShow = (
  editions: readonly LibraryEdition[],
  seen: Pick<ScanResult, 'series'>,
  hints: EditionHints | undefined,
): LibraryEdition[] => {
  const siblings = new Set(hints?.siblings.map((sibling) => sibling.isbn13))
  const kept = editions.filter((edition) => !siblings.has(edition.isbn13))
  const volume = seen.series?.volume
  const numbered = kept.filter((edition) => Number.parseInt(edition.volume ?? '', 10) === volume)
  return (numbered.length > 0 ? numbered : kept).slice(0, EDITIONS_SHOWN)
}

/** The edition a book the grounded step found no ISBN for most likely is,
 *  among those a free catalogue lists under its title and author: this volume's
 *  when the catalogue numbers them (`editionsToShow`), the publisher the scan
 *  named when one matches, the page count nearest the scan's, then the most
 *  recent. Possibly another printing of the same text — the cover and the
 *  facts an ISBN leads to are still this book's, where no ISBN left it with
 *  none (2026-12-03, « Fondation » and « Fille de cendre »). */
export const likeliestEdition = (
  editions: readonly LibraryEdition[],
  seen: Pick<ScanResult, 'series' | 'publisher' | 'pageCount'>,
  hints?: EditionHints,
): LibraryEdition | undefined => {
  const shown = editionsToShow(editions, seen, hints)
  const publisher = seen.publisher ? foldedText(seen.publisher) : undefined
  const byPublisher = (edition: LibraryEdition) => {
    if (!publisher || !edition.publisher) return false
    const theirs = foldedText(edition.publisher)
    return theirs.includes(publisher) || publisher.includes(theirs)
  }
  const sameHouse = shown.filter(byPublisher)
  const pool = sameHouse.length > 0 ? sameHouse : shown
  const pagesOff = (edition: LibraryEdition) =>
    seen.pageCount && edition.pageCount
      ? Math.abs(Number(edition.pageCount) - Number(seen.pageCount))
      : Number.POSITIVE_INFINITY
  return pool.toSorted(
    (a, b) => pagesOff(a) - pagesOff(b) || Number(b.year ?? 0) - Number(a.year ?? 0),
  )[0]
}

/** The articles a catalogue may keep or drop at the head of a title: "The Fine
 *  Print" is filed as "Fine Print", "L'Assassineuse" as "Assassineuse". */
const LEADING_ARTICLE = /^(?:the|an?|les?|la|l'|un|une|des|der|die|das|el|los|las|il|lo)\s*/

/** A title as two catalogues can be held to agree on it: accents, case and
 *  punctuation set aside, a leading article dropped, and only the title proper —
 *  what follows a colon or a dash is a subtitle one catalogue keeps and another
 *  drops ("Caught Up : Windy City Book 3", "Indiana — roman"). */
export const titleProperOf = (title: string): string =>
  foldedText(title.split(/\s+[:—–]\s+|\s*:\s+/)[0] ?? title)
    .replace(/[’`]/g, "'")
    .replace(LEADING_ARTICLE, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

/** Whether a catalogue's title names the same book as the reader's. */
export const isSameTitle = (theirs: string | undefined, ours: string): boolean =>
  theirs !== undefined &&
  titleProperOf(theirs) !== '' &&
  titleProperOf(theirs) === titleProperOf(ours)

/** Below this many pages a printed edition of a novel is an adaptation — a
 *  comic, an abridged reader — rather than the text: « Le Hobbit » in 71 pages
 *  is Vents d'Ouest's comic (2026-12-03). */
export const MIN_PROSE_PAGES = 120

/** What a box set or an omnibus calls itself: several books under one ISBN. */
const OMNIBUS =
  /\b(?:box(?:ed)?\s*set|books?\s*set|collection|coffret|int[ée]grale|omnibus|vol(?:umes?|s)?\.?\s*\d+\s*[-–à]\s*\d+|tomes?\s*\d+\s*[-–à]\s*\d+)\b/i

/** What a catalogue edition must show to be taken as a book's own when nothing
 *  but its title, author and language is known of it — a Kindle ebook, which
 *  carries an ASIN and no ISBN. A wrong ISBN is worse than none: it brings
 *  another book's pages, publisher and blurb. So the title proper must agree,
 *  the ISBN must be of the book's language, an omnibus is never one volume, a
 *  numbered volume must carry its own number, and a novel's edition must be
 *  long enough to be the text rather than its comic. The author is the
 *  search's own condition and is checked where the catalogue answers it. */
export const isConfirmedEdition = (
  edition: LibraryEdition,
  book: { title: string; format: BookFormat; volume?: number; language: BookLanguage },
): boolean => {
  if (!isSameTitle(edition.title, book.title)) return false
  if (OMNIBUS.test(edition.title ?? '')) return false
  if (isbnsInLanguage([edition.isbn13], book.language).length === 0) return false
  if (book.volume !== undefined && edition.volume !== undefined) {
    if (Number.parseInt(edition.volume, 10) !== book.volume) return false
  }
  if (book.format === 'book' && (edition.pageCount ?? 0) < MIN_PROSE_PAGES) return false
  return true
}

/** The last word of a name, folded: what two catalogues agree on whatever
 *  order or initials they write a name in ("R.F. Kuang", "Kuang, Rebecca F."). */
const surnameOf = (name: string): string => {
  const [last, first] = name.split(',').map((part) => part.trim())
  const ordered = first && last ? `${first} ${last}` : name
  return (
    foldedText(ordered)
      .split(/[\s.]+/)
      .filter(Boolean)
      .at(-1) ?? ''
  )
}

/** Whether one of the names a catalogue credits is the book's author. */
export const isSameAuthor = (credited: readonly string[], author: string): boolean => {
  const wanted = surnameOf(author)
  return wanted !== '' && credited.some((name) => surnameOf(name) === wanted)
}

/** Whether a catalogue edition can be the one whose cover named `publisher`:
 *  the same house, or the collection the house prints it in (« Folio » is
 *  Gallimard's). Either side unknown says nothing against it. A cover that
 *  names its publisher rules out every other house's printing, whose cover is
 *  another (2026-12-03). */
export const isSamePublisher = (
  edition: Pick<LibraryEdition, 'publisher' | 'collection'>,
  publisher: string | undefined,
): boolean => {
  const ours = publisher ? foldedText(publisher) : ''
  const theirs = [edition.publisher, edition.collection]
    .filter((name): name is string => Boolean(name))
    .map(foldedText)
    .filter(Boolean)
  if (!ours || theirs.length === 0) return true
  return theirs.some((name) => name.includes(ours) || ours.includes(name))
}

/** The language a shelf book whose spine named none is presumed in: the one
 *  most of the photo's other spines are printed in, else the one most of the
 *  reader's library is in. A shelf holds one reader's books, and a Serbian
 *  shelf's unreadable spine is far likelier Serbian than in the language the
 *  phone is set to — that guess made a Serbian library half English
 *  (2026-12-11). Undefined when neither says, and only then does the reader's
 *  app language stand in. A tie goes to the language seen first. */
export const presumedShelfLanguage = (
  photo: readonly (BookLanguage | undefined)[],
  library: readonly (BookLanguage | undefined)[],
): BookLanguage | undefined => mostCommon(photo) ?? mostCommon(library)

const mostCommon = (languages: readonly (BookLanguage | undefined)[]): BookLanguage | undefined => {
  const counts = new Map<BookLanguage, number>()
  for (const language of languages)
    if (language) counts.set(language, (counts.get(language) ?? 0) + 1)
  let best: BookLanguage | undefined
  for (const [language, count] of counts)
    if (best === undefined || count > (counts.get(best) ?? 0)) best = language
  return best
}
