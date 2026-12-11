import type { Firestore } from 'firebase-admin/firestore'
import { sortBy } from 'lodash-es'
import { clearLibraryCache } from '~/domain/book/infrastructure/library-cache'
import { db } from '~/system/firebase'
import { bumpLibraryVersions } from '~/system/library-version'
import { createLogger } from '~/system/logger'
import { MigrationVersion } from '~/system/migration/primitives'
import type { Migration, MigrationMeta } from '~/system/migration/types'

const log = createLogger('migration')

const META_COLLECTION = 'migration-meta'
const META_DOC_ID = 'state'

const isBookRef = (ref: unknown): boolean => {
  if (!ref || typeof ref !== 'object') return false
  const candidate = ref as { collectionPath?: unknown; parent?: { id?: unknown } }
  return candidate.collectionPath === 'books' || candidate.parent?.id === 'books'
}

/** Observe every direct write to `books` a migration makes — through
 *  `doc.set`/`update`/`delete`, `collection.add`, `batch`, `runTransaction` or
 *  `bulkWriter` — so `runMigrations` can bump `users/{userId}.libraryVersion`
 *  afterwards and invalidate every Cloud Run instance's library cache. */
const observeBookWrites = (firestore: Firestore) => {
  let booksWritten = false
  const touchedUsers = new Set<string>()
  const rawRefs = new WeakMap<object, unknown>()

  const unwrap = <T>(value: T): T =>
    value && typeof value === 'object' ? ((rawRefs.get(value as object) as T) ?? value) : value

  const noteUser = (data: unknown) => {
    if (!data || typeof data !== 'object') return
    const userId = (data as { userId?: unknown }).userId
    if (typeof userId === 'string' && userId.length > 0) touchedUsers.add(userId)
  }

  const wrapBookRef = <T extends object>(ref: T): T => {
    const proxy = new Proxy(ref, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver)
        if (typeof value !== 'function') return value
        if (prop === 'set' || prop === 'update' || prop === 'create') {
          return (data: unknown, ...rest: unknown[]) => {
            booksWritten = true
            noteUser(data)
            return value.call(target, data, ...rest)
          }
        }
        if (prop === 'delete') {
          return (...args: unknown[]) => {
            booksWritten = true
            return value.apply(target, args)
          }
        }
        if (prop === 'get') {
          return async (...args: unknown[]) => {
            const snap = (await value.apply(target, args)) as { data?: () => unknown }
            noteUser(snap?.data?.())
            return snap
          }
        }
        return value.bind(target)
      },
    })
    rawRefs.set(proxy, ref)
    return proxy
  }

  const wrapBookQuery = <T extends object>(query: T): T =>
    new Proxy(query, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver)
        if (typeof value !== 'function') return value
        if (prop === 'add') {
          return (data: unknown, ...rest: unknown[]) => {
            booksWritten = true
            noteUser(data)
            return value.call(target, data, ...rest)
          }
        }
        if (prop === 'doc') {
          return (...args: unknown[]) => wrapBookRef(value.apply(target, args) as object)
        }
        if (prop === 'get') {
          return async (...args: unknown[]) => {
            const snap = (await value.apply(target, args)) as {
              docs?: Array<{ data: () => unknown; ref: object }>
            }
            if (!snap?.docs) return snap
            for (const doc of snap.docs) noteUser(doc.data())
            return {
              ...snap,
              docs: snap.docs.map((doc) => ({
                ...doc,
                data: () => doc.data(),
                ref: wrapBookRef(doc.ref),
              })),
            }
          }
        }
        if (
          prop === 'where' ||
          prop === 'orderBy' ||
          prop === 'limit' ||
          prop === 'offset' ||
          prop === 'startAfter' ||
          prop === 'select' ||
          prop === 'withConverter'
        ) {
          return (...args: unknown[]) => wrapBookQuery(value.apply(target, args) as object)
        }
        return value.bind(target)
      },
    })

  const wrapWriter = <T extends object>(writer: T): T =>
    new Proxy(writer, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver)
        if (typeof value !== 'function') return value
        if (prop === 'set' || prop === 'update' || prop === 'create') {
          return (ref: unknown, data: unknown, ...rest: unknown[]) => {
            const rawRef = unwrap(ref)
            if (isBookRef(rawRef)) {
              booksWritten = true
              noteUser(data)
            }
            const result = value.call(target, rawRef, data, ...rest)
            return result === target ? receiver : result
          }
        }
        if (prop === 'delete') {
          return (ref: unknown, ...rest: unknown[]) => {
            const rawRef = unwrap(ref)
            if (isBookRef(rawRef)) booksWritten = true
            const result = value.call(target, rawRef, ...rest)
            return result === target ? receiver : result
          }
        }
        if (prop === 'get') {
          return async (ref: unknown, ...rest: unknown[]) => {
            const rawRef = unwrap(ref)
            const snap = (await value.call(target, rawRef, ...rest)) as { data?: () => unknown }
            if (isBookRef(rawRef)) noteUser(snap?.data?.())
            return snap
          }
        }
        return value.bind(target)
      },
    })

  const trackedDb = new Proxy(firestore, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver)
      if (typeof value !== 'function') return value
      if (prop === 'collection') {
        return (name: string) => {
          const collection = value.call(target, name) as object
          return name === 'books' ? wrapBookQuery(collection) : collection
        }
      }
      if (prop === 'batch' || prop === 'bulkWriter') {
        return (...args: unknown[]) => wrapWriter(value.apply(target, args) as object)
      }
      if (prop === 'runTransaction') {
        return (fn: (tx: unknown) => Promise<unknown>, ...rest: unknown[]) =>
          value.call(target, (tx: object) => fn(wrapWriter(tx)), ...rest)
      }
      return value.bind(target)
    },
  })

  return { db: trackedDb, wasBooksWritten: () => booksWritten, touchedUsers }
}

