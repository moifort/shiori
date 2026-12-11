import { describe, expect, test } from 'bun:test'
import {
  alertIsDue,
  alertMayStillBeDue,
  alertOf,
  audibleTitlesOf,
  availableSinceOf,
  awaitableFormatsOf,
  dueWatchesOf,
  editionWatchKeyOf,
  foundAtOf,
  inShelfOrder,
  isConfirmed,
  isHeld,
  isOutUnconfirmed,
  lookupDeferredUntilOf,
  passStateUnchanged,
  releaseShownOf,
  seenAtOf,
  stateOf,
  storeUrlOf,
  wishableFormatsOf,
  wishableFormatsOfBook,
} from '~/domain/awaited-edition/business-rules'
import { editionPrompt } from '~/domain/awaited-edition/prompts'
import type {
  AwaitedEdition,
  AwaitedEditionView,
  EditionPassState,
  EditionWatch,
  FoundEdition,
} from '~/domain/awaited-edition/types'
import type { Book } from '~/domain/book/types'
import { describedFromOf, releaseViewOf } from '~/domain/release/business-rules'
import type { ReleaseDate } from '~/domain/series/types'
import type { BookTitle, UserId } from '~/domain/shared/types'

const today = '2026-09-28'
const found = (fields: Partial<FoundEdition> = {}) =>
  ({ title: 'Vent et vérité', ...fields }) as FoundEdition

const awaited = (fields: Partial<AwaitedEdition> = {}): AwaitedEdition =>
  ({
    id: 'reader--wind-and-truth--brandon-sanderson--audiobook--fr',
    userId: 'reader' as UserId,
    format: 'audiobook',
    language: 'fr',
    source: {
      bookId: 'b1',
      ownerId: 'reader',
      title: 'Wind and Truth',
      authors: ['Brandon Sanderson'],
      language: 'en',
    },
    watchKey: 'wind-and-truth--brandon-sanderson--audiobook--fr',
    awaitedAt: new Date('2026-09-01'),
    ...fields,
  }) as AwaitedEdition

const view = (fields: Partial<AwaitedEditionView> = {}): AwaitedEditionView => ({
  ...awaited(),
  state: 'unannounced',
  watched: true,
  ...fields,
})

describe('awaitableFormatsOf', () => {
  test('offers a book in another language translated and recorded', () => {
    expect(awaitableFormatsOf({ language: 'en', format: 'book' }, 'fr')).toEqual([
      'book',
      'audiobook',
    ])
    expect(awaitableFormatsOf({ language: 'en', format: 'audiobook' }, 'fr')).toEqual([
      'book',
      'audiobook',
    ])
  })

  test('offers a printed book in the app’s language recorded, and a recording in it nothing', () => {
    expect(awaitableFormatsOf({ language: 'fr', format: 'book' }, 'fr')).toEqual(['audiobook'])
    expect(awaitableFormatsOf({ language: 'fr', format: 'audiobook' }, 'fr')).toEqual([])
  })

  test('takes a book that names no language to be in the app’s', () => {
    expect(awaitableFormatsOf({ format: 'book' }, 'fr')).toEqual(['audiobook'])
  })
})

describe('editionWatchKeyOf', () => {
  test('folds the title and first author, then the format and language', () => {
    expect(
      editionWatchKeyOf(
        { title: 'The Wind and Truth' as never, authors: ['Brandon Sanderson' as never] },
        'audiobook',
        'fr',
      ),
    ).toBe('wind-and-truth--brandon-sanderson--audiobook--fr')
  })
})

describe('stateOf', () => {
  test('is unannounced until something is found', () => {
    expect(stateOf(undefined, 'book', today)).toBe('unannounced')
  })

  test('is announced for an edition with no date or a date to come', () => {
    expect(stateOf(found(), 'book', today)).toBe('announced')
    expect(stateOf(found({ date: '2027-03' as ReleaseDate }), 'book', today)).toBe('announced')
    expect(stateOf(found({ date: '2026-09' as ReleaseDate }), 'book', today)).toBe('announced')
  })

  test('is available for a printed edition past its date', () => {
    expect(stateOf(found({ date: '2026-09-28' as ReleaseDate }), 'book', today)).toBe('available')
    expect(stateOf(found({ date: '2026-08' as ReleaseDate }), 'book', today)).toBe('available')
  })

  test('is available for a recording past its date, confirmed by Audible or not', () => {
    const out = { date: '2026-09-01' as ReleaseDate }
    expect(stateOf(found(out), 'audiobook', today)).toBe('available')
    expect(stateOf(found({ ...out, asin: 'B0DM67WR2V' as never }), 'audiobook', today)).toBe(
      'available',
    )
    expect(isConfirmed(found(out), 'audiobook')).toBe(false)
    expect(isConfirmed(found({ ...out, asin: 'B0DM67WR2V' as never }), 'audiobook')).toBe(true)
    expect(isConfirmed(found(out), 'book')).toBe(true)
  })
})

