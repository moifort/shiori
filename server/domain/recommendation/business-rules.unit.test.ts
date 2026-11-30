import { describe, expect, test } from 'bun:test'
import {
  isPutForward,
  isRecommendable,
  recommendationAlertOf,
} from '~/domain/recommendation/business-rules'
import { AuthorName, BookTitle } from '~/domain/shared/primitives'

const now = new Date('2026-11-30T12:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000)

describe('a book that may be recommended', () => {
  test('is read and shared', () => {
    expect(isRecommendable({ status: 'read', hidden: false })).toBe(true)
    expect(isRecommendable({ status: 'reading', hidden: false })).toBe(false)
    expect(isRecommendable({ status: 'read', hidden: true })).toBe(false)
  })
})

describe('a recommendation put forward', () => {
  test('stays thirty days, until taken up or turned down', () => {
    expect(isPutForward({ sentAt: daysAgo(29) }, false, now)).toBe(true)
    expect(isPutForward({ sentAt: daysAgo(31) }, false, now)).toBe(false)
    expect(isPutForward({ sentAt: daysAgo(1) }, true, now)).toBe(false)
    expect(isPutForward({ sentAt: daysAgo(1), dismissedAt: now }, false, now)).toBe(false)
  })
})

describe('the push', () => {
  const book = (author: string) => ({
    title: BookTitle('Projet Dernière Chance'),
    authors: [AuthorName(author)],
  })

  test('names the sender and elides before a vowel', () => {
    expect(recommendationAlertOf('fr', 'Sophie', book('Andy Weir'))).toEqual({
      title: 'Sophie',
      body: "Je te conseille Projet Dernière Chance, d'Andy Weir.",
    })
    expect(recommendationAlertOf('fr', 'Sophie', book('Hugh Howey')).body).toBe(
      'Je te conseille Projet Dernière Chance, de Hugh Howey.',
    )
    expect(recommendationAlertOf('en', undefined, book('Andy Weir'))).toEqual({
      title: 'A friend',
      body: 'I recommend Projet Dernière Chance, by Andy Weir.',
    })
  })
})
