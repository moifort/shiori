import { describe, expect, test } from 'bun:test'
import {
  amazonUrlOf,
  completedByCatalogue,
  copyOf,
  coverCandidatesOf,
  coverSourcesOf,
  coverWorthSeeking,
  datesAfterCorrection,
  datesAfterStatusChange,
  datesOnArrival,
  formatNamedByLookup,
  formatSettledBySubgenres,
  groupedBySeries,
  inSagaOrder,
  isbn10Of,
  isbnsInLanguage,
  KINDLE_POSITIONS_PER_PAGE,
  keepsStory,
  kindleLinkUnder,
  kindleMoveOf,
  languageOfIsbn,
  lastActivityOf,
  lastAddedOf,
  lastDroppedOf,
  lastFinishedOf,
  listeningProgressOf,
  mediaFor,
  membershipFor,
  membershipIn,
  mendedNames,
  mergedCopies,
  pageAtKindlePosition,
  readingProgressOf,
  readVolumeNumbersOf,
  recentActivityOf,
  recordJoinedBy,
  refreshedFacts,
  retaggedAfterEdit,
  sagaNamesOf,
  sameAuthor,
  shelfPageOf,
  shelvedOf,
  shownRatingOf,
  statusAfterRating,
  statusChangedAtOf,
  statusMoveOf,
  statusStampAfterChange,
  storedRecommendation,
  subgenresOf,
  titleWithoutAuthor,
  vocabularyOf,
} from '~/domain/book/business-rules'
import {
  BookId,
  CoverUrl,
  Isbn13,
  ListeningMinutes,
  PageCount,
  Publisher,
  RecommendationComment,
  StarRating,
  Subgenre,
  Synopsis,
} from '~/domain/book/primitives'
import type { Book, BookLanguage, BookView, Genre } from '~/domain/book/types'
import { KindleAsin } from '~/domain/kindle/primitives'
import { SagaKey, SeriesName, seriesIdOf, VolumeNumber } from '~/domain/series/primitives'
import type { VolumeKind } from '~/domain/series/types'
import { AuthorName, BookTitle, PersonName, UserId } from '~/domain/shared/primitives'
import { slugify } from '~/utils/slug'

const NOW = new Date('2026-09-14T10:00:00.000Z')
const EARLIER = new Date('2026-01-02T08:00:00.000Z')
const LATER = new Date('2026-09-15T10:00:00.000Z')

type BookSpec = {
  title: string
  series?: { name: string; volume?: number; kind?: VolumeKind }
  status?: Book['status']
  language?: BookLanguage
  genre?: Genre
  addedAt?: Date
  statusChangedAt?: Date
  startedAt?: Date
  finishedAt?: Date
  listenedAt?: Date
  currentPageAt?: Date
}

const book = (spec: BookSpec): BookView => ({
  id: BookId(spec.title),
  userId: UserId('reader'),
  title: BookTitle(spec.title),
  authors: [],
  format: 'book',
  media: ['print'],
  subgenres: [],
  narrators: [],
  status: spec.status ?? 'to-read',
  language: spec.language,
  genre: spec.genre,
  hidden: false,
  addedAt: spec.addedAt ?? NOW,
  statusChangedAt: spec.statusChangedAt,
  startedAt: spec.startedAt,
  finishedAt: spec.finishedAt,
  listenedAt: spec.listenedAt,
  currentPageAt: spec.currentPageAt,
  series: spec.series
    ? {
        id: seriesIdOf(SagaKey(spec.series.name.toLowerCase()), spec.language),
        saga: SagaKey(spec.series.name.toLowerCase()),
        name: SeriesName(spec.series.name),
        volume: spec.series.volume ? VolumeNumber(spec.series.volume) : undefined,
        kind: spec.series.kind ?? 'main',
      }
    : undefined,
})

describe('groupedBySeries', () => {
  test('gathers the volumes of a saga under one heading, along the spine', () => {
    const sections = groupedBySeries([
      book({ title: 'Volume two', series: { name: 'Saga', volume: 2 } }),
      book({ title: 'Volume one', series: { name: 'Saga', volume: 1 } }),
    ])
    expect(sections).toHaveLength(1)
    expect(String(sections[0].series?.name)).toBe('Saga')
    expect(sections[0].books.map((entry) => String(entry.title))).toEqual([
      'Volume one',
      'Volume two',
    ])
  })

  // The library shows what the reader owns. A saga of fourteen volumes of which
  // they own two is two rows, not fourteen: the catalogue never adds a row here.
  test('shows only the volumes the reader owns', () => {
    const sections = groupedBySeries([
      book({ title: 'Volume one', series: { name: 'Saga', volume: 1 } }),
      book({ title: 'Volume two', series: { name: 'Saga', volume: 2 } }),
    ])
    expect(sections[0].books).toHaveLength(2)
  })

  // Grouping only from two volumes up would make a book jump between sections
  // when an unrelated one is added, which reads as a bug.
  test('gives a saga its own section from the first volume owned', () => {
    const sections = groupedBySeries([
      book({ title: 'Alone', series: { name: 'Saga', volume: 1 } }),
    ])
    expect(sections[0].series?.name).toBeDefined()
  })

  test('puts related works after the numbered spine within a section', () => {
    const sections = groupedBySeries([
      book({ title: 'Side story', series: { name: 'Saga', kind: 'spin-off' } }),
      book({ title: 'Volume one', series: { name: 'Saga', volume: 1 } }),
    ])
    expect(sections[0].books.map((entry) => String(entry.title))).toEqual([
      'Volume one',
      'Side story',
    ])
  })

  // The shelf is the leftovers. Putting it first would bury the structure the
  // reader opened the list for.
  test('trails the sagas with a single shelf of standalone books', () => {
    const sections = groupedBySeries([
      book({ title: 'Standalone' }),
      book({ title: 'Volume one', series: { name: 'Saga', volume: 1 } }),
    ])
    expect(sections).toHaveLength(2)
    expect(sections[0].series?.name).toBeDefined()
    expect(sections[1].series).toBeUndefined()
    expect(sections[1].books.map((entry) => String(entry.title))).toEqual(['Standalone'])
  })

  // The saga the reader last picked up or put down is the one they are most
  // likely to come back for. One recent move lifts its whole saga: the section
  // moves as one.
  test('puts the saga whose status last changed first, whole', () => {
    const sections = groupedBySeries([
      book({ title: 'A1', series: { name: 'Alpha', volume: 1 }, statusChangedAt: EARLIER }),
      book({ title: 'A2', series: { name: 'Alpha', volume: 2 }, statusChangedAt: NOW }),
      book({ title: 'Z1', series: { name: 'Zeta', volume: 1 }, statusChangedAt: LATER }),
      book({ title: 'Z2', series: { name: 'Zeta', volume: 2 }, statusChangedAt: EARLIER }),
    ])
    expect(sections.map((section) => String(section.series?.name))).toEqual(['Zeta', 'Alpha'])
    expect(sections[1].books.map((entry) => String(entry.title))).toEqual(['A1', 'A2'])
  })

  test('breaks a tie on status change by name', () => {
    const sections = groupedBySeries([
      book({ title: 'Z1', series: { name: 'Zeta', volume: 1 } }),
      book({ title: 'A1', series: { name: 'Alpha', volume: 1 } }),
    ])
    expect(sections.map((section) => String(section.series?.name))).toEqual(['Alpha', 'Zeta'])
  })

  // A record from before the stamp existed is not older than everything: it
  // ranks on the day it was added, which is when it landed on the pile.
  test('ranks a record never stamped on the day it was added', () => {
    const sections = groupedBySeries([
      book({ title: 'Old', statusChangedAt: EARLIER }),
      book({ title: 'Unstamped' }),
    ])
    expect(sections[0].books.map((entry) => String(entry.title))).toEqual(['Unstamped', 'Old'])
  })

  test('keeps the shelf behind the sagas however recent its books are', () => {
    const sections = groupedBySeries([
      book({ title: 'Fresh standalone', statusChangedAt: LATER }),
      book({ title: 'V1', series: { name: 'Saga', volume: 1 }, statusChangedAt: EARLIER }),
    ])
    expect(sections.map((section) => section.series?.name)).toEqual([SeriesName('Saga'), undefined])
  })
})

describe('groupedBySeries, by reading status', () => {
  const names = (sections: { series?: { name: string } }[]) =>
    sections.map((section) => (section.series ? String(section.series.name) : 'shelf'))

  // What is being read comes first, then the pile, then what is finished,
  // however recently a finished saga moved.
  test('orders the sagas in progress, then on the pile, then finished', () => {
    const sections = groupedBySeries([
      book({ title: 'F1', series: { name: 'Finished' }, status: 'read', statusChangedAt: LATER }),
      book({ title: 'P1', series: { name: 'Pile' }, status: 'to-read', statusChangedAt: NOW }),
      book({
        title: 'R1',
        series: { name: 'Reading' },
        status: 'reading',
        statusChangedAt: EARLIER,
      }),
    ])
    expect(names(sections)).toEqual(['Reading', 'Pile', 'Finished'])
  })

  // One volume in progress is enough: the saga is what the reader is in.
  test('ranks a saga by its most active volume', () => {
    const sections = groupedBySeries([
      book({ title: 'P1', series: { name: 'Pile', volume: 1 }, status: 'to-read' }),
      book({ title: 'M1', series: { name: 'Mixed', volume: 1 }, status: 'read' }),
      book({ title: 'M2', series: { name: 'Mixed', volume: 2 }, status: 'reading' }),
    ])
    expect(names(sections)).toEqual(['Mixed', 'Pile'])
  })

  test('trails each tier with its own standalone books', () => {
    const sections = groupedBySeries([
      book({ title: 'Done alone', status: 'read' }),
      book({ title: 'Reading alone', status: 'reading' }),
      book({ title: 'R1', series: { name: 'Reading' }, status: 'reading' }),
      book({ title: 'F1', series: { name: 'Finished' }, status: 'read' }),
    ])
    expect(names(sections)).toEqual(['Reading', 'shelf', 'Finished', 'shelf'])
    expect(sections[1].books.map((entry) => String(entry.title))).toEqual(['Reading alone'])
  })

  // Two headless shelves back to back read as one shelf with a gap in it.
  test('draws the shelves of two tiers as one when no saga stands between them', () => {
    const sections = groupedBySeries([
      book({ title: 'Pile alone', status: 'to-read' }),
      book({ title: 'Reading alone', status: 'reading' }),
    ])
    expect(sections).toHaveLength(1)
    expect(sections[0].books.map((entry) => String(entry.title))).toEqual([
      'Reading alone',
      'Pile alone',
    ])
  })
})

