import type { DecodedIdToken } from 'firebase-admin/auth';
import { verifyBearerToken } from '@/lib/firebase-admin';

export const SUPER_ADMIN_EMAIL = 'hyperions.gift@gmail.com';

export type AdminAuthResult =
  | { ok: true; decoded: DecodedIdToken }
  | { ok: false; status: 401 | 403; error: string };

/**
 * Enforces that the caller authenticated specifically via Google OAuth (`google.com`)
 * using the verified `hyperions.gift@gmail.com` account.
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

  const email = (decoded.email || '').toLowerCase();
  const signInProvider = decoded.firebase?.sign_in_provider;
  const emailVerified = Boolean(decoded.email_verified);

  if (
    email !== SUPER_ADMIN_EMAIL ||
    signInProvider !== 'google.com' ||
    !emailVerified
  ) {
    return {
      ok: false,
      status: 403,
      error:
        'Forbidden: Admin access is restricted to Google Sign-In with hyperions.gift@gmail.com.',
    };
  }

  return { ok: true, decoded };
}
