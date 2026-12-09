import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { BookId } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { SpendCapReached } from '~/system/gemini/spend-cap'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
/** Stands in for Open Library: a cover for every book but the ones it misses. */
const catalogueAsked: string[] = []
mock.module('~/domain/suggestion/infrastructure/catalogue', () => ({
  coverOf: async (title: string) => {
    catalogueAsked.push(title)
    return title === 'Unknown'
      ? undefined
      : `https://covers.openlibrary.test/${encodeURIComponent(title)}.jpg`
  },
}))
// The readers subscribe: the scheduled passes serve subscribers only.
mock.module('~/system/config', () => ({
  config: () => ({ premiumUserIds: ['reader', 'other'] }),
}))
// The BnF is a network call: a French edition falls through to the grounded step.
const translations: Record<string, unknown[]> = {
  'The Lies of Locke Lamora': [
    {
      title: 'Les mensonges de Locke Lamora',
      isbn13: '9791028105914',
      series: { name: 'Les salauds gentilshommes', volume: 1 },
    },
  ],
  'Snow Crash': [{ title: 'Le samouraï virtuel', translatedFrom: 'en' }],
  Spin: [{ title: 'Spin', translatedFrom: 'en' }],
}
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async ({ title }: { title: string }) => translations[title] ?? [],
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

/** Stands in for Gemini: the edition asked about, as `answers` holds it by
 *  original title, and every title asked about. */
const asked: string[] = []
const prompts: string[] = []
let answers: Record<string, unknown> = {}
/** Set, every call is asked and refused: the Gemini credit is spent. */
let capped = false
/** Whether the month's free Google searches last: other suites stub it too. */
let freeSearches = true
mock.module('~/system/gemini/free-searches', () => ({ freeSearchesLeft: async () => freeSearches }))

mock.module('~/system/gemini', () => ({
  generate: async ({ parts }: { parts: { text: string }[] }) => {
    const title = parts[0]?.text.match(/« ([^»]+) »/)?.[1] ?? '?'
    asked.push(`${title} (${parts[0]?.text.includes('livre audio') ? 'audio' : 'livre'})`)
    prompts.push(parts[0]?.text ?? '')
    if (capped) throw new SpendCapReached('prepaid-credits')
    return {
      usage: { promptTokens: 1, outputTokens: 1, thinkingTokens: 0, searches: 1 },
      value: answers[title] ?? { found: false },
    }
  },
}))

/** What Audible's catalogue sells by title, and every title it was asked. */
let titled: Record<string, unknown> = {}
const titledAsked: string[] = []
/** Audible confirms one recording, under the ASIN its French store sells it. */
mock.module('~/domain/discovery/infrastructure/audible-catalogue', () => ({
  audibleEditionOf: async () => 'unknown',
  audibleProductTitled: async (title: string) => {
    titledAsked.push(title)
    return titled[title] ?? 'unknown'
  },
  audibleProductOf: async (asin: string) =>
    asin === 'B0DM67WR2V'
      ? { asin: 'B0FRSTORE1', releaseDate: '2026-09-25', coverUrl: 'https://audible/cover.jpg' }
      : 'unknown',
  audibleSeriesOf: async () => 'unknown',
  audibleRecordingOf: async () => 'unknown',
}))
mock.module('~/domain/discovery/infrastructure/amazon-catalogue', () => ({
  amazonEditionOf: async () => ({ releaseDate: '2027-03-12' }),
}))
mock.module('~/domain/book/infrastructure/published-cover', () => ({
  shelfCoverOf: async () => undefined,
  publishedCoverOf: async () => 'https://covers.example/vent.jpg',
  isbnCoversOf: async () => ({}),
  otherEditionCoversOf: async () => [],
  isImageAt: async () => true,
  isCoverGone: async () => false,
}))

const { BookUseCase } = await import('~/domain/book/use-case')
const { AwaitedEditionUseCase } = await import('~/domain/awaited-edition/use-case')
const { NotificationCommand } = await import('~/domain/notification/command')
const { DeviceToken } = await import('~/domain/notification/primitives')
const { AuthorName, BookTitle, PersonName } = await import('~/domain/shared/primitives')
const { BookQuery } = await import('~/domain/book/query')
const { AwaitedEditionQuery } = await import('~/domain/awaited-edition/query')
const { BookCommand } = await import('~/domain/book/command')
const { CoverUrl } = await import('~/domain/book/primitives')
const { ReleaseDate } = await import('~/domain/series/primitives')
const { releaseShownOf } = await import('~/domain/awaited-edition/business-rules')
const { releaseViewOf } = await import('~/domain/release/business-rules')
const { ReleaseQuery } = await import('~/domain/release/query')

const reader = 'reader' as UserId
const other = 'other' as UserId
const now = new Date('2026-09-26T08:00:00Z')
// What awaiting an edition the web was searched for already reads.
const KNOWN_DOCS = 1
const KNOWN_QUERIES = 1
let fake: FakeFirestore

