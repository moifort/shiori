import { describe, expect, test } from 'bun:test'
import { CoverUrl } from '~/domain/book/primitives'
import {
  cataloguesOf,
  compareWithinSeries,
  editionOf,
  followedSagasOf,
  followedStateOf,
  genreOf,
  inCatalogueOrder,
  inLovedOrder,
  inTabOrder,
  isForthcoming,
  isHeldVolumeForthcoming,
  isRecentMiss,
  keepingCorrections,
  keepingReleases,
  matchingFilter,
  mayRecatalogue,
  numberInCatalogue,
  progressOf,
  provisionalCatalogueOf,
  publishedSpineOf,
  RECATALOGUE_COOLDOWN_MS,
  releaseOf,
  splitBySpine,
  stateOf,
  withBareTitles,
  withCorrection,
  withoutDuplicateVolumes,
  withReleases,
  withShelvedVolumes,
} from '~/domain/series/business-rules'
import {
  ReleaseDate,
  SagaKey,
  SeriesDescription,
  SeriesName,
  seriesIdOf,
  VolumeNumber,
} from '~/domain/series/primitives'
import type { Series, Volume } from '~/domain/series/types'
import { AuthorName, BookTitle, StarRating, Year } from '~/domain/shared/primitives'

const THIS_YEAR = Year(2026)

const volume = (partial: Omit<Partial<Volume>, 'title'> & { title: string }): Volume => ({
  title: BookTitle(partial.title),
  kind: partial.kind ?? 'main',
  number: partial.number,
  publishedIn: partial.publishedIn,
  releases: partial.releases,
  covers: partial.covers,
})

const saga = (volumes: Volume[]): Series => ({
  id: seriesIdOf(SagaKey('saga--author')),
  saga: SagaKey('saga--author'),
  name: SeriesName('Saga'),
  author: AuthorName('Author'),
  volumes,
  catalogedAt: new Date('2026-01-01'),
})

describe('stateOf', () => {
  test('is complete once every published volume has been read', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) }),
      volume({ title: 'Two', number: VolumeNumber(2), publishedIn: Year(2022) }),
    ])
    expect(stateOf(series, new Set([1, 2]), THIS_YEAR)).toBe('complete')
  })

  test('stays in progress while a published volume is unread', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) }),
      volume({ title: 'Two', number: VolumeNumber(2), publishedIn: Year(2022) }),
    ])
    expect(stateOf(series, new Set([1]), THIS_YEAR)).toBe('in-progress')
  })

  // A reader who is up to date on a running saga has finished it as far as the
  // world is concerned. Holding the saga open because book 3 is announced for
  // next year would tell them they are behind on a book nobody can read.
  test('an announced but unpublished volume does not hold the saga open', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) }),
      volume({ title: 'Three', number: VolumeNumber(3), publishedIn: Year(2030) }),
    ])
    expect(stateOf(series, new Set([1]), THIS_YEAR)).toBe('complete')
  })

  // "Complete" would read as an achievement where nothing was achieved.
  test('a saga with nothing published yet is in progress, not complete', () => {
    const series = saga([
      volume({ title: 'Soon', number: VolumeNumber(1), publishedIn: Year(2030) }),
    ])
    expect(stateOf(series, new Set(), THIS_YEAR)).toBe('in-progress')
  })

  // The same yardstick as the ring beside it: a saga whose four main volumes
  // are read was labelled "in progress" on an unread novella, next to a ring
  // that said four out of four.
  test('is complete once the main spine is read, whatever the related works', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Two', number: VolumeNumber(2) }),
      volume({ title: 'Side story', kind: 'novella' }),
      volume({ title: 'Prequel', number: VolumeNumber(3), kind: 'prequel' }),
    ])
    expect(stateOf(series, new Set([1, 2]), THIS_YEAR)).toBe('complete')
  })
})

describe('inCatalogueOrder', () => {
  test('puts the numbered spine first, ascending, then what orbits it', () => {
    const ordered = inCatalogueOrder([
      volume({ title: 'Companion', kind: 'companion' }),
      volume({ title: 'Two', number: VolumeNumber(2) }),
      volume({ title: 'Prequel', kind: 'prequel' }),
      volume({ title: 'One', number: VolumeNumber(1) }),
    ])
    expect(ordered.map((entry) => String(entry.title))).toEqual([
      'One',
      'Two',
      'Prequel',
      'Companion',
    ])
  })

  test('falls back to title so two unnumbered entries keep a stable order', () => {
    const ordered = inCatalogueOrder([
      volume({ title: 'Beta', kind: 'novella' }),
      volume({ title: 'Alpha', kind: 'novella' }),
    ])
    expect(ordered.map((entry) => String(entry.title))).toEqual(['Alpha', 'Beta'])
  })
})

describe('splitBySpine', () => {
  test('separates the main story from its related works', () => {
    const { spine, relatedWorks } = splitBySpine(
      saga([
        volume({ title: 'One', number: VolumeNumber(1) }),
        volume({ title: 'Side story', kind: 'spin-off' }),
        volume({ title: 'Atlas', kind: 'companion' }),
      ]),
    )
    expect(spine.map((entry) => String(entry.title))).toEqual(['One'])
    expect(relatedWorks.map((entry) => String(entry.title))).toEqual(['Side story', 'Atlas'])
  })
})

describe('followedSagasOf', () => {
  const volumeOf = (title: string, series?: { id: string; name: string }) => ({
    title,
    authors: [AuthorName('Frank Herbert')],
    series: series && {
      id: seriesIdOf(SagaKey(series.id), 'fr'),
      saga: SagaKey(series.id),
      name: SeriesName(series.name),
    },
  })

  const DUNE = { id: 'dune--frank-herbert', name: 'Dune' }

  test('gathers the volumes of one saga under it', () => {
    const sagas = followedSagasOf([volumeOf('Dune', DUNE), volumeOf('Le Messie de Dune', DUNE)])
    expect(sagas).toHaveLength(1)
    expect(sagas[0]?.books.map((book) => book.title)).toEqual(['Dune', 'Le Messie de Dune'])
  })

  // The defect this rule exists to fix: an Audible import and a book added by
  // hand write a membership without ever calling the model, so a reading that
  // started from the catalogue found nothing and the Series tab stayed empty.
  test('follows a saga the catalogue has never heard of', () => {
    expect(followedSagasOf([volumeOf('Dune', DUNE)])[0]).toMatchObject({
      id: `${DUNE.id}~fr`,
      saga: DUNE.id,
    })
  })

  test('ignores a book that belongs to no saga', () => {
    expect(followedSagasOf([volumeOf('Piranesi')])).toEqual([])
  })

  test('answers alphabetically', () => {
    const sagas = followedSagasOf([
      volumeOf('Dune', { id: 'z', name: 'Zorro' }),
      volumeOf('Dune', DUNE),
    ])
    expect(sagas.map((saga) => saga.name)).toEqual([SeriesName('Dune'), SeriesName('Zorro')])
  })

  // The catalogue carries an author; a saga that has no catalogue has to get one
  // from somewhere, and the volumes the reader owns are the only source there is.
  test('takes the author from the first volume that names one', () => {
    expect(followedSagasOf([volumeOf('Dune', DUNE)])[0]?.author).toBe(AuthorName('Frank Herbert'))
  })
})

