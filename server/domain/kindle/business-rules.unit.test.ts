import { describe, expect, test } from 'bun:test'
import type { KindleTitle } from 'kindle-api-ts'
import { type Shelf, shelfKeyOf } from '~/domain/book/business-rules'
import { BookId, CoverUrl } from '~/domain/book/primitives'
import type { Book, ReadingStatus } from '~/domain/book/types'
import {
  acquiredSince,
  bookFrom,
  carriesVolume,
  drawnBooksOf,
  editionLanguageOf,
  importableFrom,
  isAmazonDocument,
  isCataloguable,
  kindleLinksFor,
  positionsToWatch,
  readAsinsOf,
  readersDueForSync,
  readingChangesFor,
  readTitleFrom,
  sagaOf,
  splitOf,
  storeLanguageOf,
  titlesWorthMatching,
} from '~/domain/kindle/business-rules'
import { KindleAsin } from '~/domain/kindle/primitives'
import type { KindleConnection } from '~/domain/kindle/types'
import { SagaKey, SeriesName, seriesIdOf, VolumeNumber } from '~/domain/series/primitives'
import { AuthorName, BookTitle, UserId } from '~/domain/shared/primitives'

const aTitle = (overrides: Partial<KindleTitle> = {}): KindleTitle => ({
  asin: 'B0TESTAAA1',
  title: 'Le Nom du vent',
  authors: ['Patrick Rothfuss'],
  coverUrl: 'https://m.media-amazon.com/images/I/91cover.jpg',
  readStatus: 'UNKNOWN',
  originType: 'Purchase',
  category: 'KindleEBook',
  acquiredAt: new Date('2026-03-01T10:00:00.000Z'),
  ...overrides,
})

const aBook = (overrides: Partial<Book> = {}): Book => ({
  id: BookId('book-1'),
  userId: UserId('reader'),
  title: BookTitle('Le Nom du vent'),
  authors: [AuthorName('Patrick Rothfuss')],
  format: 'book',
  media: ['digital'],
  subgenres: [],
  narrators: [],
  status: 'to-read',
  hidden: false,
  addedAt: new Date('2026-01-01'),
  ...overrides,
})

describe('isCataloguable', () => {
  test('keeps what was bought, borrowed or shared', () => {
    for (const originType of ['Purchase', 'Prime', 'KindleUnlimited', 'Sharing']) {
      expect(isCataloguable(aTitle({ originType }))).toBe(true)
    }
  })

  // 88 of the 165 titles of the first account probed were dictionaries.
  test('leaves out the dictionaries and the free samples', () => {
    expect(isCataloguable(aTitle({ originType: 'KindleDictionary' }))).toBe(false)
    expect(isCataloguable(aTitle({ originType: 'Sample' }))).toBe(false)
    expect(isCataloguable(aTitle({ category: 'KindleEBookSample' }))).toBe(false)
  })
})