/** Wind and Truth, read in English. */
const stock = async (userId: UserId): Promise<BookId> => {
  const book = await BookUseCase.add(userId, {
    title: BookTitle('Wind and Truth'),
    authors: [AuthorName('Brandon Sanderson')],
    status: 'to-read',
    language: 'en',
    format: 'book',
  })
  return book.id
}

const recorded = {
  found: true,
  title: 'Vent et vérité',
  date: '2026-09-20',
  asin: 'B0DM67WR2V',
}

beforeEach(() => {
  fake = resetFakeFirestore()
  startFakeRequest()
  asked.length = 0
  pushed.length = 0
  answers = {}
  titled = {}
  titledAsked.length = 0
  capped = false
  freeSearches = true
  catalogueAsked.length = 0
})

describe('awaiting a book of one’s own', () => {
  test('looks the edition up at once, and answers where it stands', async () => {
    const bookId = await stock(reader)
    answers = {
      'Wind and Truth': {
        found: true,
        title: 'Vent et vérité',
        date: '2027-03',
        isbn13: '9782226488176',
      },
    }

    const view = await AwaitedEditionUseCase.awaitOwnBook(reader, bookId, 'book', 'fr', now)

    expect(asked).toEqual(['Wind and Truth (livre)'])
    expect(view).toMatchObject({
      format: 'book',
      language: 'fr',
      state: 'announced',
      watched: true,
      found: { title: 'Vent et vérité', date: '2027-03-12' },
    })
  })

  test('pays the web once for every reader awaiting the same edition', async () => {
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'book', 'fr', now)
    await AwaitedEditionUseCase.awaitOwnBook(other, await stock(other), 'book', 'fr', now)

    expect(asked).toEqual(['Wind and Truth (livre)'])
  })

  test('answers the first when the same edition is awaited twice', async () => {
    const bookId = await stock(reader)
    await AwaitedEditionUseCase.awaitOwnBook(reader, bookId, 'book', 'fr', now)
    await AwaitedEditionUseCase.awaitOwnBook(reader, bookId, 'book', 'fr', now)

    expect(fake.snapshot('awaited-editions').size).toBe(1)
  })

  test('refuses a book in the reader’s own language translated', async () => {
    expect(
      await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'book', 'en', now),
    ).toBe('not-awaitable')
    expect(asked).toEqual([])
  })

  test('keeps a recording only once Audible confirmed it, under its own store’s ASIN', async () => {
    answers = { 'Wind and Truth': recorded }

    const view = await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      now,
    )

    expect(view).toMatchObject({
      state: 'available',
      found: { asin: 'B0FRSTORE1', date: '2026-09-25', coverUrl: 'https://audible/cover.jpg' },
    })
  })

  test('never pushes an edition already out when it was awaited', async () => {
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    answers = { 'Wind and Truth': recorded }
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)

    await AwaitedEditionUseCase.sendAlerts(now)

    expect(pushed).toEqual([])
  })

  test('offers the formats the page may await, and the ones awaited', async () => {
    const bookId = await stock(reader)
    await AwaitedEditionUseCase.awaitOwnBook(reader, bookId, 'book', 'fr', now)

    const offer = await AwaitedEditionUseCase.offerForBook(reader, bookId, 'fr', now)

    expect(offer?.formats).toEqual(['book', 'audiobook'])
    expect(offer?.awaited.map((view) => view.format)).toEqual(['book'])
  })

  test('offers a printed book in the app’s language recorded, whether a store sells it or not', async () => {
    answers = {
      'Les Profondeurs de la Terre': { ...recorded, title: 'Les Profondeurs de la Terre' },
    }
    const book = await BookUseCase.add(reader, {
      title: BookTitle('Les Profondeurs de la Terre'),
      authors: [AuthorName('Robert Silverberg')],
      status: 'to-read',
      language: 'fr',
      format: 'book',
    })

    const offer = await AwaitedEditionUseCase.offerForBook(reader, book.id, 'fr', now)
    const view = await AwaitedEditionUseCase.awaitOwnBook(reader, book.id, 'audiobook', 'fr', now)

    expect(offer?.formats).toEqual(['audiobook'])
    expect(view).toMatchObject({ format: 'audiobook', state: 'available' })
  })
})

