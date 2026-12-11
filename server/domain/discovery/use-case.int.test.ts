import { beforeEach, describe, expect, mock, spyOn, test } from 'bun:test'
import * as Sentry from '@sentry/node'
import { seriesIdOf } from '~/domain/series/primitives'
import type { UserId } from '~/domain/shared/types'
import { SpendCapReached } from '~/system/gemini/spend-cap'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
// The readers subscribe: the scheduled passes serve subscribers only.
mock.module('~/system/config', () => ({
  config: () => ({ premiumUserIds: ['reader', 'other'] }),
}))
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

const pushed: string[] = []
mock.module('~/system/apns', () => ({
  Apns: {
    send: async (_device: unknown, message: { body: string }) => {
      pushed.push(message.body)
      return 'sent'
    },
  },
}))

/** Stands in for Gemini: every volume of the saga asked about, and a count of
 *  the calls made, which is what the shared watches save. An author asked
 *  about answers a book of their own, the first volume of a new saga, the next
 *  volume of the saga the reader follows and a book the reader holds. */
const calls: string[] = []
const prompts: string[] = []
const authorCalls: string[] = []
/** Set, every call is asked and refused: the Gemini credit is spent. */
let capped = false
mock.module('~/system/gemini', () => ({
  generate: async ({ parts }: { parts: { text: string }[] }) => {
    const text = parts[0]?.text ?? ''
    const heard = text.includes('livre audio')
    const author = text.match(/suit l'auteur (.+?) en /)?.[1]
    if (author) {
      authorCalls.push(`${author} (${heard ? 'audio' : 'livre'})`)
      if (capped) throw new SpendCapReached('prepaid-credits')
      return {
        usage: { promptTokens: 1, outputTokens: 1, thinkingTokens: 0, searches: 1 },
        value: {
          works: [
            { title: 'Kaiju Battlefield Surgeon', date: '2026-11-03' },
            {
              title: 'La Tour 1',
              date: '2026-09-24',
              isbn13: '9782226488213',
              series: 'La Tour',
              volume: 1,
            },
            { title: 'Carl 8', date: '2026-12-01', series: 'Dungeon Crawler Carl', volume: 8 },
            { title: 'Carl 1', date: '2024-05-02' },
          ],
        },
      }
    }
    calls.push(text.match(/« ([^»]+) »/)?.[1] ?? '?')
    prompts.push(text)
    if (capped) throw new SpendCapReached('prepaid-credits')
    return {
      usage: { promptTokens: 1, outputTokens: 1, thinkingTokens: 0, searches: 1 },
      value: {
        volumes: heard
          ? [
              { number: 1, title: 'Carl 1', date: '2024-11', asin: 'B0DM67WR2V' },
              { number: 2, title: 'Carl 2', date: '2025-03-01', asin: 'B0FAKEFAKE' },
              { number: 3, title: 'Carl 3', date: '2027-05-01', asin: 'B0USSTORE3' },
            ]
          : [
              { number: 1, title: 'Carl 1', date: '2024-05-02', isbn13: '9782226488176' },
              { number: 2, title: 'Carl 2', date: '2025-01-15', isbn13: '9782226488206' },
              { number: 3, title: 'Carl 3', date: '2026-09-26', isbn13: '9782226488190' },
              { number: 4, title: 'Carl 4', date: '2027-02-12' },
            ],
      },
    }
  },
}))

/** Audible knows the first recording and not the second, sells the third
 *  under another ASIN than the one named, and lists the series only when a
 *  test sets `audibleSeries`. */
let audibleSeries: unknown[] | 'unknown' = 'unknown'
const seriesAsked: string[] = []
mock.module('~/domain/discovery/infrastructure/audible-catalogue', () => ({
  audibleProductTitled: async () => 'unknown',
  audibleEditionOf: async () => 'unknown',
  audibleProductOf: async (asin: string) =>
    asin === 'B0DM67WR2V'
      ? { asin, releaseDate: '2024-11-22', coverUrl: 'https://m.media-amazon.com/carl1.jpg' }
      : asin === 'B0USSTORE3'
        ? { asin: 'B0FRSTORE3' }
        : 'unknown',
  audibleSeriesOf: async (asin: string) => {
    seriesAsked.push(asin)
    return audibleSeries
  },
  audibleRecordingOf: async () => 'unknown',
}))
/** Amazon dates the third French volume a day before the web did, and sells no
 *  book under the ISBN the web gave the second. */
mock.module('~/domain/discovery/infrastructure/amazon-catalogue', () => ({
  amazonEditionOf: async (isbn13: string) =>
    isbn13 === '9782226488190'
      ? { releaseDate: '2026-09-25' }
      : isbn13 === '9782226488206'
        ? 'unknown'
        : 'unreachable',
}))
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  shelfCoverOf: async () => undefined,
  publishedCoverOf: async () => 'https://covers.example/carl1.jpg',
  isCoverGone: async () => false,
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isImageAt: async () => true,
}))

