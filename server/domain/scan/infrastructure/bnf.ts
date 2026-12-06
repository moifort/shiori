import { Isbn13, PageCount } from '~/domain/book/primitives'
import type { BookLanguage, Isbn13 as Isbn13Value } from '~/domain/book/types'
import type { LibraryEdition } from '~/domain/scan/types'
import { createLogger } from '~/system/logger'
import { addressFromCloudflare, fetchFromAddress } from '~/utils/dns-over-https'
import { isTimeout, USER_AGENT } from '~/utils/fetch'
import { isPresent, optionally } from '~/utils/input'
import { slugify } from '~/utils/slug'

const logger = createLogger('bnf')

/** The catalogue answers in under a second; past this, the grounded lookup
 *  the caller falls back on is the better wait. */
const LOOKUP_TIMEOUT_MS = 5000

/** Enough for every printing of a novel, and for a numbered volume once its
 *  number is in the query. */
const MAX_RECORDS = 50

/** What names a printed book to search the BnF with. */
export type CataloguedBook = {
  title: string
  author: string
  /** The volume number, said only when the volume is titled after its saga:
   *  "One Piece 5" finds volume 5, where "One Piece" alone answers 370 records. */
  volume?: number
}

/** The printed editions the Bibliothèque nationale de France lists for a book,
 *  in the order its catalogue ranks them; empty when it finds none.
 *
 *  The BnF is the French legal deposit: every book printed in France is
 *  recorded there, with its ISBN, its page count, its collection and volume,
 *  and for most recent ones the publisher's blurb. It costs nothing and needs
 *  no key, which is why a French edition is described from it before any paid
 *  web search. Its SRU interface answers UNIMARC records.
 *
 *  Never throws: a catalogue that cannot be reached is a lookup the caller
 *  makes another way. */
export const bnfEditionsOf = async (book: CataloguedBook): Promise<LibraryEdition[]> => {
  const words = `${book.title}${book.volume !== undefined ? ` ${book.volume}` : ''}`
  const query = `bib.title all "${cqlWords(words)}" and bib.author all "${cqlWords(surnameOf(book.author))}"`
  const url = `https://catalogue.bnf.fr/api/SRU?${new URLSearchParams({
    version: '1.2',
    operation: 'searchRetrieve',
    recordSchema: 'unimarcxchange',
    maximumRecords: String(MAX_RECORDS),
    query,
  })}`
  try {
    const response = await answered(url)
    if (!response.ok) {
      logger.warn('BnF lookup failed', { status: response.status, title: book.title })
      return []
    }
    return editionsIn(await response.text())
  } catch (error) {
    // Running out of time is the cutoff above doing its job, not a failure to look into.
    if (isTimeout(error)) logger.info('BnF lookup timed out', { title: book.title })
    else logger.warn('BnF lookup failed', { error, title: book.title })
    return []
  }
}

/** A French translation of a book, as the BnF catalogues one of its printings:
 *  the title it was published under, its ISBN and the French name of its saga. */
export type CataloguedTranslation = {
  title: string
  isbn13?: Isbn13Value
  /** The year the printing came out. */
  year?: number
  series?: { name: string; volume?: number }
  /** The language the book was written in (101 $c), said only by a record
   *  naming it as its original (454 $t): what tells a book of another language
   *  wrongly labelled French. Absent for a language the app does not know. */
  translatedFrom?: BookLanguage
}

/** The French translations the BnF lists of a book written in another
 *  language, most relevant first; empty when it lists none, which for a book
 *  the legal deposit would hold means it was never published in French;
 *  `unreachable` when the catalogue did not answer, which says nothing.
 *
 *  A search by the original title also answers the original itself,
 *  catalogued in English, and other books of the author: `translationsIn`
 *  keeps the translations alone. Free, and never throws. */
export const bnfTranslationsOf = async (original: {
  title: string
  author: string
}): Promise<CataloguedTranslation[] | 'unreachable'> => {
  const query = `bib.title all "${cqlWords(original.title)}" and bib.author all "${cqlWords(surnameOf(original.author))}"`
  const url = `https://catalogue.bnf.fr/api/SRU?${new URLSearchParams({
    version: '1.2',
    operation: 'searchRetrieve',
    recordSchema: 'unimarcxchange',
    maximumRecords: String(MAX_RECORDS),
    query,
  })}`
  try {
    const response = await answered(url)
    if (!response.ok) {
      logger.warn('BnF translation lookup failed', {
        status: response.status,
        title: original.title,
      })
      return 'unreachable'
    }
    return translationsIn(await response.text(), original.title)
  } catch (error) {
    if (isTimeout(error)) logger.info('BnF translation lookup timed out', { title: original.title })
    else logger.warn('BnF translation lookup failed', { error, title: original.title })
    return 'unreachable'
  }
}