describe('awaiting once the month’s free searches are spent', () => {
  // The allowance reads the clock, not `now`.
  const month = new Date().toISOString().slice(0, 7)
  const spendFreeSearches = () => {
    freeSearches = false
  }
  const spendAllowance = (userId: UserId) =>
    fake.seed('ai-quotas', `${userId}~${month}`, { userId, month, scans: 30 })
  const scansSpent = (userId: UserId) =>
    (fake.data('ai-quotas', `${userId}~${month}`) as { scans?: number } | null)?.scans ?? 0
  const scanned = {
    title: BookTitle('Wind and Truth'),
    authors: [AuthorName('Brandon Sanderson')],
    language: 'en' as const,
    format: 'book' as const,
  }

  test('take the first search from the reader’s allowance, as a scan does', async () => {
    spendFreeSearches()

    await AwaitedEditionUseCase.awaitScannedBook(reader, scanned, 'audiobook', 'fr', now)

    expect(asked).toEqual(['Wind and Truth (audio)'])
    expect(scansSpent(reader)).toBe(1)
  })

  test('spend nothing while the free searches last, nor for an edition looked up already', async () => {
    await AwaitedEditionUseCase.awaitScannedBook(reader, scanned, 'audiobook', 'fr', now)
    spendFreeSearches()
    await AwaitedEditionUseCase.awaitScannedBook(other, scanned, 'audiobook', 'fr', now)

    expect(asked).toEqual(['Wind and Truth (audio)'])
    expect(scansSpent(reader)).toBe(0)
    expect(scansSpent(other)).toBe(0)
  })

  test('with nothing left, are awaited all the same and searched the month it renews', async () => {
    spendFreeSearches()
    spendAllowance(reader)

    const view = await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      scanned,
      'audiobook',
      'fr',
      now,
    )

    expect(asked).toEqual([])
    expect(view).toMatchObject({ state: 'unannounced', watched: false })
    const until = new Date('2026-10-01T00:00:00Z')
    expect(scansSpent(reader)).toBe(30)

    await AwaitedEditionUseCase.watchDue(now)
    expect(asked).toEqual([])

    await AwaitedEditionUseCase.watchDue(until)
    expect(asked).toEqual(['Wind and Truth (audio)'])
  })

  test('awaited the same again by a reader with some left, are looked up at once', async () => {
    spendFreeSearches()
    spendAllowance(reader)
    await AwaitedEditionUseCase.awaitScannedBook(reader, scanned, 'audiobook', 'fr', now)

    await AwaitedEditionUseCase.awaitScannedBook(other, scanned, 'audiobook', 'fr', now)

    expect(asked).toEqual(['Wind and Truth (audio)'])
    expect(scansSpent(other)).toBe(1)
  })

  test('are never searched for a reader without Premium', async () => {
    const stranger = 'stranger' as UserId

    const view = await AwaitedEditionUseCase.awaitScannedBook(
      stranger,
      scanned,
      'audiobook',
      'fr',
      now,
    )

    expect(asked).toEqual([])
    expect(view).toMatchObject({ watched: false })
  })

  test('read nothing of the allowance for an edition looked up already', async () => {
    await AwaitedEditionUseCase.awaitScannedBook(reader, scanned, 'audiobook', 'fr', now)
    startFakeRequest()
    const before = { docs: fake.docReads, queries: fake.queryReads }

    await AwaitedEditionUseCase.awaitScannedBook(other, scanned, 'audiobook', 'fr', now)

    // As before the allowance was read at all: reading it costs three more gets
    // (the plan's entitlements, the month's counter, the grant).
    expect({
      docs: fake.docReads - before.docs,
      queries: fake.queryReads - before.queries,
    }).toEqual({ docs: KNOWN_DOCS, queries: KNOWN_QUERIES })
  })
})

