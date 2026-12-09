import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { incompleteBooksAwaitCatalogue } = await import(
  '~/system/migration/migrations/054-incomplete-books-await-catalogue'
)

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown> = {}) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Ursula K. Le Guin'],
    format: 'book',
    media: ['print'],
    language: 'en',
    isbn13: '9780441478125',
    pageCount: 304,
    publishedCoverUrl: 'https://covers.example/cover.jpg',
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('054 incomplete books await the catalogue pass', () => {
  test('flags a book without an ISBN, one without pages, and one without a cover', async () => {
    seed('no-isbn', { isbn13: undefined })
    seed('no-pages', { pageCount: undefined })
    seed('no-cover', { publishedCoverUrl: undefined })

    expect(await incompleteBooksAwaitCatalogue.migrate({ db: fakeDb() })).toEqual({
      ok: true,
      transformed: 3,
    })
    for (const id of ['no-isbn', 'no-pages', 'no-cover'])
      expect(fake.data('books', id)?.awaitingCatalogue).toBe(true)
  })

  test('leaves alone a complete book, a recording, a book with no author and a device manual', async () => {
    seed('complete')
    seed('recording', { format: 'audiobook', isbn13: undefined, pageCount: undefined })
    seed('anonymous', { isbn13: undefined, authors: [] })
    seed("Kindle Paperwhite User's Guide", { isbn13: undefined, authors: ['Amazon'] })

    expect(await incompleteBooksAwaitCatalogue.migrate({ db: fakeDb() })).toEqual({
      ok: true,
      transformed: 0,
    })
    expect(fake.data('books', 'complete')?.awaitingCatalogue).toBeUndefined()
  })

  test('writes the flag alone, and a second run flags nothing', async () => {
    seed('no-pages', { pageCount: undefined, rating: 4 })

    await incompleteBooksAwaitCatalogue.migrate({ db: fakeDb() })
    const again = await incompleteBooksAwaitCatalogue.migrate({ db: fakeDb() })

    expect(again).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('books', 'no-pages')).toMatchObject({
      isbn13: '9780441478125',
      rating: 4,
      awaitingCatalogue: true,
    })
  })
})
