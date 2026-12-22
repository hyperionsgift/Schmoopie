'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  getBrowserNotificationPermission,
  saveFcmDeviceToken,
  showBrowserNotification,
  syncBrowserPushToken,
} from '@/lib/notifications';

/**
 * 1. Keeps the current browser's FCM push token synced to Firestore whenever
 *    notification permission is granted.
 * 2. Watches real-time Firestore notifications and incoming partner chat messages
 *    while the app is open, firing BOTH native browser/OS notifications (when
 *    permitted) AND a crisp in-app toast when the tab is actively focused.
 */
export function LiveNotificationWatcher() {
  const { user } = useUser();
  const { toast } = useToast();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const notificationsDisabled = user?.preferences?.enableNotifications === false;
  const notificationsDisabledRef = useRef(notificationsDisabled);
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    notificationsDisabledRef.current = notificationsDisabled;
  }, [notificationsDisabled]);

  // Automatically sync/refresh FCM token on any browser or native mobile app where permission is granted
  useEffect(() => {
    if (!user?.uid) return;
    if (!notificationsDisabled && getBrowserNotificationPermission() === 'granted') {
      syncBrowserPushToken(user.uid).catch(() => {});
    }

    const onNativePushToken = (
      ev: CustomEvent<{ permission?: string; token?: string }>
    ) => {
      const token = typeof ev.detail?.token === 'string' ? ev.detail.token.trim() : '';
      if (token.length > 10) {
        saveFcmDeviceToken(user.uid, token).catch(() => {});
      }
    };

    window.addEventListener('schmoopie:native-push-token', onNativePushToken as EventListener);
    return () => {
      window.removeEventListener('schmoopie:native-push-token', onNativePushToken as EventListener);
    };
  }, [user?.uid, notificationsDisabled]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubs: (() => void)[] = [];
    let isFirstNotifSnap = true;
    let isFirstMsgSnap = true;

    // Watch incoming Firestore notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientUid', '==', user.uid)),
        (snap) => {
          if (isFirstNotifSnap) {
            isFirstNotifSnap = false;
            snap.docs.forEach((d) => seenIdsRef.current.add(`n-${d.id}`));
            return;
          }

          snap.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const id = `n-${change.doc.id}`;
            if (seenIdsRef.current.has(id)) return;
            seenIdsRef.current.add(id);

            const data = change.doc.data() as Record<string, any>;
            if (data.isRead === true || data.read === true) return;
            if (notificationsDisabledRef.current) return;

            const senderName = typeof data.senderName === 'string' ? data.senderName.trim() : '';
            const rawMsg = String(data.message || 'You have a new update!');
            const body =
              senderName && !rawMsg.toLowerCase().startsWith(senderName.toLowerCase())
                ? `${senderName} ${rawMsg}`
                : rawMsg;
            const href = String(data.link || data.href || '/dashboard');

            showBrowserNotification({
              title: 'Schmoopie',
              body,
              href,
              tag: id,
            });

            if (typeof document !== 'undefined' && !document.hidden) {
              toast({
                title: 'New Schmoopie Update',
                description: body,
              });
            }
          });
        },
        () => {}
      )
    );

    // Watch incoming partner chat messages
    if (user.partnerUid) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'messages'), where('visibleTo', 'array-contains', user.uid)),
          (snap) => {
            if (isFirstMsgSnap) {
              isFirstMsgSnap = false;
              snap.docs.forEach((d) => seenIdsRef.current.add(`m-${d.id}`));
              return;
            }

            snap.docChanges().forEach((change) => {
              if (change.type !== 'added') return;
              const id = `m-${change.doc.id}`;
              if (seenIdsRef.current.has(id)) return;
              seenIdsRef.current.add(id);

              const data = change.doc.data() as Record<string, any>;
              if (data.senderUid === user.uid) return;
              if (notificationsDisabledRef.current) return;

              const isHidden = typeof document !== 'undefined' && document.hidden;
              const onMessagesPage = pathnameRef.current.startsWith('/dashboard/messages');

              if (isHidden || !onMessagesPage) {
                const title = `${data.senderName || 'Your Schmoopie'} sent a message`;
                const body = data.text
                  ? String(data.text).slice(0, 120)
                  : 'Sent a photo or shared moment';

                showBrowserNotification({
                  title,
                  body,
                  href: '/dashboard/messages',
                  tag: id,
                });

                if (!isHidden) {
                  toast({ title, description: body });
                }
              }
            });
          },
          () => {}
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [user?.uid, user?.partnerUid, toast]);

  return null;
}
