import { authorKeyOf } from '~/domain/author/primitives'
import type { AuthorKey } from '~/domain/author/types'
import { lastActivityOf, shelfDateOf, shelfKeyOf } from '~/domain/book/business-rules'
import type { Book, Genre, TaggedSubgenre } from '~/domain/book/types'
import { sagaKeyFor } from '~/domain/series/primitives'
import type { SagaKey, SeriesState } from '~/domain/series/types'
import type { AuthorName, UserId } from '~/domain/shared/types'

/** The favourites newest first: the most recently hearted leads, so a friend
 *  who comes back finds what is new at the top rather than the same list. A
 *  heart given before its date was kept ranks on the book's last activity,
 *  which is always older than any dated heart. */
export const newestFavoritesFirst = <
  Favorite extends Pick<
    Book,
    'favoritedAt' | 'addedAt' | 'statusChangedAt' | 'startedAt' | 'currentPageAt' | 'listenedAt'
  >,
>(
  favorites: readonly Favorite[],
): Favorite[] => {
  const heartedAt = (book: Favorite) => (book.favoritedAt ?? lastActivityOf(book)).getTime()
  return [...favorites].sort((left, right) => heartedAt(right) - heartedAt(left))
}

/** The hearted books that are not already shown through a hearted saga.
 *
 *  A favourite saga stands for its volumes: listing one of them again among the
 *  favourite books would say the same thing twice, and a list shared with
 *  somebody else would carry the volume twice. */
export const favoritesOutsideSagas = <Favorite extends Pick<Book, 'series'>>(
  favorites: readonly Favorite[],
  favoriteSagaIds: ReadonlySet<SagaKey>,
): Favorite[] => favorites.filter((book) => !book.series || !favoriteSagaIds.has(book.series.saga))

/** The subgenre a saga is described by: the leading subgenre of the first
 *  volume that carries the saga's genre, so the pair reads as one description
 *  rather than two facts taken from different books. */
export const subgenreOf = (
  books: readonly { genre?: Genre; subgenres: readonly TaggedSubgenre[] }[],
  genre: Genre | undefined,
): TaggedSubgenre | undefined =>
  books.find((book) => book.genre === genre && book.subgenres.length > 0)?.subgenres[0]

/** A saga's volumes on the shelf in reading order: main volumes by number,
 *  then the rest — prequels, novellas, spin-offs — by number, an unnumbered
 *  volume last in its group. */
export const inReadingOrder = <Volume extends Pick<Book, 'series'>>(
  volumes: readonly Volume[],
): Volume[] =>
  [...volumes].sort(
    (left, right) =>
      Number(left.series?.kind !== 'main') - Number(right.series?.kind !== 'main') ||
      (left.series?.volume ?? Number.POSITIVE_INFINITY) -
        (right.series?.volume ?? Number.POSITIVE_INFINITY),
  )

/** Where a friend stands on a saga, read off the volumes on their shelf alone
 *  — how many the saga has is the catalogue's, which a friendship does not
 *  open: none opened is not started, every one read is complete, anything
 *  else in progress. */
export const friendSagaStateOf = (
  volumes: readonly Pick<Book, 'status'>[],
): Exclude<SeriesState, 'unfollowed'> => {
  if (volumes.every((volume) => volume.status === 'to-read')) return 'not-started'
  if (volumes.every((volume) => volume.status === 'read')) return 'complete'
  return 'in-progress'
}

/** A heart one friend gave lately: to a saga, or to a book no hearted saga of
 *  theirs already stands for. */
export type RecentHeart<Favorite, Saga> = { friendId: UserId; favoritedAt: Date } & (
  | { book: Favorite; saga?: never }
  | { saga: Saga; book?: never }
)

const newestHeartFirst = (left: { favoritedAt: Date }, right: { favoritedAt: Date }) =>
  right.favoritedAt.getTime() - left.favoritedAt.getTime()

/** The last heart each friend gave since `since`, the newest first, `limit`
 *  at most: what the dashboard shows as news from the people the reader shares
 *  with, one tile per friend so a busy shelf does not crowd out the others.
 *  Only a dated heart counts — one given before the date was kept says nothing
 *  about being new. A saga held in two languages is hearted once. */