describe('isHeld', () => {
  const book = (fields: Partial<Book>) =>
    ({ format: 'audiobook', language: 'fr', title: 'Autre', authors: ['X'], ...fields }) as Book

  test('holds the recording found, by its ASIN', () => {
    const edition = found({ asin: 'B0DM67WR2V' as never })
    expect(isHeld(awaited(), edition, [book({ audibleAsin: 'B0DM67WR2V' as never })])).toBe(true)
  })

  test('holds a book of its format and language bearing its title and author', () => {
    const books = [
      book({ title: 'Vent et vérité' as never, authors: ['Brandon Sanderson' as never] }),
    ]
    expect(isHeld(awaited(), found(), books)).toBe(true)
  })

  test('does not hold it in another format, or before anything is found', () => {
    const books = [
      book({
        format: 'book',
        title: 'Vent et vérité' as never,
        authors: ['Brandon Sanderson' as never],
      }),
    ]
    expect(isHeld(awaited(), found(), books)).toBe(false)
    expect(isHeld(awaited(), undefined, books)).toBe(false)
  })
})

describe('dueWatchesOf', () => {
  const now = new Date('2026-09-28T08:00:00Z')
  const watch = (fields: Partial<EditionWatch>): EditionWatch =>
    ({ key: awaited().watchKey, format: 'audiobook', checkedAt: now, ...fields }) as EditionWatch

  test('looks each watch up once, the ones never looked up first', () => {
    const other = awaited({ id: 'o' as never, watchKey: 'other' })
    const watches = new Map([[awaited().watchKey, watch({ checkedAt: new Date('2026-09-01') })]])
    expect(
      dueWatchesOf([awaited(), awaited({ userId: 'b' as UserId }), other], watches, now, today).map(
        (edition) => edition.watchKey,
      ),
    ).toEqual(['other', awaited().watchKey])
  })

  test('leaves a watch less than two weeks old, and one found out', () => {
    const fresh = new Map([[awaited().watchKey, watch({})]])
    expect(dueWatchesOf([awaited()], fresh, now, today)).toEqual([])
    const out = new Map([
      [
        awaited().watchKey,
        watch({
          checkedAt: new Date('2026-09-01'),
          found: found({ date: '2026-09-01' as ReleaseDate, asin: 'B0DM67WR2V' as never }),
        }),
      ],
    ])
    expect(dueWatchesOf([awaited()], out, now, today)).toEqual([])
  })

  test('keeps looking up a recording out that Audible never confirmed', () => {
    const unconfirmed = new Map([
      [
        awaited().watchKey,
        watch({
          checkedAt: new Date('2026-09-01'),
          found: found({ date: '2026-09-01' as ReleaseDate }),
        }),
      ],
    ])
    expect(dueWatchesOf([awaited()], unconfirmed, now, today)).toHaveLength(1)
  })

  test('puts off the first search of an edition awaited with the allowance spent', () => {
    const waiting = awaited({ lookupDeferredUntil: new Date('2026-10-01T00:00:00Z') })
    expect(dueWatchesOf([waiting], new Map(), now, today)).toEqual([])
    expect(dueWatchesOf([waiting], new Map(), new Date('2026-10-01T00:00:00Z'), today)).toEqual([
      waiting,
    ])
  })

  test('looks it up as soon as another reader awaits the same edition', () => {
    const waiting = awaited({ lookupDeferredUntil: new Date('2026-10-01T00:00:00Z') })
    const paying = awaited({ userId: 'b' as UserId })
    expect(dueWatchesOf([waiting, paying], new Map(), now, today)).toEqual([paying])
  })
})

