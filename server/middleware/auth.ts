import { type DecodedIdToken, getAuth } from 'firebase-admin/auth'
import { UserId } from '~/domain/shared/primitives'
// Side-effect import: ensures firebase-admin is initialized before verifyIdToken.
import '~/system/firebase'
import { isSignInAllowed } from '~/system/auth/password-sign-in'
import { config } from '~/system/config'

export default defineEventHandler(async (event) => {
  const path = event.path ?? ''

  // Admin endpoints (separate token, never a Firebase user)
  if (path.startsWith('/admin/')) {
    const auth = getHeader(event, 'authorization')
    const adminToken = config().adminToken
    if (!adminToken || auth !== `Bearer ${adminToken}`)
      throw createError({ statusCode: 401, statusMessage: 'Unauthorized' })
    return
  }

  // Public app configuration: read by the update gate, possibly signed out.
  if (path === '/app-config' || path.startsWith('/app-config?')) return

  // The page an invitation link opens. Public by nature — whoever taps the link
  // is not signed in, and may not have an account at all — and it gives nothing
  // away: the code is already in their URL, and the page neither names the
  // reader who invited them nor spends the invitation.
  if (path.startsWith('/invite/')) return

  // What tells iOS that this host's invitation links open the app. Apple
  // fetches it from its own CDN with no credentials of anybody's, and it says
  // nothing a reader could not read off the App Store listing.
  if (path === '/.well-known/apple-app-site-association') return
  // The same for Android's App Links, which Google's verifier fetches without credentials.
  if (path === '/.well-known/assetlinks.json') return

  // App Store Server Notifications. Apple calls this with no bearer token of
  // ours; its proof of origin is the JWS signature on the payload, which the
  // route verifies against Apple's root certificates before acting on anything.
  if (path.startsWith('/apple/notifications')) return

  // Development object store: the signed URL is the credential, exactly as it is
  // on the real bucket, and the routes behind it only exist in a dev build.
  if (import.meta.dev && path.startsWith('/dev/storage/')) return

  // Everything else (incl. /graphql): require a valid Firebase ID token.
  const auth = getHeader(event, 'authorization')

  // Dev-only: let a browser reach Apollo Sandbox without a Firebase token.
  // import.meta.dev is compile-time, so this block is tree-shaken out of prod builds.
  if (import.meta.dev && !auth) {
    const devUserId = config().devUserId
    if (!devUserId)
      throw createError({
        statusCode: 401,
        statusMessage: 'Dev auth bypass needs NITRO_DEV_USER_ID in .env (a Firebase UID)',
      })
    event.context.userId = UserId(devUserId)
    return
  }

  const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null
  if (!token) throw createError({ statusCode: 401, statusMessage: 'Missing bearer token' })

  let decoded: DecodedIdToken
  try {
    decoded = await getAuth().verifyIdToken(token)
  } catch {
    throw createError({ statusCode: 401, statusMessage: 'Invalid token' })
  }
  // A password sign-in is the iOS end-to-end run's alone: refused for every other email.
  const allowed = isSignInAllowed({
    provider: decoded.firebase.sign_in_provider,
    email: decoded.email,
    testUserEmails: config().testUserEmails,
  })
  if (!allowed) throw createError({ statusCode: 401, statusMessage: 'Sign-in method not allowed' })
  event.context.userId = UserId(decoded.uid)
  // The sign-in's email, when the provider gave one (Apple's may be a relay): what
  // tells a TestFlight tester's account apart.
  if (decoded.email) event.context.userEmail = decoded.email
})

declare module 'h3' {
  interface H3EventContext {
    userId?: ReturnType<typeof UserId>
    userEmail?: string
  }
}
