import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/config', () => ({ config: () => ({ googleApiKey: 'test-key' }) }))
/** The editions the BnF lists, by title. */
const bnf: Record<string, unknown[]> = {}
/** The works Open Library's search answers, by title, and its editions by ISBN. */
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

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown> = {}) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Sarah J. Maas'],
    format: 'book',
    media: ['digital'],
    language: 'fr',
    status: 'to-read',
    hidden: false,
    subgenres: [],
    narrators: [],
    addedAt: new Date('2026-11-01'),
    kindleAsin: `B0${id.length}`,
    kindleCoverUrl: 'https://m.media-amazon.com/kindle.jpg',
    origin: { kind: 'kindle' },
    awaitingCatalogue: true,
    ...extra,
  })

const run = () => BookUseCase.completeFromCatalogues(60_000, Date.now(), 0)

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  for (const table of [bnf, works, editions, isbnCovers])
    for (const key of Object.keys(table)) delete table[key]
})

describe('a Kindle ebook awaiting the catalogues', () => {
  test('takes the French edition the BnF confirms, and keeps its Kindle cover', async () => {
    seed('L’Assassineuse')
    bnf['L’Assassineuse'] = [
      // The comic of the same name, too short to be the novel.
      { isbn13: '9782869679955', title: 'L’Assassineuse', pageCount: 71 },
      {
        isbn13: '9782017202226',
        title: "L'assassineuse",
        publisher: 'le Livre de poche jeunesse',
        pageCount: 538,
        summary: 'Célène…',
      },
    ]

    expect(await run()).toEqual({ looked: 1, completed: 1, failed: 0 })

    const book = fake.data('books', 'L’Assassineuse')
    expect(book).toMatchObject({
      isbn13: '9782017202226',
      pageCount: 538,
      publisher: 'le Livre de poche jeunesse',
      synopsis: 'Célène…',
      kindleCoverUrl: 'https://m.media-amazon.com/kindle.jpg',
    })
    expect(book?.awaitingCatalogue).toBeUndefined()
    expect(book?.publishedCoverUrl).toBeUndefined()
  })

  test('takes the English edition Open Library confirms by its own record', async () => {
    seed('The Pumpkin Spice Café', { language: 'en', authors: ['Laurie Gilmore'] })
    works['The Pumpkin Spice Café'] = [
      {
        title: 'The Pumpkin Spice Café',
        authors: ['Laurie Gilmore'],
        isbns: ['9781637996720', '9780008759827'],
      },
    ]
    editions['9781637996720'] = {
      title: 'Dream Harbor Vol. 1-3, Collection 3 Books Set',
      pageCount: 1100,
      printed: true,
    }
    editions['9780008759827'] = {
      title: 'The Pumpkin Spice Café',
      pageCount: 384,
      publisher: 'HarperCollins',
      printed: true,
    }

    await run()

    expect(fake.data('books', 'The Pumpkin Spice Café')).toMatchObject({
      isbn13: '9780008759827',
      pageCount: 384,
      publisher: 'HarperCollins',
    })
  })

  test('takes nothing from another author’s work or a recording', async () => {
    seed('The Stopover', { language: 'en', authors: ['T L Swan'] })
    seed('Caught Up', { language: 'en', authors: ['Liz Tomforde'] })
    works['The Stopover'] = [
      { title: 'The Stopover', authors: ['T L Swan'], isbns: ['9781799709381'] },
    ]
    editions['9781799709381'] = { title: 'The Stopover', pageCount: 523, printed: false }
    works['Caught Up'] = [
      { title: 'Caught Up', authors: ['Amanda Quick'], isbns: ['9781399728591'] },
    ]
    editions['9781399728591'] = { title: 'Caught Up', pageCount: 470, printed: true }

    expect(await run()).toEqual({ looked: 2, completed: 0, failed: 0 })

    for (const id of ['The Stopover', 'Caught Up']) {
      const book = fake.data('books', id)
      expect(book?.isbn13).toBeUndefined()
      // Asked once: the flag leaves even when nothing was confirmed.
      expect(book?.awaitingCatalogue).toBeUndefined()
    }
  })

  test('keeps what the reader wrote, and takes the cover its ISBN leads to when it had none', async () => {
    seed('Elle et lui', {
      authors: ['George Sand'],
      kindleCoverUrl: undefined,
      publisher: 'Mon éditeur',
    })
    bnf['Elle et lui'] = [
      { isbn13: '9791041418220', title: 'Elle et lui', pageCount: 246, publisher: 'Points' },
    ]
    isbnCovers['9791041418220'] = 'https://covers.example/elle.jpg'

    await run()

    expect(fake.data('books', 'Elle et lui')).toMatchObject({
      isbn13: '9791041418220',
      pageCount: 246,
      publisher: 'Mon éditeur',
      publishedCoverUrl: 'https://covers.example/elle.jpg',
    })
  })
})