describe('lookupDeferredUntilOf', () => {
  test('is the 1st of next month, when the allowance renews', () => {
    expect(lookupDeferredUntilOf(new Date('2026-12-08T20:00:00Z'))).toEqual(
      new Date('2027-01-01T00:00:00Z'),
    )
  })
})

describe('releaseShownOf', () => {
  const drawn = (state: AwaitedEditionView['state']) =>
    releaseViewOf(
      releaseShownOf(view({ state, ...(state === 'unannounced' ? {} : { found: found() }) })),
      undefined,
      'fr',
      new Date(),
    )

  test('draws a recording awaited in French in French, while the English original stands in', () => {
    const shown = releaseShownOf(view())
    expect(shown.seed.language).toBe('en' as never)
    expect(shown.seed.title).toBe('Wind and Truth' as never)
    expect(drawn('unannounced').language).toBe('fr' as never)
    expect(drawn('unannounced').originalLanguage).toBe('en' as never)
  })

  test('draws it in the language awaited at every state', () => {
    expect(drawn('announced').language).toBe('fr' as never)
    expect(drawn('available').language).toBe('fr' as never)
  })

  test('keeps its source book’s genre until a description gives one', () => {
    const base = view()
    const sourced = view({ source: { ...base.source, genre: 'fantasy' as never } })
    const shown = releaseShownOf(sourced)
    expect(releaseViewOf(shown, undefined, 'fr', new Date()).genre).toBe('fantasy' as never)
    const described = {
      descriptions: {
        fr: {
          description: { book: { genre: 'science-fiction' }, narrators: [] },
          describedAt: new Date(),
          describedFrom: describedFromOf(shown.seed),
        },
      },
    } as never
    expect(releaseViewOf(shown, described, 'fr', new Date()).genre).toBe('science-fiction' as never)
  })
})

describe('alerts', () => {
  const out = (date: string) =>
    view({
      state: 'available',
      found: found({ date: date as ReleaseDate, asin: 'B0DM67WR2V' as never }),
    })

  test('are due for an edition out in the last three weeks, never sent', () => {
    expect(alertIsDue(out('2026-09-28'), today)).toBe(true)
    expect(alertIsDue(out('2026-09-01'), today)).toBe(false)
    expect(alertIsDue({ ...out('2026-09-28'), notifiedAt: new Date() }, today)).toBe(false)
    expect(alertIsDue(view({ state: 'announced' }), today)).toBe(false)
  })

  test('are never sent for a recording Audible did not confirm', () => {
    const unconfirmed = view({
      state: 'available',
      found: found({ date: '2026-09-28' as ReleaseDate }),
    })
    expect(alertIsDue(unconfirmed, today)).toBe(false)
  })

  test('may still be due for a recording out but unconfirmed, while its grace lasts', () => {
    const unconfirmed = (date: string) =>
      view({ state: 'available', found: found({ date: date as ReleaseDate }) })
    expect(alertMayStillBeDue(unconfirmed('2026-09-28'), today)).toBe(true)
    expect(alertMayStillBeDue(unconfirmed('2026-09-07'), today)).toBe(true)
    expect(alertMayStillBeDue(unconfirmed('2026-09-06'), today)).toBe(false)
    expect(alertMayStillBeDue(unconfirmed('2026-09'), today)).toBe(false)
    expect(
      alertMayStillBeDue({ ...unconfirmed('2026-09-28'), notifiedAt: new Date() }, today),
    ).toBe(false)
  })

  test('can no longer become due once confirmed, or for print', () => {
    expect(alertMayStillBeDue(out('2026-09-28'), today)).toBe(false)
    expect(alertMayStillBeDue(out('2026-09-01'), today)).toBe(false)
    const printed = view({
      format: 'book',
      state: 'available',
      found: found({ date: '2026-09-28' as ReleaseDate }),
    })
    expect(alertMayStillBeDue(printed, today)).toBe(false)
    expect(alertMayStillBeDue(view({ state: 'announced' }), today)).toBe(false)
  })

  test('name the edition in the reader’s language', () => {
    expect(alertOf(out('2026-09-28'), 'fr')).toEqual({
      title: 'Sorti en audio',
      body: '« Vent et vérité » de Brandon Sanderson est sorti en livre audio.',
    })
    expect(alertOf({ ...out('2026-09-28'), format: 'book' }, 'en')).toEqual({
      title: 'Out in English',
      body: '"Vent et vérité" by Brandon Sanderson is out.',
    })
  })
})

