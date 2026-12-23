'use client';

import {
  browserSupportsWebAuthn,
  platformAuthenticatorIsAvailable,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { signInWithCustomToken } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import {
  getNativeBiometricStatus,
  isNativeMobileApp,
  promptNativeBiometricUnlock,
} from '@/lib/mobile-app';

export interface StoredPasskey {
  id: string;
  deviceLabel: string;
  credentialDeviceType?: string;
  credentialBackedUp?: boolean;
  createdAtMs: number;
  lastUsedAtMs: number;
}

export interface BiometricLockConfig {
  enabled: boolean;
  timeoutSeconds: 0 | 60 | 300;
}

const LOCK_CONFIG_PREFIX = 'schmoopie_biometric_lock_v1:';
const SESSION_UNLOCK_PREFIX = 'schmoopie_biometric_unlocked_v1:';
const LOCK_CHANGED_EVENT = 'schmoopie:biometric-lock-changed';

export async function isWebPasskeySupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isNativeMobileApp()) return false; // Native WebViews use system browser handoff
  if (!browserSupportsWebAuthn()) return false;
  try {
    return await platformAuthenticatorIsAvailable();
  } catch {
    return true;
  }
}

export function detectFriendlyDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Biometric Passkey';
  const ua = navigator.userAgent || '';
  if (/iPhone/i.test(ua)) return 'iPhone Face ID / Touch ID';
  if (/iPad/i.test(ua)) return 'iPad Face ID / Touch ID';
  if (/Android/i.test(ua)) return 'Android Biometrics';
  if (/Macintosh|Mac OS X/i.test(ua)) return 'Mac Touch ID';
  if (/Windows/i.test(ua)) return 'Windows Hello';
  return 'This Device Passkey';
}

export function getBiometricLockConfig(uid?: string | null): BiometricLockConfig {
  if (typeof window === 'undefined' || !uid) {
    return { enabled: false, timeoutSeconds: 60 };
  }
  try {
    const raw = window.localStorage.getItem(`${LOCK_CONFIG_PREFIX}${uid}`);
    if (!raw) return { enabled: false, timeoutSeconds: 60 };
    const parsed = JSON.parse(raw);
    const timeout =
      parsed.timeoutSeconds === 0 || parsed.timeoutSeconds === 300 ? parsed.timeoutSeconds : 60;
    return {
      enabled: Boolean(parsed.enabled),
      timeoutSeconds: timeout,
    };
  } catch {
    return { enabled: false, timeoutSeconds: 60 };
  }
}

export function setBiometricLockConfig(uid: string, config: BiometricLockConfig) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(`${LOCK_CONFIG_PREFIX}${uid}`, JSON.stringify(config));
  } catch {
    // ignore storage limits
  }
  window.dispatchEvent(new CustomEvent(LOCK_CHANGED_EVENT, { detail: { uid, config } }));
}

export function subscribeBiometricLockConfig(
  listener: (detail: { uid: string; config: BiometricLockConfig }) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (e: Event) => {
    const custom = e as CustomEvent<{ uid: string; config: BiometricLockConfig }>;
    if (custom.detail) listener(custom.detail);
  };
  window.addEventListener(LOCK_CHANGED_EVENT, handler);
  return () => window.removeEventListener(LOCK_CHANGED_EVENT, handler);
}

