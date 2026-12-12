import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/migration/migrations/063-serbian-shelf-caught-up.data', () => ({
  BOOK_FACTS: {
    'Kradljivac munje | Rik Džordan | fr | book': {
      genre: 'fantasy',
      year: 2005,
      synopsis: { en: 'Percy Jackson learns he is the son of Poseidon.' },
      isbn13: '9780349006574',
      pageCount: 377,
      publisher: 'Laguna',
    },
    'Sécession | Julien Centaure | fr | audiobook': {
      subgenres: ['Space opera'],
      year: 2019,
      publisher: 'Audible Studios',
    },
    'Old | Someone | fr | book': { year: 1314, genre: 'not-a-genre', pageCount: 0 },
  },
}))

const { serbianShelfCaughtUp } = await import(
  '~/system/migration/migrations/063-serbian-shelf-caught-up'
)

let fake = resetFakeFirestore()
const migrate = () => serbianShelfCaughtUp.migrate({ db: fakeDb() as never })

const book = (id: string, fields: Record<string, unknown>) =>
  fake.seed('books', id, { id, userId: 'reader-en', subgenres: [], ...fields })

const lightningThief = { title: 'Kradljivac munje', authors: ['Rik Džordan'], language: 'fr' }

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('users', 'reader-en', { language: 'en' })
  fake.seed('users', 'reader-fr', { language: 'fr' })
})

describe('migration 63: Serbian shelf caught up', () => {
  test('fills what a book lacks, the synopsis in its reader’s language', async () => {
    book('a', { ...lightningThief, format: 'book' })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    expect(fake.data('books', 'a')).toMatchObject({
      genre: 'fantasy',
      firstPublishedIn: 2005,
      synopsis: 'Percy Jackson learns he is the son of Poseidon.',
      isbn13: '9780349006574',
      pageCount: 377,
      publisher: 'Laguna',
    })
  })

  test('replaces nothing a record holds', async () => {
    book('a', {
      ...lightningThief,
      format: 'book',
      userId: 'reader-fr',
      genre: 'adventure',
      pageCount: 400,
      publisher: 'Mono i Manjana',
    })

    await migrate()

    const stored = fake.data('books', 'a')
    expect(stored).toMatchObject({
      genre: 'adventure',
      pageCount: 400,
      publisher: 'Mono i Manjana',
    })
    expect(stored?.synopsis).toBeUndefined()
    expect(stored?.firstPublishedIn).toBe(2005)
  })

  test('gives a recording no publisher, and drops what its primitive refuses', async () => {
    book('r', {
      title: 'Sécession',
      authors: ['Julien Centaure'],
      language: 'fr',
      format: 'audiobook',
    })
    book('o', { title: 'Old', authors: ['Someone'], language: 'fr', format: 'book' })

    expect(await migrate()).toEqual({ ok: true, transformed: 1 })

    const recording = fake.data('books', 'r')
    expect(recording).toMatchObject({
      firstPublishedIn: 2019,
      subgenres: [{ label: 'Space Opera', language: 'fr' }],
    })
    expect(recording?.publisher).toBeUndefined()
    expect(fake.data('books', 'o')).not.toHaveProperty('genre')
    expect(fake.data('books', 'o')).not.toHaveProperty('firstPublishedIn')
  })

  test('leaves a work it has no facts for untouched', async () => {
    book('k', { title: 'Unknown', authors: ['Nobody'], language: 'fr', awaitingCatalogue: true })

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })

  test('a second run writes nothing', async () => {
    book('a', { ...lightningThief, format: 'book' })
    await migrate()

    expect(await migrate()).toEqual({ ok: true, transformed: 0 })
  })
})