describe('progressOf', () => {
  test('counts the read volumes of the published spine', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Two', number: VolumeNumber(2) }),
      volume({ title: 'Three', number: VolumeNumber(3) }),
    ])
    expect(progressOf(series, new Set([1, 3]), THIS_YEAR)).toEqual({ readCount: 2, totalCount: 3 })
  })

  // A finished spine must read as finished: a novella and an announced volume
  // would otherwise hold the count below the total for years.
  test('leaves related works and announced volumes out of the count', () => {
    const series = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Next', number: VolumeNumber(2), publishedIn: Year(2030) }),
      volume({ title: 'Side story', kind: 'novella' }),
    ])
    expect(progressOf(series, new Set([1]), THIS_YEAR)).toEqual({ readCount: 1, totalCount: 1 })
  })

  test('has nothing to measure on a catalogue with no numbered volume', () => {
    expect(progressOf(saga([volume({ title: 'Loose' })]), new Set(), THIS_YEAR)).toBeNull()
  })
})

describe('genreOf', () => {
  test('is the genre most volumes carry', () => {
    expect(
      genreOf([{ genre: 'fantasy' }, { genre: 'science-fiction' }, { genre: 'science-fiction' }]),
    ).toBe('science-fiction')
  })

  test('breaks a tie on the volume met first', () => {
    expect(genreOf([{ genre: 'horror' }, { genre: 'fantasy' }])).toBe('horror')
  })

  test('is unknown when no volume has a genre', () => {
    expect(genreOf([{}, {}])).toBeUndefined()
  })
})

describe('followedStateOf', () => {
  const series = saga([volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) })])

  test('is not started while no volume has been opened, catalogue or not', () => {
    expect(followedStateOf(['to-read'], series, new Set(), THIS_YEAR)).toBe('not-started')
    expect(followedStateOf(['to-read', 'to-read'], undefined, new Set(), THIS_YEAR)).toBe(
      'not-started',
    )
  })

  // A saga the reader stopped following is out of every other state, whatever
  // their volumes say: it is neither in progress nor done, it is set aside.
  test('is unfollowed once the reader stopped following it, whatever was read', () => {
    expect(followedStateOf(['reading'], series, new Set(), THIS_YEAR, true)).toBe('unfollowed')
    expect(followedStateOf(['read'], series, new Set([1]), THIS_YEAR, true)).toBe('unfollowed')
    expect(followedStateOf(['to-read'], undefined, new Set(), THIS_YEAR, true)).toBe('unfollowed')
  })

  test('lets the catalogue decide once a volume has been opened', () => {
    expect(followedStateOf(['read'], series, new Set([1]), THIS_YEAR)).toBe('complete')
    expect(followedStateOf(['reading'], series, new Set(), THIS_YEAR)).toBe('in-progress')
  })

  test('is in progress without a catalogue while an owned volume is unread', () => {
    expect(followedStateOf(['read', 'to-read'], undefined, new Set([1]), THIS_YEAR)).toBe(
      'in-progress',
    )
  })

  test('is unknown without a catalogue once every owned volume is read', () => {
    expect(followedStateOf(['read'], undefined, new Set([1]), THIS_YEAR)).toBeNull()
  })
})

describe('inTabOrder', () => {
  const at = (day: number) => new Date(`2026-09-${String(day).padStart(2, '0')}`)

  // Neither genre nor state sections the tab any more: one timeline of sagas.
  test('puts the saga shelved most recently first, whatever its genre or state', () => {
    const sagas = [
      {
        name: 'untouched',
        genre: 'fantasy' as const,
        state: 'not-started' as const,
        shelvedAt: at(20),
      },
      { name: 'older', state: 'in-progress' as const, shelvedAt: at(2) },
      { name: 'done', genre: 'essay' as const, state: 'complete' as const, shelvedAt: at(18) },
      { name: 'newer', state: 'in-progress' as const, shelvedAt: at(10) },
    ]
    expect(inTabOrder(sagas).map((saga) => saga.name)).toEqual([
      'untouched',
      'done',
      'newer',
      'older',
    ])
  })

  test('keeps the incoming order of sagas shelved on the same day', () => {
    const sagas = [
      { name: 'first', shelvedAt: at(5) },
      { name: 'second', shelvedAt: at(5) },
    ]
    expect(inTabOrder(sagas).map((saga) => saga.name)).toEqual(['first', 'second'])
  })
})

describe('withoutDuplicateVolumes', () => {
  // Blood Song came back with Tome 1 and Tome 2 twice each, one per edition.
  test('keeps one main volume per number, the first one given', () => {
    const folded = withoutDuplicateVolumes([
      volume({ title: 'La Voix du sang', number: VolumeNumber(1) }),
      volume({ title: 'Blood Song', number: VolumeNumber(1) }),
      volume({ title: 'Le Seigneur de la tour', number: VolumeNumber(2) }),
      volume({ title: 'Tower Lord', number: VolumeNumber(2) }),
    ])
    expect(folded.map((entry) => String(entry.title))).toEqual([
      'La Voix du sang',
      'Le Seigneur de la tour',
    ])
  })

  test('keeps one entry per kind and title off the numbering', () => {
    const folded = withoutDuplicateVolumes([
      volume({ title: 'Le Loup', kind: 'novella' }),
      volume({ title: 'le loup', kind: 'novella' }),
      volume({ title: 'Le Loup', kind: 'companion' }),
    ])
    expect(folded.map((entry) => entry.kind)).toEqual(['novella', 'companion'])
  })
})

