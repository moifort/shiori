import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { fetchPublic, isPublicUrl } from '~/utils/public-url'

describe('isPublicUrl', () => {
  test('takes an ordinary web address', () => {
    for (const url of [
      'https://www.amazon.fr/dp/2070612759',
      'http://www.decitre.fr/livres/dune.html',
      'https://m.media-amazon.com/images/P/2070612759.01.jpg',
      'https://8.8.8.8/',
      'https://[2606:4700:4700::1111]/',
      'https://172.32.0.1/',
      'https://100.128.0.1/',
      'https://myinternal.com/',
    ]) {
      expect(isPublicUrl(url), url).toBe(true)
    }
  })

  test('refuses anything but the web', () => {
    for (const url of [
      'file:///etc/passwd',
      'data:text/html,<title>x</title>',
      'ftp://example.com/',
      'gopher://example.com/',
      'not a url',
    ]) {
      expect(isPublicUrl(url), url).toBe(false)
    }
  })

  test('refuses an address that carries credentials', () => {
    expect(isPublicUrl('https://user:secret@example.com/')).toBe(false)
    expect(isPublicUrl('https://user@example.com/')).toBe(false)
  })

  test('refuses the names of the machine and its network', () => {
    for (const url of [
      'http://localhost:3000/',
      'http://LOCALHOST/',
      'http://localhost./',
      'http://api.localhost/',
      'http://metadata.google.internal/computeMetadata/v1/',
      'http://metadata/computeMetadata/v1/',
      'http://anything.internal/',
    ]) {
      expect(isPublicUrl(url), url).toBe(false)
    }
  })

  test('refuses private, loopback and reserved IPv4 addresses, however written', () => {
    for (const url of [
      'http://127.0.0.1/',
      'http://127.1.2.3/',
      'http://2130706433/',
      'http://0x7f.0.0.1/',
      'http://0.0.0.0/',
      'http://10.1.2.3/',
      'http://172.16.0.1/',
      'http://172.31.255.255/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1/',
      'http://100.127.255.255/',
      'http://224.0.0.1/',
      'http://255.255.255.255/',
      'http://240.0.0.1/',
    ]) {
      expect(isPublicUrl(url), url).toBe(false)
    }
  })

  test('refuses private, loopback and reserved IPv6 addresses', () => {
    for (const url of [
      'http://[::1]/',
      'http://[::]/',
      'http://[0:0:0:0:0:0:0:1]/',
      'http://[fe80::1]/',
      'http://[febf::1]/',
      'http://[fc00::1]/',
      'http://[fd12:3456::1]/',
      'http://[ff02::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:169.254.169.254]/',
      'http://[::ffff:a00:1]/',
      'http://[::127.0.0.1]/',
      'http://[64:ff9b::10.0.0.1]/',
    ]) {
      expect(isPublicUrl(url), url).toBe(false)
    }
  })

  test('takes an IPv4-mapped public address', () => {
    expect(isPublicUrl('http://[::ffff:8.8.8.8]/')).toBe(true)
  })
})

const answers = (byUrl: Record<string, Response>) => {
  const asked: string[] = []
  spyOn(globalThis, 'fetch').mockImplementation((async (url: URL | string) => {
    asked.push(String(url))
    return byUrl[String(url)] ?? new Response(null, { status: 404 })
  }) as unknown as typeof fetch)
  return asked
}

const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } })

afterEach(() => {
  ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
})

describe('fetchPublic', () => {
  test('answers a public page', async () => {
    answers({ 'https://example.com/': new Response('ok') })
    const response = await fetchPublic('https://example.com/')
    expect(await response?.text()).toBe('ok')
  })

  test('never asks a private host', async () => {
    const asked = answers({})
    expect(await fetchPublic('http://169.254.169.254/')).toBeUndefined()
    expect(asked).toEqual([])
  })

  test('follows a redirect to another public page, relative or absolute', async () => {
    const asked = answers({
      'https://a.example/': redirect('/b'),
      'https://a.example/b': redirect('https://c.example/', 301),
      'https://c.example/': new Response('end'),
    })
    const response = await fetchPublic('https://a.example/')
    expect(await response?.text()).toBe('end')
    expect(asked).toEqual(['https://a.example/', 'https://a.example/b', 'https://c.example/'])
  })

  test('refuses a redirect to a private host without asking it', async () => {
    const asked = answers({ 'https://a.example/': redirect('http://localhost:3000/admin') })
    expect(await fetchPublic('https://a.example/')).toBeUndefined()
    expect(asked).toEqual(['https://a.example/'])
  })

  test('gives up on a chain of redirects that never ends', async () => {
    const asked = answers({
      'https://a.example/': redirect('https://b.example/'),
      'https://b.example/': redirect('https://a.example/'),
    })
    expect(await fetchPublic('https://a.example/')).toBeUndefined()
    expect(asked.length).toBe(6)
  })

  test('hands back a redirect with no location as it came', async () => {
    answers({ 'https://a.example/': new Response(null, { status: 302 }) })
    expect((await fetchPublic('https://a.example/'))?.status).toBe(302)
  })

  test('passes the method and headers on every hop', async () => {
    const inits: (RequestInit | undefined)[] = []
    spyOn(globalThis, 'fetch').mockImplementation((async (
      url: URL | string,
      init?: RequestInit,
    ) => {
      inits.push(init)
      return String(url) === 'https://a.example/'
        ? redirect('https://b.example/')
        : new Response(null)
    }) as unknown as typeof fetch)
    await fetchPublic('https://a.example/', { method: 'HEAD', headers: { accept: 'image/*' } })
    expect(inits.map((init) => [init?.method, init?.redirect])).toEqual([
      ['HEAD', 'manual'],
      ['HEAD', 'manual'],
    ])
  })
})
