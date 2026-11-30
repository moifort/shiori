import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import type { AppleNotification, AppleTransaction } from '~/system/apple/types'
import type { PlaySubscription } from '~/system/google-play/types'
import { fakeDb, resetFakeFirestore, startFakeRequest } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

// Apple's verification is a signature check against real certificates; the domain
// is tested against what it decodes to, not against Apple's cryptography.
let verifiedTransaction: AppleTransaction | 'invalid-signature' = 'invalid-signature'
let verifiedNotification: AppleNotification | 'invalid-signature' = 'invalid-signature'

mock.module('~/system/apple', () => ({
  Apple: {
    verifyTransaction: async () => verifiedTransaction,
    verifyNotification: async () => verifiedNotification,
  },
}))

// Google's answer for a purchase token, as the Play Developer API would give it.
let verifiedPlay: PlaySubscription | 'invalid-token' = 'invalid-token'
let acknowledged: string[] = []

mock.module('~/system/google-play', () => ({
  GooglePlay: {
    verifySubscription: async () => verifiedPlay,
    acknowledge: async (subscription: PlaySubscription) => {
      acknowledged.push(subscription.purchaseToken)
    },
  },
}))

// The app's TestFlight testers as App Store Connect lists them; 'down' makes the call fail.
let testerEmails: string[] | undefined | 'down' = []
let testerCalls = 0
// Holds App Store Connect's answer until released, to catch checks running at once.
let testerAnswerGate: Promise<void> | undefined
mock.module('~/system/appstore-connect', () => ({
  AppStoreConnect: {
    testerEmails: async () => {
      testerCalls += 1
      await testerAnswerGate
      if (testerEmails === 'down') throw new Error('App Store Connect answered 500')
      return testerEmails
    },
  },
}))

// `config()` reads Nitro's runtime config, which only exists inside a request.
let compedUserIds: string[] = []
let compedEmails: string[] = []
let testEmails: string[] = []
mock.module('~/system/config/index', () => ({
  config: () => ({
    premiumUserIds: compedUserIds,
    premiumUserEmails: compedEmails,
    testUserEmails: testEmails,
  }),
}))

// Firebase Auth answers which accounts the test emails belong to.
let accountsByEmail: Record<string, string> = {}
mock.module('~/system/identity', () => ({
  deleteAuthUser: async () => undefined,
  uidsOfEmails: async (emails: readonly string[]) =>
    emails.flatMap((email) => (accountsByEmail[email] ? [accountsByEmail[email]] : [])),
}))

const { EntitlementUseCase } = await import('~/domain/entitlement/use-case')
const { EntitlementQuery } = await import('~/domain/entitlement/query')
const { QuotaQuery } = await import('~/domain/quota/query')
const { PREMIUM_WELCOME_SCANS } = await import('~/domain/quota/business-rules')
// Welcome scans handed before 2026-11-28, still held.
const HELD = 50

const user = (id: string) => id as UserId

// The token the purchase must carry to name this account, derived the same way
// the app is told to derive it.
const tokenOf = (id: string) => EntitlementQuery.tokenFor(user(id)) as string

const aTransaction = (overrides: Partial<AppleTransaction> = {}): AppleTransaction => ({
  productId: 'com.polyforms.vinarium.app.premium.yearly',
  originalTransactionId: '2000000900000001',
  appAccountToken: tokenOf('u1'),
  expiresAt: new Date('2099-01-01T00:00:00.000Z'),
  ...overrides,
})

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
  verifiedTransaction = 'invalid-signature'
  verifiedNotification = 'invalid-signature'
  compedUserIds = []
  compedEmails = []
  testEmails = []
  accountsByEmail = {}
  verifiedPlay = 'invalid-token'
  acknowledged = []
  testerEmails = []
  testerCalls = 0
  testerAnswerGate = undefined
  EntitlementUseCase.forgetTesterList()
})