// 110 device manuals, ten to a language, sat on one reader's shelf on 2026-12-03.
describe('isAmazonDocument', () => {
  test.each([
    'Kindle Paperwhite User’s Guide',
    "Kindle Paperwhite User's Guide",
    "Guide d'utilisation Kindle Paperwhite",
    'Guide d’utilisation Kindle Paperwhite',
    'Kindle Paperwhite-Benutzerhandbuch',
    'Guida all’uso di Kindle Paperwhite',
    'Guía del usuario de Kindle Paperwhite',
    'Guia do usuário do Kindle Paperwhite',
    'Gebruikershandleiding Kindle Paperwhite',
    'Руководство пользователя Kindle Paperwhite',
    'Kindle Paperwhite 用户指南',
    'Kindle Paperwhiteユーザーガイド',
  ])('leaves out the device manual "%s"', (title) => {
    const manual = aTitle({ title, authors: ['Amazon'], originType: 'Purchase' })
    expect(isAmazonDocument(manual)).toBe(true)
    expect(isCataloguable(manual)).toBe(false)
  })

  test('leaves out whatever Amazon alone signs', () => {
    expect(
      isCataloguable(aTitle({ title: 'Bienvenue sur votre Kindle', authors: ['Amazon'] })),
    ).toBe(false)
    expect(isCataloguable(aTitle({ title: 'Kindle Oasis', authors: ['Amazon.com'] }))).toBe(false)
  })

  test('leaves out a manual Amazon signs otherwise, by its title', () => {
    expect(isCataloguable(aTitle({ title: 'Kindle Scribe User’s Guide', authors: [] }))).toBe(false)
  })

  test('keeps a book about Amazon, or co-written with it, and a guide to anything else', () => {
    expect(isCataloguable(aTitle({ title: 'The Everything Store', authors: ['Brad Stone'] }))).toBe(
      true,
    )
    expect(isCataloguable(aTitle({ title: 'Amazon', authors: ['Jules Verne'] }))).toBe(true)
    expect(isCataloguable(aTitle({ authors: ['Amazon', 'Patrick Rothfuss'] }))).toBe(true)
    expect(
      isCataloguable(
        aTitle({ title: "The Hitchhiker's Guide to the Galaxy", authors: ['Douglas Adams'] }),
      ),
    ).toBe(true)
    expect(isCataloguable(aTitle({ title: 'Le Guide du routard', authors: [] }))).toBe(true)
  })
})

describe('sagaOf', () => {
  test.each([
    ['Powerless (Tome 3) - Fearless', 'Fearless', 'Powerless', 3],
    ['Powerless, Tome 2 : Reckless', 'Reckless', 'Powerless', 2],
    ['Powerless - tome 1 - Powerless', 'Powerless', 'Powerless', 1],
    ['Boys of Tommen #5 : Taming 7', 'Taming 7', 'Boys of Tommen', 5],
    [
      'Le Nom du vent (Chronique du tueur de roi, tome 1)',
      'Le Nom du vent',
      'Chronique du tueur de roi',
      1,
    ],
    ['Fearless (Powerless Book 3)', 'Fearless', 'Powerless', 3],
    ['Powerless (Tome 3)', 'Powerless (Tome 3)', 'Powerless', 3],
    ['Dune - Livre 2', 'Dune - Livre 2', 'Dune', 2],
    ['Le Sorceleur T.4 : Le Temps du mépris', 'Le Temps du mépris', 'Le Sorceleur', 4],
  ])('reads %p as %p, volume of %p', (raw, title, series, volume) => {
    expect(sagaOf(raw)).toEqual({ title, series: { name: series, volume } })
  })

  test('drops the edition Amazon appends to a translation', () => {
    expect(sagaOf('Powerless (Tome 3) - Fearless (French Edition)')).toEqual({
      title: 'Fearless',
      series: { name: 'Powerless', volume: 3 },
    })
    expect(sagaOf('Les Misérables (Édition française)')).toEqual({ title: 'Les Misérables' })
  })

  // A guessed saga files a book on a shelf nothing else shares.
  test('keeps no saga for a title no pattern recognizes', () => {
    expect(sagaOf('1984')).toEqual({ title: '1984' })
    expect(sagaOf('Les Tomes perdus')).toEqual({ title: 'Les Tomes perdus' })
    expect(sagaOf('Intégrale Tomes 1 à 3')).toEqual({ title: 'Intégrale Tomes 1 à 3' })
  })
})

