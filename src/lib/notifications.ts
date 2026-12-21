import { app, auth, db } from '@/lib/firebase';
import { arrayUnion, doc, setDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported } from 'firebase/messaging';

export type BrowserNotifPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function getBrowserNotificationPermission(): BrowserNotifPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
    });
    // Wait briefly for the service worker to become active so getToken & showNotification succeed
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
 * Silently registers our push Service Worker and syncs the device's FCM token
 * to Firestore whenever browser notification permission is already granted.
 */
export async function syncBrowserPushToken(uid: string): Promise<{
  fcmToken: string | null;
  error?: string;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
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

  await setDoc(
    doc(db, 'users', uid),
    {
      preferences: { enableNotifications: true },
      ...(fcmToken ? { fcmTokens: arrayUnion(fcmToken) } : {}),
    },
    { merge: true }
  ).catch(() => {});

  return { fcmToken, error: errorMsg };
}

/**
 * Requests browser notification permission, registers our push Service Worker,
 * and saves an FCM device token if NEXT_PUBLIC_FIREBASE_VAPID_KEY is configured.
 */
export async function enableBrowserNotifications(uid: string): Promise<{
  permission: BrowserNotifPermission;
  fcmToken: string | null;
  error?: string;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { permission: 'unsupported', fcmToken: null };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, fcmToken: null };
  }

  const synced = await syncBrowserPushToken(uid);
  return { permission: 'granted', fcmToken: synced.fcmToken, error: synced.error };
}

/**
 * Fires an immediate native browser/OS notification when permission is granted.
 * Uses ServiceWorkerRegistration.showNotification when available (required on
 * mobile Chrome & more reliable across modern desktop browsers), falling back to
 * `new Notification(...)`.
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

  // 1. Prefer active ServiceWorker showNotification (works on Desktop + Mobile Chrome + Android)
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

  // 2. Fallback to direct Notification constructor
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
 * Sends a real server-side FCM Web Push to the signed-in user's own registered
 * browser/device tokens to verify end-to-end delivery.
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
        body: 'Background Web Push notifications are connected and working!',
        href: '/dashboard/account',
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
