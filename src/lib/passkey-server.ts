import { getAdminDb } from '@/lib/firebase-admin';

const ALLOWED_HOSTS: Record<string, string> = {
  'schmoopie.app': 'schmoopie.app',
  'www.schmoopie.app': 'schmoopie.app',
  'studio--schmoopie-shared-moments.us-central1.hosted.app':
    'studio--schmoopie-shared-moments.us-central1.hosted.app',
  localhost: 'localhost',
  '127.0.0.1': '127.0.0.1',
};

export const PASSKEY_RP_NAME = 'Schmoopie';

export function resolveRpContext(request: Request): {
  rpID: string;
  expectedOrigins: string[];
} {
  const originHeader = request.headers.get('origin') || '';
  const forwardedHost = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    .trim();
  const forwardedProto = (request.headers.get('x-forwarded-proto') || 'https')
    .split(',')[0]
    .trim();

  let candidateUrl: URL | null = null;
  try {
    if (originHeader) {
      candidateUrl = new URL(originHeader);
    } else if (forwardedHost) {
      candidateUrl = new URL(`${forwardedProto}://${forwardedHost}`);
    }
  } catch {
    candidateUrl = null;
  }

  const host = candidateUrl?.hostname?.toLowerCase() || 'schmoopie.app';
  const rpID = ALLOWED_HOSTS[host] || 'schmoopie.app';

  const expectedOrigins = new Set<string>([
    'https://schmoopie.app',
    'https://www.schmoopie.app',
    'https://studio--schmoopie-shared-moments.us-central1.hosted.app',
  ]);
  if (candidateUrl && ALLOWED_HOSTS[host]) {
    expectedOrigins.add(candidateUrl.origin);
  }

  return { rpID, expectedOrigins: Array.from(expectedOrigins) };
}

export function encodePublicKey(key: Uint8Array): string {
  return Buffer.from(key).toString('base64url');
}

export function decodePublicKey(b64url: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(b64url, 'base64url');
  const ab = new ArrayBuffer(buf.length);
  const view = new Uint8Array(ab);
  view.set(buf);
  return view;
}

export async function savePasskeyChallenge(params: {
  challenge: string;
  type: 'register' | 'login';
  uid?: string | null;
  rpID: string;
}): Promise<string> {
  const db = getAdminDb();
  const docRef = db.collection('passkey_challenges').doc();
  const now = Date.now();
  await docRef.set({
    challenge: params.challenge,
    type: params.type,
    uid: params.uid || null,
    rpID: params.rpID,
    createdAtMs: now,
    expiresAtMs: now + 5 * 60 * 1000, // 5 minutes
  });
  return docRef.id;
}

export async function consumePasskeyChallenge(
  challengeId: string,
  expectedType: 'register' | 'login',
  expectedUid?: string | null
): Promise<{ challenge: string; rpID: string } | null> {
  if (!challengeId || typeof challengeId !== 'string') return null;
  const db = getAdminDb();
  const ref = db.collection('passkey_challenges').doc(challengeId);
  const snap = await ref.get();
  if (!snap.exists) return null;

  // Single-use: always delete immediately
  await ref.delete().catch(() => {});

  const data = snap.data() as Record<string, any>;
  if (data.type !== expectedType) return null;
  if (typeof data.expiresAtMs !== 'number' || Date.now() > data.expiresAtMs) return null;
  if (expectedUid && data.uid && data.uid !== expectedUid) return null;
  if (typeof data.challenge !== 'string' || !data.challenge) return null;

  return {
    challenge: data.challenge,
    rpID: typeof data.rpID === 'string' ? data.rpID : 'schmoopie.app',
  };
}
