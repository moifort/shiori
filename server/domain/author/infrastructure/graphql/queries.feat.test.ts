import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { graphql } from 'graphql'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))

mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

let answers: unknown[] = []
mock.module('~/system/gemini', () => ({
  generate: async ({ step }: { step: string }) => {
    const value = answers.shift()
    if (value === undefined) throw new Error(`no queued answer for step "${step}"`)
    return { value, usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 20, searches: 1 } }
  },
}))
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryWorksOf: async () => [],
  openLibraryEditionOf: async () => undefined,
  openLibraryIsbnsOf: async () => [],
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
}))
mock.module('~/domain/author/infrastructure/wikipedia', () => ({
  portraitOf: async () => 'https://upload.wikimedia.org/portrait.jpg',
}))
mock.module('~/domain/author/infrastructure/wikidata', () => ({
  wikidataPortraitOf: async () => undefined,
}))
mock.module('~/domain/author/infrastructure/open-library', () => ({
  openLibraryPortraitOf: async () => undefined,
}))

const { schema } = await import('~/domain/shared/graphql/schema')

const userId = 'reader-1' as UserId
let fake: ReturnType<typeof resetFakeFirestore>

beforeEach(() => {
  fake = resetFakeFirestore()
  answers = []
})

const execute = (source: string) => graphql({ schema, source, contextValue: { event: {}, userId } })

const addBook = async (fields: string) => {
  const result = await execute(`mutation { addBook(input: { ${fields} }) { id } }`)
  expect(result.errors).toBeUndefined()
  return (result.data as { addBook: { id: string } }).addBook.id
}

type AuthorRow = {
  key: string
  name: string
  bookCount: number
  seriesCount: number
  favoriteCount: number
  averageRating: number | null
  books: { title: string; status: string }[]
}

const myAuthorsPage = async (args = 'limit: 40, order: RECENT') => {
  const result = await execute(
    `{ myAuthorsPage(${args}) { hasMore endCursor items {
      key name bookCount seriesCount favoriteCount averageRating
      books { title status }
    } } }`,
  )
  expect(result.errors).toBeUndefined()
  return (
    result.data as {
      myAuthorsPage: { hasMore: boolean; endCursor: string | null; items: AuthorRow[] }
    }
  ).myAuthorsPage
}

