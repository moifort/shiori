import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import { SpendCapReached } from '~/system/gemini/spend-cap'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'
import { holdsWholeLibrary } from '~/test/library-reads'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
// Searches are paid unless a test says otherwise: that is when a lookup spends the reader's
// allowance, and the case these tests were written for.
let freeSearches = false
mock.module('~/system/gemini/free-searches', () => ({ freeSearchesLeft: async () => freeSearches }))
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))
let premiumUserIds: string[] = []
mock.module('~/system/config', () => ({
  config: () => ({ googleApiKey: 'test-key', premiumUserIds }),
}))

/** Queued Gemini answers, consumed in call order. An Error is thrown. */
let answers: unknown[] = []
const calls: string[] = []

mock.module('~/system/gemini', () => ({
  generate: async ({ step }: { step: string }) => {
    calls.push(step)
    const value = answers.shift()
    if (value === undefined) throw new Error(`no queued answer for step "${step}"`)
    if (value instanceof Error) throw value
    return { value, usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 0, searches: 0 } }
  },
}))
/** The cover a shelf book's free lookup finds; a test swaps it to watch the lookups. */
let shelfCover: (book: { title: string }) => Promise<string | undefined> = async () => undefined
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  shelfCoverOf: (book: { title: string }) => shelfCover(book),
  publishedCoverOf: async () => undefined,
  isCoverGone: async () => false,
  isImageAt: async () => false,
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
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

/** What a shared page answers for its title. Undefined is a page with none. */
let pageTitle: string | undefined
mock.module('~/domain/scan/infrastructure/page-title', () => ({
  cleanedTitleOf: (title: string) => title,
  pageTitleOf: async () => pageTitle,
}))

const { ScanUseCase } = await import('~/domain/scan/use-case')
const { monthOf } = await import('~/domain/quota/business-rules')
const { AuthorName, BookTitle } = await import('~/domain/shared/primitives')
const { Synopsis } = await import('~/domain/book/primitives')
const { BookCommand } = await import('~/domain/book/command')

const reader = 'reader-1' as UserId
const image = Buffer.from('a cover photo')
const aCover = { recognized: true, title: 'Le Nom du vent', authors: ['Patrick Rothfuss'] }
const anEnrichment = { title: 'Le Nom du vent', authors: ['Patrick Rothfuss'], subgenres: [] }

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  answers = []
  calls.length = 0
  pageTitle = undefined
  freeSearches = false
  shelfCover = async () => undefined
  // A subscriber by default: there is no free plan.
  premiumUserIds = [reader]
})

const quotaDoc = () => `${reader}~${monthOf(new Date())}`
const spent = () => (fake.data('ai-quotas', quotaDoc()) as { scans: number } | null)?.scans ?? 0

describe('a metered scan', () => {
  test('spends one scan of the allowance once the model answered', async () => {
    answers = [aCover, anEnrichment]

    const outcome = await ScanUseCase.scanCover(reader, image, 'fr')

    expect(outcome).toMatchObject({ recognized: true, title: 'Le Nom du vent' })
    expect(spent()).toBe(1)
    expect(fake.data('ai-usage', monthOf(new Date()))).toMatchObject({ scans: 1 })
  })

  test('spends nothing on a cover already scanned', async () => {
    answers = [aCover, anEnrichment]
    await ScanUseCase.scanCover(reader, image, 'fr')

    await ScanUseCase.scanCover(reader, image, 'fr')

    expect(spent()).toBe(1)
    expect(fake.data('ai-usage', monthOf(new Date()))).toMatchObject({ scans: 1, cacheHits: 1 })
  })

  test('spends nothing while the month keeps free searches', async () => {
    freeSearches = true
    fake.seed('ai-quotas', quotaDoc(), { userId: reader, month: monthOf(new Date()), scans: 30 })
    answers = [aCover, anEnrichment]

    const outcome = await ScanUseCase.scanCover(reader, image, 'fr')

    expect(outcome).toMatchObject({ recognized: true, title: 'Le Nom du vent' })
    expect(calls).toEqual(['vision', 'enrichment'])
    expect(spent()).toBe(30)
  })

  test('reads a cover from the free catalogues alone once the allowance is used up', async () => {
    fake.seed('ai-quotas', quotaDoc(), { userId: reader, month: monthOf(new Date()), scans: 30 })
    answers = [aCover]

    const outcome = await ScanUseCase.scanCover(reader, image, 'fr')

    expect(outcome).toMatchObject({ recognized: true, title: 'Le Nom du vent' })
    expect(calls).toEqual(['vision'])
    expect(spent()).toBe(30)
  })

  test('refuses before calling the model once the allowance is used up', async () => {
    fake.seed('ai-quotas', quotaDoc(), { userId: reader, month: monthOf(new Date()), scans: 30 })

    expect(await ScanUseCase.lookUpTitle(reader, BookTitle('Dune'), 'fr')).toBe('quota-exhausted')
    expect(calls).toHaveLength(0)
  })

  test('says why the model failed, and spends nothing', async () => {
    answers = [new Error('model unavailable')]

    expect(await ScanUseCase.scanCover(reader, image, 'fr')).toEqual({
      failed: 'model unavailable',
    })
    expect(spent()).toBe(0)
  })

  // Nothing about the book: our Gemini bill is unpaid, and the reader is told
  // so rather than that their book could not be found.
  test('says the model is out of credit apart from any other failure, and spends nothing', async () => {
    answers = [new SpendCapReached('prepaid-credits')]

    expect(await ScanUseCase.scanCover(reader, image, 'fr')).toBe('ai-unavailable')
    expect(spent()).toBe(0)
  })
})

