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

    // Only auto-route returning users who have accepted cookies
    const consent = getStoredAnalyticsConsent();
    if (consent !== 'granted') return;

    setIsRedirecting(true);

    let settled = false;
    const go = (target: '/dashboard' | '/login') => {
      if (settled) return;
      settled = true;
      router.replace(target);
    };

    const fallbackTimer = setTimeout(() => {
      go('/login');
    }, 1800);

    const unsub = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        clearTimeout(fallbackTimer);
        go(firebaseUser ? '/dashboard' : '/login');
      },
      () => {
        clearTimeout(fallbackTimer);
        go('/login');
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
