import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { CoverUrl as CoverUrlType, Isbn13 as Isbn13Type } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { SpendCapReached } from '~/system/gemini/spend-cap'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
// Searches are paid unless a test says otherwise: that is when a lookup spends the reader's
// allowance, and the case these tests were written for.
const freeSearches = false
mock.module('~/system/gemini/free-searches', () => ({ freeSearchesLeft: async () => freeSearches }))
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))
mock.module('~/system/config', () => ({
  // The reader subscribes: there is no free plan, so every scan is a subscriber's.
  config: () => ({ googleApiKey: 'test-key', premiumUserIds: ['reader-1'] }),
}))

/** Queued Gemini answers, consumed in call order. An Error is thrown. */
let answers: unknown[] = []
mock.module('~/system/gemini', () => ({
  generate: async ({ step }: { step: string }) => {
    const value = answers.shift()
    if (value === undefined) throw new Error(`no queued answer for step "${step}"`)
    if (value instanceof Error) throw value
    return { value, usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 0, searches: 1 } }
  },
}))
/** The published covers by ISBN, and the stored covers that no longer load. */
const publishedCovers: Record<string, string> = {}
const goneCovers = new Set<string>()
const probed: string[] = []
/** The covers Open Library leads to, by the title asked, and every search made. */
const shelfCovers: Record<string, string> = {}
const shelfSearches: { title: string; author: string; volume?: number; language: string }[] = []
/** What the cover picker finds: both sources by ISBN, and the other editions
 *  by title, with every title searched. */
const isbnCovers: Record<string, { amazon?: string; openLibrary?: string }> = {}
const otherEditionCovers: Record<string, string[]> = {}
const editionSearches: { title: string; isbn13?: string }[] = []
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  publishedCoverOf: async (isbn13: string) => publishedCovers[isbn13],
  isbnCoversOf: async (isbn13: string) => isbnCovers[isbn13] ?? {},
  otherEditionCoversOf: async (book: { title: string; isbn13?: string }) => {
    editionSearches.push({ title: book.title, isbn13: book.isbn13 })
    return otherEditionCovers[book.title] ?? []
  },
  shelfCoverOf: async (book: {
    title: string
    author: string
    volume?: number
    language: string
  }) => {
    shelfSearches.push(book)
    return shelfCovers[book.title]
  },
  isCoverGone: async (url: string) => {
    probed.push(url)
    return goneCovers.has(url)
  },
  isImageAt: async (url: string) => !url.includes('shoparize'),
}))
// Open Library is a network call: without this mock the test reaches it, or not, depending
// on whether another file mocked it first in the same run (mock.module is process-wide).
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryWorksOf: async () => [],
  openLibraryEditionOf: async () => undefined,
  openLibraryIsbnsOf: async () => [],
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
}))

// The scan photo is signed by the real object store, which needs a bucket.
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async (path: string) => `https://fake.store/${path}` }),
}))

const { BookUseCase } = await import('~/domain/book/use-case')
const { BookCommand } = await import('~/domain/book/command')
const { BookQuery } = await import('~/domain/book/query')
const { ObjectPath, SignedUrl } = await import('~/system/object-store/primitives')
const { BookId, CoverUrl, Isbn13, Publisher, Synopsis } = await import('~/domain/book/primitives')
const { monthOf } = await import('~/domain/quota/business-rules')
const { AuthorName, BookTitle } = await import('~/domain/shared/primitives')
const { SeriesName, VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')

const reader = 'reader-1' as UserId
let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  answers = []
  for (const isbn of Object.keys(publishedCovers)) delete publishedCovers[isbn]
  goneCovers.clear()
  probed.length = 0
  for (const title of Object.keys(shelfCovers)) delete shelfCovers[title]
  shelfSearches.length = 0
  for (const isbn of Object.keys(isbnCovers)) delete isbnCovers[isbn]
  for (const title of Object.keys(otherEditionCovers)) delete otherEditionCovers[title]
  editionSearches.length = 0
})

const spent = () =>
  (fake.data('ai-quotas', `${reader}~${monthOf(new Date())}`) as { scans: number } | null)?.scans ??
  0

