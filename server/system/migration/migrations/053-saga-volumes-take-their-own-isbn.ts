import { FieldValue } from 'firebase-admin/firestore'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** A saga volume stored with a sibling volume's ISBN, and its own. */
type Correction = {
  seriesId: string
  volume: number
  /** The sibling's ISBN: a record still holding it was never corrected. */
  wrong: string
  isbn13: string
  publishedCoverUrl?: string
  publisher?: string
  /** The page count belongs to another edition and goes. */
  pageCountRemoved?: true
}

const amazonCover = (isbn10: string) =>
  `https://m.media-amazon.com/images/P/${isbn10}.01._SCLZZZZZZZ_.jpg`

/** Kabuto's 2005 edition of Old Boy, which the reader owns (volumes 1 and 5–8
 *  already hold its ISBNs). The records carried the 2020 perfect edition's
 *  ISBN, cover and 416 pages; Kabuto's page count is not known, so it goes. */
const kabuto = (isbn10: string) => ({
  publisher: 'Kabuto',
  publishedCoverUrl: amazonCover(isbn10),
  pageCountRemoved: true as const,
})

/** Found by the nightly audit on 2026-12-06 and 2026-12-08, in one reader's
 *  library of print manga imported long before 2026-12-03. Each right ISBN was
 *  checked at the BnF catalogue on 2026-12-08. */
const CORRECTIONS: readonly Correction[] = [
  {
    seriesId: 'sun-ken-rock--boichi~fr',
    volume: 2,
    wrong: '9782350785127',
    isbn13: '9782350785295',
  },
  {
    seriesId: 'sun-ken-rock--boichi~fr',
    volume: 3,
    wrong: '9782350785127',
    isbn13: '9782350785585',
  },
  {
    seriesId: 'gouttes-de-dieu--tadashi-agi~fr',
    volume: 2,
    wrong: '9782723463409',
    isbn13: '9782723463416',
  },
  {
    seriesId: 'gouttes-de-dieu--tadashi-agi~fr',
    volume: 3,
    wrong: '9782723463409',
    isbn13: '9782723464802',
  },
  {
    seriesId: 'berserk--kentaro-miura~fr',
    volume: 2,
    wrong: '9782344020685',
    isbn13: '9782723448147',
  },
  {
    seriesId: 'berserk--kentaro-miura~fr',
    volume: 3,
    wrong: '9782344020685',
    isbn13: '9782723449021',
  },
  {
    seriesId: 'sommet-des-dieux--jiro-taniguchi~fr',
    volume: 2,
    wrong: '9782505004899',
    isbn13: '9782505007692',
    publishedCoverUrl: amazonCover('2505007691'),
  },
  {
    seriesId: 'old-boy--tsuchiya-garon~fr',
    volume: 2,
    wrong: '9782380601305',
    isbn13: '9782752300485',
    ...kabuto('2752300484'),
  },
  {
    seriesId: 'old-boy--tsuchiya-garon~fr',
    volume: 3,
    wrong: '9782380601305',
    isbn13: '9782752300591',
    ...kabuto('275230059X'),
  },
  {
    seriesId: 'old-boy--tsuchiya-garon~fr',
    volume: 4,
    wrong: '9782380601305',
    isbn13: '9782752300690',
    ...kabuto('2752300697'),
  },
]

const changesOf = ({ isbn13, publishedCoverUrl, publisher, pageCountRemoved }: Correction) => ({
  isbn13,
  ...(publishedCoverUrl ? { publishedCoverUrl } : {}),
  ...(publisher ? { publisher } : {}),
  ...(pageCountRemoved ? { pageCount: FieldValue.delete() } : {}),
})

/** Gives ten saga volumes the ISBN of the volume they are.
 *
 *  An old import stored several volumes of one saga under one volume's ISBN
 *  (Sun Ken Rock, Les Gouttes de Dieu, Berserk, Le Sommet des dieux, Old Boy).
 *  The covers mostly already show the right volume; Old Boy 2–4 carried the
 *  perfect edition's whole record. A book is found by its series, its volume
 *  and the wrong ISBN it still holds, so one a reader corrected since is left
 *  alone. Only the named fields are written, with `update`: the record's dates
 *  are never read back and rewritten. */
export const sagaVolumesTakeTheirOwnIsbn: Migration = {
  version: MigrationVersion(53),
  name: MigrationName('saga-volumes-take-their-own-isbn'),
  migrate: async ({ db }) => {
    const now = new Date()
    let transformed = 0
    for (const correction of CORRECTIONS) {
      const docs = (
        await db.collection('books').where('isbn13', '==', correction.wrong).get()
      ).docs.filter((doc) => {
        const { series } = doc.data()
        return series?.id === correction.seriesId && series?.volume === correction.volume
      })
      for (const doc of docs) {
        await doc.ref.update({ ...changesOf(correction), updatedAt: now })
        transformed++
      }
    }
    return { ok: true, transformed }
  },
}