describe('the Authors tab', () => {
  test('draws an author with their books and what the reader made of them', async () => {
    fake.seed('series', 'dune--frank-herbert', {
      id: 'dune--frank-herbert',
      name: 'Dune',
      author: 'Frank Herbert',
      volumes: [1, 2, 3].map((number) => ({ number, title: `Dune ${number}`, kind: 'main' })),
    })
    for (const [volume, status] of [
      [1, 'READ'],
      [2, 'READING'],
    ] as const)
      await addBook(
        `title: "Dune ${volume}", authors: ["Frank Herbert"], status: ${status},
         series: { id: "dune--frank-herbert", name: "Dune", volume: ${volume}, kind: MAIN }`,
      )
    await addBook('title: "The Dosadi Experiment", authors: ["Frank Herbert"]')
    const rated = await execute(
      'mutation { rateSeries(seriesId: "dune--frank-herbert", rating: 4) { seriesId } }',
    )
    expect(rated.errors).toBeUndefined()

    const { items, hasMore } = await myAuthorsPage()

    expect(hasMore).toBe(false)
    expect(items).toEqual([
      {
        key: 'frank-herbert',
        name: 'Frank Herbert',
        bookCount: 3,
        seriesCount: 1,
        favoriteCount: 0,
        averageRating: 4,
        books: expect.any(Array),
      },
    ])
    expect(items[0]?.books.map((book) => book.status).sort()).toEqual([
      'READ',
      'READING',
      'TO_READ',
    ])
  })

  test('keeps only the authors with a heart in the favourites', async () => {
    const loved = await addBook('title: "Earthsea", authors: ["Ursula K. Le Guin"]')
    await addBook('title: "Mistborn", authors: ["Brandon Sanderson"]')
    const hearted = await execute(
      `mutation { setBookFavorite(id: "${loved}", favorite: true) { id } }`,
    )
    expect(hearted.errors).toBeUndefined()

    const favorites = await myAuthorsPage('favorite: true, order: RECENT')
    expect(favorites.items.map((author) => author.name)).toEqual(['Ursula K. Le Guin'])
  })

  test('lists only the authors the reader hearted themself under LOVED', async () => {
    const loved = await addBook('title: "Earthsea", authors: ["Ursula K. Le Guin"]')
    await addBook('title: "Mistborn", authors: ["Brandon Sanderson"]')
    await addBook('title: "Dune", authors: ["Frank Herbert"]')
    await execute(`mutation { setBookFavorite(id: "${loved}", favorite: true) { id } }`)
    const key = (await myAuthorsPage()).items.find((a) => a.name === 'Frank Herbert')?.key
    await execute(`mutation { setAuthorFavorite(key: "${key}", favorite: true) }`)

    const favorites = await myAuthorsPage('order: LOVED')
    expect(favorites.items.map((author) => author.name)).toEqual(['Frank Herbert'])
  })

  test('lists the authors by surname, each with the letter it is filed under', async () => {
    for (const author of ['Émile Zola', 'Ursula K. Le Guin', 'Honoré de Balzac'])
      await addBook(`title: "${author}", authors: ["${author}"]`)

    const result = await execute('{ myAuthorsPage(order: NAME) { items { name indexLetter } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      myAuthorsPage: {
        items: [
          { name: 'Honoré de Balzac', indexLetter: 'B' },
          { name: 'Ursula K. Le Guin', indexLetter: 'L' },
          { name: 'Émile Zola', indexLetter: 'Z' },
        ],
      },
    })
  })

  test('lists the authors whose newest book was shelved most recently first', async () => {
    const shelve = async (author: string, on: string) => {
      const id = await addBook(`title: "${author}", authors: ["${author}"]`)
      const moved = await execute(
        `mutation { updateBook(id: "${id}", input: { addedAt: "${on}" }) { id } }`,
      )
      expect(moved.errors).toBeUndefined()
    }
    await shelve('Frank Herbert', '2026-03-01T00:00:00.000Z')
    await shelve('Ursula K. Le Guin', '2026-09-01T00:00:00.000Z')
    await shelve('Émile Zola', '2026-06-01T00:00:00.000Z')

    const result = await execute('{ myAuthorsPage(order: RECENT) { items { name shelvedAt } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      myAuthorsPage: {
        items: [
          { name: 'Ursula K. Le Guin', shelvedAt: '2026-09-01T00:00:00.000Z' },
          { name: 'Émile Zola', shelvedAt: '2026-06-01T00:00:00.000Z' },
          { name: 'Frank Herbert', shelvedAt: '2026-03-01T00:00:00.000Z' },
        ],
      },
    })
  })

  test('cuts the pages from one order, with what follows', async () => {
    for (const name of ['A', 'B', 'C']) await addBook(`title: "${name}", authors: ["${name}"]`)

    const whole = await myAuthorsPage()
    const first = await myAuthorsPage('limit: 2, order: RECENT')
    const second = await myAuthorsPage(`limit: 2, after: "${first.endCursor}", order: RECENT`)

    expect(first).toMatchObject({ hasMore: true, items: whole.items.slice(0, 2) })
    expect(second).toMatchObject({ hasMore: false, items: whole.items.slice(2) })
  })

  test('still skips rows for the builds that send an offset', async () => {
    for (const name of ['A', 'B', 'C']) await addBook(`title: "${name}", authors: ["${name}"]`)

    const whole = await myAuthorsPage()
    const second = await myAuthorsPage('limit: 2, offset: 2, order: RECENT')

    expect(second).toMatchObject({ hasMore: false, items: whole.items.slice(2) })
  })
})

