import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { kindleBooksAwaitCatalogue } = await import(
  '~/system/migration/migrations/044-kindle-books-await-catalogue'
)

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown> = {}) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Lauren Roberts'],
    format: 'book',
    media: ['digital'],
    language: 'en',
    kindleAsin: 'B0G26NZ911',
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('the Kindle ebooks imported without an ISBN', () => {
  test('are flagged for the catalogue pass, whatever their origin was recorded as', async () => {
    seed('Powerless')
    seed('Reckless', { kindleAsin: undefined, origin: { kind: 'kindle' } })
    seed('Overwatch', { format: 'comic' })

    expect(await kindleBooksAwaitCatalogue.migrate({ db: fakeDb() })).toEqual({
      ok: true,
      transformed: 3,
    })
    for (const id of ['Powerless', 'Reckless', 'Overwatch'])
      expect(fake.data('books', id)?.awaitingCatalogue).toBe(true)
  })
})

describe('the other books', () => {
  test('are left alone: with an ISBN, on paper, recorded, nameless, a manual, or not Kindle', async () => {
    seed('Complete', { isbn13: '9781399728591' })
    seed('Paperback', { media: ['print', 'digital'] })
    seed('Recording', { format: 'audiobook', media: [] })
    seed('Nameless', { authors: [] })
    seed('Kindle Paperwhite User’s Guide', { authors: ['Amazon'] })
    seed('Scanned', { kindleAsin: undefined, origin: { kind: 'scan' } })

    expect(await kindleBooksAwaitCatalogue.migrate({ db: fakeDb() })).toEqual({
      ok: true,
      transformed: 0,
    })
  })
})
