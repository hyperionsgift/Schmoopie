import { NextResponse } from 'next/server';
import { verifyBearerToken } from '@/lib/firebase-admin';
import { unpairAndArchiveCouple } from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const result = await unpairAndArchiveCouple(decoded.uid);
    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error: any) {
    console.error('[api/couple/unpair] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not unpair accounts.' },
      { status: 400 }
    );
  }
}
