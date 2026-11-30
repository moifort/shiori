import { coverSourcesOf, shelfKeyOf } from '~/domain/book/business-rules'
import type { Book } from '~/domain/book/types'
import { RecommendationId } from '~/domain/recommendation/primitives'
import type { Recommendation } from '~/domain/recommendation/types'
import type { UserId } from '~/domain/shared/types'
import { compositeId } from '~/utils/firestore'

/** How long a recommendation is put forward on the home screen and among the
 *  headlines when the reader does nothing with it. */
export const PUT_FORWARD_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000

/** How many friends one recommendation may go to at once: a reader's friends
 *  are a handful, and this bounds the pushes one tap sends. */
export const MAX_RECIPIENTS = 50

/** The story a recommendation is of, whatever the edition. */
export const storyOf = (book: Pick<Book, 'title' | 'authors'>): string =>
  shelfKeyOf(book.title, book.authors[0])

export const recommendationIdOf = (
  userId: UserId,
  fromUserId: UserId,
  book: Pick<Book, 'title' | 'authors'>,
) => RecommendationId(compositeId(userId, fromUserId, storyOf(book)))

/** Only a book the reader finished, and kept on their shared shelf, is
 *  recommended: one marked "do not share" stays theirs alone. */
export const isRecommendable = (book: Pick<Book, 'status' | 'hidden'>): boolean =>
  book.status === 'read' && !book.hidden

/** The recommendation of `book` to `userId`, as the sender's copy stands. */
export const recommendationOf = (userId: UserId, book: Book, now: Date): Recommendation => ({
  id: recommendationIdOf(userId, book.userId, book),
  userId,
  fromUserId: book.userId,
  book: {
    id: book.id,
    title: book.title,
    authors: book.authors,
    format: book.format,
    ...(book.language ? { language: book.language } : {}),
    ...(book.series ? { series: book.series } : {}),
    ...coverSourcesOf(book),
  },
  sentAt: now,
})

/** Whether it still leads the home screen and the headlines: sent within the
 *  last `PUT_FORWARD_DAYS`, not turned down, and the story neither held nor
 *  wished for — the reader took it up. */
export const isPutForward = (
  recommendation: Pick<Recommendation, 'sentAt' | 'dismissedAt'>,
  taken: boolean,
  now: Date,
): boolean =>
  !taken &&
  recommendation.dismissedAt === undefined &&
  now.getTime() - recommendation.sentAt.getTime() <= PUT_FORWARD_DAYS * DAY_MS

/** The latest sent first. */
export const newestFirst = <T extends Pick<Recommendation, 'sentAt' | 'id'>>(
  recommendations: readonly T[],
): T[] =>
  [...recommendations].sort(
    (a, b) => b.sentAt.getTime() - a.sentAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  )

/** The push a friend receives: the sender's first name over "Je te conseille
 *  <titre>, de <auteur>." in the sender's language, the one they wrote it in. */
export const recommendationAlertOf = (
  language: string,
  senderName: string | undefined,
  book: Pick<Book, 'title' | 'authors'>,
): { title: string; body: string } => {
  const author = book.authors[0]
  if (language === 'fr')
    return {
      title: senderName ?? 'Un ami',
      body: author
        ? `Je te conseille ${book.title}, ${deOf(author)}.`
        : `Je te conseille ${book.title}.`,
    }
  return {
    title: senderName ?? 'A friend',
    body: author ? `I recommend ${book.title}, by ${author}.` : `I recommend ${book.title}.`,
  }
}

/** "de Victor Hugo", "d'Andy Weir": the French preposition elides before a
 *  vowel. */
const deOf = (name: string): string =>
  /^[aeiouyàâäéèêëîïôöùûü]/i.test(name) ? `d'${name}` : `de ${name}`
