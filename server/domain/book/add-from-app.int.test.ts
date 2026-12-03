import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/config', () => ({ config: () => ({ googleApiKey: 'test-key' }) }))
/** The editions the BnF lists and the ISBNs Open Library files, by title, and
 *  every title either was asked for. */
const bnf: Record<string, unknown[]> = {}
const openLibrary: Record<string, string[]> = {}
const asked: string[] = []
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async (book: { title: string }) => {
    asked.push(book.title)
    return bnf[book.title] ?? []
  },
}))
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryWorksOf: async () => [],
  openLibraryEditionOf: async () => undefined,
  openLibraryIsbnsOf: async (book: { title: string }) => {
    asked.push(book.title)
    return openLibrary[book.title] ?? []
  },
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

const { BookUseCase } = await import('~/domain/book/use-case')
const { CoverUrl, Isbn13, PageCount, Synopsis } = await import('~/domain/book/primitives')
const { AuthorName, BookTitle } = await import('~/domain/shared/primitives')

const reader = 'reader-1' as UserId
let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  for (const key of Object.keys(bnf)) delete bnf[key]
  for (const key of Object.keys(openLibrary)) delete openLibrary[key]
  for (const key of Object.keys(isbnCovers)) delete isbnCovers[key]
})

describe('a book added from a screen of the app', () => {
  test('takes the ISBN, pages, publisher, blurb and cover a French catalogue lists', async () => {
    bnf.Circé = [
      {
        isbn13: '9782253934455',
        publisher: 'Le Livre de poche',
        pageCount: 528,
        year: '2023',
        summary: 'Fille du dieu Hélios, Circé…',
      },
    ]
    isbnCovers['9782253934455'] = 'https://covers.example/circe.jpg'

    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Circé'),
      authors: [AuthorName('Madeline Miller')],
      language: 'fr',
      origin: { kind: 'discover' },
    })

    expect(fake.data('books', added.id)).toMatchObject({
      isbn13: '9782253934455',
      pageCount: 528,
      publisher: 'Le Livre de poche',
      synopsis: 'Fille du dieu Hélios, Circé…',
      publishedCoverUrl: 'https://covers.example/circe.jpg',
      // No free source knows its genre: its first opening describes it.
      awaitingDescription: true,
    })
  })

  test('takes the ISBN Open Library files for an English edition', async () => {
    openLibrary['Kim Jiyoung, Born 1982'] = ['9781631496707']
    isbnCovers['9781631496707'] = 'https://covers.example/kim.jpg'

    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Kim Jiyoung, Born 1982'),
      authors: [AuthorName('Cho Nam-joo')],
      language: 'en',
      status: 'read',
    })

    expect(fake.data('books', added.id)).toMatchObject({
      isbn13: '9781631496707',
      publishedCoverUrl: 'https://covers.example/kim.jpg',
      awaitingDescription: true,
    })
  })

  test('keeps what the screen sent, and asks nothing of a book it described', async () => {
    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
      isbn13: Isbn13('9782352943556'),
      pageCount: PageCount(781),
      genre: 'fantasy',
      synopsis: Synopsis('Kvothe raconte.'),
      publishedCoverUrl: CoverUrl('https://covers.example/vent.jpg'),
    })

    expect(asked).toEqual([])
    const stored = fake.data('books', added.id)
    expect(stored).toMatchObject({
      isbn13: '9782352943556',
      pageCount: 781,
      synopsis: 'Kvothe raconte.',
      publishedCoverUrl: 'https://covers.example/vent.jpg',
    })
    expect(stored?.awaitingDescription).toBeUndefined()
  })

  test('looks nothing up for a recording or a book with no author', async () => {
    const recording = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Circé'),
      authors: [AuthorName('Madeline Miller')],
      format: 'audiobook',
    })
    const anonymous = await BookUseCase.addFromApp(reader, { title: BookTitle('Carnets') })

    expect(asked).toEqual([])
    expect(fake.data('books', recording.id)?.awaitingDescription).toBeUndefined()
    expect(fake.data('books', anonymous.id)?.awaitingDescription).toBeUndefined()
  })

  test('is saved as sent when no catalogue lists it', async () => {
    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Géopolitique de l’art contemporain'),
      authors: [AuthorName('Nathalie Obadia')],
      language: 'fr',
    })

    const stored = fake.data('books', added.id)
    expect(stored?.isbn13).toBeUndefined()
    expect(stored?.publishedCoverUrl).toBeUndefined()
    expect(stored?.awaitingDescription).toBe(true)
  })
})
