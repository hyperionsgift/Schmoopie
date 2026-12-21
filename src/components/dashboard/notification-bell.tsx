'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, writeBatch, doc, type Timestamp } from 'firebase/firestore';
import {
  Bell,
  Wine,
  GlassWater,
  Utensils,
  Film,
  ListTodo,
  Heart,
  CalendarDays,
  Camera,
  MapPinCheckInside,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { formatDistanceToNow } from 'date-fns';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { cn } from '@/lib/utils';
import { ScrollArea } from '../ui/scroll-area';

interface NotificationItem {
  id: string;
  senderName?: string;
  type?: string;
  message?: string;
  link?: string;
  href?: string;
  isRead?: boolean;
  read?: boolean;
  createdAt?: Timestamp;
}

const typeIcons: Record<string, typeof Bell> = {
  wine: Wine,
  cocktail: GlassWater,
  restaurant: Utensils,
  movie: Film,
  todo: ListTodo,
  partner: Heart,
  calendar_invite: CalendarDays,
  calendar_rsvp: CalendarDays,
  feed: Camera,
  checkin: MapPinCheckInside,
  dating_match: Sparkles,
  policy: ShieldCheck,
};

export function NotificationBell() {
  const { user } = useUser();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      return;
    }

    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', user.uid)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const notifs = snapshot.docs.map(
          (d) => ({ id: d.id, ...d.data() } as NotificationItem)
        );
        notifs.sort(
          (a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0)
        );
        setNotifications(notifs);
      },
      (error) => {
        logAndToastError(error, 'fetchNotifications', {
          title: 'Failed to fetch notifications',
        });
      }
    );

    return () => unsubscribe();
  }, [user?.uid, logAndToastError]);

  const unreadCount = notifications.filter((n) => !n.isRead && !n.read).length;

  const markAllAsRead = async () => {
    if (!user) return;

    const unreadNotifs = notifications.filter((n) => !n.isRead && !n.read);
    if (unreadNotifs.length === 0) return;

    const batch = writeBatch(db);
    unreadNotifs.forEach((notif) => {
      const notifRef = doc(db, 'notifications', notif.id);
      batch.update(notifRef, { isRead: true });
    });

    try {
      await batch.commit();
    } catch (error) {
      logAndToastError(error, 'markAllNotificationsRead', {
        title: 'Failed to update notifications',
      });
    }
  };

  const handleOpenChange = (open: boolean) => {
    setIsPopoverOpen(open);
    if (open && unreadCount > 0) {
      markAllAsRead();
    }
  };

  return (
    <Popover open={isPopoverOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 min-w-5 px-1 items-center justify-center rounded-full bg-destructive text-xs font-bold text-destructive-foreground tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
          <span className="sr-only">Toggle notifications</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0 bg-card border-primary/20 shadow-2xl" align="end">
        <div className="p-2.5 border-b">
          <h4 className="font-medium text-center text-sm">Notifications</h4>
        </div>
        <ScrollArea className="h-96">
          <div className="space-y-1 p-1.5">
            {notifications.length > 0 ? (
              notifications.map((notif) => {
                const Icon = (notif.type && typeIcons[notif.type]) || Bell;
                const href = notif.link || notif.href || '/dashboard';
                const isUnread = !notif.isRead && !notif.read;
                const senderName = notif.senderName?.trim() || '';
                const msg = notif.message || 'New update';
                const showSenderPrefix =
                  senderName && !msg.toLowerCase().startsWith(senderName.toLowerCase());

                return (
                  <Link
                    href={href}
                    key={notif.id}
                    className="block rounded-xl"
                    onClick={() => setIsPopoverOpen(false)}
                  >
                    <div
                      className={cn(
                        'p-2.5 flex items-start gap-3 hover:bg-accent rounded-xl transition-colors',
                        isUnread && 'bg-primary/10'
                      )}
                    >
                      <div className="flex-shrink-0 bg-background p-2 rounded-full mt-0.5 border">
                        <Icon className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm leading-snug break-words">
                          {showSenderPrefix && (
                            <span className="font-semibold">{senderName} </span>
                          )}
                          {msg}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {notif.createdAt?.toDate
                            ? formatDistanceToNow(notif.createdAt.toDate(), {
                                addSuffix: true,
                              })
                            : 'Just now'}
                        </p>
                      </div>
                    </div>
                  </Link>
                );
              })
            ) : (
              <p className="text-sm text-muted-foreground text-center p-8">
                No notifications yet.
              </p>
            )}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
