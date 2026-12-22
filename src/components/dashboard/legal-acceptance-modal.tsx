'use client';

import { useState } from 'react';
import Link from 'next/link';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import {
  CURRENT_LEGAL_EFFECTIVE_DATE,
  CURRENT_LEGAL_VERSION,
} from '@/lib/releases';
import { useToast } from '@/hooks/use-toast';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CheckCircle2, ExternalLink, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';

function looksLikePhoneNumber(value?: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[\d\s()+-]+$/.test(trimmed);
}

export function LegalAcceptanceModal() {
  const { user, setUser, logout } = useUser();
  const { toast } = useToast();
  const router = useRouter();
  const [isAccepting, setIsAccepting] = useState(false);

  const needsOnboarding = Boolean(
    user &&
      (user.onboardingCompleted === false ||
        (user.onboardingCompleted !== true && looksLikePhoneNumber(user.name)))
  );

  const needsLegalAcceptance = Boolean(
    user &&
      !needsOnboarding &&
      user.legalAcceptedVersion !== CURRENT_LEGAL_VERSION
  );

  if (!needsLegalAcceptance || !user) return null;

  const isPolicyUpdate = Boolean(user.legalAcceptedVersion);

  const handleAccept = async () => {
    setIsAccepting(true);
    try {
      await setDoc(
        doc(db, 'users', user.uid),
        {
          legalAcceptedVersion: CURRENT_LEGAL_VERSION,
          legalAcceptedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setUser({
        ...user,
        legalAcceptedVersion: CURRENT_LEGAL_VERSION,
      });
      toast({
        title: 'Thank you!',
        description: 'Your Privacy Policy and Terms acceptance has been saved.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Save Acceptance',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setIsAccepting(false);
    }
  };

  const handleDeclineLogout = async () => {
    await logout();
    router.replace('/');
  };

  return (
    <Dialog open={needsLegalAcceptance} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-md bg-card border-primary/25 shadow-2xl [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader className="space-y-3 text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start gap-2.5">
            <SchmoopieLogo className="h-9 w-9" />
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
          </div>
          <DialogTitle className="font-headline text-2xl">
            {isPolicyUpdate
              ? 'Updated Privacy Policy & Terms'
              : 'Review Our Privacy Policy & Terms'}
          </DialogTitle>
          <DialogDescription className="text-sm leading-relaxed">
            {isPolicyUpdate
              ? `We updated our Privacy Policy and Terms of Service on ${CURRENT_LEGAL_EFFECTIVE_DATE}. Please review and accept to continue using Schmoopie.`
              : `Before continuing, please review and accept Schmoopie's Privacy Policy and Terms of Service (effective ${CURRENT_LEGAL_EFFECTIVE_DATE}).`}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2.5 py-2">
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-xl border border-border/70 bg-background/50 px-3.5 py-2.5 text-sm font-medium hover:border-primary/50 hover:bg-muted/40 transition"
          >
            <span>Privacy Policy</span>
            <ExternalLink className="h-4 w-4 text-primary" />
          </Link>
          <Link
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-xl border border-border/70 bg-background/50 px-3.5 py-2.5 text-sm font-medium hover:border-primary/50 hover:bg-muted/40 transition"
          >
            <span>Terms of Service</span>
            <ExternalLink className="h-4 w-4 text-primary" />
          </Link>
          <p className="text-xs text-muted-foreground leading-relaxed pt-1">
            Your moments, photos, and messages stay private by default. You can manage notifications, privacy preferences, backups, or delete your account anytime in Settings.
          </p>
        </div>

        <DialogFooter className="flex-col gap-2 sm:flex-col">
          <Button
            type="button"
            onClick={handleAccept}
            disabled={isAccepting}
            className="schmoopie-cta w-full rounded-full font-semibold"
          >
            {isAccepting ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <CheckCircle2 className="h-4 w-4 mr-1.5" />
            )}
            I Agree &amp; Continue
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleDeclineLogout}
            disabled={isAccepting}
            className="w-full text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5 mr-1.5" />
            Log Out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