const { BookUseCase } = await import('~/domain/book/use-case')
const { DiscoveryUseCase } = await import('~/domain/discovery/use-case')
const { DiscoveryQuery } = await import('~/domain/discovery/query')
const { DiscoveryCommand } = await import('~/domain/discovery/command')
const { NotificationCommand } = await import('~/domain/notification/command')
const { DeviceToken } = await import('~/domain/notification/primitives')
const { SeriesCommand } = await import('~/domain/series/command')
const { SeriesQuery } = await import('~/domain/series/query')
const { SeriesOpinionCommand } = await import('~/domain/series-opinion/command')
const { SeriesName, VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')
const { AuthorName, BookTitle, StarRating, Year } = await import('~/domain/shared/primitives')
const { authorKeyOf } = await import('~/domain/author/primitives')
const { MAX_LOOKS_PER_DAY } = await import('~/domain/discovery/business-rules')

const reader = 'reader' as UserId
const other = 'other' as UserId
const now = new Date('2026-09-26T08:00:00Z')
const carl = seriesKeyOf('Dungeon Crawler Carl', 'Matt Dinniman', 'book')
const carlHeard = seriesKeyOf('Dungeon Crawler Carl', 'Matt Dinniman', 'audiobook')
let fake: FakeFirestore

/** An account, and the first volume of Dungeon Crawler Carl read in French,
 *  rated five stars: an author held by one book is followed only once loved. */
const stock = async (
  userId: UserId,
  format: 'book' | 'audiobook' = 'book',
  status: 'read' | 'dropped' = 'read',
) => {
  fake.seed('users', userId, { userId, firstName: 'Bob' })
  const added = await BookUseCase.add(userId, {
    title: BookTitle('Carl 1'),
    authors: [AuthorName('Matt Dinniman')],
    status,
    language: 'fr',
    format,
    series: {
      saga: format === 'book' ? carl : carlHeard,
      name: SeriesName('Dungeon Crawler Carl'),
      volume: VolumeNumber(1),
      kind: 'main',
    },
  })
  if (typeof added === 'object' && 'id' in added)
    await BookUseCase.rate(userId, added.id, StarRating(5))
}

/** The reader awaits a book of Matt Dinniman's in French, in one format: found
 *  as `found` says, or not found yet. */
const awaits = (
  format: 'book' | 'audiobook',
  original: string,
  found?: { title: string; date?: string; asin?: string },
) => {
  const watchKey = `${original}--${format}--fr`
  // Awaited in a request of its own, after the one that shelved the books:
  // a book's arrival reads the list, and a request keeps what it read.
  startFakeRequest()
  fake.seed('awaited-editions', `${reader}--${watchKey}`, {
    id: `${reader}--${watchKey}`,
    userId: reader,
    format,
    language: 'fr',
    source: {
      bookId: `book-${original}`,
      ownerId: reader,
      title: original,
      authors: ['Matt Dinniman'],
      language: 'en',
    },
    watchKey,
    awaitedAt: new Date('2026-09-01T08:00:00Z'),
  })
  if (found)
    fake.seed('releases', watchKey, {
      key: watchKey,
      title: original,
      author: 'Matt Dinniman',
      originalLanguage: 'en',
      format,
      language: 'fr',
      checkedAt: now,
      found,
    })
}

beforeEach(() => {
  fake = resetFakeFirestore()
  calls.length = 0
  prompts.length = 0
  authorCalls.length = 0
  pushed.length = 0
  seriesAsked.length = 0
  audibleSeries = 'unknown'
  capped = false
})

describe('the hourly pass', () => {
  test('looks every followed saga up once for every reader who follows it', async () => {
    await stock(reader)
    await stock(other)

    const result = await DiscoveryUseCase.watchDueSagas(now)

    // The saga, and its author.
    expect(result).toEqual({
      synced: 2,
      watched: 2,
      failed: 0,
      deferred: 0,
      changedReaders: [reader, other],
    })
    expect(calls).toEqual(['Dungeon Crawler Carl'])
    expect(authorCalls).toEqual(['Matt Dinniman (livre)'])
  })

  // Volume 4 is announced for February: its date does not move two weeks on,
  // so the saga waits two months as a quiet one does.
  test('looks a saga whose next volume is months away up again two months later', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    calls.length = 0

    await DiscoveryUseCase.watchDueSagas(new Date('2026-10-11T08:00:00Z'))
    expect(calls).toEqual([])
    await DiscoveryUseCase.watchDueSagas(new Date('2026-11-26T08:00:00Z'))
    expect(calls).toEqual(['Dungeon Crawler Carl'])
  })

  // Volumes 1 to 3 are out by then: asking for them again would search the web
  // for each, and bill it, to learn nothing.
  test('asks a saga looked up before only for the volumes after the last one out', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    expect(prompts[0]).toContain('du tome 1 au dernier paru')
    prompts.length = 0

    await DiscoveryUseCase.watchDueSagas(new Date('2026-11-26T08:00:00Z'))

    expect(prompts[0]).toContain('APRÈS le tome 3')
    expect(prompts[0]).not.toContain('du tome 1 au dernier paru')
  })

  test('looks a quiet saga up again only after two months', async () => {
    await stock(reader)
    fake.seed('saga-watches', `${carl}--fr`, {
      key: `${carl}--fr`,
      seriesId: carl,
      name: 'Dungeon Crawler Carl',
      author: 'Matt Dinniman',
      language: 'fr',
      checkedAt: new Date('2026-08-01T08:00:00Z'),
      volumes: [{ number: 1, title: 'Carl 1', date: '2024-05-02' }],
    })

    await DiscoveryUseCase.watchDueSagas(now)
    expect(calls).toEqual([])
    await DiscoveryUseCase.watchDueSagas(new Date('2026-10-01T08:00:00Z'))
    expect(calls).toEqual(['Dungeon Crawler Carl'])
  })

  // On 2026-10-18 the prepaid credit ran out, and every hour the pass asked
  // for thirty sagas the model was bound to refuse: thirty Sentry events an
  // hour for one empty credit. The first refusal ends the pass; what it did not
  // reach is next hour's, as on a spent budget.
  test('stops at the first refusal for want of credit, the authors left alone', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Bob' })
    fake.seed('discovery-readers', reader, {
      userId: reader,
      language: 'fr',
      sagas: Array.from({ length: 12 }, (_, index) => ({
        seriesId: seriesKeyOf(`Saga ${index}`, 'Matt Dinniman', 'book'),
        language: 'fr',
        name: `Saga ${index}`,
      })),
      authors: [
        {
          authorKey: authorKeyOf('Matt Dinniman'),
          name: 'Matt Dinniman',
          format: 'book',
          language: 'fr',
        },
      ],
      syncedAt: now,
      notified: [],
    })
    capped = true
    const reports = spyOn(Sentry, 'captureException')

    try {
      const result = await DiscoveryUseCase.watchDueSagas(now)

      expect(calls).toHaveLength(5)
      expect(authorCalls).toEqual([])
      expect(result).toMatchObject({ watched: 0, failed: 5, deferred: 8 })
      expect(reports).toHaveBeenCalledTimes(1)
    } finally {
      reports.mockRestore()
    }
  })

  // A library imported at once follows dozens of sagas: the rest wait for the
  // next day rather than being paid for in one burst.
  test('looks up no more than the day allows, and leaves the rest for the next day', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Bob' })
    const sagas = Array.from({ length: MAX_LOOKS_PER_DAY + 2 }, (_, index) => ({
      seriesId: seriesKeyOf(`Saga ${index}`, 'Matt Dinniman', 'book'),
      language: 'fr',
      name: `Saga ${index}`,
    }))
    // Read off the reader as stored: no library to work the sagas out again from.
    const follows = (syncedAt: Date) =>
      fake.seed('discovery-readers', reader, {
        userId: reader,
        language: 'fr',
        sagas,
        syncedAt,
        notified: [],
      })
    follows(now)

    const first = await DiscoveryUseCase.watchDueSagas(now)
    expect(first).toMatchObject({ watched: MAX_LOOKS_PER_DAY, deferred: 2 })
    calls.length = 0

    expect(
      (await DiscoveryUseCase.watchDueSagas(new Date(now.getTime() + 3_600_000))).watched,
    ).toBe(0)
    expect(calls).toEqual([])
    const tomorrow = new Date(now.getTime() + 86_400_000 + 1)
    follows(tomorrow)
    const nextDay = await DiscoveryUseCase.watchDueSagas(tomorrow)
    expect(nextDay.watched).toBe(2)
  })

  // The web stops at volume 4: a fifth the reader adds is worth one look the
  // next day, not two weeks later — and no more than one while the web still
  // does not know it.
  test('looks a saga up again once a reader holds a volume its last look did not find', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    await BookUseCase.add(reader, {
      title: BookTitle('Carl 5'),
      authors: [AuthorName('Matt Dinniman')],
      status: 'read',
      language: 'fr',
      format: 'book',
      addedAt: new Date('2026-09-26T12:00:00Z'),
      series: {
        saga: carl,
        name: SeriesName('Dungeon Crawler Carl'),
        volume: VolumeNumber(5),
        kind: 'main',
      },
    })
    calls.length = 0

    await DiscoveryUseCase.watchDueSagas(new Date('2026-09-27T09:00:00Z'))
    expect(calls).toEqual(['Dungeon Crawler Carl'])
    await DiscoveryUseCase.watchDueSagas(new Date('2026-09-28T10:00:00Z'))
    expect(calls).toEqual(['Dungeon Crawler Carl'])
  })

  // An account deleted while a pass was reading it leaves its reader behind:
  // its sagas would be looked up every week for nobody.
  test('forgets a reader whose account is gone, and their sagas with them', async () => {
    fake.seed('discovery-readers', 'gone', {
      userId: 'gone',
      language: 'fr',
      sagas: [{ seriesId: carl, language: 'fr', name: 'Dungeon Crawler Carl' }],
      syncedAt: now,
      notified: [],
    })

    const result = await DiscoveryUseCase.watchDueSagas(now)

    expect(result.watched).toBe(0)
    expect(calls).toEqual([])
    expect(fake.data('discovery-readers', 'gone')).toBeNull()
  })

  test('never looks up a saga the reader set aside', async () => {
    await stock(reader)
    await SeriesOpinionCommand.setFollowed(reader, carl, false, 'fr', ['fr'])

    await DiscoveryUseCase.watchDueSagas(now)

    expect(calls).toEqual([])
  })

  // A volume given up on says the saga lost the reader: its next ones are not
  // worth a look.
  test('never looks up a saga the reader gave up a volume of', async () => {
    await stock(reader, 'book', 'dropped')

    await DiscoveryUseCase.watchDueSagas(now)

    expect(calls).toEqual([])
  })

  test('writes the dates it found into the saga’s catalogue, Amazon’s over the web’s', async () => {
    await stock(reader)
    await SeriesCommand.catalogue({
      language: 'fr',
      id: seriesIdOf(carl, 'fr'),
      saga: carl,
      name: SeriesName('Dungeon Crawler Carl'),
      author: AuthorName('Matt Dinniman'),
      catalogedAt: now,
      volumes: [1, 2].map((number) => ({
        number: VolumeNumber(number),
        title: BookTitle(`Carl ${number}`),
        kind: 'main' as const,
        publishedIn: Year(2024),
      })),
    })

    await DiscoveryUseCase.watchDueSagas(now)
    startFakeRequest()

    const catalogue = await SeriesQuery.byId({ saga: carl, language: 'fr' })
    expect(catalogue?.volumes.map((volume): unknown[] => [volume.number, volume.releases])).toEqual(
      [
        [1, { fr: '2024-05-02' }],
        [2, { fr: '2025-01-15' }],
        [3, { fr: '2026-09-25' }],
        [4, { fr: '2027-02-12' }],
      ],
    )
  })

  test('keeps a recording’s ASIN only once Audible confirms it, with Audible’s date and ASIN', async () => {
    await stock(reader, 'audiobook')

    await DiscoveryUseCase.watchDueSagas(now)

    const watch = (await DiscoveryQuery.watches([`${carlHeard}--fr`])).get(`${carlHeard}--fr`)
    expect(watch?.volumes).toEqual([
      {
        number: VolumeNumber(1),
        title: BookTitle('Carl 1'),
        date: '2024-11-22' as never,
        asin: 'B0DM67WR2V' as never,
        coverUrl: 'https://m.media-amazon.com/carl1.jpg' as never,
      },
      { number: VolumeNumber(2), title: BookTitle('Carl 2'), date: '2025-03-01' as never },
      {
        number: VolumeNumber(3),
        title: BookTitle('Carl 3'),
        date: '2027-05-01' as never,
        asin: 'B0FRSTORE3' as never,
      },
    ])
  })

  // The web search names identifiers no store sells — a Kindle ASIN, an ISBN
  // that never existed — every run: checking them is the point, not a failure.
  test('drops an ISBN or an ASIN no store knows without reporting it', async () => {
    await stock(reader)
    await stock(reader, 'audiobook')
    const reports = spyOn(Sentry, 'captureMessage')

    try {
      await DiscoveryUseCase.watchDueSagas(now)

      const printed = (await DiscoveryQuery.watches([`${carl}--fr`])).get(`${carl}--fr`)
      expect(printed?.volumes.find((volume) => volume.number === 2)?.isbn13).toBeUndefined()
      expect(reports).not.toHaveBeenCalled()
    } finally {
      reports.mockRestore()
    }
  })
})

