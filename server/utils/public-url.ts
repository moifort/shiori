import { createLogger } from '~/system/logger'

const logger = createLogger('public-url')

/** Names that only mean something from inside the server's own network: the
 *  machine itself and Google's metadata server. A bare name with no dot —
 *  `metadata`, a container's neighbour — is one too: no public site has one. */
const isPrivateName = (host: string): boolean =>
  host === 'localhost' ||
  host.endsWith('.localhost') ||
  host.endsWith('.internal') ||
  !host.includes('.')

/** The four bytes of a dotted IPv4 address, or undefined for anything else.
 *  The URL parser has already rewritten `2130706433` and `0x7f.1` as dotted. */
const ipv4Of = (host: string): number[] | undefined => {
  const parts = host.split('.')
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return undefined
  const bytes = parts.map(Number)
  return bytes.every((byte) => byte <= 255) ? bytes : undefined
}

/** Whether an IPv4 address is one the open internet cannot route to the server:
 *  this host (0/8), private (10/8, 172.16/12, 192.168/16), carrier NAT
 *  (100.64/10), loopback (127/8), link-local (169.254/16, the cloud metadata
 *  address among them), multicast and reserved (224/3, broadcast included). */
const isPrivateIpv4 = ([a, b]: number[]): boolean =>
  a === 0 ||
  a === 10 ||
  a === 127 ||
  (a === 100 && b >= 64 && b <= 127) ||
  (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) ||
  (a === 192 && b === 168) ||
  a >= 224

/** The eight 16-bit groups of an IPv6 address, or undefined when it is not one.
 *  The URL parser hands IPv6 hosts back compressed and with no dotted tail. */
const ipv6Of = (host: string): number[] | undefined => {
  if (!host.startsWith('[') || !host.endsWith(']')) return undefined
  const [head, tail, ...rest] = host.slice(1, -1).split('::')
  if (rest.length > 0) return undefined
  const groupsOf = (part: string | undefined) =>
    part ? part.split(':').map((group) => Number.parseInt(group, 16)) : []
  const before = groupsOf(head)
  const after = groupsOf(tail)
  const missing = 8 - before.length - after.length
  if (tail === undefined ? missing !== 0 : missing < 1) return undefined
  const groups = [...before, ...Array(Math.max(missing, 0)).fill(0), ...after]
  return groups.every((group) => Number.isInteger(group) && group >= 0 && group <= 0xffff)
    ? groups
    : undefined
}

/** Whether an IPv6 address is unreachable from the open internet, or carries an
 *  IPv4 address that is: unspecified and loopback (::/128, ::1), the IPv4-mapped,
 *  -compatible and NAT64 forms (::ffff:0:0/96, ::/96, 64:ff9b::/96) judged on
 *  their IPv4 half, unique-local (fc00::/7), link-local (fe80::/10) and
 *  multicast (ff00::/8). */
const isPrivateIpv6 = (groups: number[]): boolean => {
  const embeddedIpv4 = [groups[6] >> 8, groups[6] & 0xff, groups[7] >> 8, groups[7] & 0xff]
  const upperZero = groups.slice(0, 5).every((group) => group === 0)
  if (upperZero && (groups[5] === 0 || groups[5] === 0xffff)) {
    // ::, ::1 and every ::a.b.c.d / ::ffff:a.b.c.d land here: 0.0.0.0/8 covers
    // the first two, the IPv4 rule the rest.
    return isPrivateIpv4(embeddedIpv4)
  }
  if (groups[0] === 0x64 && groups[1] === 0xff9b && groups.slice(2, 6).every((g) => g === 0)) {
    return isPrivateIpv4(embeddedIpv4)
  }
  return (
    (groups[0] & 0xfe00) === 0xfc00 || (groups[0] & 0xffc0) === 0xfe80 || groups[0] >> 8 === 0xff
  )
}

/** Whether the server may fetch an address a reader handed it: a web address,
 *  with no credentials, on a host the open internet can reach. Anything else
 *  would have the server, from inside Cloud Run, request something the reader
 *  cannot — the loopback, the VPC, the metadata server.
 *
 *  Judged on the address alone, with no DNS lookup: a public name that resolves
 *  to a private address is not caught here. */
export const isPublicUrl = (url: string | URL): boolean => {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  if (parsed.username !== '' || parsed.password !== '') return false

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '')
  if (host === '') return false
  const ipv6 = ipv6Of(host)
  if (ipv6) return !isPrivateIpv6(ipv6)
  if (host.startsWith('[')) return false
  const ipv4 = ipv4Of(host)
  if (ipv4) return !isPrivateIpv4(ipv4)
  return !isPrivateName(host)
}

/** How many redirects a reader's address may take before it is given up on. */
const MAX_REDIRECTS = 5

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])

/** A fetch of an address a reader handed the server, refused unless every hop is
 *  public: the address and each redirect it leads to are checked with
 *  `isPublicUrl` before being asked, and followed by hand, at most five times.
 *  Undefined when a hop is refused or the chain runs too long — the caller
 *  answers it as it answers a host that cannot be reached. Throws what `fetch`
 *  throws: the caller's timeout, a host that does not answer. */
export const fetchPublic = async (
  url: string | URL,
  init: Omit<RequestInit, 'redirect'> = {},
): Promise<Response | undefined> => {
  let current = String(url)
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    if (!isPublicUrl(current)) {
      logger.info('private address refused', { host: hostOf(current), hop })
      return undefined
    }
    const response = await fetch(current, { ...init, redirect: 'manual' })
    const location = response.headers.get('location')
    if (!REDIRECT_STATUSES.has(response.status) || !location) return response
    await response.body?.cancel()
    current = new URL(location, current).toString()
  }
  logger.info('too many redirects', { host: hostOf(String(url)) })
  return undefined
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).host
  } catch {
    return 'unparsable'
  }
}