describe('the scheduled passes', () => {
  // Every edition after the first would be refused too, and reported as its
  // own failure: the first refusal ends the pass, the rest left for next hour.
  test('stop at the first refusal for want of credit', async () => {
    for (const index of Array.from({ length: 7 }, (_, at) => at))
      fake.seed('awaited-editions', `${reader}--book-${index}--audiobook--fr`, {
        id: `${reader}--book-${index}--audiobook--fr`,
        userId: reader,
        format: 'audiobook',
        language: 'fr',
        source: {
          bookId: `book-${index}`,
          ownerId: reader,
          title: `Book ${index}`,
          authors: ['Brandon Sanderson'],
          language: 'en',
        },
        watchKey: `book-${index}--audiobook--fr`,
        awaitedAt: now,
      })
    capped = true

    const result = await AwaitedEditionUseCase.watchDue(now)

    expect(asked).toHaveLength(5)
    expect(result).toEqual({ watched: 0, failed: 5, deferred: 2, changedReaders: [] })
  })

  test('keep an edition out for the morning a device can hear it', async () => {
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    answers = { 'Wind and Truth': { ...recorded } }
    const later = new Date('2026-10-11T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(later)

    await AwaitedEditionUseCase.sendAlerts(later)
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await AwaitedEditionUseCase.sendAlerts(later)

    expect(pushed).toEqual(['« Vent et vérité » de Brandon Sanderson est sorti en livre audio.'])
  })

  test('look an edition up again every two weeks, and push it the morning it is out', async () => {
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    asked.length = 0

    await AwaitedEditionUseCase.watchDue(new Date('2026-10-04T08:00:00Z'))
    expect(asked).toEqual([])

    answers = { 'Wind and Truth': { ...recorded } }
    const later = new Date('2026-10-11T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(later)
    expect(asked).toEqual(['Wind and Truth (audio)'])

    await AwaitedEditionUseCase.sendAlerts(later)
    await AwaitedEditionUseCase.sendAlerts(later)
    expect(pushed).toEqual(['« Vent et vérité » de Brandon Sanderson est sorti en livre audio.'])

    // Out: nothing is left to learn.
    await AwaitedEditionUseCase.watchDue(new Date('2026-11-01T08:00:00Z'))
    expect(asked).toEqual(['Wind and Truth (audio)'])
  })

  test('are pushed in the language the reader’s account holds today, not the one awaited in', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Alix', language: 'en' })
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    answers = { 'Wind and Truth': { ...recorded } }
    const later = new Date('2026-10-11T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(later)

    await AwaitedEditionUseCase.sendAlerts(later)

    expect(pushed).toHaveLength(1)
    expect(pushed[0]).not.toContain('est sorti')
    // Still awaited in French: the edition's language is its own.
    expect((await AwaitedEditionQuery.byUser(reader))[0]?.language).toBe('fr')
  })
})

describe('a recording Audible confirms late', () => {
  test('keeps its alert for the morning the confirmation comes, inside its grace', async () => {
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    const awaitedOn = new Date('2026-09-10T08:00:00Z')
    await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      awaitedOn,
    )

    // Out on the web, but under an ASIN Audible does not know: unconfirmed.
    answers = { 'Wind and Truth': { ...recorded, asin: 'B0NOTKNOWN' } }
    const out = new Date('2026-09-26T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(out)
    await AwaitedEditionUseCase.sendAlerts(out)
    expect(pushed).toEqual([])
    const [stored] = [...fake.snapshot('awaited-editions').values()]
    expect(stored?.notifiedAt).toBeUndefined()

    // Two weeks on, Audible's catalogue sells it under its title, released
    // 2026-09-25, inside the grace: found there, the web not asked again.
    titled = {
      'Vent et vérité': { asin: 'B0FRSTORE1', title: 'Vent et vérité', releaseDate: '2026-09-25' },
    }
    asked.length = 0
    const confirmed = new Date('2026-10-10T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(confirmed)
    expect(asked).toEqual([])
    await AwaitedEditionUseCase.sendAlerts(confirmed)
    await AwaitedEditionUseCase.sendAlerts(confirmed)
    expect(pushed).toEqual(['« Vent et vérité » de Brandon Sanderson est sorti en livre audio.'])
  })

  test('is passed over silently once its grace is gone unconfirmed', async () => {
    await NotificationCommand.registerDevice(reader, DeviceToken('ab'.repeat(32)), 'production')
    await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      new Date('2026-09-10T08:00:00Z'),
    )
    answers = { 'Wind and Truth': { ...recorded, asin: 'B0NOTKNOWN' } }
    const late = new Date('2026-10-20T08:00:00Z')
    await AwaitedEditionUseCase.watchDue(late)

    await AwaitedEditionUseCase.sendAlerts(late)

    expect(pushed).toEqual([])
    const [stored] = [...fake.snapshot('awaited-editions').values()]
    expect(stored?.notifiedAt).toBeDefined()
  })
})

describe('a recording the web search misses', () => {
  test('named without its ASIN, takes it from Audible’s catalogue by its title', async () => {
    const { asin: _, ...unconfirmed } = recorded
    answers = { 'Wind and Truth': unconfirmed }
    titled = {
      'Vent et vérité': {
        asin: 'B0FRSTORE1',
        title: 'Vent et vérité',
        releaseDate: '2026-09-25',
        coverUrl: 'https://audible/cover.jpg',
      },
    }

    const view = await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      now,
    )

    expect(view).toMatchObject({
      state: 'available',
      found: { title: 'Vent et vérité', asin: 'B0FRSTORE1', coverUrl: 'https://audible/cover.jpg' },
    })
  })

  test('not found at all, is found on Audible under its translation’s title', async () => {
    const book = await BookUseCase.add(reader, {
      title: BookTitle('Snow Crash'),
      authors: [AuthorName('Neal Stephenson')],
      status: 'to-read',
      language: 'en',
      format: 'book',
    })
    titled = {
      'Le samouraï virtuel': {
        asin: 'B0SAMOURAI',
        title: 'Le Samouraï virtuel',
        releaseDate: '2024-05-02',
      },
    }

    const view = await AwaitedEditionUseCase.awaitOwnBook(reader, book.id, 'audiobook', 'fr', now)

    expect(asked).toEqual(['Snow Crash (audio)'])
    expect(view).toMatchObject({
      state: 'available',
      found: { title: 'Le Samouraï virtuel', asin: 'B0SAMOURAI' },
    })
    expect(typeof view === 'object' ? view.found?.date : undefined).toBe(ReleaseDate('2024-05-02'))
  })

  test('stays unannounced when Audible sells nothing under its titles either', async () => {
    const view = await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      now,
    )

    expect(view).toMatchObject({ state: 'unannounced', watched: true })
  })

  test('out and still unconfirmed, is sought on Audible alone, never on the web again', async () => {
    const { asin: _, ...unconfirmed } = recorded
    answers = { 'Wind and Truth': unconfirmed }
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    asked.length = 0
    titledAsked.length = 0

    await AwaitedEditionUseCase.watchDue(new Date('2026-10-11T08:00:00Z'))
    await AwaitedEditionUseCase.watchDue(new Date('2026-10-26T08:00:00Z'))

    expect(asked).toEqual([])
    expect(titledAsked).toEqual(['Vent et vérité', 'Vent et vérité'])
  })

  test('looks nothing up on Audible for a printed edition', async () => {
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'book', 'fr', now)

    expect(titledAsked).toEqual([])
  })
})

