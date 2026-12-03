import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { guessedEditionsCorrected } = await import(
  '~/system/migration/migrations/045-guessed-editions-corrected'
)

let fake = resetFakeFirestore()

const MILADY = '9782811200169'

const seed = (id: string, extra: Record<string, unknown>) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: "L'Heure du loup",
    authors: ['Robert McCammon'],
    format: 'book',
    media: ['print'],
    language: 'fr',
    origin: { kind: 'scan' },
    isbn13: MILADY,
    publishedCoverUrl: 'https://m.media-amazon.com/images/P/2811200169.01._SCLZZZZZZZ_.jpg',
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('a book migration 041 gave the wrong edition', () => {
  test('takes back its own ISBN, publisher and cover', async () => {
    seed('wolf', {})

    const result = await guessedEditionsCorrected.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(fake.data('books', 'wolf')).toMatchObject({
      isbn13: '9782381962405',
      publisher: 'Monsieur Toussaint Louverture',
      publishedCoverUrl: 'https://m.media-amazon.com/images/P/2381962409.01._SCLZZZZZZZ_.jpg',
    })
  })

  test('is left alone once its reader picked a cover, or holds another edition', async () => {
    seed('picked', { chosenCover: { source: 'url', url: 'https://covers.example/p.jpg' } })
    seed('milady', { isbn13: '9782811200999' })
    seed('other', { title: 'Le Mystère du lac' })

    const result = await guessedEditionsCorrected.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('books', 'picked')?.isbn13).toBe(MILADY)
  })
})
