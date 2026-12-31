import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminBucket, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * POST /api/messages/snap/open
 * Cryptographically single-view ephemeral snap opener:
 * 1. Verifies caller is an authenticated recipient in `message.visibleTo` (never sender).
 * 2. Atomically transitions `snap.status` from `unopened` -> `opened` inside a Firestore transaction
 *    and clears `snap.storagePath` so concurrent or repeated opens are impossible.
 * 3. Streams the image bytes once as a data URI with `Cache-Control: no-store` and immediately
 *    permanently deletes the object from Firebase Storage.
 */
export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { messageId?: string } = {};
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
    const claimed = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(msgRef);
      if (!snap.exists) {
        return { error: 'Snap not found.', status: 404 as const };
      }

      const data = snap.data() || {};
      const visibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [];
      if (!visibleTo.includes(uid)) {
        return { error: 'You do not have permission to view this snap.', status: 403 as const };
      }

      if (data.senderUid === uid) {
        return {
          error: 'Private Snaps can only be opened by your partner.',
          status: 403 as const,
        };
      }

      const snapMeta = data.snap;
      if (!snapMeta || typeof snapMeta !== 'object') {
        return { error: 'This message is not a Private Snap.', status: 400 as const };
      }

      if (snapMeta.status !== 'unopened' || !snapMeta.storagePath) {
        return {
          error: 'This Private Snap has already been opened and permanently erased.',
          status: 410 as const,
        };
      }

      const storagePath = String(snapMeta.storagePath);
      if (!storagePath.startsWith(`ephemeral/${data.senderUid}/`)) {
        return { error: 'Invalid snap storage path.', status: 400 as const };
      }

      const durationSeconds = Math.min(
        15,
        Math.max(3, Number(snapMeta.durationSeconds) || 10)
      );
      const mimeType =
        typeof snapMeta.mimeType === 'string' && snapMeta.mimeType.startsWith('image/')
          ? snapMeta.mimeType
          : 'image/jpeg';

      // Atomically mark opened and erase storagePath BEFORE returning bytes
      tx.update(msgRef, {
        'snap.status': 'opened',
        'snap.openedAt': FieldValue.serverTimestamp(),
        'snap.openedByUid': uid,
        'snap.storagePath': null,
        readBy: FieldValue.arrayUnion(uid),
      });

      return {
        ok: true as const,
        storagePath,
        durationSeconds,
        mimeType,
        senderName: typeof data.senderName === 'string' ? data.senderName : 'Your Schmoopie',
        caption: typeof data.text === 'string' ? data.text : '',
      };
    });

    if (!('ok' in claimed) || !claimed.ok || !claimed.storagePath) {
      return NextResponse.json(
        { error: 'error' in claimed ? claimed.error : 'Could not open this Private Snap.' },
        { status: 'status' in claimed && claimed.status ? claimed.status : 400 }
      );
    }

    const bucket = getAdminBucket();
    const file = bucket.file(claimed.storagePath);

    let buffer: Buffer;
    try {
      const [downloaded] = await file.download();
      buffer = downloaded;
    } finally {
      // Permanently delete the file from Firebase Storage immediately
      await file.delete({ ignoreNotFound: true }).catch((err) => {
        console.warn('[api/messages/snap/open] Storage burn warning:', err);
      });
    }

    const dataUrl = `data:${claimed.mimeType};base64,${buffer.toString('base64')}`;

    return NextResponse.json(
      {
        dataUrl,
        durationSeconds: claimed.durationSeconds,
        senderName: claimed.senderName,
        caption: claimed.caption,
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate, private',
          Pragma: 'no-cache',
          Expires: '0',
        },
      }
    );
  } catch (error: any) {
    console.error('[api/messages/snap/open] Error:', error);
    return NextResponse.json(
      { error: 'Could not open this Private Snap. It may have already expired.' },
      { status: 500 }
    );
  }
}
