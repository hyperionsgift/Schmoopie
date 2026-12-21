import { db } from '@/lib/firebase';
import type { User } from '@/context/user-context';
import { normalizePhoneNumber } from '@/lib/phone';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';

const SHARED_COLLECTIONS = ['wines', 'cocktails', 'restaurants', 'movies', 'todos', 'messages', 'rummy_series', 'rummy_games', 'couple_games', 'posts', 'albums', 'couple_events', 'checkins'] as const;

/**
 * Ensures any solo items owned by `uid` are shared with `partnerUid` and tagged with `coupleId`.
 */
export async function syncSoloItemsWithPartner(
  uid: string,
  partnerUid: string,
  coupleId: string
): Promise<number> {
  let updatedCount = 0;

  for (const collectionName of SHARED_COLLECTIONS) {
    const q = query(
      collection(db, collectionName),
      where('visibleTo', 'array-contains', uid)
    );
    const snapshot = await getDocs(q);
    const docsToUpdate = snapshot.docs.filter((docSnap) => {
      const data = docSnap.data();
      const visibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [];
      return !visibleTo.includes(partnerUid) || data.coupleId !== coupleId;
    });

    // Commit in chunks of 400 to stay well under Firestore's 500-op batch limit.
    for (let i = 0; i < docsToUpdate.length; i += 400) {
      const chunk = docsToUpdate.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const docSnap of chunk) {
        const data = docSnap.data();
        const existingVisibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [uid];
        const nextVisibleTo = Array.from(new Set([...existingVisibleTo, uid, partnerUid]));
        batch.update(docSnap.ref, {
          visibleTo: nextVisibleTo,
          coupleId,
        });
      }
      await batch.commit();
      updatedCount += chunk.length;
    }
  }

  return updatedCount;
}

/**
 * Accepts a pending partner invitation using the authenticated client Firebase SDK.
 */
export async function acceptPartnerInvitation(
  invitationId: string,
  currentUser: User
): Promise<{ success: boolean; message: string }> {
  if (!currentUser.uid) {
    return { success: false, message: 'You must be logged in to accept an invitation.' };
  }

  if (currentUser.partnerUid) {
    return { success: false, message: 'You are already paired with a partner.' };
  }

  const userEmail = currentUser.email ? currentUser.email.toLowerCase() : null;
  const userPhone = normalizePhoneNumber(currentUser.phoneNumber);

  if (!userEmail && !userPhone) {
    return {
      success: false,
      message: 'Your account must have an email address or phone number to accept an invitation.',
    };
  }

  const invitationRef = doc(db, 'invitations', invitationId);
  const invitationSnap = await getDoc(invitationRef);

  if (!invitationSnap.exists()) {
    return {
      success: false,
      message: 'This invitation could not be found. It may have been cancelled.',
    };
  }

  const invitation = invitationSnap.data() as DocumentData;

  const recEmail = typeof invitation.recipientEmail === 'string' ? invitation.recipientEmail.toLowerCase() : null;
  const recPhone = normalizePhoneNumber(invitation.recipientPhone);

  const emailMatches = Boolean(recEmail && userEmail && recEmail === userEmail);
  const phoneMatches = Boolean(recPhone && userPhone && recPhone === userPhone);

  if (!emailMatches && !phoneMatches) {
    return { success: false, message: 'You are not authorized to accept this invitation.' };
  }

  if (invitation.status !== 'pending') {
    return {
      success: false,
      message: 'This invitation is no longer valid or has already been accepted.',
    };
  }

  const senderUid: string = invitation.senderUid;
  if (!senderUid || senderUid === currentUser.uid) {
    return { success: false, message: 'Invalid invitation sender.' };
  }

  const coupleId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : doc(collection(db, 'couples')).id;

  const batch = writeBatch(db);

  batch.update(doc(db, 'users', currentUser.uid), {
    coupleId,
    partnerUid: senderUid,
  });

  batch.update(doc(db, 'users', senderUid), {
    coupleId,
    partnerUid: currentUser.uid,
    acceptedInvitationId: invitationId,
  });

  batch.update(invitationRef, {
    status: 'accepted',
    recipientUid: currentUser.uid,
    coupleId,
    acceptedAt: serverTimestamp(),
  });

  await batch.commit();

  // Immediately deactivate Find My Schmoopie dating profile for the accepting user
  try {
    await setDoc(
      doc(db, 'dating_profiles', currentUser.uid),
      { enabled: false, updatedAt: serverTimestamp() },
      { merge: true }
    );
  } catch {
    // ignore if no dating profile exists
  }

  // Notify sender and backfill accepting user's existing solo items (best-effort)
  try {
    await addDoc(collection(db, 'notifications'), {
      recipientUid: senderUid,
      senderUid: currentUser.uid,
      senderName: currentUser.name || currentUser.email || currentUser.phoneNumber || 'Your partner',
      type: 'partner',
      message: 'accepted your Schmoopie invitation!',
      link: '/dashboard/account',
      isRead: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not send pairing notification:', err);
  }

  try {
    await syncSoloItemsWithPartner(currentUser.uid, senderUid, coupleId);
  } catch (err) {
    console.warn('Could not backfill accepting user solo items after pairing:', err);
  }

  try {
    await syncSoloItemsWithPartner(senderUid, currentUser.uid, coupleId);
  } catch (err) {
    console.warn('Could not backfill inviter solo items after pairing:', err);
  }

  return {
    success: true,
    message: `You and ${invitation.senderName || 'your partner'} are now linked!`,
  };
}

/**
 * Unpairs the current user and their partner in a single atomic batch.
 */
export async function unpairPartner(currentUser: User): Promise<void> {
  if (!currentUser.uid || !currentUser.partnerUid) {
    throw new Error('You are not currently paired with anyone.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'users', currentUser.uid), {
    coupleId: null,
    partnerUid: null,
  });
  batch.update(doc(db, 'users', currentUser.partnerUid), {
    coupleId: null,
    partnerUid: null,
  });
  await batch.commit();
}
