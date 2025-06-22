
'use client';

import { useCallback } from 'react';
import { useUser } from '@/context/user-context';
import { logError as logErrorToFirestore } from '@/lib/error-logger';
import { useToast } from './use-toast';

interface ToastOptions {
  title: string;
  description?: string;
}

/**
 * A custom hook to handle logging errors to Firestore and showing a user-friendly toast.
 * @returns A function to call when an error is caught.
 */
export const useErrorLogger = () => {
    const { user } = useUser();
    const { toast } = useToast();

    const logAndToastError = useCallback((error: any, context: string, toastOptions: ToastOptions) => {
        // Log the detailed error to Firestore for troubleshooting.
        logErrorToFirestore(error, user, context);

        // Show a user-friendly toast notification.
        toast({
            variant: 'destructive',
            title: toastOptions.title,
            description: toastOptions.description || 'This has been logged for our team to review.',
        });
    }, [user, toast]);

    return logAndToastError;
};
