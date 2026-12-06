import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from 'bun:test'
import { graphql } from 'graphql'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'
import { offlineCatalogues } from '~/test/offline-catalogues'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
offlineCatalogues()
// The BnF is a network call: a French edition falls through to the grounded step.
mock.module('~/domain/scan/infrastructure/bnf', () => ({
  bnfEditionsOf: async () => [],
  bnfTranslationsOf: async () => [],
}))

mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))

/** Queued Gemini answers, consumed in call order. Nobody pays Google in a test:
 *  what is asserted is what a screen does with an answer. */
let answers: unknown[] = []
const calls: string[] = []
/** The text each step was prompted with, keyed by step. */
const prompts: Record<string, string> = {}

mock.module('~/system/gemini', () => ({
  generate: async ({ step, parts }: { step: string; parts: { text?: string }[] }) => {
    calls.push(step)
    prompts[step] = parts.map((part) => part.text ?? '').join('')
    const value = answers.shift()
    if (value === undefined) throw new Error(`no queued answer for step "${step}"`)
    if (value instanceof Error) throw value
    return { value, usage: { promptTokens: 10, outputTokens: 5, thinkingTokens: 20, searches: 1 } }
  },
}))

const { schema } = await import('~/domain/shared/graphql/schema')

const userId = 'reader-1' as UserId
let fake: ReturnType<typeof resetFakeFirestore>

beforeEach(() => {
  fake = resetFakeFirestore()
  answers = []
  calls.length = 0
})

const execute = (source: string) => graphql({ schema, source, contextValue: { event: {}, userId } })

/** A volume catalogued the way an Audible import or a manual entry catalogues
 *  one: it names its saga and nothing describes that saga anywhere. */
const addVolume = async (
  title: string,
  volume: number,
  options: { author?: string; language?: string; status?: string } = {},
) => {
  const { author = 'Frank Herbert', language, status } = options
  const result = await execute(
    `mutation { addBook(input: {
      title: "${title}"
      authors: ["${author}"]
      ${language ? `language: ${language}` : ''}
      ${status ? `status: ${status}` : ''}
      series: { id: "dune--frank-herbert", name: "Dune", volume: ${volume}, kind: MAIN }
    }) { id } }`,
  )
  expect(result.errors).toBeUndefined()
  return (result.data as { addBook: { id: string } }).addBook
}

/** Only the fields a given assertion asks for come back, so every one of these
 *  is optional: a query that selects four columns must not have to spell out the
 *  three it deliberately left out. */
type FollowedRow = {
  id: string
  name: string
  audio?: boolean
  author?: string | null
  language?: string | null
  state?: string | null
  ownedCount: number
  catalogue?: { name: string } | null
}

const mySeriesPage = async (args: string) => {
  const result = await execute(`{ mySeriesPage(${args}) { hasMore endCursor items { name } } }`)
  expect(result.errors).toBeUndefined()
  return result.data?.mySeriesPage as {
    hasMore: boolean
    endCursor: string | null
    items: { name: string }[]
  }
}

const mySeries = async () => {
  const result = await execute(
    '{ mySeries { id name author state ownedCount catalogue { name } } }',
  )
  expect(result.errors).toBeUndefined()
  return (result.data as { mySeries: FollowedRow[] }).mySeries
}

describe('the sagas a reader follows', () => {
  // The defect: mySeries used to start from the catalogue, so a saga nobody had
  // ever scanned — every saga an Audible import produces — was absent from the
  // Series tab even though its volumes sat in the library.
  test('follows a saga that has never been catalogued', async () => {
    await addVolume('Dune', 1)
    await addVolume('Le Messie de Dune', 2)

    expect(await mySeries()).toEqual([
      {
        id: 'dune--frank-herbert~en',
        name: 'Dune',
        author: 'Frank Herbert',
        state: 'NOT_STARTED',
        ownedCount: 2,
        catalogue: null,
      },
    ])
  })

  test('leaves a library of standalone books with no saga to follow', async () => {
    const result = await execute('mutation { addBook(input: { title: "Piranesi" }) { id } }')
    expect(result.errors).toBeUndefined()

    expect(await mySeries()).toEqual([])
  })
})

