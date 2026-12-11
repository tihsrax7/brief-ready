import { applicationDefault, cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

let cachedApp: App | null = null;
/** Why the server could not start Firebase (an error code only, never a secret). */
let adminInitProblem: string | null = null;

export function getFirebaseAdminProblem(): string | null {
  return adminInitProblem;
}

function problemCode(e: unknown): string {
  if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code);
  return e instanceof Error ? e.name : 'unknown';
}

function parseServiceAccount(): Record<string, string> | null {
  let raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  // Tolerate the JSON pasted with wrapping quotes, or base64-encoded.
  if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"') && !raw.startsWith('"{'))) {
    raw = raw.slice(1, -1);
  }
  if (!raw.startsWith('{')) {
    try {
      const decoded = Buffer.from(raw, 'base64').toString('utf-8').trim();
      if (decoded.startsWith('{')) raw = decoded;
    } catch {
      // keep raw
    }
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    if (parsed && typeof parsed.project_id === 'string' && typeof parsed.private_key === 'string') {
      return {
        ...parsed,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
    adminInitProblem = 'service-account-missing-fields';
    return null;
  } catch {
    adminInitProblem = 'service-account-not-valid-json';
    return null;
  }
}

export function isFirebaseAdminConfigured(): boolean {
  if (process.env.FIREBASE_ADMIN_DISABLED?.trim().toLowerCase() === 'true') {
    return false;
  }
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim() ||
      process.env.FIRESTORE_EMULATOR_HOST?.trim(),
  );
}

export function getFirebaseAdminApp(): App | null {
  if (!isFirebaseAdminConfigured()) return null;
  if (cachedApp) return cachedApp;
  try {
    const existing = getApps()[0];
    if (existing) {
      cachedApp = existing;
      return cachedApp;
    }

    const serviceAccount = parseServiceAccount();
    const projectId =
      serviceAccount?.project_id ||
      process.env.FIREBASE_PROJECT_ID?.trim() ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim();

    if (serviceAccount) {
      cachedApp = initializeApp({
        credential: cert(serviceAccount as Parameters<typeof cert>[0]),
        ...(projectId ? { projectId } : {}),
      });
      adminInitProblem = null;
      return cachedApp;
    }
    // A service account was given but could not be read: do not fall back to machine credentials.
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim()) return null;

    cachedApp = initializeApp({
      credential: applicationDefault(),
      ...(projectId ? { projectId } : {}),
    });
    return cachedApp;
  } catch (e) {
    adminInitProblem = `init-failed:${problemCode(e)}`;
    return null;
  }
}

export function getAdminFirestore(): Firestore | null {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  try {
    return getFirestore(app);
  } catch (e) {
    adminInitProblem = `firestore-failed:${problemCode(e)}`;
    return null;
  }
}

export function getAdminAuth(): Auth | null {
  const app = getFirebaseAdminApp();
  if (!app) return null;
  return getAuth(app);
}

export type VerifiedOwner = {
  uid: string;
  email?: string;
  isAnonymous: boolean;
};

export type OwnerTokenVerifier = (idToken: string) => Promise<VerifiedOwner | null>;

export const verifyFirebaseOwnerToken: OwnerTokenVerifier = async (idToken: string) => {
  const auth = getAdminAuth();
  if (!auth || !idToken) return null;
  try {
    const decoded = await auth.verifyIdToken(idToken, true);
    return {
      uid: decoded.uid,
      ...(decoded.email ? { email: decoded.email } : {}),
      isAnonymous: decoded.firebase?.sign_in_provider === 'anonymous',
    };
  } catch {
    return null;
  }
};
