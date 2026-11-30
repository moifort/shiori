import * as repository from '~/domain/recommendation/infrastructure/repository'
import type { Recommendation } from '~/domain/recommendation/types'
import type { UserId } from '~/domain/shared/types'

export namespace RecommendationCommand {
  export const saveAll = (items: readonly Recommendation[]): Promise<void> =>
    repository.saveAll(items)

  export const save = (item: Recommendation): Promise<Recommendation> => repository.save(item)

  /** Everything a reader received and everything they sent: their account is
   *  going. */
  export const deleteAllForUser = async (userId: UserId): Promise<void> => {
    await Promise.all([repository.removeAllReceived(userId), repository.removeAllSent(userId)])
  }
}
