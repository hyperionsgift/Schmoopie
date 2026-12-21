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

export function GoogleAnalytics() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<AnalyticsConsentStatus>('unset');
  const lastTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    setConsent(getStoredAnalyticsConsent());
    return subscribeAnalyticsConsent(setConsent);
  }, []);

  useEffect(() => {
    if (!pathname || consent !== 'granted') return;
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

  if (!GA_MEASUREMENT_ID) return null;

  return (
    <>
      <Script id="schmoopie-ga4-consent" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          var storedConsent = 'denied';
          try {
            if (localStorage.getItem('schmoopie_analytics_consent_v1') === 'granted') {
              storedConsent = 'granted';
            }
          } catch (e) {}
          gtag('consent', 'default', {
            analytics_storage: storedConsent,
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