describe('a title search', () => {
  // Picking between the books a title may mean is free: the scan is the lookup
  // that follows.
  test('lists the candidates and spends nothing', async () => {
    answers = [{ candidates: [{ title: 'Dune', authors: ['Frank Herbert'] }] }]

    const outcome = await ScanUseCase.searchTitle(reader, BookTitle('dune'), 'fr')

    expect(outcome).toMatchObject([{ title: 'Dune', authors: ['Frank Herbert'] }])
    expect(spent()).toBe(0)
    expect(fake.data('ai-usage', monthOf(new Date()))).toMatchObject({
      scans: 0,
      enrichment: { promptTokens: 10 },
    })
  })

  test('refuses before calling the model once the allowance is used up', async () => {
    fake.seed('ai-quotas', quotaDoc(), { userId: reader, month: monthOf(new Date()), scans: 30 })

    expect(await ScanUseCase.searchTitle(reader, BookTitle('Dune'), 'fr')).toBe('quota-exhausted')
    expect(calls).toHaveLength(0)
  })

  test('says why the model failed', async () => {
    answers = [new Error('model unavailable')]

    expect(await ScanUseCase.searchTitle(reader, BookTitle('Dune'), 'fr')).toEqual({
      failed: 'model unavailable',
    })
  })

  test('says the model is out of credit', async () => {
    answers = [new SpendCapReached('prepaid-credits')]

    expect(await ScanUseCase.searchTitle(reader, BookTitle('Dune'), 'fr')).toBe('ai-unavailable')
  })
})

describe('a shared link', () => {
  test('costs nothing when the page has no title', async () => {
    const outcome = await ScanUseCase.lookUpLink(reader, 'https://example.com', 'fr')

    expect(outcome).toMatchObject({ recognized: false })
    expect(calls).toHaveLength(0)
    expect(spent()).toBe(0)
  })

  test('looks the page title up as a typed one', async () => {
    pageTitle = 'Le Nom du vent'
    answers = [anEnrichment]

    const outcome = await ScanUseCase.lookUpLink(reader, 'https://example.com', 'fr')

    expect(outcome).toMatchObject({ recognized: true, title: 'Le Nom du vent' })
    expect(calls).toEqual(['enrichment'])
    expect(spent()).toBe(1)
  })
})