describe('inShelfOrder', () => {
  test('draws the editions out first, then the announced soonest first, then the rest', () => {
    const at = (day: string) => new Date(day)
    const views = [
      view({ id: 'late' as never, awaitedAt: at('2026-09-01') }),
      view({ id: 'undated' as never, state: 'announced', found: found() }),
      view({
        id: 'march' as never,
        state: 'announced',
        found: found({ date: '2027-03' as ReleaseDate }),
      }),
      view({ id: 'recent' as never, awaitedAt: at('2026-09-20') }),
      view({
        id: 'out' as never,
        state: 'available',
        found: found({ date: '2026-09-02' as ReleaseDate }),
      }),
      view({
        id: 'january' as never,
        state: 'announced',
        found: found({ date: '2027-01-10' as ReleaseDate }),
      }),
    ]
    expect(inShelfOrder(views).map((edition) => edition.id)).toEqual([
      'out',
      'january',
      'march',
      'undated',
      'recent',
      'late',
    ] as never[])
  })
})

describe('inShelfOrder, for the strip', () => {
  test('draws an edition awaited in the last two days first, whatever it stands at', () => {
    const now = new Date('2026-10-08T20:00:00Z')
    const views = [
      view({ id: 'out' as never, state: 'available', awaitedAt: new Date('2026-09-01') }),
      view({
        id: 'just' as never,
        state: 'unannounced',
        awaitedAt: new Date('2026-10-08T19:00:00Z'),
      }),
      view({ id: 'yesterday' as never, awaitedAt: new Date('2026-10-07T21:00:00Z') }),
      view({ id: 'old' as never, awaitedAt: new Date('2026-10-05') }),
    ]
    expect(inShelfOrder(views, now).map((edition) => edition.id)).toEqual([
      'just',
      'yesterday',
      'out',
      'old',
    ] as never[])
    expect(inShelfOrder(views).map((edition) => edition.id)[0]).toBe('out' as never)
  })
})

describe('storeUrlOf', () => {
  test('points a recording to its page on the language’s Audible store', () => {
    expect(storeUrlOf('audiobook', 'fr', { asin: 'B0DM67WR2V' as never })).toBe(
      'https://www.audible.fr/pd/B0DM67WR2V',
    )
    expect(storeUrlOf('audiobook', 'fr', { title: 'Vent et vérité' }, 'Brandon Sanderson')).toBe(
      'https://www.audible.fr/search?keywords=Vent%20et%20v%C3%A9rit%C3%A9%20Brandon%20Sanderson',
    )
  })

  test('points a printed edition to Amazon by the ISBN-10 it is filed under', () => {
    expect(storeUrlOf('book', 'fr', { isbn13: '9782226488176' as never })).toBe(
      'https://www.amazon.fr/dp/2226488170',
    )
  })

  test('searches a printed edition with no ISBN yet by its title and author among books', () => {
    expect(storeUrlOf('book', 'fr', { title: 'Vent et vérité' }, 'Brandon Sanderson')).toBe(
      'https://www.amazon.fr/s?k=Vent+et+v%C3%A9rit%C3%A9+Brandon+Sanderson&i=stripbooks',
    )
    expect(storeUrlOf('book', 'fr', {})).toBeUndefined()
  })
})

