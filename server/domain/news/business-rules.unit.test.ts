import { describe, expect, test } from 'bun:test'
import type { SharedActivity, SharedShelfToday } from '~/domain/analytics/types'
import { AuthorKey } from '~/domain/author/primitives'
import type { AwaitedEditionView } from '~/domain/awaited-edition/types'
import type { Discovery, ShownVolume } from '~/domain/discovery/types'
import type { Friend } from '~/domain/friendship/types'
import {
  feedEventsOf,
  feedPageOf,
  upcomingOf,
  wishlistReleasesOf,
  withFavoriteAuthorsOf,
  yearReleasesOf,
} from '~/domain/news/business-rules'
import type { FollowedSeries } from '~/domain/series/use-case'
import { AuthorName } from '~/domain/shared/primitives'
import type { UserId } from '~/domain/shared/types'

const activity = (
  kind: SharedActivity['kind'],
  title: string,
  at: string,
  rating?: number,
): SharedActivity =>
  ({
    kind,
    at: new Date(at),
    book: { id: `id-${title}`, title, authors: ['Auteur'], format: 'book' },
    ...(rating ? { rating } : {}),
  }) as unknown as SharedActivity

const friend = (id: string, recentActivity: SharedActivity[]): Friend => ({
  userId: id as UserId,
  firstName: id,
  since: new Date('2026-01-01'),
  shelf: { recentActivity } as unknown as SharedShelfToday,
})

describe('feedEventsOf', () => {
  const friends = [
    friend('marc', [
      activity('hearted', 'Arabe', '2026-10-30T09:00:00Z', 5),
      activity('added', 'Bruit', '2026-10-30T10:00:00Z'),
      activity('reading', 'Vagabond', '2026-10-29T10:00:00Z'),
    ]),
    friend('sophie', [activity('reading', 'Vagabond', '2026-10-30T08:00:00Z')]),
    friend('lea', [activity('reading', 'Vagabond', '2026-10-28T08:00:00Z')]),
  ]

  test('merges the friends newest first and leaves out shelving and dropping', () => {
    const events = feedEventsOf(friends, new Set())
    expect(events.map((event) => event.id)).toEqual([
      'marc~loved~id-Arabe',
      'sophie~started~id-Vagabond',
      'marc~started~id-Vagabond',
      'lea~started~id-Vagabond',
    ])
  })

  test('dates a book in progress on the day it was started, not the last page read', () => {
    const events = feedEventsOf(
      [
        friend('lamia', [
          {
            ...activity('reading', 'Maison', '2026-11-01T03:30:00Z'),
            startedAt: new Date('2026-10-26T08:49:00Z'),
          },
        ]),
      ],
      new Set(),
    )
    expect(events[0]?.at).toEqual(new Date('2026-10-26T08:49:00Z'))
  })

  test('carries the stars and counts the other friends who started the same story', () => {
    const events = feedEventsOf(friends, new Set())
    expect(events[0]?.rating).toBe(5 as never)
    expect(events[1]?.alsoStartedBy).toBe(2)
    expect(events[0]?.alsoStartedBy).toBe(0)
  })

  test('tells a finish the friend also hearted once, as the heart', () => {
    const events = feedEventsOf(
      [
        friend('marc', [
          activity('read', 'Arabe', '2026-10-30T09:00:00Z', 5),
          activity('hearted', 'Arabe', '2026-10-30T09:00:00Z', 5),
        ]),
      ],
      new Set(),
    )
    expect(events.map((event) => event.kind)).toEqual(['loved'])
  })

  test('marks the stories the reader holds', () => {
    const events = feedEventsOf(friends, new Set(['arabe--auteur']))
    expect(events[0]?.inLibrary).toBe(true)
    expect(events[1]?.inLibrary).toBe(false)
  })
})

