import { NextResponse } from 'next/server';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminAuth } from '@/lib/firebase-admin';
import {
  AccountMergeConflictError,
  mergeAccountsOnServer,
} from '@/lib/account-merge-server';

export const runtime = 'nodejs';

/**
 * Allows the super-admin to directly merge a duplicate phone-only account (`sourceUid`)
 * into a primary account (`targetUid`), migrating data and attaching the phone number.
 */
export async function POST(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const body = await request.json().catch(() => null);
    const sourceUid = typeof body?.sourceUid === 'string' ? body.sourceUid.trim() : '';
    const targetUid = typeof body?.targetUid === 'string' ? body.targetUid.trim() : '';

    if (!sourceUid || !targetUid || sourceUid === targetUid) {
      return NextResponse.json(
        { error: 'Choose two distinct accounts (source phone account and target primary account).' },
        { status: 400 }
      );
    }

    const adminAuth = getAdminAuth();
    const sourceAuth = await adminAuth.getUser(sourceUid);
    if (!sourceAuth.phoneNumber) {
      return NextResponse.json(
        { error: 'The source account must have a phone number to merge.' },
        { status: 400 }
      );
    }

    const result = await mergeAccountsOnServer({
      sourceUid,
      targetUid,
      phoneNumber: sourceAuth.phoneNumber,
    });

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    if (error instanceof AccountMergeConflictError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('[admin/merge POST] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not merge accounts.' },
      { status: 500 }
    );
  }
}