describe('provisionalCatalogueOf', () => {
  const owned = (title: string, number: number) => ({
    title: BookTitle(title),
    authors: [AuthorName('Patrick Rothfuss')],
    series: {
      id: seriesIdOf(SagaKey('kingkiller--rothfuss')),
      saga: SagaKey('kingkiller--rothfuss'),
      name: SeriesName('Kingkiller'),
      volume: VolumeNumber(number),
      kind: 'main' as const,
    },
  })
  const saga = {
    id: seriesIdOf(SagaKey('kingkiller--rothfuss')),
    saga: SagaKey('kingkiller--rothfuss'),
    name: SeriesName('Kingkiller'),
    author: AuthorName('Patrick Rothfuss'),
  }

  // What the reader declared, drawn as a spine: their own volumes at their
  // numbers, and the saga's name standing in for every volume they lack.
  test('lays out the declared number of volumes, the owned ones by their title', () => {
    const catalogue = provisionalCatalogueOf(saga, [owned('La Peur du sage', 2)], VolumeNumber(3))

    expect(catalogue).toMatchObject({
      id: saga.id,
      name: saga.name,
      author: saga.author,
      provisional: true,
      volumes: [
        { number: VolumeNumber(1), title: BookTitle('Kingkiller'), kind: 'main' },
        { number: VolumeNumber(2), title: BookTitle('La Peur du sage'), kind: 'main' },
        { number: VolumeNumber(3), title: BookTitle('Kingkiller'), kind: 'main' },
      ],
    })
    expect(catalogue.description).toBeUndefined()
    expect(catalogue.volumes.every((volume) => volume.publishedIn === undefined)).toBe(true)
  })

  // A count below a volume on the shelf would make that volume vanish from
  // its own saga: the spine runs at least as far as what the reader holds.
  test('runs the spine up to the highest owned volume when the count falls short', () => {
    const catalogue = provisionalCatalogueOf(saga, [owned('Book Five', 5)], VolumeNumber(3))

    expect(catalogue.volumes.map((volume) => Number(volume.number))).toEqual([1, 2, 3, 4, 5])
    expect(catalogue.volumes[4]?.title).toBe(BookTitle('Book Five'))
  })

  test('leaves an unnumbered owned volume off the spine', () => {
    const novella = {
      ...owned('The Slow Regard', 1),
      series: {
        ...owned('The Slow Regard', 1).series,
        volume: undefined,
        kind: 'novella' as const,
      },
    }

    const catalogue = provisionalCatalogueOf(saga, [novella], VolumeNumber(2))

    expect(catalogue.volumes.map((volume) => String(volume.title))).toEqual([
      'Kingkiller',
      'Kingkiller',
    ])
  })
})

describe('cataloguesOf', () => {
  const kingkiller = SagaKey('kingkiller--rothfuss')
  const dune = SagaKey('dune--herbert')
  const volume = (
    saga: Series['saga'],
    name: string,
    title: string,
    number: number,
    language?: 'fr' | 'en',
  ) => ({
    title: BookTitle(title),
    authors: [AuthorName('Someone')],
    ...(language ? { language } : {}),
    series: {
      id: seriesIdOf(saga, language),
      saga,
      name: SeriesName(name),
      volume: VolumeNumber(number),
      kind: 'main' as const,
    },
  })
  const known: Series = {
    id: seriesIdOf(dune),
    saga: dune,
    name: SeriesName('Dune'),
    author: AuthorName('Frank Herbert'),
    volumes: [
      {
        number: VolumeNumber(1),
        title: BookTitle('Dune'),
        publishedIn: Year(1965),
        kind: 'main',
      },
    ],
    catalogedAt: new Date('2026-01-01'),
  }

  // The world's catalogue when there is one, the reader's own count when
  // there is not, and nothing for a saga nobody described or counted.
  test('answers the stored catalogue first, then the declared count, then nothing', () => {
    const catalogues = cataloguesOf(
      [
        volume(dune, 'Dune', 'Dune', 1),
        volume(kingkiller, 'Kingkiller', 'The Name of the Wind', 1),
        volume(SagaKey('other'), 'Other', 'Other', 1),
      ],
      [known],
      [
        { seriesId: dune, volumeCount: VolumeNumber(9) },
        { seriesId: kingkiller, volumeCount: VolumeNumber(3) },
      ],
    )

    expect(catalogues.get(seriesIdOf(dune))).toBe(known)
    expect(catalogues.get(seriesIdOf(kingkiller))).toMatchObject({
      provisional: true,
      author: 'Someone',
    })
    expect(catalogues.get(seriesIdOf(kingkiller))?.volumes).toHaveLength(3)
    expect(catalogues.has(seriesIdOf(SagaKey('other')))).toBe(false)
  })

  test('draws one provisional catalogue per edition of a saga held in two languages', () => {
    const catalogues = cataloguesOf(
      [
        volume(kingkiller, 'Kingkiller', 'Le Nom du vent', 1, 'fr'),
        volume(kingkiller, 'Kingkiller', 'The Name of the Wind', 1, 'en'),
      ],
      [],
      [{ seriesId: kingkiller, volumeCount: VolumeNumber(2) }],
    )

    expect([...catalogues.keys()]).toEqual([
      seriesIdOf(kingkiller, 'en'),
      seriesIdOf(kingkiller, 'fr'),
    ])
    // The count is the work's; each spine is titled from its own edition.
    expect(
      catalogues.get(seriesIdOf(kingkiller, 'fr'))?.volumes.map((volume) => String(volume.title)),
    ).toEqual(['Le Nom du vent', 'Kingkiller'])
    expect(catalogues.get(seriesIdOf(kingkiller, 'en'))).toMatchObject({ language: 'en' })
  })

  test('reads each edition from its own stored catalogue', () => {
    const catalogues = cataloguesOf(
      [volume(dune, 'Dune', 'Dune', 1, 'fr'), volume(dune, 'Dune', 'Dune', 1, 'en')],
      [{ ...known, id: seriesIdOf(dune, 'en'), language: 'en' }],
      [],
    )

    expect([...catalogues.keys()]).toEqual([seriesIdOf(dune, 'en')])
  })

  // A volume out after the saga was catalogued, filed by hand: the stored
  // catalogue does not know it, and the reader's shelf must still show it.
  test('adds to the stored catalogue the owned volumes it does not list', () => {
    const catalogues = cataloguesOf(
      [volume(dune, 'Dune', 'Dune', 1), volume(dune, 'Dune', 'Le Messie de Dune', 2)],
      [known],
      [],
    )

    expect(
      catalogues.get(seriesIdOf(dune))?.volumes.map((volume) => Number(volume.number)),
    ).toEqual([1, 2])
  })
})

