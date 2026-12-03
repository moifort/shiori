import { isAmazonDocument } from '~/domain/kindle/business-rules'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

/** Removes the Kindle device manuals the import catalogued as books.
 *
 *  Amazon files its user's guides under every Kindle account, signed « Amazon »,
 *  one per language the device speaks; until 2026-12-03 the Kindle import and
 *  the nightly sync took them for books. On that day one reader had 110 on the
 *  shelf, ten to a language, all still on the pile, none rated or annotated.
 *  The import now leaves them out (`isAmazonDocument`); this pass takes away
 *  the ones already written.
 *
 *  Touches only a book that came from Kindle (it carries a `kindleAsin`) and
 *  that the same rule calls a document of Amazon's, and only deletes it: no
 *  removal is recorded, since the import no longer offers the title anyway. */
export const kindleManualsRemoved: Migration = {
  version: MigrationVersion(42),
  name: MigrationName('kindle-manuals-removed'),
  migrate: async ({ db }) => {
    const manuals = (await db.collection('books').get()).docs.filter((doc) => {
      const book = doc.data()
      return (
        typeof book.kindleAsin === 'string' &&
        typeof book.title === 'string' &&
        isAmazonDocument({
          title: book.title,
          authors: Array.isArray(book.authors) ? book.authors : [],
        })
      )
    })
    for (let start = 0; start < manuals.length; start += BATCH_SIZE) {
      const batch = db.batch()
      for (const doc of manuals.slice(start, start + BATCH_SIZE)) batch.delete(doc.ref)
      await batch.commit()
    }
    return { ok: true, transformed: manuals.length }
  },
}
