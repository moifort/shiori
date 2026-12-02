/**
 * Gives the iOS end-to-end run its way in: a password on the permanent test reader B
 * (`shiori.e2e.b@gmail.com`), and the passwords of B and of the iOS reader written to
 * `~/Code/.shiori-e2e.env` (mode 600), which `ios/e2e/run.sh` compiles into the e2e build.
 *
 * B keeps its Google sign-in and its uid: the password is one more way into the same account,
 * so the iOS run sees B's friends, library and Premium exactly as the Android run does. The iOS
 * reader (`shiori.e2e.a+ios@gmail.com`) is iOS's own throwaway, password only, thrown away every
 * night and signed up again by the run; Android's A is never touched (sharing it let the iOS
 * reset delete it under the running Android suite on 2026-12-02).
 *
 * Needs the Email/Password provider on (infra/auth.tf) and a server that refuses a password
 * sign-in outside TEST_USER_EMAILS (server/system/auth/password-sign-in.ts), both deployed.
 * Runs from the Mac with the gcloud application default credentials
 * (`gcloud auth application-default login`). Existing passwords in the env file are kept, so
 * running it again only re-applies them; `--rotate` draws new ones.
 *
 * Usage: bun ios/e2e/set-test-passwords.ts [--rotate]
 */

import { randomBytes } from 'node:crypto'
import { chmod, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

process.env.GOOGLE_CLOUD_PROJECT ??= 'shiori-polyforms'
// Looking a reader up by email goes through Identity Toolkit, which refuses user
// credentials that name no project to bill.
process.env.GOOGLE_CLOUD_QUOTA_PROJECT ??= 'shiori-polyforms'

const IOS = 'shiori.e2e.a+ios@gmail.com'
const B = 'shiori.e2e.b@gmail.com'
const envFile = process.env.SHIORI_E2E_ENV ?? join(homedir(), 'Code/.shiori-e2e.env')
const rotate = process.argv.includes('--rotate')

const existing = await readFile(envFile, 'utf8').catch(() => '')
const read = (key: string) => existing.match(new RegExp(`^${key}='([^']*)'$`, 'm'))?.[1]
const draw = () => randomBytes(24).toString('base64url')
const passwords = {
  E2E_PASSWORD_IOS: (!rotate && read('E2E_PASSWORD_IOS')) || draw(),
  E2E_PASSWORD_B: (!rotate && read('E2E_PASSWORD_B')) || draw(),
}

await import('~/system/firebase')
const { getAuth } = await import('firebase-admin/auth')

const b = await getAuth().getUserByEmail(B)
await getAuth().updateUser(b.uid, { password: passwords.E2E_PASSWORD_B })
const providers = new Set([...b.providerData.map((p) => p.providerId), 'password'])
process.stdout.write(`B (${b.uid}): password set, providers ${[...providers].join(', ')}\n`)

const reader = await getAuth()
  .getUserByEmail(IOS)
  .catch(() => null)
if (reader) {
  await getAuth().updateUser(reader.uid, { password: passwords.E2E_PASSWORD_IOS })
  process.stdout.write(`iOS reader (${reader.uid}): password set\n`)
} else {
  process.stdout.write('iOS reader: absent tonight, the iOS run signs it up with its password\n')
}

await writeFile(
  envFile,
  `# The iOS end-to-end test readers' passwords (ios/e2e/set-test-passwords.ts). Never commit.\n${Object.entries(
    passwords,
  )
    .map(([key, value]) => `${key}='${value}'`)
    .join('\n')}\n`,
)
await chmod(envFile, 0o600)
process.stdout.write(`written to ${envFile} (600)\n`)
