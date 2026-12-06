import { SUPPORTED_LANGUAGES } from '~/domain/shared/language'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

type Evidence = { language: string; at: number }

const millisOf = (value: unknown): number => {
  if (value && typeof (value as { toDate?: unknown }).toDate === 'function')
    return (value as { toDate: () => Date }).toDate().getTime()
  return value instanceof Date ? value.getTime() : 0
}

/** Gives each account the language its app is shown in.
 *
 *  The language lived on every request (`Accept-Language`) until 2026-12-06
 *  and is now a field of the profile, which the scheduled passes read too.
 *  Only what a request of the reader's own said is taken, the latest first:
 *  the language their Découvrir projections were worked out in, the one their
 *  month's discoveries were chosen in, the one an edition was awaited in. The
 *  language the hourly pass keeps on `discovery-readers` is left out: for a
 *  reader who never opened Découvrir it was guessed from their library.
 *
 *  An account none of these speak of is given French (the user's decision of
 *  2026-12-06: one account in production, which never opened Découvrir). A
 *  profile that already holds a language is left alone, so the migration can
 *  run after the code is live. No paid call. */
export const accountsTakeTheirLanguage: Migration = {
  version: MigrationVersion(49),
  name: MigrationName('accounts-take-their-language'),
  migrate: async ({ db }) => {
    const [users, projections, queues, awaited] = await Promise.all([
      db.collection('users').get(),
      db.collection('discovery-projections').get(),
      db.collection('suggestion-queues').get(),
      db.collection('awaited-editions').get(),
    ])
    const evidence = new Map<string, Evidence[]>()
    const say = (userId: unknown, language: unknown, at: unknown) => {
      if (typeof userId !== 'string' || typeof language !== 'string') return
      if (!(SUPPORTED_LANGUAGES as readonly string[]).includes(language)) return
      evidence.set(userId, [...(evidence.get(userId) ?? []), { language, at: millisOf(at) }])
    }
    for (const doc of projections.docs) {
      const { userId, language, openedAt, builtAt } = doc.data()
      say(userId, language, openedAt ?? builtAt)
    }
    for (const doc of queues.docs) {
      const { userId, language, generatedAt } = doc.data()
      say(userId, language, generatedAt)
    }
    for (const doc of awaited.docs) {
      const { userId, language, awaitedAt } = doc.data()
      say(userId, language, awaitedAt)
    }
    let told = 0
    for (const doc of users.docs) {
      if (doc.data().language) continue
      const [latest] = (evidence.get(doc.ref.id) ?? []).sort((left, right) => right.at - left.at)
      await doc.ref.update({ language: latest?.language ?? 'fr' })
      told++
    }
    return { ok: true, transformed: told }
  },
}
