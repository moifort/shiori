import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { H3Event } from 'h3'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { languageOfReader } = await import('~/domain/shared/graphql/reader-language')

const reader = 'reader' as UserId
const speaking = (header?: string) =>
  ({
    userId: reader,
    event: { node: { req: { headers: header ? { 'accept-language': header } : {} } } },
  }) as unknown as { userId: UserId; event: H3Event }

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  startFakeRequest()
})

describe('the language a request is answered in', () => {
  test('is the account’s, whatever the request’s header says', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Alix', language: 'fr' })

    expect(await languageOfReader(speaking('en-US'))).toBe('fr')
  })

  test('is the header’s while the account holds none, and English with neither', async () => {
    expect(await languageOfReader(speaking('fr-CH,fr;q=0.9'))).toBe('fr')
    fake.seed('users', reader, { userId: reader, firstName: 'Alix' })
    startFakeRequest()
    expect(await languageOfReader(speaking('fr-FR'))).toBe('fr')
    startFakeRequest()
    expect(await languageOfReader(speaking())).toBe('en')
  })

  test('costs one read of the profile a request, however many resolvers ask', async () => {
    fake.seed('users', reader, { userId: reader, firstName: 'Alix', language: 'fr' })
    const before = { docs: fake.docReads, queries: fake.queryReads }

    await Promise.all([
      languageOfReader(speaking('en')),
      languageOfReader(speaking('en')),
      languageOfReader(speaking('en')),
    ])
    await languageOfReader(speaking('en'))

    expect(fake.docReads - before.docs).toBe(1)
    expect(fake.queryReads - before.queries).toBe(0)
  })
})