describe('an edition awaited at a friend’s', () => {
  /** The friend's Wind and Truth, read in English, awaited recorded in French. */
  const awaitedAtAFriend = async () => {
    fake.seed('users', other, { userId: other, firstName: 'Guillaume' })
    const bookId = await stock(other)
    const book = await BookQuery.byId(other, bookId)
    if (!book) throw new Error('expected the friend’s book')
    answers = { 'Wind and Truth': recorded }
    return AwaitedEditionUseCase.awaitBook(reader, book, other, 'audiobook', 'fr', now)
  }

  test('names the friend who recommended it', async () => {
    const view = await awaitedAtAFriend()
    startFakeRequest()

    const [listed] = await AwaitedEditionUseCase.awaited(reader, 'audiobook', now)

    expect(view).toMatchObject({ recommendedBy: 'Guillaume' })
    expect(listed.recommendedBy).toBe('Guillaume')
  })

  test('names nobody for a book of one’s own', async () => {
    answers = { 'Wind and Truth': recorded }
    const view = await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'audiobook',
      'fr',
      now,
    )

    expect(view).not.toHaveProperty('recommendedBy')
  })

  // The recording bears the translated title: known by the edition found.
  test('reaches the library recommended by that friend, however it arrives', async () => {
    await awaitedAtAFriend()
    startFakeRequest()

    const book = await BookUseCase.add(reader, {
      title: BookTitle('Vent et vérité'),
      authors: [AuthorName('Brandon Sanderson')],
      language: 'fr',
      format: 'audiobook',
      origin: { kind: 'audible' },
    })

    expect(book.recommendation).toEqual({ recommenderName: PersonName('Guillaume') })
  })

  test('recommends the story in whatever format it is bought', async () => {
    await awaitedAtAFriend()
    startFakeRequest()

    const book = await BookUseCase.add(reader, {
      title: BookTitle('Wind and Truth'),
      authors: [AuthorName('Brandon Sanderson')],
      language: 'en',
      format: 'book',
    })

    expect(book.recommendation).toEqual({ recommenderName: PersonName('Guillaume') })
  })

  test('says nothing of another book', async () => {
    await awaitedAtAFriend()
    startFakeRequest()

    const book = await BookUseCase.add(reader, {
      title: BookTitle('Elantris'),
      authors: [AuthorName('Brandon Sanderson')],
    })

    expect(book.recommendation).toBeUndefined()
  })

  test('reads nothing more at an arrival for a reader who awaits only their own', async () => {
    answers = { 'Wind and Truth': recorded }
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    startFakeRequest()
    await AwaitedEditionUseCase.awaited(reader, 'audiobook', now)
    const before = { docs: fake.docReads, queries: fake.queryReads }

    await BookCommand.add(reader, { title: BookTitle('Elantris'), authors: [] })

    // The wishes, once; the editions awaited were read already.
    expect(fake.queryReads - before.queries).toBe(1)
    expect(fake.docReads - before.docs).toBe(0)
  })
})

