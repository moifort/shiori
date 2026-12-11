import { describe, expect, test } from 'bun:test'
import { BookTitle } from '~/domain/book/primitives'
import { enrichmentPrompt, shelfPrompt, visionPrompt } from '~/domain/scan/prompts'

describe('enrichmentPrompt', () => {
  const named = {
    title: BookTitle('Le mensonge'),
    authors: ['Carole Martinez'],
  } as Parameters<typeof enrichmentPrompt>[0]

  // On 2026-10-25 a reader typed a title no book of that author carries, and
  // the model, told only to fill the record, explained in prose that it could
  // not: an answer with no JSON in it fails the step and bills a second search.
  test('says what to answer when no book matches, typed or scanned', () => {
    for (const source of ['typed', 'cover'] as const) {
      const prompt = enrichmentPrompt(named, 'fr', source)
      expect(prompt).toContain('Si la recherche ne trouve aucun livre qui corresponde')
      expect(prompt).toContain("réponds quand même par l'objet JSON")
    }
  })
})

// On 2026-12-11 a Serbian « Država i sloboda » whose language the cover step
// left unnamed was described as an English edition, the reader's, and came back
// as Cambridge's « Statism and Anarchy ».
describe('the edition a cover names no language for', () => {
  const bakunin = {
    title: BookTitle('Država i sloboda'),
    authors: ['Mihail Bakunjin'],
  } as Parameters<typeof enrichmentPrompt>[0]

  test('is never presumed in the reader language when scanned', () => {
    const prompt = enrichmentPrompt(bakunin, 'en', 'cover')
    expect(prompt).not.toContain('Édition : en anglais')
    expect(prompt).not.toContain('écrits en anglais')
    expect(prompt).toContain('dans la langue où son titre est imprimé')
  })

  test('keeps the printed title rather than another edition or work', () => {
    const prompt = enrichmentPrompt(bakunin, 'en', 'cover')
    expect(prompt).toContain('ne remplace jamais le titre par celui d')
    expect(prompt).toContain('En dehors de title, authors et seriesName')
  })

  test('falls back on the reader language for a typed title, which has no cover', () => {
    expect(enrichmentPrompt(bakunin, 'en', 'typed')).toContain('Édition : en anglais')
  })

  test('is the language it was read in when the cover named one', () => {
    expect(enrichmentPrompt({ ...bakunin, language: 'sr' }, 'en', 'cover')).toContain(
      'Édition : en serbe',
    )
  })
})

describe('a shelf printed in Serbian Cyrillic', () => {
  test('the shelf and the cover are told Cyrillic is not always Russian', () => {
    for (const prompt of [shelfPrompt('en'), visionPrompt('en')]) {
      expect(prompt).toContain("Le cyrillique n'est pas forcément du russe")
      expect(prompt).toContain("le serbe 'sr'")
    }
  })

  test('a word broken over two lines of a spine is read as one', () => {
    expect(shelfPrompt('en')).toContain(
      'Un mot coupé sur deux lignes de la tranche reste un seul mot',
    )
  })
})
