'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { isSignInWithEmailLink, signInWithEmailLink } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  completeAccountMergeLink,
  getLinkRequestInfo,
  LINK_EMAIL_STORAGE_KEY,
} from '@/lib/account-linking';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AlertCircle, CheckCircle2, Link2, Loader2 } from 'lucide-react';
import { formatPhoneNumber } from '@/lib/phone';

type LinkState =
  | 'loading'
  | 'needs_email'
  | 'merging'
  | 'success'
  | 'error';

function LinkAccountContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const linkId = searchParams.get('linkId') || '';

  const [state, setState] = useState<LinkState>('loading');
  const [statusMessage, setStatusMessage] = useState('Verifying your email link...');
  const [errorMessage, setErrorMessage] = useState('');
  const [targetEmail, setTargetEmail] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [mergedPhone, setMergedPhone] = useState('');
  const [mergedDocsCount, setMergedDocsCount] = useState(0);
  const startedRef = useRef(false);

  const runMergeWithEmail = async (emailToUse: string) => {
    const cleanEmail = emailToUse.trim().toLowerCase();
    if (!cleanEmail) {
      setState('needs_email');
      return;
    }

    setState('merging');
    setStatusMessage('Confirming email ownership...');

    try {
      const href = window.location.href;
      if (!isSignInWithEmailLink(auth, href)) {
        throw new Error(
          'This link is missing Firebase verification parameters. Please click the original link from your email inbox.'
        );
      }

      await signInWithEmailLink(auth, cleanEmail, href);

      try {
        window.localStorage.removeItem(LINK_EMAIL_STORAGE_KEY);
      } catch {
        // ignore storage cleanup errors
      }

      setStatusMessage('Linking your phone number and merging your Schmoopie account...');
      const result = await completeAccountMergeLink(linkId);

      setMergedPhone(result.phoneNumber || '');
      setMergedDocsCount(result.mergedDocsCount || 0);
      setState('success');

      setTimeout(() => {
        router.replace('/dashboard');
      }, 2400);
    } catch (err: any) {
      let friendly = err?.message || 'Could not complete account linking.';
      if (err?.code === 'auth/invalid-action-code') {
        friendly =
          'This verification link has already been used or expired. Request a fresh link from Account Settings or onboarding.';
      } else if (err?.code === 'auth/invalid-email') {
        friendly = 'Please enter the exact email address the link was sent to.';
      }
      setErrorMessage(friendly);
      setState('error');
    }
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;

    const init = async () => {
      if (!linkId) {
        setErrorMessage('Missing link request ID. Please request a new account-linking email.');
        setState('error');
        return;
      }

      try {
        const info = await getLinkRequestInfo(linkId);
        if (info.completed) {
          setMergedPhone(info.maskedPhone || '');
          setState('success');
          return;
        }
        if (info.expired) {
          setErrorMessage(
            'This account-linking verification link expired after 30 minutes. Please request a fresh link.'
          );
          setState('error');
          return;
        }
        if (!info.valid) {
          setErrorMessage('This account-linking link is invalid or no longer active.');
          setState('error');
          return;
        }

        if (info.maskedPhone) setMaskedPhone(info.maskedPhone);

        let storedEmail = '';
        try {
          storedEmail = window.localStorage.getItem(LINK_EMAIL_STORAGE_KEY) || '';
        } catch {
          // ignore
        }

        const resolvedEmail = info.targetEmail || storedEmail;
        if (resolvedEmail) {
          setTargetEmail(resolvedEmail);
          await runMergeWithEmail(resolvedEmail);
        } else {
          setState('needs_email');
        }
      } catch (err: any) {
        setErrorMessage(err?.message || 'Unable to verify this link right now.');
        setState('error');
      }
    };

    init();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkId]);

  const handleManualEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runMergeWithEmail(targetEmail);
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
      <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="mx-auto flex items-center justify-center">
            <SchmoopieLogo className="h-12 w-12 shadow-md" />
          </div>

          {state === 'success' ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-500">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Accounts Linked!</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                Your phone number{' '}
                {mergedPhone ? (
                  <strong>{formatPhoneNumber(mergedPhone) || mergedPhone}</strong>
                ) : null}{' '}
                is now permanently connected to your Schmoopie account. You can sign in with Phone SMS or Google/Email anytime!
              </CardDescription>
            </>
          ) : state === 'error' ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/15 text-destructive">
                <AlertCircle className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Link Could Not Complete</CardTitle>
              <CardDescription className="text-sm text-destructive/90 leading-relaxed">
                {errorMessage}
              </CardDescription>
            </>
          ) : state === 'needs_email' ? (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Link2 className="h-6 w-6" />
              </div>
              <CardTitle className="font-headline text-2xl">Confirm Your Email</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                Enter your email address to finish linking {maskedPhone || 'your phone number'} to your Schmoopie account.
              </CardDescription>
            </>
          ) : (
            <>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
              <CardTitle className="font-headline text-2xl">Linking Your Account</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                {statusMessage}
              </CardDescription>
            </>
          )}
        </CardHeader>

        <CardContent className="pt-4 space-y-3">
          {state === 'needs_email' && (
            <form onSubmit={handleManualEmailSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="confirm-link-email">Email Address</Label>
                <Input
                  id="confirm-link-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                />
              </div>
              <Button type="submit" className="schmoopie-cta w-full rounded-full font-semibold">
                Verify &amp; Merge Accounts
              </Button>
            </form>
          )}

          {state === 'success' && (
            <div className="space-y-3">
              {mergedDocsCount > 0 && (
                <p className="text-center text-xs text-muted-foreground">
                  {mergedDocsCount} saved {mergedDocsCount === 1 ? 'moment was' : 'moments were'} merged seamlessly into your account.
                </p>
              )}
              <Button asChild className="schmoopie-cta w-full rounded-full font-semibold">
                <Link href="/dashboard">Continue to Schmoopie</Link>
              </Button>
            </div>
          )}

          {state === 'error' && (
            <div className="flex flex-col gap-2">
              <Button asChild className="w-full rounded-full">
                <Link href="/dashboard/account">Go to Account Settings</Link>
              </Button>
              <Button asChild variant="outline" className="w-full rounded-full">
                <Link href="/login">Back to Log In</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function LinkAccountPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <LinkAccountContent />
    </Suspense>
  );
}
