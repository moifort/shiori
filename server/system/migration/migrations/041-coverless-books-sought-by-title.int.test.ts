import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/config', () => ({ config: () => ({ googleApiKey: 'test-key' }) }))
/** The editions the BnF lists, and the ISBNs Open Library files, by title. */
const bnf: Record<string, unknown[]> = {}
const works: Record<string, unknown[]> = {}
const editions: Record<string, unknown> = {}
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async (book: { title: string }) => bnf[book.title] ?? [],
}))
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryIsbnsOf: async () => [],
  openLibraryWorksOf: async (book: { title: string }) => works[book.title] ?? [],
  openLibraryEditionOf: async (isbn13: string) => editions[isbn13],
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
}))
/** The published covers by ISBN. */
const isbnCovers: Record<string, string> = {}
/** The covers found by title, and every title asked. */
const titleCovers: Record<string, string> = {}
const asked: string[] = []
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  publishedCoverOf: async (isbn13: string) => isbnCovers[isbn13],
  shelfCoverOf: async (book: { title: string }) => {
    asked.push(book.title)
    return titleCovers[book.title]
  },
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isCoverGone: async () => false,
  isImageAt: async () => true,
}))

const { coverlessBooksSoughtByTitle } = await import(
  '~/system/migration/migrations/041-coverless-books-sought-by-title'
)

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown>) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Isaac Asimov'],
    format: 'book',
    media: ['print'],
    language: 'fr',
    origin: { kind: 'scan' },
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  for (const title of Object.keys(titleCovers)) delete titleCovers[title]
  for (const key of Object.keys(bnf)) delete bnf[key]
  for (const key of Object.keys(works)) delete works[key]
  for (const key of Object.keys(editions)) delete editions[key]
  for (const key of Object.keys(isbnCovers)) delete isbnCovers[key]
})

describe('the books saved with no cover', () => {
  test('take the cover found by their title and author', async () => {
    seed('Fondation', {})
    titleCovers.Fondation = 'https://covers.example/fondation.jpg'

    const result = await coverlessBooksSoughtByTitle.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(fake.data('books', 'Fondation')?.publishedCoverUrl).toBe(
      'https://covers.example/fondation.jpg',
    )
  })

  test('take the ISBN the BnF lists for their publisher, and its cover', async () => {
    seed('Fondation', { publisher: 'Gallimard' })
    bnf.Fondation = [
      { isbn13: '9782070415700', title: 'Fondation', publisher: 'Denoël', pageCount: 280 },
      { isbn13: '9782070360536', title: 'Fondation', publisher: 'Gallimard', pageCount: 251 },
    ]
    isbnCovers['9782070360536'] = 'https://covers.example/folio.jpg'

    const result = await coverlessBooksSoughtByTitle.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(fake.data('books', 'Fondation')).toMatchObject({
      isbn13: '9782070360536',
      publishedCoverUrl: 'https://covers.example/folio.jpg',
    })
    expect(asked).toEqual([])
  })

  test('take the ISBN Open Library files when the BnF lists none', async () => {
    seed('Fille de cendre', {})
    works['Fille de cendre'] = [
      {
        title: 'Fille de cendre',
        authors: ['Isaac Asimov'],
        isbns: ['9780000000002', '9782221252055'],
      },
    ]
    editions['9782221252055'] = { title: 'Fille de cendre', pageCount: 480, printed: true }

    await coverlessBooksSoughtByTitle.migrate({ db: fakeDb() })

    expect(fake.data('books', 'Fille de cendre')?.isbn13).toBe('9782221252055')
  })

  test('leave alone a covered book, a store import, a recording and an authorless one', async () => {
    seed('Covered', { publishedCoverUrl: 'https://covers.example/kept.jpg' })
    seed('Picked', { chosenCover: { source: 'url', url: 'https://covers.example/p.jpg' } })
    seed('Guide', { origin: { kind: 'kindle' } })
    seed('Unknown', { origin: undefined })
    seed('Heard', { format: 'audiobook', media: [] })
    seed('Nameless', { authors: [] })
    for (const title of ['Covered', 'Picked', 'Guide', 'Unknown', 'Heard', 'Nameless'])
      titleCovers[title] = 'https://covers.example/other.jpg'

    const result = await coverlessBooksSoughtByTitle.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(asked).toEqual([])
    expect(fake.data('books', 'Covered')?.publishedCoverUrl).toBe('https://covers.example/kept.jpg')
  })

  test('stay coverless when no source has one', async () => {
    seed('Fille de cendre', {})

    expect(await coverlessBooksSoughtByTitle.migrate({ db: fakeDb() })).toEqual({
      ok: true,
      transformed: 0,
    })
    expect(fake.data('books', 'Fille de cendre')?.publishedCoverUrl).toBeUndefined()
  })
})