// A record from before the stamp existed still says when its status was set:
// the reading dates are written by the very move the stamp would have recorded.
describe('statusChangedAtOf', () => {
  test('prefers the stamp when there is one', () => {
    const at = statusChangedAtOf(
      book({ title: 'T', status: 'read', statusChangedAt: LATER, finishedAt: EARLIER }),
    )
    expect(at).toBe(LATER)
  })

  test('falls back on the date the status implies', () => {
    expect(statusChangedAtOf(book({ title: 'T', status: 'read', finishedAt: EARLIER }))).toBe(
      EARLIER,
    )
    expect(statusChangedAtOf(book({ title: 'T', status: 'reading', startedAt: EARLIER }))).toBe(
      EARLIER,
    )
    expect(statusChangedAtOf(book({ title: 'T', status: 'to-read', startedAt: EARLIER }))).toBe(NOW)
  })
})

describe('statusStampAfterChange', () => {
  test('stamps a move and not a status chosen again', () => {
    expect(statusStampAfterChange({ status: 'to-read' }, 'reading', NOW)).toEqual({
      statusChangedAt: NOW,
    })
    expect(statusStampAfterChange({ status: 'reading' }, 'reading', NOW)).toEqual({})
  })
})

describe('statusMoveOf', () => {
  test('a real move writes the status, its dates and the stamp', () => {
    expect(statusMoveOf({ status: 'to-read' }, 'read', NOW)).toEqual({
      status: 'read',
      startedAt: NOW,
      finishedAt: NOW,
      statusChangedAt: NOW,
    })
  })

  // Choosing the status the book already has keeps its dates and lifts nothing.
  test('the status chosen again keeps its dates and leaves no stamp', () => {
    const move = statusMoveOf({ status: 'reading', startedAt: EARLIER }, 'reading', NOW)
    expect(move).toEqual({ status: 'reading', startedAt: EARLIER, finishedAt: undefined })
    expect('statusChangedAt' in move).toBe(false)
  })
})

describe('readVolumeNumbersOf', () => {
  // A volume in progress is not done, and counting it would mark a saga complete
  // while the reader is still in the middle of its last book.
  test('counts only finished volumes', () => {
    const numbers = readVolumeNumbersOf([
      book({ title: 'One', series: { name: 'Saga', volume: 1 }, status: 'read' }),
      book({ title: 'Two', series: { name: 'Saga', volume: 2 }, status: 'reading' }),
    ])
    expect([...numbers]).toEqual([1])
  })

  // A related work numbered on its own shelf is not the main volume of the
  // same number: reading novella 2 does not finish tome 2.
  test('counts only the main spine', () => {
    const numbers = readVolumeNumbersOf([
      book({ title: 'One', series: { name: 'Saga', volume: 1 }, status: 'read' }),
      book({ title: 'Side', series: { name: 'Saga', volume: 2, kind: 'novella' }, status: 'read' }),
    ])
    expect([...numbers]).toEqual([1])
  })
})

describe('datesAfterStatusChange', () => {
  test('stamps a start the first time a book is opened, and keeps it after that', () => {
    const fresh = datesAfterStatusChange({ status: 'to-read' }, 'reading', NOW)
    expect(fresh.startedAt).toBe(NOW)

    const resumed = datesAfterStatusChange(
      { status: 'reading', startedAt: EARLIER },
      'reading',
      NOW,
    )
    expect(resumed.startedAt).toBe(EARLIER)
  })

  // The reader read it, they just never told the app. Leaving a finished book
  // with no beginning would make the reading statistics nonsense.
  test('finishing a book that was never started stamps both dates', () => {
    const dates = datesAfterStatusChange({ status: 'to-read' }, 'read', NOW)
    expect(dates.startedAt).toBe(NOW)
    expect(dates.finishedAt).toBe(NOW)
  })

  // Moving back to the pile is the reader saying the reading did not happen.
  // Keeping a finish date would surface the book in statistics forever.
  test('going back to the pile clears both dates', () => {
    const dates = datesAfterStatusChange(
      { status: 'read', startedAt: EARLIER, finishedAt: NOW },
      'to-read',
      NOW,
    )
    expect(dates.startedAt).toBeUndefined()
    expect(dates.finishedAt).toBeUndefined()
  })

  test('reopening a finished book clears the finish date but keeps the start', () => {
    const dates = datesAfterStatusChange(
      { status: 'read', startedAt: EARLIER, finishedAt: NOW },
      'reading',
      NOW,
    )
    expect(dates.startedAt).toBe(EARLIER)
    expect(dates.finishedAt).toBeUndefined()
  })
})

describe('datesOnArrival', () => {
  const march = new Date('2026-03-01T12:00:00.000Z')

  test('keeps the dates the reader set on a book being saved', () => {
    expect(datesOnArrival('read', { startedAt: EARLIER, finishedAt: march }, NOW)).toEqual({
      startedAt: EARLIER,
      finishedAt: march,
    })
    expect(datesOnArrival('reading', { startedAt: march }, NOW)).toEqual({ startedAt: march })
  })

  test('refuses dates that cannot be true of the status or of each other', () => {
    expect(datesOnArrival('to-read', { startedAt: march }, NOW)).toBe('bad-dates')
    expect(datesOnArrival('reading', { finishedAt: march }, NOW)).toBe('bad-dates')
    expect(datesOnArrival('read', { startedAt: march, finishedAt: EARLIER }, NOW)).toBe('bad-dates')
    expect(datesOnArrival('read', { finishedAt: new Date('2027-01-01') }, NOW)).toBe('bad-dates')
  })
})

describe('datesAfterCorrection', () => {
  const read = { status: 'read' as const, addedAt: EARLIER, startedAt: EARLIER, finishedAt: NOW }

  test('takes the dates the reader typed, and leaves the others', () => {
    const corrected = new Date('2026-03-01T12:00:00.000Z')
    expect(datesAfterCorrection(read, { startedAt: corrected }, NOW)).toEqual({
      startedAt: corrected,
    })
  })

  // The library is ordered on when a book last changed status. Saying "I
  // finished it in March" is saying when that move happened.
  test('moves the status stamp with the date that marks the current status', () => {
    const march = new Date('2026-03-01T12:00:00.000Z')
    expect(datesAfterCorrection(read, { finishedAt: march }, NOW)).toEqual({
      finishedAt: march,
      statusChangedAt: march,
    })
    expect(
      datesAfterCorrection({ status: 'reading', addedAt: EARLIER }, { startedAt: march }, NOW),
    ).toEqual({ startedAt: march, statusChangedAt: march })
    expect(
      datesAfterCorrection({ status: 'to-read', addedAt: EARLIER }, { addedAt: march }, NOW),
    ).toEqual({ addedAt: march, statusChangedAt: march })
  })

  // Dropping is its own moment, which no typed date says.
  test('leaves the stamp of a dropped book where it is', () => {
    const march = new Date('2026-03-01T12:00:00.000Z')
    expect(
      datesAfterCorrection({ status: 'dropped', addedAt: EARLIER }, { startedAt: march }, NOW),
    ).toEqual({ startedAt: march })
  })

  // The typed date is the reader's latest word: the stored ones follow it
  // rather than refuse it.
  test('brings the start and the arrival back to a finish set before them', () => {
    const december = new Date('2025-12-01T12:00:00.000Z')
    expect(datesAfterCorrection(read, { finishedAt: december }, NOW)).toEqual({
      addedAt: december,
      startedAt: december,
      finishedAt: december,
      statusChangedAt: december,
    })
  })

  test('brings the arrival back to a start set before it', () => {
    const reading = { status: 'reading' as const, addedAt: NOW, startedAt: NOW }
    expect(datesAfterCorrection(reading, { startedAt: EARLIER }, NOW)).toEqual({
      addedAt: EARLIER,
      startedAt: EARLIER,
      statusChangedAt: EARLIER,
    })
  })

  test('carries the finish along with a start set after it', () => {
    expect(datesAfterCorrection(read, { startedAt: LATER }, LATER)).toEqual({
      startedAt: LATER,
      finishedAt: LATER,
      statusChangedAt: LATER,
    })
  })

  test('carries the start and the finish along with an arrival set after them', () => {
    const late = { ...read, finishedAt: EARLIER }
    expect(datesAfterCorrection(late, { addedAt: NOW }, NOW)).toEqual({
      addedAt: NOW,
      startedAt: NOW,
      finishedAt: NOW,
      statusChangedAt: NOW,
    })
  })

  // Two dates typed together are both the reader's word: out of order, they
  // cannot both be kept.
  test('refuses two typed dates out of order', () => {
    expect(datesAfterCorrection(read, { startedAt: NOW, finishedAt: EARLIER }, NOW)).toBe(
      'bad-dates',
    )
  })

  // A day of slack for a phone whose clock runs ahead of the server's.
  test('refuses a date in the future, past a day of clock drift', () => {
    const hourAhead = new Date(NOW.getTime() + 3_600_000)
    expect(datesAfterCorrection(read, { finishedAt: hourAhead }, NOW)).toEqual({
      finishedAt: hourAhead,
      statusChangedAt: hourAhead,
    })
    const twoDaysAhead = new Date(NOW.getTime() + 2 * 86_400_000)
    expect(datesAfterCorrection(read, { addedAt: twoDaysAhead }, NOW)).toBe('bad-dates')
  })

  test('refuses a date that does not parse', () => {
    expect(datesAfterCorrection(read, { addedAt: new Date('not a date') }, NOW)).toBe('bad-dates')
  })

  // The dates follow from the status: a book on the pile was never opened, and
  // only a read one was finished.
  test('refuses a date the status does not carry', () => {
    const toRead = { status: 'to-read' as const, addedAt: EARLIER }
    expect(datesAfterCorrection(toRead, { startedAt: EARLIER }, NOW)).toBe('bad-dates')
    const reading = { status: 'reading' as const, addedAt: EARLIER, startedAt: EARLIER }
    expect(datesAfterCorrection(reading, { finishedAt: NOW }, NOW)).toBe('bad-dates')
  })
})