/** The French translations of `originalTitle` in an SRU answer, the surest
 *  first. Exported for its tests.
 *
 *  A record counts when its text is in French (101 $a) and either names the
 *  book as its original (454 $t), or says it is translated (101 $c) without
 *  naming what from — "Klara et le soleil" is catalogued so, and the search
 *  found it by the original title. A record naming the book among others is
 *  an omnibus ("L'assassin royal" gathers two novels): kept, but after the
 *  volume of its own, as is a split volume naming the book as the start of a
 *  longer original title ("Fool's fate - The Tawny Man - Livre III"). */
export const translationsIn = (xml: string, originalTitle: string): CataloguedTranslation[] => {
  const wanted = slugify(originalTitle)
  const rankOf = (fields: Map<string, Subfields[]>): number | undefined => {
    if (fields.get('101')?.[0]?.a !== 'fre') return undefined
    if (NOT_PRINTED.test(fields.get('200')?.[0]?.b ?? '')) return undefined
    const originals = (fields.get('454') ?? []).map((translated) => slugify(translated.t ?? ''))
    if (originals.length === 1 && originals[0] === wanted) return 0
    if (originals.some((original) => original.startsWith(`${wanted}-`))) return 1
    if (originals.includes(wanted)) return 2
    const from = fields.get('101')?.[0]?.c
    if (originals.length === 0 && from && from !== 'fre') return 3
    return undefined
  }
  return [...xml.matchAll(/<mxc:record[\s\S]*?<\/mxc:record>/g)]
    .map(([record]) => fieldsOf(record))
    .map((fields) => ({ fields, rank: rankOf(fields) }))
    .filter(
      (ranked): ranked is { fields: Map<string, Subfields[]>; rank: number } =>
        ranked.rank !== undefined,
    )
    .sort((a, b) => a.rank - b.rank)
    .map(({ fields, rank }) => translationOf(fields, rank <= NAMES_ITS_ORIGINAL))
    .filter(isPresent)
}

/** The ranks of a record naming the book as its original: only those say the
 *  title searched is the original's. One without 454 may be found by its own
 *  French title — a French translation the reader holds — and says nothing of it. */
const NAMES_ITS_ORIGINAL = 2

/** The app's languages as UNIMARC codes them (ISO 639-2/B). */
const MARC_LANGUAGES: Record<string, BookLanguage> = {
  fre: 'fr',
  eng: 'en',
  spa: 'es',
  ger: 'de',
  ita: 'it',
  por: 'pt',
  dut: 'nl',
  swe: 'sv',
  pol: 'pl',
  rus: 'ru',
  ukr: 'uk',
  tur: 'tr',
  ara: 'ar',
  jpn: 'ja',
  chi: 'zh',
  kor: 'ko',
}

const translationOf = (
  fields: Map<string, Subfields[]>,
  namesItsOriginal: boolean,
): CataloguedTranslation | undefined => {
  const title = fields.get('200')?.[0]?.a
  if (!title) return undefined
  const isbn13 = isbn13Of(fields.get('010')?.[0]?.a)
  const set = fields.get('461')?.[0]
  const volume = Number.parseInt(set?.v ?? '', 10)
  // 214 is the publication statement since 2016; older records carry 210.
  const imprint = fields.get('214')?.[0] ?? fields.get('210')?.[0]
  const year = Number(/\d{4}/.exec(imprint?.d ?? '')?.[0])
  const translatedFrom = namesItsOriginal
    ? MARC_LANGUAGES[fields.get('101')?.[0]?.c ?? '']
    : undefined
  return {
    title,
    ...(isbn13 ? { isbn13 } : {}),
    ...(year ? { year } : {}),
    ...(translatedFrom && translatedFrom !== 'fr' ? { translatedFrom } : {}),
    ...(set?.t
      ? {
          series: {
            // A record may close the saga's name with its punctuation.
            name: set.t.replace(/[\s.,;:]+$/, ''),
            ...(Number.isFinite(volume) ? { volume } : {}),
          },
        }
      : {}),
  }
}

/** The catalogue's host, whose address is asked of Cloudflare. */
const CATALOGUE_HOST = 'catalogue.bnf.fr'

/** The catalogue answers 403 to a request that names no user agent. */
const headers = { 'user-agent': USER_AGENT }

