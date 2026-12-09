import { GoodreadsUseCase } from '~/domain/goodreads/use-case'
import { createLogger } from '~/system/logger'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-055')

/** Run `start` again while the queue refuses it, a fixed wait apart. The
 *  Deploy workflow migrates right after the apply that made the queue and
 *  granted the runtime its enqueuer role, and an IAM grant can take a minute or
 *  more to reach Cloud Tasks: a first refusal is that wait, not a fault. Every
 *  retry is safe, since a chain already queued answers 409. Four attempts thirty
 *  seconds apart stay within the function's 180 s. */
export const startedOnceTheQueueAnswers = async <T>(
  start: () => Promise<T>,
  waitMs = 30_000,
  attempts = 4,
): Promise<T> => {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await start()
    } catch (error) {
      if (attempt >= attempts) throw error
      logger.warn('cover chains not started, retrying', { error, attempt })
      await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
  }
}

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
    transformed: await startedOnceTheQueueAnswers(GoodreadsUseCase.resumeEveryReadersCovers),
  }),
}
