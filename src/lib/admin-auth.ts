import type { DecodedIdToken } from 'firebase-admin/auth';
import { getAdminAuth, verifyBearerToken } from '@/lib/firebase-admin';

export const SUPER_ADMIN_EMAIL = 'hyperions.gift@gmail.com';

export type AdminAuthResult =
  | { ok: true; decoded: DecodedIdToken }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Enforces that the caller authenticated via Google OAuth (`google.com`)—either
 * directly in the browser or via our verified Android Chrome Custom Tab Google
 * handoff (`custom` token)—using the verified `hyperions.gift@gmail.com` account.
 */
export async function verifySuperAdmin(request: Request): Promise<AdminAuthResult> {
  const decoded = await verifyBearerToken(request);
  if (!decoded) {
    return {
      ok: false,
      status: 401,
      error: 'Authentication required. Sign in with Google as hyperions.gift@gmail.com.',
    };
  }

  let email = (decoded.email || '').toLowerCase();
  const signInProvider = decoded.firebase?.sign_in_provider;
  let emailVerified = Boolean(decoded.email_verified);
  let googleVerified = signInProvider === 'google.com';

  // Android native app Google handoff signs into WebView with a Firebase Custom Token (`custom`)
  if (signInProvider === 'custom') {
    if (decoded.mobileGoogleAuth === true) {
      googleVerified = true;
    }
    // Also fetch canonical Auth user record so email/emailVerified/google.com link are authoritative
    try {
      const userRecord = await getAdminAuth().getUser(decoded.uid);
      email = (userRecord.email || email).toLowerCase();
      emailVerified = Boolean(userRecord.emailVerified);
      if (userRecord.providerData.some((p) => p.providerId === 'google.com')) {
        googleVerified = true;
      }
    } catch {
      googleVerified = false;
    }
  }

  if (email !== SUPER_ADMIN_EMAIL || !googleVerified || !emailVerified) {
    return {
      ok: false,
      status: 403,
      error:
        'Forbidden: Admin access is restricted to Google Sign-In with hyperions.gift@gmail.com.',
    };
  }

  return { ok: true, decoded };
}
