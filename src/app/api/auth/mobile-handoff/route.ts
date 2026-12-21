import { NextResponse } from 'next/server';
import { getAdminAuth, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * Mints a short-lived Firebase Custom Token for an already-authenticated user
 * (verified via Google Sign-In inside Chrome Custom Tabs) so the native Android
 * WebView can seamlessly establish the exact same Firebase Auth session.
 */
export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const isVerifiedGoogle =
      decoded.firebase?.sign_in_provider === 'google.com' &&
      Boolean(decoded.email_verified);

    const customToken = await getAdminAuth().createCustomToken(
      decoded.uid,
      isVerifiedGoogle ? { mobileGoogleAuth: true } : undefined
    );
    return NextResponse.json({ customToken });
  } catch (error: any) {
    console.error('[mobile-handoff] Error minting custom token:', error);
    return NextResponse.json(
      { error: 'Unable to hand off Google sign-in to the app right now.' },
      { status: 500 }
    );
  }
}
