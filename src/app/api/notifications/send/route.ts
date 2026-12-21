import { NextResponse } from 'next/server';
import { getMessaging } from 'firebase-admin/messaging';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * Delivers a real background FCM push notification exclusively to the authenticated
 * user's paired partner across their registered web & mobile devices.
 */
export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : 'Schmoopie';
    const messageBody =
      typeof body?.body === 'string' ? body.body.trim().slice(0, 240) : 'New shared moment';
    const href =
      typeof body?.href === 'string' && body.href.startsWith('/') ? body.href : '/dashboard';

    const adminDb = getAdminDb();
    const senderSnap = await adminDb.collection('users').doc(decoded.uid).get();
    const partnerUid = senderSnap.data()?.partnerUid as string | null;

    if (!partnerUid) {
      return NextResponse.json({ sent: 0, reason: 'not_paired' });
    }

    const partnerSnap = await adminDb.collection('users').doc(partnerUid).get();
    const partnerData = partnerSnap.data();
    const rawTokens = Array.isArray(partnerData?.fcmTokens)
      ? (partnerData.fcmTokens as string[]).filter((t) => typeof t === 'string' && t.length > 10)
      : [];

    if (rawTokens.length === 0) {
      return NextResponse.json({ sent: 0, reason: 'no_tokens' });
    }

    const messaging = getMessaging(getAdminApp());
    const response = await messaging.sendEachForMulticast({
      tokens: rawTokens,
      notification: {
        title,
        body: messageBody,
      },
      data: {
        href,
        title,
        body: messageBody,
      },
      webpush: {
        fcmOptions: {
          link: `https://schmoopie.app${href}`,
        },
      },
    });

    // Clean up expired/unregistered device tokens
    const invalidTokens: string[] = [];
    response.responses.forEach((r, idx) => {
      if (
        !r.success &&
        (r.error?.code === 'messaging/registration-token-not-registered' ||
          r.error?.code === 'messaging/invalid-registration-token')
      ) {
        invalidTokens.push(rawTokens[idx]);
      }
    });

    if (invalidTokens.length > 0) {
      await adminDb
        .collection('users')
        .doc(partnerUid)
        .update({
          fcmTokens: FieldValue.arrayRemove(...invalidTokens),
        })
        .catch(() => {});
    }

    return NextResponse.json({
      sent: response.successCount,
      failed: response.failureCount,
    });
  } catch (error: any) {
    console.error('[notifications/send] Error:', error);
    return NextResponse.json({ error: 'Could not send notification.' }, { status: 500 });
  }
}
