import { SuggestionQuery } from '~/domain/suggestion/query'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Gives each edition awaited without a cover the free catalogue's.
 *
 *  A book awaited from Découvrir was drawn there with Open Library's cover,
 *  which the app never sent back: the wishlist showed it bare when neither its
 *  edition nor its description had found one (2026-12-06). An edition is now
 *  awaited with the catalogue's cover whenever it brings none; this pass gives
 *  it to the ones awaited before. One Open Library search per book, shared by
 *  every reader who awaits it, all of them free. No paid call. */
export const awaitedSourcesTakeCatalogueCover: Migration = {
  version: MigrationVersion(47),
  name: MigrationName('awaited-sources-take-catalogue-cover'),
  migrate: async ({ db }) => {
    const editions = (await db.collection('awaited-editions').get()).docs.filter((doc) => {
      const source = doc.data().source
      return (
        source &&
        !source.coverUrl &&
        !source.coverPath &&
        !source.catalogueCoverUrl &&
        typeof source.authors?.[0] === 'string'
      )
    })
    const keyOf = (source: { title: string; authors: string[] }) =>
      `${source.title}\u0000${source.authors[0]}`
    const covers = new Map<string, string | undefined>()
    for (const doc of editions) {
      const source = doc.data().source
      const key = keyOf(source)
      if (!covers.has(key))
        covers.set(key, await SuggestionQuery.catalogueCoverOf(source.title, source.authors[0]))
    }
    let given = 0
    for (const doc of editions) {
      const source = doc.data().source
      const catalogueCoverUrl = covers.get(keyOf(source))
      if (!catalogueCoverUrl) continue
      await doc.ref.update({ source: { ...source, catalogueCoverUrl } })
      given++
    }
    return { ok: true, transformed: given }
  },
}
