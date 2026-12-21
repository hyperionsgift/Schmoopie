'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  getStoredAnalyticsConsent,
  setStoredAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/lib/consent';
import { Button } from '@/components/ui/button';
import { Cookie } from 'lucide-react';

export function CookieConsentBanner() {
  const [status, setStatus] = useState<AnalyticsConsentStatus>('granted');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setStatus(getStoredAnalyticsConsent());
    return subscribeAnalyticsConsent(setStatus);
  }, []);

  if (!mounted || status !== 'unset') return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie and analytics preferences"
      className="fixed bottom-20 sm:bottom-4 inset-x-3 sm:left-auto sm:right-4 sm:max-w-md z-40"
    >
      <div className="rounded-2xl border border-primary/30 bg-card/95 p-4 shadow-2xl space-y-3">
        <div className="flex items-start gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary mt-0.5">
            <Cookie className="h-4 w-4" />
          </div>
          <div className="space-y-1 text-xs leading-relaxed">
            <p className="font-semibold text-sm text-foreground">Cookies &amp; Privacy</p>
            <p className="text-muted-foreground">
              Schmoopie uses essential cookies for sign-in and theme settings, plus optional privacy-safe analytics (GA4, no private message data) to improve the app.{' '}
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
