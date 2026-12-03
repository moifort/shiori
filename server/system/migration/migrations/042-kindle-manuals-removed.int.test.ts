import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { kindleManualsRemoved } = await import(
  '~/system/migration/migrations/042-kindle-manuals-removed'
)

let fake = resetFakeFirestore()

const seed = (id: string, extra: Record<string, unknown>) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: id,
    authors: ['Amazon'],
    format: 'book',
    media: ['digital'],
    status: 'to-read',
    kindleAsin: `B0${id.length}TESTAAA`,
    ...extra,
  })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('the Kindle device manuals', () => {
  // The shapes found in production on 2026-12-03, as the import wrote them.
  test('are removed, in every language', async () => {
    for (const title of [
      'Kindle Paperwhite User’s Guide',
      "Guide d'utilisation Kindle Paperwhite",
      'Kindle Paperwhite-Benutzerhandbuch',
      'Руководство пользователя Kindle Paperwhite',
      'Kindle Paperwhite 用户指南',
      'Kindle Paperwhiteユーザーガイド',
    ])
      seed(title, {})

    const result = await kindleManualsRemoved.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 6 })
    expect(fake.data('books', 'Kindle Paperwhite User’s Guide')).toBeNull()
    expect(fake.data('books', 'Kindle Paperwhiteユーザーガイド')).toBeNull()
  })

  test('leave every book alone, Kindle or not', async () => {
    seed('Le Nom du vent', { authors: ['Patrick Rothfuss'] })
    seed('Kindle Paperwhite User’s Guide (scanned)', { kindleAsin: undefined })
    seed('The Everything Store', { authors: ['Brad Stone'] })

    const result = await kindleManualsRemoved.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('books', 'Le Nom du vent')).not.toBeNull()
    expect(fake.data('books', 'Kindle Paperwhite User’s Guide (scanned)')).not.toBeNull()
  })
})
