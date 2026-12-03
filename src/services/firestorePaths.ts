import {
  collection,
  doc,
  type Firestore,
  type CollectionReference,
  type DocumentReference,
} from 'firebase/firestore';
import { db } from '@/config/firebase';

export const PERTEMUAN9_ROOT_COLLECTION = 'pertemuan9Data';
export const PERTEMUAN9_APP_DOC = 'app';

// Backward-compatible aliases pointing strictly to pertemuan9Data/app
export const PERTEMUAN8_ROOT_COLLECTION = PERTEMUAN9_ROOT_COLLECTION;
export const PERTEMUAN8_APP_DOC = PERTEMUAN9_APP_DOC;
export const SPRINT2_ROOT_COLLECTION = PERTEMUAN9_ROOT_COLLECTION;
export const SPRINT2_APP_DOC = PERTEMUAN9_APP_DOC;

export type P9SubCollection =
  | 'users'
  | 'courses'
  | 'courseAssignments'
  | 'laboratories'
  | 'labMemberships'
  | 'classes'
  | 'enrollments'
  | 'sessions'
  | 'roomBookings'
  | 'attendance'
  | 'leaveRequests'
  | 'bills'
  | 'payments'
  | 'notifications'
  | 'deviceTokens'
  | 'notificationOutbox'
  | 'invitations'
  | 'auditLogs';

export type P8SubCollection = P9SubCollection;
export type Sprint2SubCollection = P9SubCollection;

/**
 * Returns a typed CollectionReference pointing to:
 * /pertemuan9Data/app/{subCollection}
 */
export function getP9Collection(
  subCollection: P9SubCollection,
  database: Firestore = db
): CollectionReference {
  return collection(database, PERTEMUAN9_ROOT_COLLECTION, PERTEMUAN9_APP_DOC, subCollection);
}

/**
 * Returns a typed DocumentReference pointing to:
 * /pertemuan9Data/app/{subCollection}/{docId}
 */
export function getP9Doc(
  subCollection: P9SubCollection,
  docId: string,
  database: Firestore = db
): DocumentReference {
  return doc(database, PERTEMUAN9_ROOT_COLLECTION, PERTEMUAN9_APP_DOC, subCollection, docId);
}

export const getP8Collection = getP9Collection;
export const getP8Doc = getP9Doc;
export const getSprint2Collection = getP9Collection;
export const getSprint2Doc = getP9Doc;
