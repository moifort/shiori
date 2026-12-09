import { describe, expect, test } from 'bun:test'
import { isSignInAllowed, isTestReader } from './password-sign-in'

const testUserEmails = ['shiori.e2e.a@gmail.com', 'shiori.e2e.b@gmail.com']

describe('isSignInAllowed', () => {
  test('lets Apple and Google readers in, whatever their email', () => {
    expect(isSignInAllowed({ provider: 'apple.com', email: 'x@icloud.com', testUserEmails })).toBe(
      true,
    )
    expect(isSignInAllowed({ provider: 'google.com', email: 'x@gmail.com', testUserEmails })).toBe(
      true,
    )
  })

  test('lets a test reader in with a password, the email compared lower case', () => {
    expect(
      isSignInAllowed({ provider: 'password', email: 'Shiori.E2E.B@gmail.com', testUserEmails }),
    ).toBe(true)
  })

  test('refuses a password sign-in for any other email', () => {
    expect(
      isSignInAllowed({ provider: 'password', email: 'someone@gmail.com', testUserEmails }),
    ).toBe(false)
  })

  test('refuses a password sign-in with no email, or when no test reader is set', () => {
    expect(isSignInAllowed({ provider: 'password', email: undefined, testUserEmails })).toBe(false)
    expect(
      isSignInAllowed({
        provider: 'password',
        email: 'shiori.e2e.a@gmail.com',
        testUserEmails: [],
      }),
    ).toBe(false)
  })
})

describe('isTestReader', () => {
  test('knows a test reader by its email, trimmed and lower-cased', () => {
    expect(isTestReader(' Shiori.E2E.A@gmail.com', testUserEmails)).toBe(true)
  })

  test('takes no other reader, nor a sign-in without an email, for one', () => {
    expect(isTestReader('reader@gmail.com', testUserEmails)).toBe(false)
    expect(isTestReader(undefined, testUserEmails)).toBe(false)
  })
})
