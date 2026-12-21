import crypto from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminBucket, getAdminDb } from '@/lib/firebase-admin';

const RETENTION_DAYS = 90;
const RETENTION_MS = RETENTION_DAYS * 24 * 60 * 60 * 1000;

const PERSONAL_CATALOG_COLLECTIONS = [
  'wines',
  'cocktails',
  'restaurants',
  'movies',
  'todos',
  'checkins',
  'couple_events',
  'rummy_series',
  'rummy_games',
  'couple_games',
] as const;

export function pairKeyFor(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function extractStoragePathFromUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname === 'firebasestorage.googleapis.com') {
      // /v0/b/<bucket>/o/<encodedPath>
      const match = parsed.pathname.match(/\/v0\/b\/[^/]+\/o\/(.+)$/);
      if (match?.[1]) {
        return decodeURIComponent(match[1]);
      }
    }
    if (parsed.hostname === 'storage.googleapis.com') {
      const parts = parsed.pathname.replace(/^\/+/, '').split('/');
      if (parts.length >= 2) {
        return decodeURIComponent(parts.slice(1).join('/'));
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function buildFirebaseDownloadUrl(
  bucketName: string,
  storagePath: string,
  token: string
): string {
  return `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
    bucketName
  )}/o/${encodeURIComponent(storagePath)}?alt=media&token=${encodeURIComponent(token)}`;
}

/**
 * Rotates the Firebase Storage download token on a file so EVERY previously copied or
 * backed-up URL immediately fails with 403 Forbidden, while keeping the file recoverable
 * only if the exact same couple mutually restores their vault.
 */
export async function rotateStorageObjectToken(
  urlOrPath: string
): Promise<{ storagePath: string; freshUrl: string } | null> {
  const storagePath = urlOrPath.startsWith('http')
    ? extractStoragePathFromUrl(urlOrPath)
    : urlOrPath;
  if (!storagePath) return null;

  try {
    const bucket = getAdminBucket();
    const file = bucket.file(storagePath);
    const [exists] = await file.exists();
    if (!exists) return null;

    const newToken = crypto.randomUUID();
    await file.setMetadata({
      metadata: {
        firebaseStorageDownloadTokens: newToken,
      },
    });

    return {
      storagePath,
      freshUrl: buildFirebaseDownloadUrl(bucket.name, storagePath, newToken),
    };
  } catch (err) {
    console.warn('[couple-vault] Could not rotate token for', storagePath, err);
    return null;
  }
}

export async function deleteStorageObjectByPathOrUrl(pathOrUrl?: string | null): Promise<boolean> {
  if (!pathOrUrl) return false;
  const storagePath = pathOrUrl.startsWith('http')
    ? extractStoragePathFromUrl(pathOrUrl)
    : pathOrUrl;
  if (!storagePath) return false;

  try {
    const bucket = getAdminBucket();
    await bucket.file(storagePath).delete({ ignoreNotFound: true });
    return true;
  } catch (err) {
    console.warn('[couple-vault] Could not delete storage object', storagePath, err);
    return false;
  }
}

function stripOtherUserReviews(
  data: Record<string, any>,
  keepUid: string
): Record<string, any> {
  const copy: Record<string, any> = {
    ...data,
    visibleTo: [keepUid],
    coupleId: null,
  };

  if (copy.reviews && typeof copy.reviews === 'object' && !Array.isArray(copy.reviews)) {
    const mine = copy.reviews[keepUid];
    copy.reviews = mine ? { [keepUid]: mine } : {};
  }

  if (
    copy.ratingsSummary &&
    typeof copy.ratingsSummary === 'object' &&
    !Array.isArray(copy.ratingsSummary)
  ) {
    const mine = copy.ratingsSummary[keepUid];
    copy.ratingsSummary = mine ? { [keepUid]: mine } : {};
  }

  return copy;
}

async function deleteSubcollection(
  parentRef: FirebaseFirestore.DocumentReference,
  subName: string
): Promise<Array<{ id: string; data: Record<string, any> }>> {
  const snap = await parentRef.collection(subName).get();
  const docs: Array<{ id: string; data: Record<string, any> }> = [];
  for (let i = 0; i < snap.docs.length; i += 400) {
    const chunk = snap.docs.slice(i, i + 400);
    const batch = parentRef.firestore.batch();
    for (const d of chunk) {
      docs.push({ id: d.id, data: d.data() as Record<string, any> });
      batch.delete(d.ref);
    }
    await batch.commit();
  }
  return docs;
}

/**
 * Safely unpairs a couple:
 * 1. Splits personal catalogs (restaurants, wines, cocktails, movies, todos, check-ins, games)
 *    so BOTH people keep their own independent copy & reviews without seeing the ex's reviews.
 * 2. Rotates Storage download tokens on ALL shared intimate/couple media (posts, albums, messages)
 *    so every old URL immediately dies with 403, and moves those docs into a server-only
 *    `archived_couples/{pairKey}` vault with a 90-day auto-purge window.
 * 3. Clears `partnerUid` & `coupleId` on both user documents.
 */
export async function unpairAndArchiveCouple(callerUid: string) {
  const adminDb = getAdminDb();

  const callerRef = adminDb.collection('users').doc(callerUid);
  const callerSnap = await callerRef.get();
  if (!callerSnap.exists) {
    throw new Error('User profile not found.');
  }

  const callerData = callerSnap.data() || {};
  const partnerUid = callerData.partnerUid as string | null;
  const coupleId = callerData.coupleId as string | null;

  if (!partnerUid) {
    throw new Error('You are not currently paired with anyone.');
  }

  const pairKey = pairKeyFor(callerUid, partnerUid);
  const memberUids = [callerUid, partnerUid].sort();
  const rotatedStoragePaths = new Set<string>();
  let splitPersonalCount = 0;

  // 1. Split personal catalogs so both users keep their own reviews & favorites independently
  for (const colName of PERSONAL_CATALOG_COLLECTIONS) {
    const snap = await adminDb
      .collection(colName)
      .where('visibleTo', 'array-contains', callerUid)
      .get();

    for (const docSnap of snap.docs) {
      const data = docSnap.data() as Record<string, any>;
      const visibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [];
      const isSharedWithPartner =
        visibleTo.includes(partnerUid) || (coupleId && data.coupleId === coupleId);
      if (!isSharedWithPartner) continue;

      // Update original doc for callerUid only
      const callerCopy = stripOtherUserReviews(data, callerUid);
      await docSnap.ref.set(callerCopy);

      // Clone independent copy for partnerUid
      const partnerCopy = stripOtherUserReviews(data, partnerUid);
      const partnerDocRef = await adminDb.collection(colName).add(partnerCopy);

      // For restaurants, also clone dishes subcollection to the partner's copy
      if (colName === 'restaurants') {
        const dishesSnap = await docSnap.ref.collection('dishes').get();
        for (const dishDoc of dishesSnap.docs) {
          const dishData = stripOtherUserReviews(dishDoc.data() as Record<string, any>, partnerUid);
          await partnerDocRef.collection('dishes').doc(dishDoc.id).set(dishData);
          const callerDishData = stripOtherUserReviews(
            dishDoc.data() as Record<string, any>,
            callerUid
          );
          await dishDoc.ref.set(callerDishData);
        }
      }

      splitPersonalCount += 1;
    }
  }

  // 2. Archive shared couple media (posts, albums, messages, significant_dates) into locked vault
  const vaultRef = adminDb.collection('archived_couples').doc(pairKey);
  const vaultItemsCol = vaultRef.collection('items');

  // If a prior archived vault existed for the same pair, clean its old items first
  const existingVaultItems = await vaultItemsCol.get();
  if (!existingVaultItems.empty) {
    for (let i = 0; i < existingVaultItems.docs.length; i += 400) {
      const batch = adminDb.batch();
      existingVaultItems.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  const archivedCounts = {
    posts: 0,
    albums: 0,
    messages: 0,
    photosRotated: 0,
    significantDates: 0,
  };

  // Helper to archive a media URL by rotating its download token immediately
  const lockMediaUrl = async (url?: string | null): Promise<string | null> => {
    if (!url) return null;
    const rotated = await rotateStorageObjectToken(url);
    if (rotated) {
      rotatedStoragePaths.add(rotated.storagePath);
      archivedCounts.photosRotated += 1;
      return rotated.storagePath;
    }
    return null;
  };

  // 2a. Archive shared posts
  const postsSnap = await adminDb
    .collection('posts')
    .where('visibleTo', 'array-contains', callerUid)
    .get();
  for (const postDoc of postsSnap.docs) {
    const data = postDoc.data() as Record<string, any>;
    const visibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [];
    const isCouplePost =
      visibleTo.includes(partnerUid) || (coupleId && data.coupleId === coupleId);
    if (!isCouplePost) continue;

    const photoUrls: string[] = Array.isArray(data.photoUrls) ? data.photoUrls : [];
    const lockedPhotoPaths: string[] = [];
    for (const u of photoUrls) {
      const p = await lockMediaUrl(u);
      if (p) lockedPhotoPaths.push(p);
    }

    const comments = await deleteSubcollection(postDoc.ref, 'comments');
    await vaultItemsCol.add({
      kind: 'post',
      originalId: postDoc.id,
      data: { ...data, photoUrls: [], lockedPhotoPaths },
      comments,
      archivedAt: Date.now(),
    });
    await postDoc.ref.delete();
    archivedCounts.posts += 1;
  }

  // 2b. Archive shared albums + album photos
  const albumsSnap = await adminDb
    .collection('albums')
    .where('visibleTo', 'array-contains', callerUid)
    .get();
  for (const albumDoc of albumsSnap.docs) {
    const data = albumDoc.data() as Record<string, any>;
    const visibleTo: string[] = Array.isArray(data.visibleTo) ? data.visibleTo : [];
    const isCoupleAlbum =
      visibleTo.includes(partnerUid) || (coupleId && data.coupleId === coupleId);
    if (!isCoupleAlbum) continue;

    const coverPath = await lockMediaUrl(data.coverPhotoUrl);
    const photos = await deleteSubcollection(albumDoc.ref, 'photos');
    const lockedPhotos: Array<{ id: string; data: Record<string, any> }> = [];
    for (const ph of photos) {
      const lockedPath = await lockMediaUrl(ph.data.url);
      lockedPhotos.push({
        id: ph.id,
        data: { ...ph.data, url: null, lockedPhotoPath: lockedPath },
      });
    }

    await vaultItemsCol.add({
      kind: 'album',
      originalId: albumDoc.id,
      data: { ...data, coverPhotoUrl: null, lockedCoverPath: coverPath },
      photos: lockedPhotos,
      archivedAt: Date.now(),
    });
    await albumDoc.ref.delete();
    archivedCounts.albums += 1;
  }

  // 2c. Archive couple chat messages
  if (coupleId) {
    const msgSnap = await adminDb
      .collection('messages')
      .where('coupleId', '==', coupleId)
      .get();
    for (const msgDoc of msgSnap.docs) {
      const data = msgDoc.data() as Record<string, any>;
      const lockedImagePath = await lockMediaUrl(data.imageUrl);
      await vaultItemsCol.add({
        kind: 'message',
        originalId: msgDoc.id,
        data: {
          ...data,
          imageUrl: lockedImagePath ? null : data.imageUrl || null,
          lockedImagePath,
        },
        archivedAt: Date.now(),
      });
      await msgDoc.ref.delete();
      archivedCounts.messages += 1;
    }

    // 2d. Archive significant dates
    const datesSnap = await adminDb
      .collection('significant_dates')
      .where('coupleId', '==', coupleId)
      .get();
    for (const dateDoc of datesSnap.docs) {
      await vaultItemsCol.add({
        kind: 'significant_date',
        originalId: dateDoc.id,
        data: dateDoc.data(),
        archivedAt: Date.now(),
      });
      await dateDoc.ref.delete();
      archivedCounts.significantDates += 1;
    }
  }

  const totalArchivedDocs =
    archivedCounts.posts +
    archivedCounts.albums +
    archivedCounts.messages +
    archivedCounts.significantDates;

  const nowMs = Date.now();
  const purgeAfterAt = nowMs + RETENTION_MS;

  if (totalArchivedDocs > 0 || rotatedStoragePaths.size > 0) {
    await vaultRef.set({
      pairKey,
      memberUids,
      previousCoupleId: coupleId || null,
      status: 'archived',
      archivedByUid: callerUid,
      archivedAt: nowMs,
      purgeAfterAt,
      restoreRequestedBy: [],
      storagePaths: Array.from(rotatedStoragePaths),
      counts: archivedCounts,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }

  // 3. Unlink both user documents atomically
  const unlinkBatch = adminDb.batch();
  unlinkBatch.set(callerRef, { partnerUid: null, coupleId: null }, { merge: true });
  unlinkBatch.set(
    adminDb.collection('users').doc(partnerUid),
    { partnerUid: null, coupleId: null },
    { merge: true }
  );
  await unlinkBatch.commit();

  // Notify partner gently in-app
  await adminDb
    .collection('notifications')
    .add({
      recipientUid: partnerUid,
      senderUid: callerUid,
      senderName: callerData.name || 'Your former partner',
      type: 'partner',
      message:
        'unpaired your Schmoopie accounts. Your personal catalogs & reviews were preserved, and shared photos/chat were safely decoupled into a 90-day locked vault.',
      link: '/dashboard/account',
      isRead: false,
      createdAt: FieldValue.serverTimestamp(),
    })
    .catch(() => {});

  return {
    pairKey,
    splitPersonalCount,
    archivedCounts,
    vaultCreated: totalArchivedDocs > 0 || rotatedStoragePaths.size > 0,
    purgeAfterAt,
  };
}

/**
 * Checks whether the current user has:
 * - A reunion vault available for their CURRENT partner (both re-paired within 90 days)
 * - Any past archived vaults involving them (so they can irreversibly nuke anytime)
 */
export async function getCoupleVaultStatus(callerUid: string) {
  const adminDb = getAdminDb();
  const userSnap = await adminDb.collection('users').doc(callerUid).get();
  const userData = userSnap.data() || {};
  const partnerUid = (userData.partnerUid as string | null) || null;

  const vaultsSnap = await adminDb
    .collection('archived_couples')
    .where('memberUids', 'array-contains', callerUid)
    .get();

  const nowMs = Date.now();
  let reunionVault: {
    pairKey: string;
    counts: Record<string, number>;
    purgeAfterAt: number;
    daysRemaining: number;
    iRequestedRestore: boolean;
    partnerRequestedRestore: boolean;
  } | null = null;

  const otherVaults: Array<{
    pairKey: string;
    counts: Record<string, number>;
    purgeAfterAt: number;
    daysRemaining: number;
  }> = [];

  for (const d of vaultsSnap.docs) {
    const data = d.data() as Record<string, any>;
    const purgeAfterAt = Number(data.purgeAfterAt || 0);
    if (purgeAfterAt && purgeAfterAt <= nowMs) {
      // Expired — purge in background
      purgeCoupleVaultByPairKey(d.id).catch(() => {});
      continue;
    }

    const daysRemaining = Math.max(1, Math.ceil((purgeAfterAt - nowMs) / 86400_000));
    const restoreRequestedBy: string[] = Array.isArray(data.restoreRequestedBy)
      ? data.restoreRequestedBy
      : [];

    if (partnerUid && d.id === pairKeyFor(callerUid, partnerUid)) {
      reunionVault = {
        pairKey: d.id,
        counts: data.counts || {},
        purgeAfterAt,
        daysRemaining,
        iRequestedRestore: restoreRequestedBy.includes(callerUid),
        partnerRequestedRestore: restoreRequestedBy.includes(partnerUid),
      };
    } else {
      otherVaults.push({
        pairKey: d.id,
        counts: data.counts || {},
        purgeAfterAt,
        daysRemaining,
      });
    }
  }

  return { reunionVault, otherVaults };
}

/**
 * Mutual Reunion Restore:
 * ONLY succeeds when the exact same two UIDs are actively paired again AND both confirm.
 */
export async function requestOrCompleteVaultRestore(callerUid: string) {
  const adminDb = getAdminDb();
  const userSnap = await adminDb.collection('users').doc(callerUid).get();
  const userData = userSnap.data() || {};
  const partnerUid = userData.partnerUid as string | null;
  const coupleId = userData.coupleId as string | null;

  if (!partnerUid || !coupleId) {
    throw new Error('You must be reunited and paired with your partner to restore an archived vault.');
  }

  const pairKey = pairKeyFor(callerUid, partnerUid);
  const vaultRef = adminDb.collection('archived_couples').doc(pairKey);
  const vaultSnap = await vaultRef.get();
  if (!vaultSnap.exists) {
    throw new Error('No archived memory vault was found for your couple.');
  }

  const vaultData = vaultSnap.data() || {};
  if (Number(vaultData.purgeAfterAt || 0) <= Date.now()) {
    await purgeCoupleVaultByPairKey(pairKey);
    throw new Error('This 90-day archive expired and was permanently purged.');
  }

  const currentRequested: string[] = Array.isArray(vaultData.restoreRequestedBy)
    ? vaultData.restoreRequestedBy
    : [];
  const nextRequested = Array.from(new Set([...currentRequested, callerUid]));

  const bothConfirmed = nextRequested.includes(callerUid) && nextRequested.includes(partnerUid);
  if (!bothConfirmed) {
    await vaultRef.set(
      {
        restoreRequestedBy: nextRequested,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    await adminDb
      .collection('notifications')
      .add({
        recipientUid: partnerUid,
        senderUid: callerUid,
        senderName: userData.name || 'Your Schmoopie',
        type: 'partner',
        message:
          'requested to restore your archived photos & chat vault! Visit Account Settings to confirm.',
        link: '/dashboard/account',
        isRead: false,
        createdAt: FieldValue.serverTimestamp(),
      })
      .catch(() => {});

    return { status: 'waiting_for_partner' as const };
  }

  // Both partners confirmed! Mint fresh tokens & restore all archived items into live collections
  const visibleTo = [callerUid, partnerUid];
  const itemsSnap = await vaultRef.collection('items').get();
  const restored = { posts: 0, albums: 0, messages: 0, significantDates: 0 };

  for (const itemDoc of itemsSnap.docs) {
    const item = itemDoc.data() as Record<string, any>;
    const kind = item.kind as string;
    const rawData = (item.data || {}) as Record<string, any>;

    if (kind === 'post') {
      const lockedPaths: string[] = Array.isArray(rawData.lockedPhotoPaths)
        ? rawData.lockedPhotoPaths
        : [];
      const freshUrls: string[] = [];
      for (const p of lockedPaths) {
        const rotated = await rotateStorageObjectToken(p);
        if (rotated?.freshUrl) freshUrls.push(rotated.freshUrl);
      }
      const { lockedPhotoPaths: _drop, ...rest } = rawData;
      const newPostRef = await adminDb.collection('posts').add({
        ...rest,
        photoUrls: freshUrls,
        visibleTo,
        coupleId,
      });
      if (Array.isArray(item.comments)) {
        for (const c of item.comments) {
          await newPostRef.collection('comments').add(c.data || {});
        }
      }
      restored.posts += 1;
    } else if (kind === 'album') {
      const coverRotated = rawData.lockedCoverPath
        ? await rotateStorageObjectToken(rawData.lockedCoverPath)
        : null;
      const { lockedCoverPath: _drop, ...rest } = rawData;
      const newAlbumRef = await adminDb.collection('albums').add({
        ...rest,
        coverPhotoUrl: coverRotated?.freshUrl || null,
        visibleTo,
        coupleId,
      });
      if (Array.isArray(item.photos)) {
        for (const ph of item.photos) {
          const phData = ph.data || {};
          const phRotated = phData.lockedPhotoPath
            ? await rotateStorageObjectToken(phData.lockedPhotoPath)
            : null;
          const { lockedPhotoPath: _dropPh, ...restPh } = phData;
          if (phRotated?.freshUrl) {
            await newAlbumRef.collection('photos').add({
              ...restPh,
              url: phRotated.freshUrl,
            });
          }
        }
      }
      restored.albums += 1;
    } else if (kind === 'message') {
      const imgRotated = rawData.lockedImagePath
        ? await rotateStorageObjectToken(rawData.lockedImagePath)
        : null;
      const { lockedImagePath: _drop, ...rest } = rawData;
      await adminDb.collection('messages').add({
        ...rest,
        imageUrl: imgRotated?.freshUrl || rest.imageUrl || null,
        visibleTo,
        coupleId,
      });
      restored.messages += 1;
    } else if (kind === 'significant_date') {
      await adminDb.collection('significant_dates').add({
        ...rawData,
        coupleId,
      });
      restored.significantDates += 1;
    }
  }

  // Delete vault metadata & items subcollection (keep the Storage files since they are live again!)
  for (let i = 0; i < itemsSnap.docs.length; i += 400) {
    const batch = adminDb.batch();
    itemsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  await vaultRef.delete();

  return { status: 'restored' as const, restored };
}

/**
 * Irreversible nuke of a specific archived couple vault — permanently deletes
 * every Cloud Storage object + Firestore archive document.
 */
export async function purgeCoupleVaultByPairKey(pairKey: string): Promise<{
  deletedFiles: number;
  deletedDocs: number;
}> {
  const adminDb = getAdminDb();
  const vaultRef = adminDb.collection('archived_couples').doc(pairKey);
  const vaultSnap = await vaultRef.get();
  if (!vaultSnap.exists) {
    return { deletedFiles: 0, deletedDocs: 0 };
  }

  const data = vaultSnap.data() || {};
  const storagePaths: string[] = Array.isArray(data.storagePaths) ? data.storagePaths : [];
  let deletedFiles = 0;

  for (const p of storagePaths) {
    const ok = await deleteStorageObjectByPathOrUrl(p);
    if (ok) deletedFiles += 1;
  }

  const itemsSnap = await vaultRef.collection('items').get();
  let deletedDocs = itemsSnap.size;
  for (let i = 0; i < itemsSnap.docs.length; i += 400) {
    const batch = adminDb.batch();
    itemsSnap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }

  await vaultRef.delete();
  deletedDocs += 1;

  return { deletedFiles, deletedDocs };
}

/**
 * Irreversible nuke called whenever a user deletes their account (self-delete OR admin delete):
 * 1. If currently paired, first unpairs cleanly (so the ex keeps their own food/wine reviews)
 *    and moves shared intimate media to a vault, then IMMEDIATELY irreversibly nukes that vault!
 * 2. Irreversibly nukes ALL past archived vaults involving `uid`!
 * 3. Deletes `dating_profiles/{uid}` and any active `dating_matches` involving `uid`.
 */
export async function purgeCoupleVaultsForUser(uid: string): Promise<{
  vaultsPurged: number;
  filesDeleted: number;
}> {
  const adminDb = getAdminDb();

  // If currently paired, unpair into a vault first so personal catalogs split safely
  // and shared intimate media paths are gathered for immediate irreversible deletion.
  const userSnap = await adminDb.collection('users').doc(uid).get();
  if (userSnap.exists && userSnap.data()?.partnerUid) {
    try {
      await unpairAndArchiveCouple(uid);
    } catch (err) {
      console.warn('[couple-vault] Pre-delete unpair warning:', err);
    }
  }

  // Irreversibly purge EVERY archived vault involving this user
  const vaultsSnap = await adminDb
    .collection('archived_couples')
    .where('memberUids', 'array-contains', uid)
    .get();

  let vaultsPurged = 0;
  let filesDeleted = 0;
  for (const d of vaultsSnap.docs) {
    const res = await purgeCoupleVaultByPairKey(d.id);
    vaultsPurged += 1;
    filesDeleted += res.deletedFiles;
  }

  // Also clean up dating profile & active dating matches
  await adminDb.collection('dating_profiles').doc(uid).delete().catch(() => {});
  const matchesSnap = await adminDb
    .collection('dating_matches')
    .where('memberUids', 'array-contains', uid)
    .get()
    .catch(() => null);
  if (matchesSnap && !matchesSnap.empty) {
    for (const m of matchesSnap.docs) {
      await deleteSubcollection(m.ref, 'messages').catch(() => {});
      await m.ref.delete().catch(() => {});
    }
  }

  return { vaultsPurged, filesDeleted };
}

/**
 * Purges all archived vaults past their 90-day retention window (callable from Admin Panel).
 */
export async function purgeExpiredCoupleVaults(): Promise<{
  vaultsPurged: number;
  filesDeleted: number;
}> {
  const adminDb = getAdminDb();
  const nowMs = Date.now();
  const snap = await adminDb
    .collection('archived_couples')
    .where('purgeAfterAt', '<=', nowMs)
    .get();

  let vaultsPurged = 0;
  let filesDeleted = 0;
  for (const d of snap.docs) {
    const res = await purgeCoupleVaultByPairKey(d.id);
    vaultsPurged += 1;
    filesDeleted += res.deletedFiles;
  }
  return { vaultsPurged, filesDeleted };
}