export const recentHeartsOf = <
  Favorite extends Pick<Book, 'favorite' | 'favoritedAt' | 'series'>,
  Saga extends { saga: SagaKey },
>(
  shelves: readonly {
    friendId: UserId
    books: readonly Favorite[]
    sagas: readonly Saga[]
    favoriteSagas: ReadonlyMap<SagaKey, Date | undefined>
  }[],
  since: Date,
  limit: number,
): RecentHeart<Favorite, Saga>[] => {
  const isRecent = (date: Date | undefined): date is Date =>
    date !== undefined && date.getTime() >= since.getTime()
  const hearts = shelves.flatMap(({ friendId, books, sagas, favoriteSagas }) => {
    const seen = new Set<SagaKey>()
    const sagaHearts = sagas.flatMap((saga): RecentHeart<Favorite, Saga>[] => {
      const favoritedAt = favoriteSagas.get(saga.saga)
      if (!isRecent(favoritedAt) || seen.has(saga.saga)) return []
      seen.add(saga.saga)
      return [{ friendId, favoritedAt, saga }]
    })
    const bookHearts = favoritesOutsideSagas(
      books.filter((book) => book.favorite === true),
      new Set(favoriteSagas.keys()),
    ).flatMap((book): RecentHeart<Favorite, Saga>[] =>
      isRecent(book.favoritedAt) ? [{ friendId, favoritedAt: book.favoritedAt, book }] : [],
    )
    return [...sagaHearts, ...bookHearts].sort(newestHeartFirst).slice(0, 1)
  })
  return hearts.sort(newestHeartFirst).slice(0, limit)
}

// MARK: - What the friends love that the reader does not hold

/** Whether enough friends love one thing for Découvrir to flame it: a third of
 *  them, and never fewer than two — one heart is a friend's taste, not a
 *  trend, however few friends the reader has. */
export const isLovedByMany = (lovers: number, friendCount: number): boolean =>
  lovers >= Math.max(2, Math.ceil(friendCount / 3))

/** One thing some friends hearted, folded across them: the copy of the friend
 *  who hearted it last stands for it, and `friendIds` lists who loves it, the
 *  newest heart first. */
export type FriendPick<Item> = {
  item: Item
  friendId: UserId
  friendIds: UserId[]
  lovedAt: Date
  lovedByMany: boolean
}

type Heart<Item> = { friendId: UserId; key: string; item: Item; lovedAt: Date }

/** How many picks one friend's copy may stand for on a shelf: two, and one
 *  past five friends, so a reader who hearts a lot does not fill the strip
 *  and every friend gets a say. */
export const picksPerFriend = (friendCount: number): number => (friendCount > 5 ? 1 : 2)

/** The hearts folded by what they are about, the newest heart first, leaving
 *  out what the reader holds already and what a friend already stands for
 *  `picksPerFriend` picks of. */
const picksOf = <Item>(
  hearts: readonly Heart<Item>[],
  held: ReadonlySet<string>,
  friendCount: number,
  limit: number,
): FriendPick<Item>[] => {
  const picks = new Map<string, FriendPick<Item>>()
  const newestFirst = [...hearts].sort(
    (left, right) => right.lovedAt.getTime() - left.lovedAt.getTime(),
  )
  for (const heart of newestFirst) {
    if (held.has(heart.key)) continue
    const known = picks.get(heart.key)
    if (!known) {
      picks.set(heart.key, {
        item: heart.item,
        friendId: heart.friendId,
        friendIds: [heart.friendId],
        lovedAt: heart.lovedAt,
        lovedByMany: false,
      })
    } else if (!known.friendIds.includes(heart.friendId)) {
      known.friendIds.push(heart.friendId)
    }
  }
  const perFriend = picksPerFriend(friendCount)
  const shown = new Map<UserId, number>()
  return [...picks.values()]
    .filter((pick) => {
      const count = shown.get(pick.friendId) ?? 0
      shown.set(pick.friendId, count + 1)
      return count < perFriend
    })
    .slice(0, limit)
    .map((pick) => ({ ...pick, lovedByMany: isLovedByMany(pick.friendIds.length, friendCount) }))
}

