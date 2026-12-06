import { beforeEach, describe, expect, mock, test } from 'bun:test'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { accountsTakeTheirLanguage } = await import(
  '~/system/migration/migrations/049-accounts-take-their-language'
)

let fake = resetFakeFirestore()

const account = (userId: string, fields: Record<string, unknown> = {}) =>
  fake.seed('users', userId, { userId, firstName: 'Alix', ...fields })

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('an account with no language', () => {
  test('takes the one its latest request spoke, whatever kept it', async () => {
    account('projected')
    fake.seed('discovery-projections', 'projected~book', {
      userId: 'projected',
      language: 'fr',
      builtAt: new Date('2026-11-01'),
      openedAt: new Date('2026-12-05'),
    })
    fake.seed('suggestion-queues', 'projected', {
      userId: 'projected',
      language: 'en',
      generatedAt: new Date('2026-12-01'),
    })
    account('suggested')
    fake.seed('suggestion-queues', 'suggested', {
      userId: 'suggested',
      language: 'en',
      generatedAt: new Date('2026-12-01'),
    })
    account('awaiting')
    fake.seed('awaited-editions', 'awaiting-1', {
      userId: 'awaiting',
      language: 'fr',
      awaitedAt: new Date('2026-10-01'),
    })

    const result = await accountsTakeTheirLanguage.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 3 })
    expect(fake.data('users', 'projected')?.language).toBe('fr')
    expect(fake.data('users', 'suggested')?.language).toBe('en')
    expect(fake.data('users', 'awaiting')?.language).toBe('fr')
    // Nothing else of the profile moved.
    expect(fake.data('users', 'projected')?.firstName).toBe('Alix')
  })

  test('is given French when nothing of its own says one', async () => {
    account('silent')
    // The hourly pass's guess from the library is no request of the reader's.
    fake.seed('discovery-readers', 'silent', { userId: 'silent', language: 'en', sagas: [] })
    account('foreign')
    fake.seed('awaited-editions', 'foreign-1', {
      userId: 'foreign',
      language: 'es',
      awaitedAt: new Date('2026-10-01'),
    })

    const result = await accountsTakeTheirLanguage.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 2 })
    expect(fake.data('users', 'silent')?.language).toBe('fr')
    expect(fake.data('users', 'foreign')?.language).toBe('fr')
  })
})

describe('an account that already holds a language', () => {
  test('keeps it: a launch since the code went live knows better', async () => {
    account('launched', { language: 'en' })
    fake.seed('suggestion-queues', 'launched', {
      userId: 'launched',
      language: 'fr',
      generatedAt: new Date('2026-12-01'),
    })

    const result = await accountsTakeTheirLanguage.migrate({ db: fakeDb() })

    expect(result).toEqual({ ok: true, transformed: 0 })
    expect(fake.data('users', 'launched')?.language).toBe('en')
  })
})