const aBook = (facts: { isbn13?: Isbn13Type; publishedCoverUrl?: CoverUrlType } = {}) =>
  BookCommand.add(reader, {
    title: BookTitle('Le Nom du vent'),
    authors: [AuthorName('Patrick Rothfuss')],
    synopsis: Synopsis('An old summary.'),
    status: 'reading',
    ...facts,
  })

describe('bringing a record up to date', () => {
  test('rewrites what describes the work, keeps what names it, and spends one scan', async () => {
    const book = await aBook()
    answers = [
      {
        title: 'The Name of the Wind',
        authors: ['Someone Else'],
        synopsis: 'A fresh summary.',
        genre: 'fantasy',
        subgenres: ['fantasy épique'],
        pageCount: 662,
      },
    ]

    const refreshed = await BookUseCase.refresh(reader, book.id, 'fr')

    expect(refreshed).toMatchObject({
      title: 'Le Nom du vent',
      authors: ['Patrick Rothfuss'],
      status: 'reading',
      synopsis: 'A fresh summary.',
      genre: 'fantasy',
      pageCount: 662,
    })
    expect(spent()).toBe(1)
  })

  test('keeps a fact the lookup did not find', async () => {
    const book = await aBook()
    answers = [{ title: 'Le Nom du vent', authors: [], subgenres: [] }]

    const refreshed = await BookUseCase.refresh(reader, book.id, 'fr')

    expect(refreshed).toMatchObject({ synopsis: 'An old summary.' })
  })

  test('leaves the record untouched and spends nothing when the model fails', async () => {
    const book = await aBook()
    answers = [new Error('model down')]

    const refreshed = await BookUseCase.refresh(reader, book.id, 'fr')

    expect(refreshed).toEqual({ failed: 'model down' })
    expect(fake.data('books', book.id)).toMatchObject({ synopsis: 'An old summary.' })
    expect(spent()).toBe(0)
  })

  test('says the model is out of credit, and leaves the record untouched', async () => {
    const book = await aBook()
    answers = [new SpendCapReached('prepaid-credits')]

    const refreshed = await BookUseCase.refresh(reader, book.id, 'fr')

    expect(refreshed).toBe('ai-unavailable')
    expect(fake.data('books', book.id)).toMatchObject({ synopsis: 'An old summary.' })
    expect(spent()).toBe(0)
  })

  test('finds the cover by the ISBN on the record when the lookup names none', async () => {
    const book = await aBook({ isbn13: Isbn13('9782352943556') })
    publishedCovers['9782352943556'] = 'https://m.media-amazon.com/images/P/2352943558.01.jpg'
    answers = [{ title: 'Le Nom du vent', authors: [], subgenres: [] }]

    const refreshed = await BookUseCase.refresh(reader, book.id, 'fr')

    expect(refreshed).toMatchObject({
      publishedCoverUrl: 'https://m.media-amazon.com/images/P/2352943558.01.jpg',
    })
  })

  test('drops a stored cover that no longer loads when no other is found', async () => {
    const dead = CoverUrl('https://covers.openlibrary.org/b/isbn/9782352943556-M.jpg?default=false')
    const book = await aBook({ publishedCoverUrl: dead })
    goneCovers.add(String(dead))
    answers = [{ title: 'Le Nom du vent', authors: [], subgenres: [] }]

    await BookUseCase.refresh(reader, book.id, 'fr')

    expect(fake.data('books', book.id)).not.toHaveProperty('publishedCoverUrl')
  })

  test('keeps a stored cover that still loads, or that could not be checked', async () => {
    const stored = CoverUrl(
      'https://covers.openlibrary.org/b/isbn/9782352943556-M.jpg?default=false',
    )
    const book = await aBook({ publishedCoverUrl: stored })
    answers = [{ title: 'Le Nom du vent', authors: [], subgenres: [] }]

    await BookUseCase.refresh(reader, book.id, 'fr')

    expect(probed).toEqual([String(stored)])
    expect(fake.data('books', book.id)).toMatchObject({ publishedCoverUrl: String(stored) })
  })

  test('answers not-found for a book the reader does not own, without calling the model', async () => {
    expect(await BookUseCase.refresh(reader, BookId('missing'), 'fr')).toBe('not-found')
    expect(spent()).toBe(0)
  })
})

