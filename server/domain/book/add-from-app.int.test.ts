import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/config', () => ({ config: () => ({ googleApiKey: 'test-key' }) }))
/** The editions the BnF lists and the ISBNs Open Library files, by title, and
 *  every title either was asked for. */
const bnf: Record<string, unknown[]> = {}
/** The works Open Library's search answers, by title, and its editions by ISBN. */
const works: Record<string, unknown[]> = {}
const editions: Record<string, unknown> = {}
const asked: string[] = []
/** The volume number each search named, BnF and Open Library alike. */
const searched: (number | undefined)[] = []
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async (book: { title: string; volume?: number }) => {
    asked.push(book.title)
    searched.push(book.volume)
    return bnf[book.title] ?? []
  },
}))
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryIsbnsOf: async () => [],
  openLibraryWorksOf: async (book: { title: string; volume?: number }) => {
    asked.push(book.title)
    searched.push(book.volume)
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

const { BookUseCase } = await import('~/domain/book/use-case')
const { CoverUrl, Isbn13, PageCount, Publisher, Synopsis } = await import(
  '~/domain/book/primitives'
)
const { AuthorName, BookTitle } = await import('~/domain/shared/primitives')
const { SeriesName, VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')

const reader = 'reader-1' as UserId
let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  searched.length = 0
  for (const key of Object.keys(bnf)) delete bnf[key]
  for (const key of Object.keys(works)) delete works[key]
  for (const key of Object.keys(editions)) delete editions[key]
  for (const key of Object.keys(isbnCovers)) delete isbnCovers[key]
})

describe('a book added from a screen of the app', () => {
  test('takes the ISBN, pages, publisher, blurb and cover a French catalogue lists', async () => {
    bnf.Circé = [
      {
        isbn13: '9782253934455',
        title: 'Circé',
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

  test('takes no edition from another house than the one the book names', async () => {
    // A reader's « L'Heure du loup » (2026-12-03): Monsieur Toussaint Louverture's
    // 2026 edition, which no free catalogue lists yet, took Milady's 2008 cover.
    bnf["L'Heure du loup"] = [
      { isbn13: '9782811200169', title: "L'heure du loup", publisher: 'Milady', pageCount: 693 },
    ]

    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle("L'Heure du loup"),
      authors: [AuthorName('Robert McCammon')],
      language: 'fr',
      publisher: Publisher('Monsieur Toussaint Louverture'),
    })

    expect(fake.data('books', added.id)?.isbn13).toBeUndefined()
  })

  test('takes no edition too short to be the novel, nor one titled otherwise', async () => {
    bnf['Le Hobbit'] = [
      { isbn13: '9782869679955', title: 'Le Hobbit', publisher: "Vents d'Ouest", pageCount: 71 },
      { isbn13: '9782070612888', title: 'Bilbo le Hobbit', publisher: 'Gallimard', pageCount: 390 },
    ]

    const added = await BookUseCase.addFromApp(reader, {
      title: BookTitle('Le Hobbit'),
      authors: [AuthorName('J.R.R. Tolkien')],
      language: 'fr',
    })

    expect(fake.data('books', added.id)?.isbn13).toBeUndefined()
  })

  test('takes the ISBN Open Library files for an English edition', async () => {
    works['Kim Jiyoung, Born 1982'] = [
      { title: 'Kim Jiyoung, Born 1982', authors: ['Cho Nam-joo'], isbns: ['9781631496707'] },
    ]
    editions['9781631496707'] = { title: 'Kim Jiyoung, Born 1982', pageCount: 176, printed: true }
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

describe('a saga volume added from the app', () => {
  // A comic's volumes are often all titled after their saga: searched by that
  // title, a catalogue answers volume 1 for every volume.
  const saga = seriesKeyOf('Blacksad', 'Juan Díaz Canales', 'comic')
  const blacksad = (number: number) => ({
    title: BookTitle('Blacksad'),
    authors: [AuthorName('Juan Díaz Canales')],
    format: 'comic' as const,
    language: 'fr' as const,
    series: {
      saga,
      name: SeriesName('Blacksad'),
      volume: VolumeNumber(number),
      kind: 'main' as const,
    },
  })
  const firstVolume = '9782205049145'

  test('never takes the ISBN, cover or blurb of a volume the reader holds', async () => {
    await BookUseCase.addFromApp(reader, { ...blacksad(1), isbn13: Isbn13(firstVolume) })
    bnf.Blacksad = [{ isbn13: firstVolume, pageCount: 56, summary: 'Quelque part…' }]
    works.Blacksad = [{ title: 'Blacksad', authors: ['Juan Díaz Canales'], isbns: [firstVolume] }]
    editions[firstVolume] = { title: 'Blacksad', pageCount: 56, printed: true }
    isbnCovers[firstVolume] = 'https://covers.example/blacksad-1.jpg'

    const added = await BookUseCase.addFromApp(reader, blacksad(2))

    const stored = fake.data('books', added.id)
    expect(stored?.isbn13).toBeUndefined()
    expect(stored?.synopsis).toBeUndefined()
    expect(stored?.publishedCoverUrl).toBeUndefined()
  })

  test('asks the catalogues for its own volume', async () => {
    await BookUseCase.addFromApp(reader, blacksad(2))

    expect(asked).toContain('Blacksad')
    expect(searched).not.toContain(undefined)
    expect(searched).toContain(2)
  })

  test('reads the saga once, and only when it looks an edition up', async () => {
    const before = fake.queryReads
    await BookUseCase.addFromApp(reader, { ...blacksad(3), isbn13: Isbn13('9782205053593') })
    const described = fake.queryReads - before
    // A fresh store: the same reads, the saga's other volumes the only addition.
    fake = resetFakeFirestore()

    await BookUseCase.addFromApp(reader, blacksad(3))

    expect(fake.queryReads).toBe(described + 1)
  })
})
