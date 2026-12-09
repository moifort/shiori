import type { Brand } from 'ts-brand'
import type { SharedFavorite } from '~/domain/analytics/types'
import type { ReleaseFormat } from '~/domain/discovery/types'
import type { UserId } from '~/domain/shared/types'
import type { Avatar } from '~/domain/user/types'

/** `{userId}~{fromUserId}~{shelfKey}`: a friend recommends a story to a reader
 *  once, whatever the edition. */
export type RecommendationId = Brand<string, 'RecommendationId'>

/** A book one reader finished and pressed on a friend: private to the friend
 *  it was sent to, who owns the document, one per sender and story. It carries
 *  only the catalogue facts of the sender's copy — title, authors, format,
 *  edition, saga, cover — never their stars, status or remarks. */
export type Recommendation = {
  id: RecommendationId
  /** The reader it was sent to. */
  userId: UserId
  fromUserId: UserId
  /** The sender's copy, as a friend's shelf shows a book. */
  book: SharedFavorite
  sentAt: Date
  /** Set when the reader turned it down from the home screen's eye: it leaves
   *  the hero and the headlines, and stays in the agenda at its day. */
  dismissedAt?: Date
}

/** A recommendation as the reader is shown it: who sent it, and whether they
 *  hold or wish for the story already. */
export type ReceivedRecommendation = Recommendation & {
  from: { userId: UserId; firstName?: string; avatar?: Avatar }
  inLibrary: boolean
  wished: boolean
  /** The formats it may be wished for in, once worked out for the home: see
   *  `AwaitedEditionUseCase.wishableFormatsForBooks`. */
  wishableFormats?: ReleaseFormat[]
}