describe('a saga heard', () => {
  const listed = [
    { number: 1, title: 'Carl 1', asin: 'B0DM67WR2V', date: '2024-11-22' },
    { number: 2, title: 'Carl 2', asin: 'B0CARLTWO2', date: '2026-10-08' },
  ]

  test('takes Audible’s own listing of the series over the web’s dates', async () => {
    audibleSeries = listed
    await stock(reader, 'audiobook')

    await DiscoveryUseCase.watchDueSagas(now)

    const watch = (await DiscoveryQuery.watches([`${carlHeard}--fr`])).get(`${carlHeard}--fr`)
    // Volume 2 is on preorder on Audible, whatever the web said; volume 3 is
    // only announced, and kept as such.
    expect(watch?.volumes.map((volume): unknown[] => [volume.number, volume.date])).toEqual([
      [1, '2024-11-22'],
      [2, '2026-10-08'],
      [3, '2027-05-01'],
    ])
    expect(seriesAsked).toEqual(['B0DM67WR2V'])
  })

  test('asks Audible alone once a recording of the series is known', async () => {
    audibleSeries = listed
    await stock(reader, 'audiobook')
    await DiscoveryUseCase.watchDueSagas(now)
    calls.length = 0

    await DiscoveryUseCase.watchDueSagas(new Date('2026-11-26T08:00:00Z'))

    expect(calls).toEqual([])
    expect(seriesAsked).toEqual(['B0DM67WR2V', 'B0DM67WR2V'])
  })
})