// Every title below is one of the first library synced, on amazon.fr.
describe('editionLanguageOf', () => {
  test('reads the language a title names', () => {
    expect(editionLanguageOf('Zodiac Academy 9: Restless Stars (English Edition)', undefined)).toBe(
      'en',
    )
    expect(editionLanguageOf('Enchantra (Édition Française): Wicked Games Tome 2', undefined)).toBe(
      'fr',
    )
    expect(
      editionLanguageOf(
        'Zodiac Academy 3: Le Jugement (Zodiac Academy (Édition Française))',
        undefined,
      ),
    ).toBe('fr')
    expect(
      editionLanguageOf('Iron Flame - Version française: The Empyrean Tome 2', undefined),
    ).toBe('fr')
  })

  // The title of 44 of the 50 titles probed said nothing; their sort key did.
  test('falls back on the language the sort key ends on', () => {
    expect(editionLanguageOf('Phantasma: Wicked Games Tome 1', 'phantasma french edition')).toBe(
      'fr',
    )
    expect(editionLanguageOf('La femme de ménage', 'femme de ménage french edition, la')).toBe('fr')
  })

  test('takes no language from an edition that names none', () => {
    expect(editionLanguageOf('Captive - Tome 1 (édition reliée)', undefined)).toBeUndefined()
    expect(editionLanguageOf('1984', '1984')).toBeUndefined()
    expect(editionLanguageOf('Le Nom du vent', 'nom du vent klingon edition, le')).toBeUndefined()
  })

  // A store names the language of an edition foreign to it only: one it does
  // not name is in its own.
  test('takes the language of the store for an edition that names none', () => {
    expect(editionLanguageOf('1984', '1984', 'en')).toBe('en')
    expect(editionLanguageOf('Phantasma', 'phantasma french edition', 'en')).toBe('fr')
  })
})

describe('storeLanguageOf', () => {
  test('is the language each store sells in', () => {
    expect(storeLanguageOf('fr')).toBe('fr')
    expect(storeLanguageOf('de')).toBe('de')
    expect(storeLanguageOf('co.jp')).toBe('ja')
    expect(storeLanguageOf('com')).toBe('en')
    expect(storeLanguageOf('co.uk')).toBe('en')
  })
})

describe('carriesVolume', () => {
  test('finds the number however the publisher wrote it', () => {
    expect(carriesVolume("Goldfinch: La saga d'Auren - T06", 6)).toBe(true)
    expect(carriesVolume('King of Scars, Tome 02: Le règne des loups', 2)).toBe(true)
    expect(carriesVolume('Boys of Tommen #5 : Taming 7', 5)).toBe(true)
    expect(carriesVolume("Un Palais d'épines et de roses T3.5: Un Palais de glace", 3.5)).toBe(true)
  })

  test('finds no number inside another', () => {
    expect(carriesVolume("Un Palais d'épines et de roses T3.5: Un Palais de glace", 3)).toBe(false)
    expect(carriesVolume('1984', 1)).toBe(false)
    expect(carriesVolume('La femme de ménage voit tout', 2)).toBe(false)
  })
})

describe('readTitleFrom', () => {
  const READ_AT = new Date('2026-10-02T09:00:00.000Z')

  test('keeps the title, the saga and a number the Amazon title carries', () => {
    const item = aTitle({ title: 'Iron Flame - Version française: The Empyrean Tome 2' })

    expect(
      readTitleFrom(
        item,
        { title: ' Iron Flame ', seriesName: 'The Empyrean', volumeNumber: 2 },
        READ_AT,
      ),
    ).toEqual({
      asin: KindleAsin('B0TESTAAA1'),
      amazonTitle: 'Iron Flame - Version française: The Empyrean Tome 2',
      title: BookTitle('Iron Flame'),
      seriesName: 'The Empyrean',
      volume: 2,
      format: 'book',
      readAt: READ_AT,
    })
  })

  // Three volumes of one saga came back numbered wrong on the first library.
  test('drops a number the model worked out on its own', () => {
    const item = aTitle({ title: 'La femme de ménage voit tout' })
    const read = readTitleFrom(
      item,
      { title: 'La femme de ménage voit tout', seriesName: 'La femme de ménage', volumeNumber: 2 },
      READ_AT,
    )

    expect(read?.seriesName).toBe('La femme de ménage')
    expect(read?.volume).toBeUndefined()
  })

  test('reads nothing from an answer with no title', () => {
    expect(readTitleFrom(aTitle(), { title: '  ', seriesName: null }, READ_AT)).toBeUndefined()
  })
})

