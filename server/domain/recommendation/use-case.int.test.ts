import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { RecommendationUseCase } = await import('~/domain/recommendation/use-case')
const { BookId } = await import('~/domain/book/primitives')

const reader = 'reader' as UserId
const marc = 'marc' as UserId
const when = new Date('2026-11-20T09:00:00Z')
let fake: FakeFirestore

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('friendships', 'marc--reader', {
    id: 'marc--reader',
    userIds: [marc, reader],
    since: when,
  })
  fake.seed('users', marc, { userId: marc, firstName: 'Marc' })
  for (const id of ['Projet', 'Silo'])
    fake.seed('books', id, {
      id,
      userId: marc,
      title: id,
      authors: ['Andy Weir'],
      format: 'book',
      media: ['print'],
      subgenres: [],
      narrators: [],
      status: 'read',
      hidden: false,
      addedAt: when,
    })
})

describe('the recommendations received', () => {
  test('are read in one query each, whatever their number', async () => {
    await RecommendationUseCase.recommend(marc, BookId('Projet'), [reader], 'fr', when)
    await RecommendationUseCase.recommend(marc, BookId('Silo'), [reader], 'fr', when)
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    const received = await RecommendationUseCase.received(reader, {}, when)

    expect(received.map((item) => item.book.title)).toEqual(['Projet', 'Silo'] as never)
    // Recommendations, friendships, library, wishes; the sender's profile by id.
    expect(fake.queryReads - before.queries).toBe(4)
    expect(fake.docReads - before.docs).toBe(1)
  })

  test('leave once the sender is no longer a friend', async () => {
    await RecommendationUseCase.recommend(marc, BookId('Projet'), [reader], 'fr', when)
    fake.seed('friendships', 'marc--reader', { id: 'marc--reader', userIds: [], since: when })

    expect(await RecommendationUseCase.received(reader, {}, when)).toEqual([])
  })
})
