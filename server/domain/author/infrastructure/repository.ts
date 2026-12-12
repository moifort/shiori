import type { Author, AuthorKey, AuthorMiss } from '~/domain/author/types'
import { db } from '~/system/firebase'
import { genericDataConverter, oneDocumentByKey, withoutAbsentFields } from '~/utils/firestore'

// A single global collection, as `series` is. An author catalogue is a fact
// about the world with no reference to any reader, so one document serves
// everyone and the model call that produced it is paid once. It is never
// exposed through library sharing.
const authors = () => db().collection('authors').withConverter(genericDataConverter<Author>())

// `findManyByKeys`: one getAll for a page of the Authors tab rather than a
// lookup per row, sharing the per-author memo with `findByKey` both ways.
//
// `revise`: drops the memoized absence, so the page that built the catalogue
// reads it back in the same request. A read-modify-write on the entry as it
// stands when the transaction runs: a page's catalogue call, a reader's
// correction and a portrait lookup write the same shared document, and none
// may write back a copy read before another landed. `revise` answers undefined
// to leave it as it is, which is then what comes back. The memo is dropped
// either way.
export const { findByKey, findManyByKeys, revise } = oneDocumentByKey<AuthorKey, Author>({
  collection: authors,
  cacheKeyOf: (key) => `authors:${key}`,
})

const misses = () =>
  db().collection('author-misses').withConverter(genericDataConverter<AuthorMiss>())

export const findMiss = async (key: AuthorKey): Promise<AuthorMiss | undefined> =>
  (await misses().doc(key).get()).data()

export const saveMiss = async (miss: AuthorMiss): Promise<void> => {
  await misses().doc(miss.key).set(withoutAbsentFields(miss))
}
