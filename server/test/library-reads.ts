import type { UserId } from '~/domain/shared/types'
import type { FakeFirestore } from '~/test/fake-firestore'

/** Whether the current request has read the reader's whole library, synopses
 *  and all: asking for it again is then free, while a request that read only
 *  the shelf pays one query for it. Imported late, after the test's mocks. */
export const holdsWholeLibrary = async (fake: FakeFirestore, userId: UserId): Promise<boolean> => {
  const { BookQuery } = await import('~/domain/book/query')
  const before = fake.queryReads
  await BookQuery.all(userId)
  return fake.queryReads === before
}
