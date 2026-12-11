import type { Book, ShelfBook } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { db } from '~/system/firebase'

// Cross-request in-memory cache of a reader's library, bounded by both reader
// count and total book count so an instance (1 GiB on Cloud Run) can never grow
// unbounded. Every entry is tagged with the `users/{userId}.libraryVersion`
// observed BEFORE the scan that populated it, and validated on each request
// against Firestore so writes from other Cloud Run instances or migrations are
// always seen immediately.
//
// Immutability: every stored and returned array/book is deep-cloned so a caller
// can never mutate what another request sees.
//
// Keyed per `Firestore` instance via WeakMap: production keeps one cache for
// the lifetime of the process, while tests get a clean cache automatically on
// every `resetFakeFirestore()`.

export const MAX_CACHED_READERS = 64
export const MAX_CACHED_BOOKS = 16_000
const MAX_TRACKED_READERS = 512

export type BookName = Pick<Book, 'title' | 'authors'>
export type LibraryTier = 'names' | 'shelf' | 'all'

type CachedEntry =
  | { tier: 'all'; version: string | undefined; books: Book[]; count: number }
  | { tier: 'shelf'; version: string | undefined; books: ShelfBook[]; count: number }
  | { tier: 'names'; version: string | undefined; books: BookName[]; count: number }

type CacheState = {
  entries: Map<UserId, CachedEntry>
  totalBooks: number
  /** Last `libraryVersion` written by THIS instance for a reader. */
  lastWrittenVersion: Map<UserId, string>
  /** Monotonic per-reader counter bumped on every local write, so an in-flight
   *  scan started before a write never caches stale data after it. */
  writeEpochs: Map<UserId, number>
  /** Active bulk write sessions on THIS instance per reader (nested or
   *  concurrent sessions share the outermost entry/exit version stamps). */
  activeWriteSessions: Map<UserId, number>
  /** In-flight entry stamp for a reader's bulk write session, awaited by any
   *  concurrent session on the same instance before it begins writing. */
  pendingSessionEntry: Map<UserId, Promise<void>>
}

const TIER_RANK: Record<LibraryTier, number> = { names: 1, shelf: 2, all: 3 }

const states = new WeakMap<object, CacheState>()

const stateOf = (): CacheState => {
  const firestore = db() as unknown as object
  let state = states.get(firestore)
  if (!state) {
    state = {
      entries: new Map(),
      totalBooks: 0,
      lastWrittenVersion: new Map(),
      writeEpochs: new Map(),
      activeWriteSessions: new Map(),
      pendingSessionEntry: new Map(),
    }
    states.set(firestore, state)
  }
  return state
}

