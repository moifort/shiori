import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  type DefinitionNode,
  type FragmentDefinitionNode,
  graphql,
  Kind,
  type OperationDefinitionNode,
  parse,
  print,
  visit,
} from 'graphql'
import type { UserId } from '~/domain/shared/types'
import {
  type FakeFirestore,
  fakeDb,
  resetFakeFirestore,
  startFakeRequest,
} from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))
mock.module('~/system/object-store', () => ({
  objectStore: () => ({ downloadUrl: async () => 'https://fake.store/cover' }),
}))
mock.module('~/domain/suggestion/infrastructure/claude', () => ({
  isConfigured: () => true,
  ask: async () => '[]',
}))
mock.module('~/domain/suggestion/infrastructure/catalogue', () => ({ coverOf: async () => null }))

const { schema } = await import('~/domain/shared/graphql/schema')
const { BookUseCase } = await import('~/domain/book/use-case')
const { SeriesName, VolumeNumber, seriesKeyOf } = await import('~/domain/series/primitives')
const { AuthorName, BookTitle, StarRating } = await import('~/domain/shared/primitives')

// The app's own operations, read from the iOS sources, so the budgets below
// are the exact ones the installed app pays rather than queries written for the
// test.
const features = join(import.meta.dir, '../../../../ios/Shiori/Features')
const definitions: DefinitionNode[] = readdirSync(features).flatMap((feature) => {
  const folder = join(features, feature, 'GraphQL')
  try {
    return readdirSync(folder)
      .filter((file) => file.endsWith('.graphql'))
      .flatMap((file) => parse(readFileSync(join(folder, file), 'utf8')).definitions)
  } catch {
    return []
  }
})
const fragments = new Map(
  definitions
    .filter((node): node is FragmentDefinitionNode => node.kind === Kind.FRAGMENT_DEFINITION)
    .map((node) => [node.name.value, node]),
)
const operations = new Map(
  definitions
    .filter((node): node is OperationDefinitionNode => node.kind === Kind.OPERATION_DEFINITION)
    .map((node) => [node.name?.value ?? '', node]),
)

const documentOf = (name: string): string => {
  const operation = operations.get(name)
  if (!operation) throw new Error(`No operation ${name} in the iOS sources`)
  const needed = new Map<string, FragmentDefinitionNode>()
  const collect = (node: OperationDefinitionNode | FragmentDefinitionNode) =>
    visit(node, {
      FragmentSpread: ({ name: { value } }) => {
        const fragment = fragments.get(value)
        if (!fragment || needed.has(value)) return
        needed.set(value, fragment)
        collect(fragment)
      },
    })
  collect(operation)
  return [operation, ...needed.values()].map(print).join('\n')
}

const reader = 'reader' as UserId
const french = { node: { req: { headers: { 'accept-language': 'fr-FR' } } } }

let fake: FakeFirestore

type Measurement = {
  docReads: number
  queryReads: number
  queriedDocs: number
  billed: number
  data: unknown
}

/** Execute one operation in a fresh HTTP request context and return its split
 *  Firestore read counts alongside its GraphQL payload. */
const measure = async (
  name: string,
  variableValues: Record<string, unknown> = {},
): Promise<Measurement> => {
  startFakeRequest()
  const before = {
    docReads: fake.docReads,
    queryReads: fake.queryReads,
    queriedDocs: fake.queriedDocs,
  }
  const result = await graphql({
    schema,
    source: documentOf(name),
    variableValues,
    contextValue: { event: french, userId: reader },
  })
  expect(result.errors).toBeUndefined()
  const docReads = fake.docReads - before.docReads
  const queryReads = fake.queryReads - before.queryReads
  const queriedDocs = fake.queriedDocs - before.queriedDocs
  return { docReads, queryReads, queriedDocs, billed: docReads + queriedDocs, data: result.data }
}

beforeEach(async () => {
  fake = resetFakeFirestore()
  // Twelve sagas of five volumes, a third of them recordings, and forty
  // standalone novels: 100 books matching the production baseline.
  for (let saga = 0; saga < 12; saga++) {
    const format = saga % 3 === 0 ? 'audiobook' : 'book'
    const author = `Author ${saga % 6}`
    for (let volume = 1; volume <= 5; volume++) {
      const key = seriesKeyOf(`Saga ${saga}`, author, format)
      const added = await BookUseCase.add(reader, {
        title: BookTitle(`Saga ${saga}, volume ${volume}`),
        authors: [AuthorName(author)],
        status: volume < 3 ? 'read' : 'to-read',
        language: 'fr',
        format,
        series: {
          saga: key,
          name: SeriesName(`Saga ${saga}`),
          volume: VolumeNumber(volume),
          kind: 'main',
        },
      })
      if (volume === 1 && typeof added === 'object' && 'id' in added)
        await BookUseCase.rate(reader, added.id, StarRating(5))
    }
  }
  for (let novel = 0; novel < 40; novel++)
    await BookUseCase.add(reader, {
      title: BookTitle(`Novel ${novel}`),
      authors: [AuthorName(`Novelist ${novel % 10}`)],
      status: 'read',
      language: 'fr',
    })
})