describe('feedPageOf', () => {
  const events = feedEventsOf(
    [
      friend('a', [
        activity('reading', 'One', '2026-10-30T10:00:00Z'),
        activity('read', 'Two', '2026-10-30T09:00:00Z'),
        activity('hearted', 'Three', '2026-10-30T08:00:00Z'),
      ]),
    ],
    new Set(),
  )

  test('pages with a cursor and ends without one', () => {
    const first = feedPageOf(events, 2)
    expect(first.events).toHaveLength(2)
    expect(first.nextCursor).toBeDefined()
    const second = feedPageOf(events, 2, first.nextCursor)
    expect(second.events.map((event) => event.kind)).toEqual(['loved'])
    expect(second.nextCursor).toBeUndefined()
  })

  test('restarts from the top on a cursor it cannot read', () => {
    expect(feedPageOf(events, 5, 'nonsense').events).toHaveLength(3)
  })
})

describe('upcomingOf', () => {
  const discovery = {
    sagas: [
      {
        series: {
          saga: 'red-rising',
          name: 'Red Rising',
          author: 'Pierce Brown',
          books: [{ format: 'book' }],
          opinion: { rating: 5, favorite: true },
        },
        next: {
          number: 6,
          title: 'Light Bringer',
          date: '2026-12-18',
          saga: { seriesId: 'red-rising', name: 'Red Rising', language: 'en' },
        },
        missing: [],
        recent: [],
        watched: true,
      },
    ],
    authors: [
      {
        author: { key: 'andy-weir', name: 'Andy Weir', favorite: false, books: [] },
        next: { title: 'Nouveau roman' },
        recent: [],
        sagas: [],
        awaited: [
          {
            id: 'a1',
            state: 'announced',
            source: { title: 'Les Portes de pierre', authors: ['Patrick Rothfuss'] },
            found: { title: 'Les Portes de pierre' },
          },
          { id: 'a2', state: 'unannounced', source: { title: 'Rien', authors: [] } },
        ],
      },
    ],
    unwatched: 0,
    followed: 2,
  } as unknown as Discovery

  test('merges the follows, the soonest first and the undated last', () => {
    const releases = upcomingOf([{ format: 'book', discovery }])
    expect(releases.map((release) => String(release.title))).toEqual([
      'Light Bringer',
      'Nouveau roman',
      'Les Portes de pierre',
    ])
    expect(releases[0]?.sagaFavorite).toBe(true)
    expect(releases[0]?.date).toBe('2026-12-18' as never)
    expect(releases[1]?.date).toBeUndefined()
  })

  test('draws a recording in the audiobook format and lists a story once', () => {
    const releases = upcomingOf([
      { format: 'book', discovery },
      { format: 'audiobook', discovery },
    ])
    expect(releases.filter((release) => String(release.title) === 'Light Bringer')).toHaveLength(2)
    expect(releases.map((release) => release.format)).toContain('audiobook')
  })
})

