import { catalogueVolumesOf } from '~/domain/discovery/business-rules'
import type { SagaWatch } from '~/domain/discovery/types'
import { withReleases } from '~/domain/series/business-rules'
import { SeriesCommand } from '~/domain/series/command'
import type { Series } from '~/domain/series/types'
import { createLogger } from '~/system/logger'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-060')

/** Writes every saga watch into its edition's catalogue again. A lookup of a
 *  saga nobody had catalogued read the catalogue's absence at the start of its
 *  request and kept it for the whole minute the lookup ran; the series screen
 *  catalogued the edition meanwhile, before the watch was saved, so neither
 *  side wrote what the watch found. Komi Can't Communicate lost its 34 covers
 *  that way on 2026-12-09, and three other sagas their dates. `recordReleases`
 *  no longer trusts an absence it read earlier; this writes in what was lost.
 *  One read per watch, a write only where something was missing: nothing is
 *  removed, and a catalogue already holding what its watch found is left as
 *  it is. No model call, nothing billed. */
export const watchedReleasesWrittenIn: Migration = {
  version: MigrationVersion(60),
  name: MigrationName('watched-releases-written-in'),
  migrate: async ({ db }) => {
    let transformed = 0
    for (const doc of (await db.collection('saga-watches').get()).docs) {
      const watch = doc.data() as SagaWatch
      if (!watch.seriesId || !watch.language || !Array.isArray(watch.volumes)) continue
      const found = catalogueVolumesOf(watch)
      const stored = (
        await db.collection('series').doc(`${watch.seriesId}~${watch.language}`).get()
      ).data() as Series | undefined
      if (!stored || stored.provisional) continue
      if (withReleases(stored, watch.language, found) === stored) continue
      await SeriesCommand.recordReleases(watch.seriesId, watch.language, found)
      transformed += 1
      logger.info('watch written into its catalogue', { saga: watch.key })
    }
    return { ok: true, transformed }
  },
}
