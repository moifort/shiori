import { isAmazonDocument } from '~/domain/kindle/business-rules'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

/** Flags the Kindle ebooks imported without an ISBN for the catalogue pass.
 *
 *  Amazon's library list names no ISBN, so until 2026-12-03 a Kindle import
 *  wrote a book with its title, author and cover alone: about 300 books in
 *  production had no ISBN, no page count and no publisher. The import now flags
 *  each book it writes (`awaitingCatalogue`), and the quarter-hourly catalogue
 *  pass (`BookUseCase.completeFromCatalogues`) asks the BnF and Open Library
 *  for the edition they confirm, a book a second. This pass flags the books
 *  imported before, and does nothing else: the lookups take far longer than
 *  the deploy's request may, so they run in the scheduled pass, resumably.
 *
 *  Touches only a book held on a screen alone that came from Kindle — it
 *  carries a `kindleAsin`, or the Kindle origin of an export import — with an
 *  author and no ISBN, and not one of Amazon's own device manuals. A book
 *  joined to its paperback keeps the paperback's facts. No model call, no
 *  genre: describing them is a separate, paid decision. */
export const kindleBooksAwaitCatalogue: Migration = {
  version: MigrationVersion(44),
  name: MigrationName('kindle-books-await-catalogue'),
  migrate: async ({ db }) => {
    const bare = (await db.collection('books').get()).docs.filter((doc) => {
      const book = doc.data()
      const fromKindle = typeof book.kindleAsin === 'string' || book.origin?.kind === 'kindle'
      const authors: unknown[] = Array.isArray(book.authors) ? book.authors : []
      return (
        fromKindle &&
        !book.isbn13 &&
        !book.awaitingCatalogue &&
        book.format !== 'audiobook' &&
        !(Array.isArray(book.media) && book.media.includes('print')) &&
        typeof book.title === 'string' &&
        authors.length > 0 &&
        !isAmazonDocument({ title: book.title, authors: authors as string[] })
      )
    })
    for (let start = 0; start < bare.length; start += BATCH_SIZE) {
      const batch = db.batch()
      for (const doc of bare.slice(start, start + BATCH_SIZE))
        batch.update(doc.ref, { awaitingCatalogue: true })
      await batch.commit()
    }
    return { ok: true, transformed: bare.length }
  },
}
