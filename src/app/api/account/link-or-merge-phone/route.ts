import { NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin';
import {
  AccountMergeConflictError,
  mergeAccountsOnServer,
} from '@/lib/account-merge-server';

export const runtime = 'nodejs';

/**
 * Allows an authenticated Email/Google user to verify a 6-digit SMS OTP and either
 * link a brand-new phone number OR automatically merge a duplicate phone-only account
 * (solving Firebase's `auth/credential-already-in-use` collision cleanly).
 */
export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const sessionInfo = typeof body?.sessionInfo === 'string' ? body.sessionInfo.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.replace(/\D/g, '') : '';

    if (!sessionInfo || code.length < 6) {
      return NextResponse.json(
        { error: 'Please enter the full 6-digit SMS verification code.' },
        { status: 400 }
      );
    }

    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: 'Server Firebase API key is not configured.' },
        { status: 500 }
      );
    }

    // Verify the SMS OTP directly with Firebase Identity Toolkit to prove phone ownership
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionInfo, code }),
      }
    );

    const verifyData = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !verifyData.localId || !verifyData.phoneNumber) {
      const fbMsg = verifyData?.error?.message || '';
      let message = 'Invalid or expired verification code. Please try again.';
      if (fbMsg.includes('INVALID_CODE')) {
        message = 'That 6-digit code does not match. Please double-check your SMS.';
      } else if (fbMsg.includes('SESSION_EXPIRED')) {
        message = 'That verification code expired. Please request a new SMS code.';
      }
      return NextResponse.json({ error: message }, { status: 400 });
    }

    const phoneUid = String(verifyData.localId);
    const verifiedPhone = String(verifyData.phoneNumber);

    const result = await mergeAccountsOnServer({
      sourceUid: phoneUid,
      targetUid: decoded.uid,
      phoneNumber: verifiedPhone,
    });

    return NextResponse.json({
      success: true,
      mergedDuplicateAccount: phoneUid !== decoded.uid,
      mergedDocsCount: result.mergedDocsCount,
      phoneNumber: result.phoneNumber,
    });
  } catch (error: any) {
    if (error instanceof AccountMergeConflictError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[link-or-merge-phone] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not link phone number right now.' },
      { status: 500 }
    );
  }
}
