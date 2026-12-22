import { app, auth, db } from '@/lib/firebase';
import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import {
  getNativePushPermission,
  getNativePushToken,
  isNativeMobileApp,
  requestNativePushPermission,
} from '@/lib/mobile-app';

export type BrowserNotifPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (typeof window === 'undefined') return 'unsupported';

  // Prefer native Android/iOS push status when running inside the mobile app
  const nativePerm = getNativePushPermission();
  if (nativePerm !== null) {
    return nativePerm;
  }

  if (typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Persists the user's explicit notifications on/off preference in Firestore.
 */
export async function setNotificationsPreference(uid: string, enabled: boolean): Promise<void> {
  if (!uid) return;
  await setDoc(
    doc(db, 'users', uid),
    {
      preferences: { enableNotifications: enabled },
    },
    { merge: true }
  );
}

/**
 * Persists a verified FCM device token (from Web, Android, or iOS) to Firestore.
 * Only sets `preferences.enableNotifications: true` when `markEnabled` is true
 * (i.e. explicit user opt-in), so background token refreshes never override an
 * explicit user opt-out.
 */
export async function saveFcmDeviceToken(
  uid: string,
  fcmToken: string | null,
  markEnabled = false
): Promise<void> {
  if (!uid) return;
  const payload: Record<string, any> = {};
  if (markEnabled) {
    payload.preferences = { enableNotifications: true };
  }
  if (fcmToken && fcmToken.length > 10) {
    payload.fcmTokens = arrayUnion(fcmToken);
  }
  if (Object.keys(payload).length === 0) return;
  await setDoc(doc(db, 'users', uid), payload, { merge: true }).catch(() => {});
}

async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(() => resolve(registration), 3500)),
    ]);
    return ready || registration;
  } catch (err) {
    console.warn('[notifications] Service Worker registration failed:', err);
    return null;
  }
}

/**
 * Silently syncs the device's FCM token (native Android/iOS or Web Push SW)
 * to Firestore whenever notification permission is already granted.
 */
export async function syncBrowserPushToken(uid: string): Promise<{
  fcmToken: string | null;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { fcmToken: null, error: 'unsupported' };
  }

  // Native Android / iOS mobile app path
  const nativePerm = getNativePushPermission();
  if (nativePerm !== null) {
    if (nativePerm !== 'granted') {
      return { fcmToken: null, error: 'not_granted' };
    }
    const nativeToken = getNativePushToken();
    if (nativeToken) {
      await saveFcmDeviceToken(uid, nativeToken);
      return { fcmToken: nativeToken };
    }
    // Ask native shell to fetch/refresh token in background
    requestNativePushPermission();
    return {
      fcmToken: null,
      error: isNativeMobileApp()
        ? 'Native push permission granted — syncing device token...'
        : undefined,
    };
  }

  if (typeof Notification === 'undefined') {
    return { fcmToken: null, error: 'unsupported' };
  }
  if (Notification.permission !== 'granted') {
    return { fcmToken: null, error: 'not_granted' };
  }

  let fcmToken: string | null = null;
  let errorMsg: string | undefined;

  try {
    const registration = await registerPushServiceWorker();
    const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
    const messagingSupported = await isSupported().catch(() => false);
    if (registration && vapidKey && messagingSupported) {
      const messaging = getMessaging(app);
      fcmToken = await getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: registration,
      });
    } else if (!messagingSupported) {
      errorMsg = 'Browser does not support background Web Push (local alerts still active).';
    }
  } catch (err: any) {
    errorMsg = err?.message || 'Could not obtain Web Push token.';
    console.warn('[notifications] FCM token sync warning:', err);
  }

  await saveFcmDeviceToken(uid, fcmToken);
  return { fcmToken, error: errorMsg };
}

/**
 * Requests OS/browser notification permission, registers push, and saves the
 * device's FCM token to Firestore. Works across Web, Android APK, and iOS app.
 */
