import { GoodreadsUseCase } from '~/domain/goodreads/use-case'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** The Goodreads covers stopped being sought by a pass every quarter of an
 *  hour: an import now starts a chain of queued passes for its reader alone.
 *  A reader whose covers were still waiting when that release went out had no
 *  chain, and with the clock gone nothing would have sought them: this starts
 *  one for each. Writes nothing; queues one task per such reader, and a second
 *  run queues nothing a chain already holds. Runs after Terraform has made the
 *  queue, in the Deploy workflow. */
export const goodreadsCoverChainsStarted: Migration = {
  version: MigrationVersion(55),
  name: MigrationName('goodreads-cover-chains-started'),
  migrate: async () => ({
    ok: true,
    transformed: await GoodreadsUseCase.resumeEveryReadersCovers(),
  }),
}
