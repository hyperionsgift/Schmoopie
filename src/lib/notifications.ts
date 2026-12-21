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

/**
 * Requests browser notification permission, registers our push Service Worker,
 * and saves an FCM device token if NEXT_PUBLIC_FIREBASE_VAPID_KEY is configured.
 */
export async function enableBrowserNotifications(uid: string): Promise<{
  permission: BrowserNotifPermission;
  fcmToken: string | null;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { permission: 'unsupported', fcmToken: null };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, fcmToken: null };
  }

  let fcmToken: string | null = null;
  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
      const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
      const messagingSupported = await isSupported().catch(() => false);
      if (vapidKey && messagingSupported) {
        const messaging = getMessaging(app);
        fcmToken = await getToken(messaging, {
          vapidKey,
          serviceWorkerRegistration: registration,
        });
      }
    }
  } catch (err) {
    console.warn('FCM token registration skipped (local browser notifications still active):', err);
  }

  await setDoc(
    doc(db, 'users', uid),
    {
      preferences: { enableNotifications: true },
      ...(fcmToken ? { fcmTokens: arrayUnion(fcmToken) } : {}),
    },
    { merge: true }
  ).catch(() => {});

  return { permission: 'granted', fcmToken };
}

/**
 * Fires an immediate native browser/OS notification when permission is granted.
 */
export function showBrowserNotification({
  title,
  body,
  href = '/dashboard',
}: {
  title: string;
  body: string;
  href?: string;
}) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;

  try {
    const n = new Notification(title, {
      body,
      icon: '/icon.svg',
      badge: '/icon.svg',
    });
    n.onclick = () => {
      window.focus();
      if (href) {
        window.location.href = href;
      }
      n.close();
    };
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js').then((reg) => {
        reg?.showNotification(title, {
          body,
          icon: '/icon.svg',
          data: { href },
        });
      });
    }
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
