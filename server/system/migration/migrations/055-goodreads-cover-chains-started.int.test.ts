import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { BookId } from '~/domain/book/types'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

let queued: { name: string; body: unknown }[] = []
const { taskNameOf } = await import('~/system/cloud-tasks')
mock.module('~/system/cloud-tasks', () => ({
  taskNameOf,
  enqueue: async (task: { name: string; body: unknown }) => {
    if (queued.some((held) => held.name === task.name)) return 'already-enqueued'
    queued.push(task)
    return 'enqueued'
  },
}))

const { goodreadsCoverChainsStarted, startedOnceTheQueueAnswers } = await import(
  '~/system/migration/migrations/055-goodreads-cover-chains-started'
)
const { GoodreadsCommand } = await import('~/domain/goodreads/command')

const importOf = (userId: string, pendingCovers: string[]) =>
  GoodreadsCommand.recordImport({
    userId: userId as UserId,
    importedAt: new Date('2026-12-01T10:00:00Z'),
    imported: pendingCovers.length,
    completed: 0,
    wished: 0,
    pendingCovers: pendingCovers as BookId[],
    withoutCover: 0,
  })

beforeEach(() => {
  resetFakeFirestore()
  queued = []
})

describe('migration 55: Goodreads cover chains started', () => {
  test('starts one chain per reader whose covers wait, and none twice', async () => {
    await importOf('waiting', ['book-1', 'book-2'])
    await importOf('done', [])

    const run = goodreadsCoverChainsStarted.migrate({ db: fakeDb() as never })
    expect(await run).toEqual({ ok: true, transformed: 1 })
    expect(queued.map((task) => task.body)).toEqual([{ userId: 'waiting' }])

    expect(await goodreadsCoverChainsStarted.migrate({ db: fakeDb() as never })).toEqual({
      ok: true,
      transformed: 0,
    })
  })

  test('retries while the queue refuses, as a fresh IAM grant settles', async () => {
    let calls = 0
    const start = async () => {
      calls += 1
      if (calls < 3) throw new Error('Cloud Tasks answered 403')
      return 7
    }
    expect(await startedOnceTheQueueAnswers(start, 0)).toBe(7)
    expect(calls).toBe(3)
  })

  test('gives up after its last attempt, so the deploy fails loudly', async () => {
    const start = async (): Promise<number> => {
      throw new Error('Cloud Tasks answered 403')
    }
    await expect(startedOnceTheQueueAnswers(start, 0, 2)).rejects.toThrow('403')
  })
})