export function isBiometricSessionUnlocked(uid?: string | null): boolean {
  if (typeof window === 'undefined' || !uid) return false;
  try {
    return window.sessionStorage.getItem(`${SESSION_UNLOCK_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export function markBiometricSessionUnlocked(uid?: string | null) {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.sessionStorage.setItem(`${SESSION_UNLOCK_PREFIX}${uid}`, '1');
  } catch {
    // ignore
  }
}

export function clearBiometricSessionUnlocked(uid?: string | null) {
  if (typeof window === 'undefined') return;
  try {
    if (uid) {
      window.sessionStorage.removeItem(`${SESSION_UNLOCK_PREFIX}${uid}`);
    }
  } catch {
    // ignore
  }
}

export async function listUserPasskeys(): Promise<StoredPasskey[]> {
  const current = auth.currentUser;
  if (!current) return [];
  const token = await current.getIdToken();
  const res = await fetch('/api/auth/passkey/list', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not load passkeys.');
  return Array.isArray(data.passkeys) ? data.passkeys : [];
}

export async function deleteUserPasskey(id: string): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('Not signed in.');
  const token = await current.getIdToken();
  const res = await fetch(`/api/auth/passkey/list?id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Could not remove passkey.');
}

export async function registerUserPasskey(deviceLabel?: string): Promise<StoredPasskey> {
  const current = auth.currentUser;
  if (!current) throw new Error('You must be signed in to add biometric sign-in.');
  const token = await current.getIdToken(true);

  const optRes = await fetch('/api/auth/passkey/register-options', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  const optData = await optRes.json().catch(() => ({}));
  if (!optRes.ok || !optData.options || !optData.challengeId) {
    throw new Error(optData.error || 'Could not start biometric setup.');
  }

  const attestation = await startRegistration({ optionsJSON: optData.options });

  const verifyRes = await fetch('/api/auth/passkey/register-verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      response: attestation,
      deviceLabel: deviceLabel || detectFriendlyDeviceLabel(),
    }),
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !verifyData.ok) {
    throw new Error(verifyData.error || 'Could not verify biometric credential.');
  }

  return verifyData.passkey as StoredPasskey;
}

export async function signInWithPasskey(): Promise<{ uid: string; customToken: string }> {
  const optRes = await fetch('/api/auth/passkey/login-options', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  const optData = await optRes.json().catch(() => ({}));
  if (!optRes.ok || !optData.options || !optData.challengeId) {
    throw new Error(optData.error || 'Could not start biometric sign-in.');
  }

  const assertion = await startAuthentication({ optionsJSON: optData.options });

  const verifyRes = await fetch('/api/auth/passkey/login-verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      response: assertion,
    }),
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok || !verifyData.customToken) {
    throw new Error(verifyData.error || 'Biometric sign-in failed.');
  }

  await signInWithCustomToken(auth, verifyData.customToken);
  return { uid: verifyData.uid, customToken: verifyData.customToken };
}

/**
 * Verifies biometric unlock for App Lock:
 * - On native Android / iOS apps with biometric hardware, triggers native BiometricPrompt / Face ID.
 * - On Web browsers, verifies the user's registered WebAuthn Passkey.
 */
export async function verifyBiometricUnlock(
  reason = 'Unlock Schmoopie'
): Promise<{ success: boolean; error?: string; needsPasskeyRegistration?: boolean }> {
  // 1. Native Android / iOS path (instant OS BiometricPrompt / Face ID / Touch ID)
  const nativeStatus = getNativeBiometricStatus();
  if (nativeStatus !== null) {
    if (nativeStatus !== 'available') {
      return {
        success: false,
        error:
          nativeStatus === 'none'
            ? 'Set up a Fingerprint, Face Unlock, or device PIN in your phone Settings first.'
            : 'Biometric authentication is not available on this device.',
      };
    }
    return promptNativeBiometricUnlock(reason);
  }

  // 2. Web browser path (WebAuthn Passkey verification)
  const current = auth.currentUser;
  if (!current) {
    return { success: false, error: 'Not signed in.' };
  }
  try {
    const token = await current.getIdToken();
    const optRes = await fetch('/api/auth/passkey/login-options', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ forCurrentUser: true }),
    });
    const optData = await optRes.json().catch(() => ({}));
    if (optRes.status === 404) {
      return {
        success: false,
        needsPasskeyRegistration: true,
        error: 'Add a Biometric Passkey first to use App Lock on web.',
      };
    }
    if (!optRes.ok || !optData.options || !optData.challengeId) {
      return { success: false, error: optData.error || 'Could not start biometric unlock.' };
    }

    const assertion = await startAuthentication({ optionsJSON: optData.options });
    const verifyRes = await fetch('/api/auth/passkey/login-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        challengeId: optData.challengeId,
        response: assertion,
        unlockOnly: true,
      }),
    });
    const verifyData = await verifyRes.json().catch(() => ({}));
    if (!verifyRes.ok || !verifyData.verified) {
      return { success: false, error: verifyData.error || 'Biometric verification failed.' };
    }
    return { success: true };
  } catch (err: any) {
    if (err?.name === 'NotAllowedError') {
      return { success: false, error: 'Biometric prompt was cancelled.' };
    }
    return { success: false, error: err?.message || 'Biometric unlock failed.' };
  }
}
