import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { serbianEditionsFromLaguna } = await import(
  '~/system/migration/migrations/061-serbian-editions-from-laguna'
)

let fake = resetFakeFirestore()
const migrate = () => serbianEditionsFromLaguna.migrate({ db: fakeDb() as never })

const book = (id: string, fields: Record<string, unknown>) =>
  fake.seed('books', id, { id, userId: 'reader', format: 'book', language: 'sr', ...fields })

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('users', 'reader', { language: 'en' })
})

describe('migration 61: Serbian editions from Laguna', () => {
  test('a coverless Laguna book takes its cover, ISBN, pages and publisher', async () => {
    book('a', { title: 'Zapisi iz podzemlja', authors: ['F. M. Dostojevski'] })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'a')).toMatchObject({
      isbn13: '9788652151875',
      pageCount: 194,
      publisher: 'Laguna',
    })
    expect(String(fake.data('books', 'a')?.publishedCoverUrl)).toContain('laguna.oozmi-cdn.com')
  })

  test('a book shelved without an author takes the one Laguna credits', async () => {
    book('a', { title: 'Noćna škola', authors: [] })

    await migrate()

    expect(fake.data('books', 'a')).toMatchObject({
      authors: ['K. Dž. Doerti'],
      isbn13: '9788652111657',
    })
  })

  test('what the record already holds stands', async () => {
    book('a', {
      title: 'Ostani sa mnom',
      authors: ['Ejmi Doz'],
      isbn13: '9788652164400',
      pageCount: 270,
      publisher: 'Laguna d.o.o.',
    })

    await migrate()

    expect(fake.data('books', 'a')).toMatchObject({ pageCount: 270, publisher: 'Laguna d.o.o.' })
    expect(fake.data('books', 'a')?.publishedCoverUrl).toBeDefined()
  })

  test('a book that draws a cover, or another language, is left alone', async () => {
    book('a', {
      title: 'Zapisi iz podzemlja',
      authors: ['F. M. Dostojevski'],
      publishedCoverUrl: 'https://example.com/cover.jpg',
    })
    book('b', { title: 'Zapisi iz podzemlja', authors: ['F. M. Dostojevski'], language: 'fr' })

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })
})
