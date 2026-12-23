'use client';

import { useEffect, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  deleteUserPasskey,
  getBiometricLockConfig,
  isWebPasskeySupported,
  listUserPasskeys,
  markBiometricSessionUnlocked,
  registerUserPasskey,
  setBiometricLockConfig,
  verifyBiometricUnlock,
  type BiometricLockConfig,
  type StoredPasskey,
} from '@/lib/biometrics';
import { auth } from '@/lib/firebase';
import {
  getNativeAppVersion,
  getNativeBiometricStatus,
  isNativeMobileApp,
  openExternalInSystemBrowser,
  startNativePasskeySetup,
  supportsNativePasskeySetup,
} from '@/lib/mobile-app';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';

export function BiometricSecurityCard() {
  const { user } = useUser();
  const { toast } = useToast();

  const [passkeys, setPasskeys] = useState<StoredPasskey[]>([]);
  const [isLoadingPasskeys, setIsLoadingPasskeys] = useState(true);
  const [isRegistering, setIsRegistering] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [webPasskeyReady, setWebPasskeyReady] = useState(false);
  const [isMobileApp, setIsMobileApp] = useState(false);
  const [nativeBioStatus, setNativeBioStatus] = useState<'available' | 'none' | 'unavailable' | null>(null);
  const [nativePasskeySetupReady, setNativePasskeySetupReady] = useState(false);
  const [nativeAppVersion, setNativeAppVersion] = useState<string | null>(null);

  const [lockConfig, setLockConfig] = useState<BiometricLockConfig>({
    enabled: false,
    timeoutSeconds: 60,
  });
  const [isTogglingLock, setIsTogglingLock] = useState(false);

  useEffect(() => {
    setIsMobileApp(isNativeMobileApp());
    setNativeBioStatus(getNativeBiometricStatus());
    setNativePasskeySetupReady(supportsNativePasskeySetup());
    setNativeAppVersion(getNativeAppVersion());
    isWebPasskeySupported().then(setWebPasskeyReady).catch(() => setWebPasskeyReady(false));
  }, []);

  useEffect(() => {
    if (!user?.uid) return;
    setLockConfig(getBiometricLockConfig(user.uid));
    const refreshPasskeys = () => {
      listUserPasskeys()
        .then(setPasskeys)
        .catch(() => setPasskeys([]))
        .finally(() => setIsLoadingPasskeys(false));
    };
    setIsLoadingPasskeys(true);
    refreshPasskeys();

    // Refresh automatically when returning from Chrome Custom Tab / Safari Passkey setup
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshPasskeys();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [user?.uid]);

  const handleStartMobilePasskeySetup = async () => {
    const current = auth.currentUser;
    if (!current) return;
    setIsRegistering(true);
    try {
      const idToken = await current.getIdToken(true);
      const res = await fetch('/api/auth/passkey/setup-handoff', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.customToken) {
        throw new Error(data.error || 'Could not start passkey setup.');
      }
      const launched = startNativePasskeySetup(data.customToken);
      if (!launched) {
        openExternalInSystemBrowser(
          `https://schmoopie.app/mobile-passkey-setup?token=${encodeURIComponent(data.customToken)}`
        );
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Open Passkey Setup',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setIsRegistering(false);
    }
  };

  const handleRegisterPasskey = async () => {
    setIsRegistering(true);
    try {
      const created = await registerUserPasskey();
      setPasskeys((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      toast({
        title: 'Biometric Sign-In Added!',
        description: `${created.deviceLabel} can now sign you into Schmoopie with 1 tap.`,
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.name === 'NotAllowedError') {
        toast({ title: 'Setup Cancelled', description: 'Biometric prompt was dismissed.' });
      } else if (
        err?.name === 'InvalidStateError' ||
        /previously registered|already registered/i.test(msg)
      ) {
        toast({
          title: 'This Device Already Has a Passkey',
          description:
            'Your passkey is already saved below—you can use 1-tap biometric sign-in right away.',
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Could Not Add Passkey',
          description: msg || 'Please try again.',
        });
      }
    } finally {
      setIsRegistering(false);
    }
  };

  const handleDeletePasskey = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteUserPasskey(id);
      const remaining = passkeys.filter((p) => p.id !== id);
      setPasskeys(remaining);

      // If on web and user removed their last passkey while web App Lock was on, turn App Lock off safely
      if (user?.uid && !isMobileApp && remaining.length === 0 && lockConfig.enabled) {
        const next: BiometricLockConfig = { ...lockConfig, enabled: false };
        setLockConfig(next);
        setBiometricLockConfig(user.uid, next);
      }

      toast({ title: 'Passkey Removed' });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Remove Passkey',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleAppLock = async (checked: boolean) => {
    if (!user?.uid || isTogglingLock) return;

    if (!checked) {
      const next: BiometricLockConfig = { ...lockConfig, enabled: false };
      setLockConfig(next);
      setBiometricLockConfig(user.uid, next);
      toast({
        title: 'Biometric App Lock Turned Off',
        description: 'Schmoopie will open directly without asking for Face ID / Fingerprint.',
      });
      return;
    }

    setIsTogglingLock(true);
    try {
      let registeredJustNow = false;

      // On web browsers without a passkey yet, register a passkey in 1 single biometric scan
      if (nativeBioStatus === null && passkeys.length === 0) {
        if (!webPasskeyReady) {
          toast({
            variant: 'destructive',
            title: 'Biometrics Not Available Here',
            description:
              isMobileApp
                ? 'Update to Schmoopie Android v1.2.7+ or iOS for native Face ID / Fingerprint App Lock.'
                : 'Your current browser does not expose a built-in biometric authenticator.',
          });
          return;
        }
        const created = await registerUserPasskey();
        setPasskeys([created]);
        registeredJustNow = true;
      }

      // Skip redundant second biometric prompt if registration just verified the user
      if (!registeredJustNow) {
        const result = await verifyBiometricUnlock('Enable Schmoopie Biometric App Lock');
        if (!result.success) {
          toast({
            variant: 'destructive',
            title: 'Could Not Enable App Lock',
            description: result.error || 'Biometric verification did not succeed.',
          });
          return;
        }
      }

      const next: BiometricLockConfig = { ...lockConfig, enabled: true };
      setLockConfig(next);
      setBiometricLockConfig(user.uid, next);
      markBiometricSessionUnlocked(user.uid);
      toast({
        title: registeredJustNow
          ? 'Passkey Saved & App Lock Enabled!'
          : 'Biometric App Lock Enabled',
        description: registeredJustNow
          ? 'Your passkey for this device is saved and Biometric App Lock is now active—no need to tap Add Passkey again.'
          : 'Schmoopie will now ask for Face ID / Fingerprint when reopened on this device.',
      });
    } catch (err: any) {
      if (err?.name !== 'NotAllowedError') {
        toast({
          variant: 'destructive',
          title: 'Could Not Enable App Lock',
          description: err?.message || 'Please try again.',
        });
      }
    } finally {
      setIsTogglingLock(false);
    }
  };

  const handleTimeoutChange = (value: string) => {
    if (!user?.uid) return;
    const secs = value === '0' ? 0 : value === '300' ? 300 : 60;
    const next: BiometricLockConfig = { ...lockConfig, timeoutSeconds: secs };
    setLockConfig(next);
    setBiometricLockConfig(user.uid, next);
    toast({
      title: 'Auto-Lock Timer Updated',
      description:
        secs === 0
          ? 'Schmoopie will lock immediately when leaving the app.'
          : `Schmoopie will lock after ${secs / 60} minute${secs === 60 ? '' : 's'} away.`,
    });
  };

  const canUseAppLock = nativeBioStatus === 'available' || webPasskeyReady;

  return (
    <Card className="schmoopie-glass rounded-2xl">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-headline text-xl">
          <Fingerprint className="h-5 w-5 text-primary" />
          Biometrics &amp; App Lock
        </CardTitle>
        <CardDescription>
          Sign in with 1 tap using Face ID, Touch ID, or Fingerprint (Passkeys), and optionally lock Schmoopie when reopened on this device.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Biometric App Lock Switch */}
        <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <Lock className="h-4 w-4 text-primary" />
                Biometric App Lock (This Device)
              </p>
              <p className="text-xs text-muted-foreground">
                Require Face ID, Touch ID, or Fingerprint when opening Schmoopie or returning from the background.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {lockConfig.enabled ? (
                  <Badge variant="secondary" className="rounded-full px-2.5 py-0.5 gap-1 text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    Protected on This Device
                  </Badge>
                ) : nativeBioStatus === 'available' ? (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-muted-foreground">
                    Native Biometrics Ready · Off
                  </Badge>
                ) : nativeBioStatus === 'none' ? (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-amber-500 border-amber-500/40">
                    Set up Fingerprint / Screen Lock in Phone Settings
                  </Badge>
                ) : nativeBioStatus === 'unavailable' ? (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-muted-foreground">
                    Biometrics Unavailable on This Device
                  </Badge>
                ) : isMobileApp ? (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-amber-500 border-amber-500/40">
                    {nativeAppVersion
                      ? `Build v${nativeAppVersion} · Update Needed`
                      : 'Installed App Is v1.2.5 or Older · Update in Play Store'}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="rounded-full px-2.5 py-0.5 text-xs text-muted-foreground">
                    Off
                  </Badge>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 pt-0.5">
              {isTogglingLock && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              <Switch
                aria-label="Toggle Biometric App Lock"
                checked={lockConfig.enabled}
                disabled={isTogglingLock || (!lockConfig.enabled && !canUseAppLock)}
                onCheckedChange={handleToggleAppLock}
              />
            </div>
          </div>

          {lockConfig.enabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/50">
              <span className="text-xs text-muted-foreground">Re-lock when returning from background:</span>
              <Select value={String(lockConfig.timeoutSeconds)} onValueChange={handleTimeoutChange}>
                <SelectTrigger className="h-8 w-44 text-xs rounded-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Immediately</SelectItem>
                  <SelectItem value="60">After 1 minute</SelectItem>
                  <SelectItem value="300">After 5 minutes</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Passkey Biometric Sign-In Section */}
        <div className="space-y-3 rounded-2xl border border-border/70 bg-muted/25 p-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div className="space-y-0.5 min-w-0">
              <p className="text-sm font-semibold flex items-center gap-1.5">
                <KeyRound className="h-4 w-4 text-primary" />
                Biometric Sign-In (Passkeys)
              </p>
              <p className="text-xs text-muted-foreground">
                Save a passkey to iCloud Keychain, Google Password Manager, or this device for 1-tap login on the sign-in screen.
              </p>
            </div>

            {webPasskeyReady ? (
              <Button
                type="button"
                size="sm"
                className="schmoopie-cta rounded-full shrink-0"
                onClick={handleRegisterPasskey}
                disabled={isRegistering}
              >
                {isRegistering ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                Add Passkey
              </Button>
            ) : isMobileApp && nativePasskeySetupReady ? (
              <Button
                type="button"
                size="sm"
                className="schmoopie-cta rounded-full shrink-0"
                onClick={handleStartMobilePasskeySetup}
                disabled={isRegistering}
              >
                {isRegistering ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                Add Passkey
              </Button>
            ) : isMobileApp ? (
              <Badge variant="outline" className="rounded-full px-3 py-1 text-xs text-muted-foreground shrink-0">
                Open schmoopie.app in Chrome / Safari or update app to v1.2.7+
              </Badge>
            ) : (
              <Badge variant="outline" className="rounded-full text-xs text-muted-foreground shrink-0">
                Unsupported Browser
              </Badge>
            )}
          </div>

          {isMobileApp && !nativePasskeySetupReady && (
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Tip: Open <strong>schmoopie.app</strong> directly in Chrome or Safari on your phone to save a passkey—or update Schmoopie to v1.2.7+ for 1-tap setup right here.
            </p>
          )}

          {isLoadingPasskeys ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Loading registered passkeys...
            </div>
          ) : passkeys.length === 0 ? (
            <p className="text-xs text-muted-foreground py-1">
              No biometric passkeys registered yet.
            </p>
          ) : (
            <div className="space-y-2 pt-1">
              {passkeys.map((pk) => (
                <div
                  key={pk.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/50 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate flex items-center gap-1.5">
                      <Fingerprint className="h-3.5 w-3.5 text-primary shrink-0" />
                      {pk.deviceLabel}
                      {pk.credentialBackedUp && (
                        <Badge variant="outline" className="rounded-full px-1.5 py-0 text-[10px]">
                          Synced
                        </Badge>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Added{' '}
                      {pk.createdAtMs
                        ? formatDistanceToNow(new Date(pk.createdAtMs), { addSuffix: true })
                        : 'recently'}
                      {pk.lastUsedAtMs
                        ? ` · Last used ${formatDistanceToNow(new Date(pk.lastUsedAtMs), {
                            addSuffix: true,
                          })}`
                        : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-destructive shrink-0"
                    onClick={() => handleDeletePasskey(pk.id)}
                    disabled={deletingId === pk.id}
                    title="Remove passkey"
                  >
                    {deletingId === pk.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
