import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import {
  consumePasskeyChallenge,
  decodePublicKey,
  resolveRpContext,
} from '@/lib/passkey-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => null);
    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : '';
    const response = body?.response;
    const unlockOnly = Boolean(body?.unlockOnly);

    if (!challengeId || !response?.id) {
      return NextResponse.json({ error: 'Missing authentication payload.' }, { status: 400 });
    }

    const challengeRecord = await consumePasskeyChallenge(challengeId, 'login');
    if (!challengeRecord) {
      return NextResponse.json(
        { error: 'Sign-in challenge expired. Please try again.' },
        { status: 400 }
      );
    }

    const adminDb = getAdminDb();
    const passkeyRef = adminDb.collection('passkeys').doc(String(response.id));
    const passkeySnap = await passkeyRef.get();
    if (!passkeySnap.exists) {
      return NextResponse.json(
        { error: 'This biometric passkey is no longer linked to a Schmoopie account.' },
        { status: 404 }
      );
    }

    const passkeyData = passkeySnap.data() as Record<string, any>;
    const uid = String(passkeyData.uid || '');
    if (!uid || !passkeyData.publicKeyB64) {
      return NextResponse.json({ error: 'Invalid stored passkey record.' }, { status: 400 });
    }

    const { expectedOrigins } = resolveRpContext(request);
    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: challengeRecord.rpID,
      requireUserVerification: true,
      credential: {
        id: passkeySnap.id,
        publicKey: decodePublicKey(passkeyData.publicKeyB64),
        counter: Number(passkeyData.counter || 0),
        transports: Array.isArray(passkeyData.transports) ? passkeyData.transports : undefined,
      },
    });

    if (!verification.verified) {
      return NextResponse.json(
        { error: 'Biometric verification failed. Please try again.' },
        { status: 401 }
      );
    }

    await passkeyRef
      .update({
        counter: verification.authenticationInfo.newCounter,
        lastUsedAtMs: Date.now(),
      })
      .catch(() => {});

    if (unlockOnly) {
      return NextResponse.json({ verified: true, uid });
    }

    const customToken = await getAdminAuth().createCustomToken(uid, {
      authMethod: 'passkey',
    });

    return NextResponse.json({
      verified: true,
      uid,
      customToken,
    });
  } catch (error: any) {
    console.error('[passkey/login-verify] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Biometric sign-in failed.' },
      { status: 400 }
    );
  }
}
