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
  const [isEnabling, setIsEnabling] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [pushReady, setPushReady] = useState<boolean | null>(null);
  const [pushNote, setPushNote] = useState<string | null>(null);
  const [consent, setConsent] = useState<AnalyticsConsentStatus>('unset');
  const [isTourOpen, setIsTourOpen] = useState(false);

  useEffect(() => {
    const currentPerm = getBrowserNotificationPermission();
    setPermission(currentPerm);
    setConsent(getStoredAnalyticsConsent());

    if (currentPerm === 'granted' && user?.uid) {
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
  }, [user?.uid]);

  const handleEnable = async () => {
    if (!user?.uid) return;
    setIsEnabling(true);
    setPushNote(null);
    try {
      const result = await enableBrowserNotifications(user.uid);
      setPermission(result.permission);
      setPushReady(Boolean(result.fcmToken));
      if (result.error) setPushNote(result.error);

      if (result.permission === 'granted') {
        toast({
          title: 'Notifications Enabled!',
          description: result.fcmToken
            ? 'Background Web Push + live browser alerts are active on this device.'
            : 'Live browser alerts are enabled on this device.',
        });
        await showBrowserNotification({
          title: 'Schmoopie Notifications Active',
          body: 'You are all set to get instant alerts from your partner.',
          href: '/dashboard',
        });
      } else if (result.permission === 'denied') {
        toast({
          variant: 'destructive',
          title: 'Notifications Blocked',
          description: 'Allow notifications for schmoopie.app in your browser or OS settings.',
        });
      }
    } finally {
      setIsEnabling(false);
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
          href: '/dashboard/account',
        });
      }

      if (pushRes.sent > 0) {
        toast({
          title: `Web Push Delivered (${pushRes.sent} device${pushRes.sent === 1 ? '' : 's'})`,
          description:
            'If you did not see a system banner, check macOS/Windows System Notifications for your browser or Focus / Do Not Disturb.',
        });
      } else {
        const reasonText =
          pushRes.error ||
          synced.error ||
          'Local alert sent. Background push requires a supported browser (Chrome, Edge, Firefox, or installed Safari PWA).';
        setPushNote(reasonText);
        toast({
          title: 'Local Test Alert Sent',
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
            Manage browser alerts, analytics cookie preferences, legal policies, and the What&apos;s New feature tour.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Browser & Push Notifications */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5">
            <div className="space-y-1">
              <p className="text-sm font-semibold">Browser &amp; Push Notifications</p>
              <div className="flex flex-wrap items-center gap-2">
                {permission === 'granted' ? (
                  <>
                    <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 gap-1 text-xs">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      Enabled on This Device
                    </Badge>
                    {pushReady === true && (
                      <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-[11px] text-emerald-500 border-emerald-500/30">
                        {isNativeMobileApp() ? 'Native Push Synced' : 'Background Push Synced'}
                      </Badge>
                    )}
                  </>
                ) : permission === 'denied' ? (
                  <Badge variant="destructive" className="rounded-full px-2.5 py-0.5 text-xs">
                    Blocked in Browser Settings
                  </Badge>
                ) : permission === 'unsupported' ? (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-muted-foreground">
                    Not Supported Here
                  </Badge>
                ) : (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs">
                    Off on This Device
                  </Badge>
                )}
              </div>
              {pushNote && (
                <p className="text-[11px] text-muted-foreground pt-0.5">{pushNote}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {permission === 'granted' ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={handleTest}
                  disabled={isTesting}
                >
                  {isTesting ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <BellRing className="h-4 w-4 mr-1.5 text-primary" />
                  )}
                  {isTesting ? 'Sending...' : 'Test Push Alert'}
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
              {permission === 'granted' && pushReady === false && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full text-xs"
                  onClick={handleEnable}
                  disabled={isEnabling}
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  Re-sync
                </Button>
              )}
            </div>
          </div>

          {/* Analytics Cookie Preference */}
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
