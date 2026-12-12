import type { Narrator, NarratorKey } from '~/domain/narrator/types'
import { db } from '~/system/firebase'
import { genericDataConverter, oneDocumentByKey } from '~/utils/firestore'

// A single global collection, as `authors` is: a narrator's face is a fact
// about the world with no reference to any reader, so one document serves
// everyone. It is never exposed through library sharing.
const narrators = () => db().collection('narrators').withConverter(genericDataConverter<Narrator>())

export const { findByKey, findManyByKeys, revise } = oneDocumentByKey<NarratorKey, Narrator>({
  collection: narrators,
  cacheKeyOf: (key) => `narrators:${key}`,
})