describe('a saga listed on an Audible sync', () => {
  const heard = {
    seriesId: carlHeard,
    language: 'fr' as const,
    name: SeriesName('Dungeon Crawler Carl'),
    author: AuthorName('Matt Dinniman'),
    asin: 'B0DM67WR2V' as never,
  }
  const listed = [
    {
      number: 1,
      title: 'Carl 1',
      asin: 'B0DM67WR2V',
      date: '2024-11-22',
      coverUrl: 'https://m.media-amazon.com/carl1.jpg',
    },
  ]
  const watchOf = async () =>
    (await DiscoveryQuery.watches([`${carlHeard}--fr`])).get(`${carlHeard}--fr`)

  test('is listed from Audible alone, with no grounded call', async () => {
    audibleSeries = listed

    expect(await DiscoveryUseCase.listOnAudible([heard], now)).toEqual({ listed: 1, left: 0 })

    expect(calls).toEqual([])
    expect(String((await watchOf())?.volumes[0]?.coverUrl)).toBe(
      'https://m.media-amazon.com/carl1.jpg',
    )
  })

  // Audible files some recordings under no series: asking every night would
  // cost a call a saga for nothing. The watch is kept as it was, marked.
  test('is marked as asked when Audible files it under no series, and not asked again', async () => {
    await stock(reader, 'audiobook')
    await DiscoveryUseCase.watchDueSagas(now)
    const before = await watchOf()
    seriesAsked.length = 0

    await DiscoveryUseCase.listOnAudible([heard], now)
    await DiscoveryUseCase.listOnAudible([heard], now)

    expect(seriesAsked).toEqual(['B0DM67WR2V'])
    expect(await watchOf()).toEqual({ ...before, audibleListed: true } as never)
  })

  test('writes nothing for a saga never looked up that Audible files under no series', async () => {
    await DiscoveryUseCase.listOnAudible([heard], now)

    expect(await watchOf()).toBeUndefined()
  })

  test('stays marked once the hourly pass looks the saga up again', async () => {
    audibleSeries = listed
    await stock(reader, 'audiobook')
    await DiscoveryUseCase.listOnAudible([heard], now)

    await DiscoveryUseCase.watchDueSagas(new Date('2026-12-26T08:00:00Z'))

    expect((await watchOf())?.audibleListed).toBe(true)
  })

  test('leaves a saga read to the hourly pass', async () => {
    await DiscoveryUseCase.listOnAudible([{ ...heard, seriesId: carl }], now)

    expect(seriesAsked).toEqual([])
  })
})