/** An author as the friends' hearts name them. */
export type PickedAuthor = { key: AuthorKey; name: AuthorName }

type PickedBook = Pick<
  Book,
  | 'title'
  | 'authors'
  | 'favorite'
  | 'favoritedAt'
  | 'series'
  | 'addedAt'
  | 'statusChangedAt'
  | 'startedAt'
  | 'currentPageAt'
  | 'listenedAt'
>

/** What the reader's friends love and the reader does not hold, for Découvrir:
 *  the books they hearted, the sagas they hearted and the authors of both, each
 *  the newest heart first, `limit` of each at most and `picksPerFriend` per
 *  friend.
 *
 *  Held is judged on the story, never on the format: a book the reader owns in
 *  any format, a saga they hold a volume of read or heard, an author they hold
 *  any book of. A friend's recording is a story the reader may take on paper,
 *  and the other way round. A heart given before its date was kept ranks on
 *  the last activity of what it is on, older than any dated heart. */
export const friendPicksOf = <
  Favorite extends PickedBook,
  Saga extends { saga: SagaKey; books: readonly Favorite[] },
>(
  shelves: readonly {
    friendId: UserId
    books: readonly Favorite[]
    sagas: readonly Saga[]
    favoriteSagas: ReadonlyMap<SagaKey, Date | undefined>
  }[],
  held: readonly Pick<Book, 'title' | 'authors' | 'series'>[],
  limit: number,
): {
  books: FriendPick<Favorite>[]
  sagas: FriendPick<Saga>[]
  authors: FriendPick<PickedAuthor>[]
} => {
  const heldStories = new Set(held.map((book) => shelfKeyOf(book.title, book.authors[0])))
  const heldSagas = new Set(
    held.flatMap((book) => (book.series ? [sagaKeyFor(book.series.saga, 'book')] : [])),
  )
  const heldAuthors = new Set<string>(held.flatMap((book) => book.authors.map(authorKeyOf)))

  const bookHearts: Heart<Favorite>[] = []
  const sagaHearts: Heart<Saga>[] = []
  const authorHearts: Heart<PickedAuthor>[] = []
  const loveAuthorsOf = (friendId: UserId, book: Favorite, lovedAt: Date) => {
    for (const name of book.authors)
      authorHearts.push({
        friendId,
        key: authorKeyOf(name),
        item: { key: authorKeyOf(name), name },
        lovedAt,
      })
  }
  for (const { friendId, books, sagas, favoriteSagas } of shelves) {
    for (const book of books) {
      if (book.favorite !== true) continue
      const lovedAt = book.favoritedAt ?? lastActivityOf(book)
      bookHearts.push({
        friendId,
        key: shelfKeyOf(book.title, book.authors[0]),
        item: book,
        lovedAt,
      })
      loveAuthorsOf(friendId, book, lovedAt)
    }
    for (const saga of sagas) {
      if (!favoriteSagas.has(saga.saga) || saga.books.length === 0) continue
      const lovedAt =
        favoriteSagas.get(saga.saga) ??
        new Date(Math.max(...saga.books.map((book) => lastActivityOf(book).getTime())))
      sagaHearts.push({ friendId, key: sagaKeyFor(saga.saga, 'book'), item: saga, lovedAt })
      for (const book of saga.books) loveAuthorsOf(friendId, book, lovedAt)
    }
  }
  const friendCount = shelves.length
  return {
    books: picksOf(bookHearts, heldStories, friendCount, limit),
    sagas: picksOf(sagaHearts, heldSagas, friendCount, limit),
    authors: picksOf(authorHearts, heldAuthors, friendCount, limit),
  }
}

/** A book on one of the shelves merged into the friends' page, with whose it is. */
export type ShelfEntry<Item> = { friendId: UserId; book: Item }