describe('a volume the catalogue does not list', () => {
  // The catalogue was written with three volumes; the fourth, out since, was
  // filed by hand. It vanished from its saga's strip and screen, and the saga
  // read as finished with it still unread.
  test('sits on the spine of the saga screen and the Series tab, and keeps the saga open', async () => {
    await addVolume('Dune', 1, { status: 'READ' })
    answers = [
      {
        name: 'Dune',
        author: 'Frank Herbert',
        volumes: [{ kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 }],
      },
    ]
    expect((await execute('{ series(id: "dune--frank-herbert") { id } }')).errors).toBeUndefined()
    await addVolume('Le Messie de Dune', 2)

    const result = await execute(
      `{
        series(id: "dune--frank-herbert") { spine { number title } }
        mySeries { state catalogue { spine { number } } }
      }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      series: {
        spine: [
          { number: 1, title: 'Dune' },
          { number: 2, title: 'Le Messie de Dune' },
        ],
      },
      mySeries: [{ state: 'IN_PROGRESS', catalogue: { spine: [{ number: 1 }, { number: 2 }] } }],
    })
  })
})

describe('a saga heard and a saga read', () => {
  const addRecording = async (title: string, volume: number) => {
    const result = await execute(
      `mutation { addBook(input: {
        title: "${title}"
        authors: ["Frank Herbert"]
        format: AUDIOBOOK
        series: { id: "dune--frank-herbert", name: "Dune", volume: ${volume}, kind: MAIN }
      }) { id } }`,
    )
    expect(result.errors).toBeUndefined()
  }

  // A recording trails its book, sometimes by years: the listener follows the
  // saga recorded, not the saga printed.
  test('follows them as two sagas', async () => {
    await addVolume('Dune', 1)
    await addRecording('Le Messie de Dune', 2)

    const result = await execute('{ mySeries { id audio ownedCount } }')

    expect(result.errors).toBeUndefined()
    const rows = (result.data as { mySeries: Omit<FollowedRow, 'name'>[] }).mySeries
    expect(rows.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'dune--frank-herbert--audio~en', audio: true, ownedCount: 1 },
      { id: 'dune--frank-herbert~en', audio: false, ownedCount: 1 },
    ])
  })

  test('catalogues the saga heard from its recordings', async () => {
    await addRecording('Le Messie de Dune', 2)
    answers = [
      {
        name: 'Dune',
        author: 'Frank Herbert',
        volumes: [{ kind: 'main', number: 1, title: 'Dune', publishedIn: 2021 }],
      },
    ]

    const result = await execute(
      '{ series(id: "dune--frank-herbert--audio") { audio spine { number } } }',
    )

    expect(result.errors).toBeUndefined()
    // The recording owned sits on the spine even though the catalogue found
    // only the first volume.
    expect(result.data?.series).toEqual({ audio: true, spine: [{ number: 1 }, { number: 2 }] })
    expect(prompts.catalogue).toContain('ENREGISTRÉS EN LIVRE AUDIO')
    // An Audible listing titles a recording "Dune (French edition)": the
    // catalogue keeps the work's title only.
    expect(prompts.catalogue).toContain('« (French edition) »')
  })
})

describe('a saga held in more than one language', () => {
  const followedLanguages = async () => {
    const result = await execute('{ mySeries { id name language ownedCount } }')
    expect(result.errors).toBeUndefined()
    return (result.data as { mySeries: FollowedRow[] }).mySeries
  }

  // Two translations of one saga are two sets of books — other covers, other
  // titles, read at other times — and one row over both hid that.
  test('follows it once per language, under one series id per edition', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    await addVolume('Dune', 1, { language: 'EN' })

    expect(await followedLanguages()).toEqual([
      { id: 'dune--frank-herbert~en', name: 'Dune', language: 'EN', ownedCount: 1 },
      { id: 'dune--frank-herbert~fr', name: 'Dune', language: 'FR', ownedCount: 1 },
    ])
  })

  // A volume whose edition names no language is in the language of the app
  // that added it — English here: on a row of its own it showed the saga
  // twice, under one name.
  test('files a volume that names no language on the row of the app’s language', async () => {
    await addVolume('Dune', 1, { language: 'EN' })
    await addVolume('Dune Messiah', 2)

    expect((await followedLanguages()).map((row) => row.language)).toEqual(['EN'])
  })

  test('shows one section per language in the library', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    await addVolume('Dune', 1, { language: 'EN' })

    const result = await execute('{ library { seriesId language books { title } } }')
    expect(result.errors).toBeUndefined()
    expect(result.data?.library).toEqual([
      { seriesId: 'dune--frank-herbert~en', language: 'EN', books: [{ title: 'Dune' }] },
      { seriesId: 'dune--frank-herbert~fr', language: 'FR', books: [{ title: 'Dune' }] },
    ])
  })
})

describe('the volumes a reader holds of one saga', () => {
  const volumesOf = async (language?: string) => {
    const result = await execute(
      `{ mySeriesVolumes(seriesId: "dune--frank-herbert"${language ? `, language: ${language}` : ''}) { title coverUrl } }`,
    )
    expect(result.errors).toBeUndefined()
    return (result.data as { mySeriesVolumes: { title: string }[] }).mySeriesVolumes
  }

  test("answers with the saga's volumes only, in the order the saga runs", async () => {
    await addVolume('Le Messie de Dune', 2)
    await addVolume('Dune', 1)
    const standalone = await execute(
      'mutation { addBook(input: { title: "Hypérion", authors: ["Dan Simmons"] }) { id } }',
    )
    expect(standalone.errors).toBeUndefined()

    expect((await volumesOf()).map((volume) => volume.title)).toEqual(['Dune', 'Le Messie de Dune'])
  })

  test('keeps one edition when the reader opened it', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    await addVolume('Dune (EN)', 1, { language: 'EN' })

    expect((await volumesOf('EN')).map((volume) => volume.title)).toEqual(['Dune (EN)'])
    expect(await volumesOf()).toHaveLength(2)
  })

  test('answers with nothing for a saga the reader holds no volume of', async () => {
    expect(await volumesOf()).toEqual([])
  })

  // The saga screen draws from three root fields; one request carries them all,
  // so the screen pays one round trip rather than three.
  test('opens the whole saga screen in a single request', async () => {
    await addVolume('Dune', 1)
    answers = [
      {
        name: 'Dune',
        author: 'Frank Herbert',
        volumes: [{ kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 }],
      },
    ]

    const result = await execute(`{
      series(id: "dune--frank-herbert") { name }
      seriesOpinion(seriesId: "dune--frank-herbert") { rating }
      mySeriesVolumes(seriesId: "dune--frank-herbert") { title }
    }`)

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      series: { name: 'Dune' },
      seriesOpinion: null,
      mySeriesVolumes: [{ title: 'Dune' }],
    })
  })
})

describe('opening a saga nobody has catalogued', () => {
  const aCatalogue = {
    name: 'Dune',
    author: 'Frank Herbert',
    description: 'Un désert, une épice, et le fils d’un duc trahi.',
    volumes: [
      { kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 },
      { kind: 'main', number: 2, title: 'Le Messie de Dune', publishedIn: 1969 },
    ],
  }

  const openSeries = async () => {
    const result = await execute(
      '{ series(id: "dune--frank-herbert") { name author spine { number title } } }',
    )
    expect(result.errors).toBeUndefined()
    return result.data?.series
  }

  const described = {
    name: 'Dune',
    author: 'Frank Herbert',
    spine: [
      { number: 1, title: 'Dune' },
      { number: 2, title: 'Le Messie de Dune' },
    ],
  }

  // The defect: a saga an Audible import named had no catalogue, and its screen
  // said so for good — only a scan of one of its volumes built one. Now the
  // screen builds it from the volume the reader already holds, the first time.
  test('catalogues it from the volume the reader holds, and only once', async () => {
    await addVolume('Le Messie de Dune', 2)
    answers = [aCatalogue]

    expect(await openSeries()).toEqual(described)
    expect(calls).toEqual(['catalogue'])

    expect(await openSeries()).toEqual(described)
    expect(calls).toEqual(['catalogue'])
  })

  // The release watch writes into a catalogue only when it looks: a saga it
  // looked up before anyone opened it — every saga an Audible sync lists —
  // would show none of the covers already found until its next look, weeks off.
  test('writes in what the release watch already found of that edition', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    fake.seed('saga-watches', 'dune--frank-herbert--fr', {
      key: 'dune--frank-herbert--fr',
      seriesId: 'dune--frank-herbert',
      name: 'Dune',
      language: 'fr',
      checkedAt: new Date('2026-09-20T08:00:00Z'),
      volumes: [
        {
          number: 2,
          title: 'Le Messie de Dune',
          date: '1972-03-01',
          coverUrl: 'https://covers.example/messie.jpg',
        },
      ],
    })
    answers = [aCatalogue]

    const result = await execute(
      '{ series(id: "dune--frank-herbert~fr") { spine { number releases { coverUrl } } } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.series).toEqual({
      spine: [
        { number: 1, releases: [] },
        { number: 2, releases: [{ coverUrl: 'https://covers.example/messie.jpg' }] },
      ],
    })
  })

  // A volume the watch found announced with no date yet keeps its cover and
  // title in that edition: `editions` serves them, while `releases` — which
  // installed builds read as dated — still leaves it out.
  test('serves the cover of a volume announced with no date, outside its releases', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    fake.seed('saga-watches', 'dune--frank-herbert--fr', {
      key: 'dune--frank-herbert--fr',
      seriesId: 'dune--frank-herbert',
      name: 'Dune',
      language: 'fr',
      checkedAt: new Date('2026-09-20T08:00:00Z'),
      volumes: [
        {
          number: 2,
          title: 'Le Messie de Dune',
          coverUrl: 'https://covers.example/messie.jpg',
        },
      ],
    })
    answers = [aCatalogue]

    const result = await execute(
      '{ series(id: "dune--frank-herbert~fr") { spine { number releases { language } editions { language date title coverUrl } } } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.series).toEqual({
      spine: [
        { number: 1, releases: [], editions: [] },
        {
          number: 2,
          releases: [],
          editions: [
            {
              language: 'FR',
              date: null,
              title: 'Le Messie de Dune',
              coverUrl: 'https://covers.example/messie.jpg',
            },
          ],
        },
      ],
    })
  })

  // Paid for like the third step of a scan, without a scan: the month's counters
  // must say what the catalogue cost, and must not count a scan that never ran.
  test('records what the catalogue call cost, as a catalogue and not a scan', async () => {
    await addVolume('Dune', 1)
    answers = [aCatalogue]

    await openSeries()

    const [usage] = [...fake.snapshot('ai-usage').values()]
    expect(usage).toMatchObject({
      scans: 0,
      cacheHits: 0,
      catalogue: { promptTokens: 10, outputTokens: 5, thinkingTokens: 20, searches: 1 },
    })
  })

  // A reader can only have the world described for sagas they read: nothing in
  // the library names it, so there is no name and no author to ask about.
  test('describes nothing for a saga the reader holds no volume of', async () => {
    expect(await openSeries()).toBeNull()
    expect(calls).toEqual([])
  })

  // An author's page offers the sagas the reader holds nothing of, and opens
  // them on this very screen: the page names the saga, since no volume can.
  test('catalogues a saga the reader holds nothing of from the name proposed', async () => {
    answers = [aCatalogue]

    const result = await execute(
      `{ series(id: "dune--frank-herbert", proposed: { name: "Dune", author: "Frank Herbert" })
         { name author spine { number title } } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.series).toEqual(described)
    expect(calls).toEqual(['catalogue'])
  })

  // The catalogue is shared: a name and an author folding into another key
  // must not write over the saga asked for.
  test('ignores a proposed saga that does not fold into the id', async () => {
    const result = await execute(
      `{ series(id: "dune--frank-herbert", proposed: { name: "Hyperion", author: "Dan Simmons" })
         { name } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data?.series).toBeNull()
    expect(calls).toEqual([])
  })

  // The screen says the catalogue is missing rather than failing: the saga is
  // catalogued the next time it is opened, or by the next scan that touches it.
  test('answers with no catalogue, and no error, when the model call fails', async () => {
    await addVolume('Dune', 1)
    answers = [new Error('grounding is down')]

    expect(await openSeries()).toBeNull()
  })

  // Storing an empty catalogue would mark the saga as known and stop any later
  // opening from trying again with better grounding.
  test('stores no catalogue when the model finds no volumes', async () => {
    await addVolume('Dune', 1)
    answers = [{ ...aCatalogue, volumes: [] }]

    expect(await openSeries()).toBeNull()
    expect(fake.snapshot('series').size).toBe(0)
  })

  // The defect: a saga heard that Audible lists no recording of came back
  // empty, stored nothing, and made every later opening wait on the same
  // grounded call. What the model found nothing on is remembered for a while.
  test('does not ask again on the next opening when the model found nothing', async () => {
    await addVolume('Dune', 1)
    answers = [{ ...aCatalogue, volumes: [] }]

    expect(await openSeries()).toBeNull()
    expect(await openSeries()).toBeNull()

    expect(calls).toEqual(['catalogue'])
  })

  test('asks again once the empty answer is a month old', async () => {
    await addVolume('Le Messie de Dune', 2)
    fake.seed('series-misses', 'dune--frank-herbert', {
      id: 'dune--frank-herbert',
      missedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000),
    })
    answers = [aCatalogue]

    expect(await openSeries()).toEqual(described)
    expect(calls).toEqual(['catalogue'])
  })

  // A failed call says nothing about the saga: the next opening tries again.
  test('asks again on the next opening after a failed call', async () => {
    await addVolume('Le Messie de Dune', 2)
    answers = [new Error('grounding is down'), aCatalogue]

    expect(await openSeries()).toBeNull()
    expect(await openSeries()).toEqual(described)
    expect(calls).toEqual(['catalogue', 'catalogue'])
  })

  // The defect: a French reader opened a saga they hold in French and got the
  // English titles of its volumes. The catalogue is asked in the language of
  // the edition on the shelf, which is what the reader will look for — and
  // here the request itself carries no language at all, so it answers English.
  test('asks for the catalogue in the language of the edition the reader holds', async () => {
    await addVolume('Le Messie de Dune', 2, { language: 'FR' })
    answers = [aCatalogue]

    await openSeries()

    expect(prompts.catalogue).toContain('Édition : en français.')
  })

  // A saga held in two languages has two rows in the Series tab, and the row
  // the reader opened says which edition they want described.
  test('asks in the language of the edition the reader opened', async () => {
    await addVolume('Dune', 1, { language: 'EN' })
    await addVolume('Dune', 1, { language: 'FR' })
    answers = [aCatalogue]

    const result = await execute('{ series(id: "dune--frank-herbert", language: FR) { name } }')

    expect(result.errors).toBeUndefined()
    expect(prompts.catalogue).toContain('Édition : en français.')
  })
})

describe('refreshing a saga catalogue', () => {
  const stale = {
    name: 'Dune',
    author: 'Frank Herbert',
    volumes: [{ kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 }],
  }
  const fresh = {
    ...stale,
    volumes: [
      ...stale.volumes,
      { kind: 'main', number: 2, title: 'Le Messie de Dune', publishedIn: 1969 },
    ],
  }

  const spineOf = async () => {
    const result = await execute('{ series(id: "dune--frank-herbert") { spine { title } } }')
    expect(result.errors).toBeUndefined()
    return (result.data?.series as { spine: { title: string }[] } | null)?.spine
  }

  const refresh = async () => {
    const result = await execute(
      'mutation { refreshSeries(seriesId: "dune--frank-herbert") { spine { title } } }',
    )
    expect(result.errors).toBeUndefined()
    return result.data?.refreshSeries as { spine: { title: string }[] } | null
  }

  // A catalogue is written once and read by everyone, so a volume announced
  // after that first call never appears — nor does a wrong-language catalogue
  // ever get another chance. The reader can ask the world again.
  // The clock moves a day on between a catalogue and its refresh: a refresh within the
  // day answers the stored catalogue without asking the model.
  const aDayLater = () => setSystemTime(new Date(Date.now() + 25 * 60 * 60 * 1000))
  afterEach(() => setSystemTime())

  test('replaces the stored catalogue with a fresh model call', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    answers = [stale]
    await spineOf()

    aDayLater()
    answers = [fresh]
    expect(await refresh()).toEqual({
      spine: [{ title: 'Dune' }, { title: 'Le Messie de Dune' }],
    })

    expect(calls).toEqual(['catalogue', 'catalogue'])
    expect(await spineOf()).toEqual([{ title: 'Dune' }, { title: 'Le Messie de Dune' }])
    expect(prompts.catalogue).toContain('Édition : en français.')
  })

  // A failed refresh must not cost the reader the catalogue they had: the
  // screen keeps showing it, and says the refresh did not go through.
  test('keeps the previous catalogue when the model fails or finds nothing', async () => {
    await addVolume('Dune', 1)
    answers = [stale]
    await spineOf()

    aDayLater()
    answers = [new Error('grounding is down')]
    expect(await refresh()).toBeNull()
    answers = [{ ...stale, volumes: [] }]
    expect(await refresh()).toBeNull()

    expect(await spineOf()).toEqual([{ title: 'Dune' }])
  })

  // The reader asking is what the remembered empty answer waits for.
  test('asks the model even when it found nothing on the last opening', async () => {
    await addVolume('Dune', 1)
    answers = [{ ...stale, volumes: [] }]
    expect(await spineOf()).toBeUndefined()

    answers = [stale]
    expect(await refresh()).toEqual({ spine: [{ title: 'Dune' }] })
    expect(await spineOf()).toEqual([{ title: 'Dune' }])
  })

  test('asks the model once a day at most, answering the stored catalogue within the day', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    answers = [stale]
    await spineOf()

    answers = [fresh]
    expect(await refresh()).toEqual({ spine: [{ title: 'Dune' }] })
    expect(calls).toEqual(['catalogue'])
  })

  test('refreshes nothing for a saga the reader holds no volume of', async () => {
    expect(await refresh()).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('the sagas a reader follows, a page at a time', () => {
  test('cuts the pages from one order, with what follows', async () => {
    for (const name of ['Dune', 'Fondation', 'Hypérion']) {
      const result = await execute(
        `mutation { addBook(input: { title: "${name} 1", authors: ["Auteur"], ` +
          `series: { id: "${name.toLowerCase()}--auteur", name: "${name}", volume: 1, kind: MAIN } }) { id } }`,
      )
      expect(result.errors).toBeUndefined()
    }

    const whole = await mySeriesPage('limit: 10')
    expect(whole.items).toHaveLength(3)

    const first = await mySeriesPage('limit: 2')
    expect(first).toMatchObject({ hasMore: true, items: whole.items.slice(0, 2) })

    const second = await mySeriesPage(`limit: 2, after: "${first.endCursor}"`)
    expect(second).toMatchObject({ hasMore: false, items: whole.items.slice(2) })
  })

  test('still skips rows for the builds that send an offset', async () => {
    for (const name of ['Dune', 'Fondation', 'Hypérion']) {
      const result = await execute(
        `mutation { addBook(input: { title: "${name} 1", authors: ["Auteur"], ` +
          `series: { id: "${name.toLowerCase()}--auteur", name: "${name}", volume: 1, kind: MAIN } }) { id } }`,
      )
      expect(result.errors).toBeUndefined()
    }

    const whole = await mySeriesPage('limit: 10')
    const second = await mySeriesPage('limit: 2, offset: 2')

    expect(second).toMatchObject({ hasMore: false, items: whole.items.slice(2) })
  })
})

describe('the Series tab, newest first', () => {
  const addSaga = async (name: string, genre: string, volume = 1) => {
    const result = await execute(
      `mutation { addBook(input: { title: "${name} ${volume}", authors: ["Auteur"], genre: ${genre}, ` +
        `series: { id: "${name.toLowerCase()}--auteur", name: "${name}", volume: ${volume}, kind: MAIN } }) { id } }`,
    )
    expect(result.errors).toBeUndefined()
    return (result.data as { addBook: { id: string } }).addBook.id
  }

  const setStatus = async (bookId: string, status: string) => {
    const result = await execute(
      `mutation { setReadingStatus(id: "${bookId}", status: ${status}) { id } }`,
    )
    expect(result.errors).toBeUndefined()
  }

  // Paginated, the phone cannot order rows itself without a page landing late
  // reshuffling what is drawn: the pages come ordered, the phone cuts months.
  test('orders the sagas on their latest shelved volume, whatever their genre or state', async () => {
    const finished = await addSaga('Berserk', 'FANTASY')
    const started = await addSaga('Culture', 'SCIENCE_FICTION')
    // Two stamps in one millisecond would tie and keep the incoming order.
    await Bun.sleep(5)
    await addSaga('Anathem', 'SCIENCE_FICTION')
    await Bun.sleep(5)
    await setStatus(started, 'READING')
    await Bun.sleep(5)
    await setStatus(finished, 'READ')

    const result = await execute('{ mySeriesPage(limit: 10) { items { name state shelvedAt } } }')
    expect(result.errors).toBeUndefined()
    const { items } = (
      result.data as {
        mySeriesPage: { items: { name: string; state: string | null; shelvedAt: string }[] }
      }
    ).mySeriesPage
    expect(items.map(({ name, state }) => ({ name, state }))).toEqual([
      { name: 'Berserk', state: null },
      { name: 'Culture', state: 'IN_PROGRESS' },
      { name: 'Anathem', state: 'NOT_STARTED' },
    ])
    const dates = items.map((item) => Date.parse(item.shelvedAt))
    expect(dates).toEqual([...dates].sort((left, right) => right - left))
  })

  // A saga is dated by its most recent volume, not by its first.
  test('dates a saga by the volume shelved last', async () => {
    const first = await addSaga('Dune', 'SCIENCE_FICTION')
    await Bun.sleep(5)
    await addSaga('Wheel', 'FANTASY')
    await Bun.sleep(5)
    await addSaga('Dune', 'SCIENCE_FICTION', 2)
    expect(first).toBeString()

    const result = await execute('{ mySeriesPage(limit: 10) { items { name } } }')
    expect(result.errors).toBeUndefined()
    expect(result.data?.mySeriesPage).toEqual({ items: [{ name: 'Dune' }, { name: 'Wheel' }] })
  })

  test('keeps only the sagas in one state', async () => {
    const finished = await addSaga('Berserk', 'FANTASY')
    await addSaga('Dune', 'SCIENCE_FICTION')
    await setStatus(finished, 'READ')

    // Every owned volume read and no catalogue: unknown, kept with the complete.
    const complete = await execute('{ mySeriesPage(state: COMPLETE) { items { name } } }')
    expect(complete.data?.mySeriesPage).toEqual({ items: [{ name: 'Berserk' }] })
  })

  test('ranks the favourites: hearts first, then five stars down to one', async () => {
    await addSaga('Berserk', 'FANTASY')
    await addSaga('Dune', 'SCIENCE_FICTION')
    await addSaga('Wheel', 'FANTASY')
    await addSaga('Hyperion', 'SCIENCE_FICTION')
    await execute('mutation { rateSeries(seriesId: "berserk--auteur", rating: 3) { rating } }')
    await execute('mutation { rateSeries(seriesId: "wheel--auteur", rating: 5) { rating } }')
    await execute(
      'mutation { setSeriesFavorite(seriesId: "dune--auteur", favorite: true) { favorite } }',
    )

    const loved = await execute('{ mySeriesPage(loved: true) { items { name } } }')

    expect(loved.errors).toBeUndefined()
    // Hyperion, never judged, stays out.
    expect(loved.data?.mySeriesPage).toEqual({
      items: [{ name: 'Dune' }, { name: 'Wheel' }, { name: 'Berserk' }],
    })
  })
})

describe('removing a saga from the library', () => {
  test('removes every volume and the opinion, and nothing else', async () => {
    await addVolume('Dune', 1)
    await addVolume('Le Messie de Dune', 2)
    await execute(
      'mutation { addBook(input: { title: "Hypérion", authors: ["Dan Simmons"] }) { id } }',
    )
    await execute('mutation { rateSeries(seriesId: "dune--frank-herbert", rating: 4) { rating } }')

    const removed = await execute('mutation { deleteSeries(seriesId: "dune--frank-herbert") }')
    expect(removed.errors).toBeUndefined()
    expect(removed.data?.deleteSeries).toBe(2)

    const left = await execute(
      '{ mySeries { name } seriesOpinion(seriesId: "dune--frank-herbert") { rating } }',
    )
    expect(left.data).toEqual({ mySeries: [], seriesOpinion: null })
  })

  // The Series tab shows a saga held in two languages as two rows, and the
  // reader removes the row they see: the other edition is a different set of
  // books, and their opinion is of the work, which they still hold.
  test('removes one edition of a saga and leaves the other, with the opinion', async () => {
    await addVolume('Dune', 1, { language: 'EN' })
    await addVolume('Dune Messiah', 2, { language: 'EN' })
    await addVolume('Dune', 1, { language: 'FR' })
    await execute('mutation { rateSeries(seriesId: "dune--frank-herbert", rating: 4) { rating } }')

    const removed = await execute(
      'mutation { deleteSeries(seriesId: "dune--frank-herbert", language: EN) }',
    )
    expect(removed.errors).toBeUndefined()
    expect(removed.data?.deleteSeries).toBe(2)

    const left = await execute(
      '{ mySeries { language ownedCount } seriesOpinion(seriesId: "dune--frank-herbert") { rating } }',
    )
    expect(left.data).toEqual({
      mySeries: [{ language: 'FR', ownedCount: 1 }],
      seriesOpinion: { rating: 4 },
    })
  })

  test('forgets the opinion once the last edition is gone', async () => {
    await addVolume('Dune', 1, { language: 'EN' })
    await execute('mutation { rateSeries(seriesId: "dune--frank-herbert", rating: 4) { rating } }')

    await execute('mutation { deleteSeries(seriesId: "dune--frank-herbert", language: EN) }')

    const left = await execute('{ seriesOpinion(seriesId: "dune--frank-herbert") { rating } }')
    expect(left.data).toEqual({ seriesOpinion: null })
  })

  test('removes nothing from a saga the reader holds no volume of', async () => {
    const removed = await execute('mutation { deleteSeries(seriesId: "dune--frank-herbert") }')
    expect(removed.data?.deleteSeries).toBe(0)
  })
})

describe('merging a duplicate saga', () => {
  const addDuplicate = (title: string, volume: number) =>
    execute(
      `mutation { addBook(input: {
        title: "${title}"
        authors: ["Frank Herbert"]
        series: { id: "dune-fr--frank-herbert", name: "Dune (French Edition)", volume: ${volume}, kind: MAIN }
      }) { id } }`,
    )

  test('files the duplicate under the kept saga and takes it off the tab', async () => {
    await addVolume('Dune', 1)
    await addDuplicate('Le Messie de Dune', 2)
    await execute(
      'mutation { rateSeries(seriesId: "dune-fr--frank-herbert", rating: 2) { rating } }',
    )

    const merged = await execute(
      'mutation { mergeSeries(seriesId: "dune-fr--frank-herbert", intoSeriesId: "dune--frank-herbert") }',
    )
    expect(merged.errors).toBeUndefined()
    expect(merged.data?.mergeSeries).toBe(1)

    const left = await execute(
      '{ mySeries { id name ownedCount } seriesOpinion(seriesId: "dune-fr--frank-herbert") { rating } }',
    )
    expect(left.data).toEqual({
      mySeries: [{ id: 'dune--frank-herbert~en', name: 'Dune', ownedCount: 2 }],
      seriesOpinion: null,
    })
  })

  test('refuses a kept saga the reader holds nothing of', async () => {
    await addDuplicate('Le Messie de Dune', 2)

    const merged = await execute(
      'mutation { mergeSeries(seriesId: "dune-fr--frank-herbert", intoSeriesId: "dune--frank-herbert") }',
    )
    expect(merged.errors?.[0]?.extensions?.code).toBe('NOT_FOUND')
  })
})

describe('a saga the reader counted themselves', () => {
  const DUNE = 'dune--frank-herbert'
  const aCatalogue = {
    name: 'Dune',
    author: 'Frank Herbert',
    volumes: [
      { kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 },
      { kind: 'main', number: 2, title: 'Le Messie de Dune', publishedIn: 1969 },
    ],
  }

  const declare = async (count: number) => {
    const result = await execute(
      `mutation { declareSeriesVolumeCount(seriesId: "${DUNE}", count: ${count}) { volumeCount } }`,
    )
    expect(result.errors).toBeUndefined()
    return result.data?.declareSeriesVolumeCount
  }

  const openSeries = async () => {
    const result = await execute(
      `{ series(id: "${DUNE}") { name author provisional spine { number title } } }`,
    )
    expect(result.errors).toBeUndefined()
    return result.data?.series
  }

  // The model failed or was never asked, and the reader knows the saga has
  // three volumes: their screen draws those three, theirs by their titles, the
  // rest by the saga's name — without a model call on every opening.
  test('draws the declared count as a catalogue, without asking the model', async () => {
    await addVolume('Le Messie de Dune', 2)

    expect(await declare(3)).toEqual({ volumeCount: 3 })
    expect(await openSeries()).toEqual({
      name: 'Dune',
      author: 'Frank Herbert',
      provisional: true,
      spine: [
        { number: 1, title: 'Dune' },
        { number: 2, title: 'Le Messie de Dune' },
        { number: 3, title: 'Dune' },
      ],
    })
    expect(calls).toEqual([])
  })

  test('never writes the count into the shared catalogue', async () => {
    await addVolume('Dune', 1)

    await declare(3)
    await openSeries()

    expect(fake.data('series', DUNE)).toBeNull()
  })

  test('measures the saga against the declared count on the Series tab', async () => {
    await addVolume('Dune', 1, { status: 'READ' })
    await declare(3)

    const result = await execute(
      '{ mySeries { state progress { readCount totalCount } catalogue { provisional } } }',
    )
    expect(result.errors).toBeUndefined()
    expect(result.data?.mySeries).toEqual([
      {
        state: 'IN_PROGRESS',
        progress: { readCount: 1, totalCount: 3 },
        catalogue: { provisional: true },
      },
    ])
  })

  test('measures the saga against the declared count on the dashboard', async () => {
    await addVolume('Dune', 1, { status: 'READ' })
    await declare(3)

    const result = await execute(
      '{ dashboard(timeZone: "Europe/Paris") { series { name readCount totalCount } } }',
    )
    expect(result.errors).toBeUndefined()
    expect(result.data?.dashboard).toEqual({
      series: [{ name: 'Dune', readCount: 1, totalCount: 3 }],
    })
  })

  // The count is a stopgap: the world's own catalogue wins the day it is asked.
  test('gives way to the catalogue the model builds on demand', async () => {
    await addVolume('Le Messie de Dune', 2)
    await declare(3)
    answers = [aCatalogue]

    const refreshed = await execute(
      `mutation { refreshSeries(seriesId: "${DUNE}") { provisional spine { number } } }`,
    )
    expect(refreshed.errors).toBeUndefined()
    expect(refreshed.data?.refreshSeries).toEqual({
      provisional: false,
      spine: [{ number: 1 }, { number: 2 }],
    })

    expect(await openSeries()).toMatchObject({ provisional: false })
    expect(calls).toEqual(['catalogue'])
  })
})

describe('a saga the reader stopped following', () => {
  const DUNE = 'dune--frank-herbert'
  const unfollow = async (followed = false) => {
    const result = await execute(
      `mutation { setSeriesFollowed(seriesId: "${DUNE}", followed: ${followed}) { followed } }`,
    )
    expect(result.errors).toBeUndefined()
    return result.data?.setSeriesFollowed
  }
  const states = async (filter = '') => {
    const result = await execute(`{ mySeriesPage${filter} { items { name state } } }`)
    expect(result.errors).toBeUndefined()
    return (result.data as { mySeriesPage: { items: { name: string; state: string }[] } })
      .mySeriesPage.items
  }

  test('is set aside in a state of its own, out of the sagas in progress', async () => {
    await addVolume('Dune', 1, { status: 'READING' })

    expect(await unfollow()).toEqual({ followed: false })

    // Still on the list by date, which is the whole shelf, and under its own filter.
    expect(await states()).toEqual([{ name: 'Dune', state: 'UNFOLLOWED' }])
    expect(await states('(state: IN_PROGRESS)')).toEqual([])
    expect(await states('(state: UNFOLLOWED)')).toEqual([{ name: 'Dune', state: 'UNFOLLOWED' }])
  })

  test('takes its place back once the reader follows it again', async () => {
    await addVolume('Dune', 1, { status: 'READING' })
    await unfollow()

    expect(await unfollow(true)).toEqual({ followed: true })
    expect(await states()).toEqual([{ name: 'Dune', state: 'IN_PROGRESS' }])
  })

  // Two editions are two sets of books: setting the English one aside says
  // nothing about the French one on the shelf beside it.
  test('sets aside one edition, and leaves the other followed', async () => {
    await addVolume('Dune', 1, { language: 'FR', status: 'READING' })
    await addVolume('Dune', 1, { language: 'EN', status: 'READING' })
    const setEnglish = async (followed: boolean) => {
      const result = await execute(
        `mutation { setSeriesFollowed(seriesId: "${DUNE}", followed: ${followed}, language: EN) {
          followed unfollowedLanguages
        } }`,
      )
      expect(result.errors).toBeUndefined()
      return result.data?.setSeriesFollowed
    }
    const editions = async (filter = '') => {
      const result = await execute(`{ mySeriesPage${filter} { items { language state } } }`)
      expect(result.errors).toBeUndefined()
      const items = (
        result.data as { mySeriesPage: { items: { language: string; state: string }[] } }
      ).mySeriesPage.items
      return [...items].sort((left, right) => left.language.localeCompare(right.language))
    }

    expect(await setEnglish(false)).toEqual({ followed: true, unfollowedLanguages: ['EN'] })
    expect(await editions()).toEqual([
      { language: 'EN', state: 'UNFOLLOWED' },
      { language: 'FR', state: 'IN_PROGRESS' },
    ])
    expect(await editions('(state: UNFOLLOWED)')).toEqual([{ language: 'EN', state: 'UNFOLLOWED' }])

    expect(await setEnglish(true)).toEqual({ followed: true, unfollowedLanguages: [] })
    expect(await editions()).toEqual([
      { language: 'EN', state: 'IN_PROGRESS' },
      { language: 'FR', state: 'IN_PROGRESS' },
    ])
  })

  // Without an edition, from the dashboard card that draws them all as one,
  // the whole saga is set aside.
  test('sets aside every edition when none is named', async () => {
    await addVolume('Dune', 1, { language: 'FR', status: 'READING' })
    await addVolume('Dune', 1, { language: 'EN', status: 'READING' })

    await unfollow()

    const result = await execute('{ mySeriesPage(state: UNFOLLOWED) { items { state } } }')
    expect(result.data?.mySeriesPage).toEqual({
      items: [{ state: 'UNFOLLOWED' }, { state: 'UNFOLLOWED' }],
    })
  })

  test('leaves the volumes as they were', async () => {
    await addVolume('Dune', 1, { status: 'READING' })
    await unfollow()

    const result = await execute('{ libraryPage { books { title status } } }')
    expect(result.data?.libraryPage).toEqual({ books: [{ title: 'Dune', status: 'READING' }] })
  })
})

describe('one row of the Series tab', () => {
  const followedRow = async (language?: string) => {
    const result = await execute(
      `{ myFollowedSeries(seriesId: "dune--frank-herbert"${language ? `, language: ${language}` : ''}) {
        name language ownedCount
      } }`,
    )
    expect(result.errors).toBeUndefined()
    return result.data?.myFollowedSeries
  }

  test('answers the edition asked for', async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    await addVolume('Le Messie de Dune', 2, { language: 'FR' })
    await addVolume('Dune', 1, { language: 'EN' })

    expect(await followedRow('FR')).toEqual({ name: 'Dune', language: 'FR', ownedCount: 2 })
  })

  test('answers nothing once the reader holds none of it', async () => {
    await addVolume('Dune', 1, { language: 'FR' })

    expect(await followedRow('EN')).toBeNull()
  })
})

describe('a saga opened without waiting for its catalogue', () => {
  test('answers the volumes held, awaiting, with no model call', async () => {
    await addVolume('Le Messie de Dune', 2)
    calls.length = 0

    const result = await execute(
      `{ series(id: "dune--frank-herbert", waitForCatalogue: false) {
        name awaitingCatalogue provisional spine { number }
      } }`,
    )

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      series: {
        name: 'Dune',
        awaitingCatalogue: true,
        provisional: false,
        spine: [{ number: 2 }],
      },
    })
    expect(calls).toEqual([])
  })
})

// Each edition is a series of its own: its id is written on its books and
// handed out by the server, and a client passes it back alone — no language
// beside it, nothing built.
describe('a saga opened by the series id of one edition', () => {
  const holdBothEditions = async () => {
    await addVolume('Dune', 1, { language: 'FR' })
    await addVolume('Le Messie de Dune', 2, { language: 'FR' })
    await addVolume('Dune (EN)', 1, { language: 'EN' })
  }

  test('hands out the id of the edition on every book', async () => {
    await holdBothEditions()

    const result = await execute('{ library { books { title series { id } } } }')

    expect(result.errors).toBeUndefined()
    const books = (
      result.data as { library: { books: { title: string; series: { id: string } }[] }[] }
    ).library.flatMap((section) => section.books)
    expect(Object.fromEntries(books.map((book) => [book.title, book.series.id]))).toEqual({
      Dune: 'dune--frank-herbert~fr',
      'Le Messie de Dune': 'dune--frank-herbert~fr',
      'Dune (EN)': 'dune--frank-herbert~en',
    })
  })

  test('answers that edition’s volumes alone, with no language passed', async () => {
    await holdBothEditions()

    const result = await execute(
      '{ mySeriesVolumes(seriesId: "dune--frank-herbert~en") { title } myFollowedSeries(seriesId: "dune--frank-herbert~fr") { id saga language ownedCount } }',
    )

    expect(result.errors).toBeUndefined()
    expect(result.data).toEqual({
      mySeriesVolumes: [{ title: 'Dune (EN)' }],
      myFollowedSeries: {
        id: 'dune--frank-herbert~fr',
        saga: 'dune--frank-herbert',
        language: 'FR',
        ownedCount: 2,
      },
    })
  })

  test('opens the catalogue of that edition', async () => {
    await holdBothEditions()
    answers = [
      {
        name: 'Dune Chronicles',
        author: 'Frank Herbert',
        volumes: [{ kind: 'main', number: 1, title: 'Dune', publishedIn: 1965 }],
      },
    ]

    const result = await execute('{ series(id: "dune--frank-herbert~en") { id language name } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.series).toEqual({
      id: 'dune--frank-herbert~en',
      language: 'EN',
      name: 'Dune Chronicles',
    })
    expect(fake.data('series', 'dune--frank-herbert~en')).toMatchObject({
      id: 'dune--frank-herbert~en',
      saga: 'dune--frank-herbert',
      language: 'en',
    })
  })

  test('removes that edition and leaves the other', async () => {
    await holdBothEditions()

    const removed = await execute('mutation { deleteSeries(seriesId: "dune--frank-herbert~fr") }')

    expect(removed.data?.deleteSeries).toBe(2)
    expect(await mySeries()).toMatchObject([{ id: 'dune--frank-herbert~en', ownedCount: 1 }])
  })

  // The opinion is of the work: rated from one edition, it shows on both.
  test('rates the saga, whichever edition it is rated from', async () => {
    await holdBothEditions()

    await execute(
      'mutation { rateSeries(seriesId: "dune--frank-herbert~en", rating: 4) { rating } }',
    )
    const result = await execute('{ mySeries { id opinion { seriesId rating } } }')

    expect(result.errors).toBeUndefined()
    expect(result.data?.mySeries).toEqual([
      { id: 'dune--frank-herbert~en', opinion: { seriesId: 'dune--frank-herbert', rating: 4 } },
      { id: 'dune--frank-herbert~fr', opinion: { seriesId: 'dune--frank-herbert', rating: 4 } },
    ])
  })

  test('sets one edition aside and leaves the other followed', async () => {
    await holdBothEditions()

    await execute(
      'mutation { setSeriesFollowed(seriesId: "dune--frank-herbert~en", followed: false) { followed } }',
    )
    const result = await execute('{ mySeries { id state } }')

    expect(result.data?.mySeries).toEqual([
      { id: 'dune--frank-herbert~en', state: 'UNFOLLOWED' },
      { id: 'dune--frank-herbert~fr', state: 'NOT_STARTED' },
    ])
  })

  // An installed build sends the bare saga key with the language beside it,
  // as it always has: it lands on the same edition.
  test('still answers a build that sends the saga key and a language', async () => {
    await holdBothEditions()

    const result = await execute(
      '{ mySeriesVolumes(seriesId: "dune--frank-herbert", language: EN) { title } }',
    )

    expect(result.data?.mySeriesVolumes).toEqual([{ title: 'Dune (EN)' }])
  })
})