export const runMigrations = async (migrations: Migration[]) => {
  const firestore = db()
  const metaRef = firestore.collection(META_COLLECTION).doc(META_DOC_ID)

  const snap = await metaRef.get()
  const current = (snap.data() as MigrationMeta | undefined) ?? {
    version: MigrationVersion(0),
    appliedAt: new Date(0),
  }
  const fromVersion = current.version

  const pending = sortBy(
    migrations.filter((m) => m.version > fromVersion),
    (m) => m.version,
  )
  if (pending.length === 0) return { outcome: 'up-to-date' as const }

  const tracker = observeBookWrites(firestore)
  try {
    for (const migration of pending) {
      try {
        const result = await migration.migrate({ db: tracker.db })
        if (!result.ok)
          return { outcome: 'failed' as const, version: migration.version, error: result.error }
        await metaRef.set({ version: migration.version, appliedAt: new Date() })
        // Only output of the runner: visible in Cloud Logging (CI reads the HTTP
        // response of POST /admin/migrate instead).
        log.info(
          `Applied v${migration.version} "${migration.name}" (${result.transformed} transformed)`,
        )
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return { outcome: 'failed' as const, version: migration.version, error: message }
      }
    }
    const lastVersion = pending[pending.length - 1].version
    return {
      outcome: 'migrated' as const,
      from: fromVersion,
      to: lastVersion,
      applied: pending.length,
    }
  } finally {
    if (tracker.wasBooksWritten()) {
      const [usersSnap, booksSnap] = await Promise.all([
        firestore.collection('users').get(),
        firestore.collection('books').select('userId').get(),
      ])
      const allUsers = new Set<string>(tracker.touchedUsers)
      for (const doc of usersSnap.docs) allUsers.add(doc.ref.id)
      for (const doc of booksSnap.docs) {
        const userId = (doc.data() as { userId?: unknown }).userId
        if (typeof userId === 'string') allUsers.add(userId)
      }
      await bumpLibraryVersions(firestore, allUsers)
      clearLibraryCache()
    }
  }
}
