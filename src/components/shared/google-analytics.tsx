'use client';

import { useEffect, useRef, useState } from 'react';
import Script from 'next/script';
import { usePathname } from 'next/navigation';
import { GA_MEASUREMENT_ID, trackPageView } from '@/lib/analytics';
import {
  getStoredAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/lib/consent';
import { isNativeMobileApp } from '@/lib/mobile-app';

export function GoogleAnalytics() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<AnalyticsConsentStatus>('unset');
  const [isNative, setIsNative] = useState(false);
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    setIsNative(isNativeMobileApp());
    setConsent(getStoredAnalyticsConsent());
    return subscribeAnalyticsConsent(setConsent);
  }, []);

  useEffect(() => {
    if (isNative || !pathname || consent !== 'granted') return;
    if (GA_MEASUREMENT_ID) {
      trackPageView(pathname);
    }
    if (lastTrackedRef.current === pathname) return;
    lastTrackedRef.current = pathname;

    // Privacy-safe first-party traffic & geo ping for Schmoopie Admin Analytics (no IP or PII stored)
    fetch('/api/analytics/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname, consent]);

  // Strict privacy compliance: never load third-party analytics in native mobile apps or without explicit web opt-in.
  if (isNative || !GA_MEASUREMENT_ID || consent !== 'granted') return null;

  return (
    <>
      <Script id="schmoopie-ga4-consent" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('consent', 'default', {
            analytics_storage: 'granted',
            ad_storage: 'denied',
            ad_user_data: 'denied',
            ad_personalization: 'denied'
          });
          gtag('js', new Date());
          gtag('config', '${GA_MEASUREMENT_ID}', {
            anonymize_ip: true,
            send_page_view: false
          });
        `}
      </Script>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`}
        strategy="afterInteractive"
      />
    </>
  );
}
