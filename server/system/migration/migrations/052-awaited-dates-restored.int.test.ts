import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { Timestamp } from 'firebase-admin/firestore'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { awaitedDatesRestored } = await import(
  '~/system/migration/migrations/052-awaited-dates-restored'
)

let fake = resetFakeFirestore()

const awaited = (id: string, dates: object) =>
  fake.seed('awaited-editions', id, {
    id,
    userId: 'reader',
    format: 'audiobook',
    source: { title: id, language: 'en' },
    ...dates,
  })

describe('052 awaited dates restored', () => {
  beforeEach(() => {
    fake = resetFakeFirestore()
  })

  test('a date stored as a flattened Timestamp is a Timestamp again', async () => {
    awaited('broken', {
      awaitedAt: { _seconds: 1_796_065_721, _nanoseconds: 5_000 },
      notifiedAt: { _seconds: 1_796_100_000, _nanoseconds: 0 },
    })
    awaited('sound', { awaitedAt: new Date('2026-12-06') })

    const outcome = await awaitedDatesRestored.migrate({ db: fakeDb() })

    expect(outcome).toEqual({ ok: true, transformed: 1 })
    const broken = fake.data('awaited-editions', 'broken') as Record<string, unknown>
    // The fake holds a Timestamp written as the Date a converter reads back.
    expect(broken.awaitedAt).toEqual(new Timestamp(1_796_065_721, 5_000).toDate())
    expect(broken.notifiedAt).toEqual(new Timestamp(1_796_100_000, 0).toDate())
    expect(broken.source).toEqual({ title: 'broken', language: 'en' })
    const sound = fake.data('awaited-editions', 'sound') as Record<string, unknown>
    expect(sound.awaitedAt).toEqual(new Date('2026-12-06'))
  })
})
