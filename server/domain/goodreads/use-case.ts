import { AnalyticsUseCase } from '~/domain/analytics/use-case'
import { drawsStandIn, recordJoinedBy } from '~/domain/book/business-rules'
import { BookCommand } from '~/domain/book/command'
import { BookQuery } from '~/domain/book/query'
import { type BookId, DEFAULT_BOOK_LANGUAGE } from '~/domain/book/types'
import {
  bookFrom,
  completionOf,
  destinationOf,
  previewOf,
  rowsOf,
  verdictsOf,
} from '~/domain/goodreads/business-rules'
import { GoodreadsCommand } from '~/domain/goodreads/command'
import { GoodreadsQuery } from '~/domain/goodreads/query'
import type {
  GoodreadsChoices,
  GoodreadsImport,
  GoodreadsImportOutcome,
  GoodreadsPreview,
  UnreadableGoodreadsExport,
} from '~/domain/goodreads/types'
import { SeriesUseCase } from '~/domain/series/use-case'
import type { UserId } from '~/domain/shared/types'
import { MAX_WISHES, wishIdOf } from '~/domain/wish/business-rules'
import { WishCommand } from '~/domain/wish/command'
import { WishQuery } from '~/domain/wish/query'
import { enqueue, taskNameOf } from '~/system/cloud-tasks'
import { createLogger } from '~/system/logger'
import { eachWithAtMostInFlight } from '~/utils/concurrency'
import { NIGHTLY_BUDGET_MS } from '~/utils/nightly-pass'

const logger = createLogger('goodreads')

/** How many covers one pass seeks: each is up to three free lookups (Amazon,
 *  Open Library, ePagine), so forty stay well inside a request's time. */
export const COVERS_PER_PASS = 40

/** How many cover lookups run side by side. */
const COVERS_IN_FLIGHT = 6

/** The route a queued cover pass calls (`server/routes/admin`). */
export const COVER_PASS_PATH = '/admin/seek-goodreads-covers'

/** How long a chain waits between two of its links: enough for the link that
 *  queued it to answer, short enough that a library is done within the hour. */
const NEXT_LINK_DELAY_SECONDS = 5

/** How long a chain may show no sign of life before it is taken for ended: a
 *  link marks it when it starts and when it queues the next, runs at most the
 *  function's 180 s, and its successor waits five seconds, so ten minutes leave
 *  room for a queue slow to dispatch. A link the queue retries after a failure
 *  backs off from a minute up to an hour: a restart in that time may still
 *  queue a second chain beside it, which ends with the list as the first does,
 *  and whose passes, written relative to the stored list, count nothing twice. */
export const COVER_CHAIN_IDLE_MS = 10 * 60_000

/** How many rows are written side by side: Firestore takes far more, the
 *  friend and wish lookups each write makes are what this bounds. */
const WRITES_IN_FLIGHT = 10

export namespace GoodreadsUseCase {
  /** What an export holds, against the library it would join. Saves nothing,
   *  calls no paid service: a file read and compared with the shelf. */
  export const preview = async (
    userId: UserId,
    csv: string,
  ): Promise<GoodreadsPreview | UnreadableGoodreadsExport> => {
    const rows = rowsOf(csv)
    if (typeof rows === 'string') return rows
    // Saves nothing: the library without its synopses.
    return previewOf(verdictsOf(rows, await BookQuery.shelf(userId), BookQuery.languageOfIsbn))
  }

