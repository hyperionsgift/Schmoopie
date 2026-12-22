import { NextResponse } from 'next/server';
import { getMessaging } from 'firebase-admin/messaging';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * Delivers a real background FCM push notification to either:
 * - the authenticated user's paired partner (default), OR
 * - the authenticated user's own registered devices when `testSelf: true`.
 */
export async function POST(request: Request) {
  try {
    const decoded = await verifyBearerToken(request);
    if (!decoded) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const testSelf = Boolean(body?.testSelf);
    const title = typeof body?.title === 'string' ? body.title.trim().slice(0, 120) : 'Schmoopie';
    const messageBody =
      typeof body?.body === 'string' ? body.body.trim().slice(0, 240) : 'New shared moment';
    const href =
      typeof body?.href === 'string' && body.href.startsWith('/') ? body.href : '/dashboard';

    const adminDb = getAdminDb();
    let targetUid: string | null = null;

    if (testSelf) {
      targetUid = decoded.uid;
    } else {
      const senderSnap = await adminDb.collection('users').doc(decoded.uid).get();
      targetUid = (senderSnap.data()?.partnerUid as string | null) || null;
      if (!targetUid) {
        return NextResponse.json({ sent: 0, failed: 0, reason: 'not_paired' });
      }
    }

    const targetSnap = await adminDb.collection('users').doc(targetUid).get();
    const targetData = targetSnap.data();

    if (!testSelf && targetData?.preferences?.enableNotifications === false) {
      return NextResponse.json({ sent: 0, failed: 0, reason: 'disabled_by_user' });
    }

    const rawTokens = Array.isArray(targetData?.fcmTokens)
      ? Array.from(
          new Set(
            (targetData.fcmTokens as string[]).filter(
              (t) => typeof t === 'string' && t.length > 10
            )
          )
        )
      : [];

    if (rawTokens.length === 0) {
      return NextResponse.json({ sent: 0, failed: 0, reason: 'no_tokens' });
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
        tag: `schmoopie-${Date.now()}`,
      },
      android: {
        priority: 'high',
        notification: {
          channelId: 'schmoopie_alerts',
          sound: 'default',
          color: '#A855F7',
        },
      },
      apns: {
        headers: {
          'apns-priority': '10',
        },
        payload: {
          aps: {
            alert: {
              title,
              body: messageBody,
            },
            sound: 'default',
            badge: 1,
          },
        },
      },
      webpush: {
        notification: {
          title,
          body: messageBody,
          icon: 'https://schmoopie.app/icon-192.png',
          badge: 'https://schmoopie.app/icon-192.png',
        },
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
        .doc(targetUid)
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
    return NextResponse.json(
      { error: error?.message || 'Could not send notification.' },
      { status: 500 }
    );
  }
}