describe('the Découvrir tab', () => {
  test('offers the next volume announced, and names the ones out', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)

    const { sagas, unwatched } = await DiscoveryUseCase.discover(reader, 'fr', 'book', now)
    const [row, ...rest] = sagas

    expect(unwatched).toBe(0)

    expect(rest).toEqual([])
    expect(row.series.name).toBe(SeriesName('Dungeon Crawler Carl'))
    expect(row.next?.number).toBe(VolumeNumber(4))
    expect(row.missing).toEqual([2, 3].map(VolumeNumber))
    // Volume 3 came out yesterday, on Amazon under its ISBN; volume 2 has none.
    expect(row.recent.map((volume) => volume.number)).toEqual([VolumeNumber(3)])
  })

  test('moves a volume announced among the new releases on its day, for a month', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    const tabOn = async (day: string) =>
      (await DiscoveryUseCase.discover(reader, 'fr', 'book', new Date(day))).sagas[0]

    const before = await tabOn('2026-09-24T08:00:00Z')
    expect(before.next?.number).toBe(VolumeNumber(3))
    expect(before.recent).toEqual([])
    expect((await tabOn('2026-10-01T08:00:00Z')).recent.map(({ number }) => number)).toEqual([
      VolumeNumber(3),
    ])
    // Out on September 25th as Amazon dates it: shown through October 24th.
    expect((await tabOn('2026-10-24T08:00:00Z')).recent.map(({ number }) => number)).toEqual([
      VolumeNumber(3),
    ])
    expect((await tabOn('2026-10-25T08:00:00Z')).recent).toEqual([])
    expect(calls).toEqual(['Dungeon Crawler Carl'])
  })

  test('shows only the sagas of the format asked', async () => {
    await stock(reader, 'audiobook')
    await DiscoveryUseCase.watchDueSagas(now)

    // No saga read at all: the app opens on the sagas heard instead.
    expect(await DiscoveryUseCase.discover(reader, 'fr', 'book', now)).toEqual({
      sagas: [],
      authors: [],
      unwatched: 0,
      followed: 0,
    })
    const heardTab = await DiscoveryUseCase.discover(reader, 'fr', 'audiobook', now)
    // The saga heard, and its author heard.
    expect(heardTab.followed).toBe(2)
    const [heard] = heardTab.sagas
    expect(heard.series.saga).toBe(carlHeard)
    expect(heard.next?.number).toBe(VolumeNumber(3))
  })

  test('counts the sagas never looked up, and looks them up on the first look', async () => {
    await stock(reader)
    await stock(reader, 'audiobook')

    // The saga and its author, in each format.
    expect((await DiscoveryUseCase.discover(reader, 'fr', 'book', now)).unwatched).toBe(2)
    const tab = await DiscoveryUseCase.lookUpUnwatched(reader, 'fr', 'book', now)

    // The saga read only: the saga heard waits for its own tab, or the hour.
    expect(calls).toEqual(['Dungeon Crawler Carl'])
    expect(authorCalls).toEqual(['Matt Dinniman (livre)'])
    expect(tab.unwatched).toBe(0)
    expect(tab.sagas.map((row) => row.series.saga)).toEqual([carl])
    expect((await DiscoveryUseCase.discover(reader, 'fr', 'audiobook', now)).unwatched).toBe(2)
  })

  test('leaves the rest to the hourly pass once the budget is spent', async () => {
    await stock(reader)

    const tab = await DiscoveryUseCase.lookUpUnwatched(reader, 'fr', 'book', now, 0, 0)

    expect(calls).toEqual([])
    expect(tab.unwatched).toBe(2)
  })

  test('tells the hourly pass at once about a saga followed since', async () => {
    await stock(reader)

    await DiscoveryUseCase.discover(reader, 'fr', 'book', now)

    expect((await DiscoveryQuery.reader(reader))?.sagas.map((saga) => saga.seriesId)).toEqual([
      carl,
    ])
  })

  test('works the tab out with a handful of documents when nothing is projected', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    await DiscoveryUseCase.discover(reader, 'fr', 'book', now)

    // The saga opinions, the editions awaited and the reader's hearted authors
    // (the library was warmed by watchDueSagas and validated by one read of
    // `users/{reader}`); the projection and the last change, the reader's
    // record, the saga's catalogue, its watch, the author's watch and their
    // catalogue for the portrait.
    expect(fake.queryReads - before.queries).toBe(4)
    expect(fake.docReads - before.docs).toBe(8)
  })
})

