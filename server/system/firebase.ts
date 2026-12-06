import { getApps, initializeApp } from 'firebase-admin/app'
import {
  DocumentReference,
  Firestore,
  getFirestore,
  Query,
  Transaction,
  WriteBatch,
} from 'firebase-admin/firestore'
import { meterFirestoreReads } from '~/system/read-meter'
import { meterFirestoreWrites } from '~/system/write-meter'

// Over gRPC, Firestore's own transport. REST was tried from 2026-11-10 (95498f1d):
// it spared a cold instance about 40 ms of CPU on its first read, but every
// answer is then JSON to parse, and a whole library is where that shows. Timed
// against production through the read-only observer, 490 books read whole in
// ~800 ms of wall time and ~1 s of CPU over REST against ~290 ms and ~0.4 s over
// gRPC, and the app opens on several such reads side by side on one vCPU. The
// `readMs` of the "operation served" lines tells whether production agrees.
if (getApps().length === 0) initializeApp()

export const db = () => getFirestore()

// The client exports `AggregateQuery` as a type only; its class is taken from
// an instance, which `count()` builds without any network call.
const AggregateQuery = Object.getPrototypeOf(db().collection('_').count()).constructor

meterFirestoreReads({ Firestore, Query, AggregateQuery, Transaction, DocumentReference })
meterFirestoreWrites({ WriteBatch })