describe('the format of an upcoming release', () => {
  const sagaRow = (books: object[]) => ({
    series: { saga: 'nausicaa', name: 'Nausicaä', books },
    next: {
      number: 8,
      title: 'Tome 8',
      date: '2026-12-18',
      saga: { seriesId: 'nausicaa', name: 'Nausicaä', language: 'fr' },
    },
    missing: [],
    recent: [],
    watched: true,
  })
  const authorRow = (next: object, books: object[]) => ({
    author: { key: 'miyazaki', name: 'Miyazaki', favorite: false, books },
    next,
    recent: [],
    sagas: [],
    awaited: [],
  })
  const formatsOf = (sagas: object[], authors: object[]) =>
    upcomingOf([
      {
        format: 'book',
        discovery: { sagas, authors, unwatched: 0, followed: 1 } as unknown as Discovery,
      },
    ]).map((release) => release.format)

  test('takes a saga as drawn from any volume known as drawn', () => {
    const shelf = [{ format: 'book' }, { format: 'manga' }]
    expect(formatsOf([sagaRow(shelf)], [])).toEqual(['manga'])
  })

  test('prefers what the web says of an author’s work to what they mostly write', () => {
    const novelist = [{ format: 'book' }, { format: 'book' }]
    expect(
      formatsOf([], [authorRow({ title: 'Album', format: 'bande-dessinee' }, novelist)]),
    ).toEqual(['bande-dessinee'])
  })

  test('falls back on what an author mostly writes, not on their first book', () => {
    const shelf = [{ format: 'audiobook' }, { format: 'manga' }, { format: 'manga' }]
    expect(formatsOf([], [authorRow({ title: 'Inédit' }, shelf)])).toEqual(['manga'])
    const novelist = [{ format: 'comic' }, { format: 'book' }, { format: 'book' }]
    expect(formatsOf([], [authorRow({ title: 'Inédit' }, novelist)])).toEqual(['book'])
  })

  test('keeps the drawn format of an edition awaited', () => {
    const awaited = {
      id: 'a1',
      state: 'announced',
      source: { title: 'Blacksad', authors: ['Díaz Canales'], drawnFormat: 'bande-dessinee' },
    }
    const row = { ...authorRow({}, []), next: undefined, awaited: [awaited] }
    expect(formatsOf([], [row])).toEqual(['bande-dessinee'])
  })

  test('lists the waits nothing announced yet, undated, and an announced one once', () => {
    const waiting = (
      id: string,
      title: string,
      state: AwaitedEditionView['state'],
      date?: string,
    ) =>
      ({
        id,
        format: 'book',
        state,
        source: { title, authors: ['Díaz Canales'] },
        ...(date ? { found: { title, date } } : {}),
      }) as unknown as AwaitedEditionView
    const announced = waiting('a1', 'Blacksad', 'announced', '2026-12-01')
    const row = { ...authorRow({}, []), next: undefined, awaited: [announced] }
    const releases = upcomingOf(
      [{ format: 'book', discovery: { sagas: [], authors: [row] } as unknown as Discovery }],
      [],
      [announced, waiting('a2', 'Le Problème à trois corps', 'unannounced')],
    )
    expect(releases.map(({ id, date }) => [id, date])).toEqual([
      ['awaited~a1', '2026-12-01'],
      ['awaited~a2', undefined],
    ])
  })

  test('draws a recording as one whatever the saga is', () => {
    const releases = upcomingOf([
      {
        format: 'audiobook',
        discovery: {
          sagas: [sagaRow([{ format: 'manga' }])],
          authors: [],
          unwatched: 0,
          followed: 1,
        } as unknown as Discovery,
      },
    ])
    expect(releases.map((release) => release.format)).toEqual(['audiobook'])
  })
})

describe('yearReleasesOf', () => {
  const today = '2026-11-01'
  const awaited = (title: string, state: AwaitedEditionView['state'], date?: string) =>
    ({
      id: title,
      format: 'book',
      state,
      source: { title, authors: ['Auteur'] },
      found: { title, ...(date ? { date } : {}) },
    }) as unknown as AwaitedEditionView
  const series = { saga: 'dune', name: 'Dune', books: [] } as unknown as FollowedSeries

  test('keeps the awaited editions out this year, month-dated ones included', () => {
    const releases = yearReleasesOf(
      [],
      [
        awaited('Out', 'available', '2026-03-12'),
        awaited('Out in a month', 'available', '2026-06'),
        awaited('Last year', 'available', '2025-11-02'),
        awaited('Coming', 'announced', '2026-12-01'),
      ],
      today,
    )
    expect(releases.map((release) => String(release.title))).toEqual(['Out in a month', 'Out'])
  })

  test('lists a saga volume as a saga release, the newest first', () => {
    const releases = yearReleasesOf(
      [
        {
          series,
          volume: {
            number: 2,
            title: 'Two',
            date: '2026-02-01',
            saga: { seriesId: 'two', name: 'Two', language: 'fr' },
          } as unknown as ShownVolume,
          format: 'book',
        },
      ],
      [awaited('Out', 'available', '2026-03-12')],
      today,
    )
    expect(releases.map((release) => [release.source, String(release.title)])).toEqual([
      ['awaited', 'Out'],
      ['saga', 'Two'],
    ])
  })
})

