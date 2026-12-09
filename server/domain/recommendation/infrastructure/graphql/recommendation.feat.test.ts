import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { graphql } from 'graphql'
import type { UserId } from '~/domain/shared/types'
import { type FakeFirestore, fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))
mock.module('~/system/identity', () => ({
  deleteAuthUser: async () => undefined,
  uidsOfEmails: async () => [],
}))
const { schema } = await import('~/domain/shared/graphql/schema')

const reader = 'reader' as UserId
const marc = 'marc' as UserId
const stranger = 'stranger' as UserId
const french = { node: { req: { headers: { 'accept-language': 'fr-FR' } } } }
const as = (userId: UserId) => (source: string, variableValues?: Record<string, unknown>) =>
  graphql({ schema, source, contextValue: { event: french, userId }, variableValues })

let fake: FakeFirestore
const when = new Date('2026-11-20T09:00:00Z')

beforeEach(() => {
  fake = resetFakeFirestore()
  fake.seed('friendships', 'marc--reader', {
    id: 'marc--reader',
    userIds: [marc, reader],
    since: when,
  })
  fake.seed('users', marc, {
    userId: marc,
    firstName: 'Marc',
    avatar: { kind: 'hero', hero: 'holmes' },
  })
  const book = (id: string, extra: Record<string, unknown>) =>
    fake.seed('books', id, {
      id,
      userId: marc,
      title: id,
      authors: ['Andy Weir'],
      format: 'book',
      media: ['print'],
      subgenres: [],
      narrators: [],
      language: 'fr',
      status: 'read',
      rating: 4,
      note: 'Mes remarques',
      hidden: false,
      addedAt: when,
      publishedCoverUrl: 'https://covers.example/pdc.jpg',
      ...extra,
    })
  book('Projet', {})
  book('Secret', { hidden: true })
  book('EnCours', { status: 'reading' })
})

const recommend = (bookId: string, friendIds: string[], userId = marc) =>
  as(userId)(
    'mutation ($b: BookId!, $f: [UserId!]!) { recommendBook(bookId: $b, friendIds: $f) }',
    {
      b: bookId,
      f: friendIds,
    },
  )

const RECEIVED =
  '{ receivedRecommendations { id friendFirstName friendAvatarHero title authors coverUrl inLibrary wished awaitableFormats wishableFormats } }'

describe('recommending a book to a friend', () => {
  test('reaches the friend, once, with the catalogue facts only', async () => {
    const first = await recommend('Projet', [reader])
    expect(first.errors).toBeUndefined()
    expect(first.data).toEqual({ recommendBook: [reader] })
    expect((await recommend('Projet', [reader])).data).toEqual({ recommendBook: [] })

    const { data, errors } = await as(reader)(RECEIVED)
    expect(errors).toBeUndefined()
    expect(data).toMatchObject({
      receivedRecommendations: [
        {
          friendFirstName: 'Marc',
          friendAvatarHero: 'HOLMES',
          title: 'Projet',
          authors: ['Andy Weir'],
          coverUrl: 'https://covers.example/pdc.jpg',
          inLibrary: false,
          wished: false,
          // Printed in French, read in French: its recording may be awaited.
          awaitableFormats: ['AUDIOBOOK'],
          wishableFormats: ['BOOK'],
        },
      ],
    })
    const stored = fake.data(
      'recommendations',
      (data as { receivedRecommendations: { id: string }[] }).receivedRecommendations[0]?.id ?? '',
    )
    expect(JSON.stringify(stored)).not.toContain('Mes remarques')
    expect(stored).not.toHaveProperty('book.rating')
  })

  test('greys the friends it went to already', async () => {
    await recommend('Projet', [reader])
    const { data } = await as(marc)('{ bookRecommendedTo(bookId: "Projet") }')
    expect(data).toEqual({ bookRecommendedTo: [reader] })
  })

  test('refuses a book not read, one kept to oneself, and a stranger', async () => {
    expect((await recommend('EnCours', [reader])).errors?.[0]?.extensions?.code).toBe(
      'NOT_RECOMMENDABLE',
    )
    expect((await recommend('Secret', [reader])).errors?.[0]?.extensions?.code).toBe(
      'NOT_RECOMMENDABLE',
    )
    expect((await recommend('Projet', [stranger])).errors?.[0]?.extensions?.code).toBe(
      'BAD_USER_INPUT',
    )
    expect((await recommend('Nope', [reader])).errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })
})

describe('a recommendation received', () => {
  test('is a RECOMMENDED event of the feed, put forward until turned down', async () => {
    await recommend('Projet', [reader])
    const feed = async () =>
      (
        (
          await as(reader)(
            '{ newsFeed(limit: 10) { events { kind title putForward friendFirstName } } }',
          )
        ).data as { newsFeed: { events: { kind: string; putForward: boolean }[] } }
      ).newsFeed.events.filter((event) => event.kind === 'RECOMMENDED')

    expect(await feed()).toEqual([
      { kind: 'RECOMMENDED', title: 'Projet', putForward: true, friendFirstName: 'Marc' },
    ] as never)

    const id = ((await as(reader)(RECEIVED)).data as { receivedRecommendations: { id: string }[] })
      .receivedRecommendations[0]?.id
    const dismissed = await as(reader)(
      'mutation ($id: RecommendationId!) { dismissRecommendation(id: $id) }',
      { id },
    )
    expect(dismissed.data).toEqual({ dismissRecommendation: true })

    expect((await as(reader)(RECEIVED)).data).toEqual({ receivedRecommendations: [] })
    expect((await feed())[0]?.putForward).toBe(false)

    const back = await as(reader)(
      'mutation ($id: RecommendationId!) { dismissRecommendation(id: $id, dismissed: false) }',
      { id },
    )
    expect(back.errors).toBeUndefined()
    expect((await feed())[0]?.putForward).toBe(true)
  })

  test('is never told to anybody else', async () => {
    await recommend('Projet', [reader])
    expect((await as(marc)(RECEIVED)).data).toEqual({ receivedRecommendations: [] })
    const dismissed = await as(marc)('mutation { dismissRecommendation(id: "reader~marc~x") }')
    expect(dismissed.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })
})
