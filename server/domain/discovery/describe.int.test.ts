import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
// Searches are paid unless a test says otherwise: that is when a lookup spends the reader's
// allowance, and the case these tests were written for.
const freeSearches = false
mock.module('~/system/gemini/free-searches', () => ({ freeSearchesLeft: async () => freeSearches }))
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))
mock.module('~/system/config', () => ({
  // The readers subscribe: there is no free plan, so a described page is a subscriber's.
  config: () => ({ googleApiKey: 'test-key', premiumUserIds: ['reader', 'other'] }),
}))

/** Stands in for Gemini's grounded step: what it was asked about, and a
 *  description of the fourth volume. */
const asked: string[] = []
mock.module('~/system/gemini', () => ({
  generate: async ({ parts }: { parts: { text: string }[] }) => {
    asked.push(parts[0]?.text ?? '')
    return {
      usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 0, searches: 1 },
      value: {
        title: 'Carl 4',
        authors: ['Matt Dinniman'],
        synopsis: 'Carl descend au quatrième étage.',
        genre: 'fantasy',
        subgenres: ['LitRPG'],
        firstPublishedIn: 2022,
        pageCount: 612,
        seriesName: 'Dungeon Crawler Carl',
        volumeNumber: 4,
        volumeKind: 'main',
      },
    }
  },
}))
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  shelfCoverOf: async () => undefined,
  publishedCoverOf: async () => undefined,
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isImageAt: async () => true,
  isCoverGone: async () => false,
}))
// Open Library is a network call: without this mock the test reaches it, or not, depending
// on whether another file mocked it first in the same run (mock.module is process-wide).
mock.module('~/domain/book/infrastructure/open-library', () => ({
  openLibraryWorksOf: async () => [],
  openLibraryEditionOf: async () => undefined,
  openLibraryIsbnsOf: async () => [],
  openLibraryCoverOf: async () => undefined,
  openLibraryCoverByTitle: async () => undefined,
}))

/** Audible sells the recording, read by Jeff Hays. */
const searchedAudible: string[] = []
mock.module('~/domain/discovery/infrastructure/audible-catalogue', () => ({
  audibleProductTitled: async () => 'unknown',
  audibleEditionOf: async (title: string) => {
    searchedAudible.push(title)
    return {
      title,
      authors: ['Matt Dinniman'],
      narrators: ['Jeff Hays'],
      publisher: 'Audible Studios',
      synopsis: 'Le livre audio événement !',
      durationMinutes: 1200,
      coverUrl: 'https://m.media-amazon.com/carl4.jpg',
    }
  },
  audibleProductOf: async () => 'unknown',
  audibleSeriesOf: async () => 'unknown',
}))

