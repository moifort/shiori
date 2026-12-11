import type { Brand } from 'ts-brand'
import type { AudibleAsin } from '~/domain/audible/types'
import type {
  BookFormat,
  BookId,
  BookLanguage,
  CoverUrl,
  DrawnFormat,
  Genre,
  Isbn13,
} from '~/domain/book/types'
import type { ReleaseFormat } from '~/domain/discovery/types'
import type { Release } from '~/domain/release/types'
import type { ReleaseDate, SeriesName, VolumeNumber } from '~/domain/series/types'
import type { AuthorName, BookTitle, UserId } from '~/domain/shared/types'
import type { WishOriginKind } from '~/domain/wish/types'
import type { ObjectPath } from '~/system/object-store/types'

/** `{userId}--{watchKey}`: a reader awaits one book in one format once. */
export type AwaitedEditionId = Brand<string, 'AwaitedEditionId'>

/** The book an edition is awaited of, as its page showed it: the reader's own
 *  copy, a friend's, or one the reader scanned and never added. */
export type AwaitedSource = {
  /** The record it was awaited from. Absent for a book awaited from a scan's
   *  review without being added: nothing of it is on any shelf. */
  bookId?: BookId
  /** Whose book it is: the reader, or the friend it was seen at. */
  ownerId: UserId
  title: BookTitle
  authors: AuthorName[]
  language: BookLanguage
  series?: { name: SeriesName; volume?: VolumeNumber }
  /** Set for a drawn story, which an edition awaited in print stays. */
  drawnFormat?: DrawnFormat
  /** The publisher's cover, drawn until the edition awaited has its own. */
  coverUrl?: CoverUrl
  /** The reader's own photo of their copy, signed when drawn. Never a friend's:
   *  it lives under their account. */
  coverPath?: ObjectPath
  /** The free catalogue's cover, looked up when it was awaited with neither of
   *  the above — the one a Découvrir suggestion is drawn with — and drawn
   *  last, after the edition's and its description's. */
  catalogueCoverUrl?: CoverUrl
  /** The genre of the book it was awaited from, kept from the start so the
   *  wishlist can be narrowed to a genre. */
  genre?: Genre
}

/** A book a scan proposed, awaited from its review without being added to the
 *  library: what the review shows of it. */
export type ScannedBook = {
  title: BookTitle
  authors: AuthorName[]
  language?: BookLanguage
  format: BookFormat
  series?: { name: SeriesName; volume?: VolumeNumber }
  coverUrl?: CoverUrl
  genre?: Genre
}

/** A book a reader waits to see come out in the app's language, in one format:
 *  translated into print, or recorded. Private, one document per book and
 *  format, owned by exactly one reader. The web is searched for it through a
 *  shared `EditionWatch`. */
export type AwaitedEdition = {
  id: AwaitedEditionId
  userId: UserId
  format: ReleaseFormat
  /** The language the edition is awaited in: the app's when it was asked for. */
  language: BookLanguage
  source: AwaitedSource
  watchKey: string
  awaitedAt: Date
  /** Where a book on no shelf was awaited from — Découvrir, an award, an
   *  author's news, a scan — as a wish names where it came from. Absent for
   *  one awaited from a shelf, which its source says, and for the ones
   *  awaited before it was kept (2026-12-06). */
  origin?: WishOriginKind
  /** When the alert for its release went out, or was passed over because the
   *  edition was already out when the reader asked for it. */
  notifiedAt?: Date
  /** Until when its first web search waits: awaited once every search was
   *  paid and the reader's allowance spent, it stays awaited, described by the
   *  free catalogues alone, and is looked up from the next month on — by the
   *  hourly pass, unless another reader's await of the same edition comes
   *  first. Absent for one looked up at once. */
  lookupDeferredUntil?: Date
}

/** The edition awaited, as the web found it and a store confirmed it. */
export type FoundEdition = {
  title: BookTitle
  /** When it came out or comes out, as precisely as announced. */
  date?: ReleaseDate
  /** The printed edition, kept only once Amazon knows it in that language. */
  isbn13?: Isbn13
  /** The recording, kept only once Audible's own catalogue answered for it. */
  asin?: AudibleAsin
  coverUrl?: CoverUrl
}

/** A release the web was searched for: what it says of one book in one
 *  language and format — shared by every reader who awaits it, keyed on the
 *  book rather than on anybody, so the grounded call behind it is paid once
 *  every two weeks. Its page's descriptions ride along: see `Release`. */
export type EditionWatch = Release & { checkedAt: Date }

/** Where an awaited edition stands: nothing found yet, found but not out, or
 *  out — for a recording, only once Audible confirmed it. */
export type AwaitedState = 'unannounced' | 'announced' | 'available'

/** An awaited edition as the app draws it. */
export type AwaitedEditionView = AwaitedEdition & {
  state: AwaitedState
  found?: FoundEdition
  /** Whether the web was ever searched for it. */
  watched: boolean
  /** The last time something new was seen of it: announced, dated, or out —
   *  its day of release once gone by. Absent while nothing was ever found. */
  seenAt?: Date
  /** When it became one the reader could have, once out: see
   *  `availableSinceOf`. Absent while it is not out. */
  availableSince?: Date
  /** The first name of the friend whose book it was awaited from: who
   *  recommended it. Absent for one awaited from the reader's own shelf or a
   *  scan, and for a friend with no profile. */
  recommendedBy?: string
}

/** What a book's page offers: the formats its edition in the app's language
 *  may be awaited in, and the ones already awaited. */
export type EditionOffer = {
  formats: ReleaseFormat[]
  awaited: AwaitedEditionView[]
}

/** Where one watch key stood when the hourly pass last read it: `done` once
 *  its edition is out and confirmed, else the moment it may be due again; no
 *  moment while it has no watch, or is due. */
export type EditionPassEntry = { key: string; dueFrom?: Date; done?: boolean }

/** What the hourly pass leaves for the next one, so that it reads only the
 *  editions that can be due. Only that pass, and an edition's very first
 *  await when its key has no watch yet, ever write a watch: a key's entry can
 *  only be early, never late. Rebuilt from every edition once a day. */
export type EditionPassState = {
  entries: EditionPassEntry[]
  savedAt: Date
  rebuiltAt: Date
}
