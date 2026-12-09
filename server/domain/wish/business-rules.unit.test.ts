import { describe, expect, test } from 'bun:test'
import { Isbn13 } from '~/domain/book/primitives'
import { releaseKeyOf } from '~/domain/release/business-rules'
import { AuthorName, BookTitle } from '~/domain/shared/primitives'
import type { UserId } from '~/domain/shared/types'
import {
  isHeldFormat,
  releaseIdentityOf,
  releaseShownOf,
  rewishedOf,
  wishedFormatOf,
  wishIdOf,
} from '~/domain/wish/business-rules'
import type { Wish } from '~/domain/wish/types'

const wished = (overrides: Partial<Wish> = {}): Wish => {
  const book = { title: BookTitle('Piranesi'), authors: [AuthorName('Susanna Clarke')] }
  return {
    ...book,
    id: wishIdOf('bob' as UserId, book),
    userId: 'bob' as UserId,
    format: 'book',
    origin: { kind: 'friend', label: 'Camille' },
    wishedAt: new Date('2026-11-01'),
    ...overrides,
  }
}

describe('a wish described for its page', () => {
  test('shares the release of its edition, as any list showing it', () => {
    expect(releaseIdentityOf(wished({ language: 'fr' }), 'en').key).toBe(
      releaseKeyOf('Piranesi', 'Susanna Clarke', 'book', 'fr'),
    )
  })

  test('is described in the app’s language when it was wished in none', () => {
    expect(releaseIdentityOf(wished(), 'fr').language).toBe('fr')
  })

  test('is a recording’s release when a recording was wished for', () => {
    expect(releaseIdentityOf(wished({ format: 'audiobook' }), 'fr').format).toBe('audiobook')
  })

  test('is shown out, never looked for', () => {
    const shown = releaseShownOf(wished(), 'fr')
    expect(shown.state).toBe('available')
    expect(shown.watched).toBe(false)
  })

  test('is found as it was wished, for its store link', () => {
    expect(
      releaseShownOf(wished({ isbn13: '9782221251776' as Wish['isbn13'] }), 'fr').found,
    ).toEqual({
      title: BookTitle('Piranesi'),
      isbn13: '9782221251776' as Wish['isbn13'],
    })
  })
})

describe('a story wished for in one format, then the other', () => {
  test('takes the recording, dropping the printed edition’s ISBN, and keeps its origin', () => {
    const known = wished({ isbn13: Isbn13('9782070612758') })
    const rewished = rewishedOf(known, { ...known, format: 'audiobook', isbn13: undefined })
    expect(rewished?.format).toBe('audiobook')
    expect(rewished?.isbn13).toBeUndefined()
    expect(rewished?.origin).toEqual(known.origin)
    expect(rewished?.wishedAt).toEqual(known.wishedAt)
  })

  test('stays as it was in the same format, a manga counting as the book', () => {
    expect(rewishedOf(wished(), wished({ format: 'manga' }))).toBeUndefined()
  })
})

describe('a friend’s book wished for from a section of the "+ Ajouter"', () => {
  test('keeps the friend’s format when nothing, or that section, is asked', () => {
    expect(wishedFormatOf('manga')).toBe('manga')
    expect(wishedFormatOf('manga', 'book')).toBe('manga')
    expect(isHeldFormat('manga', 'book')).toBe(true)
  })

  test('takes the other format when the other section is chosen', () => {
    expect(wishedFormatOf('book', 'audiobook')).toBe('audiobook')
    expect(wishedFormatOf('audiobook', 'book')).toBe('book')
    expect(isHeldFormat('book', 'audiobook')).toBe(false)
  })
})