const { DiscoveryUseCase } = await import('~/domain/discovery/use-case')
const { monthOf } = await import('~/domain/quota/business-rules')
const { shownVolumeOf, volumeShownOf } = await import('~/domain/discovery/business-rules')
const { releaseViewOf } = await import('~/domain/release/business-rules')
const { VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')

const reader = 'reader' as UserId
const other = 'other' as UserId
const printed = seriesKeyOf('Dungeon Crawler Carl', 'Matt Dinniman', 'book')
let fake: FakeFirestore

const quotaDoc = (userId: UserId) => `${userId}~${monthOf(new Date())}`
const spent = (userId: UserId) =>
  (fake.data('ai-quotas', quotaDoc(userId)) as { scans: number } | null)?.scans ?? 0

const volume = {
  title: 'Carl 4',
  authors: ['Matt Dinniman'],
  format: 'book',
  language: 'fr',
  series: { id: printed, name: 'Dungeon Crawler Carl', volume: VolumeNumber(4), kind: 'main' },
  isbn13: '9782226488190',
  coverUrl: 'https://covers.example/carl4.jpg',
} as never

beforeEach(() => {
  fake = resetFakeFirestore()
  asked.length = 0
  searchedAudible.length = 0
})

describe('a shown book’s page', () => {
  test('is described by the model and keeps the book the app named, spending one scan', async () => {
    const description = await DiscoveryUseCase.describeRelease(reader, volume, 'fr')

    expect(description).toMatchObject({
      book: {
        title: 'Carl 4',
        format: 'book',
        language: 'fr',
        synopsis: 'Carl descend au quatrième étage.',
        genre: 'fantasy',
        pageCount: 612,
        isbn13: '9782226488190',
        coverUrl: 'https://covers.example/carl4.jpg',
        series: { id: printed, volume: 4 },
      },
      narrators: [],
    })
    expect(asked).toHaveLength(1)
    // Any title can be sent, so the call it pays is the caller's scan.
    expect(spent(reader)).toBe(1)
    expect(searchedAudible).toEqual([])
  })

  test('is described once for every reader: the next one reads it kept', async () => {
    await DiscoveryUseCase.describeRelease(reader, volume, 'fr')
    const [docReads, queryReads] = [fake.docReads, fake.queryReads]

    const description = await DiscoveryUseCase.describeRelease(other, volume, 'fr')

    expect(description).toMatchObject({ book: { synopsis: 'Carl descend au quatrième étage.' } })
    expect(asked).toHaveLength(1)
    expect(spent(other)).toBe(0)
    expect(fake.docReads - docReads).toBe(1)
    expect(fake.queryReads - queryReads).toBe(0)
  })

  test('is described again in another language, and once sixty days have passed', async () => {
    await DiscoveryUseCase.describeRelease(reader, volume, 'fr')
    await DiscoveryUseCase.describeRelease(reader, volume, 'en')
    expect(asked).toHaveLength(2)

    const later = new Date(Date.now() + 61 * 86_400_000)
    await DiscoveryUseCase.describeRelease(reader, volume, 'fr', later)
    expect(asked).toHaveLength(3)
  })

  test('gives a recording Audible’s narrators and running time, and no pages', async () => {
    const description = await DiscoveryUseCase.describeRelease(
      reader,
      { title: 'Carl 4', authors: ['Matt Dinniman'], format: 'audiobook', language: 'fr' } as never,
      'fr',
    )

    expect(description).toMatchObject({
      book: {
        format: 'audiobook',
        publisher: 'Audible Studios',
        synopsis: 'Carl descend au quatrième étage.',
        coverUrl: 'https://m.media-amazon.com/carl4.jpg',
      },
      narrators: ['Jeff Hays'],
      durationMinutes: 1200,
    })
    expect((description as { book: { pageCount?: number } }).book.pageCount).toBeUndefined()
    expect(searchedAudible).toEqual(['Carl 4'])
  })

  test('is refused once the allowance is used up, unless someone described it already', async () => {
    fake.seed('ai-quotas', quotaDoc(reader), {
      userId: reader,
      month: monthOf(new Date()),
      scans: 30,
    })

    expect(await DiscoveryUseCase.describeRelease(reader, volume, 'fr')).toBe('quota-exhausted')
    expect(asked).toEqual([])

    await DiscoveryUseCase.describeRelease(other, volume, 'fr')
    expect(await DiscoveryUseCase.describeRelease(reader, volume, 'fr')).toMatchObject({
      book: { title: 'Carl 4' },
    })
  })
})

describe('a saga’s volume announced', () => {
  const watch = {
    key: `${printed}--fr`,
    seriesId: printed,
    name: 'Dungeon Crawler Carl',
    author: 'Matt Dinniman',
    language: 'fr',
    checkedAt: new Date(),
    volumes: [{ number: 4, title: 'Carl 4', date: '2027-03-12', isbn13: '9782226488190' }],
  }

  test('is described into its release, which its list then draws as its page does', async () => {
    fake.seed('saga-watches', watch.key, watch)

    const opened = await DiscoveryUseCase.describeVolume(
      reader,
      { saga: printed, language: 'fr', number: VolumeNumber(4) } as never,
      'fr',
    )
    const shown = shownVolumeOf(watch as never, watch.volumes[0] as never)
    const listed = releaseViewOf(
      volumeShownOf(shown, '2026-11-14'),
      fake.snapshot('releases').get('carl-4--matt-dinniman--book--fr') as never,
      'fr',
      new Date(),
    )

    expect(opened).toMatchObject({
      title: 'Carl 4',
      synopsis: 'Carl descend au quatrième étage.',
      series: { name: 'Dungeon Crawler Carl', volume: 4 },
      date: '2027-03-12',
      described: true,
    })
    expect(listed).toEqual(opened as never)
    expect(spent(reader)).toBe(0)
  })

  test('is described from its saga’s catalogue when no watch announced it', async () => {
    // A scan's review offers the volumes the reader lacks from the catalogue: an
    // older volume no watch announces is one of them (SHIORI-IOS-3).
    fake.seed('series', `${printed}~fr`, {
      id: `${printed}~fr`,
      saga: printed,
      language: 'fr',
      name: 'Dungeon Crawler Carl',
      author: 'Matt Dinniman',
      volumes: [
        { number: 2, title: 'Carl 2', kind: 'main', releases: { fr: '2024-05-02' } },
        { title: 'Le guide du donjon', kind: 'companion' },
      ],
      catalogedAt: new Date(),
    })

    const opened = await DiscoveryUseCase.describeVolume(
      reader,
      { saga: printed, language: 'fr', number: VolumeNumber(2) } as never,
      'fr',
    )

    expect(opened).toMatchObject({
      title: 'Carl 2',
      synopsis: 'Carl descend au quatrième étage.',
      series: { name: 'Dungeon Crawler Carl', volume: 2 },
      date: '2024-05-02',
      described: true,
    })
    expect(spent(reader)).toBe(0)
  })

  test('writes the cover its page found into its catalogue, once, for every reader', async () => {
    // Mona Lisa disjoncte (2026-12-12): its page found the recording's cover, the series
    // screen, which reads the catalogue, kept drawing the stand-in.
    const heard = seriesKeyOf('Dungeon Crawler Carl', 'Matt Dinniman', 'audiobook')
    fake.seed('series', `${heard}~fr`, {
      id: `${heard}~fr`,
      saga: heard,
      language: 'fr',
      name: 'Dungeon Crawler Carl',
      author: 'Matt Dinniman',
      volumes: [
        {
          number: 1,
          title: 'Carl 1',
          kind: 'main',
          covers: { fr: 'https://m.media-amazon.com/carl1.jpg' },
        },
        { number: 3, title: 'Carl 3', kind: 'main', releases: { fr: '2022-05-02' } },
      ],
      catalogedAt: new Date(),
    })
    const opening = { saga: heard, language: 'fr', number: VolumeNumber(3) } as never
    type Catalogue = { volumes: { number?: number; covers?: Record<string, string> }[] }
    const coversOf = () =>
      (fake.data('series', `${heard}~fr`) as Catalogue).volumes.map((entry) => entry.covers?.fr)

    const opened = await DiscoveryUseCase.describeVolume(reader, opening, 'fr')

    expect(opened).toMatchObject({ describedCoverUrl: 'https://m.media-amazon.com/carl4.jpg' })
    expect(coversOf()).toEqual([
      'https://m.media-amazon.com/carl1.jpg',
      'https://m.media-amazon.com/carl4.jpg',
    ])

    // A second reader of the edition: the page draws the catalogue's cover, nothing is
    // looked up or written again.
    startFakeRequest()
    const [docReads, queryReads, writes] = [fake.docReads, fake.queryReads, fake.docWrites]
    const again = await DiscoveryUseCase.describeVolume(other, opening, 'fr')

    expect(again).toMatchObject({ coverUrl: 'https://m.media-amazon.com/carl4.jpg' })
    expect(asked).toHaveLength(1)
    expect(searchedAudible).toEqual(['Carl 3'])
    // The watch, the catalogue, the release.
    expect(fake.docReads - docReads).toBe(3)
    expect(fake.queryReads - queryReads).toBe(0)
    expect(fake.docWrites - writes).toBe(0)
  })

  test('is not found when neither a watch nor the catalogue holds it', async () => {
    expect(
      await DiscoveryUseCase.describeVolume(
        reader,
        { saga: printed, language: 'fr', number: VolumeNumber(9) } as never,
        'fr',
      ),
    ).toBe('not-found')
  })
})
