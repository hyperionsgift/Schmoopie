
import { db } from '@/lib/firebase';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import type { User } from '@/context/user-context';

/**
 * Logs an error to the Firestore 'error_logs' collection.
 * This function should be called from the client-side.
 * @param error - The error object.
 * @param user - The current user object from useUser().
 * @param context - A string describing the context in which the error occurred (e.g., function name).
 * @param pageUrl - The URL of the page where the error occurred.
 */
export const logError = async (error: any, user: User | null, context?: string, pageUrl?: string) => {
    try {
        await addDoc(collection(db, 'error_logs'), {
            userId: user?.uid ?? 'unknown_user',
            coupleId: user?.coupleId ?? null,
            userName: user?.name ?? 'Anonymous',
            userEmail: user?.email ?? 'unknown_email',
            timestamp: serverTimestamp(),
            errorMessage: error.message || 'An unknown error occurred',
            errorStack: error.stack || null,
            pageUrl: pageUrl || 'URL not captured',
            context: context || 'No context provided',
        });
        // Also log to the browser console for local development debugging
        console.error(`[Error Logged to Firestore] Context: ${context}`, error);
    } catch (loggingError) {
        // If logging to Firestore fails, log both errors to the console.
        console.error("FATAL: Could not write to error_logs collection.", loggingError);
        console.error("Original Error:", error);
    }
};
