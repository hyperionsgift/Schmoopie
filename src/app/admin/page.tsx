'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { formatPhoneNumber } from '@/lib/phone';
import { startNativeGoogleSignIn } from '@/lib/mobile-app';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { useToast } from '@/hooks/use-toast';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BarChart3,
  Bug,
  CheckCircle2,
  DollarSign,
  Heart,
  HeartOff,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Phone,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { format, formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import { CURRENT_LEGAL_EFFECTIVE_DATE, CURRENT_LEGAL_VERSION } from '@/lib/releases';
import { Textarea } from '@/components/ui/textarea';
import {
  AdminAnalyticsTab,
  type AdminAnalyticsPayload,
} from '@/components/admin/admin-analytics-tab';
import {
  AdminCostsTab,
  type AdminCostsPayload,
  type FixedOverheadItem,
} from '@/components/admin/admin-costs-tab';

const SUPER_ADMIN_EMAIL = 'hyperions.gift@gmail.com';

interface AdminErrorLog {
  id: string;
  timestamp: string | null;
  context: string;
  errorMessage: string;
  pageUrl: string;
  userName: string;
  userEmail: string;
}

interface AdminUserRecord {
  uid: string;
  name: string | null;
  email: string | null;
  authEmail: string | null;
  emailVerified: boolean;
  phoneNumber: string | null;
  authPhoneNumber: string | null;
  profilePictureUrl: string | null;
  providers: string[];
  disabled: boolean;
  coupleId: string | null;
  partnerUid: string | null;
  partnerName: string | null;
  onboardingCompleted: boolean;
  legalAcceptedVersion?: string | null;
  createdAt: string | null;
  lastSignInAt: string | null;
}

type FilterKey = 'all' | 'paired' | 'unpaired' | 'phone_only' | 'unverified' | 'disabled';

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" className="h-5 w-5">
    <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"></path>
    <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"></path>
    <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"></path>
    <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571l6.19,5.238C42.022,35.462,44,30.038,44,24C44,22.659,43.862,21.35,43.611,20.083z"></path>
  </svg>
);

