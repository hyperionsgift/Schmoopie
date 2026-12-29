'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  enableBrowserNotifications,
  getBrowserNotificationPermission,
  saveFcmDeviceToken,
  sendTestSelfPushNotification,
  setNotificationsPreference,
  showBrowserNotification,
  syncBrowserPushToken,
  type BrowserNotifPermission,
} from '@/lib/notifications';
import { isNativeMobileApp } from '@/lib/mobile-app';
import {
  getStoredAnalyticsConsent,
  setStoredAnalyticsConsent,
  subscribeAnalyticsConsent,
  type AnalyticsConsentStatus,
} from '@/lib/consent';
import { CURRENT_LEGAL_EFFECTIVE_DATE } from '@/lib/releases';
import { WhatsNewModal } from '@/components/dashboard/whats-new-modal';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import {
  Bell,
  BellRing,
  CheckCircle2,
  Cookie,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';

export function NotificationsSettingsCard() {
  const { user } = useUser();
  const { toast } = useToast();
  const [permission, setPermission] = useState<BrowserNotifPermission>('default');
  const [isToggling, setIsToggling] = useState(false);
  const [optimisticEnabled, setOptimisticEnabled] = useState<boolean | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [pushReady, setPushReady] = useState<boolean | null>(null);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [consent, setConsent] = useState<AnalyticsConsentStatus>('unset');
  const [isTourOpen, setIsTourOpen] = useState(false);

  const userPrefEnabled = user?.preferences?.enableNotifications !== false;
  const computedNotificationsOn =
    permission === 'granted'
      ? userPrefEnabled
      : permission === 'unsupported'
        ? user?.preferences?.enableNotifications === true
        : false;
  const isNotificationsOn = optimisticEnabled !== null ? optimisticEnabled : computedNotificationsOn;

  useEffect(() => {
    setOptimisticEnabled(null);
  }, [user?.preferences?.enableNotifications, permission]);

  useEffect(() => {
    const currentPerm = getBrowserNotificationPermission();
    setPermission(currentPerm);
    setConsent(getStoredAnalyticsConsent());

    if (currentPerm === 'granted' && user?.uid && userPrefEnabled) {
      syncBrowserPushToken(user.uid).then((res) => {
        setPushReady(Boolean(res.fcmToken));
        if (res.error) setPushNote(res.error);
      });
    }

    const onNativePush = (
      ev: CustomEvent<{ permission?: string; token?: string; error?: string }>
    ) => {
      const nextPerm = getBrowserNotificationPermission();
      setPermission(nextPerm);
      const tok = typeof ev.detail?.token === 'string' && ev.detail.token.length > 10 ? ev.detail.token : null;
      if (tok) {
        setPushReady(true);
        setPushNote(null);
        if (user?.uid) {
          saveFcmDeviceToken(user.uid, tok).catch(() => {});
        }
      } else if (ev.detail?.error) {
        setPushNote(ev.detail.error);
      }
    };

    window.addEventListener('schmoopie:native-push-token', onNativePush as EventListener);
    const unsubConsent = subscribeAnalyticsConsent(setConsent);
    return () => {
      window.removeEventListener('schmoopie:native-push-token', onNativePush as EventListener);
      unsubConsent();
    };
  }, [user?.uid, userPrefEnabled]);

  const handleToggleNotifications = async (checked: boolean) => {
    if (!user?.uid || isToggling) return;
    setIsToggling(true);
    setPushNote(null);

    try {
      if (!checked) {
        setOptimisticEnabled(false);
        await setNotificationsPreference(user.uid, false);
        toast({
          title: 'Notifications Turned Off',
          description: 'Push and live browser alerts are paused until you switch them back on.',
        });
        return;
      }

      // Turning notifications ON
      if (permission === 'unsupported') {
        setOptimisticEnabled(true);
        await setNotificationsPreference(user.uid, true);
        toast({
          title: 'In-App Alerts Enabled',
          description:
            'In-app alerts are on. For background push on iPhone Safari, add Schmoopie to your Home Screen or use the mobile app.',
        });
        return;
      }

      if (permission === 'granted') {
        setOptimisticEnabled(true);
        await setNotificationsPreference(user.uid, true);
        const synced = await syncBrowserPushToken(user.uid);
        setPushReady(Boolean(synced.fcmToken));
        if (synced.error) setPushNote(synced.error);
        toast({
          title: 'Notifications Turned On',
          description: synced.fcmToken
            ? 'Background push and live alerts are active on this device.'
            : 'Live alerts are active on this device.',
        });
        return;
      }

      const result = await enableBrowserNotifications(user.uid);
      setPermission(result.permission);
      setPushReady(Boolean(result.fcmToken));
      if (result.error) setPushNote(result.error);

      if (result.permission === 'granted') {
        setOptimisticEnabled(true);
        toast({
          title: 'Notifications Turned On!',
          description: result.fcmToken
            ? 'Background push + live alerts are active on this device.'
            : 'Live browser alerts are enabled on this device.',
        });
        await showBrowserNotification({
          title: 'Schmoopie Notifications Active',
          body: 'You are all set to get instant alerts from your partner.',
          href: '/dashboard',
        });
      } else if (result.permission === 'denied') {
        setOptimisticEnabled(false);
        toast({
          variant: 'destructive',
          title: 'Notifications Blocked',
          description: 'Allow notifications for schmoopie.app in your browser or OS settings, then flip the switch on.',
        });
      } else {
        setOptimisticEnabled(false);
      }
    } catch {
      setOptimisticEnabled(null);
      toast({
        variant: 'destructive',
        title: 'Could Not Update Notifications',
        description: 'Please try toggling the switch again.',
      });
    } finally {
      setIsToggling(false);
    }
  };

  const handleResyncPush = async () => {
    if (!user?.uid || isToggling) return;
    setIsToggling(true);
    setPushNote(null);
    try {
      const result = await enableBrowserNotifications(user.uid);
      setPermission(result.permission);
      setPushReady(Boolean(result.fcmToken));
      if (result.error) setPushNote(result.error);
      toast({
        title: result.fcmToken ? 'Push Token Synced' : 'Sync Checked',
        description: result.fcmToken
          ? 'Background push notifications are synced on this device.'
          : result.error || 'Live alerts remain active.',
      });
    } finally {
      setIsToggling(false);
    }
  };

  const handleTest = async () => {
    if (!user?.uid) return;
    setIsTesting(true);
    setPushNote(null);
    try {
      // 1. Ensure FCM push token is synced on this browser
      const synced = await syncBrowserPushToken(user.uid);
      setPushReady(Boolean(synced.fcmToken));

      // 2. Fire a real end-to-end server FCM push to this device
      const pushRes = await sendTestSelfPushNotification();

      // 3. Also trigger an immediate local Service Worker / OS notification if FCM didn't send
      if (pushRes.sent === 0) {
        await showBrowserNotification({
          title: 'Schmoopie Test Alert 💜',
          body: 'Local browser notifications are active! Check OS Focus / Do Not Disturb if no banner appeared.',
          href: '/dashboard/settings',
        });
      }

      if (pushRes.sent > 0) {
        toast({
          title: isNativeMobileApp()
            ? `Push Notification Sent (${pushRes.sent} device${pushRes.sent === 1 ? '' : 's'})`
            : `Web Push Delivered (${pushRes.sent} device${pushRes.sent === 1 ? '' : 's'})`,
          description: isNativeMobileApp()
            ? 'If you did not see a banner, check your device Notification settings or Focus / Do Not Disturb.'
            : 'If you did not see a system banner, check your system notification settings or Focus / Do Not Disturb.',
        });
      } else {
        const reasonText =
          pushRes.error ||
          synced.error ||
          (isNativeMobileApp()
            ? 'Make sure Notifications are enabled for Schmoopie in device Settings.'
            : 'Local alert sent. Background push requires a supported browser with notifications enabled.');
        setPushNote(reasonText);
        toast({
          title: 'Test Alert Sent',
          description: reasonText,
        });
      }
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" />
            Notifications, Privacy &amp; Tour
          </CardTitle>
          <CardDescription>
            {isNativeMobileApp()
              ? 'Manage push alerts, legal policies, and the What\'s New feature tour.'
              : 'Manage browser alerts, analytics cookie preferences, legal policies, and the What\'s New feature tour.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Browser & Push Notifications */}
          <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <p className="text-sm font-semibold">
                  {isNativeMobileApp() ? 'Push Notifications' : 'Push & Browser Notifications'}
                </p>
                <p className="text-xs text-muted-foreground">
                  Get instant alerts for partner messages, calendar plans, and shared moments.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isNotificationsOn ? (
                    <>
                      <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 gap-1 text-xs">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        {permission === 'unsupported' ? 'In-App Alerts On' : 'On'}
                      </Badge>
                      {permission === 'granted' && pushReady === true && (
                        <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-[11px] text-emerald-500 border-emerald-500/30">
                          {isNativeMobileApp() ? 'Native Push Synced' : 'Background Push Synced'}
                        </Badge>
                      )}
                    </>
                  ) : permission === 'denied' ? (
                    <Badge variant="destructive" className="rounded-full px-2.5 py-0.5 text-xs">
                      {isNativeMobileApp() ? 'Blocked in Device Settings' : 'Blocked in Browser Settings'}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-muted-foreground">
                      Off
                    </Badge>
                  )}
                </div>
                {pushNote && (
                  <p className="text-[11px] text-muted-foreground pt-0.5">{pushNote}</p>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0 pt-0.5">
                {isToggling && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                <Switch
                  aria-label="Toggle push and browser notifications"
                  checked={isNotificationsOn}
                  disabled={isToggling}
                  onCheckedChange={handleToggleNotifications}
                />
              </div>
            </div>

            {isNotificationsOn && permission === 'granted' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full h-8 text-xs"
                  onClick={handleTest}
                  disabled={isTesting}
                >
                  {isTesting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                  ) : (
                    <BellRing className="h-3.5 w-3.5 mr-1.5 text-primary" />
                  )}
                  {isTesting ? 'Sending...' : 'Test Push Alert'}
                </Button>
                {pushReady === false && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="rounded-full h-8 text-xs"
                    onClick={handleResyncPush}
                    disabled={isToggling}
                  >
                    <RefreshCw className="h-3.5 w-3.5 mr-1" />
                    Re-sync
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Analytics Cookie Preference (web only; disabled in native mobile apps) */}
          {!isNativeMobileApp() && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <Cookie className="h-4 w-4 text-primary" />
                Privacy-Safe Analytics (GA4)
              </p>
              <p className="text-xs text-muted-foreground">
                Helps improve Schmoopie without ever tracking private messages or personal details.
              </p>
            </div>
            <Switch
              checked={consent === 'granted'}
              onCheckedChange={(checked) => {
                setStoredAnalyticsConsent(checked ? 'granted' : 'denied');
                toast({
                  title: checked ? 'Analytics Enabled' : 'Essential Cookies Only',
                  description: checked
                    ? 'Thank you for helping improve Schmoopie.'
                    : 'Optional Google Analytics tracking is paused on this device.',
                });
              }}
            />
          </div>
          )}

          {/* Tour + Legal Policy Links */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <Link href="/privacy" className="hover:text-primary inline-flex items-center gap-1">
                Privacy Policy
                <ExternalLink className="h-3 w-3" />
              </Link>
              <span>·</span>
              <Link href="/terms" className="hover:text-primary inline-flex items-center gap-1">
                Terms of Service
                <ExternalLink className="h-3 w-3" />
              </Link>
              <span>·</span>
              <Link href="/support" className="hover:text-primary inline-flex items-center gap-1">
                Support
              </Link>
              {user?.legalAcceptedVersion && (
                <span className="text-[11px] opacity-80">
                  (Accepted {CURRENT_LEGAL_EFFECTIVE_DATE})
                </span>
              )}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full text-xs"
              onClick={() => setIsTourOpen(true)}
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Replay What&apos;s New Tour
            </Button>
          </div>
        </CardContent>
      </Card>

      <WhatsNewModal forceOpen={isTourOpen} onForceClose={() => setIsTourOpen(false)} />
    </>
  );
}
