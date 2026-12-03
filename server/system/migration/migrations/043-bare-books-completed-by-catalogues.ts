import { completedByCatalogue } from '~/domain/book/business-rules'
import { BookQuery } from '~/domain/book/query'
import { ScanCommand } from '~/domain/scan/command'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** The pause between two books, so the free catalogues are asked one book at
 *  a time. Seven books on 2026-12-03; a few seconds each fit well inside Cloud
 *  Run's 180-second request. */
const PAUSE_MS = 500

/** The ways a book reaches the library from a screen of the app. A store
 *  import — Kindle, Audible, Goodreads — keeps what the store says of it, and
 *  a Kindle title with no ISBN is as often a user's guide or a personal
 *  document, which no search by title should dress as a stranger's book. */
const FROM_THE_APP = new Set([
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

/** The ISBNs a reader's other volumes of a book's saga carry: a catalogue
 *  searched by a title the volumes share answers volume 1 for each. */
const otherVolumesIsbns = (
  books: FirebaseFirestore.DocumentData[],
  book: FirebaseFirestore.DocumentData,
): Set<string> =>
  new Set(
    books
      .filter(
        (other) =>
          book.series?.saga &&
          other.userId === book.userId &&
          other.series?.saga === book.series.saga &&
          other.series?.volume !== book.series.volume &&
          typeof other.isbn13 === 'string',
      )
      .map((other) => other.isbn13),
  )

/** Completes the books added from the app with no ISBN or no genre.
 *
 *  Until 2026-12-03 a book taken from Découvrir — a suggestion, a prize — was
 *  saved with its title, author and cover alone: the page had described it,
 *  and the button sent the list's bare draft (« Circé », « Kim Jiyoung, Born
 *  1982 », « Spark of the Everflame »). `addBook` now asks the free catalogues
 *  for what a book came without (`withCatalogueFacts`); this pass gives the
 *  books saved before the same lookup: the ISBN, page count, publisher and
 *  blurb the BnF or Open Library lists, and the cover the ISBN leads to for a
 *  book with no cover of any kind. A book still without a genre is flagged to
 *  be described at its next opening (`awaitingDescription`), as a shelf pick
 *  is — one grounded call each, five books, about €0.30 at most, spent only
 *  when the reader opens them. No model call here.
 *
 *  Writes only the fields a book lacked. */
export const bareBooksCompletedByCatalogues: Migration = {
  version: MigrationVersion(43),
  name: MigrationName('bare-books-completed-by-catalogues'),
  migrate: async ({ db }) => {
    const all = (await db.collection('books').get()).docs
    const books = all.map((doc) => doc.data())
    const bare = all.filter((doc) => {
      const book = doc.data()
      return (
        FROM_THE_APP.has(book.origin?.kind) &&
        book.format !== 'audiobook' &&
        Array.isArray(book.authors) &&
        book.authors.length > 0 &&
        (!book.isbn13 || !book.genre)
      )
    })
    let completed = 0
    for (const [index, doc] of bare.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS))
      const book = doc.data()
      const edition = book.isbn13
        ? undefined
        : await ScanCommand.catalogueEditionOf(
            {
              title: book.title,
              authors: book.authors,
              format: book.format,
              language: book.language,
              series: book.series,
              publisher: book.publisher,
              pageCount: book.pageCount,
            },
            'fr',
            otherVolumesIsbns(books, book),
          )
      const filled = completedByCatalogue(
        {
          title: book.title,
          authors: book.authors,
          isbn13: book.isbn13,
          pageCount: book.pageCount,
          publisher: book.publisher,
          synopsis: book.synopsis,
        },
        edition,
      )
      const coverless =
        !book.publishedCoverUrl && !book.kindleCoverUrl && !book.coverPath && !book.chosenCover
      const cover =
        coverless && filled.isbn13 && !book.isbn13
          ? await BookQuery.coverOfBook({
              isbn13: filled.isbn13,
              title: book.title,
              author: book.authors[0],
              volume: book.series?.volume,
              language: book.language ?? 'fr',
            })
          : undefined
      const written = {
        ...(filled.isbn13 && !book.isbn13 ? { isbn13: filled.isbn13 } : {}),
        ...(filled.pageCount && !book.pageCount ? { pageCount: filled.pageCount } : {}),
        ...(filled.publisher && !book.publisher ? { publisher: filled.publisher } : {}),
        ...(filled.synopsis && !book.synopsis ? { synopsis: filled.synopsis } : {}),
        ...(cover ? { publishedCoverUrl: cover } : {}),
        ...(book.genre || book.awaitingDescription ? {} : { awaitingDescription: true }),
      }
      if (Object.keys(written).length === 0) continue
      await doc.ref.update(written)
      completed++
    }
    return { ok: true, transformed: completed }
  },
}
