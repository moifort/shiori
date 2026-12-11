import { AnalyticsCommand } from '~/domain/analytics/command'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import {
  completionOf,
  type StoredBook,
} from '~/system/migration/migrations/056-incomplete-books-completed'
import { factsKeyOf } from '~/system/migration/migrations/056-incomplete-books-completed.data'
import { BOOK_FACTS } from '~/system/migration/migrations/058-more-books-caught-up.data'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-058')

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

/** The nightly data catch-up of 2026-12-11: fills what records still lack
 *  after migrations 56 and 57 — genre, year and synopsis for Serbian editions
 *  of well-known works, synopses and a year read on publisher and review pages,
 *  and publishers from the BnF catalogue, the ISBN's registrant or the one
 *  French edition — from facts reviewed in that session (the data module).
 *  Keyed by work, never by reader or record. Only empty fields are written,
 *  through migration 56's `completionOf`, so a second run writes nothing. Each
 *  touched reader's dashboard is marked stale. No model call, nothing billed. */
export const moreBooksCaughtUp: Migration = {
  version: MigrationVersion(58),
  name: MigrationName('more-books-caught-up'),
  migrate: async ({ db }) => {
    const languages = new Map(
      (await db.collection('users').get()).docs.map((doc) => [
        doc.ref.id,
        String((doc.data() as { language?: string }).language ?? 'fr'),
      ]),
    )
    const writes: { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }[] = []
    const touched = new Set<string>()
    for (const doc of (await db.collection('books').get()).docs) {
      const book = doc.data() as StoredBook
      if (typeof book.title !== 'string') continue
      const facts =
        BOOK_FACTS[factsKeyOf(book.title, book.authors ?? [], book.language, book.format)]
      if (!facts) continue
      const data = completionOf(book, facts, languages.get(String(book.userId)) ?? 'fr')
      if (Object.keys(data).length === 0) continue
      writes.push({ ref: doc.ref, data })
      if (book.userId) touched.add(book.userId)
      // One line per book, so a wrong value can be found and undone: the
      // values themselves are the data module's, keyed by work.
      logger.info('book completed', { bookId: doc.ref.id, fields: Object.keys(data) })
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
