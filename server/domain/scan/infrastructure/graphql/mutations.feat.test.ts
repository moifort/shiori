import { afterEach, beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { graphql } from 'graphql'
import type { UserId } from '~/domain/shared/types'
import { SpendCapReached } from '~/system/gemini/spend-cap'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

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
// Open Library and the cover sources are network calls too: every lookup
// answers nothing, but for the ISBNs a test files under a work.
let catalogueIsbns: string[] = []
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryWorksOf: async () => [],
  openLibraryEditionOf: async () => undefined,
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
  openLibraryIsbnsOf: async () => catalogueIsbns,
}))
mock.module('~/domain/book/infrastructure/amazon-cover', () => ({
  amazonCoverOf: async () => undefined,
}))
mock.module('~/domain/book/infrastructure/epagine-cover', () => ({
  epagineCoverOf: async () => undefined,
}))
let premiumUserIds: string[] = []
mock.module('~/system/config', () => ({
  config: () => ({ googleApiKey: 'test-key', premiumUserIds, testUserEmails: [] }),
}))

let answers: unknown[] = []
let prompts: string[] = []
mock.module('~/system/gemini', () => ({
  generate: async ({ step, parts }: { step: string; parts: { text?: string }[] }) => {
    prompts.push(parts.map((part) => part.text ?? '').join(''))
    const value = answers.shift()
    if (value === undefined) throw new Error(`no queued answer for step "${step}"`)
    if (value instanceof Error) throw value
    return { value, usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 0, searches: 0 } }
  },
}))

const { schema } = await import('~/domain/shared/graphql/schema')
const { SubscriptionRequired } = await import('~/system/subscriber-gate')
const { monthOf } = await import('~/domain/quota/business-rules')

const userId = 'reader-1' as UserId
let fake: ReturnType<typeof resetFakeFirestore>

beforeEach(() => {
  fake = resetFakeFirestore()
  answers = []
  prompts = []
  catalogueIsbns = []
  // A subscriber by default: there is no free plan, so every scan is a subscriber's.
  premiumUserIds = [userId]
})

const searchTitle = (title: string) =>
  graphql({
    schema,
    source: `mutation($title: BookTitle!) {
      searchTitle(title: $title) { title authors firstPublishedIn seriesName volume }
    }`,
    variableValues: { title },
    // No event: the language then falls back to the default rather than reading
    // a header off a request there is none of.
    contextValue: { event: undefined, userId },
  })

describe('searchTitle', () => {
  test('answers the books a typed title may mean', async () => {
    answers = [
      {
        candidates: [
          {
            title: 'Fondation',
            authors: ['Isaac Asimov'],
            firstPublishedIn: 1951,
            seriesName: 'Fondation',
            volumeNumber: 1,
          },
          { title: 'Fondation et Empire', authors: ['Isaac Asimov'] },
        ],
      },
    ]

    const result = await searchTitle('fondation')

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      searchTitle: [
        {
          title: 'Fondation',
          authors: ['Isaac Asimov'],
          firstPublishedIn: 1951,
          seriesName: 'Fondation',
          volume: 1,
        },
        {
          title: 'Fondation et Empire',
          authors: ['Isaac Asimov'],
          firstPublishedIn: null,
          seriesName: null,
          volume: null,
        },
      ],
    })
  })

  test('is refused with QUOTA_EXHAUSTED without a subscription', async () => {
    premiumUserIds = []

    const result = await searchTitle('Dune')

    expect(result.errors?.[0]?.extensions?.code).toBe('QUOTA_EXHAUSTED')
    expect(answers).toEqual([])
  })

  test('is refused with QUOTA_EXHAUSTED once the allowance is used up', async () => {
    fake.seed('ai-quotas', `${userId}~${monthOf(new Date())}`, {
      userId,
      month: monthOf(new Date()),
      scans: 30,
    })

    const result = await searchTitle('Dune')

    expect(result.errors?.[0]?.extensions?.code).toBe('QUOTA_EXHAUSTED')
  })

  test('fails with SCAN_FAILED when the model errors', async () => {
    answers = [new Error('model unavailable')]

    const result = await searchTitle('Dune')

    expect(result.errors?.[0]?.extensions?.code).toBe('SCAN_FAILED')
  })

  test('fails with AI_UNAVAILABLE when the model is out of credit', async () => {
    answers = [new SpendCapReached('prepaid-credits')]

    const result = await searchTitle('Dune')

    expect(result.errors?.[0]?.extensions?.code).toBe('AI_UNAVAILABLE')
  })

  test('fails with PREMIUM_REQUIRED when the subscriber gate refuses the model', async () => {
    answers = [new SubscriptionRequired()]

    const result = await searchTitle('Dune')

    expect(result.errors?.[0]?.extensions?.code).toBe('PREMIUM_REQUIRED')
  })
})

