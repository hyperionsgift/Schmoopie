'use client';

import { useEffect, useState } from 'react';
import { sendEmailVerification } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { CheckCircle2, Loader2, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';

export function EmailVerificationGate() {
  const { user, refreshAuthUser, logout } = useUser();
  const { toast } = useToast();
  const router = useRouter();
  const [isChecking, setIsChecking] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  // Automatically re-check when user switches back from their email inbox
  useEffect(() => {
    const handleFocus = async () => {
      try {
        const verified = await refreshAuthUser();
        if (verified) {
          toast({
            title: 'Email Verified!',
            description: 'Welcome to Schmoopie.',
          });
        }
      } catch {
        // ignore transient network issues
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refreshAuthUser, toast]);

  const handleCheckVerified = async () => {
    setIsChecking(true);
    try {
      const verified = await refreshAuthUser();
      if (verified) {
        toast({
          title: 'Email Verified!',
          description: 'Your account is active — welcome to Schmoopie.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Not Verified Yet',
          description:
            'We did not see the verification yet. Click the link in your inbox (check Spam/Promotions too), then tap again.',
        });
      }
    } catch {
      toast({
        variant: 'destructive',
        title: 'Could Not Refresh Status',
        description: 'Please try again in a moment.',
      });
    } finally {
      setIsChecking(false);
    }
  };

  const handleResend = async () => {
    const current = auth.currentUser;
    if (!current || cooldown > 0) return;
    setIsResending(true);
    try {
      await sendEmailVerification(current, {
        url: `${window.location.origin}/dashboard`,
      });
      setCooldown(60);
      toast({
        title: 'Verification Email Sent',
        description: `We sent a fresh verification link to ${current.email}.`,
      });
    } catch (error: any) {
      const tooMany = error?.code === 'auth/too-many-requests';
      toast({
        variant: 'destructive',
        title: tooMany ? 'Please Wait a Moment' : 'Could Not Send Email',
        description: tooMany
          ? 'Too many verification emails were sent recently. Wait a minute and try again.'
          : 'Unable to resend the verification email right now.',
      });
    } finally {
      setIsResending(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
      <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
        <CardHeader className="text-center space-y-3 pb-2">
          <div className="mx-auto flex items-center justify-center">
            <SchmoopieLogo className="h-12 w-12 shadow-md" />
          </div>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <MailCheck className="h-6 w-6" />
          </div>
          <CardTitle className="font-headline text-2xl">Verify Your Email</CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            Before entering Schmoopie, please confirm your email address by clicking the link we sent to:
          </CardDescription>
          <div className="rounded-xl border border-primary/25 bg-primary/10 px-4 py-2.5 text-sm font-semibold text-foreground break-all">
            {user?.email || auth.currentUser?.email || 'your email address'}
          </div>
        </CardHeader>

        <CardContent className="space-y-3 pt-4">
          <Button
            type="button"
            onClick={handleCheckVerified}
            disabled={isChecking}
            className="schmoopie-cta w-full rounded-full font-semibold"
          >
            {isChecking ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <CheckCircle2 className="h-4 w-4 mr-2" />
            )}
            I&apos;ve Verified My Email
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={handleResend}
            disabled={isResending || cooldown > 0}
            className="w-full rounded-full"
          >
            {isResending ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <RefreshCw className="h-4 w-4 mr-2" />
            )}
            {cooldown > 0
              ? `Resend Available in ${cooldown}s`
              : 'Resend Verification Email'}
          </Button>

          <p className="text-center text-xs text-muted-foreground pt-1">
            Check your spam or promotions folder if you don&apos;t see it within a minute. Once clicked, this page unlocks automatically.
          </p>

          <div className="pt-2 border-t border-border/60">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              className="w-full text-muted-foreground hover:text-foreground"
            >
              <LogOut className="h-4 w-4 mr-1.5" />
              Log Out / Use Another Account
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