describe('the editions awaited', () => {
  test('stop being awaited once the library holds the edition', async () => {
    answers = { 'Wind and Truth': recorded }
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    await BookUseCase.add(reader, {
      title: BookTitle('Vent et vérité'),
      authors: [AuthorName('Brandon Sanderson')],
      status: 'to-read',
      language: 'fr',
      format: 'audiobook',
    })
    startFakeRequest()

    expect(await AwaitedEditionUseCase.awaited(reader, 'audiobook', now)).toEqual([])
    expect(fake.snapshot('awaited-editions').size).toBe(0)
  })

  test('stay on the day they come out, held already, and go the day after', async () => {
    answers = { 'Wind and Truth': recorded }
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'audiobook', 'fr', now)
    const [{ found }] = await AwaitedEditionUseCase.awaited(reader, 'audiobook', now)
    const releaseDay = new Date(`${found?.date}T09:00:00Z`)
    await BookUseCase.add(reader, {
      title: BookTitle('Vent et vérité'),
      authors: [AuthorName('Brandon Sanderson')],
      status: 'to-read',
      language: 'fr',
      format: 'audiobook',
    })
    startFakeRequest()

    const onTheDay = await AwaitedEditionUseCase.awaited(reader, 'audiobook', releaseDay)
    const dayAfter = new Date(releaseDay.getTime() + 86_400_000)

    expect(onTheDay.map((view) => view.state)).toEqual(['available'])
    expect(await AwaitedEditionUseCase.awaited(reader, 'audiobook', dayAfter)).toEqual([])
    expect(fake.snapshot('awaited-editions').size).toBe(0)
  })

  test('stay awaited once out, while the library holds only the printed copy', async () => {
    answers = {
      'Les Profondeurs de la Terre': { ...recorded, title: 'Les Profondeurs de la Terre' },
    }
    const book = await BookUseCase.add(reader, {
      title: BookTitle('Les Profondeurs de la Terre'),
      authors: [AuthorName('Robert Silverberg')],
      status: 'to-read',
      language: 'fr',
      format: 'book',
    })
    await AwaitedEditionUseCase.awaitOwnBook(reader, book.id, 'audiobook', 'fr', now)
    await AwaitedEditionUseCase.sendAlerts(new Date('2026-12-01T08:00:00Z'))
    startFakeRequest()

    const views = await AwaitedEditionUseCase.awaited(
      reader,
      'audiobook',
      new Date('2026-12-01T08:00:00Z'),
    )

    expect(views.map((view) => view.state)).toEqual(['available'])
    expect(fake.snapshot('awaited-editions').size).toBe(1)
  })

  test('awaited from a scan, stay awaited until the book is added', async () => {
    answers = { 'Wind and Truth': recorded }
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('Wind and Truth'),
        authors: [AuthorName('Brandon Sanderson')],
        language: 'en',
        format: 'book',
      },
      'audiobook',
      'fr',
      now,
    )
    startFakeRequest()

    expect((await AwaitedEditionUseCase.awaited(reader, 'audiobook', now)).length).toBe(1)
    expect(fake.snapshot('awaited-editions').size).toBe(1)
  })

  test('awaited from an English scan, keep the language of the copy scanned', async () => {
    // 2026-12-06: books scanned in English were stored in French, untagged
    // on the wishlist, their translation never looked for.
    answers = { 'Children of Strife': recorded }
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('Children of Strife'),
        authors: [AuthorName('Adrian Tchaikovsky')],
        language: 'en',
        format: 'book',
      },
      'audiobook',
      'fr',
      now,
    )

    const [stored] = [...fake.snapshot('awaited-editions').values()]
    expect(stored?.source).toMatchObject({ language: 'en' })
    expect(stored?.language).toBe('fr')
  })

  test('awaited from Découvrir without a cover, keep the catalogue’s, drawn last', async () => {
    // 2026-12-06: a suggestion drawn with Open Library's cover arrived bare in
    // the wishlist, the app sending back only its title and author.
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('The Lies of Locke Lamora'),
        authors: [AuthorName('Scott Lynch')],
        language: 'en',
        format: 'book',
      },
      'audiobook',
      'fr',
      now,
    )
    startFakeRequest()

    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    if (!view) throw new Error('no edition awaited')
    const cover = CoverUrl('https://covers.openlibrary.test/The%20Lies%20of%20Locke%20Lamora.jpg')
    expect(view.source.catalogueCoverUrl).toBe(cover)
    const listed = releaseViewOf(releaseShownOf(view), undefined, 'fr', now)
    expect(listed.fallbackCoverUrl).toBe(cover)
    expect(listed.coverUrl).toBeUndefined()
  })

  test('not announced yet, read as their translation in the language awaited', async () => {
    // 2026-12-06: a recording awaited in French read "The Lies of Locke Lamora"
    // under the English cover, though the BnF lists its French translation.
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('The Lies of Locke Lamora'),
        authors: [AuthorName('Scott Lynch')],
        language: 'en',
        format: 'book',
      },
      'audiobook',
      'fr',
      now,
    )
    startFakeRequest()

    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    if (!view) throw new Error('no edition awaited')
    expect(view.state).toBe('unannounced')
    const release = (await ReleaseQuery.byKeys([view.watchKey])).get(view.watchKey)
    const listed = releaseViewOf(releaseShownOf(view), release, 'fr', now)
    expect(listed.title).toBe(BookTitle('Les mensonges de Locke Lamora'))
    expect(listed.originalTitle).toBe(BookTitle('The Lies of Locke Lamora'))
    expect(listed.coverUrl).toBe(CoverUrl('https://covers.example/vent.jpg'))
    expect(listed.series?.name).toBe('Les salauds gentilshommes' as never)
  })

  test('sent without their language, take the one their translation was made from', async () => {
    // 2026-12-06: twelve English books, scanned without a language, were
    // awaited as French ones — drawn untagged, and searched as French books.
    prompts.length = 0
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      { title: BookTitle('Snow Crash'), authors: [AuthorName('Neal Stephenson')], format: 'book' },
      'audiobook',
      'fr',
      now,
    )

    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    expect(view?.source.language).toBe('en')
    expect(prompts.at(-1)).toContain('en anglais')
  })

  test('keep their language when the translation bears the original title', async () => {
    // The book scanned may be that very translation, rightly French.
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      { title: BookTitle('Spin'), authors: [AuthorName('Robert Charles Wilson')], format: 'book' },
      'audiobook',
      'fr',
      now,
    )

    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    expect(view?.source.language).toBe('fr')
  })

  test('awaited with a cover of their own, never ask the catalogue', async () => {
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('Wind and Truth'),
        authors: [AuthorName('Brandon Sanderson')],
        language: 'en',
        format: 'book',
        coverUrl: CoverUrl('https://covers.example/wind.jpg'),
      },
      'audiobook',
      'fr',
      now,
    )

    expect(catalogueAsked).toEqual([])
    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    expect(view?.source.catalogueCoverUrl).toBeUndefined()
  })

  test('are read in one query and one getAll of their releases', async () => {
    await AwaitedEditionUseCase.awaitOwnBook(reader, await stock(reader), 'book', 'fr', now)
    startFakeRequest()
    const [docReads, queryReads] = [fake.docReads, fake.queryReads]

    const views = await AwaitedEditionUseCase.awaited(reader, 'book', now)

    expect(views.map((view) => view.state)).toEqual(['unannounced'])
    expect(fake.queryReads - queryReads).toBe(1)
    expect(fake.docReads - docReads).toBe(1)
  })

  test('draw what their page described, in the list and on the page alike', async () => {
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      {
        title: BookTitle('La ragazza nella nebbia'),
        authors: [AuthorName('Donato Carrisi')],
        language: 'it',
        format: 'audiobook',
      },
      'audiobook',
      'fr',
      now,
    )
    // Its page described the original, in its own language, while nobody
    // announced the edition: kept in the release every list reads.
    const key = 'ragazza-nella-nebbia--donato-carrisi--audiobook--fr'
    fake.seed('releases', key, {
      ...fake.snapshot('releases').get(key),
      descriptions: {
        fr: {
          description: {
            book: {
              title: 'La ragazza nella nebbia',
              synopsis: 'Une adolescente disparaît.',
              coverUrl: 'https://covers.example/nebbia.jpg',
            },
            narrators: ['Alberto Angrisano'],
          },
          describedAt: now,
          describedFrom: 'ragazza-nella-nebbia~it',
        },
      },
    })
    startFakeRequest()

    const [view] = await AwaitedEditionUseCase.everyAwaited(reader, now)
    if (!view) throw new Error('no edition awaited')
    const listed = releaseViewOf(
      releaseShownOf(view),
      fake.snapshot('releases').get(key) as never,
      'fr',
      now,
    )
    const opened = await AwaitedEditionUseCase.describe(reader, view.id, 'fr', now)

    expect(view.state).toBe('unannounced')
    expect(listed).toMatchObject({
      describedCoverUrl: 'https://covers.example/nebbia.jpg',
      synopsis: 'Une adolescente disparaît.',
      narrators: ['Alberto Angrisano'],
      described: true,
    })
    // The page opens on the same record, and the model is not asked again.
    expect(opened).toEqual(listed)
    expect(asked).toEqual(['La ragazza nella nebbia (audio)'])
  })

  test('are stopped one by one, the reader’s own only', async () => {
    const view = await AwaitedEditionUseCase.awaitOwnBook(
      reader,
      await stock(reader),
      'book',
      'fr',
      now,
    )
    if (typeof view === 'string') throw new Error(view)

    expect(await AwaitedEditionUseCase.stopAwaiting(other, view.id)).toBe(false)
    expect(await AwaitedEditionUseCase.stopAwaiting(reader, view.id)).toBe(true)
    expect(fake.snapshot('awaited-editions').size).toBe(0)
  })
})