describe('a dropped book', () => {
  // Not read, so no finish date to count in the statistics; but it was opened.
  test('keeps its start, stamping one if it had none, and never a finish', () => {
    expect(datesAfterStatusChange({ status: 'to-read' }, 'dropped', NOW)).toEqual({
      startedAt: NOW,
      finishedAt: undefined,
    })
    expect(
      datesAfterStatusChange(
        { status: 'read', startedAt: EARLIER, finishedAt: NOW },
        'dropped',
        NOW,
      ),
    ).toEqual({ startedAt: EARLIER, finishedAt: undefined })
  })

  // One star is often exactly why it was dropped.
  test('stays dropped when rated, where any other book becomes read', () => {
    expect(statusAfterRating('dropped')).toBe('dropped')
    expect(statusAfterRating('to-read')).toBe('read')
  })

  // It carries a start and no finish, so it sits in the timeline on its start.
  test('is shelved on the day it was started, among the others', () => {
    const shelved = shelvedOf([
      book({ title: 'Dropped', status: 'dropped', addedAt: EARLIER, startedAt: NOW }),
      book({ title: 'Finished', status: 'read', finishedAt: LATER }),
      book({ title: 'Pile', addedAt: EARLIER }),
    ])
    expect(shelved.map((entry) => String(entry.title))).toEqual(['Finished', 'Dropped', 'Pile'])
  })
})

describe('groupedBySeries, across languages', () => {
  // The editions of a translation are different objects from the editions of
  // the original — other covers, other titles, read at other times — and one
  // heading over both hid that.
  test('splits a saga held in two languages into two sections', () => {
    const sections = groupedBySeries([
      book({ title: 'Dune', series: { name: 'Dune', volume: 1 }, language: 'fr' }),
      book({ title: 'Dune Messiah', series: { name: 'Dune', volume: 2 }, language: 'en' }),
    ])

    expect(sections.map((section) => section.series?.language)).toEqual(['en', 'fr'])
    expect(sections.map((section) => section.books.map((entry) => entry.title))).toEqual([
      [BookTitle('Dune Messiah')],
      [BookTitle('Dune')],
    ])
  })

  test('keeps one section for a saga read in a single language', () => {
    const sections = groupedBySeries([
      book({ title: 'Dune', series: { name: 'Dune', volume: 1 }, language: 'fr' }),
      book({ title: 'Le Messie de Dune', series: { name: 'Dune', volume: 2 }, language: 'fr' }),
    ])

    expect(sections).toHaveLength(1)
    expect(sections[0]?.books).toHaveLength(2)
  })

  // Unknown is not French. Every book catalogued before the scan started reading
  // the cover has no language, and folding those into whichever language happens
  // to sort first would state something nobody established.
  test('gathers books with no recorded language in their own trailing section', () => {
    const sections = groupedBySeries([
      book({ title: 'Dune', series: { name: 'Dune', volume: 1 } }),
      book({ title: 'Le Messie de Dune', series: { name: 'Dune', volume: 2 }, language: 'fr' }),
    ])

    expect(sections.map((section) => section.series?.language)).toEqual(['fr', undefined])
  })
})

describe('subgenresOf', () => {
  const tagged = (...subgenres: string[]) => ({
    subgenres: subgenres.map((label) => ({ label: Subgenre(label), language: 'fr' as const })),
  })

  test('proposes the most used first, then alphabetically', () => {
    const proposed = subgenresOf(
      [tagged('Space opera', 'Jeunesse'), tagged('Dark fantasy'), tagged('Space opera')],
      'fr',
    )
    expect(proposed.map(String)).toEqual(['Space Opera', 'Dark Fantasy', 'Jeunesse'])
  })

  // A French app proposes what was written in French, and nothing else.
  test('proposes only the labels written in the language asked for', () => {
    const shelf = [
      tagged('Jeunesse'),
      { subgenres: [{ label: Subgenre('Grimdark'), language: 'en' as const }] },
    ]
    expect(subgenresOf(shelf, 'fr').map(String)).toEqual(['Jeunesse'])
    expect(subgenresOf(shelf, 'en').map(String)).toEqual(['Grimdark'])
  })

  // Two spellings of one word are one word: the form must not propose both.
  test('folds case, keeping the first spelling seen', () => {
    const proposed = subgenresOf([tagged('Dark fantasy'), tagged('dark FANTASY')], 'fr')
    expect(proposed.map(String)).toEqual(['Dark Fantasy'])
  })
})

describe('sagaNamesOf', () => {
  const inSaga = (name: string) => ({
    series: {
      id: seriesIdOf(SagaKey(slugify(name))),
      saga: SagaKey(slugify(name)),
      name: SeriesName(name),
      kind: 'main' as VolumeKind,
    },
  })

  test('names every saga held once, alphabetically, and leaves standalone books out', () => {
    const names = sagaNamesOf([inSaga('Sharko'), {}, inSaga('Dune'), inSaga('Sharko')])
    expect(names.map(String)).toEqual(['Dune', 'Sharko'])
  })

  // A saga held in two languages, or spelt two ways, is one name to propose.
  test('folds case, keeping the first spelling seen', () => {
    expect(sagaNamesOf([inSaga('La Passe-miroir'), inSaga('la passe-miroir')]).map(String)).toEqual(
      ['La Passe-miroir'],
    )
  })
})

describe('vocabularyOf', () => {
  test('draws the subgenres and the sagas from the same books', () => {
    const vocabulary = vocabularyOf(
      [
        {
          subgenres: [{ label: Subgenre('Space opera'), language: 'fr' as const }],
          series: {
            id: seriesIdOf(SagaKey('dune')),
            saga: SagaKey('dune'),
            name: SeriesName('Dune'),
            kind: 'main' as VolumeKind,
          },
        },
      ],
      'fr',
    )
    expect(vocabulary).toEqual({
      subgenres: [Subgenre('Space opera')],
      sagas: [SeriesName('Dune')],
    })
  })
})

describe('retaggedAfterEdit', () => {
  const tag = (label: string, language: 'fr' | 'en') => ({ label: Subgenre(label), language })

  // Editing the list is not rewriting what was already on it.
  test('keeps the language of a label the book already carried, tags a new one', () => {
    const edited = retaggedAfterEdit(
      [tag('grimdark', 'fr'), tag('Roman noir', 'fr')],
      [tag('Grimdark', 'en')],
    )
    expect(edited.map(({ label, language }) => [String(label), language])).toEqual([
      ['Grimdark', 'en'],
      ['Roman Noir', 'fr'],
    ])
  })
})

describe('shelvedOf', () => {
  const titles = (books: readonly BookView[]) => books.map((entry) => String(entry.title))

  // Status no longer tiers the list: one timeline, whatever each book's state.
  test('orders every book newest first on its finish, else start, else added date', () => {
    const shelved = shelvedOf([
      book({ title: 'Old pile', addedAt: EARLIER }),
      book({ title: 'Finished long ago', status: 'read', addedAt: EARLIER, finishedAt: EARLIER }),
      book({ title: 'New pile', addedAt: LATER }),
      book({ title: 'Just finished', status: 'read', addedAt: EARLIER, finishedAt: LATER }),
      book({ title: 'Started', status: 'reading', addedAt: EARLIER, startedAt: NOW }),
    ])
    expect(titles(shelved)).toEqual([
      'Just finished',
      'New pile',
      'Started',
      'Finished long ago',
      'Old pile',
    ])
  })

  // The finish date wins over a later start: a reread stays where it ended.
  test('shelves a book on its finish date even when its start is later', () => {
    const shelved = shelvedOf([
      book({ title: 'Reread', status: 'read', startedAt: LATER, finishedAt: EARLIER }),
      book({ title: 'Middle', addedAt: NOW }),
    ])
    expect(titles(shelved)).toEqual(['Middle', 'Reread'])
  })

  // A saga is not gathered: each volume sits on its own date.
  test('splits a saga across the dates of its volumes', () => {
    const shelved = shelvedOf([
      book({ title: 'V1', series: { name: 'Saga', volume: 1 }, finishedAt: EARLIER }),
      book({ title: 'Alone', addedAt: NOW }),
      book({ title: 'V2', series: { name: 'Saga', volume: 2 }, startedAt: LATER }),
    ])
    expect(titles(shelved)).toEqual(['V2', 'Alone', 'V1'])
  })

  // The recording the reader is listening to leads, though the other one was
  // marked started later: putting a status right by hand is not a listening.
  test('shelves a recording under way on the day the player last moved', () => {
    const shelved = shelvedOf([
      book({
        title: 'Marked started today',
        status: 'reading',
        startedAt: LATER,
        listenedAt: EARLIER,
      }),
      book({ title: 'Listened to', status: 'reading', startedAt: EARLIER, listenedAt: NOW }),
    ])
    expect(titles(shelved)).toEqual(['Listened to', 'Marked started today'])
  })

  // Recording a page is reading the book that day: it leads the books started
  // before, and a book started after it still leads it.
  test('shelves a printed book under way on the day its page was last recorded', () => {
    const shelved = shelvedOf([
      book({ title: 'Started', status: 'reading', startedAt: NOW }),
      book({ title: 'Page recorded', status: 'reading', startedAt: EARLIER, currentPageAt: LATER }),
      book({ title: 'Old page', status: 'reading', startedAt: EARLIER, currentPageAt: EARLIER }),
    ])
    expect(titles(shelved)).toEqual(['Page recorded', 'Started', 'Old page'])
  })

  // A position kept from a book since put back on the pile dates nothing.
  test('dates a book on the pile by its addition, whatever the player kept', () => {
    const shelved = shelvedOf([
      book({ title: 'Back on the pile', addedAt: EARLIER, listenedAt: LATER }),
      book({ title: 'Added', addedAt: NOW }),
    ])
    expect(titles(shelved)).toEqual(['Added', 'Back on the pile'])
  })

  // A record whose reading dates were never stamped still has a place.
  test('ranks an unstamped book on the day it was added, ties by title', () => {
    const shelved = shelvedOf([
      book({ title: 'Stamped', status: 'read', addedAt: EARLIER, finishedAt: LATER }),
      book({ title: 'Imported B', status: 'read', addedAt: LATER }),
      book({ title: 'Imported A', status: 'read', addedAt: LATER }),
    ])
    expect(titles(shelved)).toEqual(['Imported A', 'Imported B', 'Stamped'])
  })
})