describe('a shelf photo', () => {
  const shelf = {
    books: [
      { box_2d: [100, 500, 900, 560], title: 'Fondation', authors: ['Isaac Asimov'] },
      { box_2d: [120, 100, 880, 150], title: 'Dune', authors: ['Frank Herbert'], volumeNumber: 1 },
      { box_2d: [110, 300, 900, 340], title: null, authors: [] },
      { box_2d: [0, 0, 0, 0], title: 'Sans cadre', authors: [] },
    ],
  }

  test('answers the books read in shelf order then the spines to name, owned ones flagged, and spends nothing', async () => {
    premiumUserIds = [reader]
    await BookCommand.add(reader, {
      title: BookTitle('Fondation'),
      authors: [AuthorName('Isaac Asimov')],
    })
    answers = [shelf]

    const outcome = await ScanUseCase.detectBooks(reader, image, 'fr')

    expect(outcome).toMatchObject([
      { title: 'Dune', authors: ['Frank Herbert'], volume: 1, owned: false },
      { title: 'Fondation', owned: true },
      { authors: [], owned: false, box: { x: 0.3, y: 0.11, width: 0.04, height: 0.79 } },
    ])
    expect((outcome as unknown[])[2]).not.toHaveProperty('title')
    expect(calls).toEqual(['shelf'])
    expect(spent()).toBe(0)
    expect(fake.data('ai-usage', monthOf(new Date()))).toMatchObject({
      scans: 0,
      vision: { promptTokens: 10 },
    })
  })

  // Owned or not is a title and an author: the synopses are not decoded for it.
  test('flags the owned books from the library read without its synopses', async () => {
    premiumUserIds = [reader]
    await BookCommand.add(reader, {
      title: BookTitle('Fondation'),
      authors: [AuthorName('Isaac Asimov')],
      synopsis: Synopsis('Hari Seldon prédit la chute de l’Empire.'),
    })
    answers = [shelf]
    startFakeRequest()

    const outcome = await ScanUseCase.detectBooks(reader, image, 'fr')

    expect(outcome).toMatchObject([
      { title: 'Dune', owned: false },
      { title: 'Fondation', owned: true },
      { owned: false },
    ])
    expect(await holdsWholeLibrary(fake, reader)).toBe(false)
  })

  test('is refused to a free account before the model is called', async () => {
    premiumUserIds = []
    expect(await ScanUseCase.detectBooks(reader, image, 'fr')).toBe('premium-required')
    expect(calls).toHaveLength(0)
  })

  test('is read even once the allowance is used up: a shelf book costs nothing to add', async () => {
    premiumUserIds = [reader]
    fake.seed('ai-quotas', quotaDoc(), { userId: reader, month: monthOf(new Date()), scans: 100 })
    answers = [{ books: [{ box_2d: [0, 0, 10, 10], title: 'Dune', authors: ['Frank Herbert'] }] }]

    expect(await ScanUseCase.detectBooks(reader, image, 'fr')).toMatchObject([{ title: 'Dune' }])
    expect(calls).toEqual(['shelf'])
  })

  test('answers every book of a full shelf, up to the safety net of 150', async () => {
    premiumUserIds = [reader]
    const row = (top: number) =>
      Array.from({ length: 80 }, (_, index) => ({
        box_2d: [top, index * 12, top + 90, index * 12 + 10],
        title: `Livre ${top}-${index}`,
        authors: [],
      }))
    answers = [{ books: [...row(100), ...row(500)] }]

    const outcome = (await ScanUseCase.detectBooks(reader, image, 'fr')) as { title: string }[]

    expect(outcome).toHaveLength(150)
    expect(outcome[79]?.title).toBe('Livre 100-79')
  })

  // A shelf of twelve One Piece volumes asked Open Library for all twelve at once, which
  // answered 429 to most of them: each lost its cover and logged a warning (SHIORI-NODE-1W).
  test('looks the covers of a shelf up a few at a time, each kept with its book', async () => {
    premiumUserIds = [reader]
    answers = [
      {
        books: Array.from({ length: 12 }, (_, index) => ({
          box_2d: [100, index * 80, 900, index * 80 + 60],
          title: `One Piece ${index + 1}`,
          authors: ['Eiichiro Oda'],
        })),
      },
    ]
    let inFlight = 0
    let most = 0
    shelfCover = async (book) => {
      inFlight += 1
      most = Math.max(most, inFlight)
      await Bun.sleep(1)
      inFlight -= 1
      return `https://covers.example/${book.title}.jpg`
    }

    const outcome = (await ScanUseCase.detectBooks(reader, image, 'fr')) as {
      title: string
      coverUrl: string
    }[]

    expect(most).toBeLessThanOrEqual(3)
    expect(outcome).toHaveLength(12)
    for (const book of outcome)
      expect(book.coverUrl).toBe(`https://covers.example/${book.title}.jpg`)
  })

  test('answers a book read twice once', async () => {
    premiumUserIds = [reader]
    answers = [
      {
        books: [
          { box_2d: [100, 100, 900, 150], title: 'Dune', authors: ['Frank Herbert'] },
          { box_2d: [100, 300, 900, 350], title: 'Fondation', authors: ['Isaac Asimov'] },
          { box_2d: [105, 102, 895, 151], title: null, authors: [] },
          { box_2d: [100, 600, 900, 650], title: 'DUNE', authors: [] },
        ],
      },
    ]

    const outcome = await ScanUseCase.detectBooks(reader, image, 'fr')

    expect(outcome).toMatchObject([{ title: 'Dune' }, { title: 'Fondation' }])
    expect(outcome).toHaveLength(2)
  })

  test('says why the model failed', async () => {
    premiumUserIds = [reader]
    answers = [new Error('model unavailable')]

    expect(await ScanUseCase.detectBooks(reader, image, 'fr')).toEqual({
      failed: 'model unavailable',
    })
  })

  test('says the model is out of credit', async () => {
    premiumUserIds = [reader]
    answers = [new SpendCapReached('prepaid-credits')]

    expect(await ScanUseCase.detectBooks(reader, image, 'fr')).toBe('ai-unavailable')
  })
})

describe('a book ticked on a shelf photo', () => {
  const ticked = {
    recognized: true,
    title: BookTitle('Le Nom du vent'),
    authors: [AuthorName('Patrick Rothfuss')],
    subgenres: [],
  }

  test('is enriched for one scan, its saga and author left to their first opening', async () => {
    answers = [
      {
        ...anEnrichment,
        seriesName: 'Chronique du tueur de roi',
        volumeNumber: 1,
        volumeKind: 'main',
      },
    ]

    const outcome = await ScanUseCase.describeDetected(reader, ticked, 'fr')

    expect(outcome).toMatchObject({
      recognized: true,
      title: 'Le Nom du vent',
      series: { name: 'Chronique du tueur de roi', volume: 1 },
    })
    expect(calls).toEqual(['enrichment'])
    expect(spent()).toBe(1)
  })

  test('spends nothing when the model fails', async () => {
    answers = [new Error('model unavailable')]

    expect(await ScanUseCase.describeDetected(reader, ticked, 'fr')).toEqual({
      failed: 'model unavailable',
    })
    expect(spent()).toBe(0)
  })
})
