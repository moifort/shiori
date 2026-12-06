import { languageOfIsbn } from '~/domain/book/business-rules'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

type Source = { title: string; authors?: string[]; language?: string; bookId?: string }
type Awaited = { language: string; source: Source }
type Scanned = {
  result?: { title?: string; authors?: string[]; language?: string; isbn13?: string }
}

const identityOf = (title: string | undefined, authors: readonly string[] | undefined) =>
  `${(title ?? '').trim().toLowerCase()}|${(authors?.[0] ?? '').trim().toLowerCase()}`

/** Gives a book awaited from a scan the language its cover was read in.
 *
 *  Until 2026-12-06 the app presumed a cover read as French or English to be
 *  in its own language, so English books scanned in a shop went to the
 *  wishlist as French ones: untagged, their translation never looked for.
 *  The scan cache still holds what each cover said. A book awaited with no
 *  shelf record, labelled in the language it is awaited in, takes the cover's
 *  language when every cached scan of that title and author agrees on one
 *  other language and no ISBN among them was registered in another. A scan
 *  that said nothing, or scans that disagree, leave the book as it is. No
 *  paid call: two collection reads.
 *
 *  One book never scanned is named by hand, English by the user's word of
 *  2026-12-06: All Tomorrows, which has no French translation. */
const KNOWN: Record<string, string> = { [identityOf('All Tomorrows', ['C. M. Kösemen'])]: 'en' }

export const awaitedScansTakeTheirCoverLanguage: Migration = {
  version: MigrationVersion(51),
  name: MigrationName('awaited-scans-take-their-cover-language'),
  migrate: async ({ db }) => {
    const spoken = new Map<string, Set<string>>(
      Object.entries(KNOWN).map(([key, language]) => [key, new Set([language])]),
    )
    for (const doc of (await db.collection('scan-cache').get()).docs) {
      const { result } = doc.data() as Scanned
      if (!result?.title) continue
      const key = identityOf(result.title, result.authors)
      const languages = spoken.get(key) ?? new Set<string>()
      languages.add(result.language ?? '-')
      const registered = result.isbn13 ? languageOfIsbn(result.isbn13) : undefined
      if (registered) languages.add(registered)
      spoken.set(key, languages)
    }
    let transformed = 0
    for (const doc of (await db.collection('awaited-editions').get()).docs) {
      const { language, source } = doc.data() as Awaited
      if (source.bookId || source.language !== language) continue
      const [cover, ...others] = spoken.get(identityOf(source.title, source.authors)) ?? []
      if (!cover || others.length > 0 || cover === '-' || cover === language) continue
      await doc.ref.update({ source: { ...source, language: cover } })
      transformed += 1
    }
    return { ok: true, transformed }
  },
}
