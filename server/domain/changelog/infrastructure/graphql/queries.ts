import { ChangelogEntryType } from '~/domain/changelog/infrastructure/graphql/types'
import { ChangelogQuery } from '~/domain/changelog/query'
import { builder } from '~/domain/shared/graphql/builder'
import { languageOfReader } from '~/domain/shared/graphql/reader-language'

builder.queryField('changelog', (t) =>
  t.field({
    type: [ChangelogEntryType],
    description:
      'Application release notes, one entry per version, most recent first.\n\n' +
      "Served from the published changelog asset in the reader's language (English " +
      'fallback). Global (not user-scoped); the app uses it to show what changed in each ' +
      'release.',
    resolve: async (_root, _args, context) => ChangelogQuery.list(await languageOfReader(context)),
  }),
)
