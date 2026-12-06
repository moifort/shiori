import { describe, expect, it } from 'bun:test'
import {
  consumed,
  consumedCredit,
  debitFor,
  exhausted,
  FREE_MONTHLY_SCANS,
  freshQuota,
  limitOf,
  monthlyRemaining,
  monthOf,
  noCredit,
  PREMIUM_MONTHLY_SCANS,
  PREMIUM_WELCOME_SCANS,
  renewsOn,
  totalRemaining,
  webLookupFor,
  withPremiumWelcome,
} from '~/domain/quota/business-rules'
import { QuotaMonth } from '~/domain/quota/primitives'
import { Count, UserId } from '~/domain/shared/primitives'

const quotaOf = (scans: number) => ({
  ...freshQuota(UserId('u1'), QuotaMonth('2026-07')),
  scans: Count(scans),
})

const creditOf = (scans: number) => ({ ...noCredit(UserId('u1')), scans: Count(scans) })

const empty = noCredit(UserId('u1'))

describe('the month a scan counts against', () => {
  it('is the calendar month in UTC, so the window never moves with the caller', () => {
    expect(monthOf(new Date('2026-07-21T12:00:00.000Z')) as string).toBe('2026-07')
    expect(monthOf(new Date('2026-01-01T00:00:00.000Z')) as string).toBe('2026-01')
    expect(monthOf(new Date('2026-12-31T23:59:59.000Z')) as string).toBe('2026-12')
  })

  it('renews at midnight UTC on the 1st of the next month', () => {
    expect(renewsOn(QuotaMonth('2026-07'))).toEqual(new Date('2026-08-01T00:00:00.000Z'))
  })

  it('rolls December over into the next year', () => {
    expect(renewsOn(QuotaMonth('2026-12'))).toEqual(new Date('2027-01-01T00:00:00.000Z'))
  })
})

describe('what a plan allows in a month', () => {
  it('allows nothing without Premium: there is no free plan', () => {
    expect(limitOf('free')).toBe(Count(0))
    expect(FREE_MONTHLY_SCANS).toBe(Count(0))
  })

  it('meters a subscriber', () => {
    expect(limitOf('premium')).toBe(PREMIUM_MONTHLY_SCANS)
  })
})

describe('what is left this month', () => {
  it('starts at the full allowance', () => {
    expect(monthlyRemaining('premium', quotaOf(0))).toBe(PREMIUM_MONTHLY_SCANS)
  })

  it('goes down with each scan spent', () => {
    expect(monthlyRemaining('premium', quotaOf(2))).toBe(Count(PREMIUM_MONTHLY_SCANS - 2))
  })

  it('reads as zero rather than as a debt when the limit was lowered under the counter', () => {
    expect(monthlyRemaining('premium', quotaOf(PREMIUM_MONTHLY_SCANS + 10))).toBe(Count(0))
  })

  it('ignores the granted scans, which are not part of the month', () => {
    expect(monthlyRemaining('premium', quotaOf(0))).toBe(PREMIUM_MONTHLY_SCANS)
  })
})

describe('what a new account is granted', () => {
  it('reads as nothing left when the account was never granted any', () => {
    expect(empty.scans).toBe(Count(0))
  })
})

describe('what an account turning Premium is granted', () => {
  const now = new Date('2026-10-02T08:00:00.000Z')

  it('adds the Premium welcome to what the account still holds', () => {
    expect(withPremiumWelcome(creditOf(12), now)).toEqual({
      userId: UserId('u1'),
      scans: Count(12 + PREMIUM_WELCOME_SCANS),
      premiumWelcomedAt: now,
    })
  })

  it('is enough to bring a whole library in, which the monthly ceiling alone is not', () => {
    expect(PREMIUM_WELCOME_SCANS).toBeGreaterThan(PREMIUM_MONTHLY_SCANS)
  })

  it('is nothing for an account that was already welcomed', () => {
    const welcomed = { ...creditOf(3), premiumWelcomedAt: new Date('2026-09-01T00:00:00.000Z') }
    expect(withPremiumWelcome(welcomed, now)).toBeUndefined()
  })
})

