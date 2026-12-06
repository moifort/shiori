import { releaseIdentityOf } from '~/domain/awaited-edition/business-rules'
import type { AwaitedEdition } from '~/domain/awaited-edition/types'
import { ReleaseUseCase } from '~/domain/release/use-case'
import type { SuggestionQueue } from '~/domain/suggestion/types'
import { translationIdentitiesOf } from '~/domain/suggestion/use-case'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

/** Looks up the translation of every book awaited, and of every suggestion in
 *  its reader's queue, so the wishlist and Découvrir draw them by their title
 *  and cover in the reader's language.
 *
 *  Until 2026-12-06 an edition nobody announced was drawn as its original —
 *  "Guards! Guards!" in a French wishlist — and a suggestion by the title the
 *  model guessed and the original's cover. From then on the lookup is made
 *  when a book is awaited and when the month's selection is chosen; this one
 *  catches up the rest. Only French is looked up, in the BnF: free, no model,
 *  no search billed — about one catalogue call per book, plus the cover
 *  lookups of its printings. A book the catalogue could not be asked for is
 *  left as it was and asked again the next time it is awaited or suggested. */
export const releasesTakeTheirTranslation: Migration = {
  version: MigrationVersion(50),
  name: MigrationName('releases-take-their-translation'),
  migrate: async ({ db }) => {
    const awaited = (await db.collection('awaited-editions').get()).docs.map(
      (doc) => doc.data() as AwaitedEdition,
    )
    const queues = (await db.collection('suggestion-queues').get()).docs.map(
      (doc) => doc.data() as SuggestionQueue,
    )
    const identities = [
      ...awaited.map(releaseIdentityOf),
      ...queues.flatMap((queue) =>
        translationIdentitiesOf(queue.suggestions ?? [], queue.language),
      ),
    ]
    const keys = new Set(identities.map((identity) => identity.key))
    await ReleaseUseCase.translate(
      identities.filter(
        (identity, index) => identities.findIndex((other) => other.key === identity.key) === index,
      ),
    )
    return { ok: true, transformed: keys.size }
  },
}