describe('passStateUnchanged', () => {
  const rebuiltAt = new Date('2026-11-21T00:15:00Z')
  const dueFrom = new Date('2026-12-01T00:00:00Z')
  const state = (entries: EditionPassState['entries'], at = rebuiltAt): EditionPassState => ({
    entries,
    savedAt: new Date('2026-11-21T10:15:00Z'),
    rebuiltAt: at,
  })
  const entries = [{ key: 'a', dueFrom }, { key: 'b', done: true }, { key: 'c' }]

  test('a pass with no state before it is always saved', () => {
    expect(passStateUnchanged(undefined, state(entries))).toBe(false)
  })

  test('the same entries, in another order and saved later, are unchanged', () => {
    const after = { ...state([...entries].reverse()), savedAt: new Date() }
    expect(passStateUnchanged(state(entries), after)).toBe(true)
  })

  test('a key looked up, its date moved, changes it', () => {
    const later = new Date(dueFrom.getTime() + 86_400_000)
    expect(
      passStateUnchanged(
        state(entries),
        state([{ key: 'a', dueFrom: later }, ...entries.slice(1)]),
      ),
    ).toBe(false)
  })

  test('a key found available changes it', () => {
    expect(
      passStateUnchanged(state(entries), state([{ key: 'a', done: true }, ...entries.slice(1)])),
    ).toBe(false)
  })

  test('a key newly awaited, or awaited by nobody now, changes it', () => {
    expect(passStateUnchanged(state(entries), state([...entries, { key: 'd' }]))).toBe(false)
    expect(passStateUnchanged(state(entries), state(entries.slice(1)))).toBe(false)
  })

  test('a rebuilt state is always saved', () => {
    expect(passStateUnchanged(state(entries), state(entries, new Date()))).toBe(false)
  })
})

describe('foundAtOf', () => {
  const before = new Date('2026-11-01T10:00:00Z')
  const now = new Date('2026-12-06T10:00:00Z')

  test('a first find is new', () => {
    expect(foundAtOf(undefined, found({ date: '2027-02' as ReleaseDate }), now)).toEqual(now)
  })

  test('a date given or moved is new', () => {
    const previous = { found: found({ date: '2027-02' as ReleaseDate }), foundAt: before }
    expect(foundAtOf(previous, found({ date: '2027-02-12' as ReleaseDate }), now)).toEqual(now)
  })

  test('the same find keeps the moment of the one before', () => {
    const previous = { found: found({ date: '2027-02' as ReleaseDate }), foundAt: before }
    expect(foundAtOf(previous, found({ date: '2027-02' as ReleaseDate }), now)).toEqual(before)
  })

  test('nothing found is nothing new', () => {
    expect(foundAtOf(undefined, undefined, now)).toBeUndefined()
  })
})

describe('seenAtOf', () => {
  const foundAt = new Date('2026-10-01T10:00:00Z')

  test('an edition out is seen on its day of release when that is later', () => {
    const seen = seenAtOf(found({ date: '2026-12-04' as ReleaseDate }), foundAt, 'available')
    expect(seen).toEqual(new Date('2026-12-04T00:00:00Z'))
  })

  test('an edition announced is seen when it was found', () => {
    expect(seenAtOf(found({ date: '2027-02-12' as ReleaseDate }), foundAt, 'announced')).toEqual(
      foundAt,
    )
  })

  test('a release dated to the month keeps the moment it was found', () => {
    expect(seenAtOf(found({ date: '2026-10' as ReleaseDate }), foundAt, 'available')).toEqual(
      foundAt,
    )
  })

  test('nothing found was never seen', () => {
    expect(seenAtOf(undefined, foundAt, 'unannounced')).toBeUndefined()
  })
})

describe('availableSinceOf', () => {
  const awaitedAt = new Date('2026-10-08T19:44:00Z')

  test('an edition already out when awaited is available from that day', () => {
    const released = new Date('2021-02-25T00:00:00Z')
    expect(availableSinceOf('available', { awaitedAt }, released)).toEqual(awaitedAt)
  })

  test('an edition out while awaited is available from its release', () => {
    const released = new Date('2026-12-04T00:00:00Z')
    expect(availableSinceOf('available', { awaitedAt }, released)).toEqual(released)
  })

  test('an edition found out later is available from the alert that told the reader', () => {
    const notifiedAt = new Date('2026-10-23T07:00:00Z')
    const released = new Date('2021-02-25T00:00:00Z')
    expect(availableSinceOf('available', { awaitedAt, notifiedAt }, released)).toEqual(notifiedAt)
  })

  test('an edition not out has no such day', () => {
    const seen = new Date('2026-11-01T00:00:00Z')
    expect(availableSinceOf('announced', { awaitedAt }, seen)).toBeUndefined()
    expect(availableSinceOf('unannounced', { awaitedAt }, undefined)).toBeUndefined()
  })
})

