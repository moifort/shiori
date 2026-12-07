import { Timestamp } from 'firebase-admin/firestore'
import { MigrationName, MigrationVersion } from '~/system/migration/primitives'
import type { Migration } from '~/system/migration/types'

type Flattened = { _seconds: number; _nanoseconds: number }

const isFlattened = (value: unknown): value is Flattened =>
  typeof value === 'object' &&
  value !== null &&
  Object.keys(value).length === 2 &&
  typeof (value as Flattened)._seconds === 'number' &&
  typeof (value as Flattened)._nanoseconds === 'number'

/** Gives the awaited editions migration 50 saved their dates back.
 *
 *  Migration 50 read the editions without the converter and saved the ones
 *  whose language it corrected: `withoutAbsentFields` took each Timestamp for
 *  a map and stored `{ _seconds, _nanoseconds }`. Every list of a reader who
 *  held one — the wishlist, Actualités, Découvrir — then failed on
 *  `awaitedAt.getTime`: six editions of two readers on 2026-12-07, in
 *  `awaitedAt` and `notifiedAt`. Each such field becomes a Timestamp again. */
export const awaitedDatesRestored: Migration = {
  version: MigrationVersion(52),
  name: MigrationName('awaited-dates-restored'),
  migrate: async ({ db }) => {
    let transformed = 0
    for (const doc of (await db.collection('awaited-editions').get()).docs) {
      const restored = Object.fromEntries(
        Object.entries(doc.data())
          .filter(([, value]) => isFlattened(value))
          .map(([key, value]) => {
            const { _seconds, _nanoseconds } = value as Flattened
            return [key, new Timestamp(_seconds, _nanoseconds)]
          }),
      )
      if (Object.keys(restored).length === 0) continue
      await doc.ref.update(restored)
      transformed += 1
    }
    return { ok: true, transformed }
  },
}
