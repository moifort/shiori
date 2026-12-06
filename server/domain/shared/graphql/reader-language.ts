import type { GraphQLContext } from '~/domain/shared/graphql/builder'
import { type Language, languageOf } from '~/domain/shared/language'
import { UserQuery } from '~/domain/user/query'

/** The language everything a request answers is written in: the one the
 *  reader's account holds, set when it was created. The request's own
 *  `Accept-Language` stands in while the account holds none: before
 *  onboarding, or on a profile older than the field that has not launched the
 *  app since.
 *
 *  Costs the profile's read, memoized for the request and started with it
 *  (see `routes/graphql.ts`): a resolver that awaits it waits for nothing the
 *  request was not already doing. The one place a resolver takes its language
 *  from; only the profile's own writes read the header. */
export const languageOfReader = async ({
  event,
  userId,
}: Pick<GraphQLContext, 'event' | 'userId'>): Promise<Language> =>
  (await UserQuery.languageOf(userId)) ?? languageOf(event)
