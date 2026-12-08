import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { sagaVolumesTakeTheirOwnIsbn } = await import(
  '~/system/migration/migrations/053-saga-volumes-take-their-own-isbn'
)

let fake = resetFakeFirestore()

const ADDED = new Date('2025-03-01T10:00:00Z')
const FINISHED = new Date('2025-04-02T18:30:00Z')

const book = (
  id: string,
  seriesId: string,
  volume: number,
  isbn13: string,
  extra: Record<string, unknown> = {},
) =>
  fake.seed('books', id, {
    id,
    userId: 'reader',
    title: `${seriesId} ${volume}`,
    authors: ['Someone'],
    format: 'manga',
    media: ['print'],
    language: 'fr',
    series: { id: seriesId, saga: seriesId.split('~')[0], name: seriesId, volume },
    isbn13,
    status: 'read',
    addedAt: ADDED,
    finishedAt: FINISHED,
    statusChangedAt: FINISHED,
    ...extra,
  })

const OLD_BOY = 'old-boy--tsuchiya-garon~fr'
const PERFECT = '9782380601305'
const perfectEdition = {
  publisher: 'Naban',
  pageCount: 416,
  publishedCoverUrl: 'https://m.media-amazon.com/images/P/2380601305.01._SCLZZZZZZZ_.jpg',
}

/** The ten records the 2026-12-06 audit found, as they stand in production. */
const seedTheTen = () => {
  book('sun-2', 'sun-ken-rock--boichi~fr', 2, '9782350785127')
  book('sun-3', 'sun-ken-rock--boichi~fr', 3, '9782350785127')
  book('gouttes-2', 'gouttes-de-dieu--tadashi-agi~fr', 2, '9782723463409')
  book('gouttes-3', 'gouttes-de-dieu--tadashi-agi~fr', 3, '9782723463409')
  book('berserk-2', 'berserk--kentaro-miura~fr', 2, '9782344020685')
  book('berserk-3', 'berserk--kentaro-miura~fr', 3, '9782344020685')
  book('sommet-2', 'sommet-des-dieux--jiro-taniguchi~fr', 2, '9782505004899', {
    publishedCoverUrl: 'https://m.media-amazon.com/images/P/2505004897.01._SCLZZZZZZZ_.jpg',
    chosenCover: { source: 'url', url: 'https://covers.example/sommet-2.jpg' },
  })
  book('oldboy-2', OLD_BOY, 2, PERFECT, perfectEdition)
  book('oldboy-3', OLD_BOY, 3, PERFECT, perfectEdition)
  book('oldboy-4', OLD_BOY, 4, PERFECT, perfectEdition)
}

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('053 saga volumes take their own ISBN', () => {
  test('the ten volumes take the ISBN the BnF lists for them', async () => {
    seedTheTen()

    const result = await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 10 })
    const isbnOf = (id: string) => fake.data('books', id)?.isbn13
    expect(isbnOf('sun-2')).toBe('9782350785295')
    expect(isbnOf('sun-3')).toBe('9782350785585')
    expect(isbnOf('gouttes-2')).toBe('9782723463416')
    expect(isbnOf('gouttes-3')).toBe('9782723464802')
    expect(isbnOf('berserk-2')).toBe('9782723448147')
    expect(isbnOf('berserk-3')).toBe('9782723449021')
    expect(isbnOf('sommet-2')).toBe('9782505007692')
    expect(isbnOf('oldboy-2')).toBe('9782752300485')
    expect(isbnOf('oldboy-3')).toBe('9782752300591')
    expect(isbnOf('oldboy-4')).toBe('9782752300690')
  })

  test('only the ISBN moves where the rest already matches the volume', async () => {
    seedTheTen()

    await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    const sun = fake.data('books', 'sun-2') as Record<string, unknown>
    expect(sun.publisher).toBeUndefined()
    expect(sun.publishedCoverUrl).toBeUndefined()
    expect(sun.title).toBe('sun-ken-rock--boichi~fr 2')
  })

  test("Le Sommet des dieux 2 takes its own published cover and keeps the reader's", async () => {
    seedTheTen()

    await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    expect(fake.data('books', 'sommet-2')).toMatchObject({
      publishedCoverUrl: 'https://m.media-amazon.com/images/P/2505007691.01._SCLZZZZZZZ_.jpg',
      chosenCover: { source: 'url', url: 'https://covers.example/sommet-2.jpg' },
    })
  })

  test('Old Boy 2–4 leave the perfect edition for the 2005 Kabuto one', async () => {
    seedTheTen()

    await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    const covers = {
      'oldboy-2': '2752300484',
      'oldboy-3': '275230059X',
      'oldboy-4': '2752300697',
    }
    for (const [id, isbn10] of Object.entries(covers)) {
      const stored = fake.data('books', id) as Record<string, unknown>
      expect(stored.publisher).toBe('Kabuto')
      expect(stored.publishedCoverUrl).toBe(
        `https://m.media-amazon.com/images/P/${isbn10}.01._SCLZZZZZZZ_.jpg`,
      )
      expect('pageCount' in stored).toBe(false)
    }
  })

  test('the dates stay dates, and updatedAt is stamped', async () => {
    seedTheTen()

    await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    for (const id of ['sun-2', 'oldboy-3']) {
      const stored = fake.data('books', id) as Record<string, unknown>
      expect(stored.addedAt).toEqual(ADDED)
      expect(stored.finishedAt).toEqual(FINISHED)
      expect(stored.statusChangedAt).toEqual(FINISHED)
      expect(stored.updatedAt).toBeInstanceOf(Date)
    }
  })

  test('leaves alone a sibling with its own ISBN, another series, and a corrected book', async () => {
    // Volume 1 legitimately holds the ISBN its siblings were given.
    book('sun-1', 'sun-ken-rock--boichi~fr', 1, '9782350785127')
    // Same series and ISBN, a volume the table does not name.
    book('sun-4', 'sun-ken-rock--boichi~fr', 4, '9782350785127')
    // Same volume and wrong ISBN, but another series (another language here).
    book('sun-en-2', 'sun-ken-rock--boichi~en', 2, '9782350785127')
    // The reader already corrected it to something else.
    book('oldboy-2', OLD_BOY, 2, '9782752399999', { pageCount: 200, publisher: 'Kabuto' })

    const result = await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('books', 'sun-1')?.isbn13).toBe('9782350785127')
    expect(fake.data('books', 'sun-4')?.isbn13).toBe('9782350785127')
    expect(fake.data('books', 'sun-en-2')?.isbn13).toBe('9782350785127')
    expect(fake.data('books', 'oldboy-2')).toMatchObject({
      isbn13: '9782752399999',
      pageCount: 200,
    })
    expect(fake.data('books', 'sun-1')?.updatedAt).toBeUndefined()
  })

  test('a second run transforms nothing', async () => {
    seedTheTen()

    await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })
    const again = await sagaVolumesTakeTheirOwnIsbn.migrate({ db: fakeDb() })

    expect(again).toEqual({ ok: true, transformed: 0 })
  })
})
