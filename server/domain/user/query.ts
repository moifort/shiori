import type { Language } from '~/domain/shared/language'
import { Count } from '~/domain/shared/primitives'
import type { Count as CountType, UserId } from '~/domain/shared/types'
import * as repository from '~/domain/user/infrastructure/repository'
import type { Avatar, MeView } from '~/domain/user/types'

export namespace UserQuery {
  // The signed-in user's identity and onboarding state. Returns nulls when no
  // profile exists yet — the app routes to onboarding on a missing timestamp.
  export const me = async (userId: UserId): Promise<MeView> => {
    const profile = await repository.findProfile(userId)
    return {
      userId,
      firstName: profile?.firstName,
      onboardingCompletedAt: profile?.onboardingCompletedAt,
      admin: profile?.admin === true,
      avatar: profile?.avatar,
      dismissedPrompts: profile?.dismissedPrompts ?? [],
    }
  }

  /** The language the app is shown in for this reader, as their profile says:
   *  one read, shared by the whole request. Undefined while the profile holds
   *  none. */
  export const languageOf = async (userId: UserId): Promise<Language | undefined> =>
    (await repository.findProfile(userId))?.language

  /** The languages of these readers, in one getAll, by user: what a scheduled
   *  pass writes to each of them in. A reader whose profile holds none is
   *  absent. */
  export const languagesOf = async (userIds: readonly UserId[]): Promise<Map<UserId, Language>> =>
    new Map(
      (await repository.findProfiles([...new Set(userIds)])).flatMap((profile) =>
        profile.language ? [[profile.userId, profile.language] as const] : [],
      ),
    )

  /** The first names behind a set of ids, for a list that names people. An
   *  account with no profile yet is simply absent from the map: the app then
   *  draws the friend without a name rather than an empty row. */
  export const namesOf = async (userIds: readonly UserId[]): Promise<Map<UserId, string>> =>
    new Map(
      (await repository.findProfiles(userIds)).map((profile) => [
        profile.userId,
        String(profile.firstName),
      ]),
    )

  /** The profiles of these accounts, in one getAll, by user: a name and the
   *  avatar they chose. An account with no profile yet is absent. */
  export const profilesOf = async (
    userIds: readonly UserId[],
  ): Promise<Map<UserId, { firstName: string; avatar?: Avatar }>> =>
    new Map(
      (await repository.findProfiles(userIds)).map((profile) => [
        profile.userId,
        {
          firstName: String(profile.firstName),
          ...(profile.avatar ? { avatar: profile.avatar } : {}),
        },
      ]),
    )

  /** Every account, for the scheduled passes that look after each reader. One
   *  document per account, read once per run. */
  export const allIds = async (): Promise<UserId[]> =>
    (await repository.findAllProfiles()).map((profile) => profile.userId)

  /** Every account with the language its profile holds, for the scheduled
   *  passes that write to each reader: the same single scan as `allIds`. */
  export const allLanguages = async (): Promise<Map<UserId, Language | undefined>> =>
    new Map(
      (await repository.findAllProfiles()).map((profile) => [profile.userId, profile.language]),
    )

  /** The accounts signed in with these emails, those that exist right now. */
  export const idsOfEmails = async (emails: readonly string[]): Promise<UserId[]> =>
    repository.findIdsByEmail(emails)

  // How many accounts completed onboarding — the admin metrics' user count. The
  // excluded accounts (the end-to-end test readers) are taken off when they
  // exist: a getAll of a handful of ids beside the count() aggregate.
  export const total = async (excluding: readonly UserId[] = []): Promise<CountType> => {
    const [count, excluded] = await Promise.all([
      repository.countProfiles(),
      repository.findProfiles(excluding),
    ])
    return Count(count - excluded.length)
  }

  // How many accounts completed onboarding since a moment — the admin metrics'
  // newcomers of the month, without the excluded accounts that joined in it.
  export const joinedSince = async (
    since: Date,
    excluding: readonly UserId[] = [],
  ): Promise<CountType> => {
    const [count, excluded] = await Promise.all([
      repository.countProfilesSince(since),
      repository.findProfiles(excluding),
    ])
    return Count(
      count - excluded.filter((profile) => profile.onboardingCompletedAt >= since).length,
    )
  }
}
