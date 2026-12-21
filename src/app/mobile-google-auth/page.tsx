'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  signInWithPopup,
  signInWithRedirect,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '@/lib/firebase';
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
      name: firebaseUser.displayName,
      email: firebaseUser.email?.toLowerCase() || null,
      phoneNumber: firebaseUser.phoneNumber || null,
      createdAt: serverTimestamp(),
      coupleId: null,
      partnerUid: null,
      profilePictureUrl: firebaseUser.photoURL,
      onboardingCompleted: true,
      preferences: {
        enableNotifications: true,
        theme: 'neo-glass',
      },
    });
  }
}

export default function MobileGoogleAuthPage() {
  const [status, setStatus] = useState<'ready' | 'working' | 'returning' | 'error'>('working');
  const [message, setMessage] = useState('Connecting to Google...');
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);
  const startedRef = useRef(false);

  const handoffToAndroidApp = async (firebaseUser: FirebaseUser) => {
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

  const startGoogleFlow = async () => {
    setStatus('working');
    setMessage('Opening Google Sign-In...');
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await handoffToAndroidApp(result.user);
    } catch (err: any) {
      if (
        err?.code === 'auth/popup-blocked' ||
        err?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        setMessage('Redirecting to Google...');
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      if (err?.code === 'auth/popup-closed-by-user') {
        setStatus('ready');
        setMessage('Tap below when you are ready to continue with Google.');
        return;
      }
      setStatus('error');
      setMessage(err?.message || 'Google Sign-In could not complete. Please try again.');
    }
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const resumeOrPrompt = async () => {
      try {
        const redirectResult = await getRedirectResult(auth);
        if (redirectResult?.user) {
          await handoffToAndroidApp(redirectResult.user);
          return;
        }
        // Always show a clear 1-tap button so popup/redirect is initiated by a trusted user gesture
        setStatus('ready');
        setMessage('Tap below to pick your Google account and jump right back into Schmoopie.');
      } catch (err: any) {
        setStatus('error');
        setMessage(err?.message || 'Could not complete Google Sign-In. Please try again.');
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
            {status === 'returning' ? 'All Set!' : 'Continue with Google'}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {message}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-4 space-y-3">
          {(status === 'ready' || status === 'error') && (
            <Button
              type="button"
              onClick={startGoogleFlow}
              className="schmoopie-cta w-full rounded-full font-semibold h-11"
            >
              Continue with Google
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