describe('syncing a purchase the app hands over', () => {
  test('records the entitlement and turns the account premium', async () => {
    verifiedTransaction = aTransaction()

    const result = await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(result).toMatchObject({
      userId: 'u1',
      productId: 'com.polyforms.vinarium.app.premium.yearly',
      originalTransactionId: '2000000900000001',
    })
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })

  test('refuses a transaction Apple did not sign', async () => {
    verifiedTransaction = 'invalid-signature'

    expect(await EntitlementUseCase.sync(user('u1'), 'forged')).toBe('invalid-transaction')
    expect(fake.snapshot('entitlements').size).toBe(0)
  })

  test('refuses a purchase that names another account', async () => {
    verifiedTransaction = aTransaction({ appAccountToken: tokenOf('someone-else') })

    expect(await EntitlementUseCase.sync(user('u1'), 'signed-jws')).toBe('transaction-not-yours')
    expect(fake.snapshot('entitlements').size).toBe(0)
  })

  test('refuses a purchase that grants no time', async () => {
    verifiedTransaction = aTransaction({ expiresAt: undefined })

    expect(await EntitlementUseCase.sync(user('u1'), 'signed-jws')).toBe('invalid-transaction')
  })

  test('overwrites in place on a renewal rather than storing a second entitlement', async () => {
    verifiedTransaction = aTransaction({ expiresAt: new Date('2027-01-01T00:00:00.000Z') })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    verifiedTransaction = aTransaction({ expiresAt: new Date('2028-01-01T00:00:00.000Z') })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(fake.snapshot('entitlements').size).toBe(1)
    expect((await EntitlementQuery.of(user('u1')))?.expiresAt).toEqual(
      new Date('2028-01-01T00:00:00.000Z'),
    )
  })

  test('keeps when the chain began, the same on every renewal', async () => {
    const startedAt = new Date('2026-10-02T09:00:00.000Z')
    verifiedTransaction = aTransaction({ startedAt })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect((await EntitlementQuery.of(user('u1')))?.startedAt).toEqual(startedAt)
  })
})

