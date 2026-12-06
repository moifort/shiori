import { beforeEach, describe, expect, mock, test } from 'bun:test'
import type { UserId } from '~/domain/shared/types'
import { fakeDb, resetFakeFirestore } from '~/test/fake-firestore'

mock.module('~/system/firebase', () => ({ db: fakeDb }))

const { FriendshipCommand } = await import('~/domain/friendship/command')

const reader = 'reader-1' as UserId
const DAY_MS = 86_400_000
const NOW = new Date('2026-09-22T10:00:00.000Z')

let fake = resetFakeFirestore()

beforeEach(() => {
  fake = resetFakeFirestore()
})

describe('inviting a friend', () => {
  test('hands out the invitation still standing', async () => {
    const first = await FriendshipCommand.invite(reader, NOW)

    expect(await FriendshipCommand.invite(reader, new Date(NOW.getTime() + DAY_MS))).toEqual(first)
  })

  // Nothing reads a lapsed invitation again, and each one left behind would
  // add a read to every later invitation.
  test('sweeps the lapsed invitations when it writes a fresh one', async () => {
    const lapsed = await FriendshipCommand.invite(reader, NOW)

    const fresh = await FriendshipCommand.invite(reader, new Date(NOW.getTime() + 30 * DAY_MS))

    expect(fresh.code).not.toBe(lapsed.code)
    expect(fake.data('friend-invitations', lapsed.code)).toBeNull()
    expect(fake.data('friend-invitations', fresh.code)).not.toBeNull()
  })
})

describe('taking an invitation up', () => {
  const friend = 'reader-2' as UserId
  const stranger = 'reader-3' as UserId

  const friendshipsOf = (userId: UserId) =>
    [...fake.snapshot('friendships').values()].filter((entry) =>
      (entry.userIds as UserId[]).includes(userId),
    )

  test('makes the two readers friends and spends the code', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)

    const friendship = await FriendshipCommand.accept(friend, code, NOW)

    expect(friendship).toMatchObject({ userIds: [reader, friend].sort() })
    expect(fake.data('friend-invitations', code)).toBeNull()
  })

  // A forwarded link tapped by two people at the same moment must open the
  // library once: the second reader finds the code already spent.
  test('opens nothing twice when two readers take the same code at once', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)

    const answers = await Promise.all([
      FriendshipCommand.accept(friend, code, NOW),
      FriendshipCommand.accept(stranger, code, NOW),
    ])

    expect(friendshipsOf(reader)).toHaveLength(1)
    expect(answers.filter((answer) => answer === 'not-found')).toHaveLength(1)
    expect(fake.data('friend-invitations', code)).toBeNull()
  })

  // The code is the only key to the invitation: once spent, even a double tap
  // by the same reader finds nothing, and the friendship is made once.
  test('makes one friendship when the same reader accepts twice at once', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)

    const [first, second] = await Promise.all([
      FriendshipCommand.accept(friend, code, NOW),
      FriendshipCommand.accept(friend, code, NOW),
    ])

    expect(friendshipsOf(reader)).toHaveLength(1)
    expect(first).toMatchObject({ userIds: [reader, friend].sort() })
    expect(second).toBe('not-found')
  })

  test('answers the existing friendship on a fresh code from the same inviter', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)
    const first = await FriendshipCommand.accept(friend, code, NOW)
    const later = new Date(NOW.getTime() + 30 * DAY_MS)
    const { code: again } = await FriendshipCommand.invite(reader, later)

    expect(await FriendshipCommand.accept(friend, again, later)).toEqual(first)
    expect(fake.data('friend-invitations', again)).toBeNull()
    expect(friendshipsOf(reader)).toHaveLength(1)
  })

  test('reads two documents and runs no query', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)
    const docReads = fake.docReads
    const queryReads = fake.queryReads

    await FriendshipCommand.accept(friend, code, NOW)

    expect(fake.docReads - docReads).toBe(2)
    expect(fake.queryReads - queryReads).toBe(0)
  })

  test('removes an expired invitation and says so', async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)
    const later = new Date(NOW.getTime() + 8 * DAY_MS)

    expect(await FriendshipCommand.accept(friend, code, later)).toBe('expired')
    expect(fake.data('friend-invitations', code)).toBeNull()
    expect(friendshipsOf(reader)).toHaveLength(0)
  })

  test("refuses the reader's own invitation and leaves it standing", async () => {
    const { code } = await FriendshipCommand.invite(reader, NOW)

    expect(await FriendshipCommand.accept(reader, code, NOW)).toBe('own-invitation')
    expect(fake.data('friend-invitations', code)).not.toBeNull()
  })

  test('answers not-found for an unknown code', async () => {
    expect(await FriendshipCommand.accept(friend, 'ZZZZZZZZ', NOW)).toBe('not-found')
  })
})