describe('the format of a Kindle title', () => {
  const READ_AT = new Date('2026-09-14T10:00:00.000Z')
  const read = (format: 'book' | 'manga' | undefined, amazonTitle = aTitle().title) =>
    new Map([
      [aTitle().asin, { asin: aTitle().asin, amazonTitle, title: 'Dune', format, readAt: READ_AT }],
    ]) as never

  test('is kept as the model read it, a book when it names no drawn one', () => {
    expect(readTitleFrom(aTitle(), { title: 'A', format: 'manga' }, READ_AT)?.format).toBe('manga')
    expect(readTitleFrom(aTitle(), { title: 'A', format: 'poem' }, READ_AT)?.format).toBe('book')
    expect(readTitleFrom(aTitle(), { title: 'A' }, READ_AT)?.format).toBe('book')
  })

  test('files a new import as drawn, unless the reading is of another title', () => {
    const importable = importableFrom(aTitle(), new Map(), read('manga'))
    expect(importable && bookFrom(importable).format).toBe('manga')
    const stale = importableFrom(aTitle(), new Map(), read('manga', 'Un autre titre'))
    expect(stale && bookFrom(stale).format).toBe('book')
  })

  test('moves a book filed as prose, and nothing else', () => {
    const asin = aTitle().asin as never
    const prose = aBook({ kindleAsin: asin, format: 'book' })
    expect(drawnBooksOf([prose], read('manga'))).toEqual([{ bookId: prose.id, format: 'manga' }])
    expect(drawnBooksOf([prose], read('book'))).toEqual([])
    expect(drawnBooksOf([aBook({ kindleAsin: asin, format: 'comic' })], read('manga'))).toEqual([])
  })
})

describe('splitOf', () => {
  const read = {
    asin: KindleAsin('B0TESTAAA1'),
    amazonTitle: 'Phantasma: Wicked Games Tome 1',
    title: BookTitle('Phantasma'),
    seriesName: 'Wicked Games',
    volume: 1,
    readAt: new Date(),
  }

  test("takes the model's reading of this very title", () => {
    expect(
      splitOf(aTitle({ title: 'Phantasma: Wicked Games Tome 1' }), new Map([[read.asin, read]])),
    ).toEqual({ title: 'Phantasma', series: { name: 'Wicked Games', volume: 1 } })
  })

  test('reads a renamed title by its patterns again', () => {
    expect(
      splitOf(aTitle({ title: 'Wicked Games (Tome 1) - Phantasma' }), new Map([[read.asin, read]])),
    ).toEqual({ title: 'Phantasma', series: { name: 'Wicked Games', volume: 1 } })
    expect(splitOf(aTitle({ title: 'Phantasma' }), new Map([[read.asin, read]]))).toEqual({
      title: 'Phantasma',
    })
  })
})