const detectBooks = () =>
  graphql({
    schema,
    source: `mutation($image: String!) {
      detectBooks(imageBase64: $image) {
        title authors volume owned box { x y width height }
      }
    }`,
    variableValues: { image: Buffer.from('a shelf').toString('base64') },
    contextValue: { event: undefined, userId },
  })

describe('detectBooks', () => {
  test('answers the books of the photo with their frames', async () => {
    premiumUserIds = [userId]
    answers = [
      { books: [{ box_2d: [100, 200, 900, 250], title: 'Dune', authors: ['Frank Herbert'] }] },
    ]

    const result = await detectBooks()

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      detectBooks: [
        {
          title: 'Dune',
          authors: ['Frank Herbert'],
          volume: null,
          owned: false,
          box: { x: 0.2, y: 0.1, width: 0.05, height: 0.8 },
        },
      ],
    })
  })

  test('is refused to a free account with PREMIUM_REQUIRED', async () => {
    premiumUserIds = []
    const result = await detectBooks()

    expect(result.errors?.[0]?.extensions?.code).toBe('PREMIUM_REQUIRED')
  })
})

describe('describeDetectedBook', () => {
  test('answers a record to review and spends one scan', async () => {
    answers = [{ title: 'Dune', authors: ['Frank Herbert'], subgenres: [] }]

    const result = await graphql({
      schema,
      source: `mutation($book: DetectedBookInput!) {
        describeDetectedBook(book: $book) { recognized title authors format }
      }`,
      variableValues: { book: { title: 'Dune', authors: ['Frank Herbert'], format: 'BOOK' } },
      contextValue: { event: undefined, userId },
    })

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      describeDetectedBook: {
        recognized: true,
        title: 'Dune',
        authors: ['Frank Herbert'],
        format: 'BOOK',
      },
    })
    const month = fake.data('ai-quotas', `${userId}~${monthOf(new Date())}`) as { scans: number }
    expect(month.scans).toBe(1)
  })
})