describe('withShelvedVolumes', () => {
  const traskman: Series = {
    id: seriesIdOf(SagaKey('caleb-traskman--franck-thilliez--audio')),
    saga: SagaKey('caleb-traskman--franck-thilliez--audio'),
    name: SeriesName('Caleb Traskman'),
    author: AuthorName('Franck Thilliez'),
    volumes: [
      volume({ title: 'Le Manuscrit inachevé', number: VolumeNumber(1), publishedIn: Year(2018) }),
      volume({ title: 'Il était deux fois', number: VolumeNumber(2), publishedIn: Year(2020) }),
      volume({ title: 'Labyrinthes', number: VolumeNumber(3), publishedIn: Year(2022) }),
      volume({ title: 'Hors-série', kind: 'novella' }),
    ],
    catalogedAt: new Date('2026-01-01'),
  }
  const shelved = (title: string, number: number | undefined, kind: Volume['kind'] = 'main') => ({
    title: BookTitle(title),
    series: { volume: number === undefined ? undefined : VolumeNumber(number), kind },
  })

  // The catalogue was written before the fourth volume came out: filed by
  // hand, it vanished from its own saga's strip and the saga read as finished.
  test('adds an owned numbered volume the catalogue does not list, as a main volume', () => {
    const series = withShelvedVolumes(traskman, [
      shelved('Labyrinthes', 3),
      { ...shelved('La Route du diable', 4), firstPublishedIn: Year(2026) },
    ])

    expect(series.volumes.slice(3)).toEqual([
      volume({ title: 'Hors-série', kind: 'novella' }),
      {
        number: VolumeNumber(4),
        title: BookTitle('La Route du diable'),
        publishedIn: Year(2026),
        kind: 'main',
        shelved: true,
      },
    ])
    expect(stateOf(series, new Set([1, 2, 3]), THIS_YEAR)).toBe('in-progress')
  })

  // A catalogue built before one per edition reads a volume past the last one
  // dated in French as not translated yet. The reader holds that volume in
  // French: it is out, and the saga still waits for it to be read.
  test('keeps an owned volume on the spine past the last one its edition dated', () => {
    const dated = (title: string, number: number, release: string) =>
      volume({
        title,
        number: VolumeNumber(number),
        releases: { fr: ReleaseDate(release) },
      })
    const legacy: Series = {
      ...traskman,
      language: 'fr',
      volumes: [
        dated('Le Manuscrit inachevé', 1, '2018-05-03'),
        dated('Il était deux fois', 2, '2020-06-04'),
        dated('Labyrinthes', 3, '2022-05-05'),
      ],
      catalogedAt: new Date('2026-09-27'),
    }
    const series = withShelvedVolumes(legacy, [shelved('La Route du diable', 4)])
    const edition = { language: 'fr' as const, today: '2026-10-20' }

    expect(stateOf(series, new Set([1, 2, 3]), THIS_YEAR, edition)).toBe('in-progress')
    expect(progressOf(series, new Set([1, 2, 3]), THIS_YEAR, edition)).toEqual({
      readCount: 3,
      totalCount: 4,
    })
  })

  test('answers the catalogue itself when it lists every owned volume', () => {
    expect(withShelvedVolumes(traskman, [shelved('Labyrinthes', 3)])).toBe(traskman)
  })

  // Only a number places a volume on the spine: an unnumbered or related book
  // has nowhere to go, and a number held twice is one volume.
  test('leaves out related works and unnumbered volumes, and adds a number once', () => {
    const series = withShelvedVolumes(traskman, [
      shelved('Une nouvelle', undefined, 'novella'),
      shelved('Sans numéro', undefined),
      shelved('Une préquelle', 5, 'prequel'),
      shelved('La Route du diable', 4),
      shelved('La Route du diable (audio)', 4),
    ])

    expect(series.volumes.slice(4).map((volume) => String(volume.title))).toEqual([
      'La Route du diable',
    ])
  })
})

describe('matchingFilter', () => {
  const sagas = [
    { name: 'Dune', state: 'in-progress' as const, favorite: true },
    { name: 'Hyperion', state: 'unfollowed' as const, favorite: true },
    { name: 'Fondation', state: null, favorite: false },
  ]
  const names = (kept: { name: string }[]) => kept.map((saga) => saga.name)

  // The list by date is the whole shelf: a saga set aside stays on it, and
  // has a filter of its own besides.
  test('keeps the sagas set aside in every list that names no state', () => {
    expect(names(matchingFilter(sagas, {}))).toEqual(['Dune', 'Hyperion', 'Fondation'])
    expect(names(matchingFilter(sagas, { favorite: true }))).toEqual(['Dune', 'Hyperion'])
    expect(names(matchingFilter(sagas, { state: 'unfollowed' }))).toEqual(['Hyperion'])
  })

  test('keeps a saga of unknown state with the complete ones', () => {
    expect(names(matchingFilter(sagas, { state: 'complete' }))).toEqual(['Fondation'])
  })
})

describe('release dates per edition', () => {
  const TODAY = '2026-09-24'
  const announced = volume({
    title: 'Five',
    number: VolumeNumber(5),
    publishedIn: Year(2024),
    releases: { en: ReleaseDate('2024-03-01'), fr: ReleaseDate('2026-10-08') },
  })

  test('a volume out in English is still to come in French', () => {
    expect(isForthcoming(announced, THIS_YEAR, { language: 'en', today: TODAY })).toBe(false)
    expect(isForthcoming(announced, THIS_YEAR, { language: 'fr', today: TODAY })).toBe(true)
  })

  test('a month is to come until it is over', () => {
    const month = volume({
      title: 'Six',
      number: VolumeNumber(6),
      releases: { fr: ReleaseDate('2026-09') },
    })
    expect(isForthcoming(month, THIS_YEAR, { language: 'fr', today: TODAY })).toBe(true)
    expect(isForthcoming(month, THIS_YEAR, { language: 'fr', today: '2026-10-01' })).toBe(false)
  })

  test('without a date in that language, the first date anywhere decides, else the year', () => {
    expect(isForthcoming(announced, THIS_YEAR, { language: 'de', today: TODAY })).toBe(false)
    const english = volume({
      title: 'Six',
      number: VolumeNumber(6),
      publishedIn: Year(2026),
      releases: { en: ReleaseDate('2026-12-03') },
    })
    expect(isForthcoming(english, THIS_YEAR, { language: 'fr', today: TODAY })).toBe(true)
    expect(
      isForthcoming(volume({ title: 'Old', publishedIn: Year(2020) }), THIS_YEAR, {
        language: 'fr',
        today: TODAY,
      }),
    ).toBe(false)
  })

  test('a volume past the last one dated in that edition is not out there yet', () => {
    const translated = [1, 2, 3, 4].map((number) =>
      volume({
        title: `V${number}`,
        number: VolumeNumber(number),
        publishedIn: Year(2022),
        releases: { en: ReleaseDate('2022-01-01'), fr: ReleaseDate(`2025-0${number}-01`) },
      }),
    )
    const fifth = volume({
      title: 'Five',
      number: VolumeNumber(5),
      publishedIn: Year(2024),
      releases: { en: ReleaseDate('2024-03-01') },
    })
    const series = saga([...translated, fifth])
    const fr = editionOf(series, { language: 'fr', today: TODAY })
    expect(isForthcoming(fifth, THIS_YEAR, fr)).toBe(true)
    expect(isForthcoming(translated[3], THIS_YEAR, fr)).toBe(false)
    expect(
      isForthcoming(fifth, THIS_YEAR, editionOf(series, { language: 'en', today: TODAY })),
    ).toBe(false)
  })

  test('a catalogue of its edition alone is out up to its last volume, whatever was dated', () => {
    // Old Boy in French: eight volumes from 2005, while the watch dated the
    // four of a 2020 reissue.
    const reissued = [1, 2, 3, 4].map((number) =>
      volume({
        title: `V${number}`,
        number: VolumeNumber(number),
        publishedIn: Year(2005),
        releases: { fr: ReleaseDate(`2020-0${number}-01`) },
      }),
    )
    const fifth = volume({ title: 'Five', number: VolumeNumber(5), publishedIn: Year(2006) })
    const series = {
      ...saga([...reissued, fifth]),
      language: 'fr' as const,
      catalogedAt: new Date('2026-10-04T06:49:48Z'),
    }
    const fr = editionOf(series, { language: 'fr', today: TODAY })
    expect(isForthcoming(fifth, THIS_YEAR, fr)).toBe(false)
  })

  test('an edition nobody dated yet falls back on the other editions', () => {
    const series = saga([announced])
    expect(
      isForthcoming(announced, THIS_YEAR, editionOf(series, { language: 'de', today: TODAY })),
    ).toBe(false)
  })

  const four = [1, 2, 3, 4].map((number) =>
    volume({ title: `V${number}`, number: VolumeNumber(number), publishedIn: Year(2020) }),
  )
  const readAll = new Set([1, 2, 3, 4])

  test('a volume announced to the day reopens a finished saga', () => {
    const series = saga([...four, { ...announced, releases: { fr: ReleaseDate('2026-10-08') } }])
    expect(stateOf(series, readAll, THIS_YEAR, { language: 'fr', today: TODAY })).toBe(
      'in-progress',
    )
    expect(progressOf(series, readAll, THIS_YEAR, { language: 'fr', today: TODAY })).toEqual({
      readCount: 4,
      totalCount: 5,
    })
  })

  test('a volume announced for a month does not', () => {
    const next = volume({
      title: 'Five',
      number: VolumeNumber(5),
      releases: { fr: ReleaseDate('2026-11') },
    })
    expect(
      stateOf(saga([...four, next]), readAll, THIS_YEAR, { language: 'fr', today: TODAY }),
    ).toBe('complete')
  })

  test('another edition’s announcement does not reopen this one', () => {
    const next = volume({
      title: 'Five',
      number: VolumeNumber(5),
      publishedIn: Year(2027),
      releases: { fr: ReleaseDate('2026-10-08') },
    })
    expect(
      stateOf(saga([...four, next]), readAll, THIS_YEAR, { language: 'en', today: TODAY }),
    ).toBe('complete')
  })

  test('with no edition named, any announcement to the day counts', () => {
    const series = saga([...four, { ...announced, releases: { fr: ReleaseDate('2026-10-08') } }])
    expect(stateOf(series, readAll, THIS_YEAR, { today: TODAY })).toBe('in-progress')
  })
})