describe('importableFrom', () => {
  test('maps a bought title onto the book it would be', () => {
    const importable = importableFrom(aTitle({ title: 'Powerless (Tome 3) - Fearless' }), new Map())

    expect(importable).toMatchObject({
      asin: 'B0TESTAAA1',
      title: 'Fearless',
      authors: ['Patrick Rothfuss'],
      coverUrl: 'https://m.media-amazon.com/images/I/91cover.jpg',
      series: {
        saga: 'powerless--patrick-rothfuss',
        name: 'Powerless',
        volume: 3,
        kind: 'main',
      },
      status: 'to-read',
      alreadyInLibrary: false,
    })
    expect(importable?.addedAt).toEqual(new Date('2026-03-01T10:00:00.000Z'))
    expect(importable?.finishedAt).toBeUndefined()
  })

  // Amazon says a book was read, never when.
  test('dates a read title finished on the day it was acquired', () => {
    const importable = importableFrom(aTitle({ readStatus: 'READ' }), new Map())

    expect(importable?.status).toBe('read')
    expect(importable?.finishedAt).toEqual(new Date('2026-03-01T10:00:00.000Z'))
  })

  test('marks a title already on the shelf, whatever the edition', () => {
    const owned: Shelf = new Map([[shelfKeyOf('Le Nom du vent', 'Patrick Rothfuss'), [{}]]])

    expect(importableFrom(aTitle(), owned)?.alreadyInLibrary).toBe(true)
  })

  test('keeps no saga without an author to key it on', () => {
    const importable = importableFrom(aTitle({ title: 'Dune - Livre 2', authors: [] }), new Map())

    expect(importable?.series).toBeUndefined()
  })

  test('carries the language of the edition', () => {
    const importable = importableFrom(
      aTitle({ title: 'Fearless', sortableTitle: 'fearless french edition' }),
      new Map(),
    )

    expect(importable?.language).toBe('fr')
  })

  test('offers nothing for a dictionary, a sample, or a bad identifier', () => {
    expect(importableFrom(aTitle({ originType: 'KindleDictionary' }), new Map())).toBeUndefined()
    expect(importableFrom(aTitle({ category: 'KindleEBookSample' }), new Map())).toBeUndefined()
    expect(importableFrom(aTitle({ asin: 'nope' }), new Map())).toBeUndefined()
  })
})

describe('bookFrom', () => {
  test('catalogues a book held on a screen, carrying its Kindle title and cover', () => {
    const importable = importableFrom(
      aTitle({ readStatus: 'READ', sortableTitle: 'nom du vent french edition, le' }),
      new Map(),
    )
    if (!importable) throw new Error('expected an importable book')

    expect(bookFrom(importable)).toMatchObject({
      title: 'Le Nom du vent',
      format: 'book',
      media: ['digital'],
      status: 'read',
      kindleAsin: 'B0TESTAAA1',
      language: 'fr',
      kindleCoverUrl: 'https://m.media-amazon.com/images/I/91cover.jpg',
      // Amazon's list names no ISBN: the catalogue pass looks the edition up.
      awaitingCatalogue: true,
    })
    expect(bookFrom(importable).publishedCoverUrl).toBeUndefined()
  })
})

describe('kindleLinksFor', () => {
  test('links an ebook catalogued before the link, by shelf key, with its cover', () => {
    const links = kindleLinksFor([aBook()], [aTitle()])

    expect(links).toEqual([
      {
        bookId: BookId('book-1'),
        kindleAsin: KindleAsin('B0TESTAAA1'),
        coverUrl: CoverUrl('https://m.media-amazon.com/images/I/91cover.jpg'),
      },
    ])
  })

  // Paper or screen, it is one book: the paperback found on the Kindle is
  // held both ways from then on.
  test('links a paperback, and any drawn format, the reader also holds on the Kindle', () => {
    expect(kindleLinksFor([aBook({ media: ['print'] })], [aTitle()])).toHaveLength(1)
    expect(kindleLinksFor([aBook({ format: 'manga', media: ['print'] })], [aTitle()])).toHaveLength(
      1,
    )
  })

  test('never links another edition: another volume, another language', () => {
    const tome = (volume: number) =>
      aBook({
        title: BookTitle('Fearless'),
        series: {
          id: seriesIdOf(SagaKey('powerless--lauren-roberts')),
          saga: SagaKey('powerless--lauren-roberts'),
          name: SeriesName('Powerless'),
          volume: VolumeNumber(volume),
          kind: 'main',
        },
      })
    const fearless = aTitle({ title: 'Powerless (Tome 3) - Fearless' })
    expect(kindleLinksFor([tome(2)], [fearless])).toEqual([])
    expect(kindleLinksFor([tome(3)], [fearless])).toHaveLength(1)
    expect(
      kindleLinksFor(
        [aBook({ language: 'en' })],
        [aTitle({ sortableTitle: 'nom du vent french edition, le' })],
      ),
    ).toEqual([])
  })

  test('matches on the title the saga was read out of', () => {
    const links = kindleLinksFor(
      [aBook({ title: BookTitle('Fearless') })],
      [aTitle({ title: 'Powerless (Tome 3) - Fearless' })],
    )

    expect(links).toHaveLength(1)
  })

  // A recording of the same story is another object, and Audible's.
  test('never links a recording, or a book already linked', () => {
    expect(kindleLinksFor([aBook({ format: 'audiobook', media: [] })], [aTitle()])).toEqual([])
    expect(kindleLinksFor([aBook({ kindleAsin: KindleAsin('B0OTHERAAA') })], [aTitle()])).toEqual(
      [],
    )
  })

  test('gives an ASIN to one book only', () => {
    const links = kindleLinksFor(
      [aBook({ id: BookId('first') }), aBook({ id: BookId('second') })],
      [aTitle()],
    )

    expect(links.map((link) => link.bookId)).toEqual([BookId('first')])
  })

  test('ignores titles that are no book', () => {
    expect(kindleLinksFor([aBook()], [aTitle({ originType: 'KindleDictionary' })])).toEqual([])
  })
})