describe('a recording sought on Audible by its title', () => {
  const title = (value: string) => value as BookTitle
  const english = {
    title: title('Klara and the Sun'),
    originalLanguage: 'en' as const,
    language: 'fr' as const,
  }

  test('is sought as the web found it, then as its translation is published', () => {
    expect(
      audibleTitlesOf(
        english,
        { title: title('Klara et le Soleil') },
        { title: title('Klara et le soleil') },
      ),
    ).toEqual([title('Klara et le Soleil')])
    expect(audibleTitlesOf(english, undefined, { title: title('Klara et le soleil') })).toEqual([
      title('Klara et le soleil'),
    ])
  })

  test('never under its translation’s title when it is a saga’s volume', () => {
    // Fool's Fate is split in two in French; the catalogue names the volume before.
    const sagaVolume = {
      ...english,
      title: title("Fool's Fate"),
      series: { name: 'The Tawny Man' as never, volume: 3 as never },
    }

    expect(
      audibleTitlesOf(sagaVolume, undefined, { title: title('Le dragon des glaces') }),
    ).toEqual([])
  })

  test('under its own title when it is written in the language awaited', () => {
    expect(
      audibleTitlesOf(
        { title: title('Indian Creek'), originalLanguage: 'fr', language: 'fr' },
        undefined,
        undefined,
      ),
    ).toEqual([title('Indian Creek')])
  })
})

describe('a recording out that Audible never confirmed', () => {
  const today = '2026-12-09'

  test('is out and unconfirmed while it has no ASIN', () => {
    expect(
      isOutUnconfirmed(
        {
          format: 'audiobook',
          found: { title: 'La Panthère' as BookTitle, date: '2019-11-08' as ReleaseDate },
        },
        today,
      ),
    ).toBe(true)
  })

  test('is not, once confirmed, still to come, or printed', () => {
    const found = { title: 'La Panthère' as BookTitle, date: '2019-11-08' as ReleaseDate }
    expect(
      isOutUnconfirmed(
        { format: 'audiobook', found: { ...found, asin: 'B0FRSTORE1' as never } },
        today,
      ),
    ).toBe(false)
    expect(
      isOutUnconfirmed(
        { format: 'audiobook', found: { ...found, date: '2027-01-02' as ReleaseDate } },
        today,
      ),
    ).toBe(false)
    expect(isOutUnconfirmed({ format: 'book', found }, today)).toBe(false)
  })
})

describe('the edition prompt', () => {
  test('warns that a translation may rename, renumber and split a saga’s volume', () => {
    const prompt = editionPrompt(
      {
        title: "Fool's Fate" as BookTitle,
        author: 'Robin Hobb' as never,
        originalLanguage: 'en',
        series: { name: 'The Tawny Man' as never, volume: 3 as never },
        format: 'audiobook',
        language: 'fr',
      },
      '2026-12-09',
    )

    expect(prompt).toContain('découpe parfois un tome en plusieurs')
    expect(prompt).toContain('donne le premier')
  })
})

describe('wishableFormatsOf', () => {
  test('offers the book alone while no recording was found', () => {
    expect(wishableFormatsOf(undefined)).toEqual(['book'])
  })

  test('offers the recording too once found, out or still to come', () => {
    expect(wishableFormatsOf({ title: 'La Compagnie noire' as BookTitle })).toEqual([
      'book',
      'audiobook',
    ])
  })
})

describe('wishableFormatsOfBook', () => {
  test('a printed book whose recording nobody announced is wished for as a book alone', () => {
    expect(wishableFormatsOfBook({ language: 'fr', format: 'book' }, 'fr', undefined)).toEqual([
      'book',
    ])
  })

  test('a printed book whose recording was found may be wished for heard too', () => {
    expect(
      wishableFormatsOfBook({ language: 'fr', format: 'book' }, 'fr', {
        title: 'La Compagnie noire' as BookTitle,
      }),
    ).toEqual(['book', 'audiobook'])
  })

  test('a recording in the app’s language proves itself', () => {
    expect(wishableFormatsOfBook({ language: 'fr', format: 'audiobook' }, 'fr', undefined)).toEqual(
      ['book', 'audiobook'],
    )
  })

  test('a recording in another language proves nothing of the one in the app’s', () => {
    expect(wishableFormatsOfBook({ language: 'en', format: 'audiobook' }, 'fr', undefined)).toEqual(
      ['book'],
    )
  })
})