type DatedBook = Pick<
  Book,
  | 'status'
  | 'addedAt'
  | 'statusChangedAt'
  | 'startedAt'
  | 'currentPageAt'
  | 'listenedAt'
  | 'favoritedAt'
  | 'finishedAt'
>

/** Several friends' lists of one kind as one rail: every friend's books
 *  together, the most recent first by `dateOf`, `shown` at most. A friend
 *  with a busy shelf does not push the others out of sight: the rail is
 *  ordered by date alone, never by friend. */
export const mergedRail = <Item extends DatedBook>(
  lists: readonly { friendId: UserId; books: readonly Item[] }[],
  dateOf: (book: Item) => Date | undefined,
  shown: number,
): ShelfEntry<Item>[] =>
  lists
    .flatMap(({ friendId, books }) => books.map((book) => ({ friendId, book })))
    .sort(
      (left, right) => (dateOf(right.book)?.getTime() ?? 0) - (dateOf(left.book)?.getTime() ?? 0),
    )
    .slice(0, shown)

/** A friend's one book of a list by `dateOf`, the most recent: what each rail
 *  of the friends' page shows of a friend when several are shown, so no
 *  friend fills a rail. Ties keep the list's own order. */
export const mostRecentOf = <Item>(
  books: readonly Item[],
  dateOf: (book: Item) => Date | undefined,
): Item[] => {
  const latest = books.reduce<Item | undefined>(
    (best, book) =>
      best === undefined || (dateOf(book)?.getTime() ?? 0) > (dateOf(best)?.getTime() ?? 0)
        ? book
        : best,
    undefined,
  )
  return latest === undefined ? [] : [latest]
}

/** When each rail of the friends' page orders its books by: the day its
 *  cover's label tells, so the rail reads newest first. A book in progress on
 *  the day it was last read or heard, else started (`shelfDateOf`, which the
 *  app's "depuis…" reads); a heart on its day, an undated one on the book's
 *  shelf day; a finish on its day; the pile on the day a book joined it. */
export const railDates = {
  reading: (book: DatedBook) => shelfDateOf(book),
  favorites: (book: DatedBook) => book.favoritedAt ?? shelfDateOf(book),
  finished: (book: DatedBook) => book.finishedAt,
  pile: (book: DatedBook) => book.addedAt,
}

type OpinionCopy = Pick<
  Book,
  | 'id'
  | 'userId'
  | 'rating'
  | 'ratedAt'
  | 'favorite'
  | 'favoritedAt'
  | 'note'
  | 'notedAt'
  | 'finishedAt'
  | 'addedAt'
>

/** When a copy's opinion was given: the note's day, else the verdict's — the
 *  stars or the heart — else, for an opinion older than its dates, the day the
 *  book was finished or shelved. */
export const saidAtOf = (copy: OpinionCopy): Date =>
  copy.notedAt ?? copy.ratedAt ?? copy.favoritedAt ?? copy.finishedAt ?? copy.addedAt

/** One opinion per friend, out of the copies they keep of one story — a
 *  paperback and its recording are two records but one reader's word: the
 *  higher stars, a heart on either, and the note written last, dated by the
 *  copy that carries it. */
export const opinionsOf = (
  copies: readonly OpinionCopy[],
): {
  userId: UserId
  bookId: Book['id']
  rating?: Book['rating']
  favorite: boolean
  note?: Book['note']
  saidAt: Date
}[] => {
  const byFriend = Map.groupBy(copies, (copy) => copy.userId)
  return [...byFriend.entries()].map(([userId, held]) => {
    const latestFirst = held.toSorted((a, b) => saidAtOf(b).getTime() - saidAtOf(a).getTime())
    const noted = latestFirst.find((copy) => copy.note !== undefined)
    const lead = noted ?? latestFirst[0]
    if (!lead) throw new Error('a friend with no copy')
    const ratings = held.flatMap((copy) => (copy.rating === undefined ? [] : [copy.rating]))
    return {
      userId,
      bookId: lead.id,
      rating: ratings.toSorted((a, b) => b - a)[0],
      favorite: held.some((copy) => copy.favorite === true),
      note: noted?.note,
      saidAt: saidAtOf(lead),
    }
  })
}