describe('withReleases', () => {
  const series = saga([
    volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) }),
    volume({ title: 'Side', kind: 'novella' }),
  ])

  test('dates, titles and covers land on their volume, in that language', () => {
    const merged = withReleases(series, 'fr', [
      {
        volume: VolumeNumber(1),
        title: BookTitle('Un'),
        date: ReleaseDate('2021-05-02'),
        coverUrl: 'https://covers/1.jpg' as never,
      },
    ])
    expect(merged.volumes[0]).toMatchObject({
      title: 'One',
      releases: { fr: '2021-05-02' },
      titles: { fr: 'Un' },
      covers: { fr: 'https://covers/1.jpg' },
    })
  })

  test('a title found with the saga in it is written without it', () => {
    const merged = withReleases(series, 'fr', [
      { volume: VolumeNumber(1), title: BookTitle('Saga, tome 1 : Un') },
      { volume: VolumeNumber(2), title: BookTitle('Saga, tome 2') },
    ])
    expect(merged.volumes[0]?.titles).toMatchObject({ fr: 'Un' })
    expect(merged.volumes[1]).toMatchObject({ number: 2, title: 'Saga' })
  })

  test('a volume the catalogue lacks joins the spine at its number', () => {
    const merged = withReleases(series, 'fr', [
      { volume: VolumeNumber(2), title: BookTitle('Deux'), date: ReleaseDate('2026-10-08') },
    ])
    expect(merged.volumes.map((entry) => entry.number as number | undefined)).toEqual([
      1,
      2,
      undefined,
    ])
    expect(merged.volumes[1]).toMatchObject({
      kind: 'main',
      title: 'Deux',
      publishedIn: 2026,
      releases: { fr: '2026-10-08' },
    })
  })

  test('a volume dated past any publication year joins without one, and does not throw', () => {
    const merged = withReleases(series, 'fr', [
      { volume: VolumeNumber(2), title: BookTitle('Deux'), date: ReleaseDate('2099-12-31') },
    ])
    expect(merged.volumes[1]).toMatchObject({ title: 'Deux', releases: { fr: '2099-12-31' } })
    expect(merged.volumes[1].publishedIn).toBeUndefined()
  })

  describe('a watch that numbers the saga another way', () => {
    // Foundation in publication order, as the catalogue holds it; the watch
    // numbers it in reading order, its two prequels first.
    const foundation = saga([
      volume({ title: 'Fondation', number: VolumeNumber(1) }),
      volume({ title: 'Fondation et Empire', number: VolumeNumber(2) }),
      volume({ title: 'Seconde Fondation', number: VolumeNumber(3) }),
      volume({ title: 'Fondation foudroyée', number: VolumeNumber(4) }),
      volume({ title: 'Terre et Fondation', number: VolumeNumber(5) }),
      volume({ title: 'Prélude à Fondation', kind: 'prequel' }),
      volume({ title: "L'Aube de Fondation", kind: 'prequel' }),
    ])
    const readingOrder = [
      'Prélude à Fondation',
      "L'Aube de Fondation",
      'Fondation',
      'Fondation et Empire',
      'Seconde Fondation',
      'Fondation Foudroyée',
      'Terre et Fondation',
    ].map((title, index) => ({
      volume: VolumeNumber(index + 1),
      title: BookTitle(title),
      date: ReleaseDate(String(1951 + index)),
    }))

    test('adds no volume the catalogue already holds under another number', () => {
      const merged = withReleases(foundation, 'fr', readingOrder)
      expect(merged.volumes.map((entry) => entry.title as string).sort()).toEqual(
        foundation.volumes.map((entry) => entry.title as string).sort(),
      )
    })

    test('dates each volume by its title, and titles none after another', () => {
      const merged = withReleases(foundation, 'fr', readingOrder)
      expect(merged.volumes.map((entry) => entry.releases?.fr as string | undefined)).toEqual([
        '1953',
        '1954',
        '1955',
        '1956',
        '1957',
        undefined,
        undefined,
      ])
      expect(merged.volumes.every((entry) => entry.titles === undefined)).toBe(true)
    })

    test('a volume titled like no other still joins at its number', () => {
      const merged = withReleases(foundation, 'fr', [
        ...readingOrder,
        { volume: VolumeNumber(8), title: BookTitle('Fondation et Chaos') },
      ])
      expect(merged.volumes.at(5)).toMatchObject({ number: 8, title: 'Fondation et Chaos' })
    })
  })

  test('volumes that all carry the saga’s name are still matched by number', () => {
    const named = saga([
      volume({ title: 'Saga', number: VolumeNumber(1) }),
      volume({ title: 'Saga', number: VolumeNumber(2) }),
    ])
    const merged = withReleases(named, 'fr', [
      { volume: VolumeNumber(1), title: BookTitle('Saga'), date: ReleaseDate('2020') },
      { volume: VolumeNumber(2), title: BookTitle('Saga'), date: ReleaseDate('2021') },
      { volume: VolumeNumber(3), title: BookTitle('Saga'), date: ReleaseDate('2027') },
    ])
    expect(merged.volumes.map((entry) => entry.releases?.fr as string | undefined)).toEqual([
      '2020',
      '2021',
      '2027',
    ])
  })

  test('nothing the catalogue holds is removed, and the same answer changes nothing', () => {
    const once = withReleases(series, 'fr', [
      { volume: VolumeNumber(1), title: BookTitle('One'), date: ReleaseDate('2021') },
    ])
    expect(once.volumes).toHaveLength(2)
    expect(once.volumes[0].titles).toBeUndefined()
    expect(
      withReleases(once, 'fr', [
        { volume: VolumeNumber(1), title: BookTitle('One'), date: ReleaseDate('2021') },
      ]),
    ).toBe(once)
  })
})