describe('titlesWorthMatching', () => {
  const LAST_PASS = new Date('2026-10-03T02:30:00.000Z')
  const before = new Date('2026-09-01T10:00:00.000Z')
  const after = new Date('2026-10-03T10:00:00.000Z')
  const old = aTitle({ asin: 'B0OLDAAAA1' })
  const bought = aTitle({ asin: 'B0NEWAAAA1', title: 'La Peur du sage' })
  const asins = (titles: KindleTitle[]) => titles.map((title) => title.asin)

  // Compared on an earlier night, unmatched then, unchanged since.
  test('leaves out the old titles when no book was written since the last pass', () => {
    const unchanged = aBook({ media: ['print'], addedAt: before, updatedAt: before })
    expect(asins(titlesWorthMatching([unchanged], [old, bought], [bought], LAST_PASS))).toEqual([
      'B0NEWAAAA1',
    ])
  })

  test('matches a book written since against every title of its author', () => {
    const scanned = aBook({ media: ['print'], addedAt: after, updatedAt: after })
    const other = aTitle({ asin: 'B0OTHERAA1', authors: ['Frank Herbert'] })
    expect(asins(titlesWorthMatching([scanned], [old, other], [], LAST_PASS))).toEqual([
      'B0OLDAAAA1',
    ])
  })

  // A pass before paperbacks were linked compared ebooks only.
  test('looks at every title on the first pass since paperbacks are linked', () => {
    const paperback = aBook({ media: ['print'], addedAt: before, updatedAt: before })
    const earlier = new Date('2026-10-02T02:30:00.000Z')
    expect(asins(titlesWorthMatching([paperback], [old, bought], [bought], earlier))).toEqual([
      'B0OLDAAAA1',
      'B0NEWAAAA1',
    ])
  })

  test('looks at every title not yet linked on a first pass', () => {
    const linked = aBook({ id: BookId('linked'), kindleAsin: KindleAsin('B0OLDAAAA1') })
    const unlinked = aBook({ media: ['print'], addedAt: before })
    expect(
      asins(titlesWorthMatching([linked, unlinked], [old, bought], [bought], undefined)),
    ).toEqual(['B0NEWAAAA1'])
  })
})

