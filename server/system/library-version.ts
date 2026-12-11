import { randomUUID } from 'node:crypto'
import type { Firestore, Transaction, WriteBatch } from 'firebase-admin/firestore'
import { chunk } from 'lodash-es'
import type { UserId } from '~/domain/shared/types'
import { db } from '~/system/firebase'
import {
  evictFromRequestCache,
  isInRequestCache,
  isJoinableInFlight,
  memoizedPerRequest,
  reviseInRequestCache,
} from '~/system/request-cache'
import { genericDataConverter } from '~/utils/firestore'

// Per-reader library version, kept on `users/{userId}` so every GraphQL request
// that already reads the reader's profile (for their language, via
// `languageOfReader`) validates the cross-request library cache for free.
//
// A bare `{ libraryVersion }` document written before onboarding never counts
// as a completed profile: `UserRepository` checks for `userId` on every read.

/** Firestore caps a batch at 500 writes. */
const BATCH_LIMIT = 400

export type StoredUserDoc = Record<string, unknown> & {
  libraryVersion?: string
}

const userDocs = (firestore: Firestore = db()) =>
  firestore.collection('users').withConverter(genericDataConverter<StoredUserDoc>())

const userDocCacheKey = (userId: UserId) => `user:doc:${userId}`

/** Read `users/{userId}` once per request, shared in flight across concurrent
 *  requests on the same instance. Both `UserRepository.findProfile` and the
 *  library cache's version check go through here so they never pay two reads. */
export const readUserDoc = <T extends StoredUserDoc = StoredUserDoc>(
  userId: UserId,
): Promise<T | undefined> =>
  memoizedPerRequest(
    userDocCacheKey(userId),
    async () => (await userDocs().doc(userId).get()).data() as T | undefined,
    { shareInFlight: true },
  )

/** Whether this request has already started reading `users/{userId}`, or can
 *  join a concurrent request's read in flight at zero extra cost. */
export const isUserDocInRequestCache = (userId: UserId): boolean =>
  isInRequestCache(userDocCacheKey(userId)) || isJoinableInFlight(userDocCacheKey(userId))

export const evictUserDocCache = (userId: UserId): void => {
  evictFromRequestCache(userDocCacheKey(userId))
}

export const reviseUserDocCache = <T extends StoredUserDoc>(
  userId: UserId,
  revise: (doc: Promise<T | undefined>) => Promise<T | undefined>,
): void => {
  reviseInRequestCache<Promise<T | undefined>>(userDocCacheKey(userId), revise)
}

/** The current library version stored on `users/{userId}`, or undefined when
 *  no book write has stamped one yet. Shares the request's profile read. */
export const readLibraryVersion = async (userId: UserId): Promise<string | undefined> =>
  (await readUserDoc(userId))?.libraryVersion

/** A fresh, globally unique version token: no two writes on any instance ever
 *  collide, avoiding clock-skew and same-millisecond hazards. */
export const newLibraryVersion = (): string => randomUUID()

const WRITING_VERSION_PREFIX = 'writing:'

/** A marker stamped onto `users/{userId}.libraryVersion` while a bulk write
 *  session is in flight. Every instance sees it and bypasses the library cache
 *  until the session exits and stamps a fresh plain UUID. */
export const newWritingLibraryVersion = (): string => `${WRITING_VERSION_PREFIX}${randomUUID()}`

/** Whether `version` marks an active (or crashed) bulk write session, during
 *  which no instance may serve from or populate the library cache. */
export const isWritingLibraryVersion = (version: string | undefined): boolean =>
  version?.startsWith(WRITING_VERSION_PREFIX) === true

/** Readers already stamped inside a given `WriteBatch`, mapped to the version
 *  token written for them, so a batch writing twenty volumes of one saga stamps
 *  `users/{userId}` once and every write in that batch shares the same token. */
const stampedInBatch = new WeakMap<WriteBatch, Map<string, string>>()

/** Stamp `users/{userId}.libraryVersion` inside an existing batch, preserving
 *  every other field on the document. Deduplicated per `(batch, userId)` and
 *  returns the version token actually enlisted for that batch. */
export const enlistLibraryVersionStamp = (
  userId: UserId,
  batch: WriteBatch,
  version: string = newLibraryVersion(),
): string => {
  let seen = stampedInBatch.get(batch)
  if (!seen) {
    seen = new Map()
    stampedInBatch.set(batch, seen)
  }
  const existing = seen.get(userId)
  if (existing !== undefined) {
    evictUserDocCache(userId)
    return existing
  }
  seen.set(userId, version)
  batch.set(userDocs().doc(userId), { libraryVersion: version }, { merge: true })
  evictUserDocCache(userId)
  return version
}

/** Stamp `users/{userId}.libraryVersion` inside an existing transaction,
 *  preserving every other field on the document. */
export const stampLibraryVersionInTransaction = (
  userId: UserId,
  version: string,
  transaction: Transaction,
): void => {
  transaction.set(userDocs().doc(userId), { libraryVersion: version }, { merge: true })
}

/** Stamp `users/{userId}.libraryVersion` directly, outside a batch. */
export const stampLibraryVersion = async (userId: UserId, version: string): Promise<void> => {
  await userDocs().doc(userId).set({ libraryVersion: version }, { merge: true })
  evictUserDocCache(userId)
}

/** Bump `libraryVersion` for every listed reader after a migration wrote
 *  directly to `books`, so every Cloud Run instance invalidates its cache on
 *  the very next read. */
export const bumpLibraryVersions = async (
  firestore: Firestore,
  userIds: Iterable<string>,
): Promise<void> => {
  const unique = [...new Set(userIds)].filter((id) => id.length > 0)
  if (unique.length === 0) return
  const version = newLibraryVersion()
  const collection = firestore.collection('users')
  for (const slice of chunk(unique, BATCH_LIMIT)) {
    const batch = firestore.batch()
    for (const userId of slice) {
      batch.set(collection.doc(userId), { libraryVersion: version }, { merge: true })
    }
    await batch.commit()
  }
}
