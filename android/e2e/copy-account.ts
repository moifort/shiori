#!/usr/bin/env bun
/**
 * Copies a reader's library to the permanent E2E test account B, once, so the nightly run's
 * friend journeys (A looking at B's shelves) see a real library: books with their status,
 * rating, review, dates and formats, the sagas followed, the editions awaited, the favourite
 * authors and narrators.
 *
 * Not copied: Audible and Kindle connections, friendships, subscriptions, entitlements, quotas,
 * notifications, AI-made content (discoveries, suggestions, recommendations, awards), catalogue
 * corrections (shared by every reader) and the analytics projection (rebuilt by the server).
 *
 * Firestore REST with the caller's own gcloud session (`gcloud auth print-access-token`); the
 * script holds no credential. Dry run by default: it prints what it would write. `--write` writes,
 * after removing whatever an earlier copy left on the target, so a rerun converges.
 *
 * Usage: bun android/e2e/copy-account.ts --from <email> --to <email> [--write]
 */
import { randomUUID } from 'node:crypto'

const PROJECT = 'shiori-polyforms'
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)`
// The reader's own records, each naming its owner in `userId`.
const COLLECTIONS = [
  'books',
  'series-opinions',
  'awaited-editions',
  'wishes',
  'author-favorites',
  'narrator-favorites',
] as const

const args = process.argv.slice(2)
const arg = (name: string) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}
const from = arg('--from')
const to = arg('--to')
const write = args.includes('--write')
if (!from || !to) throw new Error('usage: --from <email> --to <email> [--write]')

const token = (await Bun.$`gcloud auth print-access-token`.text()).trim()
const headers = {
  Authorization: `Bearer ${token}`,
  'x-goog-user-project': PROJECT,
  'Content-Type': 'application/json',
}

const call = async (url: string, body?: unknown) => {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`)
  return response.json()
}

const lookup = await call(
  `https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:lookup`,
  { email: [from, to] },
)
const uidOf = (email: string) =>
  (lookup.users ?? []).find((user: { email: string }) => user.email === email)?.localId as
    | string
    | undefined
const source = uidOf(from)
const target = uidOf(to)
if (!source || !target) throw new Error(`unknown account: ${!source ? from : to}`)

type Value = Record<string, unknown>
type Document = { name: string; fields: Record<string, Value> }

const documentsOf = async (collection: string, userId: string): Promise<Document[]> => {
  const rows = await call(`${BASE}/documents:runQuery`, {
    structuredQuery: {
      from: [{ collectionId: collection }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'userId' },
          op: 'EQUAL',
          value: { stringValue: userId },
        },
      },
    },
  })
  return rows.flatMap((row: { document?: Document }) => (row.document ? [row.document] : []))
}

const idOf = (document: Document) => document.name.split('/').pop() as string

// Every source record, then the new id of each: an id that embeds the owner's uid keeps its
// shape with the target's, a random one (a book) gets a fresh UUID, and any field naming an old
// id names the new one.
const sourceDocuments = new Map<string, Document[]>()
for (const collection of COLLECTIONS)
  sourceDocuments.set(collection, await documentsOf(collection, source))
const renamed = new Map<string, string>()
for (const documents of sourceDocuments.values())
  for (const document of documents) {
    const id = idOf(document)
    renamed.set(id, id.includes(source) ? id.replaceAll(source, target) : randomUUID())
  }

const rewrite = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(rewrite)
  if (value && typeof value === 'object')
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, rewrite(inner)]))
  if (typeof value === 'string') return renamed.get(value) ?? value.replaceAll(source, target)
  return value
}

const plan: { collection: string; id: string; fields: unknown }[] = []
for (const [collection, documents] of sourceDocuments)
  for (const document of documents)
    plan.push({
      collection,
      id: renamed.get(idOf(document)) as string,
      fields: rewrite(document.fields),
    })

const leftovers: { collection: string; id: string }[] = []
for (const collection of COLLECTIONS)
  for (const document of await documentsOf(collection, target))
    leftovers.push({ collection, id: idOf(document) })

console.log(`from ${from} to ${to}`)
for (const collection of COLLECTIONS)
  console.log(
    `  ${collection}: ${sourceDocuments.get(collection)?.length ?? 0} to copy, ${
      leftovers.filter((leftover) => leftover.collection === collection).length
    } on the target to remove first`,
  )
if (!write) {
  console.log('dry run: nothing written (add --write)')
  process.exit(0)
}

const commit = async (writes: unknown[]) => {
  for (let start = 0; start < writes.length; start += 400)
    await call(`${BASE}/documents:commit`, { writes: writes.slice(start, start + 400) })
}
const path = (collection: string, id: string) =>
  `${BASE.replace('https://firestore.googleapis.com/v1/', '')}/documents/${collection}/${id}`
await commit(leftovers.map(({ collection, id }) => ({ delete: path(collection, id) })))
await commit(
  plan.map(({ collection, id, fields }) => ({ update: { name: path(collection, id), fields } })),
)
// The home counters and statistics come from a projection the server rebuilds when it is
// marked stale: without this, the target keeps showing its old figures.
await commit([
  {
    update: {
      name: path('analytics', target),
      fields: { userId: { stringValue: target }, stale: { booleanValue: true } },
    },
    updateMask: { fieldPaths: ['userId', 'stale'] },
  },
])
console.log(
  `written: ${plan.length} documents, removed: ${leftovers.length}, statistics marked stale`,
)
