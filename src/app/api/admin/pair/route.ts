import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminDb } from '@/lib/firebase-admin';

export const runtime = 'nodejs';

/**
 * Allows the super-admin to pair two users into a couple or unpair a user.
 */
export async function POST(request: Request) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const body = await request.json().catch(() => null);
    const action = body?.action;
    const adminDb = getAdminDb();

    if (action === 'unpair') {
      const uid = typeof body?.uid === 'string' ? body.uid.trim() : '';
      if (!uid) {
        return NextResponse.json({ error: 'Missing user UID.' }, { status: 400 });
      }
      const userSnap = await adminDb.collection('users').doc(uid).get();
      const partnerUid = userSnap.data()?.partnerUid as string | null;

      const batch = adminDb.batch();
      batch.set(
        adminDb.collection('users').doc(uid),
        { partnerUid: null, coupleId: null },
        { merge: true }
      );
      if (partnerUid) {
        batch.set(
          adminDb.collection('users').doc(partnerUid),
          { partnerUid: null, coupleId: null },
          { merge: true }
        );
      }
      await batch.commit();
      return NextResponse.json({ success: true });
    }

    if (action === 'pair') {
      const uidA = typeof body?.uidA === 'string' ? body.uidA.trim() : '';
      const uidB = typeof body?.uidB === 'string' ? body.uidB.trim() : '';
      if (!uidA || !uidB || uidA === uidB) {
        return NextResponse.json(
          { error: 'Select two different users to pair.' },
          { status: 400 }
        );
      }

      const [snapA, snapB] = await Promise.all([
        adminDb.collection('users').doc(uidA).get(),
        adminDb.collection('users').doc(uidB).get(),
      ]);

      if (snapA.data()?.partnerUid || snapB.data()?.partnerUid) {
        return NextResponse.json(
          { error: 'One or both users are already paired. Unpair first.' },
          { status: 409 }
        );
      }

      const coupleId = `couple_${crypto.randomBytes(10).toString('hex')}`;
      const batch = adminDb.batch();
      batch.set(adminDb.collection('couples').doc(coupleId), {
        members: [uidA, uidB],
        createdAt: FieldValue.serverTimestamp(),
      });
      batch.set(
        adminDb.collection('users').doc(uidA),
        { uid: uidA, partnerUid: uidB, coupleId },
        { merge: true }
      );
      batch.set(
        adminDb.collection('users').doc(uidB),
        { uid: uidB, partnerUid: uidA, coupleId },
        { merge: true }
      );
      await batch.commit();
      return NextResponse.json({ success: true, coupleId });
    }

    return NextResponse.json({ error: 'Unknown pairing action.' }, { status: 400 });
  } catch (error: any) {
    console.error('[admin/pair POST] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not update pairing.' },
      { status: 500 }
    );
  }
}
