import { CoverUrl, Isbn13 } from '~/domain/book/primitives'
import type { CoverUrl as CoverUrlType, Isbn13 as Isbn13Type } from '~/domain/book/types'
import { createLogger } from '~/system/logger'
import { isTimeout, USER_AGENT } from '~/utils/fetch'
import { optionally } from '~/utils/input'
import { withoutAccents } from '~/utils/slug'

const logger = createLogger('laguna')

/** The sitemap index Laguna publishes for search engines: it names the pages
 *  that list every book of its catalogue, about 9,300 in December 2026. */
const SITEMAP_INDEX_URL = 'https://laguna.rs/sitemap/'

/** A day: the catalogue gains a few books a week, and a book missing from a
 *  stale list only waits for the next one. */
const CATALOGUE_TTL_MS = 24 * 60 * 60 * 1000

/** A sitemap page weighs about a megabyte; a book page's head arrives sooner. */
const SITEMAP_TIMEOUT_MS = 8000
const PAGE_TIMEOUT_MS = 4000

/** A book page weighs over a megabyte, its description in the first twenty
 *  kilobytes: past this much, the page is read no further. */
const PAGE_HEAD_BYTES = 64 * 1024

/** How many of the catalogue's pages are read for one book: a title shared by a
 *  few books ("Pesme") is told apart by its author, one page each. */
const PAGES_TRIED = 3

/** What Laguna's own page says of one of its editions. */
export type LagunaEdition = {
  isbn13: Isbn13Type
  coverUrl: CoverUrlType
  authors: string[]
  pageCount?: number
  url: string
}

const CYRILLIC: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'dj',
  е: 'e',
  ж: 'z',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'c',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
}

/** A title or a name as Laguna writes it in its addresses: Serbian Cyrillic in
 *  Latin letters, no diacritics, "đ" as "dj", words joined by hyphens. "Песме"
 *  and "Pesme" are one slug, "Kćerka boginje Meseča" is "kcerka-boginje-meseca". */
export const lagunaSlugOf = (text: string): string =>
  withoutAccents(
    [...text.toLowerCase()]
      .map((letter) => CYRILLIC[letter] ?? letter)
      .join('')
      .replace(/đ/g, 'dj'),
  )
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Whether two words differ by at most one letter: a surname transliterated
 *  twice ("Majer", "Mejer") is one surname. */
const nearlySame = (left: string, right: string): boolean => {
  if (left === right) return true
  if (Math.abs(left.length - right.length) > 1) return false
  let [i, j, edits] = [0, 0, 0]
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      i++
      j++
      continue
    }
    if (++edits > 1) return false
    if (left.length > right.length) i++
    else if (right.length > left.length) j++
    else {
      i++
      j++
    }
  }
  return edits + (left.length - i) + (right.length - j) <= 1
}

/** Whether the author a shelf read is one Laguna credits: a name word of four
 *  letters or more — a surname, not an initial — found in theirs, give or take
 *  a letter of transliteration. A title alone is no match: Laguna lists several
 *  books called "Pesme". */
export const isLagunaAuthor = (author: string, credited: readonly string[]): boolean => {
  const words = (name: string) =>
    lagunaSlugOf(name)
      .split('-')
      .filter((word) => word.length >= 4)
  const theirs = credited.flatMap(words)
  return words(author).some((word) => theirs.some((their) => nearlySame(word, their)))
}

/** The addresses of a title's pages in a catalogue: the page named after it,
 *  then the pages that end with it — a saga's volume is named after its saga
 *  first ("persi-dzekson-4-bitka-za-lavirint"). */
export const lagunaPagesFor = (title: string, urls: readonly string[]): string[] => {
  const slug = lagunaSlugOf(title)
  if (!slug) return []
  const exact = urls.filter((url) => url.endsWith(`/${slug}/`))
  const prefixed = urls.filter((url) => url.endsWith(`-${slug}/`))
  return [...exact, ...prefixed].slice(0, PAGES_TRIED)
}

let catalogue: { readAt: number; urls: Promise<string[]> } | undefined

const fetchText = async (url: string, timeoutMs: number) => {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!response.ok) throw new Error(`laguna.rs answered ${response.status}`)
  return response.text()
}

const locsOf = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1])