describe('keepingReleases', () => {
  test('a catalogue built again keeps the dates the release watch wrote on a volume', () => {
    const previous = saga([
      volume({
        title: 'One',
        number: VolumeNumber(1),
        releases: { fr: ReleaseDate('2021-05-02') },
      }),
    ])
    const fresh = saga([volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2021) })])
    expect(keepingReleases(fresh, previous).volumes[0]?.releases).toEqual({
      fr: ReleaseDate('2021-05-02'),
    })
  })

  test('a volume only the release watch found survives a catalogue that lists what is out', () => {
    const previous = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Two', number: VolumeNumber(2), releases: { fr: ReleaseDate('2027-03') } }),
      volume({ title: 'Dropped', number: VolumeNumber(3) }),
    ])
    const fresh = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Side', kind: 'novella' }),
    ])
    expect(keepingReleases(fresh, previous).volumes.map((entry) => entry.title as string)).toEqual([
      'One',
      'Two',
      'Side',
    ])
  })

  test('a volume the release watch found announced with no date survives too', () => {
    const previous = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({
        title: 'Two',
        number: VolumeNumber(2),
        covers: { fr: CoverUrl('https://covers.example/two.jpg') },
      }),
    ])
    const fresh = saga([volume({ title: 'One', number: VolumeNumber(1) })])
    expect(keepingReleases(fresh, previous).volumes[1]?.covers).toEqual({
      fr: CoverUrl('https://covers.example/two.jpg'),
    })
  })
})

describe('an empty catalogue answer', () => {
  const now = new Date('2026-09-25T12:00:00.000Z')
  const missed = (daysAgo: number) => ({
    id: seriesIdOf(SagaKey('dune--frank-herbert--audio'), 'en'),
    saga: SagaKey('dune--frank-herbert--audio'),
    missedAt: new Date(now.getTime() - daysAgo * 24 * 60 * 60 * 1000),
  })

  test('stands in for asking again for a month', () => {
    expect(isRecentMiss(missed(0), now)).toBe(true)
    expect(isRecentMiss(missed(29), now)).toBe(true)
  })

  test('lets the model be asked again after a month, or when there is none', () => {
    expect(isRecentMiss(missed(30), now)).toBe(false)
    expect(isRecentMiss(undefined, now)).toBe(false)
  })
})

describe('withBareTitles', () => {
  test('titles every volume, in every language, without the saga', () => {
    const series = saga([
      {
        ...volume({ title: 'Saga, Tome 1 : One', number: VolumeNumber(1) }),
        titles: { fr: BookTitle('Saga T1 - Un') },
      },
      volume({ title: 'Side', kind: 'novella' }),
    ])
    expect(withBareTitles(series).volumes).toMatchObject([
      { title: 'One', titles: { fr: 'Un' } },
      { title: 'Side' },
    ])
  })
})

describe('numberInCatalogue', () => {
  // Two cycles of three, numbered through by the catalogue as by the publisher.
  const benton = saga([
    volume({ title: 'Opération Marmara', number: VolumeNumber(1) }),
    volume({ title: 'Wannsee, 1942', number: VolumeNumber(2) }),
    volume({ title: "L'Assaut final", number: VolumeNumber(3) }),
    volume({ title: "L'Organisation", number: VolumeNumber(4) }),
    volume({ title: 'Le Coup de Prague', number: VolumeNumber(5) }),
    volume({ title: "La Mort de l'oncle Joe", number: VolumeNumber(6) }),
  ])
  const book = (title: string, number?: number) => ({
    title: BookTitle(title),
    series: {
      volume: number === undefined ? undefined : VolumeNumber(number),
      kind: 'main' as const,
    },
  })

  test('a volume numbered within its cycle takes its number in the saga', () => {
    expect(numberInCatalogue(benton, book('Le Coup de Prague', 2))).toBe(VolumeNumber(5))
    expect(numberInCatalogue(benton, book("La Mort de l'Oncle Joe", 3))).toBe(VolumeNumber(6))
  })

  test('a volume the cover did not number takes the catalogue’s', () => {
    expect(numberInCatalogue(benton, book("L'Organisation"))).toBe(VolumeNumber(4))
  })

  test('a volume already at its number, or titled like no volume, keeps it', () => {
    expect(numberInCatalogue(benton, book('Wannsee, 1942', 2))).toBeUndefined()
    expect(numberInCatalogue(benton, book('Un inédit', 7))).toBeUndefined()
  })

  test('the title in the book’s language finds the volume too', () => {
    const translated = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      { ...volume({ title: 'Two', number: VolumeNumber(2) }), titles: { fr: BookTitle('Deux') } },
    ])
    expect(numberInCatalogue(translated, book('Deux', 1), 'fr')).toBe(VolumeNumber(2))
  })

  test('a title that tells no volume apart leaves the number alone', () => {
    const named = saga([
      volume({ title: 'Saga', number: VolumeNumber(1) }),
      volume({ title: 'Twice', number: VolumeNumber(2) }),
      volume({ title: 'Twice', number: VolumeNumber(3) }),
    ])
    expect(numberInCatalogue(named, book('Saga', 4))).toBeUndefined()
    expect(numberInCatalogue(named, book('Twice', 5))).toBeUndefined()
  })

  test('a related work, or a book titled like one, is not renumbered', () => {
    const orbit = saga([
      volume({ title: 'One', number: VolumeNumber(1) }),
      volume({ title: 'Side', kind: 'novella' }),
    ])
    expect(numberInCatalogue(orbit, book('Side', 2))).toBeUndefined()
    expect(
      numberInCatalogue(orbit, { title: BookTitle('One'), series: { kind: 'novella' as const } }),
    ).toBeUndefined()
  })
})

