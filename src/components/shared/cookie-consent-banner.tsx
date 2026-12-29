'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  getStoredAnalyticsConsent,
  isGlobalPrivacyControlEnabled,
  setStoredAnalyticsConsent,
  subscribeAnalyticsConsent,
  subscribeOpenCookiePreferences,
  type AnalyticsConsentStatus,
} from '@/lib/consent';
import { isNativeMobileApp } from '@/lib/mobile-app';
import { Button } from '@/components/ui/button';
import { Cookie, X } from 'lucide-react';
import { cn } from '@/lib/utils';

const AUTH_ROUTES = [
  '/login',
  '/signup',
  '/link-account',
  '/mobile-google-auth',
  '/mobile-apple-auth',
  '/mobile-passkey-auth',
  '/mobile-passkey-setup',
];

export function CookieConsentBanner() {
  const pathname = usePathname() || '/';
  const [status, setStatus] = useState<AnalyticsConsentStatus>('granted');
  const [forceOpen, setForceOpen] = useState(false);
  const [gpcActive, setGpcActive] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStatus(getStoredAnalyticsConsent());
    setGpcActive(isGlobalPrivacyControlEnabled());
    const unsubConsent = subscribeAnalyticsConsent(setStatus);
    const unsubOpen = subscribeOpenCookiePreferences(() => setForceOpen(true));
    return () => {
      unsubConsent();
      unsubOpen();
    };
  }, []);

  // Never show web cookie consent banners inside native mobile apps, and never cover auth screens on web
  const isAuthScreen = AUTH_ROUTES.some((prefix) => pathname.startsWith(prefix));
  if (!mounted || isNativeMobileApp() || (!forceOpen && (status !== 'unset' || isAuthScreen))) return null;

  const isDashboard = pathname.startsWith('/dashboard');

  const handleChoice = (choice: 'granted' | 'denied') => {
    setStoredAnalyticsConsent(choice);
    setForceOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie and analytics preferences"
      className={cn(
        'fixed inset-x-3 sm:left-auto sm:right-4 sm:max-w-md z-40',
        isDashboard ? 'bottom-[88px] sm:bottom-4' : 'bottom-3 sm:bottom-4'
      )}
    >
      <div className="rounded-2xl border border-primary/35 bg-card p-3.5 sm:p-4 shadow-2xl space-y-2.5">
        <div className="flex items-start gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary mt-0.5">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="space-y-0.5 text-xs leading-relaxed flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-foreground">Cookies &amp; Privacy</p>
              {forceOpen && (
                <button
                  type="button"
                  onClick={() => setForceOpen(false)}
                  className="text-muted-foreground hover:text-foreground rounded-full p-0.5"
                  aria-label="Close cookie preferences"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            <p className="text-muted-foreground">
              Essential storage keeps you signed in. Optional analytics (GA4, zero ads, no private messages) only load if you opt in.{' '}
              <Link href="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
            </p>
            {gpcActive && (
              <p className="text-[11px] text-emerald-500 pt-0.5">
                Browser Global Privacy Control (GPC) detected — optional analytics stay off by default.
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-full text-xs"
            onClick={() => handleChoice('denied')}
          >
            Essential Only
          </Button>
          <Button
            type="button"
            size="sm"
            className="schmoopie-cta h-8 rounded-full px-4 text-xs font-semibold"
            onClick={() => handleChoice('granted')}
          >
            Accept Analytics
          </Button>
        </div>
      </div>
    </div>
  );
}
