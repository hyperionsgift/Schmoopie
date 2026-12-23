import { NextResponse } from 'next/server';
import { getAdminAuth } from '@/lib/firebase-admin';

/**
 * Issues a short-lived Firebase custom token for the currently signed-in user
 * so the native Android/iOS app can open `/mobile-passkey-setup` in the system
 * browser (Chrome Custom Tab / ASWebAuthenticationSession) without forcing the
 * user to sign in again before registering a Passkey.
 */
export async function POST(request: Request) {
  try {
    const authHeader = request.headers.get('authorization') || '';
    const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!idToken) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const adminAuth = getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(idToken);
    const customToken = await adminAuth.createCustomToken(decoded.uid);

    return NextResponse.json({ customToken });
  } catch (err: any) {
    console.error('[passkey/setup-handoff] error:', err);
    return NextResponse.json(
      { error: err?.message || 'Could not start passkey setup handoff.' },
      { status: 500 }
    );
  }
}
