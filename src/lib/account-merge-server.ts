import { FieldValue, type UpdateData, type DocumentData } from 'firebase-admin/firestore';
import { getAdminAuth, getAdminDb } from '@/lib/firebase-admin';

const SHARED_COLLECTIONS = [
  'wines',
  'cocktails',
  'restaurants',
  'movies',
  'todos',
  'rummy_series',
  'rummy_games',
  'couple_games',
  'posts',
  'albums',
  'couple_events',
  'checkins',
] as const;

export interface MergeAccountsResult {
  mergedDocsCount: number;
  targetUid: string;
  sourceUid: string;
  phoneNumber: string;
}

export class AccountMergeConflictError extends Error {
  status: number;
  constructor(message: string, status = 409) {
    super(message);
    this.status = status;
  }
}

/**
 * Securely migrates all shared data from a duplicate phone-only account (`sourceUid`)
 * into an existing primary account (`targetUid`), deletes the duplicate Auth user,
 * and permanently attaches `phoneNumber` to `targetUid` in both Firebase Auth & Firestore.
 */
export async function mergeAccountsOnServer({
  sourceUid,
  targetUid,
  phoneNumber,
}: {
  sourceUid: string;
  targetUid: string;
  phoneNumber: string;
}): Promise<MergeAccountsResult> {
  if (!sourceUid || !targetUid || !phoneNumber) {
    throw new AccountMergeConflictError('Missing required merge parameters.', 400);
  }

  const adminAuth = getAdminAuth();
  const adminDb = getAdminDb();

  if (sourceUid === targetUid) {
    // Already the same user — just make sure Firestore phoneNumber is up to date.
    await adminDb.collection('users').doc(targetUid).set(
      {
        phoneNumber,
        onboardingCompleted: true,
      },
      { merge: true }
    );
    return { mergedDocsCount: 0, targetUid, sourceUid, phoneNumber };
  }

  const [sourceUserSnap, targetUserSnap] = await Promise.all([
    adminDb.collection('users').doc(sourceUid).get(),
    adminDb.collection('users').doc(targetUid).get(),
  ]);

  const sourceData = sourceUserSnap.exists ? sourceUserSnap.data() || {} : {};
  const targetData = targetUserSnap.exists ? targetUserSnap.data() || {} : {};

  const sourcePartnerUid = (sourceData.partnerUid as string | null) || null;
  const targetPartnerUid = (targetData.partnerUid as string | null) || null;
  const sourceCoupleId = (sourceData.coupleId as string | null) || null;
  const targetCoupleId = (targetData.coupleId as string | null) || null;

  // Prevent accidentally merging two accounts that are paired with DIFFERENT partners.
  if (sourcePartnerUid && targetPartnerUid && sourcePartnerUid !== targetPartnerUid) {
    throw new AccountMergeConflictError(
      'Both accounts are currently paired with different partners. Please unpair one account first before merging.',
      409
    );
  }

  // Also prevent self-pairing edge case if source was paired with target!
  const effectivePartnerUid =
    targetPartnerUid && targetPartnerUid !== sourceUid
      ? targetPartnerUid
      : sourcePartnerUid && sourcePartnerUid !== targetUid
        ? sourcePartnerUid
        : null;
  const effectiveCoupleId =
    targetPartnerUid && targetPartnerUid !== sourceUid
      ? targetCoupleId
      : sourcePartnerUid && sourcePartnerUid !== targetUid
        ? sourceCoupleId
        : null;

  let mergedDocsCount = 0;

  // 1. Migrate documents in all shared collections where visibleTo contains sourceUid
  for (const colName of SHARED_COLLECTIONS) {
    const snap = await adminDb
      .collection(colName)
      .where('visibleTo', 'array-contains', sourceUid)
      .get();

    if (snap.empty) continue;

    let batch = adminDb.batch();
    let ops = 0;

    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const existingVisible = Array.isArray(data.visibleTo)
        ? (data.visibleTo as string[])
        : [];
      const newVisible = Array.from(
        new Set(
          [
            ...existingVisible.filter((id) => id !== sourceUid),
            targetUid,
            ...(effectivePartnerUid ? [effectivePartnerUid] : []),
          ].filter(Boolean)
        )
      );

      const updates: UpdateData<DocumentData> = {
        visibleTo: newVisible,
      };

      if (data.ownerUid === sourceUid) updates.ownerUid = targetUid;
      if (data.userId === sourceUid) updates.userId = targetUid;
      if (data.authorUid === sourceUid) updates.authorUid = targetUid;
      if (data.createdBy === sourceUid) updates.createdBy = targetUid;
      if (effectiveCoupleId) updates.coupleId = effectiveCoupleId;

      // Remap UID-keyed maps if present (ratingsSummary, reviews, reactions)
      for (const mapField of ['ratingsSummary', 'reviews', 'reactions'] as const) {
        const mapVal = data[mapField];
        if (mapVal && typeof mapVal === 'object' && sourceUid in mapVal) {
          const cloned = { ...(mapVal as Record<string, unknown>) };
          if (!(targetUid in cloned)) {
            cloned[targetUid] = cloned[sourceUid];
          }
          delete cloned[sourceUid];
          updates[mapField] = cloned;
        }
      }

      batch.update(docSnap.ref, updates);
      ops++;
      mergedDocsCount++;

      if (ops >= 400) {
        await batch.commit();
        batch = adminDb.batch();
        ops = 0;
      }
    }

    if (ops > 0) {
      await batch.commit();
    }
  }

  // 2. If source was paired and target was unpaired, re-point the partner & couple doc to targetUid
  if (!targetPartnerUid && effectivePartnerUid && effectiveCoupleId) {
    await adminDb
      .collection('users')
      .doc(effectivePartnerUid)
      .set({ partnerUid: targetUid }, { merge: true });

    const coupleRef = adminDb.collection('couples').doc(effectiveCoupleId);
    const coupleSnap = await coupleRef.get();
    if (coupleSnap.exists) {
      const members = Array.isArray(coupleSnap.data()?.members)
        ? (coupleSnap.data()?.members as string[])
        : [];
      const updatedMembers = Array.from(
        new Set([...members.filter((m) => m !== sourceUid), targetUid])
      );
      await coupleRef.set({ members: updatedMembers }, { merge: true });
    }
  }

  // 3. Reassign any pending invitations sent by sourceUid (or delete if target already paired)
  const sentInvitesSnap = await adminDb
    .collection('invitations')
    .where('senderUid', '==', sourceUid)
    .get();

  if (!sentInvitesSnap.empty) {
    const batch = adminDb.batch();
    for (const inv of sentInvitesSnap.docs) {
      if (effectivePartnerUid) {
        batch.delete(inv.ref);
      } else {
        batch.update(inv.ref, { senderUid: targetUid });
      }
    }
    await batch.commit();
  }

  // 4. Delete sourceUid from Firebase Auth FIRST so phoneNumber is released,
  //    then attach phoneNumber directly to targetUid in Firebase Auth!
  try {
    await adminAuth.deleteUser(sourceUid);
  } catch (err: any) {
    if (err?.code !== 'auth/user-not-found') {
      throw err;
    }
  }

  const targetAuthUser = await adminAuth.getUser(targetUid);
  const authUpdates: { phoneNumber: string; displayName?: string } = {
    phoneNumber,
  };
  if (!targetAuthUser.displayName && typeof sourceData.name === 'string' && sourceData.name.trim()) {
    authUpdates.displayName = sourceData.name.trim();
  }

  await adminAuth.updateUser(targetUid, authUpdates);

  // 5. Update target Firestore profile and remove duplicate source user doc
  const targetProfilePatch: Record<string, unknown> = {
    uid: targetUid,
    phoneNumber,
    onboardingCompleted: true,
    updatedAt: FieldValue.serverTimestamp(),
  };

  if (!targetData.name && sourceData.name) {
    targetProfilePatch.name = sourceData.name;
  }
  if (!targetData.profilePictureUrl && sourceData.profilePictureUrl) {
    targetProfilePatch.profilePictureUrl = sourceData.profilePictureUrl;
  }
  if (effectivePartnerUid && !targetData.partnerUid) {
    targetProfilePatch.partnerUid = effectivePartnerUid;
    targetProfilePatch.coupleId = effectiveCoupleId;
  }

  await adminDb.collection('users').doc(targetUid).set(targetProfilePatch, { merge: true });

  if (sourceUserSnap.exists) {
    await adminDb.collection('users').doc(sourceUid).delete();
  }

  return {
    mergedDocsCount,
    targetUid,
    sourceUid,
    phoneNumber,
  };
}