describe('adding a shelf book, then opening it', () => {
  beforeEach(() => {
    freeSearches = false
    // Open Library finds nothing and no cover source has one: no network here.
    spyOn(globalThis, 'fetch').mockImplementation((async (url: string) =>
      url.includes('search.json')
        ? Response.json({ docs: [] })
        : new Response(null, { status: 404 })) as unknown as typeof fetch)
  })
  afterEach(() => {
    ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  })

  const scans = () =>
    (fake.data('ai-quotas', `${userId}~${monthOf(new Date())}`) as { scans: number } | null)
      ?.scans ?? 0

  const addDetectedBook = () =>
    graphql({
      schema,
      source: `mutation($book: DetectedBookInput!) {
        addDetectedBook(book: $book) { id title awaitingDescription series { name volume } }
      }`,
      variableValues: {
        book: {
          title: 'One Piece',
          authors: ['Eiichiro Oda'],
          format: 'MANGA',
          seriesName: 'One Piece',
          volume: 5,
        },
      },
      contextValue: { event: undefined, userId },
    })

  const idOf = (added: Awaited<ReturnType<typeof addDetectedBook>>) =>
    String((added.data?.addDetectedBook as { id: string } | undefined)?.id)

  const describeBook = (id: string) =>
    graphql({
      schema,
      source: `mutation($id: BookId!) {
        describeBook(id: $id) { synopsis awaitingDescription }
      }`,
      variableValues: { id },
      contextValue: { event: undefined, userId },
    })

  test('saves the book awaiting its description, for nothing and no model call', async () => {
    const result = await addDetectedBook()

    expect(result.errors).toBeUndefined()
    expect(result.data?.addDetectedBook).toMatchObject({
      title: 'One Piece',
      awaitingDescription: true,
      series: { name: 'One Piece', volume: 5 },
    })
    expect(prompts).toEqual([])
    expect(scans()).toBe(0)
  })

  test('describes it for nothing while the month keeps free searches', async () => {
    freeSearches = true
    const id = idOf(await addDetectedBook())
    answers = [{ title: 'One Piece', authors: ['Eiichiro Oda'], synopsis: 'Luffy prend la mer.' }]

    const result = await describeBook(id)

    expect(result.data).toEqual({
      describeBook: { synopsis: 'Luffy prend la mer.', awaitingDescription: false },
    })
    expect(scans()).toBe(0)
  })

  test('describes it on its first opening, spending one paid search', async () => {
    const id = idOf(await addDetectedBook())
    answers = [{ title: 'One Piece', authors: ['Eiichiro Oda'], synopsis: 'Luffy prend la mer.' }]

    const result = await describeBook(id)

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      describeBook: { synopsis: 'Luffy prend la mer.', awaitingDescription: false },
    })
    expect(scans()).toBe(1)
  })

  test('adds once the allowance is used up, and leaves the book waiting for free searches', async () => {
    fake.seed('ai-quotas', `${userId}~${monthOf(new Date())}`, {
      userId,
      month: monthOf(new Date()),
      scans: 30,
    })

    const id = idOf(await addDetectedBook())
    const result = await describeBook(id)

    expect(result.data).toEqual({
      describeBook: { synopsis: null, awaitingDescription: true },
    })
    expect(prompts).toEqual([])
    expect(scans()).toBe(30)
  })

  test('answers SCAN_FAILED and keeps the book awaiting when the lookup fails', async () => {
    const id = idOf(await addDetectedBook())
    answers = [new Error('model unavailable')]

    const result = await describeBook(id)

    expect(result.errors?.[0]?.extensions?.code).toBe('SCAN_FAILED')
    expect(fake.data('books', id)).toMatchObject({ awaitingDescription: true })
  })

  test('answers AI_UNAVAILABLE and keeps the book awaiting when the model is out of credit', async () => {
    const id = idOf(await addDetectedBook())
    answers = [new SpendCapReached('prepaid-credits')]

    const result = await describeBook(id)

    expect(result.errors?.[0]?.extensions?.code).toBe('AI_UNAVAILABLE')
    expect(fake.data('books', id)).toMatchObject({ awaitingDescription: true })
  })

  // A lapsed account opening a book it added while subscribed: told to subscribe, not that
  // the scan failed, and the book still waits for its description.
  test('answers PREMIUM_REQUIRED and keeps the book awaiting without a subscription', async () => {
    const id = idOf(await addDetectedBook())
    answers = [new SubscriptionRequired()]

    const result = await describeBook(id)

    expect(result.errors?.[0]?.extensions?.code).toBe('PREMIUM_REQUIRED')
    expect(fake.data('books', id)).toMatchObject({ awaitingDescription: true })
  })
})

describe('scanSeriesVolume', () => {
  const scanSeriesVolume = () =>
    graphql({
      schema,
      source: `mutation($volume: SeriesVolumeInput!) {
        scanSeriesVolume(volume: $volume) { recognized title series { id name volume kind } }
      }`,
      variableValues: {
        volume: {
          title: 'Sweet Tooth',
          authors: ['Jeff Lemire'],
          seriesId: 'sweet-tooth--jeff-lemire',
          seriesName: 'Sweet Tooth',
          volume: 2,
          kind: 'MAIN',
          language: 'FR',
          format: 'COMIC',
        },
      },
      contextValue: { event: undefined, userId },
    })

  test('tells the model which volume and which format it is looking for', async () => {
    answers = [{ title: 'Sweet Tooth', authors: ['Jeff Lemire'], subgenres: [] }]

    const result = await scanSeriesVolume()

    expect(result.errors).toBeUndefined()
    expect(prompts[0]).toContain('Série : « Sweet Tooth », tome 2.')
    expect(prompts[0]).toContain('Format : comic.')
  })

  test('keeps the answer filed at the volume asked for', async () => {
    // The model named another volume of the saga: the catalogue decides.
    answers = [
      {
        title: 'Sweet Tooth',
        authors: ['Jeff Lemire'],
        seriesName: 'Sweet Tooth',
        volumeNumber: 1,
        volumeKind: 'main',
        subgenres: [],
      },
    ]

    const result = await scanSeriesVolume()

    expect(result.data).toEqual({
      scanSeriesVolume: {
        recognized: true,
        title: 'Sweet Tooth',
        series: { id: 'sweet-tooth--jeff-lemire~fr', name: 'Sweet Tooth', volume: 2, kind: 'MAIN' },
      },
    })
    const month = fake.data('ai-quotas', `${userId}~${monthOf(new Date())}`) as { scans: number }
    expect(month.scans).toBe(1)
  })
})

