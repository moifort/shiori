/** The Laguna editions found on 2026-12-11 for books of a Serbian shelf that
 *  still drew the placeholder once migration 59 gave them their language,
 *  keyed by work as that migration leaves the records: title, authors, edition
 *  language and format. Each was read from the publisher's own page and
 *  confirmed by its author; the two « Noćna škola » volumes, shelved without
 *  an author, were matched by hand to K. Dž. Doerti's, the only series of that
 *  name Laguna prints. Public bibliographic facts only — no reader, no record
 *  id. Read by migration 61 alone. */

export type LagunaEditionFound = {
  isbn13: string
  coverUrl: string
  pageCount: number
  /** The authors as Laguna credits them, for a record shelved without any. */
  authors?: string[]
}

/** The key a record is looked up by: what it holds, joined. */
export const editionKeyOf = (
  title: string,
  authors: readonly string[],
  language: string | undefined,
  format: string | undefined,
) => [title, authors.join(', '), language ?? '', format ?? ''].join(' | ')

export const LAGUNA_EDITIONS: Record<string, LagunaEditionFound> = {
  'Zapisi iz podzemlja | F. M. Dostojevski | sr | book': {
    isbn13: '9788652151875',
    coverUrl:
      'https://laguna.oozmi-cdn.com/images/0eb28486-ac66-4219-86e1-1f183e4fa2f9/Zapisi-iz-podzemlja-w1200.webp',
    pageCount: 194,
  },
  'Ostani sa mnom | Ejmi Doz | sr | book': {
    isbn13: '9788652164400',
    coverUrl:
      'https://laguna.oozmi-cdn.com/images/b9cd85ff-8204-4568-a516-23df580b14f5/Ostani-sa-mnom-w1200.webp',
    pageCount: 264,
  },
  'Artemis Faul - Operacija Arktik | Oven Kolfer | sr | book': {
    isbn13: '9788652156719',
    coverUrl:
      'https://laguna.oozmi-cdn.com/images/4cb3d318-8f14-40de-8097-c146b2b750e4/artemis-faul-operacija-arktik-oin-kolfer-m-w1200.webp',
    pageCount: 248,
  },
  'Noćna škola |  | sr | book': {
    isbn13: '9788652111657',
    coverUrl:
      'https://laguna.oozmi-cdn.com/images/ec5a4643-9e13-4d26-8be8-9072e03d3f1b/nocna-skola-w1200.webp',
    pageCount: 421,
    authors: ['K. Dž. Doerti'],
  },
  'Noćna škola: Završnica |  | sr | book': {
    isbn13: '9788652123285',
    coverUrl:
      'https://laguna.oozmi-cdn.com/images/5460aaf8-e502-42ba-890a-a3230ea950eb/nocna-skola-zavrsnica-k-dz-doerti-m-w1200.webp',
    pageCount: 352,
    authors: ['K. Dž. Doerti'],
  },
}