describe('picking a cover', () => {
  const amazon = 'https://m.media-amazon.com/images/P/2352949322.01._SCLZZZZZZZ_.jpg'
  const openLibrary = 'https://covers.openlibrary.org/b/isbn/9782352949329-L.jpg?default=false'
  const other = 'https://m.media-amazon.com/images/P/2253151378.01._SCLZZZZZZZ_.jpg'

  test('offers the record’s covers and what the sources found, spending no scan', async () => {
    const book = await aBook({
      isbn13: Isbn13('9782352949329'),
      publishedCoverUrl: CoverUrl(openLibrary),
    })
    isbnCovers['9782352949329'] = { amazon, openLibrary }
    otherEditionCovers['Le Nom du vent'] = [other]
    const before = fake.docReads

    const choices = await BookUseCase.coverChoices(reader, book.id)

    expect(choices).toEqual([
      { source: 'open-library', url: CoverUrl(openLibrary), current: true },
      { source: 'amazon', url: CoverUrl(amazon), current: false },
      { source: 'other-edition', url: CoverUrl(other), current: false },
    ])
    expect(editionSearches).toEqual([{ title: 'Le Nom du vent', isbn13: '9782352949329' }])
    expect(fake.docReads - before).toBe(1)
    expect(spent()).toBe(0)
  })

  test('offers the scan photo, signed', async () => {
    const book = await BookCommand.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      coverPath: ObjectPath('covers/reader-1/nom-du-vent.jpg'),
    })

    expect(await BookUseCase.coverChoices(reader, book.id)).toEqual([
      {
        source: 'photo',
        url: SignedUrl('https://fake.store/covers/reader-1/nom-du-vent.jpg'),
        current: true,
      },
    ])
  })

  test('draws the book with the cover picked, and keeps the others on offer', async () => {
    const book = await aBook({ publishedCoverUrl: CoverUrl(openLibrary) })

    const chosen = await BookUseCase.chooseCover(reader, book.id, {
      source: 'url',
      url: CoverUrl(other),
    })

    expect(chosen).toMatchObject({ publishedCoverUrl: openLibrary })
    expect((await BookQuery.byId(reader, book.id))?.coverUrl).toBe(CoverUrl(other))
    expect(await BookUseCase.coverChoices(reader, book.id)).toEqual([
      { source: 'amazon', url: CoverUrl(other), current: true },
      { source: 'open-library', url: CoverUrl(openLibrary), current: false },
    ])
  })

  test('refuses an address that leads to a shop’s page rather than to an image', async () => {
    const book = await aBook()

    const chosen = await BookUseCase.chooseCover(reader, book.id, {
      source: 'url',
      url: CoverUrl(
        'https://www.shoparize.com/fr/p/la-premiere-loi-t3-dernier-combat/9791028110116',
      ),
    })

    expect(chosen).toBe('not-an-image')
    expect((await BookQuery.byId(reader, book.id))?.chosenCover).toBeUndefined()
  })

  test('refuses the photo of a book scanned without one', async () => {
    const book = await aBook()

    expect(await BookUseCase.chooseCover(reader, book.id, { source: 'photo' })).toBe('no-photo')
  })

  test('says a book that is not there', async () => {
    expect(await BookUseCase.coverChoices(reader, BookId('gone'))).toBe('not-found')
  })
})

describe('adding a book the reader holds on another medium', () => {
  test('joins the Kindle copy to its paperback rather than shelving it twice', async () => {
    const paperback = await aBook()

    const added = await BookUseCase.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      media: ['digital'],
      isbn13: Isbn13('9782352943556'),
    })

    expect(added.id).toBe(paperback.id)
    expect(fake.snapshot('books').size).toBe(1)
    expect(fake.data('books', paperback.id)).toMatchObject({
      media: ['print', 'digital'],
      isbn13: '9782352943556',
      // The reading the reader was already in stays: the furthest along.
      status: 'reading',
      synopsis: 'An old summary.',
    })
  })

  test('shelves a second paperback, or a recording, beside the first', async () => {
    await aBook()

    await BookUseCase.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
    })
    await BookUseCase.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      format: 'audiobook',
    })

    expect(fake.snapshot('books').size).toBe(3)
  })

  test('joins the very edition scanned again rather than shelving it twice', async () => {
    const isbn13 = Isbn13('9782330082314')
    const first = await aBook({ isbn13 })

    const again = await BookUseCase.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      isbn13,
      status: 'read',
    })

    expect(again.id).toBe(first.id)
    expect(fake.snapshot('books').size).toBe(1)
    expect(fake.data('books', first.id)).toMatchObject({ media: ['print'], status: 'read' })
  })
})

