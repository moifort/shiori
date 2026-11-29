import { afterEach, describe, expect, mock, spyOn, test } from 'bun:test'
import { generateKeyPairSync } from 'node:crypto'

// The real config reads Nitro's runtime config, which only exists in a request.
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
mock.module('~/system/config/index', () => ({
  config: () => ({
    ascIssuerId: 'issuer',
    ascKeyId: 'key',
    ascPrivateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  }),
}))

const { AppStoreConnect } = await import('./index')

afterEach(() => {
  mock.restore()
})

describe('listing the TestFlight testers', () => {
  test('gives up on an App Store Connect that never answers', async () => {
    spyOn(globalThis, 'fetch').mockImplementation(
      ((_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })) as typeof fetch,
    )

    await expect(AppStoreConnect.testerEmails(20)).rejects.toThrow()
  })
})
