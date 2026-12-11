import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { SeriesCommand } = await import('~/domain/series/command')
const { SeriesQuery } = await import('~/domain/series/query')
const { ReleaseDate, SagaKey, SeriesName, seriesIdOf, VolumeNumber } = await import(
  '~/domain/series/primitives'
)
const { AuthorName, BookTitle, Year } = await import('~/domain/shared/primitives')
const { CoverUrl } = await import('~/domain/book/primitives')
const { withRequestCacheScope } = await import('~/system/request-cache')

const id = SagaKey('system-universe--dakota-krout')

const catalogue = (language: 'fr' | 'en' = 'fr') => ({
  id: seriesIdOf(id, language),
  saga: id,
  language,
  name: SeriesName('System Universe'),
  author: AuthorName('Dakota Krout'),
  catalogedAt: new Date('2026-01-01'),
  volumes: [
    {
      number: VolumeNumber(4),
      title: BookTitle('Four'),
      kind: 'main' as const,
      publishedIn: Year(2024),
    },
  ],
})

beforeEach(() => {
  resetFakeFirestore()
})

describe('release dates written into the catalogue', () => {
  test('an announced volume joins the saga with its date', async () => {
    await SeriesCommand.catalogue(catalogue())
    await withRequestCacheScope(() =>
      SeriesCommand.recordReleases(id, 'fr', [
        { volume: VolumeNumber(5), title: BookTitle('Cinq'), date: ReleaseDate('2026-10-08') },
      ]),
    )
    const stored = await withRequestCacheScope(() => SeriesQuery.byId({ saga: id, language: 'fr' }))
    expect(stored?.volumes.map((volume) => volume.releases?.fr as string | undefined)).toEqual([
      undefined,
      '2026-10-08',
    ])
  })

  test('a catalogue built while a long lookup ran still takes what it found', async () => {
    // The lookup's request read the edition before anyone catalogued it; the
    // series screen catalogued it meanwhile, in its own request, before the
    // watch was saved. The absence the lookup read first must not win.
    await withRequestCacheScope(async () => {
      expect(await SeriesQuery.byId({ saga: id, language: 'fr' })).toBeUndefined()
      await withRequestCacheScope(() => SeriesCommand.catalogue(catalogue()))
      await SeriesCommand.recordReleases(id, 'fr', [
        {
          volume: VolumeNumber(4),
          title: BookTitle('Vol. 4'),
          coverUrl: CoverUrl('https://covers.example/4.jpg'),
        },
      ])
    })
    const stored = await withRequestCacheScope(() => SeriesQuery.byId({ saga: id, language: 'fr' }))
    expect(stored?.volumes[0]?.covers?.fr).toBe(CoverUrl('https://covers.example/4.jpg'))
  })

  test('a saga nobody catalogued is left alone', async () => {
    expect(
      await SeriesCommand.recordReleases(SagaKey('nobody--nobody'), 'fr', [
        { volume: VolumeNumber(1), title: BookTitle('Un') },
      ]),
    ).toBeUndefined()
    expect(
      await SeriesQuery.byId({ saga: SagaKey('nobody--nobody'), language: 'fr' }),
    ).toBeUndefined()
  })

  test('building the catalogue again keeps the dates', async () => {
    await SeriesCommand.catalogue(catalogue())
    await withRequestCacheScope(() =>
      SeriesCommand.recordReleases(id, 'fr', [
        { volume: VolumeNumber(4), title: BookTitle('Quatre'), date: ReleaseDate('2025-02-01') },
      ]),
    )
    await withRequestCacheScope(() => SeriesCommand.catalogue(catalogue()))
    const stored = await withRequestCacheScope(() => SeriesQuery.byId({ saga: id, language: 'fr' }))
    expect(stored?.volumes[0]).toMatchObject({
      releases: { fr: '2025-02-01' },
      titles: { fr: 'Quatre' },
    })
  })

  test("an edition's dates go into that edition's catalogue only", async () => {
    await SeriesCommand.catalogue(catalogue())
    await SeriesCommand.catalogue(catalogue('en'))
    await withRequestCacheScope(() =>
      SeriesCommand.recordReleases(id, 'en', [
        { volume: VolumeNumber(4), title: BookTitle('Four'), date: ReleaseDate('2024-03-01') },
      ]),
    )
    const [french, english] = await withRequestCacheScope(() =>
      Promise.all([
        SeriesQuery.byId({ saga: id, language: 'fr' }),
        SeriesQuery.byId({ saga: id, language: 'en' }),
      ]),
    )
    expect(french?.volumes[0]?.releases).toBeUndefined()
    expect(english?.volumes[0]?.releases).toEqual({ en: ReleaseDate('2024-03-01') })
  })

  test('a watch on an edition nobody catalogued leaves the other editions alone', async () => {
    await SeriesCommand.catalogue(catalogue())
    expect(
      await withRequestCacheScope(() =>
        SeriesCommand.recordReleases(id, 'en', [
          { volume: VolumeNumber(5), title: BookTitle('Five'), date: ReleaseDate('2026-10-08') },
        ]),
      ),
    ).toBeUndefined()
    const french = await withRequestCacheScope(() => SeriesQuery.byId({ saga: id, language: 'fr' }))
    expect(french?.volumes).toHaveLength(1)
  })
})

// A scan, a reader's correction and the hourly release watch write the same
// shared catalogue: each writes on the document as it stands, never on a copy
// its request read before another write landed.
describe('writers of one catalogue crossing', () => {
  const edition = { saga: id, language: 'fr' as const }
  const stored = () => withRequestCacheScope(() => SeriesQuery.byId(edition))
  const announced = [
    { volume: VolumeNumber(5), title: BookTitle('Cinq'), date: ReleaseDate('2026-10-08') },
  ]

  test('a catalogue built again keeps a correction made since its request read it', async () => {
    await SeriesCommand.catalogue(catalogue())
    await SeriesQuery.byId(edition)
    await withRequestCacheScope(async () => {
      const current = await SeriesQuery.byId(edition)
      if (current) await SeriesCommand.correct(current, { name: SeriesName('Corrigé') })
    })

    await SeriesCommand.catalogue(catalogue())

    expect((await stored())?.name).toBe(SeriesName('Corrigé'))
  })

  test('a correction keeps the dates the watch wrote since its request read the saga', async () => {
    await SeriesCommand.catalogue(catalogue())
    const read = await SeriesQuery.byId(edition)
    await withRequestCacheScope(() => SeriesCommand.recordReleases(id, 'fr', announced))

    if (read) await SeriesCommand.correct(read, { name: SeriesName('Corrigé') })

    expect((await stored())?.volumes.map((volume) => Number(volume.number))).toEqual([4, 5])
    expect((await stored())?.name).toBe(SeriesName('Corrigé'))
  })

  test('the watch keeps a correction made since its pass read the saga', async () => {
    await SeriesCommand.catalogue(catalogue())
    await SeriesQuery.byId(edition)
    await withRequestCacheScope(async () => {
      const current = await SeriesQuery.byId(edition)
      if (current) await SeriesCommand.correct(current, { name: SeriesName('Corrigé') })
    })

    await SeriesCommand.recordReleases(id, 'fr', announced)

    expect((await stored())?.name).toBe(SeriesName('Corrigé'))
    expect((await stored())?.volumes).toHaveLength(2)
  })
})
