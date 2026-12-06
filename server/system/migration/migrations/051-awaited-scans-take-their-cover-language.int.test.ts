import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { awaitedScansTakeTheirCoverLanguage } = await import(
  '~/system/migration/migrations/051-awaited-scans-take-their-cover-language'
)

let fake = resetFakeFirestore()

const awaited = (id: string, title: string, author: string, extra: object = {}) =>
  fake.seed('awaited-editions', id, {
    id,
    userId: 'reader',
    format: 'audiobook',
    language: 'fr',
    watchKey: `${id}--audiobook--fr`,
    awaitedAt: new Date('2026-12-06'),
    source: { ownerId: 'reader', title, authors: [author], language: 'fr', ...extra },
  })

const scanned = (id: string, title: string, author: string, language?: string, isbn13?: string) =>
  fake.seed('scan-cache', id, {
    imageHash: id,
    language: 'fr',
    cachedAt: new Date('2026-12-01'),
    result: {
      recognized: true,
      title,
      authors: [author],
      ...(language ? { language } : {}),
      ...(isbn13 ? { isbn13 } : {}),
    },
  })

const languageOf = (id: string) =>
  (fake.data('awaited-editions', id) as { source: { language: string } }).source.language

describe('051 awaited scans take their cover language', () => {
  beforeEach(() => {
    fake = resetFakeFirestore()
  })

  test('an English cover makes the book awaited English', async () => {
    awaited('backyard', 'Backyard Starship', 'J.N. Chaney')
    awaited('strife', 'Children of Strife', 'Adrian Tchaikovsky')
    scanned('a', 'Backyard Starship', 'J.N. Chaney', 'en')
    scanned('b', 'Children of Strife', 'Adrian Tchaikovsky', 'en', '9781035057795')
    awaited('tomorrows', 'All Tomorrows', 'C. M. Kösemen')

    const outcome = await awaitedScansTakeTheirCoverLanguage.migrate({ db: fakeDb() })

    expect(outcome).toEqual({ ok: true, transformed: 3 })
    expect(languageOf('tomorrows')).toBe('en')
    expect(languageOf('backyard')).toBe('en')
    expect(languageOf('strife')).toBe('en')
  })

  test('a French ISBN, a silent cover or disagreeing scans leave the book as it is', async () => {
    awaited('hercules', 'Blood of Hercules', 'Jasmine Mas')
    awaited('eriophora', 'Eriophora', 'Peter Watts')
    awaited('split', 'Artemis', 'Andy Weir')
    scanned('h', 'Blood of Hercules', 'Jasmine Mas', 'en', '9782386432255')
    scanned('e', 'Eriophora', 'Peter Watts', 'fr')
    scanned('s1', 'Artemis', 'Andy Weir', 'en')
    scanned('s2', 'Artemis', 'Andy Weir', 'fr')

    const outcome = await awaitedScansTakeTheirCoverLanguage.migrate({ db: fakeDb() })

    expect(outcome).toEqual({ ok: true, transformed: 0 })
    for (const id of ['hercules', 'eriophora', 'split']) expect(languageOf(id)).toBe('fr')
  })

  test('a book from a shelf, or already in another language, is left alone', async () => {
    awaited('shelved', 'Snow Crash', 'Neal Stephenson', { bookId: 'book-1' })
    awaited('foreign', 'Gormenghast', 'Mervyn Peake', { language: 'de' })
    scanned('s', 'Snow Crash', 'Neal Stephenson', 'en')
    scanned('g', 'Gormenghast', 'Mervyn Peake', 'en')

    await awaitedScansTakeTheirCoverLanguage.migrate({ db: fakeDb() })

    expect(languageOf('shelved')).toBe('fr')
    expect(languageOf('foreign')).toBe('de')
  })
})
