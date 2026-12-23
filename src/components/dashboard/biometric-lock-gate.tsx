'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/context/user-context';
import {
  clearBiometricSessionUnlocked,
  getBiometricLockConfig,
  isBiometricSessionUnlocked,
  markBiometricSessionUnlocked,
  subscribeBiometricLockConfig,
  verifyBiometricUnlock,
} from '@/lib/biometrics';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Fingerprint, Loader2, LogOut, ShieldCheck } from 'lucide-react';

export function BiometricLockGate() {
  const { user, logout } = useUser();
  const router = useRouter();

  const [isLocked, setIsLocked] = useState(false);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const hiddenAtRef = useRef<number | null>(null);
  const autoPromptedRef = useRef(false);

  const attemptUnlock = useCallback(async () => {
    if (!user?.uid || isUnlocking) return;
    setIsUnlocking(true);
    setErrorMsg(null);
    try {
      const res = await verifyBiometricUnlock('Unlock Schmoopie');
      if (res.success) {
        markBiometricSessionUnlocked(user.uid);
        setIsLocked(false);
        autoPromptedRef.current = false;
      } else {
        setErrorMsg(res.error || 'Tap Unlock below to try again.');
      }
    } finally {
      setIsUnlocking(false);
    }
  }, [user?.uid, isUnlocking]);

  // Evaluate initial lock state on fresh app open
  useEffect(() => {
    if (!user?.uid) {
      setIsLocked(false);
      return;
    }
    const cfg = getBiometricLockConfig(user.uid);
    if (cfg.enabled && !isBiometricSessionUnlocked(user.uid)) {
      setIsLocked(true);
    } else {
      setIsLocked(false);
    }

    return subscribeBiometricLockConfig(({ uid, config }) => {
      if (uid === user.uid && !config.enabled) {
        setIsLocked(false);
      }
    });
  }, [user?.uid]);

  // Re-lock when returning from background after configured timeout
  useEffect(() => {
    if (!user?.uid) return;

    const onVisibilityChange = () => {
      const cfg = getBiometricLockConfig(user.uid);
      if (!cfg.enabled) return;

      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current !== null) {
        const awayMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (awayMs >= cfg.timeoutSeconds * 1000) {
          clearBiometricSessionUnlocked(user.uid);
          autoPromptedRef.current = false;
          setIsLocked(true);
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [user?.uid]);

  // Automatically trigger native biometric prompt once when lock screen appears
  useEffect(() => {
    if (isLocked && !autoPromptedRef.current && user?.uid) {
      autoPromptedRef.current = true;
      const timer = setTimeout(() => {
        attemptUnlock();
      }, 250);
      return () => clearTimeout(timer);
    }
  }, [isLocked, user?.uid, attemptUnlock]);

  if (!isLocked || !user) return null;

  const userInitial = (user.name || user.email || '?').charAt(0).toUpperCase();

  const handleLogoutFallback = async () => {
    clearBiometricSessionUnlocked(user.uid);
    await logout();
    router.replace('/login');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Unlock Schmoopie"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 backdrop-blur-2xl p-6"
    >
      <div className="w-full max-w-sm rounded-3xl border border-primary/25 bg-card/90 p-7 text-center shadow-2xl space-y-6">
        <div className="flex flex-col items-center gap-3">
          <div className="relative">
            <Avatar className="h-20 w-20 ring-2 ring-primary/40 shadow-lg">
              <AvatarImage src={user.profilePictureUrl ?? undefined} alt="Profile picture" />
              <AvatarFallback className="text-xl font-bold">{userInitial}</AvatarFallback>
            </Avatar>
            <div className="absolute -bottom-1 -right-1 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
              <ShieldCheck className="h-4 w-4" />
            </div>
          </div>

          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5">
              <SchmoopieLogo className="h-5 w-5" />
              <span className="font-headline text-xl font-bold">Schmoopie Locked</span>
            </div>
            <p className="text-xs text-muted-foreground">
              Verify with Face ID, Touch ID, or Fingerprint to continue as{' '}
              <span className="font-medium text-foreground">{user.name || user.email}</span>.
            </p>
          </div>
        </div>

        {errorMsg && (
          <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
            {errorMsg}
          </p>
        )}

        <div className="space-y-2.5">
          <Button
            type="button"
            onClick={attemptUnlock}
            disabled={isUnlocking}
            className="schmoopie-cta w-full h-11 rounded-full font-semibold"
          >
            {isUnlocking ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <Fingerprint className="h-4 w-4 mr-1.5" />
            )}
            {isUnlocking ? 'Verifying...' : 'Unlock with Biometrics'}
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleLogoutFallback}
            disabled={isUnlocking}
            className="w-full text-xs text-muted-foreground hover:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5 mr-1.5" />
            Sign Out
          </Button>
        </div>
      </div>
    </div>
  );
}
