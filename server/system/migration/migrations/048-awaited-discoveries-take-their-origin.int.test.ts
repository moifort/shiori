import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { awaitedDiscoveriesTakeTheirOrigin } = await import(
  '~/system/migration/migrations/048-awaited-discoveries-take-their-origin'
)

let fake = resetFakeFirestore()

const awaited = (id: string, title: string, author: string, source: Record<string, unknown> = {}) =>
  fake.seed('awaited-editions', id, {
    id,
    userId: 'reader',
    format: 'audiobook',
    language: 'fr',
    watchKey: `${title.toLowerCase().replaceAll(' ', '-')}--${author.toLowerCase().replaceAll(' ', '-')}--audiobook--fr`,
    awaitedAt: new Date('2026-12-06'),
    source: { ownerId: 'reader', title, authors: [author], language: 'en', ...source },
  })

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('suggestion-queues', 'reader', {
    userId: 'reader',
    month: '2026-12',
    language: 'fr',
    suggestions: [{ originalTitle: 'Klara and the Sun', authors: ['Kazuo Ishiguro'] }],
  })
})

describe('an edition awaited on no shelf', () => {
  test('is named a discovery when its reader’s queue still suggests it', async () => {
    awaited('klara', 'Klara and the Sun', 'Kazuo Ishiguro')

    const result = await awaitedDiscoveriesTakeTheirOrigin.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 1 })
    expect(fake.data('awaited-editions', 'klara')?.origin).toBe('discovery')
  })

  test('is left alone when nothing says where it came from, or it says already', async () => {
    awaited('scan', 'Blindsight', 'Peter Watts')
    awaited('shelf', 'Klara and the Sun', 'Kazuo Ishiguro', { bookId: 'klara' })
    fake.seed('awaited-editions', 'kept', {
      ...fake.data('awaited-editions', 'scan'),
      id: 'kept',
      origin: 'scan',
    })

    const result = await awaitedDiscoveriesTakeTheirOrigin.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('awaited-editions', 'scan')?.origin).toBeUndefined()
  })
})