describe('an author’s page', () => {
  test('draws the catalogue, the reader’s figures, and what they could add', async () => {
    await addBook(
      `title: "Dune", authors: ["Frank Herbert"], status: READ,
       series: { id: "dune--frank-herbert", name: "Dune", volume: 1, kind: MAIN }`,
    )
    await addBook('title: "Destination vide", authors: ["Frank Herbert"]')
    answers = [
      {
        name: 'Frank Herbert',
        nationality: 'Américain',
        birthYear: 1920,
        deathYear: 1986,
        biography: 'Auteur de science-fiction.',
        wikipediaTitle: 'Frank Herbert',
        series: [
          { name: 'Dune', volumeCount: 6, firstVolumeTitle: 'Dune' },
          { name: 'ConSentiency' },
        ],
        books: [
          { title: 'Destination vide', publishedIn: 1966 },
          { title: 'Les Yeux d’Heisenberg' },
        ],
      },
    ]

    const result = await execute(
      `{ authorPage(key: "frank-herbert") {
        author { name portraitUrl bookCount readCount }
        catalogue { nationality birthYear deathYear biography portraitUrl }
        sagas { name }
        sagasNotHeld(audio: false) { id name volumeCount firstVolumeTitle }
        heard: sagasNotHeld(audio: true) { id audio }
        preferred: sagasNotHeld { id audio }
        books { title }
        booksNotHeld { title publishedIn }
      } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      authorPage: {
        author: {
          name: 'Frank Herbert',
          portraitUrl: 'https://upload.wikimedia.org/portrait.jpg',
          bookCount: 2,
          readCount: 1,
        },
        catalogue: {
          nationality: 'Américain',
          birthYear: 1920,
          deathYear: 1986,
          biography: 'Auteur de science-fiction.',
          portraitUrl: 'https://upload.wikimedia.org/portrait.jpg',
        },
        sagas: [{ name: 'Dune' }],
        sagasNotHeld: [
          {
            id: 'consentiency--frank-herbert~en',
            name: 'ConSentiency',
            volumeCount: null,
            firstVolumeTitle: null,
          },
        ],
        heard: [{ id: 'consentiency--frank-herbert--audio~en', audio: true }],
        preferred: [{ id: 'consentiency--frank-herbert~en', audio: false }],
        books: [{ title: 'Destination vide' }],
        booksNotHeld: [{ title: 'Les Yeux d’Heisenberg', publishedIn: null }],
      },
    })
  })

  test('draws the portrait on the author’s row once the page was opened', async () => {
    await addBook('title: "Dune", authors: ["Frank Herbert"]')
    answers = [
      {
        name: 'Frank Herbert',
        biography: 'Auteur.',
        wikipediaTitle: 'Frank Herbert',
        series: [],
        books: [{ title: 'Destination vide', publishedIn: 1966 }],
      },
    ]

    const before = await execute('{ myAuthorsPage(order: RECENT) { items { portraitUrl } } }')
    await execute('{ authorPage(key: "frank-herbert") { author { name } } }')
    const after = await execute('{ myAuthorsPage(order: RECENT) { items { portraitUrl } } }')

    expect(before.data).toEqual({ myAuthorsPage: { items: [{ portraitUrl: null }] } })
    expect(after.data).toEqual({
      myAuthorsPage: { items: [{ portraitUrl: 'https://upload.wikimedia.org/portrait.jpg' }] },
    })
  })

  test('offers everything of an author a friend loves whom the reader holds nothing of', async () => {
    answers = [
      {
        name: 'Frank Herbert',
        biography: 'Auteur.',
        wikipediaTitle: 'Frank Herbert',
        series: [{ name: 'Dune', volumeCount: 6, firstVolumeTitle: 'Dune' }],
        books: [{ title: 'Destination vide', publishedIn: 1966 }],
      },
    ]

    const unnamed = await execute('{ authorPage(key: "frank-herbert") { author { name } } }')
    const offered = await execute(
      `{ authorPage(key: "frank-herbert", offered: "Frank Herbert") {
        author { name bookCount readCount }
        sagas { name }
        sagasNotHeld(audio: false) { name }
        books { title }
        booksNotHeld { title }
      } }`,
    )

    expect(unnamed.data).toEqual({ authorPage: null })
    expect(offered.errors).toBeUndefined()
    expect(offered.data).toEqual({
      authorPage: {
        author: { name: 'Frank Herbert', bookCount: 0, readCount: 0 },
        sagas: [],
        sagasNotHeld: [{ name: 'Dune' }],
        books: [],
        booksNotHeld: [{ title: 'Destination vide' }],
      },
    })
  })
})

describe('an author opened without waiting for the catalogue', () => {
  test('answers the reader’s books, awaiting, with no model call', async () => {
    await addBook('title: "Dune", authors: ["Frank Herbert"]')

    const result = await execute(
      `{ authorPage(key: "frank-herbert", waitForCatalogue: false) {
        awaitingCatalogue catalogue { biography } books { title }
      } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      authorPage: { awaitingCatalogue: true, catalogue: null, books: [{ title: 'Dune' }] },
    })
  })
})