  /** Catalogue the rows the reader ticked, from a second read of the same file:
   *  the client sends keys and choices, every stored field comes from the export.
   *
   *  A new row becomes a book, or a wish when `to-read` goes to the wishlist; a
   *  held row, or an uncertain one the reader called the same book, completes
   *  the record it matches with what that record lacks. A copy on another
   *  medium joins its record as any arrival does. Nothing paid is called: the
   *  saga is filed after the shared catalogues already known, and covers are
   *  sought afterwards, a pass at a time (`seekCovers`). Running the same
   *  export twice adds nothing the first run added. */
  export const importExport = async (
    userId: UserId,
    csv: string,
    choices: GoodreadsChoices,
    now = new Date(),
  ): Promise<GoodreadsImportOutcome | UnreadableGoodreadsExport> => {
    const parsed = rowsOf(csv)
    if (typeof parsed === 'string') return parsed
    // Read whole: a held record is completed and written back, and the preview's
    // shelf, without the synopses, cannot be saved.
    const library = await BookQuery.all(userId)
    const wanted = new Set(choices.keys)
    const same = new Set(choices.sameBooks)
    const rows = verdictsOf(parsed, library, BookQuery.languageOfIsbn).filter((row) =>
      wanted.has(row.key),
    )

    const owned = new Map(library.map((book) => [book.id, book]))
    const wishes = await WishQuery.byUser(userId)
    const wishIds = new Set(wishes.map((wish) => wish.id))
    let room = MAX_WISHES - wishes.length
    // Every saga filed after the shared catalogues in one read, not one per row.
    const statusOf = (row: (typeof rows)[number]) => {
      const destination = destinationOf(row, choices)
      return destination === 'wish' ? 'to-read' : destination
    }
    const named = await SeriesUseCase.filedAfterCatalogues(
      rows.map((row) => bookFrom(row, statusOf(row), choices)),
    )
    const namedOf = new Map(rows.map((row, index) => [row.key, named[index]]))

    const created: BookId[] = []
    let completed = 0
    let wished = 0

    // The export holds one row per title and author, so no two rows join one
    // record: they are written side by side.
    await AnalyticsUseCase.whileStale(userId, () =>
      rows.length === 0
        ? Promise.resolve()
        : BookCommand.withLibraryWrites(userId, () =>
            eachWithAtMostInFlight(rows, WRITES_IN_FLIGHT, async (row) => {
              const held =
                row.heldBookId && (row.verdict === 'held' || same.has(row.key))
                  ? owned.get(row.heldBookId)
                  : undefined
              const destination = destinationOf(row, choices)
              const status = statusOf(row)

              if (held) {
                const completion = completionOf(held, bookFrom(row, status, choices))
                if (!completion) return
                const joined = await BookCommand.join(userId, held.id, completion, now)
                if (joined !== 'not-found') completed += 1
                return
              }

              if (destination === 'wish' && room > 0) {
                const id = wishIdOf(userId, row)
                if (wishIds.has(id)) return
                wishIds.add(id)
                room -= 1
                await WishCommand.save({
                  id,
                  userId,
                  title: row.title,
                  authors: row.authors,
                  format: row.format,
                  language: row.language,
                  series: row.series,
                  coverUrl: row.coverGuess,
                  isbn13: row.isbn13,
                  origin: { kind: 'goodreads' },
                  wishedAt: row.addedOn ?? now,
                })
                wished += 1
                return
              }

              // A full wishlist sends the rest to the pile rather than losing them.
              const input = { ...(namedOf.get(row.key) ?? bookFrom(row, status, choices)), status }
              const joined = recordJoinedBy(library, {
                title: input.title,
                authors: input.authors ?? [],
                isbn13: input.isbn13,
                format: input.format ?? 'book',
                media: input.media ?? ['print'],
                language: input.language,
                series: input.series,
              })
              if (joined) {
                const book = await BookCommand.join(userId, joined.id, input, now)
                if (book !== 'not-found') completed += 1
                return
              }
              const book = await BookCommand.add(userId, input, now)
              owned.set(book.id, book)
              created.push(book.id)
            }),
          ),
    )

    const pendingCovers = created.filter((id) => {
      const book = owned.get(id)
      return book !== undefined && drawsStandIn(book)
    })
    const record = await GoodreadsCommand.recordImport({
      userId,
      importedAt: now,
      imported: created.length,
      completed,
      wished,
      pendingCovers,
      withoutCover: 0,
    })
    await startCoverChain(record, now)
    return { imported: created.length, completed, wished, pendingCovers: pendingCovers.length }
  }

  /** Seek the published covers of the books the last import wrote, a pass at a
   *  time: the app calls it again while its screen is open, and a book no source
   *  has keeps the app's typeset stand-in. Free sources only. Answers how many
   *  books are still waiting. */
  export const seekCovers = async (
    userId: UserId,
    now = new Date(),
  ): Promise<{ remaining: number; found: number }> => {
    const record = await GoodreadsQuery.lastImport(userId)
    if (!record || record.pendingCovers.length === 0) return { remaining: 0, found: 0 }
    const batch = record.pendingCovers.slice(0, COVERS_PER_PASS)
    let found = 0
    const missed: BookId[] = []
    await BookCommand.withLibraryWrites(userId, () =>
      eachWithAtMostInFlight(batch, COVERS_IN_FLIGHT, async (bookId) => {
        const book = await BookQuery.byId(userId, bookId)
        if (!book || !drawsStandIn(book)) return
        const cover = await BookQuery.coverOfBook({
          isbn13: book.isbn13,
          title: book.title,
          author: book.authors[0],
          volume: book.series?.volume,
          language: book.language ?? DEFAULT_BOOK_LANGUAGE,
        })
        if (!cover) {
          missed.push(bookId)
          // Remembered, so the book's page does not seek it again on opening.
          await BookCommand.edit(userId, bookId, { coverSoughtAt: now }, now)
          return
        }
        const edited = await BookCommand.edit(userId, bookId, { publishedCoverUrl: cover }, now)
        if (typeof edited === 'string')
          logger.warn('cover not written', { outcome: edited, bookId })
        else found += 1
      }),
    )
    // Written against the import as it is now: another pass may have sought
    // this batch, or further, since this one read it.
    const settled = await GoodreadsCommand.settleCoverPass(userId, batch, missed)
    return { remaining: settled?.pendingCovers.length ?? 0, found }
  }