/** The catalogue's answer, reached at the address Cloudflare's resolver gives.
 *
 *  Cloud Run resolves names through Google Public DNS, and the BnF's two name
 *  servers leave it unanswered most of the time: on 2026-11-07 it answered
 *  SERVFAIL after four seconds, "Name servers did not respond", to four queries
 *  in five, while Cloudflare's resolver answered every one. The platform's
 *  lookup then failed with EAI_AGAIN and turned the free catalogue lookup into
 *  a paid web search; asking it again, even after a pause, failed the same way.
 *  The platform's resolver is used only when Cloudflare gives no address. */
const answered = async (url: string): Promise<Response> => {
  const address = await addressFromCloudflare(CATALOGUE_HOST)
  if (address === undefined)
    return fetch(url, { headers, signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS) })
  return fetchFromAddress(url, address, { timeoutMs: LOOKUP_TIMEOUT_MS, headers })
}

/** The last word of a name, which the catalogue indexes whatever order the
 *  record writes it in: "Oda, Eiichirō" and "Eiichirō Oda" both hold "Oda". */
const surnameOf = (author: string) => author.trim().split(/\s+/).at(-1) ?? author

/** Words a CQL phrase can hold: its own quotes would close it. */
const cqlWords = (text: string) =>
  text
    .replace(/["«»\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** What is not a printed book: a recording, a film, a digital file. */
const NOT_PRINTED = /multimédia|enregistrement|ressource|image animée|musique/i

/** The printed editions in an SRU answer, each with an ISBN. Exported for its
 *  tests: the parsing is where a catalogue's habits show. */
export const editionsIn = (xml: string): LibraryEdition[] =>
  [...xml.matchAll(/<mxc:record[\s\S]*?<\/mxc:record>/g)]
    .map(([record]) => fieldsOf(record))
    .filter((fields) => !NOT_PRINTED.test(fields.get('200')?.[0]?.b ?? ''))
    .map(editionOf)
    .filter(isPresent)

type Subfields = Record<string, string>

const editionOf = (fields: Map<string, Subfields[]>): LibraryEdition | undefined => {
  const isbn13 = isbn13Of(fields.get('010')?.[0]?.a)
  if (!isbn13) return undefined
  const title = fields.get('200')?.[0]
  // 214 is the publication statement since 2016; older records carry 210.
  const imprint = fields.get('214')?.[0] ?? fields.get('210')?.[0]
  const collection = fields.get('225')?.[0]
  const set = fields.get('461')?.[0]
  const edition: LibraryEdition = {
    isbn13,
    title: [title?.a, title?.h, title?.i, title?.e].filter(Boolean).join(' — ') || undefined,
    publisher: imprint?.c,
    year: /\d{4}/.exec(imprint?.d ?? '')?.[0],
    pageCount: optionally(pagesIn(fields.get('215')?.[0]?.a), PageCount),
    collection: collection?.a ?? set?.t,
    // Not the collection's number: a Folio's is its rank in Folio, not a volume.
    volume: title?.h ?? set?.v,
    summary: fields.get('330')?.[0]?.a,
  }
  return Object.fromEntries(
    Object.entries(edition).filter(([, value]) => value !== undefined),
  ) as LibraryEdition
}

/** The page count in a physical description: "1 vol. (521 p.)", "208 p.",
 *  "1 vol. (non paginé [ca 208] p.)" — the last number before "p.". */
export const pagesIn = (description: string | undefined): number | undefined => {
  const pages = /(\d+)\]?\s*p\./.exec(description ?? '')?.[1]
  return pages ? Number(pages) : undefined
}

/** The ISBN-13 of an ISBN as a record writes it: hyphenated, and ten digits
 *  long on anything printed before 2007. */
export const isbn13Of = (raw: string | undefined) => {
  const digits = (raw ?? '').replace(/[^0-9X]/gi, '')
  if (digits.length === 13) return optionally(digits, Isbn13)
  if (digits.length !== 10) return undefined
  const core = `978${digits.slice(0, 9)}`
  const sum = [...core].reduce(
    (total, digit, index) => total + Number(digit) * (index % 2 ? 3 : 1),
    0,
  )
  return optionally(`${core}${(10 - (sum % 10)) % 10}`, Isbn13)
}

/** A record's fields, tag to each occurrence's subfields, the first of each code. */
const fieldsOf = (record: string) => {
  const fields = new Map<string, Subfields[]>()
  for (const [, tag, body] of record.matchAll(
    /<mxc:datafield[^>]*tag="(\d+)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g,
  )) {
    const subfields: Subfields = {}
    for (const [, code, value] of body.matchAll(
      /<mxc:subfield code="(.)">([\s\S]*?)<\/mxc:subfield>/g,
    ))
      subfields[code] ??= decoded(value).trim()
    fields.set(tag, [...(fields.get(tag) ?? []), subfields])
  }
  return fields
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decoded = (text: string) =>
  text.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => ENTITIES[name])
