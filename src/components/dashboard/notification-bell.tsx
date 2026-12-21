
'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, writeBatch, doc, type Timestamp } from 'firebase/firestore';
import { Bell, Wine, GlassWater, Utensils, Film, ListTodo, Heart } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { formatDistanceToNow } from 'date-fns';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { cn } from '@/lib/utils';
import { ScrollArea } from '../ui/scroll-area';

interface Notification {
    id: string;
    senderName: string;
    type: 'wine' | 'cocktail' | 'movie' | 'todo' | 'restaurant' | 'partner';
    message: string;
    link: string;
    isRead: boolean;
    createdAt: Timestamp;
}

const typeIcons = {
    wine: Wine,
    cocktail: GlassWater,
    restaurant: Utensils,
    movie: Film,
    todo: ListTodo,
    partner: Heart,
};

export function NotificationBell() {
    const { user } = useUser();
    const [notifications, setNotifications] = useState<Notification[]>([]);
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

        const unsubscribe = onSnapshot(q, (snapshot) => {
            const notifs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Notification));
            // Sort notifications on the client-side to avoid needing a composite index
            notifs.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
            setNotifications(notifs);
        }, (error) => {
            logAndToastError(error, "fetchNotifications", { title: 'Failed to fetch notifications' });
        });

        return () => unsubscribe();
    }, [user?.uid, logAndToastError]);

    const handleOpenChange = (open: boolean) => {
        setIsPopoverOpen(open);
        if (open && unreadCount > 0) {
            markAllAsRead();
        }
    };

    const markAllAsRead = async () => {
        if (!user) return;
        
        const unreadNotifs = notifications.filter(n => !n.isRead);
        if (unreadNotifs.length === 0) return;

        const batch = writeBatch(db);
        unreadNotifs.forEach(notif => {
            const notifRef = doc(db, 'notifications', notif.id);
            batch.update(notifRef, { isRead: true });
        });
        
        try {
            await batch.commit();
        } catch (error) {
            logAndToastError(error, "markAllNotificationsRead", { title: 'Failed to update notifications' });
        }
    };

    const unreadCount = notifications.filter(n => !n.isRead).length;

    return (
        <Popover open={isPopoverOpen} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button variant="ghost" size="icon" className="relative">
                    <Bell className="h-5 w-5" />
                    {unreadCount > 0 && (
                        <span className="absolute -top-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-xs font-bold text-destructive-foreground">
                            {unreadCount}
                        </span>
                    )}
                    <span className="sr-only">Toggle notifications</span>
                </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0" align="end">
                <div className="p-2 border-b">
                    <h4 className="font-medium text-center text-sm">Notifications</h4>
                </div>
                <ScrollArea className="h-96">
                <div className="space-y-1 p-1">
                    {notifications.length > 0 ? (
                        notifications.map(notif => {
                            const Icon = typeIcons[notif.type] || Bell;
                            return (
                                <Link href={notif.link} key={notif.id} className="block rounded-md" onClick={() => setIsPopoverOpen(false)}>
                                    <div className={cn('p-2 flex items-start gap-3 hover:bg-accent rounded-md', !notif.isRead && 'bg-primary/10')}>
                                        <div className="flex-shrink-0 bg-background p-2 rounded-full mt-1 border">
                                            <Icon className="h-4 w-4 text-muted-foreground" />
                                        </div>
                                        <div>
                                            <p className="text-sm">
                                                <span className="font-semibold">{notif.senderName}</span> {notif.message}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {notif.createdAt
                                                    ? formatDistanceToNow(notif.createdAt.toDate(), { addSuffix: true })
                                                    : 'Just now'}
                                            </p>
                                        </div>
                                    </div>
                                </Link>
                            )
                        })
                    ) : (
                        <p className="text-sm text-muted-foreground text-center p-8">No new notifications.</p>
                    )}
                </div>
                </ScrollArea>
            </PopoverContent>
        </Popover>
    );
}