describe('the Découvrir projection', () => {
  const opened = () => DiscoveryUseCase.discover(reader, 'fr', 'book', now)

  test('reads the tab back in two documents, as it was worked out', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    const worked = await opened()
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    const read = await opened()

    expect(read).toEqual(worked)
    expect(read.sagas[0]?.series.shelvedAt).toBeInstanceOf(Date)
    // The reader's hearted authors, which no projection holds.
    expect(fake.queryReads - before.queries).toBe(1)
    expect(fake.docReads - before.docs).toBe(2)
  })

  test('works the tab out again once the reader changed their library', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    await opened()
    await SeriesOpinionCommand.setFollowed(reader, carl, false, undefined, ['fr'])
    // As the GraphQL plugin does once the mutation answered.
    await DiscoveryCommand.recordLibraryChange([reader], new Date(now.getTime() + 1_000))

    expect((await opened()).sagas).toEqual([])
  })

  test('keeps the rows it read while the library has not changed', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    await opened()
    await SeriesOpinionCommand.setFollowed(reader, carl, false, undefined, ['fr'])

    expect((await opened()).sagas).toHaveLength(1)
  })

  test('works the tab out again on a new day and in another language', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    await opened()
    startFakeRequest()
    const before = fake.queryReads

    await DiscoveryUseCase.discover(reader, 'fr', 'book', new Date('2026-09-27T08:00:00Z'))
    await DiscoveryUseCase.discover(reader, 'en', 'book', new Date('2026-09-27T08:00:00Z'))

    expect(fake.queryReads - before).toBeGreaterThan(0)
    const projection = await DiscoveryQuery.projection(reader, 'book')
    expect(projection).toMatchObject({ day: '2026-09-27', language: 'en' })
  })

  test('has the hourly pass rewrite the tabs its lookups changed', async () => {
    await stock(reader)
    await stock(other)
    await opened()
    await DiscoveryUseCase.discover(other, 'fr', 'book', now)
    const before = await DiscoveryQuery.projection(reader, 'book')
    expect(before?.discovery.sagas).toEqual([])

    const passAt = new Date(now.getTime() + 3_600_000)
    const { changedReaders } = await DiscoveryUseCase.watchDueSagas(passAt)
    const refreshed = await DiscoveryUseCase.refreshProjections(changedReaders, passAt)

    expect(refreshed).toEqual({ refreshed: 2, failed: 0, deferred: 0 })
    const after = await DiscoveryQuery.projection(reader, 'book')
    expect(after?.discovery.sagas).toHaveLength(1)
    // Fresh now: nothing left for the next pass.
    expect(await DiscoveryUseCase.refreshProjections([], passAt)).toEqual({
      refreshed: 0,
      failed: 0,
      deferred: 0,
    })
  })

  test('has the hourly pass work the tab out for the new day, not for a reader long gone', async () => {
    await stock(reader)
    await stock(other)
    await DiscoveryUseCase.watchDueSagas(now)
    await opened()
    await DiscoveryUseCase.discover(other, 'fr', 'book', new Date('2026-08-01T08:00:00Z'))

    const tomorrow = new Date('2026-09-27T08:00:00Z')
    const refreshed = await DiscoveryUseCase.refreshProjections([], tomorrow)

    expect(refreshed).toEqual({ refreshed: 1, failed: 0, deferred: 0 })
    expect(await DiscoveryQuery.projection(reader, 'book')).toMatchObject({ day: '2026-09-27' })
  })

  // The passes of the days after `now`, at one in the morning.
  const passOn = (day: number) => new Date(Date.UTC(2026, 8, 26 + day, 1))
  const refreshedOn = async (days: readonly number[]) => {
    const refreshed: number[] = []
    for (const day of days) {
      const { refreshed: count } = await DiscoveryUseCase.refreshProjections([], passOn(day))
      if (count > 0) refreshed.push(day)
    }
    return refreshed
  }
  const days = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index)

  test('has the hourly pass rewrite the tab for two weeks after the reader opened it, then stop', async () => {
    await stock(reader)
    await opened()

    // Its own rewrites do not count as openings.
    expect(await refreshedOn(days(1, 20))).toEqual(days(1, 14))
  })

  test('counts an opening read off a fresh projection, for one write and no rework', async () => {
    await stock(reader)
    await opened()
    expect(await refreshedOn(days(1, 10))).toEqual(days(1, 10))
    const openedOn10 = new Date('2026-10-06T08:00:00Z')
    startFakeRequest()
    const before = {
      docs: fake.docReads,
      queries: fake.queryReads,
      writes: fake.directWrites.length,
    }

    await DiscoveryUseCase.discover(reader, 'fr', 'book', openedOn10)

    // The reader's hearted authors, which no projection holds.
    expect(fake.queryReads - before.queries).toBe(1)
    expect(fake.docReads - before.docs).toBe(2)
    const recorded = [
      { type: 'update' as const, collection: 'discovery-projections', id: expect.any(String) },
    ]
    expect(fake.directWrites.slice(before.writes)).toEqual(recorded)
    // Once a day: the next opening writes nothing.
    startFakeRequest()
    await DiscoveryUseCase.discover(reader, 'fr', 'book', new Date('2026-10-06T09:00:00Z'))
    expect(fake.directWrites.slice(before.writes)).toEqual(recorded)
    expect(await DiscoveryQuery.projection(reader, 'book')).toMatchObject({ openedAt: openedOn10 })
    expect(await refreshedOn(days(11, 30))).toEqual(days(11, 24))
  })

  test('forgets the projections with the reader', async () => {
    await stock(reader)
    await opened()
    await DiscoveryCommand.recordLibraryChange([reader])

    await DiscoveryCommand.deleteForUser(reader)

    expect(await DiscoveryQuery.projection(reader, 'book')).toBeUndefined()
    expect(await DiscoveryQuery.libraryChange(reader)).toBeUndefined()
  })
})

