import { auth } from '@/lib/firebase';
import { sendSignInLinkToEmail } from 'firebase/auth';

export const LINK_EMAIL_STORAGE_KEY = 'schmoopie_link_target_email';

export interface CheckEmailResponse {
  exists: boolean;
  isSelf: boolean;
  providers: string[];
  hasPhoneAlready?: boolean;
  firstName?: string | null;
}

export interface LinkInfoResponse {
  valid: boolean;
  targetEmail?: string;
  maskedPhone?: string;
  expired?: boolean;
  completed?: boolean;
  reason?: string;
}

export interface CompleteLinkResponse {
  success: boolean;
  alreadyCompleted?: boolean;
  mergedDocsCount?: number;
  phoneNumber?: string;
  error?: string;
}

export interface LinkOrMergePhoneResponse {
  success: boolean;
  mergedDuplicateAccount?: boolean;
  mergedDocsCount?: number;
  phoneNumber?: string;
  error?: string;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('You must be signed in to continue.');
  }
  const token = await currentUser.getIdToken(true);
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };
}

export async function checkEmailAccountExists(
  email: string
): Promise<CheckEmailResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/account/check-email', {
    method: 'POST',
    headers,
    body: JSON.stringify({ email }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not check email.');
  }
  return data as CheckEmailResponse;
}

/**
 * Starts a verified account merge from a Phone-only account into an existing
 * Email/Google account by creating a server-side link request and emailing a
 * Firebase verification link to `targetEmail`.
 */
export async function sendAccountMergeLink(
  targetEmail: string
): Promise<{ linkId: string; targetEmail: string }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/account/request-link', {
    method: 'POST',
    headers,
    body: JSON.stringify({ targetEmail }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.linkId) {
    throw new Error(data.error || 'Could not start account linking.');
  }

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'https://schmoopie.app';
  const continueUrl = `${origin}/link-account?linkId=${encodeURIComponent(data.linkId)}`;

  await sendSignInLinkToEmail(auth, data.targetEmail, {
    url: continueUrl,
    handleCodeInApp: true,
  });

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LINK_EMAIL_STORAGE_KEY, data.targetEmail);
    } catch {
      // ignore storage errors in restricted webviews
    }
  }

  return { linkId: data.linkId, targetEmail: data.targetEmail };
}

export async function getLinkRequestInfo(linkId: string): Promise<LinkInfoResponse> {
  const res = await fetch(
    `/api/account/link-info?linkId=${encodeURIComponent(linkId)}`,
    { cache: 'no-store' }
  );
  const data = await res.json().catch(() => ({ valid: false }));
  return data as LinkInfoResponse;
}

export async function completeAccountMergeLink(
  linkId: string
): Promise<CompleteLinkResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/account/complete-link', {
    method: 'POST',
    headers,
    body: JSON.stringify({ linkId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not merge accounts.');
  }
  return data as CompleteLinkResponse;
}

export async function linkOrMergePhoneWithOtp(
  sessionInfo: string,
  code: string
): Promise<LinkOrMergePhoneResponse> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/account/link-or-merge-phone', {
    method: 'POST',
    headers,
    body: JSON.stringify({ sessionInfo, code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not link phone number.');
  }
  return data as LinkOrMergePhoneResponse;
}

/**
 * Detects embedded in-app browsers (Telegram, Instagram, Facebook, Snapchat, Line, etc.)
 * where Google OAuth is blocked by Google's `disallowed_useragent` policy.
 */
export function detectInAppBrowser(): string | null {
  if (typeof navigator === 'undefined') return null;
  const ua = navigator.userAgent || '';
  if (/Telegram/i.test(ua)) return 'Telegram';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
  if (/Snapchat/i.test(ua)) return 'Snapchat';
  if (/Line\//i.test(ua)) return 'LINE';
  if (/MicroMessenger/i.test(ua)) return 'WeChat';
  if (/TikTok/i.test(ua)) return 'TikTok';
  return null;
}
