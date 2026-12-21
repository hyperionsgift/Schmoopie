import fs from 'fs';
import path from 'path';
import {
  initializeApp,
  getApps,
  getApp,
  applicationDefault,
  cert,
  type App,
  type Credential,
} from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase-admin/firestore';
import { getStorage, type Storage } from 'firebase-admin/storage';

const PROJECT_ID =
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'schmoopie-shared-moments';
const STORAGE_BUCKET =
  process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET ||
  'schmoopie-shared-moments.firebasestorage.app';

let cachedApp: App | null = null;
let cachedDb: Firestore | null = null;
let cachedStorage: Storage | null = null;

function resolveAdminCredential(): Credential {
  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (serviceAccountJson) {
    return cert(JSON.parse(serviceAccountJson));
  }

  // On Cloud Run / Firebase App Hosting, always use the compute service account ADC
  const isCloudRuntime = Boolean(
    process.env.K_SERVICE ||
      process.env.FIREBASE_CONFIG ||
      process.env.GOOGLE_CLOUD_PROJECT
  );
  if (isCloudRuntime) {
    return applicationDefault();
  }

  // In local development, load the gitignored & apphosting-ignored local dev key if present
  const localKeyPath = path.join(process.cwd(), '.schmoopie-admin.local.json');
  if (fs.existsSync(localKeyPath)) {
    const raw = fs.readFileSync(localKeyPath, 'utf8');
    return cert(JSON.parse(raw));
  }

  return applicationDefault();
}

export function getAdminApp(): App {
  if (cachedApp) return cachedApp;
  if (getApps().length > 0) {
    cachedApp = getApp();
    return cachedApp;
  }

  cachedApp = initializeApp({
    credential: resolveAdminCredential(),
    projectId: PROJECT_ID,
    storageBucket: STORAGE_BUCKET,
  });

  return cachedApp;
}

export function getAdminAuth(): Auth {
  return getAuth(getAdminApp());
}

export function getAdminStorage(): Storage {
  if (cachedStorage) return cachedStorage;
  cachedStorage = getStorage(getAdminApp());
  return cachedStorage;
}

export function getAdminBucket() {
  return getAdminStorage().bucket(STORAGE_BUCKET);
}

export function getAdminDb(): Firestore {
  if (cachedDb) return cachedDb;
  const app = getAdminApp();
  try {
    cachedDb = initializeFirestore(app, { preferRest: true });
  } catch {
    cachedDb = getFirestore(app);
  }
  return cachedDb;
}

/**
 * Extracts and verifies a Firebase ID token from the Authorization: Bearer header.
 */
export async function verifyBearerToken(request: Request) {
  const authHeader = request.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return null;
  }
  try {
    return await getAdminAuth().verifyIdToken(match[1].trim(), true);
  } catch {
    return null;
  }
}