// The pass used to read every edition awaited and every watch behind them,
// every hour, to look up a handful a week.
describe("the hourly pass's reads", () => {
  const DAY = 86_400_000
  const HOUR = 3_600_000
  const keyOf = (index: number) => `book-${index}--audiobook--fr`
  const awaitedOf = (index: number, awaitedAt: Date) => {
    const id = `${reader}--book-${index}--audiobook--fr`
    fake.seed('awaited-editions', id, {
      id,
      userId: reader,
      format: 'audiobook',
      language: 'fr',
      source: {
        bookId: `book-${index}`,
        ownerId: reader,
        title: `Book ${index}`,
        authors: ['Brandon Sanderson'],
        language: 'en',
      },
      watchKey: keyOf(index),
      awaitedAt,
    })
    return id
  }
  const watchOf = (index: number, checkedAt: Date) =>
    fake.seed('releases', keyOf(index), {
      key: keyOf(index),
      title: `Book ${index}`,
      author: 'Brandon Sanderson',
      originalLanguage: 'en',
      format: 'audiobook',
      language: 'fr',
      checkedAt,
    })
  const pass = async (at: Date) => {
    startFakeRequest()
    asked.length = 0
    const before = fake.docReads + fake.queriedDocs
    const result = await AwaitedEditionUseCase.watchDue(at)
    return { result, reads: fake.docReads + fake.queriedDocs - before, asked: [...asked].sort() }
  }

  // Forty editions looked up three days ago, one three weeks ago, one never.
  const stocked = () => {
    for (let index = 0; index < 40; index++) {
      awaitedOf(index, new Date(now.getTime() - 30 * DAY))
      watchOf(index, new Date(now.getTime() - 3 * DAY))
    }
    awaitedOf(40, new Date(now.getTime() - 30 * DAY))
    watchOf(40, new Date(now.getTime() - 21 * DAY))
    awaitedOf(41, new Date(now.getTime() - 30 * DAY))
  }

  test('reads only the editions that can be due once a pass has run', async () => {
    stocked()
    const first = await pass(now)
    expect(first.asked).toEqual(['Book 40 (audio)', 'Book 41 (audio)'])
    expect(first.reads).toBeGreaterThanOrEqual(84)

    const next = await pass(new Date(now.getTime() + HOUR))

    expect(next.asked).toEqual([])
    expect(next.result).toEqual({ watched: 0, failed: 0, deferred: 0, changedReaders: [] })
    // The state the last pass left; nothing awaited since, nothing due.
    expect(next.reads).toBeLessThanOrEqual(2)
  })

  test('still looks up an edition awaited since, and every one whose two weeks are up', async () => {
    stocked()
    await pass(now)
    awaitedOf(42, new Date(now.getTime() + 2 * HOUR))

    const awaitedSince = await pass(new Date(now.getTime() + 3 * HOUR))
    expect(awaitedSince.asked).toEqual(['Book 42 (audio)'])

    // Eleven days on, the forty looked up three days before the first pass are
    // due, as a pass reading everything finds them.
    const due = await pass(new Date(now.getTime() + 11 * DAY + HOUR))
    expect(due.asked).toHaveLength(40)
  })

  test('never looks up an edition nobody awaits any more', async () => {
    stocked()
    await pass(now)
    const gone = awaitedOf(43, new Date(now.getTime() + HOUR))
    watchOf(43, new Date(now.getTime() - 20 * DAY))
    await fakeDb().collection('awaited-editions').doc(gone).delete()

    const next = await pass(new Date(now.getTime() + 2 * HOUR))

    expect(next.asked).toEqual([])
  })

  test('reads every edition again once a day', async () => {
    stocked()
    await pass(now)

    const nextDay = await pass(new Date(now.getTime() + DAY + HOUR))

    expect(nextDay.reads).toBeGreaterThanOrEqual(42)
    expect(nextDay.asked).toEqual([])
  })
})

