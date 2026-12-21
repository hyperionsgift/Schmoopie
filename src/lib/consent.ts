export type AnalyticsConsentStatus = 'unset' | 'granted' | 'denied';

const CONSENT_STORAGE_KEY = 'schmoopie_analytics_consent_v1';
const CONSENT_EVENT_NAME = 'schmoopie:consent-changed';

export function getStoredAnalyticsConsent(): AnalyticsConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
    return 'unset';
  } catch {
    return 'unset';
  }
}

export function setStoredAnalyticsConsent(choice: 'granted' | 'denied') {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, choice);
  } catch {
    // ignore restricted storage
  }

  // Update Google Consent Mode v2 immediately if gtag is active
  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      analytics_storage: choice,
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
  }

  window.dispatchEvent(new CustomEvent(CONSENT_EVENT_NAME, { detail: choice }));
}

export function subscribeAnalyticsConsent(
  listener: (status: AnalyticsConsentStatus) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<AnalyticsConsentStatus>;
    listener(custom.detail || getStoredAnalyticsConsent());
  };
  window.addEventListener(CONSENT_EVENT_NAME, handler);
  return () => window.removeEventListener(CONSENT_EVENT_NAME, handler);
}
