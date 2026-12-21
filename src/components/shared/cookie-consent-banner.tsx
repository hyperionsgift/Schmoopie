'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  getStoredAnalyticsConsent,
  setStoredAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/lib/consent';
import { Button } from '@/components/ui/button';
import { Cookie } from 'lucide-react';
import { cn } from '@/lib/utils';

const AUTH_ROUTES = ['/login', '/signup', '/link-account', '/mobile-google-auth'];

export function CookieConsentBanner() {
  const pathname = usePathname() || '/';
  const [status, setStatus] = useState<AnalyticsConsentStatus>('granted');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStatus(getStoredAnalyticsConsent());
    return subscribeAnalyticsConsent(setStatus);
  }, []);

  // Never cover authentication forms or handoff screens on mobile
  const isAuthScreen = AUTH_ROUTES.some((prefix) => pathname.startsWith(prefix));
  if (!mounted || status !== 'unset' || isAuthScreen) return null;

  const isDashboard = pathname.startsWith('/dashboard');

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
          <div className="space-y-0.5 text-xs leading-relaxed">
            <p className="font-semibold text-foreground">Cookies &amp; Privacy</p>
            <p className="text-muted-foreground">
              Essential cookies keep you signed in; optional analytics (GA4, no private messages) help improve Schmoopie.{' '}
              <Link href="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 rounded-full text-xs"
            onClick={() => setStoredAnalyticsConsent('denied')}
          >
            Essential Only
          </Button>
          <Button
            type="button"
            size="sm"
            className="schmoopie-cta h-8 rounded-full px-4 text-xs font-semibold"
            onClick={() => setStoredAnalyticsConsent('granted')}
          >
            Accept Analytics
          </Button>
        </div>
      </div>
    </div>
  );
}
