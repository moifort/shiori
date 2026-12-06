import type { UserId } from '~/domain/shared/types'
import { coverOf } from '~/domain/suggestion/infrastructure/catalogue'
import * as repository from '~/domain/suggestion/infrastructure/repository'

export namespace SuggestionQuery {
  export const queue = (userId: UserId) => repository.findQueue(userId)

  export const all = () => repository.findAllQueues()

  export const dismissals = (userId: UserId) => repository.findDismissals(userId)

  /** A book's cover from the free catalogue a suggestion's cover comes from:
   *  the same answer for the same title and author. */
  export const catalogueCoverOf = (title: string, author: string) => coverOf(title, author)
}
