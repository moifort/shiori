import { GoodreadsUseCase } from '~/domain/goodreads/use-case'
import { UserId } from '~/domain/shared/primitives'

/** A link of a reader's Goodreads cover chain, called by the Cloud Tasks queue
 *  `goodreads-covers` with `{ userId }`: the import queues the first, each link
 *  the next while covers remain, so the covers keep coming once the app is
 *  closed and nothing runs when nobody imported.
 *
 *  Called with no reader, it restarts the chain of every reader whose covers
 *  still wait (what a chain a failure ended needs once the cause is fixed).
 *
 *  Admin-token gated like every `/admin/` route: the queue adds the bearer.
 *  Idempotent: a book whose cover was sought has left the list. A failure
 *  answers an error, so the queue retries the link with backoff. */
export default defineEventHandler(async (event) => {
  const body = (await readBody<{ userId?: string } | undefined>(event)) ?? {}
  if (!body.userId) return { resumed: await GoodreadsUseCase.resumeEveryReadersCovers() }
  return GoodreadsUseCase.seekCoversInTheBackground(UserId(body.userId))
})
