import { db, storage } from '@/lib/firebase';
import type { User } from '@/context/user-context';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Timestamp,
} from 'firebase/firestore';
import {
  ref as storageRef,
  uploadString,
  getDownloadURL,
  deleteObject,
} from 'firebase/storage';

// Backups intentionally exclude private chat messages and shared photo posts/albums
// so intimate couple media is never exported into personal backup files.
const SHARED_COLLECTIONS = ['wines', 'cocktails', 'restaurants', 'movies', 'todos', 'rummy_series', 'rummy_games', 'couple_games', 'couple_events', 'checkins'] as const;
const ALLOWED_COLLECTIONS = new Set<string>([...SHARED_COLLECTIONS, 'significant_dates']);

function isTimestamp(value: unknown): value is Timestamp {
  return (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as Timestamp).toDate === 'function'
  );
}

function serializeValue(value: unknown): unknown {
  if (isTimestamp(value)) {
    return value.toDate().toISOString();
  }
  if (Array.isArray(value)) {
    return value.map(serializeValue);
  }
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeValue(v);
    }
    return out;
  }
  return value;
}

async function serializeDoc(docSnap: QueryDocumentSnapshot): Promise<Record<string, unknown>> {
  const processed = serializeValue(docSnap.data()) as Record<string, unknown>;
  processed.id = docSnap.id;

  if (docSnap.ref.parent.id === 'restaurants') {
    const dishesSnap = await getDocs(collection(db, docSnap.ref.path, 'dishes'));
    processed.dishes = await Promise.all(dishesSnap.docs.map(serializeDoc));
  }

  if (docSnap.ref.parent.id === 'wines' || docSnap.ref.parent.id === 'cocktails') {
    const expSnap = await getDocs(collection(db, docSnap.ref.path, 'experiences'));
    processed.experiences = await Promise.all(expSnap.docs.map(serializeDoc));
  }

  return processed;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function reviveDates(obj: unknown): unknown {
  if (typeof obj === 'string' && ISO_DATE_RE.test(obj)) {
    return new Date(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(reviveDates);
  }
  if (typeof obj === 'object' && obj !== null) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = reviveDates(v);
    }
    return out;
  }
  return obj;
}

async function uploadDataUri(dataUri: string, path: string): Promise<string> {
  const fileRef = storageRef(storage, path);
  await uploadString(fileRef, dataUri, 'data_url');
  return getDownloadURL(fileRef);
}

/**
 * Exports all Schmoopie data visible to the signed-in user as a JSON string.
 */
export async function exportUserData(user: User): Promise<string> {
  const backupData: {
    version: string;
    exportedAt: string;
    collections: Record<string, Record<string, unknown>[]>;
  } = {
    version: '2.0.0',
    exportedAt: new Date().toISOString(),
    collections: {},
  };

  for (const collectionName of SHARED_COLLECTIONS) {
    const q = query(
      collection(db, collectionName),
      where('visibleTo', 'array-contains', user.uid)
    );
    const snapshot = await getDocs(q);
    backupData.collections[collectionName] = await Promise.all(
      snapshot.docs.map(serializeDoc)
    );
  }

  if (user.coupleId) {
    const datesQuery = query(
      collection(db, 'significant_dates'),
      where('coupleId', '==', user.coupleId)
    );
    const datesSnap = await getDocs(datesQuery);
    backupData.collections.significant_dates = await Promise.all(
      datesSnap.docs.map(serializeDoc)
    );
  } else {
    backupData.collections.significant_dates = [];
  }

  return JSON.stringify(backupData, null, 2);
}

