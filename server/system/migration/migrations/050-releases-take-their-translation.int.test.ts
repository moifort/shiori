import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Timestamp } from 'firebase-admin/firestore'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
const asked: string[] = []
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async ({ title }: { title: string }) => {
    asked.push(title)
    if (title === 'Klara and the Sun')
      return [{ title: 'Klara et le soleil', isbn13: '9782072927546' }]
    if (title === 'Guards! Guards!') return 'unreachable'
    if (title === 'Snow Crash') return [{ title: 'Le samouraï virtuel', translatedFrom: 'en' }]
    return []
  },
}))
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  publishedCoverOf: async () => 'https://covers.example/klara-fr.jpg',
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isImageAt: async () => true,
  isCoverGone: async () => false,
  shelfCoverOf: async () => undefined,
}))

const { releasesTakeTheirTranslation } = await import(
  '~/system/migration/migrations/050-releases-take-their-translation'
)

let fake = resetFakeFirestore()

type Kept = {
  originalLanguage?: string
  translation?: { lookedUpAt?: Date; edition?: unknown }
} | null
const release = (key: string) => fake.data('releases', key) as Kept

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  fake.seed('awaited-editions', 'klara', {
    id: 'klara',
    userId: 'reader',
    format: 'audiobook',
    language: 'fr',
    watchKey: 'klara-and-the-sun--kazuo-ishiguro--audiobook--fr',
    awaitedAt: new Date('2026-12-06'),
    source: {
      ownerId: 'reader',
      title: 'Klara and the Sun',
      authors: ['Kazuo Ishiguro'],
      language: 'en',
    },
  })
  fake.seed('awaited-editions', 'snow-crash', {
    id: 'snow-crash',
    userId: 'reader',
    format: 'audiobook',
    language: 'fr',
    watchKey: 'snow-crash--neal-stephenson--audiobook--fr',
    awaitedAt: new Date('2026-12-06'),
    source: {
      ownerId: 'reader',
      title: 'Snow Crash',
      authors: ['Neal Stephenson'],
      language: 'fr',
    },
  })
  fake.seed('suggestion-queues', 'reader', {
    userId: 'reader',
    month: '2026-12',
    language: 'fr',
    suggestions: [
      { originalTitle: 'Klara and the Sun', authors: ['Kazuo Ishiguro'], language: 'en' },
      { originalTitle: 'Backyard Starship', authors: ['J.N. Chaney'], language: 'en' },
      { originalTitle: 'Guards! Guards!', authors: ['Terry Pratchett'], language: 'en' },
    ],
  })
})

describe('the books awaited and suggested', () => {
  test('take their French translation, once per book whatever the format', async () => {
    await releasesTakeTheirTranslation.migrate({ db: fakeDb() })

    expect(asked.sort()).toEqual([
      'Backyard Starship',
      'Guards! Guards!',
      'Klara and the Sun',
      'Snow Crash',
    ])
    for (const format of ['audiobook', 'book'])
      expect(
        release(`klara-and-the-sun--kazuo-ishiguro--${format}--fr`)?.translation?.edition,
      ).toEqual({
        title: 'Klara et le soleil',
        isbn13: '9782072927546',
        coverUrl: 'https://covers.example/klara-fr.jpg',
      })
  })

  test('keep the original when none is listed, and are asked again when the catalogue failed', async () => {
    await releasesTakeTheirTranslation.migrate({ db: fakeDb() })

    const untranslated = release('backyard-starship--j-n-chaney--book--fr')
    expect(untranslated?.translation?.lookedUpAt).toBeDefined()
    expect(untranslated?.translation?.edition).toBeUndefined()
    expect(fake.data('releases', 'guards-guards--terry-pratchett--book--fr')).toBeNull()
  })

  test('take the language their translation was made from when labelled in the one awaited', async () => {
    await releasesTakeTheirTranslation.migrate({ db: fakeDb() })

    const snowCrash = fake.data('awaited-editions', 'snow-crash') as {
      source: { language: string }
    }
    expect(snowCrash.source.language).toBe('en')
    expect(release('snow-crash--neal-stephenson--audiobook--fr')?.originalLanguage).toBe('en')
    const klara = fake.data('awaited-editions', 'klara') as { source: { language: string } }
    expect(klara.source.language).toBe('en')
  })

  test('keep their dates as dates when their language is corrected', async () => {
    // 2026-12-07: read bare, the edition holds Timestamps; saved again, each
    // became a map of `_seconds` and `_nanoseconds`, and the wishlist failed.
    const awaitedAt = new Date('2026-11-30T19:08:41.343Z')
    fake.seed('awaited-editions', 'snow-crash', {
      ...(fake.data('awaited-editions', 'snow-crash') as object),
      awaitedAt: Timestamp.fromDate(awaitedAt),
      notifiedAt: Timestamp.fromDate(awaitedAt),
    })

    await releasesTakeTheirTranslation.migrate({ db: fakeDb() })

    const snowCrash = fake.data('awaited-editions', 'snow-crash') as Record<string, unknown>
    expect((snowCrash.source as { language: string }).language).toBe('en')
    expect(snowCrash.awaitedAt).toEqual(awaitedAt)
    expect(snowCrash.notifiedAt).toEqual(awaitedAt)
  })
})
