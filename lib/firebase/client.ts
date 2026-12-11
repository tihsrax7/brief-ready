'use client';

import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type Auth,
  type User,
} from 'firebase/auth';

function getFirebaseConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();
  if (!apiKey || !projectId) return null;
  return {
    apiKey,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
    projectId,
  };
}

export function isFirebaseClientConfigured(): boolean {
  return getFirebaseConfig() !== null;
}

let cachedClientApp: FirebaseApp | null = null;

export function getFirebaseClientApp(): FirebaseApp | null {
  const cfg = getFirebaseConfig();
  if (!cfg) return null;
  if (cachedClientApp) return cachedClientApp;
  const existing = getApps()[0];
  cachedClientApp = existing ?? initializeApp(cfg);
  return cachedClientApp;
}

export function getFirebaseClientAuth(): Auth | null {
  const app = getFirebaseClientApp();
  if (!app) return null;
  return getAuth(app);
}

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  const auth = getFirebaseClientAuth();
  if (!auth) {
    cb(null);
    return () => {};
  }
  return onAuthStateChanged(auth, cb);
}

export async function signInWithGooglePopup(): Promise<User | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) throw new Error('Firebase Auth is not configured in this environment.');
  const provider = new GoogleAuthProvider();
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signInGuestOwner(): Promise<User | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) throw new Error('Firebase Auth is not configured in this environment.');
  const cred = await signInAnonymously(auth);
  return cred.user;
}

export async function signInEmailOwner(email: string, password: string): Promise<User | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) throw new Error('Firebase Auth is not configured in this environment.');
  const cred = await signInWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function registerEmailOwner(email: string, password: string): Promise<User | null> {
  const auth = getFirebaseClientAuth();
  if (!auth) throw new Error('Firebase Auth is not configured in this environment.');
  const cred = await createUserWithEmailAndPassword(auth, email, password);
  return cred.user;
}

export async function signOutOwner(): Promise<void> {
  const auth = getFirebaseClientAuth();
  if (!auth) return;
  await signOut(auth);
}

export async function getCurrentIdToken(): Promise<string | null> {
  const auth = getFirebaseClientAuth();
  if (!auth?.currentUser) return null;
  return auth.currentUser.getIdToken();
}
