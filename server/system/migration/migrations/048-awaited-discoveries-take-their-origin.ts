import { editionWatchKeyOf } from '~/domain/awaited-edition/business-rules'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Names Découvrir as the origin of the editions its suggestions were
 *  awaited from.
 *
 *  An edition awaited from a book on no shelf kept no origin until
 *  2026-12-06, and the wishlist filed every one with the scans. Only what is
 *  certain is named: an edition whose watch is the one a suggestion still in
 *  its reader's queue keeps its edition under, in that format and language.
 *  The month's queue is all that is stored, so the editions awaited from an
 *  earlier month's suggestions cannot be told from a scan's and stay as they
 *  are. Shelves and friends need nothing: their source names them. No paid
 *  call. */
export const awaitedDiscoveriesTakeTheirOrigin: Migration = {
  version: MigrationVersion(48),
  name: MigrationName('awaited-discoveries-take-their-origin'),
  migrate: async ({ db }) => {
    const editions = (await db.collection('awaited-editions').get()).docs.filter((doc) => {
      const { source, origin, userId } = doc.data()
      return !origin && source && !source.bookId && source.ownerId === userId
    })
    const userIds = [...new Set(editions.map((doc) => doc.data().userId as string))]
    const suggestions = new Map<string, { originalTitle: string; authors?: string[] }[]>()
    for (const userId of userIds)
      suggestions.set(
        userId,
        (await db.collection('suggestion-queues').doc(userId).get()).data()?.suggestions ?? [],
      )
    let named = 0
    for (const doc of editions) {
      const { userId, watchKey, format, language } = doc.data()
      const suggested = (suggestions.get(userId) ?? []).some(
        (suggestion) =>
          editionWatchKeyOf(
            { title: suggestion.originalTitle, authors: suggestion.authors ?? [] } as never,
            format,
            language,
          ) === watchKey,
      )
      if (!suggested) continue
      await doc.ref.update({ origin: 'discovery' })
      named++
    }
    return { ok: true, transformed: named }
  },
}
