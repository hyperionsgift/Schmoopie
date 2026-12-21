import { NextResponse } from 'next/server';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import {
  getCoupleVaultStatus,
  purgeCoupleVaultByPairKey,
  purgeCoupleVaultsForUser,
  requestOrCompleteVaultRestore,
} from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

/**
 * GET /api/couple/vault
 * Returns reunion vault status (if currently re-paired) and any archived vaults involving caller.
 */
export async function GET(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const status = await getCoupleVaultStatus(decoded.uid);
    return NextResponse.json(status);
  } catch (error: any) {
    console.error('[api/couple/vault GET] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not check archived vault status.' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/couple/vault
 * Request or confirm mutual reunion restore for the currently paired couple.
 */
export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await requestOrCompleteVaultRestore(decoded.uid);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('[api/couple/vault POST] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not restore archived vault.' },
      { status: 400 }
    );
  }
}

/**
 * DELETE /api/couple/vault?pairKey=... OR ?all=true
 * Irreversibly nukes a specific vault belonging to the caller, or ALL vaults on account deletion.
 */
export async function DELETE(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const url = new URL(request.url);
    const deleteAll = url.searchParams.get('all') === 'true';
    const pairKey = url.searchParams.get('pairKey');

    if (deleteAll) {
      const res = await purgeCoupleVaultsForUser(decoded.uid);
      return NextResponse.json({ success: true, ...res });
    }

    if (!pairKey) {
      return NextResponse.json({ error: 'Missing pairKey parameter.' }, { status: 400 });
    }

    // Verify caller is a member of this vault before allowing irreversible purge
    const adminDb = getAdminDb();
    const vaultSnap = await adminDb.collection('archived_couples').doc(pairKey).get();
    if (!vaultSnap.exists) {
      return NextResponse.json({ success: true, deletedFiles: 0, deletedDocs: 0 });
    }

    const members: string[] = Array.isArray(vaultSnap.data()?.memberUids)
      ? vaultSnap.data()!.memberUids
      : [];
    if (!members.includes(decoded.uid)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const res = await purgeCoupleVaultByPairKey(pairKey);
    return NextResponse.json({ success: true, ...res });
  } catch (error: any) {
    console.error('[api/couple/vault DELETE] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not purge archived vault.' },
      { status: 500 }
    );
  }
}
