import { AnalyticsCommand } from '~/domain/analytics/command'
import { CoverUrl, Isbn13, PageCount, Publisher } from '~/domain/book/primitives'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import {
  AMAZON_EDITIONS,
  type EditionFound,
  editionKeyOf,
} from '~/system/migration/migrations/062-covers-found-on-amazon.data'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-062')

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

/** What an edition found brings a record: its cover, and its ISBN, pages and
 *  publisher where the record holds none. Every value passes its primitive: a
 *  wrong one throws, and the migration stops before writing anything. */
export const coverFilledIn = (
  book: StoredBook,
  edition: EditionFound,
): Record<string, unknown> => ({
  publishedCoverUrl: CoverUrl(edition.coverUrl),
  ...(edition.isbn13 && !book.isbn13 ? { isbn13: Isbn13(edition.isbn13) } : {}),
  ...(edition.pageCount && !book.pageCount ? { pageCount: PageCount(edition.pageCount) } : {}),
  ...(edition.publisher && !book.publisher ? { publisher: Publisher(edition.publisher) } : {}),
})

/** Gives four books of a Serbian reader's shelf the cover their edition's
 *  Amazon page shows, found by hand: three Serbian editions and one English
 *  novel too recent for the ISBN address the lookups ask. A book that
 *  meanwhile draws a cover is left as it is. Runs after migrations 59 and 61,
 *  whose output it keys on. Each touched reader's dashboard is marked stale. No
 *  model call, nothing billed. */
export const coversFoundOnAmazon: Migration = {
  version: MigrationVersion(62),
  name: MigrationName('covers-found-on-amazon'),
  migrate: async ({ db }) => {
    const writes: { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }[] = []
    const touched = new Set<string>()
    for (const doc of (await db.collection('books').get()).docs) {
      const book = doc.data() as StoredBook
      if (typeof book.title !== 'string' || drawsACover(book)) continue
      const edition =
        AMAZON_EDITIONS[editionKeyOf(book.title, book.authors ?? [], book.language, book.format)]
      if (!edition) continue
      const data = coverFilledIn(book, edition)
      writes.push({ ref: doc.ref, data })
      if (book.userId) touched.add(book.userId)
      logger.info('Amazon cover filled in', { bookId: doc.ref.id, fields: Object.keys(data) })
    }
    const batch = db.batch()
    for (const { ref, data } of writes) batch.update(ref, data)
    if (writes.length > 0) await batch.commit()
    for (const userId of touched) await AnalyticsCommand.markStale(userId as UserId)
    return { ok: true, transformed: writes.length }
  },
}
