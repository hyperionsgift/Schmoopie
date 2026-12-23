import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import {
  PASSKEY_RP_NAME,
  resolveRpContext,
  savePasskeyChallenge,
} from '@/lib/passkey-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { rpID } = resolveRpContext(request);
    const adminDb = getAdminDb();

    const [userSnap, existingSnap] = await Promise.all([
      adminDb.collection('users').doc(decoded.uid).get(),
      adminDb.collection('passkeys').where('uid', '==', decoded.uid).get(),
    ]);

    const userData = userSnap.data() || {};
    const userName =
      (typeof userData.email === 'string' && userData.email) ||
      (typeof decoded.email === 'string' && decoded.email) ||
      (typeof userData.phoneNumber === 'string' && userData.phoneNumber) ||
      decoded.uid;
    const userDisplayName =
      (typeof userData.name === 'string' && userData.name.trim()) || userName;

    const excludeCredentials = existingSnap.docs.map((d) => ({
      id: d.id,
      transports: Array.isArray(d.data()?.transports) ? d.data().transports : undefined,
    }));

    const options = await generateRegistrationOptions({
      rpName: PASSKEY_RP_NAME,
      rpID,
      userID: Buffer.from(decoded.uid, 'utf8'),
      userName,
      userDisplayName,
      attestationType: 'none',
      excludeCredentials,
      authenticatorSelection: {
        authenticatorAttachment: 'platform',
        residentKey: 'required',
        userVerification: 'required',
      },
    });

    const challengeId = await savePasskeyChallenge({
      challenge: options.challenge,
      type: 'register',
      uid: decoded.uid,
      rpID,
    });

    return NextResponse.json({ challengeId, options });
  } catch (error: any) {
    console.error('[passkey/register-options] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not start biometric registration.' },
      { status: 500 }
    );
  }
}