describe('shelfPageOf', () => {
  const books = ['A', 'B', 'C'].map((title) => book({ title }))
  const titles = (page: { books: readonly BookView[] }) => page.books.map((b) => String(b.title))

  test('cuts after the cursor and says whether more follows', () => {
    const first = shelfPageOf(books, 2)
    expect(titles(first)).toEqual(['A', 'B'])
    expect(first.hasMore).toBe(true)

    const second = shelfPageOf(books, 2, BookId('B'))
    expect(titles(second)).toEqual(['C'])
    expect(second.hasMore).toBe(false)
  })

  test('restarts from the top when the cursor names a book no longer there', () => {
    const page = shelfPageOf(books, 10, BookId('gone'))
    expect(titles(page)).toEqual(['A', 'B', 'C'])
    expect(page.hasMore).toBe(false)
  })
})

describe('the stars a book shows', () => {
  const kingkiller = SagaKey('kingkiller--rothfuss')
  const inSaga = {
    id: seriesIdOf(kingkiller, 'fr'),
    saga: kingkiller,
    name: SeriesName('Kingkiller'),
    kind: 'main' as const,
  }
  const seriesRatings = new Map([[kingkiller, StarRating(4)]])

  test('are its own when the reader rated it', () => {
    expect(
      shownRatingOf({ rating: StarRating(2), series: inSaga, status: 'read' }, seriesRatings),
    ).toBe(StarRating(2))
  })

  test("are the saga's when the reader read the book and rated the saga, not the book", () => {
    expect(shownRatingOf({ series: inSaga, status: 'read' }, seriesRatings)).toBe(StarRating(4))
  })

  test('are none for a volume not read yet, whatever its saga', () => {
    expect(shownRatingOf({ series: inSaga, status: 'to-read' }, seriesRatings)).toBeUndefined()
    expect(shownRatingOf({ series: inSaga, status: 'reading' }, seriesRatings)).toBeUndefined()
  })

  test('are none for an unrated standalone book', () => {
    expect(shownRatingOf({ status: 'read' }, seriesRatings)).toBeUndefined()
  })
})

describe('how far into a recording the reader is', () => {
  const minutes = (value: number) => ListeningMinutes(value)

  test('is the share of the running time the player reached, rounded down', () => {
    expect(
      listeningProgressOf({ durationMinutes: minutes(600), listenedMinutes: minutes(299) }),
    ).toBe(49)
  })

  test('never runs past a hundred', () => {
    expect(
      listeningProgressOf({ durationMinutes: minutes(600), listenedMinutes: minutes(610) }),
    ).toBe(100)
  })

  test('is unknown without a running time or a position', () => {
    expect(listeningProgressOf({ listenedMinutes: minutes(10) })).toBeUndefined()
    expect(listeningProgressOf({ durationMinutes: minutes(600) })).toBeUndefined()
  })
})

describe('how far into a book the reader is', () => {
  test('reads the page reached against the page count, rounded down', () => {
    expect(readingProgressOf({ pageCount: PageCount(662), currentPage: PageCount(214) })).toBe(32)
  })

  test('only reads a hundred on the last page', () => {
    expect(readingProgressOf({ pageCount: PageCount(662), currentPage: PageCount(661) })).toBe(99)
    expect(readingProgressOf({ pageCount: PageCount(662), currentPage: PageCount(662) })).toBe(100)
  })

  test('says nothing without a page count or a page reached', () => {
    expect(readingProgressOf({ currentPage: PageCount(214) })).toBeUndefined()
    expect(readingProgressOf({ pageCount: PageCount(662) })).toBeUndefined()
  })
})

describe('where a book is bought on Amazon', () => {
  const dune = {
    title: BookTitle('Dune'),
    authors: [AuthorName('Frank Herbert')],
    format: 'book' as const,
  }

  test('is the Kindle title, before anything else', () => {
    expect(
      amazonUrlOf({
        ...dune,
        kindleAsin: KindleAsin('B0G26NZ911'),
        isbn13: Isbn13('9782266320481'),
      }),
    ).toBe('https://www.amazon.fr/dp/B0G26NZ911?tag=polyforms09-21')
  })

  test('is the printed edition its ISBN-10 stands for', () => {
    expect(amazonUrlOf({ ...dune, isbn13: Isbn13('9782266320481') })).toBe(
      'https://www.amazon.fr/dp/2266320483?tag=polyforms09-21',
    )
  })

  test('writes an X where the ISBN-10 check digit is ten', () => {
    expect(amazonUrlOf({ ...dune, isbn13: Isbn13('9780306406157') })).toBe(
      'https://www.amazon.fr/dp/0306406152?tag=polyforms09-21',
    )
    expect(amazonUrlOf({ ...dune, isbn13: Isbn13('9780804429573') })).toBe(
      'https://www.amazon.fr/dp/080442957X?tag=polyforms09-21',
    )
  })

  test('is a search among books on the title and author without a product page', () => {
    expect(amazonUrlOf({ ...dune, isbn13: Isbn13('9791032705421') })).toBe(
      'https://www.amazon.fr/s?k=Dune+Frank+Herbert&i=stripbooks&tag=polyforms09-21',
    )
  })

  test('is a search among recordings for an audiobook', () => {
    expect(amazonUrlOf({ ...dune, format: 'audiobook' })).toBe(
      'https://www.amazon.fr/s?k=Dune+Frank+Herbert&i=audible&tag=polyforms09-21',
    )
  })
})

