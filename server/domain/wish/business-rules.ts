import { shelfKeyOf } from '~/domain/book/business-rules'
import type { BookFormat, BookLanguage } from '~/domain/book/types'
import { releaseFormatOf } from '~/domain/discovery/business-rules'
import type { ReleaseFormat } from '~/domain/discovery/types'
import { releaseKeyOf } from '~/domain/release/business-rules'
import type { ReleaseIdentity, ReleaseShown } from '~/domain/release/types'
import type { Language } from '~/domain/shared/language'
import type { UserId } from '~/domain/shared/types'
import { WishId } from '~/domain/wish/primitives'
import type { Wish, WishedBook, WishOrigin } from '~/domain/wish/types'

/** A reader wishes for as many books as they like, within reason. */
export const MAX_WISHES = 500

/** One wish per story: the same novel wished from a friend and from Découvrir
 *  is one wish, whatever the format. */
export const wishIdOf = (userId: UserId, book: Pick<WishedBook, 'title' | 'authors'>) =>
  WishId(`${userId}--${shelfKeyOf(book.title, book.authors[0])}`)

/** Whether a book is wished for in the format it is held in: nothing asked,
 *  or the section of the "+ Ajouter" it was wished from is its own. */
export const isHeldFormat = (held: BookFormat, asked?: ReleaseFormat): boolean =>
  asked === undefined || releaseFormatOf(held) === asked

/** The format a book is wished for in: the one it is held in, unless the
 *  other section of the "+ Ajouter" was chosen — the recording of a printed
 *  book, the book of a recording. */
export const wishedFormatOf = (held: BookFormat, asked?: ReleaseFormat): BookFormat =>
  isHeldFormat(held, asked) ? held : asked === 'audiobook' ? 'audiobook' : 'book'

/** The wish a story wished for again turns into: the first one, unless it is
 *  now wished for in the other format — the recording after the book, or
 *  back — which it then takes, with that wish's edition facts, keeping where
 *  and when it was first wished. Nothing when it stays as it was. */
export const rewishedOf = (known: Wish, book: WishedBook): Wish | undefined => {
  if (releaseFormatOf(known.format) === releaseFormatOf(book.format)) return undefined
  const { isbn13: _isbn13, ...rest } = known
  return {
    ...rest,
    format: book.format,
    ...(book.isbn13 ? { isbn13: book.isbn13 } : {}),
    ...(book.coverUrl ? { coverUrl: book.coverUrl } : {}),
  }
}

/** Whether the library holds the story wished for. */
export const isHeld = (wish: Pick<Wish, 'title' | 'authors'>, shelfKeys: ReadonlySet<string>) =>
  shelfKeys.has(shelfKeyOf(wish.title, wish.authors[0]))

/** Where the wish for a story came from when a friend showed it: the friend
 *  and their first name as the wish kept them. Nothing for a story never
 *  wished for, or wished from anywhere else. */
export const friendOriginOf = (
  wishes: readonly Wish[],
  userId: UserId,
  book: Pick<WishedBook, 'title' | 'authors'>,
): WishOrigin | undefined => {
  const id = wishIdOf(userId, book)
  const origin = wishes.find((wish) => wish.id === id)?.origin
  return origin?.kind === 'friend' ? origin : undefined
}

/** The wishes as the list draws them: the latest wished first. */
export const newestFirst = (wishes: readonly Wish[]): Wish[] =>
  [...wishes].sort((a, b) => b.wishedAt.getTime() - a.wishedAt.getTime())

/** The edition a wish is described in: the one it was wished in, else the
 *  app's. */
const editionOf = (wish: Pick<Wish, 'language'>, appLanguage: Language): BookLanguage =>
  wish.language ?? appLanguage

/** The book a wish's release is of: the story wished for, in its format and
 *  edition, so the page converges on the same shared description as a list
 *  showing that edition. */
export const releaseIdentityOf = (wish: Wish, appLanguage: Language): ReleaseIdentity => {
  const format = releaseFormatOf(wish.format)
  const language = editionOf(wish, appLanguage)
  return {
    key: releaseKeyOf(wish.title, wish.authors[0], format, language),
    title: wish.title,
    ...(wish.authors[0] ? { author: wish.authors[0] } : {}),
    originalLanguage: language,
    ...(wish.series ? { series: wish.series } : {}),
    format,
    language,
  }
}

/** A wish as its page shows it before its description: what the page it was
 *  wished from showed. It is out, being something to have now, and found as
 *  it was wished — what its store link is made of: the printed edition's
 *  page when its ISBN is known, a search on its title and author otherwise. */
export const releaseShownOf = (wish: Wish, appLanguage: Language): ReleaseShown => {
  const identity = releaseIdentityOf(wish, appLanguage)
  return {
    key: identity.key,
    seed: {
      title: wish.title,
      authors: wish.authors,
      format: wish.format,
      ...(wish.language ? { language: wish.language } : {}),
      ...(wish.isbn13 ? { isbn13: wish.isbn13 } : {}),
      ...(wish.coverUrl ? { coverUrl: wish.coverUrl } : {}),
      ...(wish.genre ? { genre: wish.genre } : {}),
    },
    originalTitle: wish.title,
    originalLanguage: identity.language,
    language: identity.language,
    releaseFormat: identity.format,
    state: 'available',
    watched: false,
    found: {
      title: wish.title,
      ...(wish.isbn13 && identity.format === 'book' ? { isbn13: wish.isbn13 } : {}),
    },
    ...(wish.coverUrl ? { fallbackCoverUrl: wish.coverUrl } : {}),
    ...(wish.series ? { series: wish.series } : {}),
  }
}
