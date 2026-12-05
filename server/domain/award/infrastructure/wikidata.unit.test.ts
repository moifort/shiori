import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { winnersAfter, winnersOfAnswer } from '~/domain/award/infrastructure/wikidata'
import { isTimeout } from '~/utils/fetch'

const binding = (title: string, year: string, authors: string) => ({
  title: { value: title },
  year: { value: year },
  authors: { value: authors },
})

describe('winnersOfAnswer', () => {
  test('reads each work, its year and its authors in order', () => {
    expect(
      winnersOfAnswer([
        binding('The Everlasting', '2026', 'Alix E. Harrow'),
        binding('Good Omens', '1991', 'Terry Pratchett|Neil Gaiman'),
      ]),
    ).toEqual([
      { year: 2026, title: 'The Everlasting', authors: ['Alix E. Harrow'] },
      { year: 1991, title: 'Good Omens', authors: ['Terry Pratchett', 'Neil Gaiman'] },
    ])
  })

  test('drops a work with no author or no year', () => {
    expect(
      winnersOfAnswer([binding('Untitled', '2026', ''), binding('Undated', 'soon', 'Somebody')]),
    ).toEqual([])
  })
})

describe('winnersAfter', () => {
  afterEach(() => {
    ;(globalThis.fetch as unknown as { mockRestore?: () => void }).mockRestore?.()
  })

  test('gives up on a query that outlasts its timeout', async () => {
    spyOn(globalThis, 'fetch').mockImplementation(
      ((_url: string, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason))
        })) as unknown as typeof fetch,
    )
    const error = await winnersAfter('hugo', 2025, 20).catch((caught: unknown) => caught)
    expect(isTimeout(error)).toBe(true)
  })
})