  /** One link of a reader's cover chain, run by the task queue: passes until
   *  none is left or the time is spent, then, if covers remain, queues the next
   *  link. The chain starts at the import and ends with the list, so covers keep
   *  coming once the app is closed, and nothing runs when nobody imported.
   *
   *  Throws when the next link cannot be queued: the queue then retries this
   *  link, which finds the list where it stopped (a sought book has left it). */
  export const seekCoversInTheBackground = async (
    userId: UserId,
    budgetMs = NIGHTLY_BUDGET_MS,
    startedAt = Date.now(),
    now = new Date(),
  ): Promise<{ remaining: number; found: number; passes: number }> => {
    let remaining = 0
    let found = 0
    let passes = 0
    await GoodreadsCommand.markCoverChainActive(userId, now)
    do {
      const pass = await seekCovers(userId, now)
      passes += 1
      found += pass.found
      remaining = pass.remaining
    } while (remaining > 0 && Date.now() - startedAt < budgetMs)
    if (remaining > 0) {
      const record = await GoodreadsQuery.lastImport(userId)
      if (record) {
        await enqueueCoverLink(record, NEXT_LINK_DELAY_SECONDS, now)
        const queuedAt = new Date(now.getTime() + Date.now() - startedAt)
        await GoodreadsCommand.markCoverChainActive(userId, queuedAt)
      }
    }
    return { remaining, found, passes }
  }

  /** Start again the chain of every reader whose covers are still waiting: what
   *  the release that replaced the quarter-hourly pass runs once (migration 55),
   *  and what restarts a chain a failure ended. A chain that showed itself alive
   *  within `COVER_CHAIN_IDLE_MS` is left alone: a link running has shrunk the
   *  list, so a task named after it now would be a second chain. Answers how
   *  many were queued. */
  export const resumeEveryReadersCovers = async (now = new Date()): Promise<number> => {
    let started = 0
    for (const userId of await GoodreadsQuery.readersSeekingCovers()) {
      const record = await GoodreadsQuery.lastImport(userId)
      if (record && !chainRunning(record, now) && (await queueChain(record, now)) === 'enqueued')
        started += 1
    }
    return started
  }

  /** The last import, for the settings page. A reader looking at an import
   *  whose covers still wait restarts its chain should a failure have ended it;
   *  a chain alive within `COVER_CHAIN_IDLE_MS` is left alone. */
  export const lastImport = async (
    userId: UserId,
    now = new Date(),
  ): Promise<GoodreadsImport | undefined> => {
    const record = await GoodreadsQuery.lastImport(userId)
    if (record && !chainRunning(record, now)) await startCoverChain(record, now)
    return record
  }
}

/** Queue the next link of a reader's cover chain. Named after the import and
 *  how many covers it still waits for, so two asks for the same point of the
 *  same import (the import and the settings page before the link runs, a link
 *  asked twice for its successor) make one task, and each link's successor has
 *  a new name. The name does not hold while a link runs, since each of its
 *  passes shrinks the list: whoever restarts a chain checks first that none
 *  is alive (`chainRunning`). */
const enqueueCoverLink = (record: GoodreadsImport, delaySeconds: number, now = new Date()) =>
  enqueue({
    name: taskNameOf(
      'goodreads-covers',
      record.userId,
      record.importedAt.toISOString(),
      String(record.pendingCovers.length),
    ),
    path: COVER_PASS_PATH,
    body: { userId: record.userId },
    delaySeconds,
    now,
  })

/** Whether the reader's chain showed itself alive lately: a link running, or
 *  one queued and not yet run. */
const chainRunning = (record: GoodreadsImport, now: Date) =>
  record.coverChainActiveAt !== undefined &&
  now.getTime() - record.coverChainActiveAt.getTime() < COVER_CHAIN_IDLE_MS

/** Queue a chain's first link and mark the chain alive, so the settings page
 *  opened again before the link runs leaves it alone. */
const queueChain = async (record: GoodreadsImport, now: Date) => {
  const outcome = await enqueueCoverLink(record, 0, now)
  if (outcome !== 'no-queue') await GoodreadsCommand.markCoverChainActive(record.userId, now)
  return outcome
}

/** Start a reader's cover chain when covers wait. A queue that refuses is
 *  logged and stepped over: the books are in, and the app's own passes, while
 *  its import screen is open, seek the covers just the same. */
const startCoverChain = async (record: GoodreadsImport, now = new Date()) => {
  if (record.pendingCovers.length === 0) return
  try {
    await queueChain(record, now)
  } catch (error) {
    logger.warn('cover chain not started', { error, userId: record.userId })
  }
}
