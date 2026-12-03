import { BookQuery } from '~/domain/book/query'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** The pause between two books, so the free cover sources are asked one book
 *  at a time. Five books today; a few seconds of lookup each fit well inside
 *  Cloud Run's 180-second request. */
const PAUSE_MS = 500

/** The ways a book reaches the library through the app's own lookups. A store
 *  import — Kindle, Audible, Goodreads — draws its cover from the store or seeks
 *  it in its own pass, and a Kindle title with none is a user's guide or a
 *  personal document, which no search by title should dress in a stranger's
 *  cover. */
const LOOKED_UP = new Set([
  'scan',
  'shelf',
  'search',
  'manual',
  'share',
  'discover',
  'series',
  'author',
  'friend',
  'awaited',
])

/** Seeks a cover by title and author for the books saved with none.
 *
 *  Until 2026-12-03 the scan sought a cover by ISBN alone: a book the grounded
 *  step found no ISBN for — « Fondation », « Fille de cendre », « L'Heure du
 *  loup » — was saved coverless, and nothing ever looked again. The scan now
 *  falls back on the title and author; this pass gives the books saved before
 *  the same lookup (`BookQuery.coverOfBook`), free sources only, no model call.
 *
 *  Touches only a book with no cover of any kind — none picked, none from a
 *  Kindle, no photo, no published one — and writes only `publishedCoverUrl`. */
export const coverlessBooksSoughtByTitle: Migration = {
  version: MigrationVersion(41),
  name: MigrationName('coverless-books-sought-by-title'),
  migrate: async ({ db }) => {
    const coverless = (await db.collection('books').get()).docs.filter((doc) => {
      const book = doc.data()
      return (
        LOOKED_UP.has(book.origin?.kind) &&
        book.format !== 'audiobook' &&
        Array.isArray(book.authors) &&
        book.authors.length > 0 &&
        !book.publishedCoverUrl &&
        !book.kindleCoverUrl &&
        !book.coverPath &&
        !book.chosenCover
      )
    })
    let found = 0
    for (const [index, doc] of coverless.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
      const book = doc.data()
      const cover = await BookQuery.coverOfBook({
        isbn13: book.isbn13,
        title: book.title,
        author: book.authors[0],
        volume: book.series?.volume,
        language: book.language ?? 'fr',
      })
      if (!cover) continue
      await doc.ref.update({ publishedCoverUrl: cover })
      found++
    }
    return { ok: true, transformed: found }
  },
}