describe('isHeldVolumeForthcoming', () => {
  const TODAY = '2026-10-11'
  // Dans la toile du temps in French: three volumes dated by the watch, the
  // fourth listed under its English title, out in English only.
  const translated = [1, 2, 3].map((number) =>
    volume({
      title: `V${number}`,
      number: VolumeNumber(number),
      publishedIn: Year(2018 + number),
      releases: { fr: ReleaseDate(`${2018 + number}-03-12`) },
    }),
  )
  const strife = volume({
    title: 'Children of Strife',
    number: VolumeNumber(4),
    publishedIn: Year(2026),
  })
  const series = {
    ...saga([...translated, strife]),
    language: 'fr' as const,
    catalogedAt: new Date('2026-09-22T15:38:08Z'),
  }
  const held = (number: number, title = 'Children of Strife') => ({
    title: BookTitle(title),
    series: { volume: VolumeNumber(number), kind: 'main' as const },
    language: 'fr' as const,
  })

  test('a volume past the last one translated is not out in its edition', () => {
    expect(isHeldVolumeForthcoming(series, held(4), THIS_YEAR, TODAY)).toBe(true)
  })

  test('a volume translated already is out', () => {
    expect(isHeldVolumeForthcoming(series, held(3, 'V3'), THIS_YEAR, TODAY)).toBe(false)
  })

  test('a volume the catalogue does not list says nothing', () => {
    expect(isHeldVolumeForthcoming(series, held(9, 'Nine'), THIS_YEAR, TODAY)).toBe(false)
  })

  test('an unnumbered work is found by its title', () => {
    const novella = volume({ title: 'Hearts', kind: 'novella', publishedIn: Year(2027) })
    const book = {
      title: BookTitle('hearts'),
      series: { kind: 'novella' as const },
      language: 'fr' as const,
    }
    expect(isHeldVolumeForthcoming(saga([novella]), book, THIS_YEAR, TODAY)).toBe(true)
  })
})

describe('releaseOf', () => {
  const announced = volume({
    title: 'Four',
    number: VolumeNumber(4),
    releases: {
      fr: ReleaseDate('2027-03'),
      en: ReleaseDate('2026-12-03'),
      de: ReleaseDate('2026-11-20'),
      it: ReleaseDate('2026'),
    },
  })

  test("with a language, that edition's date, however precise", () => {
    expect(releaseOf(announced, 'fr')).toBe(ReleaseDate('2027-03'))
    expect(releaseOf(announced, 'en')).toBe(ReleaseDate('2026-12-03'))
  })

  test('with a language the watch never dated, nothing', () => {
    expect(releaseOf(announced, 'es')).toBeUndefined()
  })

  test('without a language, the earliest date announced to the day in any edition', () => {
    expect(releaseOf(announced)).toBe(ReleaseDate('2026-11-20'))
  })

  // A year or a month sorts before any day of it as a string ("2026" < "2026-11-20"),
  // which would let a rumour stand in for a known date.
  test('without a language, a year or a month is ignored', () => {
    const vague = volume({
      title: 'Five',
      releases: { fr: ReleaseDate('2026'), en: ReleaseDate('2026-05') },
    })
    expect(releaseOf(vague)).toBeUndefined()
  })

  test('nothing for a volume with no releases', () => {
    expect(releaseOf(volume({ title: 'One' }))).toBeUndefined()
  })
})

describe('publishedSpineOf', () => {
  const edition = { language: 'fr' as const, today: '2026-11-01' }
  const series = saga([
    volume({ title: 'One', number: VolumeNumber(1), publishedIn: Year(2020) }),
    volume({
      title: 'Two',
      number: VolumeNumber(2),
      releases: { fr: ReleaseDate('2026-12-03') },
    }),
    volume({ title: 'Three', number: VolumeNumber(3), releases: { fr: ReleaseDate('2027-02') } }),
    volume({ title: 'Four', number: VolumeNumber(4), releases: { en: ReleaseDate('2026-12-10') } }),
    volume({ title: 'Untold', publishedIn: Year(2021) }),
    volume({ title: 'Before', kind: 'prequel', number: VolumeNumber(1), publishedIn: Year(2019) }),
    volume({ title: 'Aside', kind: 'novella', publishedIn: Year(2021) }),
  ])
  const spine = publishedSpineOf(series, THIS_YEAR, edition).map((entry) => entry.title)

  test('keeps the numbered main volumes already out', () => {
    expect(spine).toContain(BookTitle('One'))
  })

  test('keeps a volume announced to the day in the edition', () => {
    expect(spine).toContain(BookTitle('Two'))
  })

  test('leaves out a volume announced only for a month or a year', () => {
    expect(spine).not.toContain(BookTitle('Three'))
  })

  test('leaves out a volume announced to the day in another edition only', () => {
    expect(spine).not.toContain(BookTitle('Four'))
  })

  test('leaves out unnumbered main volumes and related works', () => {
    expect(spine).not.toContain(BookTitle('Untold'))
    expect(spine).not.toContain(BookTitle('Before'))
    expect(spine).not.toContain(BookTitle('Aside'))
  })

  test('is exactly the spine, in catalogue order', () => {
    expect(spine).toEqual([BookTitle('One'), BookTitle('Two')])
  })
})

describe('compareWithinSeries', () => {
  const sorted = (entries: { kind: Volume['kind']; number?: number; title: string }[]) =>
    [...entries].sort(compareWithinSeries).map((entry) => entry.title)

  test('ranks by kind first: main, prequel, spin-off, novella, companion', () => {
    expect(
      sorted([
        { kind: 'companion', number: 1, title: 'Companion' },
        { kind: 'novella', number: 1, title: 'Novella' },
        { kind: 'spin-off', number: 1, title: 'Spin-off' },
        { kind: 'prequel', number: 1, title: 'Prequel' },
        { kind: 'main', number: 9, title: 'Main' },
      ]),
    ).toEqual(['Main', 'Prequel', 'Spin-off', 'Novella', 'Companion'])
  })

  test('orders numbers ascending numerically, not as text', () => {
    expect(
      sorted([
        { kind: 'main', number: 10, title: 'Ten' },
        { kind: 'main', number: 2, title: 'Two' },
        { kind: 'main', number: 1, title: 'One' },
      ]),
    ).toEqual(['One', 'Two', 'Ten'])
  })

  test('puts numbered entries before unnumbered ones of the same kind', () => {
    expect(
      sorted([
        { kind: 'main', title: 'Aaa' },
        { kind: 'main', number: 3, title: 'Zzz' },
      ]),
    ).toEqual(['Zzz', 'Aaa'])
  })

  test('breaks ties between unnumbered entries by title', () => {
    expect(
      sorted([
        { kind: 'novella', title: 'Winter' },
        { kind: 'novella', title: 'Autumn' },
      ]),
    ).toEqual(['Autumn', 'Winter'])
  })
})

