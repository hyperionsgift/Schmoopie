'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { markBiometricSessionUnlocked } from '@/lib/biometrics';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, Loader2 } from 'lucide-react';

function MobileGoogleAuthCompleteContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';
  const [error, setError] = useState<string | null>(null);
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    if (!token) {
      setError('Missing sign-in token. Please try signing in again.');
      return;
    }

    signInWithCustomToken(auth, token)
      .then((cred) => {
        markBiometricSessionUnlocked(cred.user.uid);
        router.replace('/dashboard');
      })
      .catch((err: any) => {
        setError(err?.message || 'Could not complete sign-in. Please try again.');
      });
  }, [token, router]);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
      <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="mx-auto flex items-center justify-center">
            <SchmoopieLogo className="h-12 w-12 shadow-md" />
          </div>
          {error ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
                <AlertCircle className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Sign-In Failed</CardTitle>
              <CardDescription className="text-sm text-destructive/90">
                {error}
              </CardDescription>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <CardTitle className="font-headline text-2xl">Welcome to Schmoopie</CardTitle>
              <CardDescription className="text-sm">
                Finishing your sign-in...
              </CardDescription>
            </>
          )}
        </CardHeader>
        {error && (
          <CardContent className="pt-4">
            <Button asChild className="w-full rounded-full">
              <Link href="/login">Back to Log In</Link>
            </Button>
          </CardContent>
        )}
      </Card>
    </div>
  );
}

export default function MobileGoogleAuthCompletePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <MobileGoogleAuthCompleteContent />
    </Suspense>
  );
}
