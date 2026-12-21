import { auth, db } from '@/lib/firebase';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import type { User } from '@/context/user-context';

/**
 * Logs an error to the Firestore 'error_logs' collection when signed in,
 * or to the browser console when unauthenticated.
 */
export const logError = async (
  error: unknown,
  user: User | null,
  context?: string,
  pageUrl?: string
) => {
  const errObj = error instanceof Error ? error : new Error(String(error));

  // Firestore rules require an authenticated user to write to error_logs.
  if (!auth.currentUser) {
    console.error(`[Unauthenticated Error] Context: ${context || 'none'}`, errObj);
    return;
  }

  try {
    await addDoc(collection(db, 'error_logs'), {
      userId: user?.uid ?? auth.currentUser.uid,
      coupleId: user?.coupleId ?? null,
      userName: user?.name ?? auth.currentUser.displayName ?? 'Anonymous',
      userEmail: user?.email ?? auth.currentUser.email ?? 'unknown_email',
      timestamp: serverTimestamp(),
      errorMessage: errObj.message || 'An unknown error occurred',
      errorStack: errObj.stack || null,
      pageUrl: pageUrl || 'URL not captured',
      context: context || 'No context provided',
    });
    console.error(`[Error Logged to Firestore] Context: ${context}`, errObj);
  } catch (loggingError) {
    console.error('Could not write to error_logs collection.', loggingError);
    console.error('Original Error:', errObj);
  }
};