describe('placing a book in a saga by hand', () => {
  const thilliez = [AuthorName('Franck Thilliez')]
  const bob = [AuthorName('Dennis E. Taylor')]
  const held = (name: string, author: string, kind: VolumeKind = 'main') => {
    const saga = SagaKey(`${slugify(name)}--${slugify(author)}`)
    return { id: seriesIdOf(saga, 'fr'), saga, name: SeriesName(name), kind }
  }

  test('keys a new saga the way a scan would, from the name and the first author', () => {
    const placed = membershipFor(
      { name: SeriesName('Sharko et Henebelle'), volume: VolumeNumber(3) },
      thilliez,
      'book',
      'fr',
      undefined,
      [],
    )

    expect(placed).toEqual({
      id: seriesIdOf(SagaKey('sharko-et-henebelle--franck-thilliez'), 'fr'),
      saga: SagaKey('sharko-et-henebelle--franck-thilliez'),
      name: SeriesName('Sharko et Henebelle'),
      volume: VolumeNumber(3),
      kind: 'main',
    })
  })

  // The scan may have filed the other volumes under a misspelled author: the
  // reader is gathering the saga their shelves show, not starting a second one.
  test('joins a saga the reader holds under the same name, whatever its author', () => {
    const shelf = held('Sharko et Henebelle', 'Franck Tillier')

    const placed = membershipFor(
      { name: SeriesName('sharko et hénebelle') },
      thilliez,
      'book',
      'fr',
      undefined,
      [shelf],
    )

    expect(placed).toEqual({
      id: shelf.id,
      saga: shelf.saga,
      name: SeriesName('Sharko et Henebelle'),
      kind: 'main',
    })
  })

  test('prefers the saga held under its own key over a namesake by another author', () => {
    const namesake = held('Chronicles', 'Someone Else')
    const own = held('Chronicles', 'Franck Thilliez')

    const placed = membershipFor(
      { name: SeriesName('Chronicles') },
      thilliez,
      'book',
      'fr',
      undefined,
      [namesake, own],
    )

    expect(placed).toMatchObject({ id: own.id })
  })

  test('keeps the volume kind of a book that stays in its saga', () => {
    const prequel = held('Dune', 'Frank Herbert', 'prequel')

    const placed = membershipFor(
      { name: SeriesName('Dune'), volume: VolumeNumber(1) },
      [AuthorName('Frank Herbert')],
      'book',
      'fr',
      prequel,
      [prequel],
    )

    expect(placed).toMatchObject({ id: prequel.id, kind: 'prequel' })
  })

  test('makes a book moved to another saga a main volume', () => {
    const placed = membershipFor(
      { name: SeriesName('Autre') },
      thilliez,
      'book',
      'fr',
      held('Dune', 'Frank Herbert', 'prequel'),
      [],
    )

    expect(placed).toMatchObject({ kind: 'main' })
  })

  test('files an annex apart from the volumes, with its own number', () => {
    const shelf = held('Dune', 'Frank Herbert')

    const placed = membershipFor(
      {
        name: SeriesName('Dune'),
        volume: VolumeNumber(3),
        annex: true,
        annexNumber: VolumeNumber(2),
      },
      [AuthorName('Frank Herbert')],
      'book',
      'fr',
      shelf,
      [shelf],
    )

    expect(placed).toEqual({
      id: shelf.id,
      saga: shelf.saga,
      name: SeriesName('Dune'),
      kind: 'spin-off',
      annexNumber: VolumeNumber(2),
    })
  })

  test('keeps the annex kind a book already had, and makes it a volume again', () => {
    const prequel = { ...held('Dune', 'Frank Herbert', 'prequel'), annexNumber: VolumeNumber(1) }
    const herbert = [AuthorName('Frank Herbert')]
    const place = (annex: boolean) =>
      membershipFor(
        { name: SeriesName('Dune'), volume: VolumeNumber(4), annex },
        herbert,
        'book',
        'fr',
        prequel,
        [prequel],
      )

    expect(place(true)).toMatchObject({ kind: 'prequel' })
    expect(place(true)).not.toHaveProperty('volume')
    expect(place(false)).toEqual({
      id: prequel.id,
      saga: prequel.saga,
      name: SeriesName('Dune'),
      volume: VolumeNumber(4),
      kind: 'main',
    })
  })

  test('lets a book with no author join a saga the reader holds', () => {
    const shelf = held('Dune', 'Frank Herbert')

    expect(
      membershipFor({ name: SeriesName('Dune') }, [], 'book', 'fr', undefined, [shelf]),
    ).toMatchObject({
      id: shelf.id,
    })
  })

  // A saga heard is not the saga read: the recordings trail the books, and the
  // listener's spine is the recorded one.
  test('keys an audiobook to the saga heard', () => {
    const placed = membershipFor(
      { name: SeriesName('Bobiverse') },
      bob,
      'audiobook',
      'fr',
      undefined,
      [],
    )

    expect(placed).toMatchObject({ saga: SagaKey('bobiverse--dennis-e-taylor--audio') })
  })

  test('never joins a namesake saga of the other format', () => {
    const read = held('Bobiverse', 'Dennis Taylor')
    const heard = {
      ...held('Bobiverse', 'Dennis Taylor'),
      id: seriesIdOf(SagaKey('bobiverse--dennis-taylor--audio'), 'fr'),
      saga: SagaKey('bobiverse--dennis-taylor--audio'),
    }

    expect(
      membershipFor({ name: SeriesName('Bobiverse') }, bob, 'audiobook', 'fr', undefined, [read]),
    ).toMatchObject({ saga: SagaKey('bobiverse--dennis-e-taylor--audio') })
    expect(
      membershipFor({ name: SeriesName('Bobiverse') }, bob, 'audiobook', 'fr', undefined, [
        read,
        heard,
      ]),
    ).toMatchObject({ id: heard.id })
    expect(
      membershipFor({ name: SeriesName('Bobiverse') }, bob, 'book', 'fr', undefined, [heard]),
    ).toMatchObject({ saga: SagaKey('bobiverse--dennis-e-taylor') })
  })

  test('refuses a new saga for a book with no author to key it with', () => {
    expect(membershipFor({ name: SeriesName('Dune') }, [], 'book', 'fr', undefined, [])).toBe(
      'no-author',
    )
  })
})

describe('a saga in the format and language of its book', () => {
  const series = {
    saga: SagaKey('bobiverse--dennis-e-taylor'),
    name: SeriesName('Bobiverse'),
    volume: VolumeNumber(2),
    kind: 'main' as const,
  }

  test('files a book under the edition of its language', () => {
    expect(membershipIn(series, 'book', 'en')).toEqual({
      ...series,
      id: seriesIdOf(series.saga, 'en'),
    })
  })

  test('moves a book turned audiobook to the saga heard, and back', () => {
    const heard = membershipIn(series, 'audiobook', 'fr')
    expect(heard).toEqual({
      ...series,
      id: seriesIdOf(SagaKey('bobiverse--dennis-e-taylor--audio'), 'fr'),
      saga: SagaKey('bobiverse--dennis-e-taylor--audio'),
    })
    expect(membershipIn(heard, 'book', 'fr')).toEqual({
      ...series,
      id: seriesIdOf(series.saga, 'fr'),
    })
  })
})

describe('storedRecommendation', () => {
  test('keeps a recommendation that names someone or says something', () => {
    expect(storedRecommendation({ recommenderName: PersonName('Marie') })).toEqual({
      recommenderName: PersonName('Marie'),
    })
    expect(storedRecommendation({ comment: RecommendationComment('Superbe.') })).toEqual({
      comment: RecommendationComment('Superbe.'),
    })
  })

  test('stores nothing for a recommendation that names nobody and says nothing', () => {
    expect(storedRecommendation({})).toBeUndefined()
    expect(storedRecommendation(undefined)).toBeUndefined()
  })

  // Firestore refuses undefined values: an absent half is left out, not kept
  // as a key with nothing in it.
  test('leaves out the half that is missing', () => {
    const stored = storedRecommendation({
      recommenderName: PersonName('Marie'),
      comment: undefined,
    })
    expect(Object.keys(stored ?? {})).toEqual(['recommenderName'])
  })
})

describe('a saga in the order it runs', () => {
  test('puts the numbered spine first, then what orbits it', () => {
    const ordered = inSagaOrder([
      book({ title: 'Contes', series: { name: 'Terremer', kind: 'novella' } }),
      book({ title: 'Tome 2', series: { name: 'Terremer', volume: 2 } }),
      book({ title: 'Tome 1', series: { name: 'Terremer', volume: 1 } }),
    ])

    expect(ordered.map(({ title }) => String(title))).toEqual(['Tome 1', 'Tome 2', 'Contes'])
  })

  test('treats a volume with no saga as part of the spine', () => {
    expect(inSagaOrder([book({ title: 'Seul' })]).map(({ title }) => String(title))).toEqual([
      'Seul',
    ])
  })
})

describe('the copy the reader already keeps', () => {
  const held = (title: string, author: string, extra: Partial<BookView> = {}): BookView => ({
    ...book({ title }),
    authors: [AuthorName(author)],
    ...extra,
  })

  test('is found by title and author, whatever the case and accents', () => {
    const owned = held('Le Nom du vent', 'Patrick Rothfuss')

    expect(copyOf([owned], { title: 'LE NOM DU VENT', authors: ['Patrick Rothfuss'] })).toBe(owned)
  })

  test('is found by ISBN when the title was read differently', () => {
    const owned = held('Le Nom du vent', 'Patrick Rothfuss', {
      isbn13: '9782352943556' as BookView['isbn13'],
    })

    expect(
      copyOf([owned], {
        title: 'Chronique du tueur de roi',
        authors: ['Patrick Rothfuss'],
        isbn13: '9782352943556',
      }),
    ).toBe(owned)
  })

  test('is the earliest on the shelf when there are several', () => {
    const first = held('Dune', 'Frank Herbert', { id: BookId('first'), addedAt: EARLIER })
    const second = held('Dune', 'Frank Herbert', { id: BookId('second'), addedAt: NOW })

    expect(copyOf([second, first], { title: 'Dune', authors: ['Frank Herbert'] })).toBe(first)
  })

  test('is none for the same title by another author', () => {
    expect(
      copyOf([held('Dune', 'Frank Herbert')], { title: 'Dune', authors: ['Brian Herbert'] }),
    ).toBeUndefined()
  })
})

describe('a record brought up to date', () => {
  const printed = { format: 'book' as const, language: 'en' as const }

  test('takes the facts that describe the work from the lookup', () => {
    expect(
      refreshedFacts(
        printed,
        {
          synopsis: Synopsis('A new summary'),
          genre: 'fantasy',
          pageCount: PageCount(662),
          subgenres: [Subgenre('Epic fantasy')],
        },
        'fr',
      ),
    ).toEqual({
      synopsis: Synopsis('A new summary'),
      genre: 'fantasy',
      pageCount: PageCount(662),
      // Tagged in the edition's language, not the app's.
      subgenres: [{ label: Subgenre('Epic fantasy'), language: 'en' }],
    })
  })

  test('leaves alone what the lookup did not find', () => {
    expect(refreshedFacts(printed, { subgenres: [] }, 'fr')).toEqual({})
  })

  test('tags the subgenres in the app language for an edition of no known language', () => {
    expect(
      refreshedFacts({ format: 'book' }, { subgenres: [Subgenre('Fantasy épique')] }, 'fr'),
    ).toEqual({ subgenres: [{ label: Subgenre('Fantasy épique'), language: 'fr' }] })
  })

  test('keeps the ISBN of the edition on the shelf, and fills in a missing one', () => {
    const found = { isbn13: Isbn13('9782352949329') }
    expect(refreshedFacts({ ...printed, isbn13: Isbn13('9780756404741') }, found, 'fr')).toEqual({})
    expect(refreshedFacts(printed, found, 'fr')).toEqual({ isbn13: Isbn13('9782352949329') })
  })

  test('gives a recording no page count', () => {
    expect(
      refreshedFacts({ format: 'audiobook', language: 'fr' }, { pageCount: PageCount(662) }, 'fr'),
    ).toEqual({})
  })
})

