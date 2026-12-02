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
  if (!email) return false
  return testUserEmails.includes(email.trim().toLowerCase())
}
