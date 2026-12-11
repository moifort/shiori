import { ReleaseFormatEnum } from '~/domain/discovery/infrastructure/graphql/types'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'
import { MonthlyDiscoveriesType } from '~/domain/suggestion/infrastructure/graphql/types'
import { SuggestionUseCase } from '~/domain/suggestion/use-case'
import { isTestReader } from '~/system/auth/password-sign-in'
import { config } from '~/system/config'

/** Whether the request is an end-to-end test reader's: the configuration is read
 *  only for a sign-in that gave an email. */
const testReaderOf = (email: string | undefined) =>
  email !== undefined && isTestReader(email, config().testUserEmails)

builder.queryFields((t) => ({
  monthlyDiscoveries: t.field({
    type: MonthlyDiscoveriesType,
    description:
      'The discoveries of the month: the books chosen for the reader from their hearts, ' +
      'stars, drops and dismissals, each with why, in one format and the app’s language.\n\n' +
      'A month whose selection ran out stays empty until the next: the model is asked ' +
      'only with `lookUp`, for a month that has no selection yet.',
    args: {
      format: t.arg({ type: ReleaseFormatEnum, required: true }),
      lookUp: t.arg.boolean({
        required: false,
        defaultValue: false,
        description:
          'Découvrir sets it: when the reader has no selection for this month, or one in ' +
          'another language, the model is asked for one — about a minute, never twice a ' +
          'day. Left out, the stored selection is read and nothing is asked. An end-to-end ' +
          'test reader is never asked for one: it reads what there is.',
      }),
    },
    resolve: async (_root, { format, lookUp }, context) =>
      SuggestionUseCase.monthly(
        context.userId,
        format,
        await languageOfReader(context),
        lookUp ?? false,
        new Date(),
        { testReader: testReaderOf(context.event?.context?.userEmail) },
      ),
  }),
}))