describe('where a book is held', () => {
  test('is on paper unless something said otherwise, in the order paper, screen', () => {
    expect(mediaFor('book')).toEqual(['print'])
    expect(mediaFor('manga', ['digital'])).toEqual(['digital'])
    expect(mediaFor('book', ['digital', 'print', 'digital'])).toEqual(['print', 'digital'])
  })

  test('is nowhere for a recording, which is heard', () => {
    expect(mediaFor('audiobook', ['print'])).toEqual([])
  })
})

describe('the record a book arriving on another medium joins', () => {
  const held = (extra: Partial<BookView> = {}): BookView => ({
    ...book({ title: 'Dune' }),
    authors: [AuthorName('Frank Herbert')],
    ...extra,
  })
  const arriving = {
    title: BookTitle('DUNE'),
    authors: [AuthorName('Frank Herbert')],
    format: 'book' as const,
    media: ['digital' as const],
  }

  test('is the paperback the Kindle copy of which arrives', () => {
    const paperback = held()
    expect(recordJoinedBy([paperback], arriving)).toBe(paperback)
  })

  test('is found by ISBN when the title was read differently', () => {
    const paperback = held({ title: BookTitle('Dune, tome 1'), isbn13: Isbn13('9782266320481') })
    expect(recordJoinedBy([paperback], { ...arriving, isbn13: Isbn13('9782266320481') })).toBe(
      paperback,
    )
  })

  test('is none when the arrival brings no medium the record lacks', () => {
    expect(recordJoinedBy([held({ media: ['print', 'digital'] })], arriving)).toBeUndefined()
    expect(recordJoinedBy([held()], { ...arriving, media: ['print'] })).toBeUndefined()
  })

  test('is the very edition scanned again, even on no new medium', () => {
    const isbn13 = Isbn13('9782330082314')
    const paperback = held({ isbn13 })
    expect(recordJoinedBy([paperback], { ...arriving, media: ['print'], isbn13 })).toBe(paperback)
    expect(
      recordJoinedBy([paperback], {
        ...arriving,
        media: ['print'],
        isbn13: Isbn13('9782266320481'),
      }),
    ).toBeUndefined()
  })

  test('is none across a recording, another language or another volume', () => {
    expect(recordJoinedBy([held({ format: 'audiobook', media: [] })], arriving)).toBeUndefined()
    expect(recordJoinedBy([held()], { ...arriving, format: 'audiobook' })).toBeUndefined()
    expect(
      recordJoinedBy([held({ language: 'en' })], { ...arriving, language: 'fr' }),
    ).toBeUndefined()
    const volume = (number: number) => ({
      id: seriesIdOf(SagaKey('dune--frank-herbert')),
      saga: SagaKey('dune--frank-herbert'),
      name: SeriesName('Dune'),
      volume: VolumeNumber(number),
      kind: 'main' as const,
    })
    expect(
      recordJoinedBy([held({ series: volume(1) })], { ...arriving, series: volume(2) }),
    ).toBeUndefined()
  })
})

describe('two copies of one book as one record', () => {
  const paperback: Book = {
    ...book({ title: 'Dune', addedAt: EARLIER }),
    id: BookId('paperback'),
    authors: [AuthorName('Frank Herbert')],
    format: 'manga',
    pageCount: PageCount(900),
    rating: StarRating(3),
    note: 'Offert par Léa.' as Book['note'],
  }
  const kindle: Book = {
    ...book({
      title: 'Dune',
      status: 'read',
      addedAt: NOW,
      startedAt: NOW,
      finishedAt: LATER,
      statusChangedAt: LATER,
    }),
    id: BookId('kindle'),
    format: 'book',
    media: ['digital'],
    kindleAsin: 'B0G26NZ911' as Book['kindleAsin'],
    rating: StarRating(5),
    favorite: true,
    favoritedAt: LATER,
    note: 'Relu sur la liseuse.' as Book['note'],
    hidden: true,
  }

  test('keeps the record, its facts and its drawn format, filled from the other copy', () => {
    expect(mergedCopies(paperback, kindle, LATER)).toMatchObject({
      id: BookId('paperback'),
      format: 'manga',
      media: ['print', 'digital'],
      pageCount: PageCount(900),
      kindleAsin: 'B0G26NZ911',
      addedAt: EARLIER,
      updatedAt: LATER,
    })
  })

  test('awaits its description only when both copies were added from a shelf photo', () => {
    const fromShelf = { ...kindle, awaitingDescription: true as const }
    expect(mergedCopies(paperback, fromShelf, LATER).awaitingDescription).toBeUndefined()
    expect(mergedCopies(fromShelf, paperback, LATER).awaitingDescription).toBeUndefined()
    expect(
      mergedCopies({ ...paperback, awaitingDescription: true }, fromShelf, LATER)
        .awaitingDescription,
    ).toBe(true)
  })

  test('keeps the furthest reading: status, dates, rating, heart, both notes', () => {
    expect(mergedCopies(paperback, kindle, LATER)).toMatchObject({
      status: 'read',
      startedAt: NOW,
      finishedAt: LATER,
      statusChangedAt: LATER,
      rating: StarRating(5),
      favorite: true,
      favoritedAt: LATER,
      note: 'Offert par Léa.\n\nRelu sur la liseuse.',
    })
  })

  test('keeps how the record reached the library, unknown included', () => {
    const scanned = { ...paperback, origin: { kind: 'scan' as const } }
    const synced = { ...kindle, origin: { kind: 'kindle' as const } }
    expect(mergedCopies(scanned, synced, LATER).origin).toEqual({ kind: 'scan' })
    expect(mergedCopies(paperback, synced, LATER).origin).toBeUndefined()
  })

  test('stays hidden when either copy was', () => {
    expect(mergedCopies(paperback, kindle, LATER).hidden).toBe(true)
  })

  test('takes a drawn format over the plain book a Kindle title is filed as', () => {
    expect(mergedCopies(kindle, paperback, LATER).format).toBe('manga')
  })
})

describe('the cover a book is drawn under', () => {
  const photo = 'covers/r/dune.jpg' as Book['coverPath']
  const publisher = 'https://covers.openlibrary.org/dune.jpg' as Book['publishedCoverUrl']
  const kindle = 'https://m.media-amazon.com/dune.jpg' as Book['kindleCoverUrl']

  test('is the Kindle cover first, then the photo, then the publisher’s', () => {
    expect(
      coverSourcesOf({ kindleCoverUrl: kindle, coverPath: photo, publishedCoverUrl: publisher }),
    ).toEqual({ publishedCoverUrl: kindle })
    expect(coverSourcesOf({ coverPath: photo, publishedCoverUrl: publisher })).toEqual({
      coverPath: photo,
      publishedCoverUrl: publisher,
    })
    expect(coverSourcesOf({})).toEqual({})
  })

  test('is the cover the reader picked before any other', () => {
    const picked = CoverUrl('https://example.com/dune.jpg')
    const all = { kindleCoverUrl: kindle, coverPath: photo, publishedCoverUrl: publisher }
    expect(coverSourcesOf({ ...all, chosenCover: { source: 'url', url: picked } })).toEqual({
      publishedCoverUrl: picked,
    })
    expect(coverSourcesOf({ ...all, chosenCover: { source: 'photo' } })).toEqual({
      coverPath: photo,
    })
  })

  test('falls back to the usual order when the photo picked is gone', () => {
    expect(
      coverSourcesOf({ publishedCoverUrl: publisher, chosenCover: { source: 'photo' } }),
    ).toEqual({ publishedCoverUrl: publisher })
  })
})

describe('the covers offered to the reader', () => {
  const photo = 'covers/r/dune.jpg' as Book['coverPath']
  const kindle = CoverUrl('https://m.media-amazon.com/images/I/kindle.jpg')
  const publisher = CoverUrl('https://covers.openlibrary.org/b/isbn/9782266320481-L.jpg')
  const amazon = CoverUrl('https://m.media-amazon.com/images/P/2266320483.01._SCLZZZZZZZ_.jpg')
  const other = CoverUrl('https://m.media-amazon.com/images/P/2221252306.01._SCLZZZZZZZ_.jpg')
  const pasted = CoverUrl('https://example.com/dune.jpg')

  test('puts the one drawn now first, then the record’s, then what was found', () => {
    expect(
      coverCandidatesOf(
        { kindleCoverUrl: kindle, coverPath: photo, publishedCoverUrl: publisher },
        { amazon, openLibrary: publisher, otherEditions: [other] },
      ),
    ).toEqual([
      { source: 'kindle', url: kindle, current: true },
      { source: 'photo', current: false },
      { source: 'open-library', url: publisher, current: false },
      { source: 'amazon', url: amazon, current: false },
      { source: 'other-edition', url: other, current: false },
    ])
  })

  test('marks the photo current when the book is drawn with it', () => {
    expect(
      coverCandidatesOf({ coverPath: photo, publishedCoverUrl: publisher }, { otherEditions: [] }),
    ).toEqual([
      { source: 'photo', current: true },
      { source: 'open-library', url: publisher, current: false },
    ])
  })

  test('offers a pasted cover as from the web, and first while it is drawn', () => {
    expect(
      coverCandidatesOf(
        { publishedCoverUrl: amazon, chosenCover: { source: 'url', url: pasted } },
        { amazon, otherEditions: [] },
      ),
    ).toEqual([
      { source: 'web', url: pasted, current: true },
      { source: 'amazon', url: amazon, current: false },
    ])
  })

  test('offers nothing for a book no source knows', () => {
    expect(coverCandidatesOf({}, { otherEditions: [] })).toEqual([])
  })

  test('offers the French booksellers’ cover as a web one', () => {
    const epagine = CoverUrl('https://images.epagine.fr/273/9782374343273_1_75.jpg')
    expect(coverCandidatesOf({}, { epagine, otherEditions: [] })).toEqual([
      { source: 'web', url: epagine, current: false },
    ])
  })
})

