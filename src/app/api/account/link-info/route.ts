import { NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return 'your phone number';
  return `•••-•••-${digits.slice(-4)}`;
}

/**
 * Resolves a single-use 192-bit linkId so the email verification link works even
 * when opened in a different browser (e.g., started in Telegram's WebView and
 * clicked from Mail into Safari/Chrome).
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const linkId = searchParams.get('linkId')?.trim();
    if (!linkId || linkId.length < 20) {
      return NextResponse.json({ valid: false, reason: 'invalid' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const docSnap = await adminDb.collection('account_link_requests').doc(linkId).get();
    if (!docSnap.exists) {
      return NextResponse.json({ valid: false, reason: 'not_found' }, { status: 404 });
    }

    const data = docSnap.data()!;
    if (data.status === 'completed') {
      return NextResponse.json({
        valid: false,
        completed: true,
        targetEmail: data.targetEmail,
        maskedPhone: maskPhone(String(data.phoneNumber || '')),
      });
    }

    if (typeof data.expiresAt === 'number' && Date.now() > data.expiresAt) {
      return NextResponse.json({
        valid: false,
        expired: true,
      });
    }

    return NextResponse.json({
      valid: true,
      targetEmail: data.targetEmail,
      maskedPhone: maskPhone(String(data.phoneNumber || '')),
    });
  } catch (error) {
    console.error('[link-info] Error:', error);
    return NextResponse.json({ valid: false, reason: 'server_error' }, { status: 500 });
  }
}
