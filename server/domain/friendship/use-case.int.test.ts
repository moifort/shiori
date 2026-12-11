import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  inConcurrentFakeRequests,
  resetFakeFirestore,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

const { FriendshipUseCase } = await import('~/domain/friendship/use-case')

const reader = 'reader' as UserId
const friend = 'friend' as UserId
const now = new Date('2026-10-15T16:00:00Z')
const yesterday = new Date('2026-10-14T16:00:00Z')
let fake: FakeFirestore
let shelved = 0

const shelve = (owner: UserId, title: string, favorite = false) => {
  shelved += 1
  fake.seed('books', `book-${shelved}`, {
    id: `book-${shelved}`,
    userId: owner,
    title,
    authors: ['Dan Simmons'],
    format: 'book',
    media: ['print'],
    genre: 'science-fiction',
    subgenres: [],
    narrators: [],
    language: 'fr',
    status: 'read',
    hidden: false,
    addedAt: yesterday,
    ...(favorite ? { favorite: true, favoritedAt: yesterday } : {}),
  })
}

beforeEach(() => {
  fake = resetFakeFirestore()
  shelved = 0
  fake.seed('friendships', 'friend--reader', {
    id: 'friend--reader',
    userIds: [friend, reader],
    since: yesterday,
  })
  fake.seed('users', friend, { userId: friend, firstName: 'Camille' })
  shelve(reader, 'Hypérion')
  shelve(reader, 'La Chute d’Hypérion')
  shelve(friend, 'Endymion', true)
  shelve(friend, 'L’Éveil d’Endymion')
  shelve(friend, 'Ilium')
})

describe('the friends’ hearts, asked for together', () => {
  /** The dashboard's news and Découvrir's shelf, each as its own request.
   *  Each scans the friendships and the reader's library — one document and
   *  two — and reads the friend's projection of their hearts; the first one
   *  finds none and builds it from the friend's shelf and saga opinions —
   *  three documents and none. */
  const favorites = () => FriendshipUseCase.recentFavorites(reader, now)
  const recommendations = () => FriendshipUseCase.recommendations(reader, now)
  const reads = () => ({ queries: fake.queryReads, docs: fake.queriedDocs })

  test('one after the other, only the first reads the friend’s library', async () => {
    const before = reads()

    const [hearts] = await inConcurrentFakeRequests([favorites])
    await inConcurrentFakeRequests([recommendations])

    expect(hearts).toHaveLength(1)
    expect(fake.queryReads - before.queries).toBe(2 + 2 + 2)
    expect(fake.queriedDocs - before.docs).toBe(1 + 2 + 3 + (1 + 2))
  })

  test('once built, neither reads the friend’s library', async () => {
    await inConcurrentFakeRequests([favorites])
    const before = reads()

    await inConcurrentFakeRequests([favorites])
    await inConcurrentFakeRequests([recommendations])

    // `favorites` hits the cached `names` tier (1 friendships query);
    // `recommendations` upgrades to the shelf tier once (friendships + library).
    expect(fake.queryReads - before.queries).toBe(1 + 2)
    expect(fake.queriedDocs - before.docs).toBe(1 + (1 + 2))
  })

  test('sent together, they read each library once between them', async () => {
    fake.answerQueriesAfter(10)
    const before = reads()

    await inConcurrentFakeRequests<unknown>([recommendations, favorites])

    expect(fake.queryReads - before.queries).toBe(4)
    expect(fake.queriedDocs - before.docs).toBe(1 + 2 + 3)
  })

  /** The news asks only the names of the reader's books, the shelf the books
   *  themselves: asked first, the names cannot wait on a read not yet begun,
   *  and are read beside it — two of the reader's documents more, a seventh of
   *  their weight. */
  test('sent together, the names asked first are read beside the library', async () => {
    fake.answerQueriesAfter(10)
    const before = reads()

    await inConcurrentFakeRequests<unknown>([favorites, recommendations])

    expect(fake.queryReads - before.queries).toBe(5)
    expect(fake.queriedDocs - before.docs).toBe(1 + 2 + 3 + 2)
  })
})

describe('the book in progress on the reader’s shelf', () => {
  const seedReading = (id: string, title: string, dates: Record<string, Date>) =>
    fake.seed('books', id, {
      id,
      userId: reader,
      title,
      authors: ['Donato Carrisi'],
      format: 'audiobook',
      media: [],
      subgenres: [],
      narrators: [],
      language: 'fr',
      status: 'reading',
      hidden: false,
      addedAt: yesterday,
      ...dates,
    })

  // The recording listened to leads, though the other one's status was put
  // right later — as on the reader's own dashboard.
  test('is the one last listened to, not the one last marked started', async () => {
    seedReading('listened', 'Le Chuchoteur', {
      startedAt: new Date('2026-10-01T20:00:00Z'),
      listenedAt: new Date('2026-10-15T12:00:00Z'),
      updatedAt: new Date('2026-10-15T12:00:00Z'),
    })
    seedReading('put-right', 'Interférence Système', {
      startedAt: new Date('2026-10-15T15:00:00Z'),
      listenedAt: new Date('2026-10-02T20:00:00Z'),
      updatedAt: new Date('2026-10-15T15:00:00Z'),
      statusChangedAt: new Date('2026-10-15T15:00:00Z'),
    })

    const shelf = await FriendshipUseCase.ownShelf(reader)

    expect(shelf.reading.map((book) => String(book.title))).toEqual([
      'Le Chuchoteur',
      'Interférence Système',
    ])
  })
})

describe('a friend’s book taken onto the reader’s shelf', () => {
  test('takes the cover the friend’s page draws, the one they chose included', async () => {
    fake.seed('books', 'chosen', {
      id: 'chosen',
      userId: friend,
      title: 'Fondation',
      authors: ['Isaac Asimov'],
      format: 'book',
      media: ['print'],
      subgenres: [],
      narrators: [],
      language: 'fr',
      status: 'read',
      hidden: false,
      addedAt: yesterday,
      publishedCoverUrl: 'https://covers.example/published.jpg',
      chosenCover: { source: 'url', url: 'https://covers.example/chosen.jpg' },
    })

    const copy = await FriendshipUseCase.copyBook(reader, friend, 'chosen' as never, 'to-read')

    expect(copy).toMatchObject({ publishedCoverUrl: 'https://covers.example/chosen.jpg' })
  })
})
