import { FieldValue } from 'firebase-admin/firestore'
import { AnalyticsCommand } from '~/domain/analytics/command'
import { BookLanguageValue, CoverUrl, Isbn13, Publisher, Subgenre } from '~/domain/book/primitives'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import {
  correctionKeyOf,
  EDITION_CORRECTIONS,
  type EditionCorrection,
  MISFILED_CATALOGUES,
} from '~/system/migration/migrations/059-foreign-editions-retagged.data'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-059')

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

type StoredBook = Record<string, unknown> & {
  userId?: string
  title?: string
  authors?: string[]
  language?: string
  format?: string
  awaitingDescription?: boolean
  series?: Record<string, unknown> & { id?: string; saga?: string }
}

/** The series membership under the corrected language: the catalogue a volume
 *  reads is `<saga>~<language>`, so it moves with the edition. */
const seriesIn = (
  series: NonNullable<StoredBook['series']>,
  language: string,
  name: string | undefined,
) => ({
  ...series,
  ...(typeof series.saga === 'string' ? { id: `${series.saga}~${language}` } : {}),
  ...(name ? { name } : {}),
})

/** What a correction changes on a record. Every value passes its primitive: a
 *  wrong one throws, and the migration stops before writing anything. */
export const correctionOf = (
  book: StoredBook,
  correction: EditionCorrection,
): Record<string, unknown> => {
  const language = BookLanguageValue(correction.language)
  const { edition } = correction
  return {
    language,
    ...(correction.title ? { title: correction.title } : {}),
    ...(correction.authors ? { authors: correction.authors } : {}),
    ...(correction.subgenres
      ? { subgenres: correction.subgenres.map((label) => ({ label: Subgenre(label), language })) }
      : {}),
    ...(correction.foreignEditionDropped
      ? {
          isbn13: FieldValue.delete(),
          publishedCoverUrl: FieldValue.delete(),
          pageCount: FieldValue.delete(),
        }
      : {}),
    ...(edition
      ? {
          isbn13: Isbn13(edition.isbn13),
          publishedCoverUrl: CoverUrl(edition.coverUrl),
          ...(edition.publisher ? { publisher: Publisher(edition.publisher) } : {}),
        }
      : {}),
    ...(book.series ? { series: seriesIn(book.series, language, correction.seriesName) } : {}),
    ...(correction.described && book.awaitingDescription
      ? { awaitingDescription: FieldValue.delete() }
      : {}),
  }
}

/** Gives the books of a shelf photographed in Serbian and Croatian the language
 *  their spines are printed in. The scan's closed list of sixteen languages
 *  carried neither, so the model tagged them Spanish, French or Russian, and a
 *  spine it named nothing for took the reader's phone language, English; each
 *  book was then looked up as an edition of that language, and some took a
 *  French, Spanish or English edition's ISBN and cover (2026-12-11). Corrections
 *  read by hand that day, keyed by work, never by reader or record: the
 *  language, a title another edition had replaced, the foreign edition dropped,
 *  the subgenres written again in the edition's language,
 *  and for the books the shelf credited to Laguna the publisher's own ISBN and
 *  cover. A series membership follows its edition's language, and the one shared
 *  catalogue filed under the wrong language, read by no other reader, is
 *  deleted. Each touched reader's dashboard is marked stale. No model call,
 *  nothing billed. */
export const foreignEditionsRetagged: Migration = {
  version: MigrationVersion(59),
  name: MigrationName('foreign-editions-retagged'),
  migrate: async ({ db }) => {
    const writes: { ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }[] = []
    const touched = new Set<string>()
    for (const doc of (await db.collection('books').get()).docs) {
      const book = doc.data() as StoredBook
      if (typeof book.title !== 'string') continue
      const correction =
        EDITION_CORRECTIONS[
          correctionKeyOf(book.title, book.authors ?? [], book.language, book.format)
        ]
      if (!correction) continue
      const data = correctionOf(book, correction)
      writes.push({ ref: doc.ref, data })
      if (book.userId) touched.add(book.userId)
      // One line per book, so a wrong value can be found and undone: the
      // values themselves are the data module's, keyed by work.
      logger.info('edition retagged', {
        bookId: doc.ref.id,
        from: book.language,
        fields: Object.keys(data),
      })
    }
    for (let start = 0; start < writes.length; start += BATCH_SIZE) {
      const batch = db.batch()
      for (const { ref, data } of writes.slice(start, start + BATCH_SIZE)) batch.update(ref, data)
      await batch.commit()
    }
    for (const id of MISFILED_CATALOGUES) await db.collection('series').doc(id).delete()
    for (const userId of touched) await AnalyticsCommand.markStale(userId as UserId)
    return { ok: true, transformed: writes.length }
  },
}