describe('changing where a book is held', () => {
  test('lets go of its Kindle title once it is no longer held on a screen', async () => {
    const book = await BookCommand.add(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      media: ['print', 'digital'],
      kindleAsin: 'B0G26NZ911' as never,
      kindleCoverUrl: CoverUrl('https://m.media-amazon.com/nom-du-vent.jpg'),
    })

    const edited = await BookUseCase.edit(reader, book.id, { media: ['print'] })

    expect(edited).toMatchObject({ media: ['print'] })
    expect(fake.data('books', book.id)?.kindleAsin).toBeUndefined()
    expect(fake.data('books', book.id)?.kindleCoverUrl).toBeUndefined()
  })

  test('holds a book turned recording on no medium', async () => {
    const book = await aBook()

    expect(await BookUseCase.edit(reader, book.id, { format: 'audiobook' })).toMatchObject({
      media: [],
    })
  })
})

describe('a book added from a shelf photo', () => {
  const onePiece = {
    title: BookTitle('One Piece'),
    authors: [AuthorName('Eiichiro Oda')],
    language: 'fr' as const,
    format: 'manga' as const,
    seriesName: SeriesName('One Piece'),
    volume: VolumeNumber(5),
  }
  const cover = 'https://m.media-amazon.com/images/P/2723434826.01._SCLZZZZZZZ_.jpg'

  test('is saved from its spine, flagged, with no model call, spending nothing', async () => {
    shelfCovers['One Piece'] = cover

    const added = await BookUseCase.addFromShelf(reader, onePiece)

    if (added === 'quota-exhausted') throw new Error('the allowance was not used up')
    expect(fake.data('books', added.id)).toMatchObject({
      format: 'manga',
      language: 'fr',
      series: { name: 'One Piece', volume: 5, kind: 'main' },
      publishedCoverUrl: cover,
      awaitingDescription: true,
      origin: { kind: 'shelf' },
    })
    expect(shelfSearches).toEqual([
      { title: 'One Piece', author: 'Eiichiro Oda', volume: 5, language: 'fr' },
    ])
    expect(spent()).toBe(0)
  })

  test('is saved even once the allowance is used up: adding a shelf book costs nothing', async () => {
    fake.seed('ai-quotas', `${reader}~${monthOf(new Date())}`, {
      userId: reader,
      month: monthOf(new Date()),
      scans: 30,
    })

    expect(await BookUseCase.addFromShelf(reader, onePiece)).toMatchObject({ title: 'One Piece' })
    expect(fake.snapshot('books').size).toBe(1)
  })

  test('joins the copy the reader keeps on another medium, which stays described', async () => {
    const paperback = await aBook()

    const added = await BookUseCase.addFromShelf(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
      media: ['digital'],
    })

    if (added === 'quota-exhausted') throw new Error('the allowance was not used up')
    expect(added.id).toBe(paperback.id)
    expect(fake.data('books', paperback.id)).not.toHaveProperty('awaitingDescription')
  })

  const shelved = async () => {
    const added = await BookUseCase.addFromShelf(reader, {
      title: BookTitle('Le Nom du vent'),
      authors: [AuthorName('Patrick Rothfuss')],
      language: 'fr',
    })
    if (added === 'quota-exhausted') throw new Error('the allowance was not used up')
    return added
  }
  const description = {
    title: 'Le Nom du vent',
    authors: ['Patrick Rothfuss'],
    synopsis: 'A fresh summary.',
    genre: 'fantasy',
    pageCount: 662,
    isbn13: '9782352942832',
  }

  test('is described on its first opening, free, even once the allowance is used up', async () => {
    const book = await shelved()
    fake.seed('ai-quotas', `${reader}~${monthOf(new Date())}`, {
      userId: reader,
      month: monthOf(new Date()),
      scans: 30,
    })
    publishedCovers['9782352942832'] = 'https://m.media-amazon.com/images/P/2352942837.jpg'
    answers = [description]

    await BookUseCase.describe(reader, book.id, 'fr')

    const stored = fake.data('books', book.id)
    expect(stored).toMatchObject({
      synopsis: 'A fresh summary.',
      genre: 'fantasy',
      pageCount: 662,
      isbn13: '9782352942832',
      publishedCoverUrl: 'https://m.media-amazon.com/images/P/2352942837.jpg',
    })
    expect(stored).not.toHaveProperty('awaitingDescription')
    expect(spent()).toBe(30)
  })

  test('takes the spelling the lookup found for every name its spine misread', async () => {
    const added = await BookUseCase.addFromShelf(reader, {
      title: BookTitle('Le Myst ère de la chambre jaune'),
      authors: [AuthorName('Gaston Ler oux')],
      publisher: Publisher('Le Livre de Po che'),
      seriesName: SeriesName('Rouleta bille'),
      volume: VolumeNumber(1),
      language: 'fr',
    })
    if (added === 'quota-exhausted') throw new Error('the allowance was not used up')
    answers = [
      {
        title: 'Le Mystère de la chambre jaune',
        authors: ['Gaston Leroux'],
        publisher: 'Le Livre de Poche',
        seriesName: 'Rouletabille',
        volumeNumber: 1,
        synopsis: 'A locked room.',
      },
    ]

    await BookUseCase.describe(reader, added.id, 'fr')

    expect(fake.data('books', added.id)).toMatchObject({
      title: 'Le Mystère de la chambre jaune',
      authors: ['Gaston Leroux'],
      publisher: 'Le Livre de Poche',
      series: {
        saga: seriesKeyOf(SeriesName('Rouletabille'), 'Gaston Leroux', 'book'),
        name: 'Rouletabille',
        volume: 1,
      },
      synopsis: 'A locked room.',
    })
  })

  test('is never looked up for a test reader: the flag clears, nothing else changes', async () => {
    const book = await shelved()
    answers = [description]

    await BookUseCase.describe(reader, book.id, 'fr', { testReader: true })

    const stored = fake.data('books', book.id)
    expect(stored).not.toHaveProperty('awaitingDescription')
    expect(stored).not.toHaveProperty('synopsis')
    expect(stored).not.toHaveProperty('genre')
    expect(answers).toEqual([description])
    expect(spent()).toBe(0)
  })

  test('stays flagged, untouched, when the lookup fails', async () => {
    const book = await shelved()
    answers = [new Error('model unavailable')]

    expect(await BookUseCase.describe(reader, book.id, 'fr')).toEqual({
      failed: 'model unavailable',
    })
    expect(fake.data('books', book.id)).toMatchObject({ awaitingDescription: true })
  })

  test('is never a free refresh: a described book comes back as it is', async () => {
    const book = await aBook()

    // No answer is queued: a model call would throw.
    expect(await BookUseCase.describe(reader, book.id, 'fr')).toMatchObject({
      id: book.id,
      synopsis: 'An old summary.',
    })
    expect(spent()).toBe(0)
  })

  test('is described by a refresh too, which clears the flag', async () => {
    const book = await shelved()
    answers = [description]

    await BookUseCase.refresh(reader, book.id, 'fr')

    expect(fake.data('books', book.id)).not.toHaveProperty('awaitingDescription')
  })

  test('is looked up beside its saga alone, never the whole library', async () => {
    const volume = await BookUseCase.addFromShelf(reader, onePiece)
    await BookUseCase.addFromShelf(reader, { ...onePiece, volume: VolumeNumber(6) })
    for (let index = 0; index < 5; index++) await aBook()
    if (volume === 'quota-exhausted') throw new Error('the allowance was not used up')
    answers = [{ title: 'One Piece', authors: ['Eiichiro Oda'], subgenres: [] }]
    const before = fake.queriedDocs

    await BookUseCase.refresh(reader, volume.id, 'fr')

    expect(fake.queriedDocs - before).toBe(2)
  })
})