const readCatalogue = async (): Promise<string[]> => {
  const index = await fetchText(SITEMAP_INDEX_URL, SITEMAP_TIMEOUT_MS)
  const pages = locsOf(index).filter((url) => url.includes('/sitemap/products/'))
  const lists = await Promise.all(pages.map((page) => fetchText(page, SITEMAP_TIMEOUT_MS)))
  return lists.flatMap(locsOf).filter((url) => url.includes('/proizvodi/knjige/'))
}

/** Every book page of Laguna's catalogue, read once a day per instance and
 *  shared by the lookups running meanwhile. A failed read is not kept: the next
 *  lookup reads again. */
const catalogueUrls = (now = Date.now()): Promise<string[]> => {
  if (catalogue && now - catalogue.readAt < CATALOGUE_TTL_MS) return catalogue.urls
  const urls = readCatalogue()
  catalogue = { readAt: now, urls }
  urls.catch(() => {
    if (catalogue?.urls === urls) catalogue = undefined
  })
  return urls
}

/** Forgets the catalogue read, for tests. */
export const forgetLagunaCatalogue = () => {
  catalogue = undefined
}

/** The head of a book page, up to its description: the rest is never read. */
const pageHeadOf = async (url: string): Promise<string> => {
  const response = await fetch(url, {
    headers: { 'user-agent': USER_AGENT },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  if (!response.ok || !response.body) {
    await response.body?.cancel()
    throw new Error(`laguna.rs answered ${response.status}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let head = ''
  while (head.length < PAGE_HEAD_BYTES) {
    const { done, value } = await reader.read()
    if (done) break
    head += decoder.decode(value, { stream: true })
    if (/"@type":\["Product","Book"\][\s\S]*?<\/script>/.test(head)) break
  }
  await reader.cancel()
  return head
}

type BookJsonLd = {
  '@type'?: string | string[]
  isbn?: string
  image?: string | string[]
  numberOfPages?: number
  author?: { name?: string } | { name?: string }[]
}

/** The edition a book page describes, from the schema.org description Laguna
 *  writes for search engines: its ISBN, its cover, its authors and pages.
 *  Undefined when the page holds none, or one without an ISBN or a cover. */
export const lagunaEditionIn = (html: string, url: string): LagunaEdition | undefined => {
  for (const [, json] of html.matchAll(
    /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
  )) {
    let data: BookJsonLd
    try {
      data = JSON.parse(json) as BookJsonLd
    } catch {
      continue
    }
    const types = [data['@type']].flat()
    if (!types.includes('Book')) continue
    const isbn13 = optionally(data.isbn, Isbn13)
    const coverUrl = optionally([data.image].flat()[0], CoverUrl)
    if (!isbn13 || !coverUrl) return undefined
    const authors = [data.author ?? []]
      .flat()
      .map((author) => author.name)
      .filter((name): name is string => typeof name === 'string' && name.length > 0)
    return {
      isbn13,
      coverUrl,
      authors,
      ...(typeof data.numberOfPages === 'number' && data.numberOfPages > 0
        ? { pageCount: data.numberOfPages }
        : {}),
      url,
    }
  }
  return undefined
}

/** The edition Laguna — the largest Serbian publisher, which prints most of the
 *  translations a Serbian shelf holds — lists for a book known by its title and
 *  author, or undefined when it lists none.
 *
 *  Amazon and Open Library have no cover of a Serbian edition (none of a shelf
 *  of forty, 2026-12-11), and Laguna publishes its catalogue for search engines:
 *  a sitemap of its book pages, and on each page the book's ISBN, authors and a
 *  1200-pixel cover. The title finds the page by its address, the author
 *  confirms it. Free: no key, no account. Never throws. */
export const lagunaEditionOf = async (book: {
  title: string
  author: string
}): Promise<LagunaEdition | undefined> => {
  try {
    const pages = lagunaPagesFor(book.title, await catalogueUrls())
    for (const url of pages) {
      const edition = lagunaEditionIn(await pageHeadOf(url), url)
      if (edition && isLagunaAuthor(book.author, edition.authors)) return edition
    }
    return undefined
  } catch (error) {
    if (isTimeout(error)) logger.info('Laguna lookup timed out', { title: book.title })
    else logger.warn('Laguna lookup failed', { error, title: book.title })
    return undefined
  }
}

/** Laguna's cover for a book known by its title and author. Never throws. */
export const lagunaCoverOf = async (book: {
  title: string
  author: string
}): Promise<CoverUrlType | undefined> => (await lagunaEditionOf(book))?.coverUrl
