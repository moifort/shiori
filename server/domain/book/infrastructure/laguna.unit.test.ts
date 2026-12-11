import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import {
  forgetLagunaCatalogue,
  isLagunaAuthor,
  lagunaEditionIn,
  lagunaEditionOf,
  lagunaPagesFor,
  lagunaSlugOf,
} from '~/domain/book/infrastructure/laguna'

const page = (book: Record<string, unknown>) =>
  `<html><head><script type="application/ld+json" q:container="html">{"@type":"BreadcrumbList"}</script>` +
  `<script type="application/ld+json" q:container="html">${JSON.stringify({
    '@context': 'https://schema.org',
    '@type': ['Product', 'Book'],
    ...book,
  })}</script></head><body>${'x'.repeat(200)}</body></html>`

const notesFromUnderground = page({
  isbn: '9788652151875',
  image: 'https://laguna.oozmi-cdn.com/images/0eb2/Zapisi-iz-podzemlja-w1200.webp',
  author: [{ '@type': 'Person', name: 'Fjodor Mihailovič Dostojevski' }],
  numberOfPages: 194,
})

const sitemapIndex = `<sitemapindex><sitemap><loc>https://laguna.rs/sitemap/static/</loc></sitemap>
<sitemap><loc>https://laguna.rs/sitemap/products/1/</loc></sitemap></sitemapindex>`
const products = `<urlset>
<url><loc>https://laguna.rs/proizvodi/knjige/zapisi-iz-podzemlja/</loc></url>
<url><loc>https://laguna.rs/proizvodi/knjige/pesme/</loc></url>
<url><loc>https://laguna.rs/proizvodi/knjige/persi-dzekson-4-bitka-za-lavirint/</loc></url>
</urlset>`

/** Answers Laguna's sitemap and book pages, recording what was asked. */
const lagunaAnswers = (pages: Record<string, string>) => {
  const asked: string[] = []
  spyOn(globalThis, 'fetch').mockImplementation((async (url: string) => {
    asked.push(url)
    if (url === 'https://laguna.rs/sitemap/') return new Response(sitemapIndex)
    if (url === 'https://laguna.rs/sitemap/products/1/') return new Response(products)
    const html = pages[url]
    return html ? new Response(html) : new Response('', { status: 404 })
  }) as unknown as typeof fetch)
  return asked
}

afterEach(() => {
  ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  forgetLagunaCatalogue()
})

describe('lagunaSlugOf', () => {
  test('writes a title as Laguna addresses it, Cyrillic or Latin', () => {
    expect(lagunaSlugOf('Kćerka boginje Meseča')).toBe('kcerka-boginje-meseca')
    expect(lagunaSlugOf('Песме')).toBe('pesme')
    expect(lagunaSlugOf('Ђорђе, Noćna škola: Završnica')).toBe('djordje-nocna-skola-zavrsnica')
  })
})

describe('isLagunaAuthor', () => {
  test('knows a surname transliterated twice', () => {
    expect(isLagunaAuthor('Stepen Majer', ['Stefani Mejer'])).toBe(true)
    expect(isLagunaAuthor('F. M. Dostojevski', ['Fjodor Mihailovič Dostojevski'])).toBe(true)
    expect(isLagunaAuthor('Бранко Миљковић', ['Branko Miljković'])).toBe(true)
  })

  test('refuses another author of the same title', () => {
    expect(isLagunaAuthor('Miloš Crnjanski', ['Branko Miljković'])).toBe(false)
    expect(isLagunaAuthor('Su Trezven', [])).toBe(false)
  })
})

describe('lagunaPagesFor', () => {
  test('finds the page named after a title, then the saga volume ending with it', () => {
    const urls = [
      'https://laguna.rs/proizvodi/knjige/persi-dzekson-4-bitka-za-lavirint/',
      'https://laguna.rs/proizvodi/knjige/bitka-za-lavirint/',
      'https://laguna.rs/proizvodi/knjige/bitka-za-lavirint-2/',
    ]
    expect(lagunaPagesFor('Bitka za lavirint', urls)).toEqual([urls[1], urls[0]])
  })
})

describe('lagunaEditionIn', () => {
  test("reads the edition from the page's schema.org description", () => {
    expect(lagunaEditionIn(notesFromUnderground, 'https://laguna.rs/x/')).toEqual({
      isbn13: '9788652151875',
      coverUrl: 'https://laguna.oozmi-cdn.com/images/0eb2/Zapisi-iz-podzemlja-w1200.webp',
      authors: ['Fjodor Mihailovič Dostojevski'],
      pageCount: 194,
      url: 'https://laguna.rs/x/',
    } as never)
  })

  test('says nothing for a page without an ISBN or a cover', () => {
    expect(lagunaEditionIn(page({ image: 'https://laguna.rs/a.webp' }), 'u')).toBeUndefined()
    expect(lagunaEditionIn(page({ isbn: '9788652151875' }), 'u')).toBeUndefined()
    expect(lagunaEditionIn('<html></html>', 'u')).toBeUndefined()
  })
})

describe('lagunaEditionOf', () => {
  test('finds a book by its title and confirms it by its author', async () => {
    lagunaAnswers({
      'https://laguna.rs/proizvodi/knjige/zapisi-iz-podzemlja/': notesFromUnderground,
    })

    const edition = await lagunaEditionOf({
      title: 'Zapisi iz podzemlja',
      author: 'F. M. Dostojevski',
    })

    expect(String(edition?.isbn13)).toBe('9788652151875')
  })

  test('refuses a page whose author is another', async () => {
    lagunaAnswers({
      'https://laguna.rs/proizvodi/knjige/pesme/': page({
        isbn: '9788652135127',
        image: 'https://laguna.oozmi-cdn.com/images/p/pesme-w1200.webp',
        author: [{ name: 'Branko Miljković' }],
      }),
    })

    expect(await lagunaEditionOf({ title: 'Pesme', author: 'Miloš Crnjanski' })).toBeUndefined()
  })

  test('reads the catalogue once for lookups running together', async () => {
    const asked = lagunaAnswers({})

    await Promise.all([
      lagunaEditionOf({ title: 'Nepoznata', author: 'Neko Nekić' }),
      lagunaEditionOf({ title: 'Druga', author: 'Neko Nekić' }),
    ])

    expect(asked.filter((url) => url.includes('/sitemap/'))).toHaveLength(2)
  })

  test('never throws when Laguna cannot be reached', async () => {
    spyOn(globalThis, 'fetch').mockImplementation((async () => {
      throw new Error('offline')
    }) as unknown as typeof fetch)

    expect(await lagunaEditionOf({ title: 'Pesme', author: 'Branko Miljković' })).toBeUndefined()
  })
})
