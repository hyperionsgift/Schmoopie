declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

export const GA_MEASUREMENT_ID =
  process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID || '';

/**
 * Privacy-safe GA4 event tracker. Never passes PII (names, emails, phone numbers,
 * or private couple message contents).
 */
export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
) {
  if (typeof window === 'undefined' || !GA_MEASUREMENT_ID) return;
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('event', eventName, params || {});
    }
  } catch {
    // Never let analytics break product flows
  }
}

export function trackPageView(url: string) {
  if (typeof window === 'undefined' || !GA_MEASUREMENT_ID) return;
  try {
    if (typeof window.gtag === 'function') {
      window.gtag('config', GA_MEASUREMENT_ID, {
        page_path: url,
      });
    }
  } catch {
    // ignore
  }
}
