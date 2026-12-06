import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Gives each edition awaited from a shelf the genre of the book it was
 *  awaited from.
 *
 *  The wishlist is narrowed to a genre (2026-12-06), and an awaited edition now
 *  keeps its source book's genre when it is first awaited. The ones awaited
 *  before took none: this pass reads it off the book they were awaited from,
 *  the reader's own or a friend's. An edition awaited from a scan names no
 *  book and is left as it is: its release's description, when there is one,
 *  supplies the genre. No paid call. */
export const awaitedSourcesTakeGenre: Migration = {
  version: MigrationVersion(46),
  name: MigrationName('awaited-sources-take-genre'),
  migrate: async ({ db }) => {
    const editions = (await db.collection('awaited-editions').get()).docs.filter((doc) => {
      const source = doc.data().source
      return typeof source?.bookId === 'string' && !source.genre
    })
    const bookIds = [...new Set(editions.map((doc) => doc.data().source.bookId as string))]
    const genres = new Map<string, string>()
    for (const bookId of bookIds) {
      const genre = (await db.collection('books').doc(bookId).get()).data()?.genre
      if (typeof genre === 'string') genres.set(bookId, genre)
    }
    let given = 0
    for (const doc of editions) {
      const genre = genres.get(doc.data().source.bookId)
      if (!genre) continue
      await doc.ref.update({ source: { ...doc.data().source, genre } })
      given++
    }
    return { ok: true, transformed: given }
  },
}
