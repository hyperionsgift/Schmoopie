import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAdminApp, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * POST /api/messages/snap/screenshot
 * Logs a native screenshot / screen-capture attempt on a Private Snap and alerts the sender.
 */
export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { messageId?: string; reason?: string } = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const messageId = typeof body.messageId === 'string' ? body.messageId.trim() : '';
  if (!messageId) {
    return NextResponse.json({ error: 'Missing messageId' }, { status: 400 });
  }

  const uid = decoded.uid;
  const adminDb = getAdminDb();
  const msgRef = adminDb.collection('messages').doc(messageId);

  try {
    const msgSnap = await msgRef.get();
    if (!msgSnap.exists) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    const msgData = msgSnap.data() || {};
    const visibleTo: string[] = Array.isArray(msgData.visibleTo) ? msgData.visibleTo : [];
    if (!visibleTo.includes(uid) || !msgData.snap) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const userSnap = await adminDb.collection('users').doc(uid).get();
    const viewerName =
      (userSnap.exists && typeof userSnap.data()?.name === 'string' && userSnap.data()?.name) ||
      decoded.name ||
      'Your partner';

    await msgRef.update({
      'snap.screenshotAttemptedAt': FieldValue.serverTimestamp(),
      'snap.screenshotByUid': uid,
      'snap.screenshotByName': viewerName,
    });

    // Notify sender via FCM push if they have tokens registered
    const senderUid = typeof msgData.senderUid === 'string' ? msgData.senderUid : null;
    if (senderUid && senderUid !== uid) {
      const senderSnap = await adminDb.collection('users').doc(senderUid).get();
      const tokens: string[] = Array.isArray(senderSnap.data()?.fcmTokens)
        ? senderSnap.data()!.fcmTokens.filter((t: unknown): t is string => typeof t === 'string' && t.length > 10)
        : [];

      if (tokens.length > 0) {
        const messaging = getMessaging(getAdminApp());
        await messaging
          .sendEachForMulticast({
            tokens,
            notification: {
              title: 'Screenshot Detected',
              body: `${viewerName} attempted a screenshot on your Private Snap.`,
            },
            data: { href: '/dashboard/messages' },
            apns: {
              headers: { 'apns-priority': '10' },
              payload: { aps: { sound: 'default', badge: 1 } },
            },
          })
          .catch(() => {});
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error: any) {
    console.error('[api/messages/snap/screenshot] Error:', error);
    return NextResponse.json({ error: 'Could not record screenshot alert' }, { status: 500 });
  }
}
