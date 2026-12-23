'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Palette,
  Check,
  Loader2,
  Trash2,
  Download,
  Upload,
  AlertTriangle,
  CloudUpload,
  CloudDownload,
  ExternalLink,
  FileJson,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { format } from 'date-fns';
import { deleteUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDocs,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { SCHMOOPIE_THEMES, useTheme } from '@/context/theme-context';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { exportUserData, importUserData } from '@/lib/backup';
import {
  backupDataToGoogleDrive,
  downloadGoogleDriveBackup,
  listGoogleDriveBackups,
  type DriveBackupFile,
} from '@/lib/google-drive';
import { normalizePhoneNumber } from '@/lib/phone';
import { ConnectedSignInCard } from '@/components/account/connected-sign-in-card';
import { BiometricSecurityCard } from '@/components/account/biometric-security-card';
import { NotificationsSettingsCard } from '@/components/account/notifications-card';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Badge } from '@/components/ui/badge';
import { APP_VERSION, CURRENT_LEGAL_EFFECTIVE_DATE, CURRENT_LEGAL_VERSION } from '@/lib/releases';
import { getAppPlatformLabel, getNativeAppVersion, isNativeMobileApp } from '@/lib/mobile-app';

export default function SettingsPage() {
  const { user } = useUser();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isDriveBackingUp, setIsDriveBackingUp] = useState(false);
  const [lastDriveBackup, setLastDriveBackup] = useState<DriveBackupFile | null>(null);
  const [isDrivePickerOpen, setIsDrivePickerOpen] = useState(false);
  const [isDriveListLoading, setIsDriveListLoading] = useState(false);
  const [driveBackups, setDriveBackups] = useState<DriveBackupFile[]>([]);
  const [selectedDriveBackup, setSelectedDriveBackup] = useState<DriveBackupFile | null>(null);
  const [isDriveRestoreConfirmOpen, setIsDriveRestoreConfirmOpen] = useState(false);
  const [platformLabel, setPlatformLabel] = useState<'Android App' | 'iOS App' | 'Web App'>('Web App');
  const [nativeAppVersion, setNativeAppVersion] = useState<string | null>(null);
  const [isNativeBuild, setIsNativeBuild] = useState(false);

  useEffect(() => {
    setPlatformLabel(getAppPlatformLabel());
    setIsNativeBuild(isNativeMobileApp());
    setNativeAppVersion(getNativeAppVersion());
  }, []);

  const importFileRef = useRef<HTMLInputElement>(null);

  const handleDeleteAccount = async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !user) {
      toast({ variant: 'destructive', title: 'Authentication Error' });
      return;
    }

    setIsDeletingAccount(true);

    try {
      // 0. Irreversibly nuke all archived couple vaults, shared media & dating profile server-side
      try {
        const token = await firebaseUser.getIdToken(true);
        await fetch('/api/couple/vault?all=true', {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch (vaultErr) {
        console.warn('Server vault purge warning during account delete:', vaultErr);
      }

      const batch = writeBatch(db);

      // 1. Unpair partner if exists
      if (user.partnerUid) {
        const partnerDocRef = doc(db, 'users', user.partnerUid);
        batch.update(partnerDocRef, { coupleId: null, partnerUid: null });
      }

      // 2. Find and delete all invitations involving the user
      const myIdentifiers = [
        user.email ? user.email.toLowerCase() : null,
        normalizePhoneNumber(user.phoneNumber),
      ].filter((v): v is string => Boolean(v));

      if (myIdentifiers.length > 0) {
        const invitationsQuery = query(
          collection(db, 'invitations'),
          where('participants', 'array-contains-any', myIdentifiers)
        );
        const invitationsSnapshot = await getDocs(invitationsQuery);
        invitationsSnapshot.forEach((invitationDoc) => {
          batch.delete(invitationDoc.ref);
        });
      }

      // 3. Delete the user's document
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      batch.delete(userDocRef);

      // Commit all Firestore changes before deleting the auth user
      await batch.commit();

      // 4. Finally, delete the user from Firebase Authentication
      await deleteUser(firebaseUser);

      toast({
        title: 'Account Deleted',
        description: 'Your account and all data have been permanently removed.',
      });
    } catch (error: any) {
      let description = 'An error occurred while deleting your account.';
      if (error.code === 'auth/requires-recent-login') {
        description =
          'This is a sensitive operation. Please log out and log back in before trying again.';
      }
      logAndToastError(error, 'handleDeleteAccount', {
        title: 'Failed to Delete Account',
        description,
      });
    } finally {
      setIsDeletingAccount(false);
    }
  };

  const handleExport = async () => {
    if (!user) {
      toast({ variant: 'destructive', title: 'You must be logged in to export data.' });
      return;
    }
    setIsExporting(true);
    try {
      const backupJson = await exportUserData(user);
      const blob = new Blob([backupJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const timestamp = new Date().toISOString().replace(/:/g, '-').slice(0, 19);
      a.download = `schmoopie-backup-${timestamp}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast({ title: 'Export Successful', description: 'Your data backup is downloading.' });
    } catch (error) {
      logAndToastError(error, 'handleExport', { title: 'Export Failed' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportTrigger = () => {
    importFileRef.current?.click();
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
        toast({
          variant: 'destructive',
          title: 'Invalid File Type',
          description: 'Please select a valid JSON backup file.',
        });
        return;
      }
      setBackupFile(file);
      setIsConfirmOpen(true);
    }
  };

  const handleImport = async () => {
    if (!backupFile || !user?.uid) {
      toast({ variant: 'destructive', title: 'Could not start import process.' });
      return;
    }
    setIsImporting(true);
    setIsConfirmOpen(false);

    try {
      const backupJson = await backupFile.text();
      const result = await importUserData(user, backupJson);
      if (result.success) {
        toast({ title: 'Import Successful', description: result.message });
      } else {
        throw new Error(result.message);
      }
    } catch (error) {
      logAndToastError(error, 'handleImport', { title: 'Import Failed' });
    } finally {
      setIsImporting(false);
      setBackupFile(null);
      if (importFileRef.current) {
        importFileRef.current.value = '';
      }
    }
  };

  const handleDriveBackup = async () => {
    if (!user) {
      toast({
        variant: 'destructive',
        title: 'You must be logged in to back up to Google Drive.',
      });
      return;
    }
    setIsDriveBackingUp(true);
    try {
      const uploaded = await backupDataToGoogleDrive(user);
      setLastDriveBackup(uploaded);
      toast({
        title: 'Backed up to Google Drive!',
        description: `Saved "${uploaded.name}" inside your Schmoopie Backups folder.`,
      });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Could not back up to Google Drive.';
      logAndToastError(error, 'handleDriveBackup', {
        title: 'Google Drive Backup Failed',
        description: message,
      });
    } finally {
      setIsDriveBackingUp(false);
    }
  };

  const handleOpenDriveRestore = async () => {
    if (!user) return;
    setIsDrivePickerOpen(true);
    setIsDriveListLoading(true);
    try {
      const files = await listGoogleDriveBackups();
      setDriveBackups(files);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Could not load backups from Google Drive.';
      setIsDrivePickerOpen(false);
      logAndToastError(error, 'handleOpenDriveRestore', {
        title: 'Could Not Access Google Drive',
        description: message,
      });
    } finally {
      setIsDriveListLoading(false);
    }
  };

  const handleDriveRestoreConfirm = async () => {
    if (!user || !selectedDriveBackup) return;
    setIsImporting(true);
    setIsDriveRestoreConfirmOpen(false);
    setIsDrivePickerOpen(false);
    try {
      const backupJson = await downloadGoogleDriveBackup(selectedDriveBackup.id);
      const result = await importUserData(user, backupJson);
      if (result.success) {
        toast({ title: 'Restore Successful', description: result.message });
      } else {
        throw new Error(result.message);
      }
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not restore backup from Google Drive.';
      logAndToastError(error, 'handleDriveRestoreConfirm', {
        title: 'Google Drive Restore Failed',
        description: message,
      });
    } finally {
      setIsImporting(false);
      setSelectedDriveBackup(null);
    }
  };

  const formatFileSize = (bytesStr?: string) => {
    const bytes = Number(bytesStr);
    if (!bytes || isNaN(bytes)) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div>
        <h1 className="font-headline text-3xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage notifications, appearance, sign-in methods, backups, and account security.
        </p>
      </div>

      <div className="max-w-4xl space-y-6">
        <NotificationsSettingsCard />

        <Card className="schmoopie-glass rounded-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-headline text-xl">
              <Palette className="h-5 w-5 text-primary" />
              Appearance &amp; Theme
            </CardTitle>
            <CardDescription>
              Pick your favorite Schmoopie aesthetic—your choice syncs automatically across sessions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-3">
              {SCHMOOPIE_THEMES.map((option) => {
                const isActive = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setTheme(option.id);
                      toast({ title: `Theme set to ${option.name}` });
                    }}
                    className={`group relative flex flex-col items-start gap-3 rounded-2xl border p-4 text-left transition-all ${
                      isActive
                        ? 'border-primary ring-2 ring-primary/30 bg-primary/10 shadow-lg'
                        : 'border-border/80 bg-background/40 hover:border-primary/50 hover:bg-muted/40'
                    }`}
                  >
                    <div
                      className="flex h-16 w-full items-end justify-between rounded-xl p-2.5 border border-white/10 overflow-hidden"
                      style={{
                        background: `linear-gradient(135deg, ${option.swatches[0]} 0%, ${option.swatches[0]} 55%, ${option.swatches[1]}55 100%)`,
                      }}
                    >
                      <div className="flex items-center -space-x-1.5">
                        {option.swatches.map((hex, idx) => (
                          <span
                            key={idx}
                            className="h-5 w-5 rounded-full ring-2 ring-black/20 shadow"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      {isActive && (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary text-primary-foreground shadow">
                          <Check className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </div>
                    <div>
                      <p className="font-headline text-base font-bold">{option.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                        {option.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        <ConnectedSignInCard />

        <BiometricSecurityCard />

        <Card>
          <CardHeader>
            <CardTitle>Data Management</CardTitle>
            <CardDescription>
              Back up your personal catalogs &amp; reviews (wines, cocktails, restaurants, check-ins, movies, games, and to-dos) to Google Drive or download a local JSON file. Private chat messages and shared photo albums are intentionally excluded for privacy.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Warning</AlertTitle>
              <AlertDescription>
                Restoring from a backup is destructive—it <span className="font-bold">replaces all existing data</span> for you and your partner with the selected backup file.
              </AlertDescription>
            </Alert>

            <div className="space-y-2">
              <p className="text-sm font-semibold">Google Drive</p>
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={handleDriveBackup}
                  disabled={isDriveBackingUp || isExporting || isImporting}
                >
                  {isDriveBackingUp ? <Loader2 className="animate-spin" /> : <CloudUpload />}
                  Backup to Google Drive
                </Button>
                <Button
                  onClick={handleOpenDriveRestore}
                  variant="outline"
                  disabled={isDriveBackingUp || isExporting || isImporting}
                >
                  {isImporting ? <Loader2 className="animate-spin" /> : <CloudDownload />}
                  Restore from Google Drive
                </Button>
              </div>
              {lastDriveBackup && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
                  <span className="text-muted-foreground">
                    Last backup:{' '}
                    <span className="font-mono text-foreground">{lastDriveBackup.name}</span>
                  </span>
                  {lastDriveBackup.webViewLink && (
                    <a
                      href={lastDriveBackup.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      Open in Drive
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t pt-4">
              <p className="text-sm font-semibold">Local File</p>
              <input
                type="file"
                ref={importFileRef}
                className="hidden"
                accept="application/json"
                onChange={handleFileSelect}
              />
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={handleExport}
                  variant="secondary"
                  disabled={isExporting || isImporting || isDriveBackingUp}
                >
                  {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
                  Export to File
                </Button>
                <Button
                  onClick={handleImportTrigger}
                  variant="outline"
                  disabled={isExporting || isImporting || isDriveBackingUp}
                >
                  {isImporting ? <Loader2 className="animate-spin" /> : <Upload />}
                  Import from File
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 font-headline text-xl">
              <Info className="h-5 w-5 text-primary" />
              About Schmoopie
            </CardTitle>
            <CardDescription>
              App version, legal policies, and publisher details.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border/70 bg-muted/25 p-4">
              <div className="flex items-center gap-3 min-w-0">
                <SchmoopieLogo className="h-11 w-11 shrink-0 shadow-sm" />
                <div className="min-w-0">
                  <p className="font-headline text-base font-bold leading-tight">Schmoopie</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    A Place for Couples (and Couples to Be)
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="rounded-full px-3 py-0.5 font-mono text-xs">
                  v{APP_VERSION}
                </Badge>
                <Badge variant="outline" className="rounded-full px-3 py-0.5 text-xs">
                  {platformLabel}
                </Badge>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3.5 py-2.5">
                <span className="text-muted-foreground">Web Version</span>
                <span className="font-mono font-semibold">v{APP_VERSION}</span>
              </div>
              {isNativeBuild && (
                <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3.5 py-2.5">
                  <span className="text-muted-foreground">Installed App Build</span>
                  <span className="font-mono font-semibold">
                    {nativeAppVersion ? `v${nativeAppVersion}` : 'v1.2.6 or earlier'}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3.5 py-2.5">
                <span className="text-muted-foreground">Terms &amp; Privacy</span>
                <span className="font-medium" title={`Effective ${CURRENT_LEGAL_EFFECTIVE_DATE}`}>
                  {CURRENT_LEGAL_VERSION}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3.5 py-2.5">
                <span className="text-muted-foreground">Operated by</span>
                <a
                  href="https://arxgroup.co"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary hover:underline inline-flex items-center gap-1"
                >
                  The Arx Group LLC
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/60 bg-background/40 px-3.5 py-2.5">
                <span className="text-muted-foreground">Support</span>
                <a
                  href="mailto:info@arxgroup.co"
                  className="font-medium text-primary hover:underline"
                >
                  info@arxgroup.co
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-muted-foreground">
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
              <Link href="/support" className="hover:text-primary">
                Support Center
              </Link>
              <span>·</span>
              <Link href="/delete-account" className="hover:text-primary">
                Account Deletion Guide
              </Link>
            </div>
          </CardContent>
        </Card>

        <Card className="border-destructive/35 bg-destructive/5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" />
              Danger Zone
            </CardTitle>
            <CardDescription>
              Permanently delete your account, credentials, archived media vaults, and personal profile. This action cannot be undone.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="destructive" disabled={isDeletingAccount}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete Account
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete your account, irreversibly erase all shared media vaults (cannot be restored), remove your Find My Schmoopie profile if any, and automatically unpair your partner (preserving their own personal reviews).
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={handleDeleteAccount}
                    disabled={isDeletingAccount}
                    className="bg-destructive hover:bg-destructive/90"
                  >
                    {isDeletingAccount ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      'Yes, Delete Account'
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </CardContent>
        </Card>
      </div>

      <Dialog open={isDrivePickerOpen} onOpenChange={setIsDrivePickerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CloudDownload className="h-5 w-5 text-primary" />
              Restore from Google Drive
            </DialogTitle>
            <DialogDescription>
              Choose a backup from your &ldquo;Schmoopie Backups&rdquo; folder in Google Drive.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-72 overflow-y-auto space-y-2 py-2">
            {isDriveListLoading ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">
                  Loading your Google Drive backups...
                </p>
              </div>
            ) : driveBackups.length === 0 ? (
              <div className="text-center py-10 text-sm text-muted-foreground">
                No backups found in your &ldquo;Schmoopie Backups&rdquo; folder yet.
              </div>
            ) : (
              driveBackups.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-3 hover:bg-muted/40"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileJson className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{file.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {file.modifiedTime ? format(new Date(file.modifiedTime), 'PPp') : ''}
                        {file.size ? ` · ${formatFileSize(file.size)}` : ''}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSelectedDriveBackup(file);
                      setIsDriveRestoreConfirmOpen(true);
                    }}
                  >
                    Restore
                  </Button>
                </div>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setIsDrivePickerOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={isDriveRestoreConfirmOpen}
        onOpenChange={setIsDriveRestoreConfirmOpen}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore from Google Drive?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently{' '}
              <span className="font-bold text-destructive">delete all of your current data</span>{' '}
              and replace it with <span className="font-mono">{selectedDriveBackup?.name}</span>{' '}
              from Google Drive.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setSelectedDriveBackup(null)}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDriveRestoreConfirm}
              disabled={isImporting}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isImporting ? <Loader2 className="animate-spin" /> : 'Yes, Delete and Restore'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. This will permanently{' '}
              <span className="font-bold text-destructive">delete all of your current data</span>{' '}
              and replace it with the data from the backup file:{' '}
              <span className="font-mono">{backupFile?.name}</span>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setBackupFile(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleImport}
              disabled={isImporting}
              className="bg-destructive hover:bg-destructive/90"
            >
              {isImporting ? <Loader2 className="animate-spin" /> : 'Yes, Delete and Import'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
