'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, appleProvider } from '@/lib/firebase';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2 } from 'lucide-react';

async function ensureUserDoc(firebaseUser: FirebaseUser) {
  const userDocRef = doc(db, 'users', firebaseUser.uid);
  const docSnap = await getDoc(userDocRef);
  if (!docSnap.exists()) {
    await setDoc(userDocRef, {
      uid: firebaseUser.uid,
      name: firebaseUser.displayName || null,
      email: firebaseUser.email?.toLowerCase() || null,
      phoneNumber: firebaseUser.phoneNumber || null,
      createdAt: serverTimestamp(),
      coupleId: null,
      partnerUid: null,
      profilePictureUrl: firebaseUser.photoURL || null,
      onboardingCompleted: true,
      preferences: {
        enableNotifications: true,
        theme: 'neo-glass',
      },
    });
  }
}

export default function MobileAppleAuthPage() {
  const [status, setStatus] = useState<'ready' | 'working' | 'returning' | 'error'>('working');
  const [message, setMessage] = useState('Connecting to Apple...');
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);
  const startedRef = useRef(false);

  const handoffToNativeApp = async (firebaseUser: FirebaseUser) => {
    setStatus('working');
    setMessage('Signing you into the Schmoopie app...');
    await ensureUserDoc(firebaseUser);

    const idToken = await firebaseUser.getIdToken(true);
    const res = await fetch('/api/auth/mobile-handoff', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.customToken) {
      throw new Error(data.error || 'Could not hand off sign-in to the app.');
    }

    const callbackUrl = `schmoopie://auth-callback?token=${encodeURIComponent(data.customToken)}`;
    setDeepLinkUrl(callbackUrl);
    setStatus('returning');
    setMessage('Signed in! Returning you to Schmoopie...');
    window.location.href = callbackUrl;
  };

  const startAppleFlow = async () => {
    setStatus('working');
    setMessage('Opening Sign in with Apple...');
    try {
      const result = await signInWithPopup(auth, appleProvider);
      await handoffToNativeApp(result.user);
    } catch (err: any) {
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setMessage('Redirecting to Apple...');
        await signInWithRedirect(auth, appleProvider);
        return;
      }
      if (err?.code === 'auth/popup-closed-by-user') {
        setStatus('ready');
        setMessage('Tap below when you are ready to continue with Apple.');
        return;
      }
      setStatus('error');
      setMessage(err?.message || 'Sign in with Apple could not complete. Please try again.');
    }
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const resumeOrPrompt = async () => {
      try {
        const redirectResult = await getRedirectResult(auth);
        if (redirectResult?.user) {
          await handoffToNativeApp(redirectResult.user);
          return;
        }
        setStatus('ready');
        setMessage('Tap below to sign in with your Apple Account and jump right back into Schmoopie.');
      } catch (err: any) {
        setStatus('error');
        setMessage(err?.message || 'Could not complete Sign in with Apple. Please try again.');
      }
    };

    resumeOrPrompt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
      <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="mx-auto flex items-center justify-center">
            <SchmoopieLogo className="h-12 w-12 shadow-md" />
          </div>

          {status === 'returning' ? (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
              <CheckCircle2 className="h-6 w-6" />
            </div>
          ) : status === 'error' ? (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
              <AlertCircle className="h-6 w-6" />
            </div>
          ) : status === 'working' ? (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
          ) : null}

          <CardTitle className="font-headline text-2xl">
            {status === 'returning' ? 'All Set!' : 'Sign in with Apple'}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {message}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4 space-y-3">
          {(status === 'ready' || status === 'error') && (
            <Button
              type="button"
              onClick={startAppleFlow}
              className="w-full rounded-xl bg-black text-white hover:bg-black/90 dark:bg-white dark:text-black dark:hover:bg-white/90 font-semibold h-12 text-[15px] shadow-sm border border-black/10 dark:border-white/20"
            >
              <svg
                className="h-5 w-5 mr-2 shrink-0 fill-current"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
              </svg>
              Sign in with Apple
            </Button>
          )}

          {status === 'returning' && deepLinkUrl && (
            <Button
              asChild
              className="schmoopie-cta w-full rounded-full font-semibold h-11"
            >
              <a href={deepLinkUrl}>
                <ExternalLink className="h-4 w-4 mr-2" />
                Return to Schmoopie App
              </a>
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