function AdminPanelContent() {
  const { toast } = useToast();
  const searchParams = useSearchParams();

  const [authChecking, setAuthChecking] = useState(true);
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [signInProvider, setSignInProvider] = useState<string | null>(null);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);

  const [activeTab, setActiveTab] = useState<'users' | 'analytics' | 'costs' | 'errors' | 'policy'>(
    searchParams.get('tab') === 'errors'
      ? 'errors'
      : searchParams.get('tab') === 'policy'
        ? 'policy'
        : searchParams.get('tab') === 'analytics'
          ? 'analytics'
          : searchParams.get('tab') === 'costs'
            ? 'costs'
            : 'users'
  );
  const [analyticsData, setAnalyticsData] = useState<AdminAnalyticsPayload | null>(null);
  const [isLoadingAnalytics, setIsLoadingAnalytics] = useState(false);
  const [costsData, setCostsData] = useState<AdminCostsPayload | null>(null);
  const [isLoadingCosts, setIsLoadingCosts] = useState(false);
  const [isSavingOverhead, setIsSavingOverhead] = useState(false);
  const [isPurgingVaults, setIsPurgingVaults] = useState(false);
  const [policySummary, setPolicySummary] = useState(
    `We updated Schmoopie's Privacy Policy and Terms of Service (effective ${CURRENT_LEGAL_EFFECTIVE_DATE}). Please review them on your next visit.`
  );
  const [isSendingPolicyNotice, setIsSendingPolicyNotice] = useState(false);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [errorLogs, setErrorLogs] = useState<AdminErrorLog[]>([]);
  const [errorLogCount, setErrorLogCount] = useState(0);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isLoadingErrors, setIsLoadingErrors] = useState(false);
  const [isClearingErrors, setIsClearingErrors] = useState(false);
  const [confirmClearErrorsOpen, setConfirmClearErrorsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterKey>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);

  // Edit User modal
  const [editingUser, setEditingUser] = useState<AdminUserRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editVerified, setEditVerified] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Merge Account modal
  const [mergingSource, setMergingSource] = useState<AdminUserRecord | null>(null);
  const [mergeTargetUid, setMergeTargetUid] = useState('');
  const [isMerging, setIsMerging] = useState(false);

  // Pair Users modal
  const [pairingUser, setPairingUser] = useState<AdminUserRecord | null>(null);
  const [pairPartnerUid, setPairPartnerUid] = useState('');
  const [isPairing, setIsPairing] = useState(false);

  // Delete User confirm
  const [deletingUser, setDeletingUser] = useState<AdminUserRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const hasGoogleLinked = Boolean(
    fbUser?.providerData?.some((p) => p.providerId === 'google.com')
  );
  const isGoogleSession =
    signInProvider === 'google.com' ||
    (signInProvider === 'custom' && hasGoogleLinked);

  const isAuthorizedAdmin = Boolean(
    fbUser &&
      fbUser.email?.toLowerCase() === SUPER_ADMIN_EMAIL &&
      fbUser.emailVerified &&
      isGoogleSession
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (u) => {
      setFbUser(u);
      if (u) {
        try {
          const tokenResult = await u.getIdTokenResult();
          setSignInProvider(tokenResult.signInProvider || null);
        } catch {
          setSignInProvider(null);
        }
      } else {
        setSignInProvider(null);
      }
      setAuthChecking(false);
    });
    return () => unsub();
  }, []);

  const adminFetch = useCallback(async (url: string, init?: RequestInit) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Not signed in');
    const token = await current.getIdToken(true);
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init?.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }, []);

  const fetchUsers = useCallback(async () => {
    setIsLoadingUsers(true);
    try {
      const data = await adminFetch('/api/admin/users');
      setUsers(data.users || []);
      setErrorLogCount(data.errorLogCount || 0);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Load Users',
        description: err?.message || 'Admin request failed.',
      });
    } finally {
      setIsLoadingUsers(false);
    }
  }, [adminFetch, toast]);

  const fetchErrorLogs = useCallback(async () => {
    setIsLoadingErrors(true);
    try {
      const data = await adminFetch('/api/admin/error-logs');
      const list = (data.logs || []) as AdminErrorLog[];
      setErrorLogs(list);
      setErrorLogCount(list.length);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Load Error Logs',
        description: err?.message || 'Admin request failed.',
      });
    } finally {
      setIsLoadingErrors(false);
    }
  }, [adminFetch, toast]);

  const fetchAnalytics = useCallback(async () => {
    setIsLoadingAnalytics(true);
    try {
      const data = await adminFetch('/api/admin/analytics');
      setAnalyticsData(data as AdminAnalyticsPayload);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Load Analytics',
        description: err?.message || 'Admin request failed.',
      });
    } finally {
      setIsLoadingAnalytics(false);
    }
  }, [adminFetch, toast]);

  const fetchCosts = useCallback(async () => {
    setIsLoadingCosts(true);
    try {
      const data = await adminFetch('/api/admin/costs');
      setCostsData(data as AdminCostsPayload);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Load Costs',
        description: err?.message || 'Admin request failed.',
      });
    } finally {
      setIsLoadingCosts(false);
    }
  }, [adminFetch, toast]);

  const handleSaveFixedOverhead = async (items: FixedOverheadItem[]) => {
    setIsSavingOverhead(true);
    try {
      await adminFetch('/api/admin/costs', {
        method: 'POST',
        body: JSON.stringify({ fixedOverhead: items }),
      });
      toast({ title: 'Overhead Settings Saved' });
      await fetchCosts();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Save Failed',
        description: err?.message || 'Could not save overhead items.',
      });
    } finally {
      setIsSavingOverhead(false);
    }
  };

  useEffect(() => {
    if (isAuthorizedAdmin) {
      fetchUsers();
      fetchErrorLogs();
      fetchAnalytics();
      fetchCosts();
    }
  }, [isAuthorizedAdmin, fetchUsers, fetchErrorLogs, fetchAnalytics, fetchCosts]);

  const handlePurgeExpiredVaults = async () => {
    setIsPurgingVaults(true);
    try {
      const res = await adminFetch('/api/admin/analytics', {
        method: 'POST',
        body: JSON.stringify({ action: 'purge_expired_vaults' }),
      });
      toast({
        title: 'Expired Vault Purge Complete',
        description: `Purged ${res.vaultsPurged || 0} expired vault(s) and deleted ${res.filesDeleted || 0} archived file(s).`,
      });
      await fetchAnalytics();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Purge Failed', description: err?.message });
    } finally {
      setIsPurgingVaults(false);
    }
  };

  const handleResolveReport = async (reportId: string) => {
    try {
      await adminFetch('/api/admin/analytics', {
        method: 'POST',
        body: JSON.stringify({ action: 'resolve_report', reportId }),
      });
      toast({ title: 'Safety report marked resolved' });
      await fetchAnalytics();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action Failed', description: err?.message });
    }
  };

  const handleDeleteErrorLog = async (logId: string) => {
    try {
      await adminFetch(`/api/admin/error-logs?id=${encodeURIComponent(logId)}`, {
        method: 'DELETE',
      });
      setErrorLogs((prev) => prev.filter((l) => l.id !== logId));
      setErrorLogCount((prev) => Math.max(0, prev - 1));
      toast({ title: 'Error log deleted' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err?.message });
    }
  };

  const handleBroadcastPolicyNotice = async () => {
    setIsSendingPolicyNotice(true);
    try {
      const res = await adminFetch('/api/admin/policy-notify', {
        method: 'POST',
        body: JSON.stringify({ summary: policySummary }),
      });
      toast({
        title: 'Policy Update Notice Sent!',
        description: res.emailProviderConfigured
          ? `Notified ${res.inAppNotified} user(s) in-app, ${res.pushSent} push, and ${res.emailsSent} email(s).`
          : `Sent in-app & push alerts to ${res.inAppNotified} user(s). Use the Gmail BCC button below to email all ${res.recipientEmails?.length || 0} address(es).`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Notice Failed', description: err?.message });
    } finally {
      setIsSendingPolicyNotice(false);
    }
  };

  const handleClearAllErrorLogs = async () => {
    setIsClearingErrors(true);
    try {
      await adminFetch('/api/admin/error-logs?all=true', { method: 'DELETE' });
      setErrorLogs([]);
      setErrorLogCount(0);
      setConfirmClearErrorsOpen(false);
      toast({ title: 'All error logs cleared' });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Clear Failed', description: err?.message });
    } finally {
      setIsClearingErrors(false);
    }
  };

  const handleAdminGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    try {
      // On native Android/iOS mobile apps, use the system browser handoff instead of signInWithPopup
      if (startNativeGoogleSignIn()) {
        return;
      }

      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({
        prompt: 'select_account',
        login_hint: SUPER_ADMIN_EMAIL,
      });
      const result = await signInWithPopup(auth, provider);
      const tokenResult = await result.user.getIdTokenResult(true);
      setSignInProvider(tokenResult.signInProvider || null);
      if (result.user.email?.toLowerCase() !== SUPER_ADMIN_EMAIL) {
        toast({
          variant: 'destructive',
          title: 'Access Denied',
          description: `Signed in as ${result.user.email}, but Admin access is locked to ${SUPER_ADMIN_EMAIL}.`,
        });
      }
    } catch (err: any) {
      if (err?.code !== 'auth/popup-closed-by-user') {
        toast({
          variant: 'destructive',
          title: 'Google Sign-In Failed',
          description: err?.message || 'Please try again.',
        });
      }
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  const handleToggleDisable = async (u: AdminUserRecord) => {
    setBusyUid(u.uid);
    try {
      await adminFetch(`/api/admin/users/${u.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ disabled: !u.disabled }),
      });
      toast({
        title: u.disabled ? 'Account Re-enabled' : 'Account Disabled',
        description: `${u.name || u.email || u.phoneNumber} has been ${u.disabled ? 're-enabled' : 'disabled'}.`,
      });
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Update Failed', description: err?.message });
    } finally {
      setBusyUid(null);
    }
  };

  const handleRevokeSessions = async (u: AdminUserRecord) => {
    setBusyUid(u.uid);
    try {
      await adminFetch(`/api/admin/users/${u.uid}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'revoke_sessions' }),
      });
      toast({
        title: 'Sessions Revoked',
        description: `Signed out active sessions for ${u.name || u.email || u.phoneNumber}.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action Failed', description: err?.message });
    } finally {
      setBusyUid(null);
    }
  };

  const handleUnpair = async (u: AdminUserRecord) => {
    setBusyUid(u.uid);
    try {
      await adminFetch('/api/admin/pair', {
        method: 'POST',
        body: JSON.stringify({ action: 'unpair', uid: u.uid }),
      });
      toast({
        title: 'Couple Unpaired',
        description: `${u.name || u.email || u.uid} has been unpaired.`,
      });
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Unpair Failed', description: err?.message });
    } finally {
      setBusyUid(null);
    }
  };

  const openEditModal = (u: AdminUserRecord) => {
    setEditingUser(u);
    setEditName(u.name || '');
    setEditEmail(u.email || '');
    setEditPhone(u.phoneNumber ? formatPhoneNumber(u.phoneNumber) : '');
    setEditVerified(u.emailVerified);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setIsSavingEdit(true);
    try {
      const payload: Record<string, unknown> = {
        name: editName,
        emailVerified: editVerified,
      };
      if (editEmail.trim() && editEmail.trim().toLowerCase() !== (editingUser.authEmail || '').toLowerCase()) {
        payload.email = editEmail.trim();
      }
      const currentFormatted = editingUser.phoneNumber ? formatPhoneNumber(editingUser.phoneNumber) : '';
      if (editPhone.trim() !== currentFormatted) {
        payload.phoneNumber = editPhone.trim();
      }

      await adminFetch(`/api/admin/users/${editingUser.uid}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      toast({ title: 'User Updated', description: 'Profile changes saved.' });
      setEditingUser(null);
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save Failed', description: err?.message });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleMergeSubmit = async () => {
    if (!mergingSource || !mergeTargetUid) return;
    setIsMerging(true);
    try {
      const res = await adminFetch('/api/admin/merge', {
        method: 'POST',
        body: JSON.stringify({
          sourceUid: mergingSource.uid,
          targetUid: mergeTargetUid,
        }),
      });
      toast({
        title: 'Accounts Merged!',
        description: `Attached ${formatPhoneNumber(res.phoneNumber)} and migrated ${res.mergedDocsCount || 0} record(s).`,
      });
      setMergingSource(null);
      setMergeTargetUid('');
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Merge Failed', description: err?.message });
    } finally {
      setIsMerging(false);
    }
  };

  const handlePairSubmit = async () => {
    if (!pairingUser || !pairPartnerUid) return;
    setIsPairing(true);
    try {
      await adminFetch('/api/admin/pair', {
        method: 'POST',
        body: JSON.stringify({
          action: 'pair',
          uidA: pairingUser.uid,
          uidB: pairPartnerUid,
        }),
      });
      toast({ title: 'Couple Paired!', description: 'Both users are now linked as partners.' });
      setPairingUser(null);
      setPairPartnerUid('');
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Pairing Failed', description: err?.message });
    } finally {
      setIsPairing(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deletingUser) return;
    setIsDeleting(true);
    try {
      await adminFetch(`/api/admin/users/${deletingUser.uid}`, {
        method: 'DELETE',
      });
      toast({
        title: 'User Deleted',
        description: `${deletingUser.name || deletingUser.email || deletingUser.phoneNumber} has been removed.`,
      });
      setDeletingUser(null);
      await fetchUsers();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Delete Failed', description: err?.message });
    } finally {
      setIsDeleting(false);
    }
  };

  const stats = useMemo(() => {
    const pairedUsers = users.filter((u) => Boolean(u.partnerUid)).length;
    const phoneOnly = users.filter(
      (u) => u.providers.includes('phone') && !u.providers.includes('google.com') && !u.providers.includes('password')
    ).length;
    const unverified = users.filter(
      (u) => u.providers.includes('password') && !u.emailVerified
    ).length;
    const disabled = users.filter((u) => u.disabled).length;
    return {
      total: users.length,
      couples: Math.floor(pairedUsers / 2),
      phoneOnly,
      unverified,
      disabled,
    };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u) => {
      if (activeFilter === 'paired' && !u.partnerUid) return false;
      if (activeFilter === 'unpaired' && u.partnerUid) return false;
      if (
        activeFilter === 'phone_only' &&
        !(u.providers.includes('phone') && !u.providers.includes('google.com') && !u.providers.includes('password'))
      ) {
        return false;
      }
      if (activeFilter === 'unverified' && !(u.providers.includes('password') && !u.emailVerified)) {
        return false;
      }
      if (activeFilter === 'disabled' && !u.disabled) return false;

      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phoneNumber || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, activeFilter]);

  if (authChecking) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!isAuthorizedAdmin) {
    const isWrongAccount = Boolean(fbUser);
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background p-4">
        <Card className="schmoopie-glass w-full max-w-md rounded-3xl shadow-2xl border-primary/25">
          <CardHeader className="text-center space-y-3 pb-2">
            <div className="mx-auto flex items-center justify-center">
              <SchmoopieLogo className="h-12 w-12 shadow-md" />
            </div>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              {isWrongAccount ? (
                <ShieldAlert className="h-6 w-6 text-destructive" />
              ) : (
                <Shield className="h-6 w-6" />
              )}
            </div>
            <CardTitle className="font-headline text-2xl">Schmoopie Admin</CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              {isWrongAccount ? (
                <>
                  Currently signed in as{' '}
                  <strong>{fbUser?.email || fbUser?.phoneNumber || 'another account'}</strong>
                  {signInProvider ? ` (${signInProvider})` : ''}. Admin access is strictly locked to{' '}
                  <strong>Google Sign-In</strong> for <strong>{SUPER_ADMIN_EMAIL}</strong>.
                </>
              ) : (
                <>
                  Sign in with <strong>Google</strong> using <strong>{SUPER_ADMIN_EMAIL}</strong> to manage Schmoopie users.
                </>
              )}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3 pt-4">
            <Button
              type="button"
              onClick={handleAdminGoogleSignIn}
              disabled={isGoogleSigningIn}
              className="schmoopie-cta w-full h-11 rounded-full font-semibold"
            >
              {isGoogleSigningIn ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <GoogleIcon />
              )}
              <span>Sign in with Google as Admin</span>
            </Button>

            {isWrongAccount && (
              <Button
                type="button"
                variant="outline"
                className="w-full rounded-full"
                onClick={() => signOut(auth)}
              >
                <LogOut className="h-4 w-4 mr-1.5" />
                Sign Out Current Session
              </Button>
            )}

            <Button asChild variant="ghost" size="sm" className="w-full text-muted-foreground">
              <Link href="/">
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Back to Schmoopie
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-20 border-b border-border/70 bg-background/85 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <SchmoopieLogo className="h-8 w-8 shrink-0" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-headline text-lg sm:text-xl font-bold truncate">
                  Schmoopie Admin
                </h1>
                <Badge className="rounded-full bg-emerald-500/15 text-emerald-500 border-emerald-500/30 hidden sm:inline-flex">
                  <ShieldCheck className="h-3 w-3 mr-1" />
                  Google Verified
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground truncate">
                {SUPER_ADMIN_EMAIL}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => {
                fetchUsers();
                fetchErrorLogs();
                fetchAnalytics();
                fetchCosts();
              }}
              disabled={isLoadingUsers || isLoadingErrors || isLoadingAnalytics || isLoadingCosts}
            >
              <RefreshCw
                className={cn(
                  'h-3.5 w-3.5 sm:mr-1.5',
                  (isLoadingUsers || isLoadingErrors || isLoadingAnalytics || isLoadingCosts) && 'animate-spin'
                )}
              />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
            <ThemeSwitcher />
            <Button asChild variant="ghost" size="sm" className="rounded-full hidden sm:inline-flex">
              <Link href="/dashboard">
                <ArrowLeft className="h-3.5 w-3.5 mr-1" />
                App
              </Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rounded-full"
              title="Sign Out"
              onClick={() => signOut(auth)}
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Live Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <Card className="schmoopie-glass rounded-2xl">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Total Users</p>
              <p className="font-headline text-2xl font-bold tabular-nums mt-1">{stats.total}</p>
            </CardContent>
          </Card>
          <Card className="schmoopie-glass rounded-2xl">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Paired Couples</p>
              <p className="font-headline text-2xl font-bold tabular-nums mt-1 text-primary">{stats.couples}</p>
            </CardContent>
          </Card>
          <Card className="schmoopie-glass rounded-2xl">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Phone-Only</p>
              <p className="font-headline text-2xl font-bold tabular-nums mt-1 text-amber-500">{stats.phoneOnly}</p>
            </CardContent>
          </Card>
          <Card className="schmoopie-glass rounded-2xl">
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Unverified Email</p>
              <p className="font-headline text-2xl font-bold tabular-nums mt-1">{stats.unverified}</p>
            </CardContent>
          </Card>
          <Card
            onClick={() => setActiveTab('errors')}
            className="schmoopie-glass rounded-2xl col-span-2 sm:col-span-1 cursor-pointer hover:border-primary/40 transition"
          >
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">Error Logs</p>
              <p className="font-headline text-2xl font-bold tabular-nums mt-1 flex items-center gap-2">
                <span className={errorLogCount > 0 ? 'text-destructive' : ''}>{errorLogCount}</span>
                {stats.disabled > 0 && (
                  <span className="text-xs font-normal text-muted-foreground">
                    · {stats.disabled} disabled
                  </span>
                )}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Admin Section Tabs */}
        <div className="flex flex-wrap items-center gap-2 border-b border-border/60 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
              activeTab === 'users'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <Users className="h-4 w-4" />
            Users ({users.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('analytics')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
              activeTab === 'analytics'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <BarChart3 className="h-4 w-4" />
            Analytics
            {(analyticsData?.datingStats.openReportsCount || 0) > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground tabular-nums">
                {analyticsData?.datingStats.openReportsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('costs')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
              activeTab === 'costs'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <DollarSign className="h-4 w-4" />
            Costs &amp; Usage
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('errors')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
              activeTab === 'errors'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <Bug className="h-4 w-4" />
            Error Logs
            {errorLogCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground tabular-nums">
                {errorLogCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('policy')}
            className={cn(
              'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition',
              activeTab === 'policy'
                ? 'bg-primary/15 text-primary ring-1 ring-primary/30'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/40'
            )}
          >
            <ShieldCheck className="h-4 w-4" />
            Policy &amp; Legal
          </button>
        </div>

        {activeTab === 'analytics' ? (
          <AdminAnalyticsTab
            data={analyticsData}
            isLoading={isLoadingAnalytics}
            isPurgingVaults={isPurgingVaults}
            onPurgeExpiredVaults={handlePurgeExpiredVaults}
            onResolveReport={handleResolveReport}
          />
        ) : activeTab === 'costs' ? (
          <AdminCostsTab
            data={costsData}
            isLoading={isLoadingCosts}
            isSavingOverhead={isSavingOverhead}
            onSaveFixedOverhead={handleSaveFixedOverhead}
          />
        ) : activeTab === 'policy' ? (
          <div className="space-y-5 max-w-3xl">
            <Card className="schmoopie-glass rounded-3xl">
              <CardHeader>
                <CardTitle className="font-headline text-xl flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-primary" />
                  Privacy Policy &amp; Terms Compliance
                </CardTitle>
                <CardDescription>
                  Current active policy version: <strong>{CURRENT_LEGAL_VERSION}</strong> (effective {CURRENT_LEGAL_EFFECTIVE_DATE}). Whenever this version is bumped, every user is prompted to review and re-accept on next login.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-2xl border border-border/70 bg-background/40 p-3.5">
                    <p className="text-xs text-muted-foreground">Accepted Current Version</p>
                    <p className="font-headline text-2xl font-bold text-emerald-500 mt-1 tabular-nums">
                      {users.filter((u) => u.legalAcceptedVersion === CURRENT_LEGAL_VERSION).length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-border/70 bg-background/40 p-3.5">
                    <p className="text-xs text-muted-foreground">Pending Acceptance</p>
                    <p className="font-headline text-2xl font-bold text-amber-500 mt-1 tabular-nums">
                      {users.filter((u) => u.legalAcceptedVersion !== CURRENT_LEGAL_VERSION).length}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="policy-update-summary">Policy Update Notice Message</Label>
                  <Textarea
                    id="policy-update-summary"
                    value={policySummary}
                    onChange={(e) => setPolicySummary(e.target.value)}
                    className="min-h-[90px] rounded-2xl bg-background/50"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    className="schmoopie-cta rounded-full font-semibold"
                    disabled={isSendingPolicyNotice}
                    onClick={handleBroadcastPolicyNotice}
                  >
                    {isSendingPolicyNotice ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 mr-1.5" />
                    )}
                    Send In-App &amp; Push Policy Alert
                  </Button>

                  {(() => {
                    const allEmails = Array.from(
                      new Set(
                        users
                          .map((u) => (u.authEmail || u.email || '').trim().toLowerCase())
                          .filter((e) => e.includes('@'))
                      )
                    );
                    const mailtoHref = `mailto:hyperions.gift@gmail.com?bcc=${encodeURIComponent(
                      allEmails.join(',')
                    )}&subject=${encodeURIComponent(
                      `Update to Schmoopie's Privacy Policy & Terms (${CURRENT_LEGAL_EFFECTIVE_DATE})`
                    )}&body=${encodeURIComponent(
                      `${policySummary}\n\nPrivacy Policy: https://schmoopie.app/privacy\nTerms of Service: https://schmoopie.app/terms\n\nYou will be asked to confirm acceptance the next time you sign in to Schmoopie.`
                    )}`;
                    return (
                      <Button asChild variant="outline" className="rounded-full">
                        <a href={mailtoHref}>
                          <Mail className="h-4 w-4 mr-1.5 text-primary" />
                          Email All Users via BCC ({allEmails.length})
                        </a>
                      </Button>
                    );
                  })()}
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tip: For automated server-side email blasts as you scale, add a <code>RESEND_API_KEY</code> secret to <code>apphosting.yaml</code>—the button above will automatically dispatch branded emails to every user too.
                </p>
              </CardContent>
            </Card>
          </div>
        ) : activeTab === 'errors' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-xl font-bold flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                  Application Error Logs
                </h2>
                <p className="text-xs text-muted-foreground">
                  Client and auth exceptions reported by Schmoopie users.
                </p>
              </div>
              {errorLogs.length > 0 && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  className="rounded-full"
                  onClick={() => setConfirmClearErrorsOpen(true)}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Clear All ({errorLogs.length})
                </Button>
              )}
            </div>

            {isLoadingErrors && errorLogs.length === 0 ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-9 w-9 animate-spin text-primary" />
              </div>
            ) : errorLogs.length === 0 ? (
              <Card className="schmoopie-glass rounded-3xl border-dashed">
                <CardContent className="py-16 text-center space-y-2">
                  <CheckCircle2 className="h-8 w-8 mx-auto text-emerald-500" />
                  <p className="font-semibold">All clear — zero error logs!</p>
                  <p className="text-xs text-muted-foreground">
                    Everything is running smoothly right now.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {errorLogs.map((log) => (
                  <Card key={log.id} className="schmoopie-glass rounded-2xl">
                    <CardContent className="p-4 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0 space-y-1.5 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="destructive" className="rounded-full text-[10px] py-0">
                            {log.context}
                          </Badge>
                          <span className="text-xs text-muted-foreground">
                            {log.timestamp ? format(new Date(log.timestamp), 'MMM d, yyyy · p') : 'Unknown time'}
                          </span>
                          {(log.userName || log.userEmail) && (
                            <span className="text-xs text-muted-foreground">
                              · {log.userName} {log.userEmail ? `(${log.userEmail})` : ''}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-mono break-words text-foreground/95">
                          {log.errorMessage}
                        </p>
                        {log.pageUrl && (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {log.pageUrl}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                        onClick={() => handleDeleteErrorLog(log.id)}
                        title="Delete log"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
        {/* Search & Filter Toolbar */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, email, phone, or UID..."
              className="pl-9 rounded-full bg-card/60"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `All (${users.length})`],
                ['paired', 'Paired'],
                ['unpaired', 'Unpaired'],
                ['phone_only', `Phone Only (${stats.phoneOnly})`],
                ['unverified', 'Unverified'],
                ['disabled', 'Disabled'],
              ] as Array<[FilterKey, string]>
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilter(key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition',
                  activeFilter === key
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* User Directory */}
        {isLoadingUsers && users.length === 0 ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
          </div>
        ) : filteredUsers.length === 0 ? (
          <Card className="schmoopie-glass rounded-3xl border-dashed">
            <CardContent className="py-16 text-center space-y-2">
              <Users className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="font-semibold">No matching users</p>
              <p className="text-xs text-muted-foreground">Try clearing your search or filter.</p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredUsers.map((u) => {
              const isPhoneOnly =
                u.providers.includes('phone') &&
                !u.providers.includes('google.com') &&
                !u.providers.includes('password');
              const isSuperAdminRow = (u.authEmail || '').toLowerCase() === SUPER_ADMIN_EMAIL;
              const isRowBusy = busyUid === u.uid;

              return (
                <Card
                  key={u.uid}
                  className={cn(
                    'schmoopie-glass rounded-2xl transition',
                    u.disabled && 'opacity-70 border-destructive/40'
                  )}
                >
                  <CardContent className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0">
                      <Avatar className="h-11 w-11 shrink-0 ring-1 ring-border">
                        <AvatarImage src={u.profilePictureUrl ?? undefined} />
                        <AvatarFallback>
                          {(u.name || u.email || u.phoneNumber || '?').charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-base truncate">
                            {u.name || 'Unnamed User'}
                          </p>
                          {isSuperAdminRow && (
                            <Badge className="rounded-full text-[10px] bg-primary/20 text-primary">
                              Super Admin
                            </Badge>
                          )}
                          {u.disabled && (
                            <Badge variant="destructive" className="rounded-full text-[10px]">
                              Disabled
                            </Badge>
                          )}
                          {u.partnerUid && (
                            <Badge variant="secondary" className="rounded-full text-[10px] gap-1">
                              <Heart className="h-2.5 w-2.5 fill-primary text-primary" />
                              Paired with {u.partnerName}
                            </Badge>
                          )}
                          {isPhoneOnly && (
                            <Badge variant="outline" className="rounded-full text-[10px] border-amber-500/40 text-amber-500">
                              Phone-Only
                            </Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {u.email && (
                            <span className="inline-flex items-center gap-1 break-all">
                              <Mail className="h-3 w-3 shrink-0" />
                              {u.email}
                              {u.authEmail && (
                                u.emailVerified ? (
                                  <CheckCircle2 className="h-3 w-3 text-emerald-500 shrink-0" />
                                ) : (
                                  <span className="text-amber-500 font-medium">(unverified)</span>
                                )
                              )}
                            </span>
                          )}
                          {u.phoneNumber && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="h-3 w-3 shrink-0" />
                              {formatPhoneNumber(u.phoneNumber)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] text-muted-foreground">
                          {u.providers.map((p) => (
                            <span
                              key={p}
                              className="rounded-md bg-muted/60 px-1.5 py-0.5 font-medium text-foreground/80"
                            >
                              {p === 'google.com' ? 'Google' : p === 'password' ? 'Password' : p === 'phone' ? 'Phone SMS' : p}
                            </span>
                          ))}
                          <span>·</span>
                          <span className="font-mono text-[10px] opacity-75">{u.uid}</span>
                          {u.lastSignInAt && (
                            <>
                              <span>·</span>
                              <span>
                                Last active {formatDistanceToNow(new Date(u.lastSignInAt), { addSuffix: true })}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="rounded-full h-8 text-xs"
                        disabled={isRowBusy}
                        onClick={() => openEditModal(u)}
                      >
                        <Pencil className="h-3.5 w-3.5 mr-1" />
                        Edit
                      </Button>

                      {u.authPhoneNumber && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-full h-8 text-xs border-primary/40 text-primary hover:bg-primary/10"
                          disabled={isRowBusy}
                          onClick={() => {
                            setMergingSource(u);
                            setMergeTargetUid('');
                          }}
                        >
                          <Link2 className="h-3.5 w-3.5 mr-1" />
                          Merge
                        </Button>
                      )}

                      {u.partnerUid ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-full h-8 text-xs"
                          disabled={isRowBusy}
                          onClick={() => handleUnpair(u)}
                        >
                          <HeartOff className="h-3.5 w-3.5 mr-1" />
                          Unpair
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-full h-8 text-xs"
                          disabled={isRowBusy}
                          onClick={() => {
                            setPairingUser(u);
                            setPairPartnerUid('');
                          }}
                        >
                          <Heart className="h-3.5 w-3.5 mr-1" />
                          Pair
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="rounded-full h-8 text-xs"
                        disabled={isRowBusy}
                        title="Revoke active sessions"
                        onClick={() => handleRevokeSessions(u)}
                      >
                        <KeyRound className="h-3.5 w-3.5 mr-1" />
                        Sign Out
                      </Button>

                      {!isSuperAdminRow && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className={cn(
                              'rounded-full h-8 text-xs',
                              u.disabled
                                ? 'text-emerald-500 hover:text-emerald-600'
                                : 'text-amber-500 hover:text-amber-600'
                            )}
                            disabled={isRowBusy}
                            onClick={() => handleToggleDisable(u)}
                          >
                            {u.disabled ? (
                              <>
                                <UserCheck className="h-3.5 w-3.5 mr-1" />
                                Enable
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5 mr-1" />
                                Disable
                              </>
                            )}
                          </Button>

                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="rounded-full h-8 w-8 text-muted-foreground hover:text-destructive"
                            disabled={isRowBusy}
                            title="Delete user"
                            onClick={() => setDeletingUser(u)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
          </>
        )}
      </main>

      {/* Edit User Modal */}
      <Dialog open={Boolean(editingUser)} onOpenChange={(open) => !open && setEditingUser(null)}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">Edit User</DialogTitle>
            <DialogDescription className="font-mono text-xs">{editingUser?.uid}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-edit-name">Display Name</Label>
              <Input
                id="admin-edit-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                disabled={isSavingEdit}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-edit-email">Email Address</Label>
              <Input
                id="admin-edit-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                disabled={isSavingEdit}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-edit-phone">Phone Number</Label>
              <Input
                id="admin-edit-phone"
                type="tel"
                placeholder="+14145551234"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                disabled={isSavingEdit}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 p-3">
              <div>
                <p className="text-sm font-medium">Email Verified</p>
                <p className="text-xs text-muted-foreground">
                  Bypass or require email verification for password logins.
                </p>
              </div>
              <Switch
                checked={editVerified}
                onCheckedChange={setEditVerified}
                disabled={isSavingEdit}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSavingEdit} className="schmoopie-cta">
                {isSavingEdit && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Merge Phone Account Into Primary Account Modal */}
      <Dialog open={Boolean(mergingSource)} onOpenChange={(open) => !open && setMergingSource(null)}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl flex items-center gap-2">
              <Link2 className="h-5 w-5 text-primary" />
              Merge Phone Account
            </DialogTitle>
            <DialogDescription>
              Migrate data from{' '}
              <strong>
                {mergingSource?.name || formatPhoneNumber(mergingSource?.authPhoneNumber) || mergingSource?.uid}
              </strong>{' '}
              ({formatPhoneNumber(mergingSource?.authPhoneNumber)}) into a primary account and delete the duplicate phone shell.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label>Target Primary Account</Label>
            <Select value={mergeTargetUid} onValueChange={setMergeTargetUid}>
              <SelectTrigger>
                <SelectValue placeholder="Choose target account..." />
              </SelectTrigger>
              <SelectContent>
                {users
                  .filter((candidate) => candidate.uid !== mergingSource?.uid)
                  .map((candidate) => (
                    <SelectItem key={candidate.uid} value={candidate.uid}>
                      {candidate.name || 'Unnamed'} ({candidate.email || formatPhoneNumber(candidate.phoneNumber)})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setMergingSource(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!mergeTargetUid || isMerging}
              onClick={handleMergeSubmit}
              className="schmoopie-cta"
            >
              {isMerging && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Merge &amp; Attach Phone
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pair Users Modal */}
      <Dialog open={Boolean(pairingUser)} onOpenChange={(open) => !open && setPairingUser(null)}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl flex items-center gap-2">
              <Heart className="h-5 w-5 text-primary" />
              Pair Couple
            </DialogTitle>
            <DialogDescription>
              Link <strong>{pairingUser?.name || pairingUser?.email || pairingUser?.phoneNumber}</strong> with another unpaired user.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Label>Select Partner</Label>
            <Select value={pairPartnerUid} onValueChange={setPairPartnerUid}>
              <SelectTrigger>
                <SelectValue placeholder="Choose partner..." />
              </SelectTrigger>
              <SelectContent>
                {users
                  .filter((c) => c.uid !== pairingUser?.uid && !c.partnerUid)
                  .map((c) => (
                    <SelectItem key={c.uid} value={c.uid}>
                      {c.name || 'Unnamed'} ({c.email || formatPhoneNumber(c.phoneNumber)})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPairingUser(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!pairPartnerUid || isPairing}
              onClick={handlePairSubmit}
              className="schmoopie-cta"
            >
              {isPairing && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Pair Users
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirmation */}
      <AlertDialog open={Boolean(deletingUser)} onOpenChange={(open) => !open && setDeletingUser(null)}>
        <AlertDialogContent className="bg-card border-destructive/30 shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete User Permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete{' '}
              <strong>
                {deletingUser?.name || deletingUser?.email || formatPhoneNumber(deletingUser?.phoneNumber)}
              </strong>{' '}
              from Firebase Auth and Firestore (and unpair their partner if paired). This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteUser}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Delete User
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Clear All Error Logs Confirmation */}
      <AlertDialog open={confirmClearErrorsOpen} onOpenChange={setConfirmClearErrorsOpen}>
        <AlertDialogContent className="bg-card border-destructive/30 shadow-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Clear All Error Logs?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes all {errorLogs.length} error log entries from Firestore.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isClearingErrors}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleClearAllErrorLogs}
              disabled={isClearingErrors}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isClearingErrors && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Clear All Logs
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function AdminPanelPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-background">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <AdminPanelContent />
    </Suspense>
  );
}
