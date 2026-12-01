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
const french = { node: { req: { headers: { 'accept-language': 'fr-FR' } } } }
const ask = (source: string, variableValues?: Record<string, unknown>) =>
  graphql({ schema, source, contextValue: { event: french, userId: reader }, variableValues })

let fake: FakeFirestore

const shelve = (id: string, title: string, author: string, status = 'read') =>
  fake.seed('books', id, {
    id,
    userId: reader,
    title,
    authors: [author],
    format: 'book',
    media: ['print'],
    genre: 'science-fiction',
    subgenres: [],
    narrators: [],
    language: 'fr',
    status,
    hidden: false,
    addedAt: new Date(),
  })

beforeEach(() => {
  fake = resetFakeFirestore()
  shelve('one', 'Fondation', 'Isaac Asimov')
  shelve('two', 'La Stratégie Ender', 'Orson Scott Card')
  shelve('three', 'La Mort de l’auteur', 'Nnedi Okorafor')
  // The French edition of Death of the Author, out, as the awaited editions'
  // pass kept it once a reader awaited it.
  fake.seed('releases', 'death-of-the-author--nnedi-okorafor--book--fr', {
    key: 'death-of-the-author--nnedi-okorafor--book--fr',
    title: 'Death of the Author',
    author: 'Nnedi Okorafor',
    originalLanguage: 'en',
    format: 'book',
    language: 'fr',
    checkedAt: new Date(),
    found: { title: 'La Mort de l’auteur', date: '2026-03-01', isbn13: '9782290343890' },
  })
})

const SECTIONS = `
  query ($format: ReleaseFormat!) {
    awardSections(format: $format) {
      genre
      winners { title state awaitableFormats awards { award year } }
    }
  }
`

describe('awardSections', () => {
  test('gives the reader’s genre a section of its latest winners', async () => {
    const result = await ask(SECTIONS, { format: 'BOOK' })
    expect(result.errors).toBeUndefined()
    const sections = result.data?.awardSections as {
      genre: string
      winners: { title: string; state: string; awaitableFormats: string[] }[]
    }[]

    expect(sections.map((section) => section.genre)).toEqual(['SCIENCE_FICTION'])
    expect(sections[0]?.winners[0]).toMatchObject({
      title: 'The Everlasting',
      state: 'UNANNOUNCED',
      awaitableFormats: ['BOOK', 'AUDIOBOOK'],
    })
    expect(sections[0]?.winners.map((winner) => winner.title)).not.toContain('La Mort de l’auteur')
  })

  test('is empty for a reader who reads no genre with awards enough', async () => {
    fake = resetFakeFirestore()
    shelve('one', 'Fondation', 'Isaac Asimov')
    const result = await ask(SECTIONS, { format: 'AUDIOBOOK' })
    expect(result.errors).toBeUndefined()
    expect(result.data?.awardSections).toEqual([])
  })
})
