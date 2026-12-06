import { builder } from '~/domain/shared/graphql/builder'
import { languageOf } from '~/domain/shared/language'
import { MeType } from '~/domain/user/infrastructure/graphql/types'
import { UserUseCase } from '~/domain/user/use-case'

builder.queryField('me', (t) =>
  t.field({
    type: MeType,
    description:
      'The signed-in user, resolved from the auth token.\n\n' +
      'Always returns a `Me`, even before onboarding: a fresh account comes back with only `userId` set, which the app uses to route into the onboarding wizard.\n\n' +
      'Asked at each launch: an account older than its language field takes the language ' +
      'the app is shown in (`Accept-Language`), once. An account that holds one keeps it.',
    resolve: (_root, _args, { userId, event }) => UserUseCase.signedIn(userId, languageOf(event)),
  }),
)