describe('the Authors shelf', () => {
  test('offers an author’s own book announced and the new saga just out, not the followed saga', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)

    const { authors } = await DiscoveryUseCase.discover(reader, 'fr', 'book', now)
    const [row, ...rest] = authors

    expect(rest).toEqual([])
    expect(row.author.name).toBe(AuthorName('Matt Dinniman'))
    expect(row.author.books.map((book) => book.title)).toEqual([BookTitle('Carl 1')])
    expect(row.next?.title).toBe(BookTitle('Kaiju Battlefield Surgeon'))
    expect(row.recent.map((work) => work.title)).toEqual([BookTitle('La Tour 1')])
    // The followed saga's volumes, on the Books shelf, are the author's news too.
    expect(row.sagas.map((saga) => saga.series.saga)).toEqual([carl])
  })

  test('adds the editions awaited announced or out to the author’s row and page, not the ones not found', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    awaits('book', 'The Butcher’s Masquerade', {
      title: 'La Mascarade du boucher',
      date: '2026-11-20',
    })
    awaits('book', 'The Gate of the Feral Gods', {
      title: 'La Porte des dieux',
      date: '2026-09-02',
    })
    awaits('book', 'The Eye of the Bedlam Bride')

    const [row] = (await DiscoveryUseCase.discover(reader, 'fr', 'book', now)).authors
    const page = await DiscoveryUseCase.authorReleases(
      reader,
      authorKeyOf('Matt Dinniman'),
      'book',
      now,
    )

    const shown = [BookTitle('La Porte des dieux'), BookTitle('La Mascarade du boucher')]
    expect(row.awaited.map((view) => view.found?.title)).toEqual(shown)
    expect(row.awaited.map((view) => view.state)).toEqual(['available', 'announced'])
    expect(row.next?.title).toBe(BookTitle('Kaiju Battlefield Surgeon'))
    expect(page.awaited.map((view) => view.found?.title)).toEqual(shown)
  })

  test('draws a work the web found once when the reader awaits it', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    awaits('book', 'Kaiju: Battlefield Surgeon', {
      title: 'Kaiju Battlefield Surgeon',
      date: '2026-11-03',
    })

    const [row] = (await DiscoveryUseCase.discover(reader, 'fr', 'book', now)).authors

    expect(row.next).toBeUndefined()
    expect(row.awaited.map((view) => view.found?.title)).toEqual([
      BookTitle('Kaiju Battlefield Surgeon'),
    ])
  })

  test('shelves an author among the recordings for a recording awaited, though only read', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)
    awaits('audiobook', 'The Butcher’s Masquerade', {
      title: 'La Mascarade du boucher',
      date: '2026-09-02',
      asin: 'B0MASQUE01',
    })

    const [row, ...rest] = (await DiscoveryUseCase.discover(reader, 'fr', 'audiobook', now)).authors

    expect(rest).toEqual([])
    expect(row.author.name).toBe(AuthorName('Matt Dinniman'))
    expect(row.recent).toEqual([])
    expect(row.awaited.map((view) => view.state)).toEqual(['available'])
  })

  test('watches an author only in the formats the reader holds them in', async () => {
    await stock(reader, 'audiobook')

    await DiscoveryUseCase.watchDueSagas(now)

    expect(authorCalls).toEqual(['Matt Dinniman (audio)'])
    expect((await DiscoveryUseCase.discover(reader, 'fr', 'book', now)).authors).toEqual([])
  })

  test('never looks up an author whose every book the reader gave up on', async () => {
    await stock(reader, 'book', 'dropped')

    await DiscoveryUseCase.watchDueSagas(now)

    expect(authorCalls).toEqual([])
  })

  test('looks an author up once every three months for every reader who holds them', async () => {
    await stock(reader)
    await stock(other)
    await DiscoveryUseCase.watchDueSagas(now)
    await DiscoveryUseCase.watchDueSagas(new Date('2026-12-20T08:00:00Z'))

    expect(authorCalls).toEqual(['Matt Dinniman (livre)'])
    await DiscoveryUseCase.watchDueSagas(new Date('2026-12-27T08:00:00Z'))
    expect(authorCalls).toEqual(['Matt Dinniman (livre)', 'Matt Dinniman (livre)'])
  })
})

describe('the saga screen', () => {
  test('shows what the saga has for the reader in the edition they opened', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)

    const releases = await DiscoveryUseCase.sagaReleases(reader, carl, 'fr', now)

    expect(releases).toMatchObject({
      watched: true,
      next: { number: VolumeNumber(4), title: BookTitle('Carl 4'), date: '2027-02-12' as never },
    })
    expect(await DiscoveryUseCase.sagaReleases(reader, carl, 'en', now)).toEqual({
      watched: false,
    })
  })

  test('looks a saga never looked up up when it is opened, and only then', async () => {
    await stock(reader)
    expect((await DiscoveryUseCase.sagaReleases(reader, carl, 'fr', now)).watched).toBe(false)

    const releases = await DiscoveryUseCase.lookUpSaga(reader, carl, 'fr', now)
    await DiscoveryUseCase.lookUpSaga(reader, carl, 'fr', now)

    expect(releases.watched).toBe(true)
    expect(releases.next?.number).toBe(VolumeNumber(4))
    expect(calls).toEqual(['Dungeon Crawler Carl'])
  })
})

describe('the morning alerts', () => {
  test('push a volume out today to the readers who follow its saga, and a work of an author they hold, once', async () => {
    await stock(reader)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await DiscoveryUseCase.watchDueSagas(now)

    await DiscoveryUseCase.sendAlertsToEveryReader(now)
    await DiscoveryUseCase.sendAlertsToEveryReader(now)

    expect(pushed).toEqual([
      '« Carl 3 », tome 3 de Dungeon Crawler Carl, est sorti.',
      '« La Tour 1 » de Matt Dinniman est sorti.',
    ])
  })

  test('never push a volume due while the reader had the alert off', async () => {
    await stock(reader)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await NotificationCommand.setAlert(reader, 'translation', false)
    await DiscoveryUseCase.watchDueSagas(now)

    await DiscoveryUseCase.sendAlertsToEveryReader(now)
    await NotificationCommand.setAlert(reader, 'translation', true)
    await DiscoveryUseCase.sendAlertsToEveryReader(now)

    expect(pushed).toEqual([])
  })

  test('keep a volume for the morning a device can hear it', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)

    await DiscoveryUseCase.sendAlertsToEveryReader(now)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await DiscoveryUseCase.sendAlertsToEveryReader(now)

    expect(pushed).toEqual([
      '« Carl 3 », tome 3 de Dungeon Crawler Carl, est sorti.',
      '« La Tour 1 » de Matt Dinniman est sorti.',
    ])
  })
})

