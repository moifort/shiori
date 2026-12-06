import { BookQuery } from '~/domain/book/query'
import type { BookId } from '~/domain/book/types'
import { FriendshipQuery } from '~/domain/friendship/query'
import { NotificationUseCase } from '~/domain/notification/use-case'
import {
  isPutForward,
  isRecommendable,
  MAX_RECIPIENTS,
  newestFirst,
  recommendationAlertOf,
  recommendationOf,
  storyOf,
} from '~/domain/recommendation/business-rules'
import { RecommendationCommand } from '~/domain/recommendation/command'
import { RecommendationQuery } from '~/domain/recommendation/query'
import type { ReceivedRecommendation, RecommendationId } from '~/domain/recommendation/types'
import type { Language } from '~/domain/shared/language'
import type { UserId } from '~/domain/shared/types'
import { UserQuery } from '~/domain/user/query'
import { WishQuery } from '~/domain/wish/query'
import { createLogger } from '~/system/logger'

const logger = createLogger('recommendation')

export type RecommendOutcome =
  | { sentTo: UserId[] }
  | 'not-found'
  | 'not-recommendable'
  | 'not-friends'
  | 'too-many'

export namespace RecommendationUseCase {
  /** Recommend a book the reader finished to some of their friends. Each
   *  friend gets it once per story: sending it again to a friend who has it
   *  changes nothing and pushes nothing. A friend among them who is not one
   *  refuses the whole send, as a book not read or kept to oneself does.
   *  Answers the friends it went to now. */
  export const recommend = async (
    userId: UserId,
    bookId: BookId,
    friendIds: readonly UserId[],
    language: Language,
    now = new Date(),
  ): Promise<RecommendOutcome> => {
    const recipients = [...new Set(friendIds)].filter((id) => id !== userId)
    if (recipients.length > MAX_RECIPIENTS) return 'too-many'
    const [book, friends] = await Promise.all([
      BookQuery.byId(userId, bookId),
      FriendshipQuery.friendsOf(userId),
    ])
    if (!book) return 'not-found'
    if (!isRecommendable(book)) return 'not-recommendable'
    if (recipients.length === 0 || recipients.some((id) => !friends.includes(id)))
      return 'not-friends'
    const story = storyOf(book)
    const already = new Set(
      (await RecommendationQuery.sentBy(userId))
        .filter((sent) => storyOf(sent.book) === story)
        .map((sent) => sent.userId),
    )
    const fresh = recipients
      .filter((id) => !already.has(id))
      .map((id) => recommendationOf(id, book, now))
    await RecommendationCommand.saveAll(fresh)
    // Each friend is told in their own language, not the sender's: one getAll
    // beside the sender's name. The sender's stands in for a friend whose
    // account holds none yet.
    const [names, languages] = await Promise.all([
      UserQuery.namesOf([userId]),
      UserQuery.languagesOf(fresh.map((sent) => sent.userId)),
    ])
    await Promise.all(
      fresh.map(async (sent) => {
        try {
          await NotificationUseCase.notify(sent.userId, {
            kind: 'recommendation',
            ...recommendationAlertOf(
              languages.get(sent.userId) ?? language,
              names.get(userId),
              book,
            ),
            link: 'shiori://home',
          })
        } catch (error) {
          // The recommendation is saved: the push is a courtesy, its failure
          // never undoes the send.
          logger.warn('recommendation push failed', { error, to: sent.userId })
        }
      }),
    )
    return { sentTo: fresh.map((sent) => sent.userId) }
  }

  /** The friends a book has gone to already, for the picker to grey them. */
  export const sentTo = async (userId: UserId, bookId: BookId): Promise<UserId[]> => {
    const book = await BookQuery.byId(userId, bookId)
    if (!book) return []
    const story = storyOf(book)
    return (await RecommendationQuery.sentBy(userId))
      .filter((sent) => storyOf(sent.book) === story)
      .map((sent) => sent.userId)
  }

  /** Every recommendation the reader received from a friend they still have,
   *  the latest first, each with its sender and whether the reader holds or
   *  wishes for the story. One read of the recommendations, the friendships,
   *  the senders' profiles, the library's keys and the wishes. `putForward`
   *  narrows it to what the home screen and the headlines lead with. */
  export const received = async (
    userId: UserId,
    options: { putForward?: boolean } = {},
    now = new Date(),
  ): Promise<ReceivedRecommendation[]> => {
    const all = await RecommendationQuery.received(userId)
    if (all.length === 0) return []
    const [friends, held, wishes] = await Promise.all([
      FriendshipQuery.friendsOf(userId),
      BookQuery.shelfKeys(userId),
      WishQuery.byUser(userId),
    ])
    const current = all.filter((item) => friends.includes(item.fromUserId))
    const profiles = await UserQuery.profilesOf([...new Set(current.map((i) => i.fromUserId))])
    const wished = new Set(wishes.map((wish) => storyOf(wish)))
    const shown = current.map((item): ReceivedRecommendation => {
      const profile = profiles.get(item.fromUserId)
      const story = storyOf(item.book)
      return {
        ...item,
        from: {
          userId: item.fromUserId,
          ...(profile?.firstName ? { firstName: profile.firstName } : {}),
          // A photo is never carried: it is theirs.
          ...(profile?.avatar && profile.avatar.kind !== 'photo' ? { avatar: profile.avatar } : {}),
        },
        inLibrary: held.has(story),
        wished: wished.has(story),
      }
    })
    return newestFirst(
      options.putForward
        ? shown.filter((item) => isPutForward(item, item.inLibrary || item.wished, now))
        : shown,
    )
  }

  /** The reader turned it down from the home screen's eye, or took that
   *  back: turned down, it leaves the hero and the headlines. False for one
   *  they did not receive. */
  export const dismiss = async (
    userId: UserId,
    id: RecommendationId,
    dismissed = true,
    now = new Date(),
  ): Promise<boolean> => {
    const item = (await RecommendationQuery.received(userId)).find((r) => r.id === id)
    if (!item) return false
    if (dismissed && !item.dismissedAt)
      await RecommendationCommand.save({ ...item, dismissedAt: now })
    if (!dismissed && item.dismissedAt) {
      const { dismissedAt: _, ...kept } = item
      await RecommendationCommand.save(kept)
    }
    return true
  }
}
