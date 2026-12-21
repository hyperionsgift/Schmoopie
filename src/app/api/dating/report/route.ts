import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import { pairKeyFor } from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const uid = decoded.uid;
    const targetUid = String(body.targetUid || '').trim();
    const reason = String(body.reason || 'Safety concern').trim().slice(0, 120);
    const details = String(body.details || '').trim().slice(0, 600);
    const reportOnly = Boolean(body.reportOnly);

    if (!targetUid || targetUid === uid) {
      return NextResponse.json({ error: 'Invalid target user.' }, { status: 400 });
    }

    const adminDb = getAdminDb();

    // 1. Add targetUid to caller's blocked list (default always blocks unless reportOnly)
    if (!reportOnly) {
      await adminDb
        .collection('dating_profiles')
        .doc(uid)
        .set(
          {
            blockedUids: FieldValue.arrayUnion(targetUid),
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    }

    // 2. Record safety report for admin moderation
    if (body.includeReport !== false) {
      await adminDb.collection('dating_reports').add({
        reporterUid: uid,
        targetUid,
        reason,
        details: details || null,
        status: 'open',
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    // 3. Delete any active match + match chat immediately
    const matchId = pairKeyFor(uid, targetUid);
    const matchRef = adminDb.collection('dating_matches').doc(matchId);
    const matchSnap = await matchRef.get();
    if (matchSnap.exists) {
      const msgsSnap = await matchRef.collection('messages').get();
      for (let i = 0; i < msgsSnap.docs.length; i += 400) {
        const batch = adminDb.batch();
        msgsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      await matchRef.delete();
    }

    return NextResponse.json({
      success: true,
      message: 'User blocked and any match chat removed immediately.',
    });
  } catch (error: any) {
    console.error('[api/dating/report] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not process block/report.' },
      { status: 500 }
    );
  }
}