describe('the Sunday digest', () => {
  test('sends nothing when nothing new was announced', async () => {
    await stock(reader)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await DiscoveryUseCase.watchDueSagas(now)
    await DiscoveryUseCase.sendDigestToEveryReader(now)
    pushed.length = 0

    await DiscoveryUseCase.sendDigestToEveryReader(now)

    expect(pushed).toEqual([])
  })

  test('names the volumes and works newly announced in one notification, each once', async () => {
    await stock(reader)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await DiscoveryUseCase.watchDueSagas(now)

    await DiscoveryUseCase.sendDigestToEveryReader(now)
    await DiscoveryUseCase.sendDigestToEveryReader(now)

    expect(pushed).toEqual([
      'Kaiju Battlefield Surgeon, Matt Dinniman, le 3 novembre\nDungeon Crawler Carl, tome 4, le 12 février 2027',
    ])
  })

  test('keeps a volume for the Sunday a device can hear it', async () => {
    await stock(reader)
    await DiscoveryUseCase.watchDueSagas(now)

    await DiscoveryUseCase.sendDigestToEveryReader(now)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await DiscoveryUseCase.sendDigestToEveryReader(now)

    expect(pushed).toEqual([
      'Kaiju Battlefield Surgeon, Matt Dinniman, le 3 novembre\nDungeon Crawler Carl, tome 4, le 12 février 2027',
    ])
  })
})

// The pass used to read every watch any reader follows, every hour: some
// 1,100 documents in production on 2026-11-10, to look up a dozen a day.
describe("the hourly pass's reads", () => {
  const DAY = 86_400_000
  const sagaOf = (index: number, furthest?: { number: number; addedAt: Date }) => ({
    seriesId: seriesKeyOf(`Saga ${index}`, 'Matt Dinniman', 'book'),
    language: 'fr',
    name: `Saga ${index}`,
    ...(furthest ? { furthest } : {}),
  })
  const keyOf = (index: number) => `${seriesKeyOf(`Saga ${index}`, 'Matt Dinniman', 'book')}--fr`
  const watchOf = (index: number, checkedAt: Date) => ({
    key: keyOf(index),
    seriesId: seriesKeyOf(`Saga ${index}`, 'Matt Dinniman', 'book'),
    name: `Saga ${index}`,
    author: 'Matt Dinniman',
    language: 'fr',
    checkedAt,
    volumes: [{ number: 1, title: `Saga ${index} 1`, date: '2024-05-02' }],
  })
  const following = (sagas: ReturnType<typeof sagaOf>[], syncedAt: Date) =>
    fake.seed('discovery-readers', reader, {
      userId: reader,
      language: 'fr',
      sagas,
      syncedAt,
      notified: [],
    })
  const readsOf = async (at: Date) => {
    startFakeRequest()
    const before = fake.docReads + fake.queriedDocs
    const result = await DiscoveryUseCase.watchDueSagas(at)
    return { result, reads: fake.docReads + fake.queriedDocs - before }
  }

  // Sixty sagas looked up ten days ago, one two months and more ago, and one
  // never: the first pass reads them all, as there is nothing to go by yet.
  const stocked = async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Bob' })
    following(
      Array.from({ length: 62 }, (_, index) => sagaOf(index)),
      now,
    )
    for (let index = 0; index < 60; index++)
      fake.seed('saga-watches', keyOf(index), watchOf(index, new Date(now.getTime() - 10 * DAY)))
    fake.seed('saga-watches', keyOf(60), watchOf(60, new Date(now.getTime() - 70 * DAY)))
  }

  test('reads only what can be due once a pass has run', async () => {
    await stocked()
    const first = await readsOf(now)
    expect(calls.sort()).toEqual(['Saga 60', 'Saga 61'])
    expect(first.reads).toBeGreaterThanOrEqual(62)
    calls.length = 0

    const next = await readsOf(new Date(now.getTime() + 3_600_000))

    expect(calls).toEqual([])
    expect(next.result).toEqual({
      synced: 0,
      watched: 0,
      failed: 0,
      deferred: 0,
      changedReaders: [],
    })
    // The account, the reader, the pass's state and the two watches looked up
    // an hour ago, which count against the day's looks.
    expect(next.reads).toBeLessThanOrEqual(6)
  })

  test('still looks up a saga newly followed, one gone stale and one a reader outgrew', async () => {
    await stocked()
    await readsOf(now)
    calls.length = 0
    const later = new Date(now.getTime() + 40 * DAY)
    // Saga 0 is now stale, saga 5 has a volume added after its last look
    // that the look did not find, saga 62 is new.
    following(
      [
        ...Array.from({ length: 62 }, (_, index) =>
          sagaOf(index, index === 5 ? { number: 2, addedAt: later } : undefined),
        ),
        sagaOf(62),
      ],
      later,
    )
    fake.seed('saga-watches', keyOf(0), watchOf(0, new Date(later.getTime() - 61 * DAY)))

    const pass = await readsOf(new Date(later.getTime() + 3_600_000))

    expect(calls.sort()).toEqual(['Saga 0', 'Saga 5', 'Saga 62'])
    expect(pass.reads).toBeLessThan(20)
  })

  test('reads every watch again when no pass left its state', async () => {
    await stocked()
    await readsOf(now)
    calls.length = 0
    // Gone, as a migration that deletes watches must leave it.
    await fakeDb().collection('discovery-pass').doc('hourly').delete()

    const next = await readsOf(new Date(now.getTime() + 3_600_000))

    expect(calls).toEqual([])
    expect(next.reads).toBeGreaterThanOrEqual(62)
  })
})
