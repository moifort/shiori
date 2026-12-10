import type { BookId } from '~/domain/book/types'
import type { GoodreadsImport } from '~/domain/goodreads/types'
import type { UserId } from '~/domain/shared/types'
import { db } from '~/system/firebase'
import { rememberInRequestCache } from '~/system/request-cache'
import { genericDataConverter, withoutAbsentFields } from '~/utils/firestore'
import { oneDocumentPerUser } from '~/utils/user-documents'

/** What is stored: the import, and whether covers are still to be sought, kept
 *  apart as a flag so restarting the cover chains finds their readers with one query
 *  rather than reading every reader who ever imported. */
type StoredGoodreadsImport = GoodreadsImport & { seekingCovers: boolean }

const collection = () =>
  db().collection('goodreads-imports').withConverter(genericDataConverter<StoredGoodreadsImport>())

// One document per reader, whose id IS the userId: the last Goodreads import,
// what it did and the books whose cover is still to be sought.
const cacheKeyOf = (userId: UserId) => `goodreads:import:${userId}`

const imports = oneDocumentPerUser({ collection, cacheKeyOf })

export const { findByUser, remove } = imports

const storedOf = (record: GoodreadsImport): StoredGoodreadsImport => ({
  ...record,
  seekingCovers: record.pendingCovers.length > 0,
})

export const save = async (record: GoodreadsImport): Promise<GoodreadsImport> =>
  imports.save(storedOf(record))

/** Rewrite the reader's import from what it holds now, inside a transaction,
 *  so two passes, or a pass and an import, never write back a list or a count
 *  the other has since changed. Answers what was written, nothing when the
 *  reader has no import. */
const revise = async (
  userId: UserId,
  change: (record: GoodreadsImport) => GoodreadsImport,
): Promise<GoodreadsImport | undefined> => {
  const ref = collection().doc(userId)
  const revised = await db().runTransaction(async (tx) => {
    const stored = (await tx.get(ref)).data() as StoredGoodreadsImport | undefined
    if (!stored) return undefined
    const { seekingCovers: _, ...record } = stored
    const next = change(record)
    tx.set(ref, withoutAbsentFields(storedOf(next)))
    return next
  })
  if (revised) rememberInRequestCache(cacheKeyOf(userId), Promise.resolve(revised))
  return revised
}

/** A cover pass is done with `sought`: they leave the list, and those of
 *  `missed` still on it when the pass is written count as keeping the stand-in.
 *  A book another pass already took off the list is not counted again. */
export const settleCoverPass = (
  userId: UserId,
  sought: readonly BookId[],
  missed: readonly BookId[],
): Promise<GoodreadsImport | undefined> =>
  revise(userId, (record) => {
    const done = new Set(sought)
    const waiting = new Set(record.pendingCovers)
    return {
      ...record,
      pendingCovers: record.pendingCovers.filter((id) => !done.has(id)),
      withoutCover: record.withoutCover + missed.filter((id) => waiting.has(id)).length,
    }
  })

/** The reader's cover chain showed it is alive at `at`. */
export const markCoverChainActive = (
  userId: UserId,
  at: Date,
): Promise<GoodreadsImport | undefined> =>
  revise(userId, (record) => ({ ...record, coverChainActiveAt: at }))

/** The readers whose last import still has covers to seek. */
export const findSeekingCovers = async (): Promise<UserId[]> =>
  (await collection().where('seekingCovers', '==', true).select('userId').get()).docs.map(
    (doc) => doc.data().userId,
  )
