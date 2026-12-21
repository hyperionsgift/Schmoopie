import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import {
  AccountMergeConflictError,
  mergeAccountsOnServer,
} from '@/lib/account-merge-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const linkId = typeof body?.linkId === 'string' ? body.linkId.trim() : '';
    if (!linkId) {
      return NextResponse.json({ error: 'Missing link request ID.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const reqRef = adminDb.collection('account_link_requests').doc(linkId);
    const reqSnap = await reqRef.get();

    if (!reqSnap.exists) {
      return NextResponse.json({ error: 'Link request not found.' }, { status: 404 });
    }

    const data = reqSnap.data()!;
    if (data.status === 'completed') {
      return NextResponse.json({
        success: true,
        alreadyCompleted: true,
        phoneNumber: data.phoneNumber,
      });
    }

    if (typeof data.expiresAt === 'number' && Date.now() > data.expiresAt) {
      return NextResponse.json(
        { error: 'This verification link has expired. Please request a new link.' },
        { status: 410 }
      );
    }

    // Cryptographic ownership check: caller MUST be authenticated as the verified target email account
    const callerEmail = (decoded.email || '').toLowerCase();
    if (
      decoded.uid !== data.targetUid ||
      callerEmail !== String(data.targetEmail || '').toLowerCase() ||
      !decoded.email_verified
    ) {
      return NextResponse.json(
        {
          error:
            'Please verify using the exact email address that owns this Schmoopie account.',
        },
        { status: 403 }
      );
    }

    const result = await mergeAccountsOnServer({
      sourceUid: String(data.phoneUid),
      targetUid: String(data.targetUid),
      phoneNumber: String(data.phoneNumber),
    });

    await reqRef.update({
      status: 'completed',
      completedAt: FieldValue.serverTimestamp(),
      mergedDocsCount: result.mergedDocsCount,
    });

    return NextResponse.json({
      success: true,
      mergedDocsCount: result.mergedDocsCount,
      phoneNumber: result.phoneNumber,
    });
  } catch (error: any) {
    if (error instanceof AccountMergeConflictError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[complete-link] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not complete account merge. Please try again.' },
      { status: 500 }
    );
  }
}
