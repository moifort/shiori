import { AnalyticsUseCase } from '~/domain/analytics/use-case'
import { BookCommand } from '~/domain/book/command'
import { BookQuery } from '~/domain/book/query'
import type { BookLanguage, ShelfBook, StarRating } from '~/domain/book/types'
import type { SagaKey, VolumeNumber } from '~/domain/series/types'
import { volumesRatedByHeart } from '~/domain/series-opinion/business-rules'
import { SeriesOpinionCommand } from '~/domain/series-opinion/command'
import type { UserId } from '~/domain/shared/types'

/** What a reader says about a saga, kept in step with the analytics view: the
 *  dashboard counts the hearts, so a heart given or taken back must reach it
 *  the way a book write does. The opinion and the view's stale flag land in one
 *  batch, as a book and its flag do: the view can never look fresh while a heart
 *  it does not count is already stored. The GraphQL layer writes opinions
 *  through here, never through `SeriesOpinionCommand` directly. */
export namespace SeriesOpinionUseCase {
  export const rate = (userId: UserId, saga: SagaKey, rating: StarRating | undefined) =>
    AnalyticsUseCase.afterWrite(userId, (batch) =>
      SeriesOpinionCommand.rate(userId, saga, rating, batch),
    )

  /** A heart given to a saga rates, with the saga's stars, the volumes the
   *  reader finished and left unrated, in the same batch. Taking it back
   *  leaves those stars, as on a book. */
  export const setFavorite = async (userId: UserId, saga: SagaKey, favorite: boolean) => {
    const rated = favorite ? volumesRatedByHeart(await BookQuery.bySaga(userId, saga)) : []
    return AnalyticsUseCase.afterWrite(userId, async (batch) => {
      const opinion = await SeriesOpinionCommand.setFavorite(userId, saga, favorite, batch)
      const { rating } = opinion
      if (rating !== undefined)
        for (const volume of rated)
          await BookCommand.rate(userId, volume.id, rating, new Date(), batch)
      return opinion
    })
  }

  /** The dashboard's progress bars leave out an edition set aside, so
   *  following reaches the view as a heart does. The editions the reader holds
   *  are read only when one edition is named: they are what following it keeps
   *  aside of a saga set aside as a whole. */
  export const setFollowed = async (
    userId: UserId,
    saga: SagaKey,
    followed: boolean,
    language?: BookLanguage,
  ) => {
    const heldLanguages =
      language === undefined ? [] : heldLanguagesOf(await BookQuery.shelf(userId), saga)
    return AnalyticsUseCase.afterWrite(userId, (batch) =>
      SeriesOpinionCommand.setFollowed(userId, saga, followed, language, heldLanguages, batch),
    )
  }

  /** The dashboard measures a saga against this count when nobody has
   *  catalogued it, so the count reaches the view as a heart does. */
  export const declareVolumeCount = (userId: UserId, saga: SagaKey, volumeCount: VolumeNumber) =>
    AnalyticsUseCase.afterWrite(userId, (batch) =>
      SeriesOpinionCommand.declareVolumeCount(userId, saga, volumeCount, batch),
    )
}

const heldLanguagesOf = (books: readonly ShelfBook[], sagaKey: SagaKey): BookLanguage[] => [
  ...new Set(
    books.flatMap((book) =>
      book.series?.saga === sagaKey && book.language !== undefined ? [book.language] : [],
    ),
  ),
]
