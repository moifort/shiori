import * as repository from '~/domain/recommendation/infrastructure/repository'
import type { Recommendation } from '~/domain/recommendation/types'
import type { UserId } from '~/domain/shared/types'

export namespace RecommendationQuery {
  /** Every recommendation the reader received, whatever became of it. */
  export const received = (userId: UserId): Promise<Recommendation[]> =>
    repository.findReceived(userId)

  /** Every recommendation the reader sent. */
  export const sentBy = (fromUserId: UserId): Promise<Recommendation[]> =>
    repository.findSentBy(fromUserId)
}
