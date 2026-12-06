import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { awaitedSourcesTakeGenre } = await import(
  '~/system/migration/migrations/046-awaited-sources-take-genre'
)

let fake = resetFakeFirestore()

const awaited = (id: string, source: Record<string, unknown>) =>
  fake.seed('awaited-editions', id, {
    id,
    userId: 'reader',
    format: 'audiobook',
    language: 'fr',
    watchKey: `${id}--audiobook--fr`,
    awaitedAt: new Date('2026-11-01'),
    source: {
      ownerId: 'reader',
      title: 'Dune',
      authors: ['Frank Herbert'],
      language: 'en',
      ...source,
    },
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('an edition awaited from a shelf', () => {
  test('takes the genre of the book it was awaited from', async () => {
    fake.seed('books', 'dune', { id: 'dune', userId: 'reader', genre: 'science-fiction' })
    awaited('a', { bookId: 'dune' })

    const result = await awaitedSourcesTakeGenre.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(
      fake.data('awaited-editions', 'a')?.source as { genre?: string } | undefined,
    ).toMatchObject({
      bookId: 'dune',
      genre: 'science-fiction',
    })
  })

  test('is left alone from a scan, with a genre already, or when its book has none', async () => {
    fake.seed('books', 'bare', { id: 'bare', userId: 'reader' })
    fake.seed('books', 'dune', { id: 'dune', userId: 'reader', genre: 'science-fiction' })
    awaited('scan', {})
    awaited('kept', { bookId: 'dune', genre: 'fantasy' })
    awaited('bare', { bookId: 'bare' })
    awaited('gone', { bookId: 'missing' })

    const result = await awaitedSourcesTakeGenre.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(
      (fake.data('awaited-editions', 'kept')?.source as { genre?: string } | undefined)?.genre,
    ).toBe('fantasy')
    expect(
      (fake.data('awaited-editions', 'scan')?.source as { genre?: string } | undefined)?.genre,
    ).toBeUndefined()
  })
})
