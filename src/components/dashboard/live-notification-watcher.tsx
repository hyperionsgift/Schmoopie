'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { showBrowserNotification } from '@/lib/notifications';

/**
 * Watches real-time notifications and incoming partner chat messages while the app
 * is open and delivers native OS/browser alerts when browser notifications are enabled.
 */
export function LiveNotificationWatcher() {
  const { user } = useUser();
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  const mountedAtRef = useRef(Date.now());
  const seenIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  useEffect(() => {
    if (!user?.uid) return;
    mountedAtRef.current = Date.now();
    const unsubs: (() => void)[] = [];

    // Watch incoming Firestore notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('recipientUid', '==', user.uid)),
        (snap) => {
          snap.docChanges().forEach((change) => {
            if (change.type !== 'added') return;
            const id = `n-${change.doc.id}`;
            if (seenIdsRef.current.has(id)) return;
            seenIdsRef.current.add(id);

            const data = change.doc.data();
            const createdMs = data.createdAt?.toMillis?.() ?? 0;
            if (!createdMs || createdMs < mountedAtRef.current - 5000 || data.read) return;

            showBrowserNotification({
              title: 'Schmoopie',
              body: String(data.message || 'You have a new update!'),
              href: String(data.href || '/dashboard'),
            });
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
            snap.docChanges().forEach((change) => {
              if (change.type !== 'added') return;
              const id = `m-${change.doc.id}`;
              if (seenIdsRef.current.has(id)) return;
              seenIdsRef.current.add(id);

              const data = change.doc.data();
              if (data.senderUid === user.uid) return;
              const createdMs = data.createdAt?.toMillis?.() ?? 0;
              if (!createdMs || createdMs < mountedAtRef.current - 5000) return;

              // Only fire OS alert if user is on another tab or not actively viewing Messages
              const isHidden = typeof document !== 'undefined' && document.hidden;
              if (isHidden || !pathnameRef.current.startsWith('/dashboard/messages')) {
                showBrowserNotification({
                  title: `${data.senderName || 'Your Schmoopie'} sent a message`,
                  body: data.text ? String(data.text).slice(0, 120) : 'Sent a photo or shared moment',
                  href: '/dashboard/messages',
                });
              }
            });
          },
          () => {}
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [user?.uid, user?.partnerUid]);

  return null;
}