describe('what a record keeps of its Kindle title', () => {
  const linked = {
    kindleAsin: 'B0G26NZ911' as Book['kindleAsin'],
    kindleCoverUrl: 'https://m.media-amazon.com/dune.jpg' as Book['kindleCoverUrl'],
  }

  test('is all of it while the book is held on a screen, none of it once not', () => {
    expect(kindleLinkUnder(linked, ['print', 'digital'])).toEqual(linked)
    expect(kindleLinkUnder(linked, ['print'])).toEqual({
      kindleAsin: undefined,
      kindleCoverUrl: undefined,
    })
  })
})

describe('sameAuthor', () => {
  test('a last name alone, as a spine prints it, is the author', () => {
    expect(sameAuthor('Barjavel', 'René Barjavel')).toBe(true)
    expect(sameAuthor('LE GUIN', 'Ursula K. Le Guin')).toBe(true)
  })

  test('a first name misread by a letter is still the author', () => {
    expect(sameAuthor('ILLIAM GIBSON', 'William Gibson')).toBe(true)
  })

  test('another first name, or another last name, is another author', () => {
    expect(sameAuthor('Brian Herbert', 'Frank Herbert')).toBe(false)
    expect(sameAuthor('René Barjavel', 'René Goscinny')).toBe(false)
  })

  test('a missing author only agrees with another missing one', () => {
    expect(sameAuthor(undefined, '')).toBe(true)
    expect(sameAuthor(undefined, 'Frank Herbert')).toBe(false)
  })
})

describe('keepsStory', () => {
  const library = [
    { title: 'La nuit des temps', authors: ['René Barjavel'] },
    { title: 'Neuromancien', authors: ['William Gibson'] },
  ]

  test('a spine read differently from the record is a story already kept', () => {
    expect(keepsStory(library, { title: 'La Nuit des temps', author: 'Barjavel' })).toBe(true)
    expect(keepsStory(library, { title: 'NEUROMANCIEN', author: 'ILLIAM GIBSON' })).toBe(true)
  })

  test('another title by the same author is not', () => {
    expect(keepsStory(library, { title: 'Ravage', author: 'Barjavel' })).toBe(false)
  })
})

describe('titleWithoutAuthor', () => {
  const damasio = ['Alain Damasio']
  const bare = (title: string, authors: string[]) => titleWithoutAuthor(title, authors)

  test('drops one of its authors named after, before or in brackets', () => {
    expect(bare('La Horde du Contrevent — Alain Damasio', damasio)).toBe('La Horde du Contrevent')
    expect(bare('Damasio - La Horde du Contrevent', damasio)).toBe('La Horde du Contrevent')
    expect(bare('La Horde du Contrevent (Alain Damasio)', damasio)).toBe('La Horde du Contrevent')
  })

  test('keeps a dash, or brackets, holding no author of the book', () => {
    expect(bare('Dune — Le Messie', ['Frank Herbert'])).toBe('Dune — Le Messie')
    expect(bare('Les Furtifs (édition poche)', damasio)).toBe('Les Furtifs (édition poche)')
    expect(bare('Dune — Le Messie — Frank Herbert', ['Brian Herbert'])).toBe(
      'Dune — Le Messie — Frank Herbert',
    )
  })

  test('keeps a comma or a colon, and a title that is nothing but its author', () => {
    expect(bare('Moi, Christiane F.', ['Christiane F.'])).toBe('Moi, Christiane F.')
    expect(bare('Alain Damasio', damasio)).toBe('Alain Damasio')
  })
})

describe('mendedNames', () => {
  const misread = {
    title: BookTitle('La vall ée de la peur'),
    authors: [AuthorName('Henri L üvenbruck'), AuthorName('Conan Doyle')],
    publisher: Publisher('Le Livre de Po che'),
  }

  test('takes the spelling a lookup found whole for every name misread with a space', () => {
    expect(
      mendedNames(misread, {
        title: BookTitle('La Vallée de la peur'),
        authors: [AuthorName('Henri Lœvenbruck'), AuthorName('Arthur Conan Doyle')],
        publisher: Publisher('Le Livre de Poche'),
      }),
    ).toEqual({
      title: BookTitle('La Vallée de la peur'),
      authors: [AuthorName('Henri Lœvenbruck'), AuthorName('Conan Doyle')],
      publisher: Publisher('Le Livre de Poche'),
    })
  })

  test('places the book in its saga again when its name or its first author is mended', () => {
    const series = {
      id: seriesIdOf(SagaKey('le-myst-ere--gaston-leroux')),
      saga: SagaKey('le-myst-ere--gaston-leroux'),
      name: SeriesName('Rouletabille'),
      volume: VolumeNumber(1),
      kind: 'main' as const,
    }
    const held = { ...misread, series: { ...series, name: SeriesName('Rouleta bille') } }
    expect(mendedNames(held, { series: { name: SeriesName('Rouletabille') } })).toEqual({
      series: { name: SeriesName('Rouletabille'), volume: VolumeNumber(1) },
    })
    expect(
      mendedNames({ ...misread, series }, { authors: [AuthorName('Henri Lœvenbruck')] }),
    ).toEqual({
      authors: [AuthorName('Henri Lœvenbruck'), AuthorName('Conan Doyle')],
      series: { name: SeriesName('Rouletabille'), volume: VolumeNumber(1) },
    })
  })

  test('keeps the names the lookup spells otherwise', () => {
    const held = { title: BookTitle('Dune'), authors: [AuthorName('Frank Herbert')] }
    expect(
      mendedNames(held, {
        title: BookTitle('Dune Messiah'),
        authors: [AuthorName('Brian Herbert')],
      }),
    ).toEqual({})
    expect(mendedNames(held, { title: BookTitle('DUNE') })).toEqual({})
    expect(mendedNames(held, { title: '' })).toEqual({})
  })
})

describe('formatNamedByLookup', () => {
  test('lets a lookup file as drawn a book the cover left printed or unsettled', () => {
    expect(formatNamedByLookup('book', 'manga')).toBe('manga')
    expect(formatNamedByLookup(undefined, 'bande-dessinee')).toBe('bande-dessinee')
  })
  test('keeps what the cover told apart', () => {
    expect(formatNamedByLookup('audiobook', 'manga')).toBe('audiobook')
    expect(formatNamedByLookup('comic', 'manga')).toBe('comic')
  })
  test('takes nothing but a drawn format', () => {
    expect(formatNamedByLookup('book', 'book')).toBe('book')
    expect(formatNamedByLookup(undefined, null)).toBeUndefined()
    expect(formatNamedByLookup(undefined, 'novel')).toBeUndefined()
  })
})

describe('formatSettledBySubgenres', () => {
  test('a book filed under a format becomes that format, the subgenre dropped', () => {
    expect(formatSettledBySubgenres('book', ['Space Opera', 'Bande Dessinée'])).toEqual({
      format: 'bande-dessinee',
      subgenres: ['Space Opera'],
    })
    expect(formatSettledBySubgenres(undefined, ['BD'])).toEqual({
      format: 'bande-dessinee',
      subgenres: [],
    })
    expect(formatSettledBySubgenres('book', ['Shōnen', 'Manga']).format).toBe('manga')
    expect(formatSettledBySubgenres('book', ['Comics']).format).toBe('comic')
  })

  test('a format read on the cover other than a book is kept', () => {
    expect(formatSettledBySubgenres('manga', ['Bande dessinée'])).toEqual({
      format: 'manga',
      subgenres: ['Bande dessinée'],
    })
    expect(formatSettledBySubgenres('audiobook', ['Manga']).format).toBe('audiobook')
  })

  test('subgenres that name no format change nothing', () => {
    expect(formatSettledBySubgenres('book', ['Dark Fantasy'])).toEqual({
      format: 'book',
      subgenres: ['Dark Fantasy'],
    })
    expect(formatSettledBySubgenres(undefined, ['Mangaka']).format).toBeUndefined()
  })
})

describe('a Kindle position', () => {
  const underWay = { status: 'reading', pageCount: 500 } as const
  const atPage = (page: number) => page * KINDLE_POSITIONS_PER_PAGE

  test('stands for a page, short of the last one', () => {
    expect(pageAtKindlePosition(atPage(129), 960)).toBe(129)
    expect(pageAtKindlePosition(atPage(700), 500)).toBe(499)
    expect(pageAtKindlePosition(10, 500)).toBeUndefined()
  })

  test('changes nothing where the Kindle has not moved and a page is known', () => {
    const book = { ...underWay, kindlePosition: atPage(50), currentPage: 80 } as never
    expect(kindleMoveOf(book, atPage(50))).toBeUndefined()
  })

  test('takes the page over when it moves, either way', () => {
    const book = { ...underWay, kindlePosition: atPage(50), currentPage: 80 } as never
    expect(kindleMoveOf(book, atPage(60))).toEqual({ status: 'reading', page: 60 })
    expect(kindleMoveOf(book, atPage(40))).toEqual({ status: 'reading', page: 40 })
  })

  test('takes a book off the pile only by reading on', () => {
    const pile = { status: 'to-read', pageCount: 500 } as never
    expect(kindleMoveOf(pile, atPage(50))).toEqual({ status: 'to-read' })
    const known = { status: 'to-read', pageCount: 500, kindlePosition: atPage(50) } as never
    expect(kindleMoveOf(known, atPage(60))).toEqual({ status: 'reading', page: 60 })
  })
})

