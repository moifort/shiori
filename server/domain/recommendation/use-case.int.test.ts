import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
const pushed: string[] = []
mock.module('~/system/apns', () => ({
  Apns: {
    send: async (_device: unknown, message: { body: string }) => {
      pushed.push(message.body)
      return 'sent'
    },
  },
}))

const { RecommendationUseCase } = await import('~/domain/recommendation/use-case')
const { BookId } = await import('~/domain/book/primitives')
const { NotificationCommand } = await import('~/domain/notification/command')
const { DeviceToken } = await import('~/domain/notification/primitives')

const reader = 'reader' as UserId
const marc = 'marc' as UserId
const when = new Date('2026-11-20T09:00:00Z')
let fake: FakeFirestore

beforeEach(() => {
  fake = resetFakeFirestore()
  pushed.length = 0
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

describe('a recommendation', () => {
  test('is pushed in the friend’s language, not the sender’s', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Alix', language: 'en' })
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')

    await RecommendationUseCase.recommend(marc, BookId('Projet'), [reader], 'fr', when)

    expect(pushed).toEqual(['I recommend Projet, by Andy Weir.'])
  })

  test('is pushed in the sender’s to a friend whose account holds no language yet', async () => {
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')

    await RecommendationUseCase.recommend(marc, BookId('Projet'), [reader], 'fr', when)

    expect(pushed).toEqual(["Je te conseille Projet, d'Andy Weir."])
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
    // Recommendations, friendships, library, wishes; the sender's profile and
    // the reader's `users/{reader}` library-version read on a cold cache
    // (shared with `languageOfReader` on GraphQL requests).
    expect(fake.queryReads - before.queries).toBe(4)
    expect(fake.docReads - before.docs).toBe(2)
  })

  test('leave once the sender is no longer a friend', async () => {
    await RecommendationUseCase.recommend(marc, BookId('Projet'), [reader], 'fr', when)
    fake.seed('friendships', 'marc--reader', { id: 'marc--reader', userIds: [], since: when })

    expect(await RecommendationUseCase.received(reader, {}, when)).toEqual([])
  })
})
