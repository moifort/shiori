import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { cleanedTitleOf, pageTitleOf } from '~/domain/scan/infrastructure/page-title'

const page = (title: string) => `<html><head><title>${title}</title></head><body>…</body></html>`

describe('cleanedTitleOf', () => {
  // What a bookshop actually puts in its title bar.
  test('keeps the work and drops the shop around it', () => {
    expect(cleanedTitleOf(page('Amazon.fr - Le Nom du vent - Rothfuss, Patrick - Livres'))).toBe(
      'Le Nom du vent',
    )
    expect(cleanedTitleOf(page('Dune | Fnac'))).toBe('Dune')
    expect(cleanedTitleOf(page('Hypérion — Babelio'))).toBe('Hypérion')
  })

  test('decodes what the markup escaped', () => {
    expect(cleanedTitleOf(page('L&#39;Assassin royal &amp; ses suites'))).toBe(
      "L'Assassin royal & ses suites",
    )
  })

  test('keeps a title that has nothing around it', () => {
    expect(cleanedTitleOf(page('Le Problème à trois corps'))).toBe('Le Problème à trois corps')
  })

  test('folds the whitespace a template left behind', () => {
    expect(cleanedTitleOf('<title>\n   Dune\n\n  </title>')).toBe('Dune')
  })

  // A page with nothing to read is a lookup that falls back, not a failure.
  test('answers nothing for a page with no title', () => {
    expect(cleanedTitleOf('<html><body>Bonjour</body></html>')).toBeUndefined()
    expect(cleanedTitleOf(page('   '))).toBeUndefined()
  })
})

describe('pageTitleOf', () => {
  const html = (title: string) =>
    new Response(page(title), { headers: { 'content-type': 'text/html; charset=utf-8' } })

  /** Answers each address its own way, recording what was asked. */
  const answers = (byUrl: Record<string, Response>) => {
    const asked: string[] = []
    spyOn(globalThis, 'fetch').mockImplementation((async (url: URL | string) => {
      asked.push(String(url))
      return byUrl[String(url)] ?? new Response(null, { status: 404 })
    }) as unknown as typeof fetch)
    return asked
  }

  afterEach(() => {
    ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  })

  test('reads the title of a shared bookshop page', async () => {
    answers({ 'https://www.fnac.com/a1/dune': html('Dune | Fnac') })
    expect(await pageTitleOf('https://www.fnac.com/a1/dune')).toBe('Dune')
  })

  test('follows a shortened link to the page', async () => {
    answers({
      'https://amzn.eu/d/abc': new Response(null, {
        status: 301,
        headers: { location: 'https://www.amazon.fr/dp/2070612759' },
      }),
      'https://www.amazon.fr/dp/2070612759': html('Amazon.fr - Dune - Herbert, Frank - Livres'),
    })
    expect(await pageTitleOf('https://amzn.eu/d/abc')).toBe('Dune')
  })

  // A link is the reader's: the server must not be made to read its own network.
  test('never asks a private or local host', async () => {
    const asked = answers({})
    for (const url of [
      'http://localhost:3000/',
      'http://169.254.169.254/computeMetadata/v1/',
      'http://metadata.google.internal/',
      'http://192.168.1.1/',
      'http://[::1]/',
    ]) {
      expect(await pageTitleOf(url)).toBeUndefined()
    }
    expect(asked).toEqual([])
  })

  test('refuses a public link that redirects to a private host', async () => {
    const asked = answers({
      'https://evil.example/': new Response(null, {
        status: 302,
        headers: { location: 'http://10.0.0.5/admin' },
      }),
      'http://10.0.0.5/admin': html('Secret'),
    })
    expect(await pageTitleOf('https://evil.example/')).toBeUndefined()
    expect(asked).toEqual(['https://evil.example/'])
  })
})
