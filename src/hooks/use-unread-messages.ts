'use client';

import { useEffect, useState } from 'react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, onSnapshot, query, where } from 'firebase/firestore';

export function useUnreadMessagesCount(): number {
  const { user } = useUser();
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!user?.uid) {
      setUnreadCount(0);
      return;
    }

    const q = query(
      collection(db, 'messages'),
      where('visibleTo', 'array-contains', user.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        let count = 0;
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          const readBy: string[] = Array.isArray(data.readBy) ? data.readBy : [];
          if (data.senderUid !== user.uid && !readBy.includes(user.uid)) {
            count++;
          }
        }
        setUnreadCount(count);
      },
      () => setUnreadCount(0)
    );

    return () => unsub();
  }, [user?.uid]);

  return unreadCount;
}
