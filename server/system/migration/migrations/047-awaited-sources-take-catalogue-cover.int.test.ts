import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

/** Stands in for Open Library: a cover for every book but the ones it misses. */
const asked: string[] = []
mock.module('~/domain/suggestion/infrastructure/catalogue', () => ({
  coverOf: async (title: string) => {
    asked.push(title)
    return title === 'Unknown' ? undefined : `https://covers.openlibrary.test/${title}.jpg`
  },
}))

const { awaitedSourcesTakeCatalogueCover } = await import(
  '~/system/migration/migrations/047-awaited-sources-take-catalogue-cover'
)

let fake = resetFakeFirestore()

const awaited = (id: string, userId: string, source: Record<string, unknown>) =>
  fake.seed('awaited-editions', id, {
    id,
    userId,
    format: 'audiobook',
    language: 'fr',
    watchKey: `${id}--audiobook--fr`,
    awaitedAt: new Date('2026-12-01'),
    source: { ownerId: userId, authors: ['Scott Lynch'], language: 'en', ...source },
  })

const sourceOf = (id: string) =>
  fake.data('awaited-editions', id)?.source as Record<string, unknown> | undefined

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
})

describe('an edition awaited without a cover', () => {
  test('takes the catalogue’s, looked up once for every reader awaiting it', async () => {
    awaited('a', 'reader', { title: 'Locke' })
    awaited('b', 'friend', { title: 'Locke' })

    const result = await awaitedSourcesTakeCatalogueCover.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 2 })
    expect(asked).toEqual(['Locke'])
    expect(sourceOf('a')).toMatchObject({
      title: 'Locke',
      catalogueCoverUrl: 'https://covers.openlibrary.test/Locke.jpg',
    })
    expect(sourceOf('b')?.catalogueCoverUrl).toBe('https://covers.openlibrary.test/Locke.jpg')
  })

  test('is left alone with a cover, a photo, or none in the catalogue', async () => {
    awaited('cover', 'reader', { title: 'Covered', coverUrl: 'https://covers.example/c.jpg' })
    awaited('photo', 'reader', { title: 'Photo', coverPath: 'covers/reader/p.jpg' })
    awaited('unknown', 'reader', { title: 'Unknown' })

    const result = await awaitedSourcesTakeCatalogueCover.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(asked).toEqual(['Unknown'])
    expect(sourceOf('unknown')?.catalogueCoverUrl).toBeUndefined()
  })
})