const setBounded = <K, V>(map: Map<K, V>, key: K, value: V, limit: number): void => {
  if (map.has(key)) map.delete(key)
  map.set(key, value)
  while (map.size > limit) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

export const tierSatisfies = (held: LibraryTier, wanted: LibraryTier): boolean =>
  TIER_RANK[held] >= TIER_RANK[wanted]

const stripSynopsis = ({ synopsis: _, ...shelf }: Book): ShelfBook => shelf

const cloneBooks = <T>(books: readonly T[]): T[] => structuredClone(books) as T[]

const projectEntry = (
  entry: CachedEntry,
  wanted: LibraryTier,
): Book[] | ShelfBook[] | BookName[] => {
  if (wanted === 'all') {
    if (entry.tier !== 'all') throw new Error(`Cannot serve 'all' from '${entry.tier}' cache`)
    return cloneBooks(entry.books)
  }
  if (wanted === 'shelf') {
    if (entry.tier === 'names') throw new Error("Cannot serve 'shelf' from 'names' cache")
    if (entry.tier === 'shelf') return cloneBooks(entry.books)
    return cloneBooks(entry.books).map(stripSynopsis)
  }
  return entry.books.map(({ title, authors }) => ({ title, authors: [...authors] }))
}

export const peekCachedLibrary = (
  userId: UserId,
): { version: string | undefined; tier: LibraryTier } | undefined => {
  const entry = stateOf().entries.get(userId)
  return entry ? { version: entry.version, tier: entry.tier } : undefined
}

/** Return a fresh deep clone of the reader's cached library when the cached
 *  version matches `version` and its tier satisfies `wanted`, promoting the
 *  reader in LRU order. Undefined on miss. */
export function readCachedLibrary(
  userId: UserId,
  wanted: 'all',
  version: string | undefined,
): Book[] | undefined
export function readCachedLibrary(
  userId: UserId,
  wanted: 'shelf',
  version: string | undefined,
): ShelfBook[] | undefined
export function readCachedLibrary(
  userId: UserId,
  wanted: 'names',
  version: string | undefined,
): BookName[] | undefined
export function readCachedLibrary(
  userId: UserId,
  wanted: LibraryTier,
  version: string | undefined,
): Book[] | ShelfBook[] | BookName[] | undefined {
  const state = stateOf()
  const entry = state.entries.get(userId)
  if (!entry || entry.version !== version || !tierSatisfies(entry.tier, wanted)) return undefined
  // Promote to most-recently-used.
  state.entries.delete(userId)
  state.entries.set(userId, entry)
  return projectEntry(entry, wanted)
}

/** Store a deep clone of the reader's library at `version`, evicting the least
 *  recently used readers when the reader or book cap would be exceeded. Never
 *  downgrades an entry already held at the same version with a wider tier. */
export const storeCachedLibrary = (
  userId: UserId,
  entry:
    | { tier: 'all'; version: string | undefined; books: readonly Book[] }
    | { tier: 'shelf'; version: string | undefined; books: readonly ShelfBook[] }
    | { tier: 'names'; version: string | undefined; books: readonly BookName[] },
): void => {
  const state = stateOf()
  const count = entry.books.length
  if (count > MAX_CACHED_BOOKS) {
    evictCachedLibrary(userId)
    return
  }
  const existing = state.entries.get(userId)
  if (existing) {
    if (existing.version === entry.version && TIER_RANK[existing.tier] > TIER_RANK[entry.tier])
      return
    state.totalBooks -= existing.count
    state.entries.delete(userId)
  }
  const stored: CachedEntry =
    entry.tier === 'all'
      ? { tier: 'all', version: entry.version, books: cloneBooks(entry.books), count }
      : entry.tier === 'shelf'
        ? { tier: 'shelf', version: entry.version, books: cloneBooks(entry.books), count }
        : { tier: 'names', version: entry.version, books: cloneBooks(entry.books), count }
  state.entries.set(userId, stored)
  state.totalBooks += count
  while (state.entries.size > MAX_CACHED_READERS || state.totalBooks > MAX_CACHED_BOOKS) {
    const oldestKey = state.entries.keys().next().value
    if (oldestKey === undefined || oldestKey === userId) break
    const oldest = state.entries.get(oldestKey)
    state.entries.delete(oldestKey)
    if (oldest) state.totalBooks -= oldest.count
  }
}

export const evictCachedLibrary = (userId: UserId): void => {
  const state = stateOf()
  const existing = state.entries.get(userId)
  if (!existing) return
  state.totalBooks -= existing.count
  state.entries.delete(userId)
}

/** Record a write made by this instance for `userId`: drops any cached library,
 *  advances the local write epoch so concurrent pre-write scans do not cache
 *  stale data, and (when a version token was stamped) remembers it. */
export const recordLocalLibraryWrite = (userId: UserId, version?: string): void => {
  const state = stateOf()
  evictCachedLibrary(userId)
  const nextEpoch = (state.writeEpochs.get(userId) ?? 0) + 1
  setBounded(state.writeEpochs, userId, nextEpoch, MAX_TRACKED_READERS)
  if (version !== undefined) {
    setBounded(state.lastWrittenVersion, userId, version, MAX_TRACKED_READERS)
  }
}

export const forgetLastWrittenVersion = (userId: UserId): void => {
  stateOf().lastWrittenVersion.delete(userId)
}

export const hasActiveWriteSession = (userId: UserId): boolean =>
  (stateOf().activeWriteSessions.get(userId) ?? 0) > 0

/** Enter a bulk write session for `userId` on this instance. The outermost
 *  session runs `stampEntry` once; nested sessions proceed immediately, and
 *  concurrent sessions wait for the same entry stamp before writing. */
export const beginWriteSession = async (
  userId: UserId,
  stampEntry: () => Promise<void>,
): Promise<void> => {
  const state = stateOf()
  const current = state.activeWriteSessions.get(userId) ?? 0
  state.activeWriteSessions.set(userId, current + 1)
  let entry: Promise<void> | undefined
  if (current === 0) {
    entry = stampEntry().finally(() => {
      if (state.pendingSessionEntry.get(userId) === entry) {
        state.pendingSessionEntry.delete(userId)
      }
    })
    state.pendingSessionEntry.set(userId, entry)
  } else {
    entry = state.pendingSessionEntry.get(userId)
  }
  if (!entry) return
  try {
    await entry
  } catch (error) {
    const remaining = (state.activeWriteSessions.get(userId) ?? 1) - 1
    if (remaining <= 0) state.activeWriteSessions.delete(userId)
    else state.activeWriteSessions.set(userId, remaining)
    throw error
  }
}

/** Leave a bulk write session for `userId`. Returns true when the outermost
 *  session just closed and must stamp the final plain UUID. */
export const endWriteSession = (userId: UserId): boolean => {
  const state = stateOf()
  const remaining = (state.activeWriteSessions.get(userId) ?? 1) - 1
  if (remaining <= 0) {
    state.activeWriteSessions.delete(userId)
    return true
  }
  state.activeWriteSessions.set(userId, remaining)
  return false
}

export const writeEpochOf = (userId: UserId): number => stateOf().writeEpochs.get(userId) ?? 0

export const lastWrittenVersionOf = (userId: UserId): string | undefined =>
  stateOf().lastWrittenVersion.get(userId)

/** Drop every in-memory entry on this instance (for tests simulating a fresh
 *  instance or after an in-process migration). */
export const clearLibraryCache = (): void => {
  const state = stateOf()
  state.entries.clear()
  state.totalBooks = 0
  state.lastWrittenVersion.clear()
  state.writeEpochs.clear()
}

/** Current count of readers held in memory (for tests asserting eviction). */
export const cachedReaderCount = (): number => stateOf().entries.size
