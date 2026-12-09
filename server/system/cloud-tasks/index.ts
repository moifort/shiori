import { createHash } from 'node:crypto'
import { config } from '~/system/config'
import { cloudPlatformAccessToken } from '~/system/google-token'
import { createLogger } from '~/system/logger'

const logger = createLogger('cloud-tasks')

/** What becomes of a task asked for: queued, already queued under the same
 *  name (a second ask for the same work is a no-op), or not queued because this
 *  server has no queue (a dev server, a test). */
export type Enqueued = 'enqueued' | 'already-enqueued' | 'no-queue'

/** A task name the queue deduplicates on: the same parts always give the same
 *  name, so two asks for the same work make one task. Hashed, as Cloud Tasks
 *  asks, so names do not share a prefix that would crowd one shard. */
export const taskNameOf = (...parts: string[]): string =>
  createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 32)

/** Queue a POST of `body` to `path` on this server, after `delaySeconds`.
 *
 *  The queue itself (infra/tasks.tf) routes every task to the function's own
 *  URI and adds the admin bearer, so no secret is written into a task; the URL
 *  given here is only what a task would fall back to without that routing. A
 *  task runs for up to the function's 180 s, and the queue retries it with
 *  backoff when the route answers an error. */
export const enqueue = async ({
  name,
  path,
  body,
  delaySeconds = 0,
  now = new Date(),
}: {
  name: string
  path: string
  body: unknown
  delaySeconds?: number
  now?: Date
}): Promise<Enqueued> => {
  const { coverTasksQueue: queue, selfUrl } = config()
  if (!queue || !selfUrl) {
    if (!import.meta.dev) logger.warn('no task queue configured', { path })
    return 'no-queue'
  }
  const response = await fetch(`https://cloudtasks.googleapis.com/v2/${queue}/tasks`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await cloudPlatformAccessToken()}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      task: {
        name: `${queue}/tasks/${name}`,
        scheduleTime: new Date(now.getTime() + delaySeconds * 1000).toISOString(),
        dispatchDeadline: '180s',
        httpRequest: {
          httpMethod: 'POST',
          url: `${selfUrl}${path}`,
          headers: { 'content-type': 'application/json' },
          body: Buffer.from(JSON.stringify(body)).toString('base64'),
        },
      },
    }),
    signal: AbortSignal.timeout(10_000),
  })
  // A task of that name exists, or ran within the hour: the work is in hand.
  if (response.status === 409) return 'already-enqueued'
  if (!response.ok) throw new Error(`Cloud Tasks answered ${response.status}`)
  return 'enqueued'
}
