import { AwaitedEditionUseCase } from '~/domain/awaited-edition/use-case'
import { ReceivedRecommendationType } from '~/domain/recommendation/infrastructure/graphql/types'
import { RecommendationUseCase } from '~/domain/recommendation/use-case'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.queryFields((t) => ({
  receivedRecommendations: t.field({
    type: [ReceivedRecommendationType],
    description:
      'The books friends recommended to the reader that the home screen leads with, the ' +
      'latest first: sent within thirty days, neither added, wished for nor turned down. ' +
      'Every one, whatever became of it, is also in `newsFeed` as a `RECOMMENDED` event.',
    resolve: async (_root, _args, context) => {
      const [items, language] = await Promise.all([
        RecommendationUseCase.received(context.userId, { putForward: true }),
        languageOfReader(context),
      ])
      const wishable = await AwaitedEditionUseCase.wishableFormatsForBooks(
        items.map((item) => item.book),
        language,
      )
      return items.map((item, index) => ({ ...item, wishableFormats: wishable[index] }))
    },
  }),
  bookRecommendedTo: t.field({
    type: ['UserId'],
    description:
      'The friends one of the reader’s books has been recommended to, for the picker to ' +
      'grey. Empty for a book the reader does not have.',
    args: { bookId: t.arg({ type: 'BookId', required: true }) },
    resolve: (_root, { bookId }, context) => RecommendationUseCase.sentTo(context.userId, bookId),
  }),
}))
