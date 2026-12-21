import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { SUPER_ADMIN_EMAIL, verifySuperAdmin } from '@/lib/admin-auth';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';
import { purgeCoupleVaultsForUser } from '@/lib/couple-vault-server';

export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const { uid } = await context.params;
    if (!uid) {
      return NextResponse.json({ error: 'Missing user UID.' }, { status: 400 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const targetAuthUser = await adminAuth.getUser(uid);
    const isSuperAdminTarget =
      (targetAuthUser.email || '').toLowerCase() === SUPER_ADMIN_EMAIL;

    // Action: Revoke all active sessions
    if (body.action === 'revoke_sessions') {
      await adminAuth.revokeRefreshTokens(uid);
      return NextResponse.json({ success: true, message: 'Active sessions revoked.' });
    }

    const authUpdate: Record<string, unknown> = {};
    const profileUpdate: Record<string, unknown> = {
      updatedAt: FieldValue.serverTimestamp(),
    };

    if (typeof body.disabled === 'boolean') {
      if (isSuperAdminTarget && body.disabled) {
        return NextResponse.json(
          { error: 'Cannot disable the super-admin account.' },
          { status: 400 }
        );
      }
      authUpdate.disabled = body.disabled;
    }

    if (typeof body.emailVerified === 'boolean') {
      authUpdate.emailVerified = body.emailVerified;
    }

    if (typeof body.name === 'string') {
      const trimmed = body.name.trim();
      authUpdate.displayName = trimmed || null;
      profileUpdate.name = trimmed || null;
      if (trimmed) profileUpdate.onboardingCompleted = true;
    }

    if (typeof body.email === 'string') {
      const cleaned = body.email.trim().toLowerCase();
      if (cleaned) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
          return NextResponse.json({ error: 'Invalid email address.' }, { status: 400 });
        }
        authUpdate.email = cleaned;
        profileUpdate.email = cleaned;
      }
    }

    if (typeof body.phoneNumber === 'string') {
      const cleaned = body.phoneNumber.trim();
      if (cleaned === '') {
        authUpdate.phoneNumber = null;
        profileUpdate.phoneNumber = null;
      } else {
        // Basic E.164 normalization (default US +1 for 10 digits)
        const digits = cleaned.replace(/\D/g, '');
        const e164 = cleaned.startsWith('+')
          ? `+${digits}`
          : digits.length === 10
            ? `+1${digits}`
            : digits.length === 11 && digits.startsWith('1')
              ? `+${digits}`
              : null;
        if (!e164 || e164.length < 8) {
          return NextResponse.json(
            { error: 'Enter a valid phone number (e.g., +14145551234).' },
            { status: 400 }
          );
        }
        authUpdate.phoneNumber = e164;
        profileUpdate.phoneNumber = e164;
      }
    }

    if (Object.keys(authUpdate).length > 0) {
      await adminAuth.updateUser(uid, authUpdate);
      if (authUpdate.disabled === true) {
        await adminAuth.revokeRefreshTokens(uid);
      }
    }

    if (Object.keys(profileUpdate).length > 1) {
      await adminDb.collection('users').doc(uid).set(
        {
          uid,
          ...profileUpdate,
        },
        { merge: true }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[admin/users PATCH] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not update user.' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uid: string }> }
) {
  const authCheck = await verifySuperAdmin(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }

  try {
    const { uid } = await context.params;
    if (!uid) {
      return NextResponse.json({ error: 'Missing user UID.' }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();

    const targetAuthUser = await adminAuth.getUser(uid);
    if ((targetAuthUser.email || '').toLowerCase() === SUPER_ADMIN_EMAIL) {
      return NextResponse.json(
        { error: 'Cannot delete the super-admin account.' },
        { status: 400 }
      );
    }

    // Irreversibly nuke shared media vaults & split ex's personal catalogs safely before deleting
    await purgeCoupleVaultsForUser(uid).catch((err) => {
      console.warn('[admin/users DELETE] Vault purge warning:', err);
    });

    // If this user is paired with a partner, cleanly unpair the partner first
    const userDocRef = adminDb.collection('users').doc(uid);
    const userDocSnap = await userDocRef.get();
    if (userDocSnap.exists) {
      const data = userDocSnap.data() || {};
      const partnerUid = data.partnerUid as string | null;
      if (partnerUid) {
        await adminDb
          .collection('users')
          .doc(partnerUid)
          .set({ partnerUid: null, coupleId: null }, { merge: true })
          .catch(() => {});
      }
      await userDocRef.delete();
    }

    // Clean up pending invitations sent by this user
    const invitesSnap = await adminDb
      .collection('invitations')
      .where('senderUid', '==', uid)
      .get();
    if (!invitesSnap.empty) {
      const batch = adminDb.batch();
      invitesSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }

    // Delete Firebase Auth user
    await adminAuth.deleteUser(uid);

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('[admin/users DELETE] Error:', error);
    return NextResponse.json(
      { error: error?.message || 'Could not delete user.' },
      { status: 500 }
    );
  }
}
