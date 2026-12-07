import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { BookId } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { type FakeFirestore, fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

const { FriendshipUseCase } = await import('~/domain/friendship/use-case')

const reader = 'reader' as UserId
const camille = 'camille' as UserId
const guillaume = 'guillaume' as UserId
const stranger = 'stranger' as UserId
const october = new Date('2026-10-12T10:00:00Z')
const december = new Date('2026-12-02T10:00:00Z')
const shelvedDay = new Date('2026-09-01T10:00:00Z')
let fake: FakeFirestore
let shelved = 0

const shelve = (
  owner: UserId,
  title: string,
  extra: Record<string, unknown> = {},
  author = 'Dan Simmons',
): BookId => {
  shelved += 1
  const id = `book-${shelved}`
  fake.seed('books', id, {
    id,
    userId: owner,
    title,
    authors: [author],
    format: 'book',
    media: ['print'],
    subgenres: [],
    narrators: [],
    language: 'fr',
    status: 'read',
    hidden: false,
    addedAt: shelvedDay,
    ...extra,
  })
  return id as BookId
}

const befriend = (friend: UserId, firstName: string) => {
  const ids = [friend, reader].toSorted()
  fake.seed('friendships', ids.join('--'), { id: ids.join('--'), userIds: ids, since: shelvedDay })
  fake.seed('users', friend, { userId: friend, firstName })
}

let endymion: BookId

beforeEach(() => {
  fake = resetFakeFirestore()
  shelved = 0
  befriend(camille, 'Camille')
  befriend(guillaume, 'Guillaume')
  fake.seed('users', stranger, { userId: stranger, firstName: 'Inconnu' })
  endymion = shelve(reader, 'Endymion', { note: 'Plus lent qu’Hypérion.' })
})

describe('what the friends said of a book the reader keeps', () => {
  test('one bubble per friend who said something, the oldest first', async () => {
    shelve(camille, 'Endymion', {
      rating: 5,
      ratedAt: december,
      favorite: true,
      favoritedAt: december,
    })
    shelve(guillaume, 'Endymion', {
      rating: 4,
      ratedAt: october,
      note: 'Le meilleur des quatre.',
      notedAt: october,
    })

    const opinions = await FriendshipUseCase.opinionsOn(reader, endymion)

    expect(opinions.map((opinion) => opinion.firstName)).toEqual(['Guillaume', 'Camille'])
    expect(opinions[0]).toMatchObject({
      rating: 4,
      favorite: false,
      note: 'Le meilleur des quatre.',
    })
    expect(opinions[0]?.saidAt).toEqual(october)
    expect(opinions[1]).toMatchObject({ rating: 5, favorite: true })
    expect(opinions[1]?.note).toBeUndefined()
  })

  test('leaves out a friend who said nothing, a hidden copy, a stranger and a namesake', async () => {
    shelve(camille, 'Endymion')
    shelve(guillaume, 'Endymion', { rating: 3, hidden: true })
    shelve(stranger, 'Endymion', { rating: 5 })
    shelve(guillaume, 'Endymion', { rating: 2 }, 'Somebody Else')

    expect(await FriendshipUseCase.opinionsOn(reader, endymion)).toEqual([])
  })

  test('counts a friend’s recording of the same story, as one opinion with their paperback', async () => {
    shelve(guillaume, 'Endymion', { format: 'audiobook', rating: 3, ratedAt: october })
    shelve(guillaume, 'Endymion', { rating: 4, note: 'Relu sur papier.', notedAt: december })

    const [opinion, ...rest] = await FriendshipUseCase.opinionsOn(reader, endymion)

    expect(rest).toEqual([])
    expect(opinion).toMatchObject({ rating: 4, note: 'Relu sur papier.' })
    expect(opinion?.saidAt).toEqual(december)
  })

  test('dates an opinion older than its dates by the day the book was finished', async () => {
    const finished = new Date('2026-08-20T10:00:00Z')
    shelve(camille, 'Endymion', { rating: 4, finishedAt: finished })

    const [opinion] = await FriendshipUseCase.opinionsOn(reader, endymion)

    expect(opinion?.saidAt).toEqual(finished)
  })

  test('is empty for a book that is not the reader’s', async () => {
    const theirs = shelve(camille, 'Endymion', { rating: 5 })

    expect(await FriendshipUseCase.opinionsOn(reader, theirs)).toEqual([])
  })

  test('reads the friends’ copies of that title, never their libraries', async () => {
    for (const title of ['Hypérion', 'Ilium', 'Olympos', 'Terreur', 'Carrion Comfort'])
      for (const friend of [camille, guillaume]) shelve(friend, title, { rating: 4 })
    shelve(camille, 'Endymion', { rating: 5 })
    const [docs, queries, queried] = [fake.docReads, fake.queryReads, fake.queriedDocs]

    await FriendshipUseCase.opinionsOn(reader, endymion)

    // The reader's book; the friendships (two) and Camille's copy, one query each.
    expect(fake.docReads - docs).toBe(1 + 1)
    expect(fake.queryReads - queries).toBe(2)
    expect(fake.queriedDocs - queried).toBe(2 + 1)
  })
})

describe('what the friends said under a friend’s book', () => {
  test('the book’s owner among the friends, and the reader’s own note with its day', async () => {
    const theirs = shelve(camille, 'Endymion', { rating: 5, favorite: true, ratedAt: december })
    shelve(guillaume, 'Endymion', { rating: 4, ratedAt: october })

    const result = await FriendshipUseCase.opinionsOnFriendBook(reader, camille, theirs)

    expect(result.opinions.map((opinion) => opinion.firstName)).toEqual(['Guillaume', 'Camille'])
    expect(result.note as string | undefined).toBe('Plus lent qu’Hypérion.')
    // A note older than its dates is dated by the day the book was shelved.
    expect(result.notedAt).toEqual(shelvedDay)
  })

  test('keeps the reader’s note on a copy they marked "do not share"', async () => {
    const theirs = shelve(camille, 'Endymion', { rating: 5 })
    shelve(reader, 'Endymion', {
      format: 'audiobook',
      hidden: true,
      note: 'Réécouté.',
      notedAt: december,
    })

    const result = await FriendshipUseCase.opinionsOnFriendBook(reader, camille, theirs)

    expect(result.note as string | undefined).toBe('Réécouté.')
    expect(result.notedAt).toEqual(december)
  })

  test('is empty for a stranger’s book and for a copy marked "do not share"', async () => {
    const strangers = shelve(stranger, 'Endymion', { rating: 5 })
    const hidden = shelve(camille, 'Endymion', { rating: 5, hidden: true })

    expect(await FriendshipUseCase.opinionsOnFriendBook(reader, stranger, strangers)).toEqual({
      opinions: [],
    })
    expect(await FriendshipUseCase.opinionsOnFriendBook(reader, camille, hidden)).toEqual({
      opinions: [],
    })
  })

  test('reads the copies of that title, never a library', async () => {
    for (const title of ['Hypérion', 'Ilium', 'Olympos'])
      for (const friend of [camille, guillaume]) shelve(friend, title, { rating: 4 })
    const theirs = shelve(camille, 'Endymion', { rating: 5 })
    const [docs, queries, queried] = [fake.docReads, fake.queryReads, fake.queriedDocs]

    await FriendshipUseCase.opinionsOnFriendBook(reader, camille, theirs)

    // Camille's book and her profile; the friendships (two) and the copies
    // (hers and the reader's), one query each.
    expect(fake.docReads - docs).toBe(1 + 1)
    expect(fake.queryReads - queries).toBe(2)
    expect(fake.queriedDocs - queried).toBe(2 + 2)
  })
})