async function deleteExistingData(user: User): Promise<void> {
  const photoUrlsToDelete: string[] = [];

  for (const collectionName of SHARED_COLLECTIONS) {
    const q = query(
      collection(db, collectionName),
      where('visibleTo', 'array-contains', user.uid)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) continue;

    for (const docSnap of snapshot.docs) {
      const batch = writeBatch(db);
      const data = docSnap.data();
      if (typeof data.photoUrl === 'string' && data.photoUrl) {
        photoUrlsToDelete.push(data.photoUrl);
      }

      if (collectionName === 'restaurants') {
        const dishesSnap = await getDocs(collection(docSnap.ref, 'dishes'));
        for (const dishDoc of dishesSnap.docs) {
          const dishData = dishDoc.data();
          if (typeof dishData.photoUrl === 'string' && dishData.photoUrl) {
            photoUrlsToDelete.push(dishData.photoUrl);
          }
          batch.delete(dishDoc.ref);
        }
      }

      if (collectionName === 'wines' || collectionName === 'cocktails') {
        const expSnap = await getDocs(collection(docSnap.ref, 'experiences'));
        for (const expDoc of expSnap.docs) {
          batch.delete(expDoc.ref);
        }
      }

      batch.delete(docSnap.ref);
      await batch.commit();
    }
  }

  if (user.coupleId) {
    const datesSnap = await getDocs(
      query(collection(db, 'significant_dates'), where('coupleId', '==', user.coupleId))
    );
    if (!datesSnap.empty) {
      const batch = writeBatch(db);
      datesSnap.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }

  for (const url of photoUrlsToDelete) {
    try {
      await deleteObject(storageRef(storage, url));
    } catch (error: unknown) {
      const code = (error as { code?: string })?.code;
      if (code !== 'storage/object-not-found') {
        console.warn(`Could not delete old photo during restore: ${url}`, error);
      }
    }
  }
}

/**
 * Validates a backup JSON file first, then replaces the user's/couple's data cleanly.
 */
export async function importUserData(
  user: User,
  backupJson: string
): Promise<{ success: boolean; message: string }> {
  let parsed: { collections?: Record<string, unknown> };
  try {
    parsed = JSON.parse(backupJson);
  } catch {
    return { success: false, message: 'Invalid JSON file. No existing data was modified.' };
  }

  if (!parsed || typeof parsed !== 'object' || !parsed.collections || typeof parsed.collections !== 'object') {
    return {
      success: false,
      message: 'Backup file is missing the "collections" section. No existing data was modified.',
    };
  }

  const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];

  try {
    await deleteExistingData(user);

    for (const [collectionName, rawItems] of Object.entries(parsed.collections)) {
      if (!ALLOWED_COLLECTIONS.has(collectionName) || !Array.isArray(rawItems)) continue;
      if (collectionName === 'significant_dates' && !user.coupleId) continue;

      for (const rawItem of rawItems) {
        if (!rawItem || typeof rawItem !== 'object') continue;
        const { id, photoDataUri, dishes, experiences, ...rest } = rawItem as Record<string, unknown>;
        const itemData = reviveDates(rest) as Record<string, unknown>;

        if (collectionName === 'significant_dates') {
          itemData.coupleId = user.coupleId;
        } else {
          itemData.visibleTo = visibleTo;
          itemData.coupleId = user.coupleId ?? null;
          if (!itemData.userId) itemData.userId = user.uid;
        }

        const docRef =
          typeof id === 'string' && id.length > 0
            ? doc(db, collectionName, id)
            : doc(collection(db, collectionName));

        if (typeof photoDataUri === 'string' && photoDataUri.startsWith('data:')) {
          const path = `${collectionName}/${user.uid}/${Date.now()}-${Math.random().toString(36).slice(2)}`;
          itemData.photoUrl = await uploadDataUri(photoDataUri, path);
        }

        const batch = writeBatch(db);
        batch.set(docRef, itemData);

        if (collectionName === 'restaurants' && Array.isArray(dishes)) {
          for (const rawDish of dishes) {
            if (!rawDish || typeof rawDish !== 'object') continue;
            const { id: dishId, photoDataUri: dishPhotoUri, ...dishRest } = rawDish as Record<string, unknown>;
            const dishData = reviveDates(dishRest) as Record<string, unknown>;
            const dishDocRef =
              typeof dishId === 'string' && dishId.length > 0
                ? doc(db, 'restaurants', docRef.id, 'dishes', dishId)
                : doc(collection(db, 'restaurants', docRef.id, 'dishes'));

            if (typeof dishPhotoUri === 'string' && dishPhotoUri.startsWith('data:')) {
              const path = `dishes/${docRef.id}/${Date.now()}-${Math.random().toString(36).slice(2)}`;
              dishData.photoUrl = await uploadDataUri(dishPhotoUri, path);
            }
            batch.set(dishDocRef, dishData);
          }
        }

        if ((collectionName === 'wines' || collectionName === 'cocktails') && Array.isArray(experiences)) {
          for (const rawExp of experiences) {
            if (!rawExp || typeof rawExp !== 'object') continue;
            const { id: expId, ...expRest } = rawExp as Record<string, unknown>;
            const expData = reviveDates(expRest) as Record<string, unknown>;
            const expDocRef =
              typeof expId === 'string' && expId.length > 0
                ? doc(db, collectionName, docRef.id, 'experiences', expId)
                : doc(collection(db, collectionName, docRef.id, 'experiences'));
            batch.set(expDocRef, expData);
          }
        }

        await batch.commit();
      }
    }

    return { success: true, message: 'Data restored successfully!' };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('Restore failed:', error);
    return { success: false, message: `Restore failed: ${message}` };
  }
}
