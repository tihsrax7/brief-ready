import { getAdminFirestore, isFirebaseAdminConfigured } from '../firebase/admin';
import { FirestoreCollabStore } from './firestore-store';
import type { CollabStore } from './store';

let overrideStore: CollabStore | null = null;
let cachedFirestoreStore: CollabStore | null = null;

/** Test hook: injects an isolated store (e.g. MemoryCollabStore) in Vitest suites. */
export function setCollabStoreForTests(store: CollabStore | null): void {
  overrideStore = store;
}

export function isCloudCollabConfigured(): boolean {
  return Boolean(overrideStore) || isFirebaseAdminConfigured();
}

export function getCollabStore(): CollabStore | null {
  if (overrideStore) return overrideStore;
  if (cachedFirestoreStore) return cachedFirestoreStore;
  const db = getAdminFirestore();
  if (!db) return null;
  cachedFirestoreStore = new FirestoreCollabStore(db);
  return cachedFirestoreStore;
}