describe('inLovedOrder', () => {
  const sagaRow = (
    id: string,
    shelvedAt: string,
    opinion?: { favorite?: boolean; rating?: number },
  ) => ({
    id,
    shelvedAt: new Date(shelvedAt),
    opinion: opinion && {
      favorite: opinion.favorite,
      rating: opinion.rating === undefined ? undefined : StarRating(opinion.rating),
    },
  })

  test('leaves out the sagas the reader has not judged', () => {
    const ordered = inLovedOrder([
      sagaRow('none', '2026-05-01'),
      sagaRow('empty', '2026-05-01', {}),
      sagaRow('rated', '2026-05-01', { rating: 3 }),
    ])
    expect(ordered.map((row) => row.id)).toEqual(['rated'])
  })

  test('puts hearts first, then five stars down to one', () => {
    const ordered = inLovedOrder([
      sagaRow('one', '2026-05-01', { rating: 1 }),
      sagaRow('five', '2026-05-01', { rating: 5 }),
      sagaRow('heart', '2026-01-01', { favorite: true, rating: 3 }),
      sagaRow('three', '2026-05-01', { rating: 3 }),
    ])
    expect(ordered.map((row) => row.id)).toEqual(['heart', 'five', 'three', 'one'])
  })

  test('within a rank, the saga shelved last comes first', () => {
    const ordered = inLovedOrder([
      sagaRow('older', '2026-01-01', { rating: 4 }),
      sagaRow('newer', '2026-06-01', { rating: 4 }),
      sagaRow('older heart', '2026-02-01', { favorite: true }),
      sagaRow('newer heart', '2026-07-01', { favorite: true }),
    ])
    expect(ordered.map((row) => row.id)).toEqual(['newer heart', 'older heart', 'newer', 'older'])
  })
})

describe('keepingCorrections', () => {
  const fresh: Series = {
    ...saga([]),
    name: SeriesName('Fresh name'),
    description: SeriesDescription('Fresh description'),
  }

  test('takes the fresh catalogue whole when there is no previous one', () => {
    expect(keepingCorrections(fresh, undefined)).toEqual(fresh)
  })

  test('takes the fresh catalogue whole when nothing was corrected', () => {
    const previous = { ...saga([]), name: SeriesName('Old name') }
    expect(keepingCorrections(fresh, previous)).toEqual(fresh)
    expect(keepingCorrections(fresh, { ...previous, corrected: [] })).toEqual(fresh)
  })

  test('keeps a corrected name, and the fresh description when it was not corrected', () => {
    const previous: Series = {
      ...saga([]),
      name: SeriesName('Reader name'),
      description: SeriesDescription('Old description'),
      corrected: ['name'],
    }
    const kept = keepingCorrections(fresh, previous)
    expect(kept.name).toBe(SeriesName('Reader name'))
    expect(kept.description).toBe(SeriesDescription('Fresh description'))
    expect(kept.corrected).toEqual(['name'])
  })

  test('keeps a corrected description, and the fresh name when it was not corrected', () => {
    const previous: Series = {
      ...saga([]),
      name: SeriesName('Old name'),
      description: SeriesDescription('Reader description'),
      corrected: ['description'],
    }
    const kept = keepingCorrections(fresh, previous)
    expect(kept.name).toBe(SeriesName('Fresh name'))
    expect(kept.description).toBe(SeriesDescription('Reader description'))
  })

  // A reader who cleared a wrong description meant it gone: the model's next
  // answer is no better source than its first.
  test('drops the fresh description when the reader cleared it on purpose', () => {
    const previous: Series = { ...saga([]), corrected: ['description'] }
    const kept = keepingCorrections(fresh, previous)
    expect(kept.description).toBeUndefined()
    expect('description' in kept).toBe(false)
    expect(kept.corrected).toEqual(['description'])
  })

  test('does not modify the fresh catalogue it is given', () => {
    keepingCorrections(fresh, { ...saga([]), corrected: ['name', 'description'] })
    expect(fresh.name).toBe(SeriesName('Fresh name'))
    expect(fresh.description).toBe(SeriesDescription('Fresh description'))
  })
})

describe('withCorrection', () => {
  const series: Series = {
    ...saga([]),
    description: SeriesDescription('Model description'),
  }

  test('writes the name and marks it corrected', () => {
    const written = withCorrection(series, { name: SeriesName('Reader name') })
    expect(written.name).toBe(SeriesName('Reader name'))
    expect(written.description).toBe(SeriesDescription('Model description'))
    expect(written.corrected).toEqual(['name'])
  })

  test('writes both fields when both are named', () => {
    const written = withCorrection(series, {
      name: SeriesName('Reader name'),
      description: SeriesDescription('Reader description'),
    })
    expect(written.description).toBe(SeriesDescription('Reader description'))
    expect(written.corrected).toEqual(['name', 'description'])
  })

  test('clears the description when it is set to undefined, and marks it corrected', () => {
    const written = withCorrection(series, { description: undefined })
    expect('description' in written).toBe(false)
    expect(written.corrected).toEqual(['description'])
  })

  test('adds to what was corrected before, without duplicates', () => {
    const written = withCorrection(
      { ...series, corrected: ['name'] },
      { name: SeriesName('Again'), description: SeriesDescription('Also') },
    )
    expect(written.corrected).toEqual(['name', 'description'])
  })

  test('an empty correction marks nothing', () => {
    expect(withCorrection(series, {}).corrected).toEqual([])
  })
})

describe('mayRecatalogue', () => {
  const now = new Date('2026-12-01T12:00:00Z')

  test('a cooldown of one day', () => {
    expect(RECATALOGUE_COOLDOWN_MS).toBe(24 * 60 * 60 * 1000)
  })

  test('may when the edition was never catalogued', () => {
    expect(mayRecatalogue(undefined, now)).toBe(true)
  })

  test('may not within a day of the last catalogue', () => {
    expect(mayRecatalogue(new Date(now.getTime() - 60 * 1000), now)).toBe(false)
    expect(mayRecatalogue(new Date(now.getTime() - RECATALOGUE_COOLDOWN_MS + 1), now)).toBe(false)
  })

  test('may again exactly one day after, and later', () => {
    expect(mayRecatalogue(new Date(now.getTime() - RECATALOGUE_COOLDOWN_MS), now)).toBe(true)
    expect(mayRecatalogue(new Date('2026-11-01T00:00:00Z'), now)).toBe(true)
  })
})
