import { describe, expect, test } from 'bun:test'
import { taskNameOf } from '~/system/cloud-tasks'

describe('task names', () => {
  test('the same parts give the same name, other parts another', () => {
    const name = taskNameOf('goodreads-covers', 'reader-1', '2026-12-09T10:00:00.000Z', '41')
    expect(name).toBe(taskNameOf('goodreads-covers', 'reader-1', '2026-12-09T10:00:00.000Z', '41'))
    expect(name).not.toBe(
      taskNameOf('goodreads-covers', 'reader-1', '2026-12-09T10:00:00.000Z', '1'),
    )
  })

  test('only holds what Cloud Tasks takes in a name', () => {
    expect(taskNameOf('a', 'b')).toMatch(/^[a-f0-9]{32}$/)
  })
})
