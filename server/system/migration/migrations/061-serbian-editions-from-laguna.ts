import { AnalyticsCommand } from '~/domain/analytics/command'
import { CoverUrl, Isbn13, PageCount, Publisher } from '~/domain/book/primitives'
import { AuthorName } from '~/domain/shared/primitives'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import {
  editionKeyOf,
  LAGUNA_EDITIONS,
  type LagunaEditionFound,
} from '~/system/migration/migrations/061-serbian-editions-from-laguna.data'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-061')

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

type StoredBook = Record<string, unknown> & {
  userId?: string
  title?: string
  authors?: string[]
  language?: string
  format?: string
  isbn13?: string
  pageCount?: number
  publisher?: string
  publishedCoverUrl?: string
  kindleCoverUrl?: string
  coverPath?: string
  chosenCover?: unknown
}

const drawsACover = (book: StoredBook) =>
  Boolean(book.chosenCover || book.kindleCoverUrl || book.coverPath || book.publishedCoverUrl)

/** What an edition found brings a record: its cover, and its ISBN, pages,
 *  publisher and authors where the record holds none — a value the reader or a
 *  description already wrote stands. Every value passes its primitive: a wrong
 *  one throws, and the migration stops before writing anything. */
export const editionFilledIn = (
  book: StoredBook,
  edition: LagunaEditionFound,
): Record<string, unknown> => ({
  publishedCoverUrl: CoverUrl(edition.coverUrl),
  ...(book.isbn13 ? {} : { isbn13: Isbn13(edition.isbn13) }),
  ...(book.pageCount ? {} : { pageCount: PageCount(edition.pageCount) }),
  ...(book.publisher ? {} : { publisher: Publisher('Laguna') }),
  ...(edition.authors && (book.authors ?? []).length === 0
    ? { authors: edition.authors.map(AuthorName) }
    : {}),
})

/** Gives the books of a Serbian shelf that Laguna prints the publisher's
 *  edition: its cover, ISBN, page count and name. Amazon and Open Library hold
 *  no cover of a Serbian edition, so these books drew the placeholder; the
 *  scan now asks Laguna itself (`lagunaCoverOf`), and this catches up the
 *  books shelved before it. A book that meanwhile draws a cover is left as it
 *  is. Runs after migration 59, whose corrected titles and languages it keys
 *  on. Each touched reader's dashboard is marked stale. No model call, nothing
 *  billed. */
export const serbianEditionsFromLaguna: Migration = {
  version: MigrationVersion(61),
  name: MigrationName('serbian-editions-from-laguna'),
  migrate: async ({ db }) => {
    const writes: { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }[] = []
    const touched = new Set<string>()
    for (const doc of (await db.collection('books').get()).docs) {
      const book = doc.data() as StoredBook
      if (typeof book.title !== 'string' || drawsACover(book)) continue
      const edition =
        LAGUNA_EDITIONS[editionKeyOf(book.title, book.authors ?? [], book.language, book.format)]
      if (!edition) continue
      const data = editionFilledIn(book, edition)
      writes.push({ ref: doc.ref, data })
      if (book.userId) touched.add(book.userId)
      logger.info('Laguna edition filled in', { bookId: doc.ref.id, fields: Object.keys(data) })
    }
    for (let start = 0; start < writes.length; start += BATCH_SIZE) {
      const batch = db.batch()
      for (const { ref, data } of writes.slice(start, start + BATCH_SIZE)) batch.update(ref, data)
      await batch.commit()
    }
    for (const userId of touched) await AnalyticsCommand.markStale(userId as UserId)
    return { ok: true, transformed: writes.length }
  },
}
