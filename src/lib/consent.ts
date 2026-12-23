export type AnalyticsConsentStatus = 'unset' | 'granted' | 'denied';

const CONSENT_STORAGE_KEY = 'schmoopie_analytics_consent_v1';
const CONSENT_EVENT_NAME = 'schmoopie:consent-changed';
const OPEN_BANNER_EVENT_NAME = 'schmoopie:open-cookie-banner';

/**
 * Detects browser Global Privacy Control (GPC) signal (CCPA/CPRA & US state privacy laws).
 */
export function isGlobalPrivacyControlEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
  return nav.globalPrivacyControl === true;
}

export function getStoredAnalyticsConsent(): AnalyticsConsentStatus {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
    if (isGlobalPrivacyControlEnabled()) return 'denied';
    return 'unset';
  } catch {
    return isGlobalPrivacyControlEnabled() ? 'denied' : 'unset';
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

export function openCookiePreferences() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(OPEN_BANNER_EVENT_NAME));
}

export function subscribeOpenCookiePreferences(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(OPEN_BANNER_EVENT_NAME, listener);
  return () => window.removeEventListener(OPEN_BANNER_EVENT_NAME, listener);
}
