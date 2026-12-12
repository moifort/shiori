import type { Narrator, NarratorKey } from '~/domain/narrator/types'
import { db } from '~/system/firebase'
import { genericDataConverter, oneDocumentByKey } from '~/utils/firestore'

// A single global collection, as `authors` is: a narrator's face is a fact
// about the world with no reference to any reader, so one document serves
// everyone. It is never exposed through library sharing.
const narrators = () => db().collection('narrators').withConverter(genericDataConverter<Narrator>())

// `findManyByKeys`: one getAll for the Library tab's rail rather than a lookup
// per face, sharing the per-narrator memo with `findByKey` both ways.
//
// `revise`: a read-modify-write on the entry as it stands when the transaction
// runs: a page's catalogue call, a reader's correction and a portrait lookup
// write the same shared document, and none may write back a copy read before
// another landed. `revise` answers undefined to leave it as it is, which is
// then what comes back. The memo is dropped either way.
export const { findByKey, findManyByKeys, revise } = oneDocumentByKey<NarratorKey, Narrator>({
  collection: narrators,
  cacheKeyOf: (key) => `narrators:${key}`,
})