describe('a book nobody here holds', () => {
  const lacking = {
    title: BookTitle('La Huitième Couleur'),
    authors: [AuthorName('Terry Pratchett')],
    language: 'fr' as const,
    format: 'book' as const,
  }

  test('a printed volume in the app’s language offers its recording, and looks nothing up', async () => {
    const offer = await AwaitedEditionUseCase.offerForDraft(reader, lacking, 'fr', now)

    expect(offer).toEqual({ formats: ['audiobook'], awaited: [] })
    expect(asked).toEqual([])
  })

  test('a volume in another language offers it translated and recorded', async () => {
    const offer = await AwaitedEditionUseCase.offerForDraft(
      reader,
      {
        title: BookTitle('Wind and Truth'),
        authors: [AuthorName('Brandon Sanderson')],
        language: 'en',
        format: 'book',
      },
      'fr',
      now,
    )

    expect(offer.formats).toEqual(['book', 'audiobook'])
  })

  test('once awaited, its page knows it, and no other reader’s', async () => {
    await AwaitedEditionUseCase.awaitScannedBook(
      reader,
      lacking,
      'audiobook',
      'fr',
      now,
      'discovery',
    )
    startFakeRequest()

    const offer = await AwaitedEditionUseCase.offerForDraft(reader, lacking, 'fr', now)
    // The reader's awaited editions, then the releases of the ones it names.
    expect(fake.queryReads).toBeLessThanOrEqual(2)
    const theirs = await AwaitedEditionUseCase.offerForDraft(other, lacking, 'fr', now)

    expect(offer.awaited.map((view) => view.format)).toEqual(['audiobook'])
    expect(theirs.awaited).toEqual([])
  })
})

const { releaseKeyOf } = await import('~/domain/release/business-rules')

describe('the formats a scanned book may be wished for in', () => {
  const draft = {
    title: BookTitle('La Compagnie noire'),
    authors: [AuthorName('Glen Cook')],
    language: 'fr' as const,
    format: 'book' as const,
  }

  test('is the book alone while the watch found no recording', async () => {
    expect(await AwaitedEditionUseCase.wishableFormatsForDraft(draft, 'fr')).toEqual(['book'])
  })

  test('takes in the recording the watch found, in one read', async () => {
    const key = releaseKeyOf('La Compagnie noire', 'Glen Cook', 'audiobook', 'fr')
    fake.seed('releases', key, {
      key,
      title: 'La Compagnie noire',
      author: 'Glen Cook',
      format: 'audiobook',
      language: 'fr',
      checkedAt: new Date('2026-12-01'),
      found: { title: 'La Compagnie noire', date: '2024-12-12' },
    })
    startFakeRequest()
    const before = fake.docReads

    expect(await AwaitedEditionUseCase.wishableFormatsForDraft(draft, 'fr')).toEqual([
      'book',
      'audiobook',
    ])
    expect(fake.docReads - before).toBe(1)
  })
})
