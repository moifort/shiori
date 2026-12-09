// Whether a Firebase sign-in may reach the API. Shiori's readers sign in with Apple or
// Google; the email/password provider exists only so the iOS end-to-end run on the Mac's
// simulator can sign the test readers in (Apple's sheet cannot be driven by a test). A
// password token is accepted for those emails alone: anyone can create a password account
// on the Firebase project once the provider is on, and such an account must get nowhere.
export const isSignInAllowed = ({
  provider,
  email,
  testUserEmails,
}: {
  provider: string | undefined
  email: string | undefined
  testUserEmails: string[]
}): boolean => {
  if (provider !== 'password') return true
  return isTestReader(email, testUserEmails)
}

/** Whether this sign-in email is one of the end-to-end runs' test readers
 *  (`NITRO_TEST_USER_EMAILS`), compared trimmed and lower-cased. */
export const isTestReader = (email: string | undefined, testUserEmails: string[]): boolean =>
  email !== undefined && testUserEmails.includes(email.trim().toLowerCase())
