
'use server';
/**
 * @fileOverview A Genkit flow to import user data from a backup file.
 *
 * - importData - A function that handles the data import process.
 * - ImportDataInput - The input type for the importData function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import {db, storage} from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  writeBatch,
  doc,
  setDoc,
} from 'firebase/firestore';
import {
    ref as storageRef,
    uploadString,
    getDownloadURL,
    deleteObject,
} from 'firebase/storage';

const ImportDataInputSchema = z.object({
  coupleId: z.string().describe('The couple ID to import data for.'),
  userId: z.string().describe('The UID of the user initiating the import.'),
  backupJson: z.string().describe('The JSON string of the backup data.'),
});
export type ImportDataInput = z.infer<typeof ImportDataInputSchema>;

async function deleteAllDataForCouple(coupleId: string) {
    const collectionsToDelete = ['wines', 'cocktails', 'restaurants', 'movies', 'todos', 'significant_dates'];
    const photoUrlsToDelete: string[] = [];

    // This must be done sequentially to avoid race conditions with subcollection deletions
    for (const collectionName of collectionsToDelete) {
        const q = query(collection(db, collectionName), where('coupleId', '==', coupleId));
        const snapshot = await getDocs(q);
        const batch = writeBatch(db);

        for (const docSnap of snapshot.docs) {
            const data = docSnap.data();
            if (data.photoUrl) photoUrlsToDelete.push(data.photoUrl);

            // Handle subcollections (restaurants -> dishes)
            if (collectionName === 'restaurants') {
                const dishesSnapshot = await getDocs(collection(docSnap.ref, 'dishes'));
                for (const dishDoc of dishesSnapshot.docs) {
                     const dishData = dishDoc.data();
                     if (dishData.photoUrl) photoUrlsToDelete.push(dishData.photoUrl);
                     batch.delete(dishDoc.ref);
                }
            }
            batch.delete(docSnap.ref);
        }
        await batch.commit();
    }

    // Delete photos from storage
    for (const url of photoUrlsToDelete) {
        try {
            const photoRef = storageRef(storage, url);
            await deleteObject(photoRef);
        } catch (error: any) {
            if (error.code !== 'storage/object-not-found') {
                console.warn(`Could not delete old photo during restore: ${url}`, error);
            }
        }
    }
}

async function uploadDataUri(dataUri: string, path: string): Promise<string> {
    const fileRef = storageRef(storage, path);
    await uploadString(fileRef, dataUri, 'data_url');
    return await getDownloadURL(fileRef);
}

// Recursive function to convert ISO date strings in an object to Date objects
function convertDates(obj: any) {
    for (const key in obj) {
        if (typeof obj[key] === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}.\d{3}Z$/.test(obj[key])) {
            obj[key] = new Date(obj[key]);
        } else if (typeof obj[key] === 'object' && obj[key] !== null) {
            convertDates(obj[key]);
        }
    }
}

export const importDataFlow = ai.defineFlow(
  {
    name: 'importDataFlow',
    inputSchema: ImportDataInputSchema,
    outputSchema: z.object({ success: z.boolean(), message: z.string() }),
  },
  async ({ coupleId, userId, backupJson }) => {
    try {
        await deleteAllDataForCouple(coupleId);

        const backupData = JSON.parse(backupJson);
        const collections = backupData.collections;

        for (const collectionName in collections) {
            if (!collections.hasOwnProperty(collectionName)) continue;
            const items = collections[collectionName];
            
            for (const item of items) {
                const { id, photoDataUri, dishes, experiences, ...itemData } = item;
                const docRef = doc(db, collectionName, id);

                convertDates(itemData);
                
                if (photoDataUri) {
                    const path = `${collectionName}/${userId}/${Date.now()}-${Math.random()}`;
                    itemData.photoUrl = await uploadDataUri(photoDataUri, path);
                }
                
                // Use a new batch for each main item and its subcollections to avoid oversized batches
                const batch = writeBatch(db);
                batch.set(docRef, itemData);
                
                // Handle subcollections
                if (dishes && Array.isArray(dishes)) {
                    for (const dish of dishes) {
                        const { id: dishId, photoDataUri: dishPhotoUri, ...dishData } = dish;
                        const dishDocRef = doc(db, collectionName, id, 'dishes', dishId);
                        
                        convertDates(dishData);

                        if (dishPhotoUri) {
                            const path = `${collectionName}/${id}/dishes/${Date.now()}-${Math.random()}`;
                            dishData.photoUrl = await uploadDataUri(dishPhotoUri, path);
                        }
                        batch.set(dishDocRef, dishData);
                    }
                }

                if (experiences && Array.isArray(experiences)) {
                    for (const exp of experiences) {
                        const { id: expId, ...expData } = exp;
                        const expDocRef = doc(db, collectionName, id, 'experiences', expId);
                        
                        convertDates(expData);

                        batch.set(expDocRef, expData);
                    }
                }
                await batch.commit();
            }
        }

        return { success: true, message: 'Data restored successfully! Please refresh the page.' };
    } catch (error: any) {
        console.error("Restore failed:", error);
        return { success: false, message: `Restore failed: ${error.message}` };
    }
  }
);

export async function importData(input: ImportDataInput) {
    return await importDataFlow(input);
}