describe('everything that can still be scanned', () => {
  it('adds the granted scans to the month', () => {
    expect(totalRemaining('premium', quotaOf(0), creditOf(20))).toBe(
      Count(PREMIUM_MONTHLY_SCANS + 20),
    )
  })

  it('is only the grant once the month is spent', () => {
    expect(totalRemaining('premium', quotaOf(PREMIUM_MONTHLY_SCANS), creditOf(20))).toBe(Count(20))
  })

  it('is only the month for an account holding no grant', () => {
    expect(totalRemaining('premium', quotaOf(0), empty)).toBe(PREMIUM_MONTHLY_SCANS)
  })

  it('is nothing without a subscription, the granted scans waiting for one', () => {
    expect(totalRemaining('free', quotaOf(0), creditOf(200))).toBe(Count(0))
  })
})

describe('which counter the next scan comes out of', () => {
  it('is the month while it still has room, so the one-off grant is not burned', () => {
    expect(debitFor('premium', quotaOf(0), creditOf(20))).toEqual({ on: 'monthly' })
    expect(debitFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS - 1), creditOf(20))).toEqual({
      on: 'monthly',
    })
  })

  it('is the grant once the month is spent', () => {
    expect(debitFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS), creditOf(20))).toEqual({
      on: 'credit',
    })
  })

  it('is nothing when both are empty', () => {
    expect(debitFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS), empty)).toEqual({ on: 'nothing' })
  })
})

describe('whether the allowance is spent', () => {
  it('is not while a scan is left in the month', () => {
    expect(exhausted('premium', quotaOf(PREMIUM_MONTHLY_SCANS - 1), empty)).toBe(false)
  })

  it('is once the counter reaches the limit and nothing was granted', () => {
    expect(exhausted('premium', quotaOf(PREMIUM_MONTHLY_SCANS), empty)).toBe(true)
  })

  it('is not while granted scans are left, however spent the month is', () => {
    expect(exhausted('premium', quotaOf(PREMIUM_MONTHLY_SCANS), creditOf(1))).toBe(false)
  })

  it('is always without Premium, granted scans included: they wait for a subscription', () => {
    expect(exhausted('free', quotaOf(0), empty)).toBe(true)
    expect(exhausted('free', quotaOf(0), creditOf(50))).toBe(true)
  })
})

describe('spending a scan', () => {
  it('adds one to the counter and leaves the rest alone', () => {
    expect(consumed(quotaOf(2))).toEqual({
      userId: UserId('u1'),
      month: QuotaMonth('2026-07'),
      scans: Count(3),
    })
  })

  it('takes one off the granted balance', () => {
    expect(consumedCredit(creditOf(20))).toEqual({ userId: UserId('u1'), scans: Count(19) })
  })

  it('never draws the granted balance below zero', () => {
    expect(consumedCredit(creditOf(0))).toEqual({ userId: UserId('u1'), scans: Count(0) })
  })
})

describe('how a web lookup is served', () => {
  it('refuses an account without Premium, whatever the month', () => {
    expect(webLookupFor('free', quotaOf(0), empty, true)).toBe('refused')
  })

  it('is free, and spends nothing, while the month keeps free searches', () => {
    expect(webLookupFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS), empty, true)).toBe('free')
  })

  it('is metered once searches are paid and the reader has some left', () => {
    expect(webLookupFor('premium', quotaOf(0), empty, false)).toBe('metered')
    expect(webLookupFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS), creditOf(1), false)).toBe(
      'metered',
    )
  })

  it('falls back on the free catalogues rather than refusing, once nothing is left', () => {
    expect(webLookupFor('premium', quotaOf(PREMIUM_MONTHLY_SCANS), empty, false)).toBe(
      'catalogue-only',
    )
  })
})
