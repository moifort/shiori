// Nightly book-data audit (the data-audit routine of the stack): reads every book and the series
// catalogues they name, read-only, through the read-only observer account, and writes what it
// finds as JSON. No paid API, no AI: about one Firestore read per book plus one per catalogue.
// Usage: CLOUDSDK_CONFIG=<observer gcloud config> bun scripts/data-audit.ts <out.json>
// (env: PROJECT, default shiori-polyforms; COVER_SAMPLE, cover addresses fetched, default 40)
const PROJECT = process.env.PROJECT ?? 'shiori-polyforms'
const SAMPLE = Number(process.env.COVER_SAMPLE ?? 40)
const out = process.argv[2] ?? 'audit.json'
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`

const token = Bun.spawnSync(['gcloud', 'auth', 'print-access-token']).stdout.toString().trim()
if (!token) throw new Error('observer token unavailable')
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

type V = Record<string, unknown>
const decode = (v: V): unknown => {
  if ('stringValue' in v) return v.stringValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('booleanValue' in v) return v.booleanValue
  if ('timestampValue' in v) return v.timestampValue
  if ('nullValue' in v) return null
  if ('arrayValue' in v) return ((v.arrayValue as V).values as V[] | undefined)?.map(decode) ?? []
  if ('mapValue' in v) return decodeFields(((v.mapValue as V).fields ?? {}) as Record<string, V>)
  return undefined
}
const decodeFields = (f: Record<string, V>) =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, decode(v)]))

// biome-ignore lint/suspicious/noExplicitAny: Firestore documents decoded on the fly
type Doc = Record<string, any>
const list = async (collection: string): Promise<Doc[]> => {
  const docs: Doc[] = []
  let pageToken = ''
  do {
    const url = `${FS}/${collection}?pageSize=300${pageToken ? `&pageToken=${pageToken}` : ''}`
    const res = (await (await fetch(url, { headers })).json()) as V
    if (res.error) throw new Error(`list ${collection}: ${JSON.stringify(res.error)}`)
    for (const d of (res.documents as V[] | undefined) ?? [])
      docs.push({
        _id: String(d.name).split('/').pop(),
        ...decodeFields(d.fields as Record<string, V>),
      })
    pageToken = (res.nextPageToken as string | undefined) ?? ''
  } while (pageToken)
  return docs
}
const batchGet = async (collection: string, ids: string[]): Promise<Map<string, Doc>> => {
  const found = new Map<string, Doc>()
  for (let i = 0; i < ids.length; i += 100) {
    const documents = ids
      .slice(i, i + 100)
      .map((id) => `projects/${PROJECT}/databases/(default)/documents/${collection}/${id}`)
    const res = (await (
      await fetch(`${FS}:batchGet`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ documents }),
      })
    ).json()) as V[]
    for (const r of res)
      if (r.found) {
        const d = r.found as V
        found.set(
          String(d.name).split('/').pop() as string,
          decodeFields(d.fields as Record<string, V>),
        )
      }
  }
  return found
}

const norm = (s = '') =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
const row = (b: Doc) => ({
  id: b._id,
  uid: b.userId,
  title: b.title,
  origin: b.origin?.kind ?? 'unknown',
  addedAt: b.addedAt,
})
const byOrigin = (books: Doc[]) =>
  books.reduce<Record<string, number>>((acc, b) => {
    const k = b.origin?.kind ?? 'unknown'
    acc[k] = (acc[k] ?? 0) + 1
    return acc
  }, {})
const recent = (books: Doc[]) => {
  const since = Date.now() - 2 * 86_400_000
  return books.filter((b) => Date.parse(b.addedAt) >= since).map(row)
}
const finding = (books: Doc[]) => ({
  count: books.length,
  byOrigin: byOrigin(books),
  last48h: recent(books),
  sample: books.slice(0, 15).map(row),
})

const books = await list('books')
const audio = (b: Doc) => b.format === 'audiobook'
const coverUrlOf = (b: Doc): string | undefined =>
  b.chosenCover?.source === 'url' ? b.chosenCover.url : (b.kindleCoverUrl ?? b.publishedCoverUrl)

const noCover = books.filter(
  (b) =>
    !b.coverPath && !b.publishedCoverUrl && !b.kindleCoverUrl && b.chosenCover?.source !== 'url',
)
const noIsbn = books.filter((b) => !b.isbn13 && !audio(b))
const noIdentifier = books.filter((b) => !b.isbn13 && !b.kindleAsin && !b.audibleAsin)
const noAuthor = books.filter((b) => !b.authors?.length)
const noPageCount = books.filter((b) => !audio(b) && !b.pageCount)
const noDuration = books.filter((b) => audio(b) && !b.durationMinutes)
const noLanguage = books.filter((b) => !b.language)
const noGenre = books.filter((b) => !b.genre)

// Duplicates for one reader. Paper and screen are one record by design, so media is not part of
// the key; a recording is its own record, so audio and text are told apart.
const groups = new Map<string, Doc[]>()
const add = (key: string, b: Doc) => groups.set(key, [...(groups.get(key) ?? []), b])
for (const b of books) {
  const kind = audio(b) ? 'audio' : 'text'
  // A manga series may print one ISBN on every volume: the volume is part of the key.
  if (b.isbn13) add(`isbn|${b.userId}|${b.isbn13}|${b.series?.volume ?? '-'}`, b)
  add(
    `title|${b.userId}|${norm(b.title)}|${norm(b.authors?.[0])}|${b.language ?? '-'}|${kind}|${b.series?.volume ?? '-'}`,
    b,
  )
}
const seen = new Set<string>()
const duplicates = [...groups.entries()]
  .filter(([, g]) => g.length > 1)
  .map(([key, g]) => ({ rule: key.split('|')[0], uid: g[0].userId, books: g.map(row) }))
  .filter((d) => {
    const k = d.books
      .map((b) => b.id)
      .sort()
      .join(',')
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })

// Series membership against the shared catalogue.
const memberships = books.filter((b) => b.series?.id)
const catalogues = await batchGet('series', [
  ...new Set(memberships.map((b) => b.series.id as string)),
])
// A catalogue is written the first time a reader opens the series, so a book without one is
// expected; a remembered miss (the catalogue call found no volume) is told apart.
const missingCatalogue = memberships.filter((b) => !catalogues.has(b.series.id))
const misses = await batchGet('series-misses', [
  ...new Set(missingCatalogue.map((b) => b.series.id as string)),
])
const catalogueMissed = missingCatalogue.filter((b) => misses.has(b.series.id))
const missingVolume = memberships.filter((b) => {
  const c = catalogues.get(b.series.id)
  if (!c || b.series.volume == null || b.series.kind !== 'main') return false
  return !(c.volumes ?? []).some((v: Doc) => v.number === b.series.volume && v.kind === 'main')
})

// Cover addresses that no longer answer: a random sample, to keep the night cheap.
const withUrl = books.filter((b) => coverUrlOf(b))
const sample = withUrl.sort(() => Math.random() - 0.5).slice(0, SAMPLE)
const deadCovers: Doc[] = []
for (const b of sample) {
  const url = coverUrlOf(b) as string
  try {
    const res = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(10_000) })
    const size = Number(res.headers.get('content-length') ?? '-1')
    // Amazon answers a 1x1 gif (43 bytes) for an unknown cover rather than a 404.
    if (!res.ok || (size >= 0 && size < 1000))
      deadCovers.push({ ...row(b), url, status: res.status, size })
    await res.body?.cancel()
  } catch (error) {
    deadCovers.push({ ...row(b), url, status: String(error) })
  }
}

const readers = new Set(books.map((b) => b.userId)).size
const report = {
  at: new Date().toISOString(),
  totals: { books: books.length, readers, catalogues: catalogues.size },
  noCover: finding(noCover),
  noIsbn: finding(noIsbn),
  noIdentifier: finding(noIdentifier),
  noAuthor: finding(noAuthor),
  noPageCount: finding(noPageCount),
  noDuration: finding(noDuration),
  noLanguage: finding(noLanguage),
  noGenre: finding(noGenre),
  duplicates: { count: duplicates.length, groups: duplicates },
  missingCatalogue: finding(missingCatalogue),
  catalogueMissed: finding(catalogueMissed),
  missingVolume: finding(missingVolume),
  deadCovers: { sampled: sample.length, count: deadCovers.length, items: deadCovers },
  reads: books.length + catalogues.size + misses.size,
}
await Bun.write(out, JSON.stringify(report, null, 2))
const counts = Object.fromEntries(
  Object.entries(report)
    .filter(([, v]) => typeof v === 'object' && v && 'count' in v)
    .map(([k, v]) => [k, (v as { count: number }).count]),
)
console.log(JSON.stringify({ totals: report.totals, counts, reads: report.reads }))

export {}
