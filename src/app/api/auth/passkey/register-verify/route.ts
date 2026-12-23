import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import {
  consumePasskeyChallenge,
  encodePublicKey,
  resolveRpContext,
} from '@/lib/passkey-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const challengeId = typeof body?.challengeId === 'string' ? body.challengeId : '';
    const response = body?.response;
    const deviceLabel =
      typeof body?.deviceLabel === 'string' && body.deviceLabel.trim()
        ? body.deviceLabel.trim().slice(0, 60)
        : 'Biometric Passkey';

    if (!challengeId || !response) {
      return NextResponse.json({ error: 'Missing registration payload.' }, { status: 400 });
    }

    const challengeRecord = await consumePasskeyChallenge(challengeId, 'register', decoded.uid);
    if (!challengeRecord) {
      return NextResponse.json(
        { error: 'Registration challenge expired. Please try again.' },
        { status: 400 }
      );
    }

    const { expectedOrigins } = resolveRpContext(request);
    const verification = await verifyRegistrationResponse({
      response,
      expectedChallenge: challengeRecord.challenge,
      expectedOrigin: expectedOrigins,
      expectedRPID: challengeRecord.rpID,
      requireUserVerification: true,
    });

    if (!verification.verified || !verification.registrationInfo) {
      return NextResponse.json(
        { error: 'Could not verify biometric credential.' },
        { status: 400 }
      );
    }

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const now = Date.now();

    const record = {
      id: credential.id,
      uid: decoded.uid,
      publicKeyB64: encodePublicKey(credential.publicKey),
      counter: credential.counter,
      transports: Array.isArray(credential.transports) ? credential.transports : [],
      deviceLabel,
      credentialDeviceType,
      credentialBackedUp,
      createdAtMs: now,
      lastUsedAtMs: now,
    };

    await getAdminDb().collection('passkeys').doc(credential.id).set(record);

    return NextResponse.json({
      ok: true,
      passkey: {
        id: record.id,
        deviceLabel: record.deviceLabel,
        credentialDeviceType: record.credentialDeviceType,
        credentialBackedUp: record.credentialBackedUp,
        createdAtMs: record.createdAtMs,
        lastUsedAtMs: record.lastUsedAtMs,
      },
    });
  } catch (error: any) {
    console.error('[passkey/register-verify] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not verify biometric registration.' },
      { status: 400 }
    );
  }
}
