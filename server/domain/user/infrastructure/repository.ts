import type { WriteBatch } from 'firebase-admin/firestore'
import type { Language } from '~/domain/shared/language'
import type { UserId } from '~/domain/shared/types'
import type { UserProfile } from '~/domain/user/types'
import { db } from '~/system/firebase'
import { deleteAuthUser, uidsOfEmails } from '~/system/identity'
import {
  evictFromRequestCache,
  memoizedPerRequest,
  reviseInRequestCache,
} from '~/system/request-cache'
import {
  findDocuments,
  genericDataConverter,
  transactionally,
  withoutAbsentFields,
} from '~/utils/firestore'

const profiles = () => db().collection('users').withConverter(genericDataConverter<UserProfile>())

const cacheKey = (userId: UserId) => `user:profile:${userId}`

// A user's profile — at most one, since the doc id IS the userId. Memoized: the
// auth gate reads it on every launch, so it must cost a single read per request.
export const findProfile = (userId: UserId): Promise<UserProfile | undefined> =>
  memoizedPerRequest(
    cacheKey(userId),
    async () => {
      const doc = await profiles().doc(userId).get()
      return doc.data()
    },
    // Every request reads it for the reader's language: the ten or so the app
    // opens on share one read.
    { shareInFlight: true },
  )

// The names behind a list of ids, in one getAll rather than a lookup per row:
// a friends list of forty would otherwise pay forty reads to write forty names.
export const findProfiles = (userIds: readonly UserId[]): Promise<UserProfile[]> =>
  findDocuments(profiles(), userIds)

// Every profile, for the scheduled passes: a scan, read once per run.
export const findAllProfiles = async (): Promise<UserProfile[]> =>
  (await profiles().get()).docs.map((doc) => doc.data())

// How many accounts have a profile — a Firestore count() aggregate, one billed
// query round-trip however large the collection grows, never a scan.
export const countProfiles = async (): Promise<number> => {
  const snap = await profiles().count().get()
  return snap.data().count
}

// How many accounts completed onboarding on or after a moment — a count()
// aggregate on a single-field range, which Firestore indexes on its own.
export const countProfilesSince = async (since: Date): Promise<number> => {
  const snap = await profiles().where('onboardingCompletedAt', '>=', since).count().get()
  return snap.data().count
}

export const saveProfile = async (
  profile: UserProfile,
  batch?: WriteBatch,
): Promise<UserProfile> => {
  const ref = profiles().doc(profile.userId)
  if (batch) batch.set(ref, withoutAbsentFields(profile))
  else await ref.set(withoutAbsentFields(profile))
  // Drop the memoized pre-write value: the onboarding reads the profile to know
  // whether it is the first one, then answers with what it just wrote, and the
  // absence it saw on the way in must not be what the caller reads back.
  evictFromRequestCache(cacheKey(profile.userId))
  return profile
}

// Change the first name alone, on the profile as it stands: the avatar, the
// admin flag and the onboarding date are left as they are.
export const renameProfile = async (
  userId: UserId,
  firstName: UserProfile['firstName'],
  batch?: WriteBatch,
): Promise<void> => {
  const ref = profiles().doc(userId)
  if (batch) batch.update(ref, { firstName })
  else await ref.update({ firstName })
  evictFromRequestCache(cacheKey(userId))
}

// Change the language alone, on the profile as it stands. The rest of the
// request reads the new one without asking again.
export const changeLanguage = async (userId: UserId, language: Language): Promise<void> => {
  await profiles().doc(userId).update({ language })
  reviseInRequestCache<Promise<UserProfile | undefined>>(cacheKey(userId), async (profile) => {
    const known = await profile
    return known ? { ...known, language } : known
  })
}

// Rewrite the profile from what is stored when the transaction runs, never from
// a copy read earlier in the request: a concurrent rename is kept. Undefined
// when there is no profile to revise.
export const reviseProfile = async (
  userId: UserId,
  revise: (profile: UserProfile) => UserProfile,
): Promise<UserProfile | undefined> => {
  const revised = await transactionally(async (tx) => {
    const ref = profiles().doc(userId)
    const profile = (await tx.get(ref)).data()
    if (!profile) return undefined
    const next = revise(profile)
    tx.set(ref, withoutAbsentFields(next))
    return next
  })
  evictFromRequestCache(cacheKey(userId))
  return revised
}

// Delete the account's profile (account deletion). Idempotent: an already-absent
// profile is a no-op, so a retried deletion never errors.
export const removeProfile = async (userId: UserId): Promise<void> => {
  await profiles().doc(userId).delete()
  evictFromRequestCache(cacheKey(userId))
}

// Delete the account's auth identity (account deletion). The one place the auth
// provider is touched, keeping external access inside the storage layer.
export const removeAuthUser = async (userId: UserId): Promise<void> => {
  await deleteAuthUser(userId)
}

// The accounts behind these sign-in emails, as the auth provider knows them.
export const findIdsByEmail = async (emails: readonly string[]): Promise<UserId[]> =>
  (await uidsOfEmails(emails)).map((uid) => uid as UserId)
