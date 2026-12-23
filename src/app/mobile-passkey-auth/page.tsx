'use client';

import { useState } from 'react';
import Link from 'next/link';
import { startAuthentication } from '@simplewebauthn/browser';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, CheckCircle2, ExternalLink, Fingerprint, Loader2 } from 'lucide-react';

/**
 * System-browser Passkey Sign-In page used by Chrome Custom Tabs (Android) and
 * ASWebAuthenticationSession (iOS) so native mobile users can authenticate with
 * Google Password Manager or iCloud Keychain Passkeys and return directly into
 * the app via `schmoopie://auth-callback?token=...`.
 */
export default function MobilePasskeyAuthPage() {
  const [status, setStatus] = useState<'ready' | 'working' | 'returning' | 'error'>('ready');
  const [message, setMessage] = useState(
    'Tap below to authenticate with Face ID, Touch ID, or Fingerprint and return straight into Schmoopie.'
  );
  const [deepLinkUrl, setDeepLinkUrl] = useState<string | null>(null);

  const handlePasskeyAuth = async () => {
    setStatus('working');
    setMessage('Verifying with your device biometrics...');
    try {
      const optRes = await fetch('/api/auth/passkey/login-options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok || !optData.options || !optData.challengeId) {
        throw new Error(optData.error || 'Could not start biometric sign-in.');
      }

      const assertion = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey/login-verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId: optData.challengeId,
          response: assertion,
        }),
      });
      const verifyData = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || !verifyData.customToken) {
        throw new Error(verifyData.error || 'No Schmoopie passkey matched. Add one in Settings first.');
      }

      const callbackUrl = `schmoopie://auth-callback?token=${encodeURIComponent(verifyData.customToken)}`;
      setDeepLinkUrl(callbackUrl);
      setStatus('returning');
      setMessage('Verified! Returning you to Schmoopie...');
      window.location.href = callbackUrl;
    } catch (err: any) {
      if (err?.name === 'NotAllowedError') {
        setStatus('ready');
        setMessage('Biometric prompt was cancelled. Tap below to try again.');
        return;
      }
      setStatus('error');
      setMessage(
        err?.message ||
          'Could not sign in with biometrics. Make sure you have added a Biometric Passkey in Settings first.'
      );
    }
  };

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
          ) : (
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Fingerprint className="h-6 w-6" />
            </div>
          )}

          <CardTitle className="font-headline text-2xl">
            {status === 'returning' ? 'Opening Schmoopie' : 'Biometric Sign-In'}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">{message}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-3 pt-2">
          {status === 'returning' && deepLinkUrl ? (
            <Button asChild className="schmoopie-cta w-full rounded-full font-semibold h-11">
              <a href={deepLinkUrl}>
                Return to Schmoopie
                <ExternalLink className="h-4 w-4 ml-1.5" />
              </a>
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handlePasskeyAuth}
              disabled={status === 'working'}
              className="schmoopie-cta w-full rounded-full font-semibold h-11"
            >
              {status === 'working' ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <Fingerprint className="h-4 w-4 mr-1.5" />
              )}
              {status === 'working' ? 'Verifying...' : 'Continue with Face ID / Fingerprint'}
            </Button>
          )}

          <Button asChild variant="ghost" className="w-full rounded-full text-xs text-muted-foreground">
            <Link href="/login">Back to Web Login</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
