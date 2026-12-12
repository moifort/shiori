import type { Author, AuthorKey, AuthorMiss } from '~/domain/author/types'
import { db } from '~/system/firebase'
import { genericDataConverter, oneDocumentByKey, withoutAbsentFields } from '~/utils/firestore'

// A single global collection, as `series` is. An author catalogue is a fact
// about the world with no reference to any reader, so one document serves
// everyone and the model call that produced it is paid once. It is never
// exposed through library sharing.
const authors = () => db().collection('authors').withConverter(genericDataConverter<Author>())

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
