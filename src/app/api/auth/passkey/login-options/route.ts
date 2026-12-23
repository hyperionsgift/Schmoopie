import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import { resolveRpContext, savePasskeyChallenge } from '@/lib/passkey-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const forCurrentUser = Boolean(body?.forCurrentUser);

    let uid: string | null = null;
    let allowCredentials: Array<{ id: string; transports?: any }> | undefined;

    if (forCurrentUser) {
      const decoded = await verifyBearerToken(request);
      if (!decoded) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      uid = decoded.uid;
      const snap = await getAdminDb()
        .collection('passkeys')
        .where('uid', '==', decoded.uid)
        .get();
      if (snap.empty) {
        return NextResponse.json(
          { error: 'No biometric passkey is registered on this account yet.' },
          { status: 404 }
        );
      }
      allowCredentials = snap.docs.map((d) => ({
        id: d.id,
        transports: Array.isArray(d.data()?.transports) ? d.data().transports : undefined,
      }));
    }

    const { rpID } = resolveRpContext(request);
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
      ...(allowCredentials ? { allowCredentials } : {}),
    });

    const challengeId = await savePasskeyChallenge({
      challenge: options.challenge,
      type: 'login',
      uid,
      rpID,
    });

    return NextResponse.json({ challengeId, options });
  } catch (error: any) {
    console.error('[passkey/login-options] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not start biometric sign-in.' },
      { status: 500 }
    );
  }
}
