import { NextResponse } from 'next/server';
import { getAdminAuth, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const rawEmail = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      return NextResponse.json({ error: 'Invalid email address.' }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    try {
      const existingUser = await adminAuth.getUserByEmail(rawEmail);
      if (existingUser.uid === decoded.uid) {
        return NextResponse.json({
          exists: false,
          isSelf: true,
          providers: existingUser.providerData.map((p) => p.providerId),
        });
      }

      const providers = existingUser.providerData.map((p) => p.providerId);
      const firstName = existingUser.displayName?.trim().split(/\s+/)[0] || null;

      return NextResponse.json({
        exists: true,
        isSelf: false,
        providers,
        hasPhoneAlready: Boolean(existingUser.phoneNumber),
        firstName,
      });
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found') {
        return NextResponse.json({ exists: false, isSelf: false, providers: [] });
      }
      throw err;
    }
  } catch (error: any) {
    console.error('[check-email] Error:', error);
    return NextResponse.json(
      { error: 'Unable to check account right now. Please try again.' },
      { status: 500 }
    );
  }
}
