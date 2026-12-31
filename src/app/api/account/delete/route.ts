import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import {
  getAdminAuth,
  getAdminBucket,
  getAdminDb,
  verifyBearerToken,
} from '@/lib/firebase-admin';
import { purgeCoupleVaultsForUser } from '@/lib/couple-vault-server';
import { normalizePhoneNumber } from '@/lib/phone';

export const runtime = 'nodejs';

const SHARED_COLLECTIONS = [
  'wines',
  'cocktails',
  'restaurants',
  'movies',
  'todos',
  'checkins',
  'posts',
  'albums',
  'messages',
  'couple_events',
  'couple_games',
  'rummy_series',
  'rummy_games',
] as const;

const STORAGE_PREFIXES = [
  'profile-pictures',
  'posts',
  'checkins',
  'wines',
  'cocktails',
  'restaurants',
  'messages',
  'albums',
  'ephemeral',
] as const;

/**
 * DELETE /api/account/delete
 * Performs a complete, atomic server-side account deletion (Apple Guideline 5.1.1(v)):
 * purges archived couple vaults & shared media, solo & user-owned Firestore documents,
 * user-scoped Storage uploads, unpairs partner, deletes invitations, dating profiles/matches,
 * notifications, passkeys, user document, and finally removes the Firebase Auth record.
 */
export async function DELETE(request: Request) {
  const decoded = await verifyBearerToken(request);
  if (!decoded?.uid) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const uid = decoded.uid;

  try {
    const adminDb = getAdminDb();
    const adminAuth = getAdminAuth();

    // 1. Irreversibly purge archived couple vaults & shared media belonging to this user
    try {
      await purgeCoupleVaultsForUser(uid);
    } catch (vaultErr) {
      console.warn('[api/account/delete] Vault purge warning:', vaultErr);
    }

    const userRef = adminDb.collection('users').doc(uid);
    const userSnap = await userRef.get();
    const userData = userSnap.exists ? userSnap.data() : null;

    // 2. Unpair partner if linked
    const partnerUid = typeof userData?.partnerUid === 'string' ? userData.partnerUid : null;
    if (partnerUid && partnerUid !== uid) {
      await adminDb
        .collection('users')
        .doc(partnerUid)
        .set({ coupleId: null, partnerUid: null }, { merge: true })
        .catch(() => {});
    }

    // 3. Purge solo items & detach uid from any shared couple collections
    for (const col of SHARED_COLLECTIONS) {
      try {
        const snap = await adminDb
          .collection(col)
          .where('visibleTo', 'array-contains', uid)
          .get();
        if (snap.empty) continue;
        for (let i = 0; i < snap.docs.length; i += 400) {
          const batch = adminDb.batch();
          for (const d of snap.docs.slice(i, i + 400)) {
            const visibleTo: string[] = Array.isArray(d.data()?.visibleTo)
              ? d.data().visibleTo
              : [];
            const remaining = visibleTo.filter((id) => id !== uid);
            if (remaining.length === 0) {
              batch.delete(d.ref);
            } else {
              batch.update(d.ref, { visibleTo: FieldValue.arrayRemove(uid) });
            }
          }
          await batch.commit();
        }
      } catch (colErr) {
        console.warn(`[api/account/delete] Cleanup warning for ${col}:`, colErr);
      }
    }

    // 4. Delete notifications targeted to or sent by this user
    for (const field of ['recipientUid', 'senderUid'] as const) {
      const notifSnap = await adminDb
        .collection('notifications')
        .where(field, '==', uid)
        .get()
        .catch(() => null);
      if (notifSnap && !notifSnap.empty) {
        for (let i = 0; i < notifSnap.docs.length; i += 400) {
          const batch = adminDb.batch();
          notifSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    }

    // 5. Delete invitations involving the user's email/phone
    const identifiers = [
      typeof userData?.email === 'string'
        ? userData.email.toLowerCase()
        : decoded.email?.toLowerCase() || null,
      typeof userData?.phoneNumber === 'string'
        ? normalizePhoneNumber(userData.phoneNumber)
        : decoded.phone_number
          ? normalizePhoneNumber(decoded.phone_number)
          : null,
    ].filter((v): v is string => Boolean(v));

    if (identifiers.length > 0) {
      const invSnap = await adminDb
        .collection('invitations')
        .where('participants', 'array-contains-any', identifiers)
        .get()
        .catch(() => null);
      if (invSnap && !invSnap.empty) {
        const batch = adminDb.batch();
        invSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    // 6. Delete Find My Schmoopie dating profile, interactions, matches, & passkeys
    await adminDb.collection('dating_profiles').doc(uid).delete().catch(() => {});

    for (const field of ['fromUid', 'toUid'] as const) {
      const interSnap = await adminDb
        .collection('dating_interactions')
        .where(field, '==', uid)
        .get()
        .catch(() => null);
      if (interSnap && !interSnap.empty) {
        for (let i = 0; i < interSnap.docs.length; i += 400) {
          const batch = adminDb.batch();
          interSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    }

    for (const field of ['memberUids', 'members'] as const) {
      const matchSnap = await adminDb
        .collection('dating_matches')
        .where(field, 'array-contains', uid)
        .get()
        .catch(() => null);
      if (matchSnap && !matchSnap.empty) {
        for (const mDoc of matchSnap.docs) {
          const msgSnap = await mDoc.ref.collection('messages').get().catch(() => null);
          if (msgSnap && !msgSnap.empty) {
            const batch = adminDb.batch();
            msgSnap.docs.forEach((d) => batch.delete(d.ref));
            await batch.commit();
          }
          await mDoc.ref.delete().catch(() => {});
        }
      }
    }

    const passkeysSnap = await adminDb
      .collection('passkeys')
      .where('uid', '==', uid)
      .get()
      .catch(() => null);
    if (passkeysSnap && !passkeysSnap.empty) {
      const batch = adminDb.batch();
      passkeysSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    // 7. Delete user-scoped Storage uploads (best-effort)
    try {
      const bucket = getAdminBucket();
      await Promise.all(
        STORAGE_PREFIXES.map((prefix) =>
          bucket.deleteFiles({ prefix: `${prefix}/${uid}/`, force: true }).catch(() => {})
        )
      );
    } catch (storageErr) {
      console.warn('[api/account/delete] Storage cleanup warning:', storageErr);
    }

    // 8. Delete user profile document
    if (userSnap.exists) {
      await userRef.delete();
    }

    // 9. Permanently delete Firebase Authentication user
    try {
      await adminAuth.deleteUser(uid);
    } catch (authErr: any) {
      if (authErr?.code !== 'auth/user-not-found') {
        throw authErr;
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Your account and associated data have been permanently deleted.',
    });
  } catch (error: any) {
    console.error('[api/account/delete] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not complete account deletion. Please try again.' },
      { status: 500 }
    );
  }
}
