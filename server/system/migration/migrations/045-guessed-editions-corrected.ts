import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** A book migration 041 gave the wrong edition, and the edition it is. */
type Correction = {
  title: string
  author: string
  /** The ISBN 041 guessed: a record still holding it was never corrected. */
  guessed: string
  isbn13: string
  publisher: string
  publishedCoverUrl: string
}

/** Checked by hand on 2026-12-03 against the reader's photo of the book. */
const CORRECTIONS: readonly Correction[] = [
  {
    // Monsieur Toussaint Louverture's two-volume edition of May 2026, volume
    // one: black, red and silver, the wolf's jaws. No free catalogue lists it
    // yet; the BnF's most recent printing is Milady's of 2008. Another scan of
    // the same book had this ISBN from the grounded step.
    title: "L'Heure du loup",
    author: 'Robert McCammon',
    guessed: '9782811200169',
    isbn13: '9782381962405',
    publisher: 'Monsieur Toussaint Louverture',
    publishedCoverUrl: 'https://m.media-amazon.com/images/P/2381962409.01._SCLZZZZZZZ_.jpg',
  },
]

/** Gives back their own edition to the books migration 041 dressed in another's.
 *
 *  041 asked the free catalogues for the ISBN a scan had left out, and took the
 *  edition they list as the book's. Of the three scanned books it filled, one
 *  is a reissue no catalogue lists yet, and took the older edition's cover
 *  (2026-12-03, « L'Heure du loup »). The lookup is now strict and refuses an
 *  edition from another house than the scan read; this pass corrects the
 *  record already written.
 *
 *  Touches only a record that still holds the guessed ISBN and no cover its
 *  reader picked, and writes its ISBN, publisher and published cover. */
export const guessedEditionsCorrected: Migration = {
  version: MigrationVersion(45),
  name: MigrationName('guessed-editions-corrected'),
  migrate: async ({ db }) => {
    let corrected = 0
    for (const correction of CORRECTIONS) {
      const docs = (
        await db.collection('books').where('isbn13', '==', correction.guessed).get()
      ).docs.filter((doc) => {
        const book = doc.data()
        return (
          book.title === correction.title &&
          Array.isArray(book.authors) &&
          book.authors.includes(correction.author) &&
          !book.chosenCover
        )
      })
      for (const doc of docs) {
        await doc.ref.update({
          isbn13: correction.isbn13,
          publisher: correction.publisher,
          publishedCoverUrl: correction.publishedCoverUrl,
        })
        corrected++
      }
    }
    return { ok: true, transformed: corrected }
  },
}