describe('the scans handed to an account turning Premium', () => {
  const creditOf = async (id: string) => (await QuotaQuery.creditOf(user(id))).scans as number

  test('lands on top of what the account still held from its welcome', async () => {
    fake.seed('ai-credits', 'u1', { userId: user('u1'), scans: HELD })
    verifiedTransaction = aTransaction()

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(HELD + PREMIUM_WELCOME_SCANS)
  })

  test('is handed once, however many launches sync the subscription again', async () => {
    verifiedTransaction = aTransaction()

    await Promise.all([
      EntitlementUseCase.sync(user('u1'), 'signed-jws'),
      EntitlementUseCase.sync(user('u1'), 'signed-jws'),
    ])
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('is not handed again on a renewal, nor on subscribing again after a lapse', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    verifiedNotification = {
      type: 'EXPIRED',
      transaction: aTransaction({ expiresAt: new Date('2026-01-01T00:00:00.000Z') }),
    }
    await EntitlementUseCase.applyNotification('signed-payload')

    verifiedTransaction = aTransaction({ expiresAt: new Date('2100-01-01T00:00:00.000Z') })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('is not handed for a Sandbox purchase, which still turns the account Premium', async () => {
    fake.seed('ai-credits', 'u1', { userId: user('u1'), scans: HELD })
    verifiedTransaction = aTransaction({ sandbox: true })

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await creditOf('u1')).toBe(HELD)
  })

  test('is not handed for a subscription that has already run out', async () => {
    verifiedTransaction = aTransaction({ expiresAt: new Date('2026-01-01T00:00:00.000Z') })

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(0)
  })

  test('is handed to a subscriber recorded before it existed, on their next sync', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    await fakeDb().collection('ai-credits').doc('u1').delete()

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('is not handed for a free trial, which has paid nothing', async () => {
    verifiedTransaction = aTransaction({ freeTrial: true })

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await creditOf('u1')).toBe(0)
  })

  test('is handed once the trial turns into a first paid period, and never again', async () => {
    verifiedTransaction = aTransaction({ freeTrial: true })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    verifiedNotification = { type: 'DID_RENEW', transaction: aTransaction() }
    await EntitlementUseCase.applyNotification('signed-payload')
    expect(await creditOf('u1')).toBe(PREMIUM_WELCOME_SCANS)

    verifiedNotification = {
      type: 'DID_RENEW',
      transaction: aTransaction({ expiresAt: new Date('2100-01-01T00:00:00.000Z') }),
    }
    await EntitlementUseCase.applyNotification('signed-payload')
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    expect(await creditOf('u1')).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('is not handed for a trial cancelled before it was ever paid', async () => {
    verifiedTransaction = aTransaction({ freeTrial: true })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    verifiedNotification = {
      type: 'EXPIRED',
      transaction: aTransaction({
        freeTrial: true,
        expiresAt: new Date('2026-01-01T00:00:00.000Z'),
      }),
    }
    await EntitlementUseCase.applyNotification('signed-payload')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
    expect(await creditOf('u1')).toBe(0)
  })

  test('is not handed for a refunded purchase', async () => {
    verifiedTransaction = aTransaction({ revokedAt: new Date('2026-07-21T00:00:00.000Z') })

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(0)
  })

  test('remembers the trial on the entitlement, and forgets it once paid', async () => {
    verifiedTransaction = aTransaction({ freeTrial: true })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    expect((await EntitlementQuery.of(user('u1')))?.freeTrial).toBe(true)

    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    expect((await EntitlementQuery.of(user('u1')))?.freeTrial).toBeUndefined()
  })

  test('is not handed for a purchase refused as another account s', async () => {
    verifiedTransaction = aTransaction({ appAccountToken: tokenOf('someone-else') })

    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    expect(await creditOf('u1')).toBe(0)
  })
})

describe('applying what Apple pushed to the webhook', () => {
  test('renews the entitlement of the account the token names', async () => {
    verifiedTransaction = aTransaction({ expiresAt: new Date('2027-01-01T00:00:00.000Z') })
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    verifiedNotification = {
      type: 'DID_RENEW',
      transaction: aTransaction({ expiresAt: new Date('2028-01-01T00:00:00.000Z') }),
    }

    expect(await EntitlementUseCase.applyNotification('signed-payload')).toBe('applied')
    expect((await EntitlementQuery.of(user('u1')))?.expiresAt).toEqual(
      new Date('2028-01-01T00:00:00.000Z'),
    )
  })

  test('ends Premium on a refund, whatever the expiry still says', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')

    verifiedNotification = {
      type: 'REFUND',
      transaction: aTransaction({ revokedAt: new Date('2026-07-21T00:00:00.000Z') }),
    }
    await EntitlementUseCase.applyNotification('signed-payload')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
  })

  test('acknowledges and drops a notification for an account we never recorded', async () => {
    verifiedNotification = { type: 'DID_RENEW', transaction: aTransaction() }

    expect(await EntitlementUseCase.applyNotification('signed-payload')).toBe('ignored')
    expect(fake.snapshot('entitlements').size).toBe(0)
  })

  test('refuses a notification Apple did not sign', async () => {
    verifiedNotification = 'invalid-signature'

    expect(await EntitlementUseCase.applyNotification('forged')).toBe('invalid-notification')
  })
})

describe('listing who subscribes', () => {
  test('holds the active entitlements and the comped accounts, and no one else', async () => {
    compedUserIds = ['maker']
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    verifiedTransaction = aTransaction({
      appAccountToken: tokenOf('u2'),
      originalTransactionId: '2000000900000002',
      expiresAt: new Date('2026-01-01T00:00:00.000Z'),
    })
    await EntitlementUseCase.sync(user('u2'), 'signed-jws')

    expect(await EntitlementQuery.subscribers()).toEqual(new Set([user('maker'), user('u1')]))
    expect(await EntitlementQuery.subscribersAmong([user('u2'), user('u1')])).toEqual([user('u1')])
  })
})

describe('reading the plan', () => {
  test('is free for an account that never bought anything', async () => {
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
  })

  test('is premium for a comped account, which never bought anything', async () => {
    compedUserIds = ['u1']

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await EntitlementQuery.planOf(user('u2'))).toBe('free')
  })

  test('costs one query, however many times it is asked in a request', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    startFakeRequest()

    const docsBefore = fake.docReads
    const queriesBefore = fake.queryReads
    await EntitlementQuery.planOf(user('u1'))
    await EntitlementQuery.planOf(user('u1'))

    expect(fake.docReads - docsBefore).toBe(0)
    expect(fake.queryReads - queriesBefore).toBe(1)
  })
})

const aPlayPurchase = (overrides: Partial<PlaySubscription> = {}): PlaySubscription => ({
  productId: 'com.polyforms.shiori.app.premium.yearly',
  purchaseToken: 'play-token-1',
  accountToken: tokenOf('u1'),
  expiresAt: new Date('2099-01-01T00:00:00.000Z'),
  signedAt: new Date('2026-11-01T00:00:00.000Z'),
  needsAcknowledgement: true,
  ...overrides,
})

describe('syncing a Google Play purchase the Android app hands over', () => {
  test('records the entitlement as Google Play’s and turns the account premium', async () => {
    verifiedPlay = aPlayPurchase()

    const result = await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect(result).toMatchObject({
      userId: 'u1',
      productId: 'com.polyforms.shiori.app.premium.yearly',
      originalTransactionId: 'play-token-1',
      store: 'google-play',
    })
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })

  test('acknowledges a purchase Google still waits on, and only that one', async () => {
    verifiedPlay = aPlayPurchase()
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')
    verifiedPlay = aPlayPurchase({ needsAcknowledgement: false })
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect(acknowledged).toEqual(['play-token-1'])
  })

  test('refuses a token Google does not know', async () => {
    expect(await EntitlementUseCase.syncPlay(user('u1'), 'made-up')).toBe('invalid-transaction')
    expect(fake.snapshot('entitlements').size).toBe(0)
  })

  test('refuses a purchase that names another account', async () => {
    verifiedPlay = aPlayPurchase({ accountToken: tokenOf('someone-else') })

    expect(await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')).toBe(
      'transaction-not-yours',
    )
    expect(fake.snapshot('entitlements').size).toBe(0)
    expect(acknowledged).toEqual([])
  })

  test('refuses a purchase made without an account', async () => {
    verifiedPlay = aPlayPurchase({ accountToken: undefined })

    expect(await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')).toBe(
      'invalid-transaction',
    )
  })

  test('hands the Premium welcome scans, as an App Store purchase does', async () => {
    verifiedPlay = aPlayPurchase()

    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect((await QuotaQuery.creditOf(user('u1'))).scans as number).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('hands no Premium welcome scans during a free trial', async () => {
    verifiedPlay = aPlayPurchase({ freeTrial: true })

    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect((await QuotaQuery.creditOf(user('u1'))).scans as number).toBe(0)
  })

  test('hands them once the trial is paid for', async () => {
    verifiedPlay = aPlayPurchase({ freeTrial: true })
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')
    verifiedPlay = aPlayPurchase()
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect((await QuotaQuery.creditOf(user('u1'))).scans as number).toBe(PREMIUM_WELCOME_SCANS)
  })

  test('reads a refunded purchase as free', async () => {
    verifiedPlay = aPlayPurchase({ revokedAt: new Date('2026-11-01T00:00:00.000Z') })

    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
  })
})

describe('a transaction handed over again', () => {
  const at = (iso: string) => new Date(iso)

  test('an older one replayed after a refund leaves the refund standing', async () => {
    verifiedTransaction = aTransaction({ signedAt: at('2026-11-01T00:00:00Z') })
    await EntitlementUseCase.sync(user('u1'), 'jws-before-refund')
    verifiedNotification = {
      type: 'REFUND',
      transaction: aTransaction({
        revokedAt: at('2026-11-10T00:00:00Z'),
        signedAt: at('2026-11-10T00:00:00Z'),
      }),
    }
    await EntitlementUseCase.applyNotification('refund')

    verifiedTransaction = aTransaction({ signedAt: at('2026-11-01T00:00:00Z') })
    await EntitlementUseCase.sync(user('u1'), 'jws-before-refund')

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
    expect((await EntitlementQuery.of(user('u1')))?.revokedAt).toEqual(at('2026-11-10T00:00:00Z'))
  })

  test('a notification delivered late does not move the expiry back', async () => {
    verifiedTransaction = aTransaction({
      expiresAt: at('2027-11-01T00:00:00Z'),
      signedAt: at('2026-11-01T00:00:00Z'),
    })
    await EntitlementUseCase.sync(user('u1'), 'renewed')
    verifiedNotification = {
      type: 'DID_RENEW',
      transaction: aTransaction({
        expiresAt: at('2026-11-02T00:00:00Z'),
        signedAt: at('2025-11-01T00:00:00Z'),
      }),
    }

    expect(await EntitlementUseCase.applyNotification('late')).toBe('applied')
    startFakeRequest()
    expect((await EntitlementQuery.of(user('u1')))?.expiresAt).toEqual(at('2027-11-01T00:00:00Z'))
  })

  test('a refund reversed by a later signed transaction is Premium again', async () => {
    verifiedTransaction = aTransaction({
      revokedAt: at('2026-11-10T00:00:00Z'),
      signedAt: at('2026-11-10T00:00:00Z'),
    })
    await EntitlementUseCase.sync(user('u1'), 'refunded')
    verifiedTransaction = aTransaction({ signedAt: at('2026-11-12T00:00:00Z') })
    await EntitlementUseCase.sync(user('u1'), 'reversed')

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })
})

describe('one entitlement per store', () => {
  const at = (iso: string) => new Date(iso)

  test('an App Store subscription lapsing leaves a running Play one Premium', async () => {
    verifiedPlay = aPlayPurchase()
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')
    verifiedTransaction = aTransaction({
      expiresAt: at('2026-01-01T00:00:00Z'),
      signedAt: at('2026-01-01T00:00:00Z'),
    })
    await EntitlementUseCase.sync(user('u1'), 'expired-apple')

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect((await EntitlementQuery.of(user('u1')))?.store).toBe('google-play')
    expect(await EntitlementQuery.subscribers()).toEqual(new Set([user('u1')]))
  })

  test('a Play entitlement recorded under the account s id moves to its own', async () => {
    fake.seed('entitlements', 'u1', {
      userId: 'u1',
      productId: 'com.polyforms.shiori.app.premium.yearly',
      originalTransactionId: 'play-token-1',
      appAccountToken: tokenOf('u1'),
      expiresAt: at('2099-01-01T00:00:00Z'),
      updatedAt: at('2026-11-01T00:00:00Z'),
      store: 'google-play',
    })
    verifiedTransaction = aTransaction({ signedAt: at('2026-11-20T00:00:00Z') })
    await EntitlementUseCase.sync(user('u1'), 'apple')

    startFakeRequest()
    const stores = (await EntitlementQuery.allOf(user('u1'))).map((one) => one.store ?? 'app-store')
    expect(stores.sort()).toEqual(['app-store', 'google-play'])
  })

  test('account deletion forgets every store s entitlement', async () => {
    verifiedPlay = aPlayPurchase()
    await EntitlementUseCase.syncPlay(user('u1'), 'play-token-1')
    verifiedTransaction = aTransaction({ signedAt: at('2026-11-20T00:00:00Z') })
    await EntitlementUseCase.sync(user('u1'), 'apple')
    const { EntitlementCommand } = await import('~/domain/entitlement/command')

    await EntitlementCommand.deleteForUser(user('u1'))

    startFakeRequest()
    expect(await EntitlementQuery.allOf(user('u1'))).toEqual([])
  })
})

describe('a TestFlight tester signing in', () => {
  const now = new Date('2026-11-28T10:15:00.000Z')
  const later = (hours: number) => new Date(now.getTime() + hours * 60 * 60 * 1000)

  test('is Premium from the first request, whatever the email’s case', async () => {
    testerEmails = ['Reader@Example.com']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', now)

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await EntitlementQuery.subscribers()).toEqual(new Set([user('u1')]))
  })

  test('leaves an account that is no tester on the wall, and asks once a day', async () => {
    testerEmails = ['someone@example.com']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', later(1))

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
    expect(testerCalls).toBe(1)
  })

  test('loses Premium within a day of leaving TestFlight', async () => {
    testerEmails = ['reader@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', now)
    testerEmails = []

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', later(25))

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
  })

  test('keeps the day it became a tester across checks', async () => {
    testerEmails = ['reader@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', later(25))

    expect((await EntitlementQuery.grantOf(user('u1')))?.grantedAt).toEqual(now)
  })

  test('grants an email of the comp list or of the test accounts without asking Apple', async () => {
    compedEmails = ['friend@example.com']
    testEmails = ['shiori.e2e.a@gmail.com']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'Friend@Example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u2'), 'shiori.e2e.a@gmail.com', now)

    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await EntitlementQuery.planOf(user('u2'))).toBe('premium')
    expect(testerCalls).toBe(0)
  })

  test('grants an email added to its list at once, even checked negative an hour before', async () => {
    testerEmails = []
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', now)
    compedEmails = ['friend@example.com']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', later(1))

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })

  test('writes nothing more for a comped email already granted', async () => {
    compedEmails = ['friend@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', now)

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', later(1))

    startFakeRequest()
    expect((await EntitlementQuery.grantOf(user('u1')))?.checkedAt).toEqual(now)
  })

  test('keeps the test accounts Premium in the app but out of every paid pass', async () => {
    testEmails = ['shiori.e2e.b@gmail.com']
    accountsByEmail = { 'shiori.e2e.b@gmail.com': 'u2' }
    compedEmails = ['friend@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u2'), 'shiori.e2e.b@gmail.com', now)

    expect(await EntitlementQuery.planOf(user('u2'))).toBe('premium')
    expect(await EntitlementQuery.subscribers()).toEqual(new Set([user('u1')]))
    expect(await EntitlementQuery.subscribersAmong([user('u1'), user('u2')])).toEqual([user('u1')])
  })

  test('takes the grant back within a day of the email leaving its list', async () => {
    compedEmails = ['friend@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', now)
    compedEmails = []

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'friend@example.com', later(25))

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('free')
  })

  test('asks nothing for a subscriber or a comped account', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    compedUserIds = ['u2']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u2'), 'b@example.com', now)

    expect(testerCalls).toBe(0)
    expect(fake.snapshot('premium-grants').size).toBe(0)
  })

  test('asks nothing without an email, nor without the App Store Connect key', async () => {
    await EntitlementUseCase.checkTestFlightTester(user('u1'), undefined, now)
    testerEmails = undefined
    await EntitlementUseCase.checkTestFlightTester(user('u2'), 'b@example.com', now)

    expect(fake.snapshot('premium-grants').size).toBe(0)
  })

  test('keeps the last answer when App Store Connect fails', async () => {
    testerEmails = ['reader@example.com']
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', now)
    testerEmails = 'down'

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'reader@example.com', later(25))

    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })

  test('asks App Store Connect once while it is down, not once per request', async () => {
    testerEmails = 'down'

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u2'), 'b@example.com', now)
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', later(0.1))

    expect(testerCalls).toBe(1)
    expect(fake.snapshot('premium-grants').size).toBe(0)
  })

  test('shares one listing between checks running at once', async () => {
    testerEmails = ['a@example.com']
    let release = () => {}
    testerAnswerGate = new Promise((resolve) => {
      release = resolve
    })

    const checks = Promise.all([
      EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now),
      EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now),
      EntitlementUseCase.checkTestFlightTester(user('u2'), 'b@example.com', now),
    ])
    release()
    await checks

    expect(testerCalls).toBe(1)
    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
    expect(await EntitlementQuery.planOf(user('u2'))).toBe('free')
  })

  test('asks App Store Connect again once the listing has aged', async () => {
    testerEmails = 'down'
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now)
    testerEmails = ['a@example.com']

    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', later(0.25))

    expect(testerCalls).toBe(2)
    startFakeRequest()
    expect(await EntitlementQuery.planOf(user('u1'))).toBe('premium')
  })

  test('costs a subscriber’s request nothing beyond its entitlements query', async () => {
    verifiedTransaction = aTransaction()
    await EntitlementUseCase.sync(user('u1'), 'signed-jws')
    startFakeRequest()

    const docsBefore = fake.docReads
    const queriesBefore = fake.queryReads
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now)
    await EntitlementQuery.planOf(user('u1'))

    expect(fake.docReads - docsBefore).toBe(0)
    expect(fake.queryReads - queriesBefore).toBe(1)
  })

  test('costs an account without a subscription one grant read a request, the check included', async () => {
    testerEmails = []
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', now)
    startFakeRequest()

    const docsBefore = fake.docReads
    const queriesBefore = fake.queryReads
    await EntitlementUseCase.checkTestFlightTester(user('u1'), 'a@example.com', later(1))
    await EntitlementQuery.planOf(user('u1'))
    await EntitlementQuery.planOf(user('u1'))

    expect(fake.docReads - docsBefore).toBe(1)
    expect(fake.queryReads - queriesBefore).toBe(1)
  })
})
