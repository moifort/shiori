import { match, P } from 'ts-pattern'
import { RecommendationUseCase } from '~/domain/recommendation/use-case'
import { builder } from '~/domain/shared/graphql/builder'
import { badUserInput, domainError, notFound } from '~/domain/shared/graphql/errors'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.mutationFields((t) => ({
  recommendBook: t.field({
    type: ['UserId'],
    description:
      'Recommend a book the reader finished to some of their friends, who are told by a ' +
      'push. Answers the friends it went to now: one who had it already is skipped, and ' +
      'pushed nothing. Fails with `NOT_FOUND` for a book the reader does not have, ' +
      '`NOT_RECOMMENDABLE` for one not read or marked "do not share", and ' +
      '`BAD_USER_INPUT` when a friend named is not one, or past fifty friends.',
    args: {
      bookId: t.arg({ type: 'BookId', required: true }),
      friendIds: t.arg({ type: ['UserId'], required: true }),
    },
    resolve: async (_root, { bookId, friendIds }, context) =>
      match(
        await RecommendationUseCase.recommend(
          context.userId,
          bookId,
          friendIds,
          await languageOfReader(context),
        ),
      )
        .with('not-found', () => notFound('No such book'))
        .with('not-recommendable', () =>
          domainError('NOT_RECOMMENDABLE', 'Only a book read and shared can be recommended'),
        )
        .with('not-friends', () => badUserInput('Recommend only to your friends'))
        .with('too-many', () => badUserInput('Too many friends at once'))
        .with({ sentTo: P.array() }, ({ sentTo }) => sentTo)
        .exhaustive(),
  }),
  dismissRecommendation: t.boolean({
    description:
      'Turn down a book a friend recommended, from the home screen: it leaves the hero and ' +
      'the headlines, and stays in the agenda at its day. `dismissed: false` takes that ' +
      'back. Fails with `NOT_FOUND` for one the reader did not receive.',
    args: {
      id: t.arg({ type: 'RecommendationId', required: true }),
      dismissed: t.arg.boolean({ required: false, defaultValue: true }),
    },
    resolve: async (_root, { id, dismissed }, context) =>
      (await RecommendationUseCase.dismiss(context.userId, id, dismissed ?? true)) ||
      notFound('No such recommendation'),
  }),
}))
