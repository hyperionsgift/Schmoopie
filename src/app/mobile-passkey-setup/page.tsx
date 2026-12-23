'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { registerUserPasskey } from '@/lib/biometrics';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, CheckCircle2, Fingerprint, Loader2 } from 'lucide-react';

function MobilePasskeySetupContent() {
  const searchParams = useSearchParams();
  const tokenParam = searchParams.get('token') || '';
  const startedSignInRef = useRef(false);

  const [phase, setPhase] = useState<'signing_in' | 'ready' | 'registering' | 'done' | 'error'>(
    'signing_in'
  );
  const [error, setError] = useState<string | null>(null);
  const [deviceLabel, setDeviceLabel] = useState<string>('');

  useEffect(() => {
    if (startedSignInRef.current) return;
    startedSignInRef.current = true;

    // Strip the single-use handoff token from the browser address bar
    if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
      window.history.replaceState({}, '', '/mobile-passkey-setup');
    }

    if (!tokenParam) {
      if (auth.currentUser) {
        setPhase('ready');
      } else {
        setError('Missing setup token. Please tap Add Passkey from Settings inside Schmoopie.');
        setPhase('error');
      }
      return;
    }

    signInWithCustomToken(auth, tokenParam)
      .then(() => {
        setPhase('ready');
      })
      .catch((err: any) => {
        setError(err?.message || 'Could not authenticate your session. Please try again.');
        setPhase('error');
      });
  }, [tokenParam]);

  const returnToApp = () => {
    window.location.href = 'schmoopie://open?path=%2Fdashboard%2Fsettings';
  };

  const handleRegister = async () => {
    setError(null);
    setPhase('registering');
    try {
      const created = await registerUserPasskey();
      setDeviceLabel(created.deviceLabel);
      setPhase('done');
      setTimeout(() => {
        returnToApp();
      }, 900);
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.name === 'NotAllowedError') {
        setError('Biometric prompt was cancelled. Tap below to try again.');
        setPhase('ready');
      } else if (
        err?.name === 'InvalidStateError' ||
        /previously registered|already registered/i.test(msg)
      ) {
        setDeviceLabel('This device');
        setPhase('done');
        setTimeout(() => {
          returnToApp();
        }, 900);
      } else {
        setError(msg || 'Could not save passkey on this device.');
        setPhase('ready');
      }
    }
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
      <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="mx-auto flex items-center justify-center">
            <SchmoopieLogo className="h-12 w-12 shadow-md" />
          </div>

          {phase === 'signing_in' && (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <CardTitle className="font-headline text-2xl">Preparing Passkey Setup</CardTitle>
              <CardDescription className="text-sm">
                Connecting securely to your Schmoopie account...
              </CardDescription>
            </>
          )}

          {(phase === 'ready' || phase === 'registering') && (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                {phase === 'registering' ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : (
                  <Fingerprint className="h-6 w-6" />
                )}
              </div>
              <CardTitle className="font-headline text-2xl">Save Biometric Passkey</CardTitle>
              <CardDescription className="text-sm">
                Save a passkey to Google Password Manager or iCloud Keychain for 1-tap Fingerprint / Face ID sign-in.
              </CardDescription>
            </>
          )}

          {phase === 'done' && (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Passkey Saved!</CardTitle>
              <CardDescription className="text-sm">
                {deviceLabel ? `${deviceLabel} is ready. ` : ''}Returning to Schmoopie...
              </CardDescription>
            </>
          )}

          {phase === 'error' && (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
                <AlertCircle className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Setup Unavailable</CardTitle>
              <CardDescription className="text-sm text-destructive/90">{error}</CardDescription>
            </>
          )}
        </CardHeader>

        <CardContent className="space-y-3 pt-4">
          {error && phase === 'ready' && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive text-center">
              {error}
            </div>
          )}

          {(phase === 'ready' || phase === 'registering') && (
            <Button
              type="button"
              onClick={handleRegister}
              disabled={phase === 'registering'}
              className="schmoopie-cta w-full rounded-full h-11 font-semibold"
            >
              {phase === 'registering' ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Waiting for Biometrics...
                </>
              ) : (
                <>
                  <Fingerprint className="h-4 w-4 mr-2" />
                  Save Passkey with Biometrics
                </>
              )}
            </Button>
          )}

          {(phase === 'ready' || phase === 'done' || phase === 'error') && (
            <Button
              type="button"
              variant={phase === 'done' ? 'default' : 'outline'}
              onClick={returnToApp}
              className="w-full rounded-full"
            >
              Return to Schmoopie
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function MobilePasskeySetupPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <MobilePasskeySetupContent />
    </Suspense>
  );
}
