'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { getStoredAnalyticsConsent } from '@/lib/consent';
import { isNativeMobileApp } from '@/lib/mobile-app';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Loader2 } from 'lucide-react';

/**
 * Native mobile app builds ONLY (never regular web):
 * Once a user has accepted cookies, subsequent launches on `/` skip the
 * "Get Started / Log In" marketing screen and land directly on `/login`
 * (or `/dashboard` if their session is still active).
 */
export function MobileReturningUserRedirect() {
  const router = useRouter();
  const [isRedirecting, setIsRedirecting] = useState(false);

  useEffect(() => {
    // Strictly native mobile app builds only — never redirect web visitors
    if (!isNativeMobileApp()) return;

    // On native mobile apps, skip the marketing landing page when a user already has an active session
    // or has visited before (never gated on analytics consent).
    const hasLaunchedBefore = (() => {
      try {
        const seen = localStorage.getItem('schmoopie_native_launched_v1') === '1';
        if (!seen) localStorage.setItem('schmoopie_native_launched_v1', '1');
        return seen || getStoredAnalyticsConsent() !== 'unset';
      } catch {
        return false;
      }
    })();

    let settled = false;
    const go = (target: '/dashboard' | '/login') => {
      if (settled) return;
      settled = true;
      setIsRedirecting(true);
      router.replace(target);
    };

    const fallbackTimer = setTimeout(() => {
      if (hasLaunchedBefore) go('/login');
    }, 1800);

    const unsub = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        clearTimeout(fallbackTimer);
        if (firebaseUser) {
          go('/dashboard');
        } else if (hasLaunchedBefore) {
          go('/login');
        }
      },
      () => {
        clearTimeout(fallbackTimer);
        if (hasLaunchedBefore) go('/login');
      }
    );

    return () => {
      clearTimeout(fallbackTimer);
      unsub();
    };
  }, [router]);

  if (!isRedirecting) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-background">
      <SchmoopieLogo className="h-14 w-14 shadow-lg" />
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
    </div>
  );
}
