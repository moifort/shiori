import type { Recommendation, RecommendationId } from '~/domain/recommendation/types'
import type { UserId } from '~/domain/shared/types'
import { db } from '~/system/firebase'
import { evictFromRequestCache, memoizedPerRequest } from '~/system/request-cache'
import {
  deleteAllOwnedBy,
  deleteInBatches,
  genericDataConverter,
  withoutAbsentFields,
} from '~/utils/firestore'

// Private to the reader a book was recommended to, who owns the document; it
// names its sender in `fromUserId`.
const recommendations = () =>
  db().collection('recommendations').withConverter(genericDataConverter<Recommendation>())

const receivedKey = (userId: UserId) => `recommendations:received:${userId}`

// The hero, the headlines and the agenda read the same list in one request.
export const findReceived = (userId: UserId): Promise<Recommendation[]> =>
  memoizedPerRequest(
    receivedKey(userId),
    async () => {
      const snapshot = await recommendations().where('userId', '==', userId).get()
      return snapshot.docs.map((doc) => doc.data())
    },
    { shareInFlight: true },
  )

export const findSentBy = async (fromUserId: UserId): Promise<Recommendation[]> => {
  const snapshot = await recommendations().where('fromUserId', '==', fromUserId).get()
  return snapshot.docs.map((doc) => doc.data())
}

export const saveAll = async (items: readonly Recommendation[]): Promise<void> => {
  if (items.length === 0) return
  const batch = db().batch()
  for (const item of items) batch.set(recommendations().doc(item.id), withoutAbsentFields(item))
  await batch.commit()
  for (const userId of new Set(items.map((item) => item.userId)))
    evictFromRequestCache(receivedKey(userId))
}

export const save = async (item: Recommendation): Promise<Recommendation> => {
  await saveAll([item])
  return item
}

export const removeAllReceived = async (userId: UserId): Promise<void> => {
  await deleteAllOwnedBy(recommendations(), userId)
  evictFromRequestCache(receivedKey(userId))
}

// What a reader sent goes with them: their friends no longer see it.
export const removeAllSent = async (fromUserId: UserId): Promise<void> => {
  const sent = await findSentBy(fromUserId)
  await deleteInBatches(sent.map((item) => recommendations().doc(item.id)))
  for (const userId of new Set(sent.map((item) => item.userId)))
    evictFromRequestCache(receivedKey(userId))
}

export const findById = async (id: RecommendationId): Promise<Recommendation | undefined> =>
  (await recommendations().doc(id).get()).data()
