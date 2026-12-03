import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
/** The covers found by title, and every title asked. */
const titleCovers: Record<string, string> = {}
const asked: string[] = []
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  publishedCoverOf: async () => undefined,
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
