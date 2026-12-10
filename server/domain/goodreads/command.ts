import type { BookId } from '~/domain/book/types'
import * as repository from '~/domain/goodreads/infrastructure/repository'
import type { GoodreadsImport } from '~/domain/goodreads/types'
import type { UserId } from '~/domain/shared/types'

export namespace GoodreadsCommand {
  export const recordImport = (record: GoodreadsImport): Promise<GoodreadsImport> =>
    repository.save(record)

  /** A cover pass sought `sought` and found nothing for `missed`, relative to
   *  the import as it stands when written, not as the pass read it. */
  export const settleCoverPass = (
    userId: UserId,
    sought: readonly BookId[],
    missed: readonly BookId[],
  ): Promise<GoodreadsImport | undefined> => repository.settleCoverPass(userId, sought, missed)

  export const markCoverChainActive = (
    userId: UserId,
    at: Date,
  ): Promise<GoodreadsImport | undefined> => repository.markCoverChainActive(userId, at)

  export const deleteForUser = (userId: UserId): Promise<void> => repository.remove(userId)
}
