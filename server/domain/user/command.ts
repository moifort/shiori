import type { WriteBatch } from 'firebase-admin/firestore'
import type { Language } from '~/domain/shared/language'
import type { PersonName, UserId } from '~/domain/shared/types'
import * as repository from '~/domain/user/infrastructure/repository'
import type { Avatar, HomePrompt, UserProfile } from '~/domain/user/types'

export namespace UserCommand {
  // Persist the profile that marks onboarding done, in the language the app is
  // shown in on the phone that finishes it.
  // Called again on a finished profile it changes the first name alone: the
  // avatar, the admin flag and the date onboarding was completed stay.
  export const completeOnboarding = async (
    userId: UserId,
    firstName: PersonName,
    language: Language,
    batch?: WriteBatch,
  ): Promise<UserProfile> => {
    // Memoized per request: the auth gate already read it.
    const profile = await repository.findProfile(userId)
    if (!profile)
      return repository.saveProfile(
        { userId, firstName, onboardingCompletedAt: new Date(), language },
        batch,
      )
    await repository.renameProfile(userId, firstName, batch)
    return { ...profile, firstName }
  }

  // A profile older than the language field takes the app's at its first
  // launch since. One that holds a language keeps it, whatever the phone says
  // later: the language is set once, when the account is created (the user's
  // decision of 2026-12-06). A no-op without a profile, which takes its
  // language when it is written.
  export const takeLanguage = async (userId: UserId, language: Language): Promise<void> => {
    // Memoized per request: every request reads it.
    const profile = await repository.findProfile(userId)
    if (!profile || profile.language) return
    await repository.changeLanguage(userId, language)
  }

  // Put an avatar on the profile, or take it off for the initials. The profile
  // must already exist: an avatar alone is not an account that finished
  // onboarding, and writing one would route the reader past the wizard.
  export const changeAvatar = async (
    userId: UserId,
    avatar: Avatar | undefined,
  ): Promise<UserProfile | 'no-profile'> => {
    const revised = await repository.reviseProfile(userId, ({ avatar: _previous, ...rest }) =>
      avatar ? { ...rest, avatar } : rest,
    )
    return revised ?? ('no-profile' as const)
  }

  // Turn a home prompt down for good, or take it back. Kept on the profile so
  // it holds on every device the reader signs in on.
  export const dismissPrompt = async (
    userId: UserId,
    prompt: HomePrompt,
    dismissed: boolean,
  ): Promise<UserProfile | 'no-profile'> => {
    const revised = await repository.reviseProfile(userId, ({ dismissedPrompts, ...rest }) => {
      const others = (dismissedPrompts ?? []).filter((each) => each !== prompt)
      const next = dismissed ? [...others, prompt] : others
      return next.length > 0 ? { ...rest, dismissedPrompts: next } : rest
    })
    return revised ?? ('no-profile' as const)
  }

  // Erase the account's profile (account deletion).
  export const deleteProfile = async (userId: UserId) => {
    await repository.removeProfile(userId)
  }

  // Delete the account's auth identity — the last step of an account deletion,
  // after every trace of its data is gone.
  export const deleteAuthAccount = async (userId: UserId) => {
    await repository.removeAuthUser(userId)
  }
}
