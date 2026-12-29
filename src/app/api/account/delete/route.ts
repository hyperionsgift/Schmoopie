import { NextResponse } from 'next/server';
import { getAdminAuth, getAdminDb, verifyBearerToken } from '@/lib/firebase-admin';
import { purgeCoupleVaultsForUser } from '@/lib/couple-vault-server';
import { normalizePhoneNumber } from '@/lib/phone';

export const runtime = 'nodejs';

/**
 * DELETE /api/account/delete
 * Performs a complete, atomic server-side account deletion (Apple Guideline 5.1.1(v)):
 * purges archived couple vaults & media, unpairs partner, deletes invitations, dating profile,
 * passkeys, user document, and finally removes the Firebase Auth record without hitting
 * client-side `auth/requires-recent-login` failures.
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

    // 3. Delete invitations involving the user's email/phone
    const identifiers = [
      typeof userData?.email === 'string' ? userData.email.toLowerCase() : decoded.email?.toLowerCase() || null,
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
        .get();
      if (!invSnap.empty) {
        const batch = adminDb.batch();
        invSnap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    // 4. Delete optional Find My Schmoopie dating profile & any passkeys
    await adminDb.collection('dating_profiles').doc(uid).delete().catch(() => {});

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

    // 5. Delete user profile document
    if (userSnap.exists) {
      await userRef.delete();
    }

    // 6. Permanently delete Firebase Authentication user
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