describe('re-opening the most frequent screens', () => {
  test('NewsOpening skips the library scan on a second request and answers identically', async () => {
    const first = await measure('NewsOpening', { limit: 20 })
    const again = await measure('NewsOpening', { limit: 20 })

    expect(again.data).toEqual(first.data)
    expect(again.queriedDocs).toBe(0)
    // One of them reads the reader's hearted authors, once a request, for the
    // releases' `favoriteAuthor`: no projection holds them.
    expect(again.queryReads).toBe(9)
    expect(again.docReads).toBe(30)
  })

  test('LibraryShelves skips the library scan on a second request and answers identically', async () => {
    const first = await measure('LibraryShelves')
    const again = await measure('LibraryShelves')

    expect(again.data).toEqual(first.data)
    expect(again.queriedDocs).toBe(0)
    expect(again.queryReads).toBe(3)
    expect(again.docReads).toBe(25)
  })

  test('MySeriesPage skips the library scan on a second request and answers identically', async () => {
    const first = await measure('MySeriesPage', { limit: 30 })
    const again = await measure('MySeriesPage', { limit: 30 })

    expect(again.data).toEqual(first.data)
    expect(again.queriedDocs).toBe(0)
    expect(again.queryReads).toBe(1)
    expect(again.docReads).toBe(25)
  })

  test('LibrarySearchIndex skips the library scan on a second request and answers identically', async () => {
    const first = await measure('LibrarySearchIndex')
    const again = await measure('LibrarySearchIndex')

    expect(again.data).toEqual(first.data)
    expect(again.queriedDocs).toBe(0)
    expect(again.queryReads).toBe(0)
    expect(again.docReads).toBe(25)
  })

  test('HomeOpening skips the library scan on a second request and answers identically', async () => {
    const first = await measure('HomeOpening', { timeZone: 'Europe/Paris' })
    const again = await measure('HomeOpening', { timeZone: 'Europe/Paris' })

    expect(again.data).toEqual(first.data)
    expect(again.queriedDocs).toBe(0)
    expect(again.queryReads).toBe(5)
    expect(again.docReads).toBe(5)
  })

  test('the five target screens together stay well under half of the 608-read baseline', async () => {
    const targets: [string, Record<string, unknown>][] = [
      ['NewsOpening', { limit: 20 }],
      ['LibraryShelves', {}],
      ['MySeriesPage', { limit: 30 }],
      ['LibrarySearchIndex', {}],
      ['HomeOpening', { timeZone: 'Europe/Paris' }],
    ]
    let billedAgain = 0
    for (const [name, vars] of targets) {
      const first = await measure(name, vars)
      const again = await measure(name, vars)
      expect(again.data).toEqual(first.data)
      expect(again.queriedDocs).toBe(0)
      billedAgain += again.billed
    }
    // Baseline was 608 (130 + 125 + 124 + 124 + 105); target is <= 304.
    expect(billedAgain).toBeLessThanOrEqual(115)
    expect(billedAgain).toBeLessThanOrEqual(304)
  })

  test('DiscoverSides and MyAuthorsPage also skip the library scan on a second request', async () => {
    const firstSides = await measure('DiscoverSides', { withAwards: true, awardsFormat: 'BOOK' })
    const againSides = await measure('DiscoverSides', { withAwards: true, awardsFormat: 'BOOK' })
    expect(againSides.data).toEqual(firstSides.data)
    expect(againSides.queriedDocs).toBe(0)
    expect(againSides.queryReads).toBe(3)
    expect(againSides.docReads).toBe(1)

    const firstAuthors = await measure('MyAuthorsPage', { limit: 30 })
    const againAuthors = await measure('MyAuthorsPage', { limit: 30 })
    expect(againAuthors.data).toEqual(firstAuthors.data)
    expect(againAuthors.queriedDocs).toBe(0)
    expect(againAuthors.queryReads).toBe(2)
    expect(againAuthors.docReads).toBe(1)
  })
})
