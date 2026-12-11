import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { coversFoundOnAmazon } = await import(
  '~/system/migration/migrations/062-covers-found-on-amazon'
)

let fake = resetFakeFirestore()
const migrate = () => coversFoundOnAmazon.migrate({ db: fakeDb() as never })

const book = (id: string, fields: Record<string, unknown>) =>
  fake.seed('books', id, { id, userId: 'reader', format: 'book', language: 'sr', ...fields })

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('users', 'reader', { language: 'en' })
})

describe('migration 62: covers found on Amazon', () => {
  test('a coverless book takes the cover, ISBN, pages and publisher of its edition', async () => {
    book('a', { title: 'Razgori me', authors: ['Tahere Mafi'] })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'a')).toMatchObject({
      publishedCoverUrl: 'https://m.media-amazon.com/images/I/512rZ9y6gLL._SL1000_.jpg',
      isbn13: '9788689565393',
      publisher: 'Urban Reads',
      pageCount: 341,
    })
  })

  test('what the record already holds stands', async () => {
    book('a', {
      title: 'How to Break My Heart',
      authors: ['Kat T. Masen'],
      language: 'en',
      isbn13: '9781668201961',
      publisher: 'Atria Books',
    })

    await migrate()

    expect(fake.data('books', 'a')).toMatchObject({
      isbn13: '9781668201961',
      publisher: 'Atria Books',
    })
    expect(fake.data('books', 'a')?.publishedCoverUrl).toBeDefined()
  })

  test('a book that draws a cover is left alone', async () => {
    book('a', {
      title: 'Razgori me',
      authors: ['Tahere Mafi'],
      coverPath: 'covers/a.jpg',
    })

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })
})