describe('a Kindle volume of a saga awaiting the catalogues', () => {
  test('never takes the ISBN of another volume the reader holds', async () => {
    const series = (volume: number) => ({
      id: 'blue-lock--muneyuki-kaneshiro~manga~fr',
      saga: 'blue-lock--muneyuki-kaneshiro~manga',
      name: 'Blue Lock',
      volume,
      kind: 'main',
    })
    const firstVolume = '9782382620557'
    seed('Blue Lock 1', {
      title: 'Blue Lock',
      authors: ['Muneyuki Kaneshiro'],
      format: 'manga',
      series: series(1),
      isbn13: firstVolume,
      awaitingCatalogue: undefined,
    })
    seed('Blue Lock 2', {
      title: 'Blue Lock',
      authors: ['Muneyuki Kaneshiro'],
      format: 'manga',
      series: series(2),
    })
    // The BnF's record of volume 1 states no number: nothing tells it apart.
    bnf['Blue Lock'] = [
      { isbn13: firstVolume, title: 'Blue Lock', pageCount: 192, summary: 'Isagi…' },
    ]

    await run()

    const book = fake.data('books', 'Blue Lock 2')
    expect(book?.isbn13).toBeUndefined()
    expect(book?.synopsis).toBeUndefined()
    expect(book?.awaitingCatalogue).toBeUndefined()
  })
})

describe('the pass', () => {
  test('asks nothing of a book not flagged', async () => {
    seed('Indiana', { awaitingCatalogue: undefined, authors: ['George Sand'] })

    expect(await run()).toEqual({ looked: 0, completed: 0, failed: 0 })
    expect(asked).toEqual([])
  })

  test('stops when its time is spent, and the next run picks up the rest', async () => {
    seed('Un')
    seed('Deux')

    expect(await BookUseCase.completeFromCatalogues(0, Date.now(), 0)).toEqual({
      looked: 0,
      completed: 0,
      failed: 0,
    })
    expect(fake.data('books', 'Un')?.awaitingCatalogue).toBe(true)

    expect((await run()).looked).toBe(2)
    expect(fake.data('books', 'Deux')?.awaitingCatalogue).toBeUndefined()
  })
})

describe('a printed book with its ISBN awaiting the catalogues', () => {
  const printed = {
    media: ['print'],
    kindleAsin: undefined,
    kindleCoverUrl: undefined,
    origin: undefined,
    isbn13: '9782752300591',
  }

  test('takes the pages, publisher and cover its own ISBN is filed with, and nothing else', async () => {
    seed('Old Boy', { ...printed, title: 'Old Boy', publisher: 'Kabuto' })
    editions['9782752300591'] = {
      title: 'Old boy 3',
      pageCount: 208,
      publisher: 'Naban',
      printed: true,
    }
    isbnCovers['9782752300591'] = 'https://covers.example/oldboy.jpg'

    expect(await run()).toEqual({ looked: 1, completed: 1, failed: 0 })

    const book = fake.data('books', 'Old Boy')
    expect(book).toMatchObject({
      isbn13: '9782752300591',
      pageCount: 208,
      publisher: 'Kabuto',
      publishedCoverUrl: 'https://covers.example/oldboy.jpg',
    })
    expect(book?.awaitingCatalogue).toBeUndefined()
    // Read by its ISBN: no search by title.
    expect(asked).toEqual([])
  })

  test('takes nothing from a recording filed under its ISBN', async () => {
    seed('Dune', {
      ...printed,
      title: 'Dune',
      isbn13: '9780441013593',
      publishedCoverUrl: 'https://c/x.jpg',
    })
    editions['9780441013593'] = { title: 'Dune', pageCount: 900, printed: false }

    expect(await run()).toEqual({ looked: 1, completed: 0, failed: 0 })
    expect(fake.data('books', 'Dune')?.pageCount).toBeUndefined()
  })
})
