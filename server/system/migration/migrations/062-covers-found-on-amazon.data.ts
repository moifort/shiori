/** The covers found on Amazon on 2026-12-11 for books of a Serbian reader's
 *  shelf that still drew the placeholder after migrations 59 and 61, keyed by
 *  work as those migrations leave the records: title, authors, edition
 *  language and format. Each was read by hand from the edition's Amazon page
 *  and checked against the record — the title, the author, and the ISBN where
 *  the record holds one. Amazon's ISBN address (`images/P`) has none of these
 *  covers, only the product page does. Public bibliographic facts only — no
 *  reader, no record id. Read by migration 62 alone. */

export type EditionFound = {
  coverUrl: string
  /** The edition's ISBN, written only where the record holds none. */
  isbn13?: string
  publisher?: string
  pageCount?: number
}

/** The key a record is looked up by: what it holds, joined. */
export const editionKeyOf = (
  title: string,
  authors: readonly string[],
  language: string | undefined,
  format: string | undefined,
) => [title, authors.join(', '), language ?? '', format ?? ''].join(' | ')

export const AMAZON_EDITIONS: Record<string, EditionFound> = {
  // The record's own ISBN, Srpska književna zadruga's edition.
  'ПЕСМЕ | Бранко Миљковић | sr | book': {
    coverUrl: 'https://m.media-amazon.com/images/I/51+aAIW6lDL._SL1000_.jpg',
    publisher: 'Srpska književna zadruga',
  },
  // Kairos, Sremski Karlovci, 2014: the one edition of the title Amazon lists.
  'Pesme | Miloš Crnjanski | sr | book': {
    coverUrl: 'https://m.media-amazon.com/images/I/71ZscZYxtUL._SL1000_.jpg',
    isbn13: '9788671282352',
    publisher: 'Kairos',
  },
  // Urban Reads, 2016: the Serbian edition of "Ignite Me".
  'Razgori me | Tahere Mafi | sr | book': {
    coverUrl: 'https://m.media-amazon.com/images/I/512rZ9y6gLL._SL1000_.jpg',
    isbn13: '9788689565393',
    publisher: 'Urban Reads',
    pageCount: 341,
  },
  // The record's own ISBN, Atria's edition, too recent for `images/P`.
  'How to Break My Heart | Kat T. Masen | en | book': {
    coverUrl: 'https://m.media-amazon.com/images/I/81yILOI9OyL._SL1000_.jpg',
  },
}
