'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import {
  CURRENT_LEGAL_VERSION,
  getUnseenReleaseSlides,
  LATEST_RELEASE_VERSION,
  RELEASE_SLIDES,
} from '@/lib/releases';
import {
  enableBrowserNotifications,
  getBrowserNotificationPermission,
  type BrowserNotifPermission,
} from '@/lib/notifications';
import { useToast } from '@/hooks/use-toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CalendarDays,
  CheckCircle2,
  Gamepad2,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';

function looksLikePhoneNumber(value?: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[\d\s()+-]+$/.test(trimmed);
}

export function WhatsNewModal({
  forceOpen = false,
  onForceClose,
}: {
  forceOpen?: boolean;
  onForceClose?: () => void;
}) {
  const { user, setUser } = useUser();
  const { toast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState(0);
  const [isDismissing, setIsDismissing] = useState(false);
  const [notifPerm, setNotifPerm] = useState<BrowserNotifPermission>('default');
  const [isEnablingNotif, setIsEnablingNotif] = useState(false);

  const needsOnboarding = Boolean(
    user &&
      (user.onboardingCompleted === false ||
        (user.onboardingCompleted !== true && looksLikePhoneNumber(user.name)))
  );
  const needsLegalAcceptance = Boolean(
    user && user.legalAcceptedVersion !== CURRENT_LEGAL_VERSION
  );

  const slides = useMemo(() => {
    if (forceOpen) return RELEASE_SLIDES;
    if (!user) return [];
    return getUnseenReleaseSlides(user.lastSeenReleaseVersion);
  }, [forceOpen, user]);

  const shouldShow = Boolean(
    user &&
      (forceOpen ||
        (!needsOnboarding && !needsLegalAcceptance && slides.length > 0))
  );

  useEffect(() => {
    if (shouldShow) {
      setStep(0);
      setNotifPerm(getBrowserNotificationPermission());
    }
  }, [shouldShow]);

  if (!shouldShow || !user || slides.length === 0) return null;

  const activeSlide = slides[Math.min(step, slides.length - 1)];
  const isLastStep = step >= slides.length - 1;

  const markSeenAndClose = async (navigateTo?: string) => {
    setIsDismissing(true);
    try {
      if (!forceOpen) {
        await setDoc(
          doc(db, 'users', user.uid),
          { lastSeenReleaseVersion: LATEST_RELEASE_VERSION },
          { merge: true }
        );
        setUser({
          ...user,
          lastSeenReleaseVersion: LATEST_RELEASE_VERSION,
        });
      }
      onForceClose?.();
      if (navigateTo) {
        router.push(navigateTo);
      }
    } catch {
      onForceClose?.();
    } finally {
      setIsDismissing(false);
    }
  };

  const handleEnableNotifications = async () => {
    setIsEnablingNotif(true);
    try {
      const res = await enableBrowserNotifications(user.uid);
      setNotifPerm(res.permission);
      if (res.permission === 'granted') {
        toast({
          title: 'Notifications Enabled!',
          description: 'You will get alerts for partner chats, calendar invites, and moments.',
        });
      } else if (res.permission === 'denied') {
        toast({
          variant: 'destructive',
          title: 'Blocked by Browser',
          description: 'You can enable notifications anytime in your browser settings or Account Settings.',
        });
      }
    } finally {
      setIsEnablingNotif(false);
    }
  };

  const SlideIcon =
    activeSlide.icon === 'calendar'
      ? CalendarDays
      : activeSlide.icon === 'games'
        ? Gamepad2
        : activeSlide.icon === 'notifications'
          ? BellRing
          : Sparkles;

  return (
    <Dialog
      open={shouldShow}
      onOpenChange={(open) => {
        if (!open) markSeenAndClose();
      }}
    >
      <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
        <DialogHeader className="space-y-3">
          <div className="flex items-center justify-between gap-2 pr-6">
            <Badge className="rounded-full bg-primary/15 text-primary border-primary/30 text-[11px]">
              {activeSlide.badge}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 rounded-full px-2.5 text-xs text-muted-foreground hover:text-foreground"
              disabled={isDismissing}
              onClick={() => markSeenAndClose()}
            >
              Skip Tour
            </Button>
          </div>

          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/25 to-accent/20 text-primary shadow-inner">
            <SlideIcon className="h-7 w-7" />
          </div>

          <DialogTitle className="font-headline text-2xl text-center">
            {activeSlide.title}
          </DialogTitle>
          <DialogDescription className="text-center text-sm leading-relaxed">
            {activeSlide.description}
          </DialogDescription>
        </DialogHeader>

        {/* Optional Interactive Controls */}
        <div className="py-2 space-y-3">
          {activeSlide.isNotificationPrompt && (
            <div className="flex justify-center">
              {notifPerm === 'granted' ? (
                <Badge
                  variant="secondary"
                  className="rounded-full px-4 py-1.5 text-xs gap-1.5 text-emerald-500"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Notifications Enabled on This Device
                </Badge>
              ) : notifPerm === 'unsupported' ? (
                <p className="text-xs text-muted-foreground text-center">
                  Notifications aren&apos;t supported in this browser, or you can manage notification preferences anytime in Account Settings.
                </p>
              ) : (
                <Button
                  type="button"
                  onClick={handleEnableNotifications}
                  disabled={isEnablingNotif}
                  className="schmoopie-cta rounded-full px-6 font-semibold"
                >
                  {isEnablingNotif ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <BellRing className="h-4 w-4 mr-1.5" />
                  )}
                  Enable Browser Notifications
                </Button>
              )}
            </div>
          )}

          {activeSlide.ctaHref && activeSlide.ctaLabel && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full text-xs"
                disabled={isDismissing}
                onClick={() => markSeenAndClose(activeSlide.ctaHref)}
              >
                {activeSlide.ctaLabel}
                <ArrowRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          )}

          {/* Progress Dots */}
          <div className="flex items-center justify-center gap-1.5 pt-1">
            {slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={cn(
                  'h-1.5 rounded-full transition-all',
                  idx === step ? 'w-6 bg-primary' : 'w-1.5 bg-muted-foreground/30'
                )}
              />
            ))}
          </div>
        </div>

        <DialogFooter className="flex-row items-center justify-between sm:justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-full"
            disabled={step === 0 || isDismissing}
            onClick={() => setStep((prev) => Math.max(0, prev - 1))}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back
          </Button>

          {isLastStep ? (
            <Button
              type="button"
              size="sm"
              className="schmoopie-cta rounded-full px-6 font-semibold"
              disabled={isDismissing}
              onClick={() => markSeenAndClose()}
            >
              {isDismissing && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
              Done
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              className="schmoopie-cta rounded-full px-5 font-semibold"
              onClick={() => setStep((prev) => Math.min(slides.length - 1, prev + 1))}
            >
              Next
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