export async function enableBrowserNotifications(uid: string): Promise<{
  permission: BrowserNotifPermission;
  fcmToken: string | null;
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { permission: 'unsupported', fcmToken: null };
  }

  // Native Android / iOS path
  const nativePerm = getNativePushPermission();
  if (nativePerm !== null) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = async (perm: BrowserNotifPermission, token: string | null, err?: string) => {
        if (settled) return;
        settled = true;
        window.removeEventListener('schmoopie:native-push-token', onNativeEvent as EventListener);
        clearTimeout(timeoutId);
        if (perm === 'granted') {
          await saveFcmDeviceToken(uid, token, true);
        }
        resolve({ permission: perm, fcmToken: token, error: err });
      };

      const onNativeEvent = (ev: CustomEvent<{ permission?: string; token?: string; error?: string }>) => {
        const p = ev.detail?.permission;
        const perm: BrowserNotifPermission =
          p === 'granted' || p === 'denied' || p === 'default'
            ? p
            : getNativePushPermission() || 'default';
        const tok =
          typeof ev.detail?.token === 'string' && ev.detail.token.length > 10
            ? ev.detail.token
            : getNativePushToken();
        finish(perm, tok, ev.detail?.error);
      };

      window.addEventListener('schmoopie:native-push-token', onNativeEvent as EventListener);
      const timeoutId = setTimeout(() => {
        const latestPerm = getNativePushPermission() || 'default';
        const latestTok = getNativePushToken();
        finish(
          latestPerm,
          latestTok,
          latestPerm === 'granted' && !latestTok
            ? 'Permission enabled! Token will finish syncing once Firebase Messaging is linked.'
            : undefined
        );
      }, 12000);

      const triggered = requestNativePushPermission();
      if (!triggered) {
        finish('unsupported', null, 'Native push bridge is not available in this build.');
      }
    });
  }

  if (typeof Notification === 'undefined') {
    return { permission: 'unsupported', fcmToken: null };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, fcmToken: null };
  }

  const synced = await syncBrowserPushToken(uid);
  await setNotificationsPreference(uid, true).catch(() => {});
  return { permission: 'granted', fcmToken: synced.fcmToken, error: synced.error };
}

/**
 * Fires an immediate native browser/OS notification when permission is granted.
 */
export async function showBrowserNotification({
  title,
  body,
  href = '/dashboard',
  tag,
}: {
  title: string;
  body: string;
  href?: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const uniqueTag = tag || `schmoopie-${Date.now()}`;

  if ('serviceWorker' in navigator) {
    try {
      const reg =
        (await navigator.serviceWorker.getRegistration('/')) ||
        (await registerPushServiceWorker());
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: uniqueTag,
          data: { href },
        });
        return true;
      }
    } catch {
      // fall through to window.Notification
    }
  }

  try {
    const n = new Notification(title, {
      body,
      icon: '/icon-192.png',
      tag: uniqueTag,
    });
    n.onclick = () => {
      window.focus();
      if (href) {
        window.location.href = href;
      }
      n.close();
    };
    return true;
  } catch (err) {
    console.warn('[notifications] Native browser notification failed:', err);
    return false;
  }
}

/**
 * Sends a server-side FCM push notification to the user's paired partner.
 */
export async function sendPartnerPushNotification({
  title,
  body,
  href = '/dashboard',
}: {
  title: string;
  body: string;
  href?: string;
}) {
  const current = auth.currentUser;
  if (!current) return;
  try {
    const token = await current.getIdToken();
    await fetch('/api/notifications/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ title, body, href }),
    });
  } catch {
    // non-blocking
  }
}

/**
 * Sends a real server-side FCM push to the signed-in user's own registered
 * web/Android/iOS device tokens to verify end-to-end delivery.
 */
export async function sendTestSelfPushNotification(): Promise<{
  sent: number;
  failed: number;
  reason?: string;
  error?: string;
}> {
  const current = auth.currentUser;
  if (!current) return { sent: 0, failed: 0, error: 'Not signed in.' };
  try {
    const token = await current.getIdToken();
    const res = await fetch('/api/notifications/send', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        testSelf: true,
        title: 'Schmoopie Push Active 💜',
        body: 'Background push notifications are connected and working!',
        href: '/dashboard/settings',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { sent: 0, failed: 0, error: data.error || `HTTP ${res.status}` };
    }
    return {
      sent: Number(data.sent || 0),
      failed: Number(data.failed || 0),
      reason: data.reason,
    };
  } catch (err: any) {
    return { sent: 0, failed: 0, error: err?.message || 'Network error' };
  }
}