describe('readingChangesFor', () => {
  const linked = (status: ReadingStatus, id = 'book-1') =>
    aBook({ id: BookId(id), status, kindleAsin: KindleAsin('B0TESTAAA1') })
  const read = [aTitle({ readStatus: 'READ' })]

  test('moves a book Amazon newly reports read', () => {
    expect(readingChangesFor([linked('reading')], read, [])).toEqual([BookId('book-1')])
    expect(readingChangesFor([linked('dropped')], read, [])).toEqual([BookId('book-1')])
  })

  // READ never goes away on Amazon: a reader starting the book again must not
  // be put back on "read" every night.
  test('moves nothing Amazon already reported read at the last pass', () => {
    expect(readingChangesFor([linked('reading')], read, [KindleAsin('B0TESTAAA1')])).toEqual([])
  })

  test('never moves a book back, nor one already read', () => {
    expect(readingChangesFor([linked('read')], read, [])).toEqual([])
    expect(readingChangesFor([linked('read')], [aTitle()], [KindleAsin('B0TESTAAA1')])).toEqual([])
  })

  test('on a first pass, leaves a book the reader dropped where it is', () => {
    expect(readingChangesFor([linked('dropped')], read, undefined)).toEqual([])
    expect(readingChangesFor([linked('to-read')], read, undefined)).toEqual([BookId('book-1')])
  })

  test('touches no book without a Kindle title', () => {
    expect(readingChangesFor([aBook({ status: 'reading' })], read, [])).toEqual([])
  })
})

describe('positionsToWatch', () => {
  const books = (['to-read', 'reading', 'read', 'dropped'] as ReadingStatus[]).map(
    (status, index) =>
      aBook({ id: BookId(`book-${index}`), status, kindleAsin: KindleAsin(`B0TESTAAA${index}`) }),
  )
  const titles = books.map((book) => aTitle({ asin: book.kindleAsin }))
  const watched = (pile?: boolean) =>
    positionsToWatch(books, titles, pile).map((book) => book.status)

  test('watches only the books under way on a nightly pass', () => {
    expect(watched()).toEqual(['reading'])
  })

  test('watches the pile too on a pass the reader asked for', () => {
    expect(watched(true)).toEqual(['to-read', 'reading'])
  })

  test('leaves a title Amazon reports read', () => {
    const read = titles.map((title) => ({ ...title, readStatus: 'READ' as const }))
    expect(positionsToWatch(books, read, true)).toEqual([])
  })
})

describe('readAsinsOf', () => {
  test('lists the titles reported read', () => {
    expect(readAsinsOf([aTitle({ readStatus: 'READ' }), aTitle({ asin: 'B0TESTBBB2' })])).toEqual([
      KindleAsin('B0TESTAAA1'),
    ])
  })
})

describe('acquiredSince', () => {
  const cutoff = new Date('2026-06-01T00:00:00.000Z')

  test('keeps only what was acquired after the cutoff', () => {
    const titles = [
      aTitle({ asin: 'B0OLDAAAA1', acquiredAt: new Date('2026-05-01') }),
      aTitle({ asin: 'B0NEWAAAA1', acquiredAt: new Date('2026-07-01') }),
      aTitle({ asin: 'B0NODATEA1', acquiredAt: undefined }),
    ]

    expect(acquiredSince(titles, cutoff).map((title) => title.asin)).toEqual(['B0NEWAAAA1'])
    expect(acquiredSince(titles, undefined)).toHaveLength(3)
  })
})

describe('readersDueForSync', () => {
  const connection = (userId: string, account?: Partial<KindleConnection['account']>) =>
    ({
      userId: UserId(userId),
      account: account && {
        marketplace: 'fr',
        credentials: 'sealed',
        connectedAt: new Date(),
        ...account,
      },
    }) as KindleConnection

  test('the least recently synced first, without those who turned it off', () => {
    const readers = readersDueForSync([
      connection('recent', { lastImportedAt: new Date('2026-09-30') }),
      connection('off', { autoSync: false }),
      connection('pending'),
      connection('never', {}),
      connection('older', { lastImportedAt: new Date('2026-09-01') }),
    ])

    expect(readers).toEqual([UserId('never'), UserId('older'), UserId('recent')])
  })
})
