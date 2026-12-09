import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/migration/migrations/056-incomplete-books-completed.data', () => ({
  factsKeyOf: (title: string, authors: string[], language?: string, format?: string) =>
    [title, authors.join(', '), language ?? '', format ?? ''].join(' | '),
  BOOK_FACTS: {
    'Rebecca | Daphne Du Maurier | en | book': {
      genre: 'thriller',
      subgenres: ['Gothic', 'Classic'],
      year: 1938,
      synopsis: { en: 'A shy young woman marries Maxim de Winter.', fr: 'Une jeune femme.' },
      isbn13: '9780349006574',
      pageCount: 448,
      publisher: 'Virago',
      coverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
    },
    'Dune | Frank Herbert | fr | audiobook': {
      subgenres: ['Space opera'],
      year: 1965,
      isbn13: '9782266320481',
      pageCount: 900,
    },
    'Old | Someone | fr | book': { year: 1314, genre: 'not-a-genre', pageCount: 0 },
  },
}))

const { incompleteBooksCompleted } = await import(
  '~/system/migration/migrations/056-incomplete-books-completed'
)

let fake = resetFakeFirestore()
const migrate = () => incompleteBooksCompleted.migrate({ db: fakeDb() as never })

const book = (id: string, fields: Record<string, unknown>) =>
  fake.seed('books', id, { id, userId: 'reader-en', subgenres: [], ...fields })

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('users', 'reader-en', { language: 'en' })
  fake.seed('users', 'reader-fr', { language: 'fr' })
})

describe('migration 57: incomplete books completed', () => {
  test('fills what a book lacks, the synopsis in its reader’s language', async () => {
    book('a', { title: 'Rebecca', authors: ['Daphne Du Maurier'], language: 'en', format: 'book' })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'a')).toMatchObject({
      genre: 'thriller',
      subgenres: [
        { label: 'Gothic', language: 'en' },
        { label: 'Classic', language: 'en' },
      ],
      firstPublishedIn: 1938,
      synopsis: 'A shy young woman marries Maxim de Winter.',
      isbn13: '9780349006574',
      pageCount: 448,
      publisher: 'Virago',
      publishedCoverUrl: 'https://covers.openlibrary.org/b/id/1-L.jpg',
    })
  })

  test('replaces nothing a record holds', async () => {
    book('a', {
      title: 'Rebecca',
      authors: ['Daphne Du Maurier'],
      language: 'en',
      format: 'book',
      userId: 'reader-fr',
      genre: 'romance',
      kindleCoverUrl: 'https://m.media-amazon.com/k.jpg',
      pageCount: 400,
    })

    await migrate()

    const stored = fake.data('books', 'a')
    expect(stored).toMatchObject({ genre: 'romance', pageCount: 400, synopsis: 'Une jeune femme.' })
    expect(stored?.publishedCoverUrl).toBeUndefined()
  })

  test('gives a recording no ISBN or pages, and drops what its primitive refuses', async () => {
    book('r', { title: 'Dune', authors: ['Frank Herbert'], language: 'fr', format: 'audiobook' })
    book('o', { title: 'Old', authors: ['Someone'], language: 'fr', format: 'book' })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    const recording = fake.data('books', 'r')
    expect(recording).toMatchObject({ firstPublishedIn: 1965 })
    expect(recording?.isbn13).toBeUndefined()
    expect(recording?.pageCount).toBeUndefined()
    expect(fake.data('books', 'o')?.genre).toBeUndefined()
  })

  test('drops the removed catalogue pass flag from every book', async () => {
    book('k', { title: 'Unknown', authors: ['Nobody'], language: 'fr', awaitingCatalogue: true })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'k')).not.toHaveProperty('awaitingCatalogue')
    expect(fake.data('books', 'k')?.title).toBe('Unknown')
  })

  test('a second run writes nothing', async () => {
    book('a', { title: 'Rebecca', authors: ['Daphne Du Maurier'], language: 'en', format: 'book' })
    await migrate()

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })
})
