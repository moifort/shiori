import { FieldValue } from 'firebase-admin/firestore'
import { AnalyticsCommand } from '~/domain/analytics/command'
import {
  CoverUrl,
  Isbn13,
  PageCount,
  Publisher,
  Subgenre,
  Synopsis,
} from '~/domain/book/primitives'
import { GENRES } from '~/domain/book/types'
import { Year } from '~/domain/shared/primitives'
import type { UserId } from '~/domain/shared/types'
import { createLogger } from '~/system/logger'
import {
  BOOK_FACTS,
  type BookFacts,
  factsKeyOf,
} from '~/system/migration/migrations/056-incomplete-books-completed.data'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

const logger = createLogger('migration-056')

/** Firestore takes at most 500 writes in one batch. */
const BATCH_SIZE = 400

export type StoredBook = Record<string, unknown> & {
  userId?: string
  title?: string
  authors?: string[]
  language?: string
  format?: string
}

const valid = <T>(make: (value: unknown) => T, value: unknown): T | undefined => {
  if (value === undefined || value === null) return undefined
  try {
    return make(value)
  } catch {
    return undefined
  }
}

const hasCover = (book: StoredBook) =>
  Boolean(book.coverPath || book.publishedCoverUrl || book.kindleCoverUrl || book.chosenCover)

/** What the facts give a book and it still lacks: nothing the record holds is
 *  replaced, and a value its primitive refuses is left out. A recording takes
 *  no ISBN, page count or publisher of a printed edition. The synopsis is the
 *  one written in the reader's language, as the scan writes it. */
export const completionOf = (
  book: StoredBook,
  facts: BookFacts,
  readerLanguage: string,
): Record<string, unknown> => {
  const recording = book.format === 'audiobook'
  const subgenres = (facts.subgenres ?? [])
    .map((label) => valid(Subgenre, label))
    .filter((label) => label !== undefined)
    .slice(0, 3)
  const filled: Record<string, unknown> = {
    genre:
      !book.genre && facts.genre && (GENRES as readonly string[]).includes(facts.genre)
        ? facts.genre
        : undefined,
    subgenres:
      !(book.subgenres as unknown[] | undefined)?.length && subgenres.length > 0
        ? subgenres.map((label) => ({ label, language: book.language ?? 'fr' }))
        : undefined,
    firstPublishedIn: book.firstPublishedIn ? undefined : valid(Year, facts.year),
    synopsis: book.synopsis
      ? undefined
      : valid(Synopsis, readerLanguage === 'en' ? facts.synopsis?.en : facts.synopsis?.fr),
    isbn13: book.isbn13 || recording ? undefined : valid(Isbn13, facts.isbn13),
    pageCount: book.pageCount || recording ? undefined : valid(PageCount, facts.pageCount),
    publisher: book.publisher || recording ? undefined : valid(Publisher, facts.publisher),
    publishedCoverUrl: hasCover(book) ? undefined : valid(CoverUrl, facts.coverUrl),
  }
  return Object.fromEntries(Object.entries(filled).filter(([, value]) => value !== undefined))
}

/** Fills in what the nightly data audit of 2026-12-09 found missing on older
 *  records — genre, subgenres, first publication year, synopsis, and for a
 *  printed or ebook edition its ISBN, page count, publisher and cover — from
 *  facts gathered by hand that day: Open Library for the editions (ISBNs,
 *  pages, publishers, covers) and a reading of each work for the rest. Keyed by
 *  work (title, authors, language, format as the records hold them), never by
 *  reader or record. Nothing a record holds is replaced. The flag the removed
 *  catalogue pass read (`awaitingCatalogue`) is dropped from every book: no
 *  server job completes a record any more; the daily data audit finds what is
 *  missing and a reviewed migration like this one fills it. Each touched
 *  reader's dashboard is marked stale so their counts follow. No model call,
 *  nothing billed. */
export const incompleteBooksCompleted: Migration = {
  version: MigrationVersion(56),
  name: MigrationName('incomplete-books-completed'),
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
      const data = {
        ...(facts ? completionOf(book, facts, languages.get(String(book.userId)) ?? 'fr') : {}),
        ...(book.awaitingCatalogue ? { awaitingCatalogue: FieldValue.delete() } : {}),
      }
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