describe('isbn10Of', () => {
  test('drops the 978 prefix and recomputes the check digit', () => {
    expect(isbn10Of(Isbn13('9782070612758'))).toBe('2070612759')
  })

  test('writes a check digit of ten as X', () => {
    expect(isbn10Of(Isbn13('9781000000016'))).toBe('100000001X')
  })

  test('has nothing for a 979 ISBN, which never had an ISBN-10', () => {
    expect(isbn10Of(Isbn13('9791032705278'))).toBeUndefined()
  })
})

const activityDay = (n: number) => new Date(Date.UTC(2026, 8, n))

describe('lastActivityOf', () => {
  // A page reached and a listening position moved by the nightly sync are
  // the reader's acts too.
  test('takes the latest of every act the record carries', () => {
    expect(
      lastActivityOf({
        addedAt: activityDay(1),
        startedAt: activityDay(3),
        statusChangedAt: activityDay(3),
        currentPageAt: activityDay(7),
        listenedAt: activityDay(9),
      }),
    ).toEqual(activityDay(9))
  })

  // `updatedAt` moves on every write, a catalogue pass or a cover fill
  // included: a book rewritten in the background is not a book read.
  test("ignores a write that was not the reader's", () => {
    expect(
      lastActivityOf({
        addedAt: activityDay(1),
        startedAt: activityDay(3),
        updatedAt: activityDay(20),
      } as Parameters<typeof lastActivityOf>[0]),
    ).toEqual(activityDay(3))
  })

  test('falls back to the day it was added on a record with no other stamp', () => {
    expect(lastActivityOf({ addedAt: activityDay(2) })).toEqual(activityDay(2))
  })
})

describe('lastFinishedOf', () => {
  test('picks the book read with the latest finishing date', () => {
    const books = [
      { title: 'earlier', status: 'read' as const, finishedAt: activityDay(3) },
      { title: 'latest', status: 'read' as const, finishedAt: activityDay(9) },
      { title: 'in progress', status: 'reading' as const },
    ]
    expect(lastFinishedOf(books)?.title).toBe('latest')
  })

  // A book filed as read with no date says nothing about when.
  test('answers nothing when no book read carries its date', () => {
    expect(lastFinishedOf([{ status: 'read' as const }, { status: 'to-read' as const }])).toBe(
      undefined,
    )
  })
})

describe('recentActivityOf', () => {
  test('names one book per kind, in the order the friends list draws them', () => {
    const books = [
      {
        title: 'dropped',
        status: 'dropped' as const,
        addedAt: activityDay(1),
        statusChangedAt: activityDay(6),
      },
      {
        title: 'hearted',
        status: 'read' as const,
        addedAt: activityDay(2),
        favorite: true,
        favoritedAt: activityDay(7),
      },
      {
        title: 'finished',
        status: 'read' as const,
        addedAt: activityDay(3),
        finishedAt: activityDay(8),
      },
      {
        title: 'reading',
        status: 'reading' as const,
        addedAt: activityDay(4),
        startedAt: activityDay(9),
      },
      { title: 'added', status: 'to-read' as const, addedAt: activityDay(10) },
    ]
    expect(recentActivityOf(books).map(({ kind, at, book }) => [kind, at, book.title])).toEqual([
      ['reading', activityDay(9), 'reading'],
      ['read', activityDay(8), 'finished'],
      ['hearted', activityDay(7), 'hearted'],
      ['added', activityDay(10), 'added'],
      ['dropped', activityDay(6), 'dropped'],
    ])
  })

  // The book in progress is the one the dashboard leads with: the recording
  // last listened to, not the one whose status was put right last.
  test('names in progress the book last listened to', () => {
    const books = [
      {
        title: 'listened to',
        status: 'reading' as const,
        addedAt: activityDay(1),
        startedAt: activityDay(2),
        listenedAt: activityDay(8),
      },
      {
        title: 'status put right',
        status: 'reading' as const,
        addedAt: activityDay(1),
        startedAt: activityDay(9),
        listenedAt: activityDay(3),
        updatedAt: activityDay(9),
        statusChangedAt: activityDay(9),
      },
    ]
    const [inProgress] = recentActivityOf(books)
    expect(inProgress?.kind).toBe('reading')
    expect(inProgress?.at).toEqual(activityDay(8))
    expect(inProgress?.book.title).toBe('listened to')
  })

  // A heart given before the date was kept says nothing about when.
  test('leaves out a kind with no book, and a heart with no date', () => {
    const books = [{ status: 'read' as const, addedAt: activityDay(2), favorite: true }]
    expect(recentActivityOf(books).map(({ kind }) => kind)).toEqual(['added'])
  })
})

describe('lastAddedOf', () => {
  test('picks the book shelved last, whatever its status', () => {
    const books = [
      { title: 'earlier', status: 'to-read' as const, addedAt: activityDay(3) },
      { title: 'latest', status: 'read' as const, addedAt: activityDay(9) },
    ]
    expect(lastAddedOf(books)?.title).toBe('latest')
  })

  test('answers nothing on an empty shelf', () => {
    expect(lastAddedOf([])).toBe(undefined)
  })
})

describe('lastDroppedOf', () => {
  test('picks the book whose drop is the latest', () => {
    const books = [
      {
        title: 'earlier',
        status: 'dropped' as const,
        addedAt: activityDay(1),
        statusChangedAt: activityDay(4),
      },
      {
        title: 'latest',
        status: 'dropped' as const,
        addedAt: activityDay(2),
        statusChangedAt: activityDay(8),
      },
      { title: 'in progress', status: 'reading' as const, addedAt: activityDay(9) },
    ]
    expect(lastDroppedOf(books)?.title).toBe('latest')
  })

  test('answers nothing when no book was dropped', () => {
    expect(lastDroppedOf([{ status: 'read' as const, addedAt: activityDay(1) }])).toBe(undefined)
  })
})

describe('isbnsInLanguage', () => {
  // Le Petit Prince: an English, a French and a Japanese edition, and an ISBN-10.
  const work = ['9780156012195', '9782070612758', '9784001156768', '2070612759', '9791030703184']

  test('keeps the editions published in the language, in their order', () => {
    expect(isbnsInLanguage(work, 'fr').map(String)).toEqual(['9782070612758', '9791030703184'])
    expect(isbnsInLanguage(work, 'en').map(String)).toEqual(['9780156012195'])
  })

  test('keeps nothing for a language with no group to trust', () => {
    expect(isbnsInLanguage(work, 'ko')).toEqual([])
  })

  test('drops an ISBN whose check digit does not match', () => {
    expect(isbnsInLanguage(['9782070612750'], 'fr')).toEqual([])
  })
})

describe('languageOfIsbn', () => {
  test('reads the language from the registration group', () => {
    expect(languageOfIsbn('9782070612758')).toBe('fr')
    expect(languageOfIsbn('9791030703184')).toBe('fr')
    expect(languageOfIsbn('9780156012195')).toBe('en')
    expect(languageOfIsbn('9784001156768')).toBe('ja')
    expect(languageOfIsbn('9788652151875')).toBe('sr')
    expect(languageOfIsbn('9789940250805')).toBe('sr')
    expect(languageOfIsbn('9789533040000')).toBe('hr')
    expect(languageOfIsbn('9789500000000')).toBe('es')
  })

  test('says nothing for a group that names no language', () => {
    expect(languageOfIsbn('9786000000000')).toBeUndefined()
  })
})

describe('completedByCatalogue', () => {
  const book = { title: BookTitle('Circé'), authors: [AuthorName('Madeline Miller')] }
  const edition = {
    isbn13: Isbn13('9782253934455'),
    publisher: 'Le Livre de poche',
    pageCount: PageCount(528),
    summary: 'Fille du dieu Hélios…',
  }

  test('fills what the book lacks from the edition the catalogue lists', () => {
    expect(completedByCatalogue(book, edition)).toEqual({
      ...book,
      isbn13: Isbn13('9782253934455'),
      publisher: Publisher('Le Livre de poche'),
      pageCount: PageCount(528),
      synopsis: Synopsis('Fille du dieu Hélios…'),
    })
  })

  test('never overwrites what the screen sent', () => {
    const sent = {
      ...book,
      publisher: Publisher('Gallmeister'),
      pageCount: PageCount(400),
      synopsis: Synopsis('Their own.'),
    }
    expect(completedByCatalogue(sent, edition)).toEqual({ ...sent, isbn13: edition.isbn13 })
  })

  test('leaves the book as it is when no catalogue lists it', () => {
    expect(completedByCatalogue(book, undefined)).toBe(book)
  })

  test('drops a blurb too long to be a synopsis', () => {
    const completed = completedByCatalogue(book, { ...edition, summary: 'x'.repeat(5000) })
    expect(completed.synopsis).toBeUndefined()
  })
})

describe('seeking a cover on opening', () => {
  const now = new Date('2026-12-09T10:00:00Z')
  const bare = { authors: ['Brandon Sanderson'] } as unknown as Parameters<
    typeof coverWorthSeeking
  >[0]

  test('a book drawing the stand-in is sought, one with any cover is not', () => {
    expect(coverWorthSeeking(bare, now)).toBe(true)
    expect(coverWorthSeeking({ ...bare, kindleCoverUrl: 'x' } as typeof bare, now)).toBe(false)
  })

  test('a book with neither ISBN nor author is not sought', () => {
    expect(coverWorthSeeking({ ...bare, authors: [] }, now)).toBe(false)
  })

  test('a miss holds for thirty days', () => {
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)
    expect(coverWorthSeeking({ ...bare, coverSoughtAt: daysAgo(29) }, now)).toBe(false)
    expect(coverWorthSeeking({ ...bare, coverSoughtAt: daysAgo(30) }, now)).toBe(true)
  })
})