describe('scanSeriesVolume, with the volumes the reader holds', () => {
  const volumeOne = {
    id: 'sweet-tooth-1',
    userId,
    title: 'Sweet Tooth',
    authors: ['Jeff Lemire'],
    format: 'comic',
    media: ['print'],
    language: 'fr',
    publisher: 'Urban Comics',
    isbn13: '9782365777148',
    series: {
      id: 'sweet-tooth--jeff-lemire~fr',
      saga: 'sweet-tooth--jeff-lemire',
      name: 'Sweet Tooth',
      volume: 1,
      kind: 'main',
    },
    subgenres: [],
    narrators: [],
    status: 'read',
    hidden: false,
    addedAt: new Date('2026-01-02T08:00:00.000Z'),
    updatedAt: new Date('2026-01-02T08:00:00.000Z'),
  }

  const scanVolumeTwo = () =>
    graphql({
      schema,
      source: `mutation($volume: SeriesVolumeInput!) {
        scanSeriesVolume(volume: $volume) { isbn13 }
      }`,
      variableValues: {
        volume: {
          title: 'Sweet Tooth',
          authors: ['Jeff Lemire'],
          seriesId: 'sweet-tooth--jeff-lemire',
          seriesName: 'Sweet Tooth',
          volume: 2,
          kind: 'MAIN',
          language: 'FR',
          format: 'COMIC',
        },
      },
      contextValue: { event: undefined, userId },
    })

  test('names the other volumes, their ISBNs and their publisher', async () => {
    fake.seed('books', volumeOne.id, volumeOne)
    fake.seed('series', 'sweet-tooth--jeff-lemire~fr', {
      id: 'sweet-tooth--jeff-lemire~fr',
      saga: 'sweet-tooth--jeff-lemire',
      name: 'Sweet Tooth',
      author: 'Jeff Lemire',
      language: 'fr',
      volumes: [
        { number: 1, title: 'Sweet Tooth', kind: 'main' },
        { number: 2, title: 'Sweet Tooth', kind: 'main', releases: { fr: '2016-03-04' } },
      ],
    })
    answers = [{ title: 'Sweet Tooth', authors: ['Jeff Lemire'], subgenres: [] }]

    await scanVolumeTwo()

    expect(prompts[0]).toContain('9782365777148 (tome 1)')
    expect(prompts[0]).toContain('éditeur « Urban Comics »')
    expect(prompts[0]).toContain('2016-03-04')
  })

  test("drops another volume's ISBN rather than draw its cover", async () => {
    fake.seed('books', volumeOne.id, volumeOne)
    answers = [
      { title: 'Sweet Tooth', authors: ['Jeff Lemire'], isbn13: '9782365777148', subgenres: [] },
    ]
    // Searched by its title, the saga's first volume answers for the second.
    catalogueIsbns = ['9782365777148']

    const result = await scanVolumeTwo()

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ scanSeriesVolume: { isbn13: null } })
  })
})

describe('a scanned book the reader already keeps', () => {
  const scanTitle = () =>
    graphql({
      schema,
      source: `mutation($title: BookTitle!) {
        scanTitle(title: $title) { title ownedCopy { id title } }
      }`,
      variableValues: { title: 'dune' },
      contextValue: { event: undefined, userId },
    })

  const owned = {
    userId,
    title: 'Dune',
    authors: ['Frank Herbert'],
    format: 'book',
    subgenres: [],
    narrators: [],
    status: 'read',
    hidden: false,
    addedAt: new Date('2026-01-02T08:00:00.000Z'),
    updatedAt: new Date('2026-01-02T08:00:00.000Z'),
  }

  test('points at the copy on the shelf', async () => {
    fake.seed('books', 'dune-1', { ...owned, id: 'dune-1' })
    answers = [{ title: 'Dune', authors: ['Frank Herbert'], subgenres: [] }]

    const result = await scanTitle()

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      scanTitle: { title: 'Dune', ownedCopy: { id: 'dune-1', title: 'Dune' } },
    })
  })

  test('points at nothing when only another reader keeps it', async () => {
    fake.seed('books', 'dune-2', { ...owned, id: 'dune-2', userId: 'reader-2' })
    answers = [{ title: 'Dune', authors: ['Frank Herbert'], subgenres: [] }]

    const result = await scanTitle()

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({ scanTitle: { title: 'Dune', ownedCopy: null } })
  })
})
