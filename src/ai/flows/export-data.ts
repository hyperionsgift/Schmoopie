
'use server';
/**
 * @fileOverview A Genkit flow to export all of a user's (and their partner's) data.
 *
 * - exportData - A function that handles the data export process.
 * - ExportDataInput - The input type for the exportData function.
 * - ExportDataOutput - The return type for the exportData function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';
import {db} from '@/lib/firebase';
import {
  collection,
  query,
  where,
  getDocs,
  type Timestamp,
} from 'firebase/firestore';

const ExportDataInputSchema = z.object({
  coupleId: z.string().describe('The couple ID to export data for.'),
});
export type ExportDataInput = z.infer<typeof ExportDataInputSchema>;

// We can't return a complex object, so we'll return a JSON string
const ExportDataOutputSchema = z.string().describe('A JSON string representing all the user data.');
export type ExportDataOutput = z.infer<typeof ExportDataOutputSchema>;

async function urlToDataUri(url: string): Promise<string | null> {
  if (!url || !url.startsWith('http')) {
    return null;
  }
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to fetch image: ${response.statusText}`);
    }
    const contentType = response.headers.get('content-type') || 'application/octet-stream';
    const buffer = await response.arrayBuffer();
    const base64 = Buffer.from(buffer).toString('base64');
    return `data:${contentType};base64,${base64}`;
  } catch (error) {
    console.error(`Could not convert URL to data URI: ${url}`, error);
    return null; // Return null on failure
  }
}

// A recursive function to process documents and their subcollections
async function processDoc(doc: any): Promise<any> {
    const data = doc.data();
    const processedData: any = { id: doc.id };

    for (const key in data) {
        const value = data[key];
        if (value instanceof Object && 'toDate' in value) { // Check for Firestore Timestamp
            processedData[key] = (value as Timestamp).toDate().toISOString();
        } else if (key === 'photoUrl' && typeof value === 'string') {
            processedData.photoDataUri = await urlToDataUri(value);
        } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
             processedData[key] = await processObject(value);
        } else {
            processedData[key] = value;
        }
    }
    
    // Special handling for restaurants to include dishes
    if (doc.ref.path.startsWith('restaurants/')) {
        const dishesCol = collection(db, doc.ref.path, 'dishes');
        const dishesSnapshot = await getDocs(dishesCol);
        processedData.dishes = await Promise.all(dishesSnapshot.docs.map(processDoc));
    }
    
    // Special handling for wines/cocktails to include experiences
     if (doc.ref.path.startsWith('wines/') || doc.ref.path.startsWith('cocktails/')) {
        const experiencesCol = collection(db, doc.ref.path, 'experiences');
        const experiencesSnapshot = await getDocs(experiencesCol);
        processedData.experiences = await Promise.all(experiencesSnapshot.docs.map(processDoc));
    }

    return processedData;
}

// Processes nested objects within a document
async function processObject(obj: any): Promise<any> {
    const processedObj: any = {};
    for (const key in obj) {
        const value = obj[key];
        if (value instanceof Object && 'toDate' in value) {
            processedObj[key] = (value as Timestamp).toDate().toISOString();
        } else if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
            processedObj[key] = await processObject(value);
        } else {
            processedObj[key] = value;
        }
    }
    return processedObj;
}


export const exportDataFlow = ai.defineFlow(
  {
    name: 'exportDataFlow',
    inputSchema: ExportDataInputSchema,
    outputSchema: ExportDataOutputSchema,
  },
  async ({ coupleId }) => {
    const collectionsToExport = [
      'wines',
      'cocktails',
      'restaurants',
      'movies',
      'todos',
      'significant_dates',
    ];

    const backupData: any = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      collections: {},
    };

    for (const collectionName of collectionsToExport) {
      const collRef = collection(db, collectionName);
      const q = query(collRef, where('coupleId', '==', coupleId));
      const snapshot = await getDocs(q);
      
      backupData.collections[collectionName] = await Promise.all(
          snapshot.docs.map(processDoc)
      );
    }
    
    return JSON.stringify(backupData, null, 2);
  }
);


export async function exportData(input: ExportDataInput): Promise<ExportDataOutput> {
  return await exportDataFlow(input);
}
