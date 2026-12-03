import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/config', () => ({ config: () => ({ googleApiKey: 'test-key' }) }))
/** The editions the BnF lists, and the ISBNs Open Library files, by title. */
const bnf: Record<string, unknown[]> = {}
const works: Record<string, unknown[]> = {}
const editions: Record<string, unknown> = {}
const asked: string[] = []
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async (book: { title: string }) => {
    asked.push(book.title)
    return bnf[book.title] ?? []
  },
}))
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryIsbnsOf: async () => [],
  openLibraryWorksOf: async (book: { title: string }) => {
    asked.push(book.title)
    return works[book.title] ?? []
  },
  openLibraryEditionOf: async (isbn13: string) => editions[isbn13],
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
}))
/** The published covers by ISBN. */
const isbnCovers: Record<string, string> = {}
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  publishedCoverOf: async (isbn13: string) => isbnCovers[isbn13],
  shelfCoverOf: async () => undefined,
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isCoverGone: async () => false,
  isImageAt: async () => true,
}))

const { bareBooksCompletedByCatalogues } = await import(
  '~/system/migration/migrations/043-bare-books-completed-by-catalogues'
)

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown>) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Madeline Miller'],
    format: 'book',
    media: ['print'],
    language: 'fr',
    origin: { kind: 'discover' },
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  for (const key of Object.keys(bnf)) delete bnf[key]
  for (const key of Object.keys(works)) delete works[key]
  for (const key of Object.keys(editions)) delete editions[key]
  for (const key of Object.keys(isbnCovers)) delete isbnCovers[key]
})

describe('the books added from the app with no ISBN', () => {
  test('take what the catalogue lists, keep their cover, and await their description', async () => {
    seed('Circé', { publishedCoverUrl: 'https://covers.example/kept.jpg' })
    bnf.Circé = [
      {
        isbn13: '9782253934455',
        title: 'Circé',
        publisher: 'Le Livre de poche',
        pageCount: 528,
        summary: 'Hélios…',
      },
    ]
    isbnCovers['9782253934455'] = 'https://covers.example/other.jpg'

    const result = await bareBooksCompletedByCatalogues.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(fake.data('books', 'Circé')).toMatchObject({
      isbn13: '9782253934455',
      pageCount: 528,
      publisher: 'Le Livre de poche',
      synopsis: 'Hélios…',
      publishedCoverUrl: 'https://covers.example/kept.jpg',
      awaitingDescription: true,
    })
  })

  test('take the cover the ISBN found leads to when they had none', async () => {
    seed('Spark of the Everflame', { language: 'en', authors: ['Penn Cole'] })
    works['Spark of the Everflame'] = [
      { title: 'Spark of the Everflame', authors: ['Penn Cole'], isbns: ['9781957514017'] },
    ]
    editions['9781957514017'] = { title: 'Spark of the Everflame', pageCount: 500, printed: true }
    isbnCovers['9781957514017'] = 'https://covers.example/spark.jpg'

    await bareBooksCompletedByCatalogues.migrate({ db: fakeDb() })

    expect(fake.data('books', 'Spark of the Everflame')).toMatchObject({
      isbn13: '9781957514017',
      publishedCoverUrl: 'https://covers.example/spark.jpg',
    })
  })
})

describe('the other books', () => {
  test('are left alone: complete, imported, recorded or nameless', async () => {
    seed('Complete', { isbn13: '9782352943556', genre: 'fantasy' })
    seed('Kindle', { origin: { kind: 'kindle' } })
    seed('Untraced', { origin: undefined })
    seed('Recording', { format: 'audiobook' })
    seed('Nameless', { authors: [] })

    const result = await bareBooksCompletedByCatalogues.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(asked).toEqual([])
  })

  test('with an ISBN but no genre only await their description', async () => {
    seed('Fondation', { isbn13: '9782070360536' })

    await bareBooksCompletedByCatalogues.migrate({ db: fakeDb() })

    expect(asked).toEqual([])
    expect(fake.data('books', 'Fondation')?.awaitingDescription).toBe(true)
  })
})

describe('a saga volume with no ISBN', () => {
  test("is never given another volume's ISBN the catalogue answers by title", async () => {
    seed('tome-1', {
      title: 'Sweet Tooth',
      isbn13: '9782365777148',
      genre: 'comics',
      series: { saga: 'sweet-tooth', name: 'Sweet Tooth', volume: 1, kind: 'main' },
    })
    seed('tome-2', {
      title: 'Sweet Tooth',
      series: { saga: 'sweet-tooth', name: 'Sweet Tooth', volume: 2, kind: 'main' },
    })
    works['Sweet Tooth'] = [
      { title: 'Sweet Tooth', authors: ['Madeline Miller'], isbns: ['9782365777148'] },
    ]
    editions['9782365777148'] = { title: 'Sweet Tooth', pageCount: 200, printed: true }

    await bareBooksCompletedByCatalogues.migrate({ db: fakeDb() })

    expect(fake.data('books', 'tome-2')?.isbn13).toBeUndefined()
  })
})
