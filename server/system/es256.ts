import { createPrivateKey, sign } from 'node:crypto'

const encoded = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')

/** Signs an ES256 JWT with a PEM-encoded .p8 private key. node:crypto emits the
 *  raw (r, s) signature JOSE expects via `ieee-p1363`, so no JWT library is needed. */
export const signEs256 = (header: object, claims: object, privateKey: string): string => {
  const encodedHeader = encoded(header)
  const encodedClaims = encoded(claims)
  const signature = sign('sha256', Buffer.from(`${encodedHeader}.${encodedClaims}`), {
    key: createPrivateKey(privateKey),
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url')
  return `${encodedHeader}.${encodedClaims}.${signature}`
}