describe('wishlistReleasesOf', () => {
  const today = '2026-11-18'
  const awaited = (
    title: string,
    state: AwaitedEditionView['state'],
    date: string | undefined,
    awaitedAt = '2026-01-10T09:00:00Z',
  ) =>
    ({
      id: title,
      format: 'book',
      state,
      awaitedAt: new Date(awaitedAt),
      source: { title, authors: ['Auteur'] },
      ...(state === 'unannounced' ? {} : { found: { title, ...(date ? { date } : {}) } }),
    }) as unknown as AwaitedEditionView
  const titles = (views: AwaitedEditionView[]) =>
    wishlistReleasesOf(views, today).map((release) => String(release.title))

  test('lists what is to come, then what came out lately, then what was out when asked', () => {
    expect(
      titles([
        awaited('Found at once', 'available', '2025-06-01', '2026-11-12T09:00:00Z'),
        awaited('Out lately', 'available', '2026-11-06'),
        awaited('Out earlier lately', 'available', '2026-10-25'),
        awaited('Third', 'announced', '2026-12-03'),
        awaited('Second', 'announced', '2026-12-02'),
        awaited('Next month', 'announced', '2027-01'),
      ]),
    ).toEqual([
      'Second',
      'Third',
      'Next month',
      'Out lately',
      'Out earlier lately',
      'Found at once',
    ])
  })

  test('leaves out the undated, whether nothing was found or no date was', () => {
    expect(
      titles([
        awaited('Checking', 'unannounced', undefined),
        awaited('Undated', 'announced', undefined),
        awaited('Dated', 'announced', '2026-12-02'),
      ]),
    ).toEqual(['Dated'])
  })

  test('drops what came out over thirty days ago, unless asked for in the last thirty', () => {
    expect(
      titles([
        awaited('Old', 'available', '2026-09-01', '2026-08-01T09:00:00Z'),
        awaited('Asked long ago', 'available', '2025-01-01', '2026-10-01T09:00:00Z'),
        awaited('Asked lately', 'available', '2025-01-01', '2026-11-01T09:00:00Z'),
        awaited('Out after it was asked', 'available', '2026-10-01', '2026-09-20T09:00:00Z'),
      ]),
    ).toEqual(['Asked lately'])
  })

  test('lists the editions found at once the latest asked first', () => {
    expect(
      titles([
        awaited('Asked first', 'available', '2024-01-01', '2026-11-01T09:00:00Z'),
        awaited('Asked last', 'available', '2024-01-01', '2026-11-15T09:00:00Z'),
      ]),
    ).toEqual(['Asked last', 'Asked first'])
  })
})

describe('withFavoriteAuthorsOf', () => {
  const hearted = new Set([AuthorKey('adrian-tchaikovsky')])
  const base = { format: 'book' as const, sagaFavorite: false }

  test("marks a hearted author's release whatever brought it in, by the names it credits", () => {
    const [saga, awaited, other] = withFavoriteAuthorsOf(
      [
        { ...base, id: 's', source: 'saga', authors: [AuthorName('Adrian Tchaikovsky')] },
        { ...base, id: 'a', source: 'awaited', authors: [AuthorName('Adrian TCHAIKOVSKY')] },
        { ...base, id: 'o', source: 'saga', authors: [AuthorName('Zogarth')] },
      ],
      hearted,
    )
    expect(saga?.favoriteAuthor).toBe(true)
    expect(awaited?.favoriteAuthor).toBe(true)
    expect(other?.favoriteAuthor).toBe(false)
  })

  test("the author a watch names takes the reader's heart as it stands now", () => {
    const [stale, unhearted] = withFavoriteAuthorsOf(
      [
        {
          ...base,
          id: 'w',
          source: 'author',
          authors: [],
          author: {
            key: AuthorKey('adrian-tchaikovsky'),
            name: AuthorName('A. T.'),
            favorite: false,
          },
        },
        {
          ...base,
          id: 'x',
          source: 'author',
          authors: [],
          author: { key: AuthorKey('zogarth'), name: AuthorName('Zogarth'), favorite: true },
        },
      ],
      hearted,
    )
    expect(stale?.favoriteAuthor).toBe(true)
    expect(stale?.author?.favorite).toBe(true)
    expect(unhearted?.favoriteAuthor).toBe(false)
    expect(unhearted?.author?.favorite).toBe(false)
  })
})
