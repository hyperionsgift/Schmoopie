'use client';

import { useEffect, useState } from 'react';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  enableBrowserNotifications,
  getBrowserNotificationPermission,
  showBrowserNotification,
  type BrowserNotifPermission,
} from '@/lib/notifications';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Bell, BellRing, CheckCircle2, Loader2 } from 'lucide-react';

export function NotificationsSettingsCard() {
  const { user } = useUser();
  const { toast } = useToast();
  const [permission, setPermission] = useState<BrowserNotifPermission>('default');
  const [isEnabling, setIsEnabling] = useState(false);

  useEffect(() => {
    setPermission(getBrowserNotificationPermission());
  }, []);

  const handleEnable = async () => {
    if (!user?.uid) return;
    setIsEnabling(true);
    try {
      const result = await enableBrowserNotifications(user.uid);
      setPermission(result.permission);
      if (result.permission === 'granted') {
        toast({
          title: 'Notifications Enabled!',
          description: 'You will get alerts for partner messages, calendar invites, and new moments.',
        });
        showBrowserNotification({
          title: 'Schmoopie Notifications Active',
          body: 'You are all set to get instant alerts from your partner.',
          href: '/dashboard',
        });
      } else if (result.permission === 'denied') {
        toast({
          variant: 'destructive',
          title: 'Notifications Blocked',
          description: 'Allow notifications for schmoopie.app in your browser or phone settings.',
        });
      }
    } finally {
      setIsEnabling(false);
    }
  };

  const handleTest = () => {
    showBrowserNotification({
      title: 'Schmoopie Test Alert 💜',
      body: 'Browser notifications are working cleanly!',
      href: '/dashboard',
    });
    toast({ title: 'Test notification triggered' });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-primary" />
          Browser &amp; Push Notifications
        </CardTitle>
        <CardDescription>
          Get instant alerts when your partner sends a chat message, proposes a date, or shares a moment.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          {permission === 'granted' ? (
            <Badge variant="secondary" className="rounded-full px-3 py-1 gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Enabled on This Device
            </Badge>
          ) : permission === 'denied' ? (
            <Badge variant="destructive" className="rounded-full px-3 py-1">
              Blocked in Browser Settings
            </Badge>
          ) : permission === 'unsupported' ? (
            <Badge variant="outline" className="rounded-full px-3 py-1 text-muted-foreground">
              Not Supported in This Browser
            </Badge>
          ) : (
            <Badge variant="outline" className="rounded-full px-3 py-1">
              Off on This Device
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {permission === 'granted' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={handleTest}
            >
              <BellRing className="h-4 w-4 mr-1.5 text-primary" />
              Send Test Alert
            </Button>
          ) : permission !== 'unsupported' ? (
            <Button
              type="button"
              size="sm"
              className="schmoopie-cta rounded-full"
              onClick={handleEnable}
              disabled={isEnabling}
            >
              {isEnabling ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <BellRing className="h-4 w-4 mr-1.5" />
              )}
              Enable Notifications
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
