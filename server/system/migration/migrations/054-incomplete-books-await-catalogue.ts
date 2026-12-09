import { isAmazonDocument } from '~/domain/kindle/business-rules'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

type StoredBook = Record<string, unknown> & {
  title?: unknown
  authors?: unknown
  format?: unknown
  isbn13?: unknown
  pageCount?: unknown
  awaitingCatalogue?: unknown
}

const hasCover = (book: Record<string, unknown>) =>
  Boolean(book.coverPath || book.publishedCoverUrl || book.kindleCoverUrl || book.chosenCover)

/** Flags for the catalogue pass every printed or ebook record still missing
 *  its ISBN, its page count or any cover.
 *
 *  The nightly data audit of 2026-12-09 counted 169 books without an ISBN,
 *  38 with an ISBN and no page count, and 41 without a cover, nearly all from
 *  libraries imported before origins were recorded. Migration 044 flagged the
 *  Kindle ebooks alone; the quarter-hourly pass (`completeFromCatalogues`) now
 *  also reads a book by the ISBN it already holds, so these can join it. Each
 *  is asked of the BnF and Open Library once, a book a second, and given only
 *  what it lacks. This pass flags them and does nothing else.
 *
 *  Leaves alone a recording (no ISBN, no pages by design), a book without a
 *  title or an author (nothing to look it up by), and Amazon's device manuals.
 *  No model call, nothing billed. */
export const incompleteBooksAwaitCatalogue: Migration = {
  version: MigrationVersion(54),
  name: MigrationName('incomplete-books-await-catalogue'),
  migrate: async ({ db }) => {
    const incomplete = (await db.collection('books').get()).docs.filter((doc) => {
      const book = doc.data() as StoredBook
      const authors: unknown[] = Array.isArray(book.authors) ? book.authors : []
      return (
        !book.awaitingCatalogue &&
        book.format !== 'audiobook' &&
        typeof book.title === 'string' &&
        authors.length > 0 &&
        (!book.isbn13 || !book.pageCount || !hasCover(book)) &&
        !isAmazonDocument({ title: book.title, authors: authors as string[] })
      )
    })
    for (let start = 0; start < incomplete.length; start += BATCH_SIZE) {
      const batch = db.batch()
      for (const doc of incomplete.slice(start, start + BATCH_SIZE))
        batch.update(doc.ref, { awaitingCatalogue: true })
      await batch.commit()
    }
    return { ok: true, transformed: incomplete.length }
  },
}
