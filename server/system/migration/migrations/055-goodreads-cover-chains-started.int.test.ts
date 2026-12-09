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

const { goodreadsCoverChainsStarted } = await import(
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
})
