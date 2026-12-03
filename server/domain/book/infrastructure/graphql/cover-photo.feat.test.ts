import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { graphql } from 'graphql'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'
import { fakeObjectStore } from '~/test/fake-object-store'
import { offlineCatalogues } from '~/test/offline-catalogues'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
offlineCatalogues()
let objects = fakeObjectStore()
mock.module('~/system/object-store', () => ({ objectStore: () => objects.store }))

const { schema } = await import('~/domain/shared/graphql/schema')

const userId = 'reader-1' as UserId
const execute = (source: string) => graphql({ schema, source, contextValue: { event: {}, userId } })

/** The first bytes of a JPEG, enough for the bucket to be told one. */
const PHOTO = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')
const MILADY = 'https://m.media-amazon.com/images/P/2811200169.01._SCLZZZZZZZ_.jpg'

const addWolf = async (extra = '') => {
  const result = await execute(`mutation {
    addBook(input: {
      title: "L'Heure du loup", authors: ["Robert McCammon"], language: FR,
      isbn13: "9782811200169", coverUrl: "${MILADY}", coverPhotoBase64: "${PHOTO}" ${extra}
    }) { id coverUrl }
  }`)
  expect(result.errors).toBeUndefined()
  return (result.data as { addBook: { id: string; coverUrl: string } }).addBook
}

beforeEach(() => {
  resetFakeFirestore()
  objects = fakeObjectStore()
})

describe('a scanned book whose edition was guessed', () => {
  // A 2026 reissue of « L'Heure du loup », in no free catalogue yet, took
  // Milady's 2008 cover from the guessed ISBN (2026-12-03).
  test('is drawn with the cover the reader photographed, the guessed one kept aside', async () => {
    const book = await addWolf()

    expect(book.coverUrl).toStartWith('https://fake.store/covers/reader-1/')
    expect(objects.count()).toBe(1)
    const stored = fakeDb().collection('books').doc(book.id)
    const record = (await stored.get()).data()
    expect(record?.publishedCoverUrl).toBe(MILADY)
    expect(String(objects.contentTypeOf(record?.coverPath))).toBe('image/jpeg')
  })

  test('leaves its photo when it joins a record that already has one', async () => {
    const first = await addWolf()
    const second = await addWolf()

    expect(second.id).toBe(first.id)
    expect(objects.count()).toBe(1)
  })

  test('takes its photo away when it is deleted', async () => {
    const book = await addWolf()

    const result = await execute(`mutation { deleteBook(id: "${book.id}") }`)

    expect(result.errors).toBeUndefined()
    expect(objects.count()).toBe(0)
  })

  test('refuses a photo that is no JPEG', async () => {
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')

    const result = await execute(`mutation {
      addBook(input: { title: "Carnets", coverPhotoBase64: "${png}" }) { id }
    }`)

    expect(result.errors?.[0]?.extensions?.code).toBe('BAD_USER_INPUT')
    expect(objects.count()).toBe(0)
  })
})
