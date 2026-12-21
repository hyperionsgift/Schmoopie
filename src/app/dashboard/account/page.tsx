
'use client';

import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Mail, Phone, MessageSquare, Copy, Contact, Share2, Palette, Check, LogOut, Heart, Loader2, Send, Save, UserX, UserCheck, ThumbsDown, CalendarDays, PlusCircle, Trash2, AlertCircle, Download, Upload, AlertTriangle, CloudUpload, CloudDownload, ExternalLink, FileJson, ShieldCheck, ArchiveRestore, Flame, Camera } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PartnerInvitationSchema, ProfileSchema, SignificantDateSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useUser, type User } from '@/context/user-context';
import { SCHMOOPIE_THEMES, useTheme } from '@/context/theme-context';
import { auth, db, storage } from '@/lib/firebase';
import { updateProfile, deleteUser } from 'firebase/auth';
import { ref as storageRef, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import {
  doc,
  updateDoc,
  collection,
  query,
  where,
  getDocs,
  addDoc,
  serverTimestamp,
  writeBatch,
  onSnapshot,
  deleteDoc,
  type Timestamp,
  getDoc,
} from 'firebase/firestore';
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
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { format } from 'date-fns';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { exportUserData, importUserData } from '@/lib/backup';
import {
  backupDataToGoogleDrive,
  clearGoogleDriveToken,
  downloadGoogleDriveBackup,
  listGoogleDriveBackups,
  type DriveBackupFile,
} from '@/lib/google-drive';
import { acceptPartnerInvitation, syncSoloItemsWithPartner } from '@/lib/partner';
import { formatPhoneNumber, normalizePhoneNumber, parseInviteContact } from '@/lib/phone';
import {
  pickContactForInvite,
  shareInviteLink,
  supportsContactPicker,
  supportsNativeShare,
} from '@/lib/contacts';
import { useRouter } from 'next/navigation';
import { ConnectedSignInCard } from '@/components/account/connected-sign-in-card';
import { NotificationsSettingsCard } from '@/components/account/notifications-card';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';


type Invitation = {
  id: string;
  senderUid: string;
  senderName: string;
  recipientEmail?: string | null; // Stored as lowercase
  recipientPhone?: string | null; // Stored as E.164
  recipientContact?: string | null; // Display string
  recipientUid: string | null;
  status: 'pending' | 'accepted' | 'declined';
  participants: string[]; // Lowercase emails and/or E.164 phones
};

type SignificantDate = {
  id: string;
  title: string;
  date: Timestamp;
  coupleId: string;
};

export default function AccountPage() {
  const [isInviteLoading, setIsInviteLoading] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [isProfileCameraOpen, setIsProfileCameraOpen] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [partner, setPartner] = useState<User | null>(null);
  const [sentInvitation, setSentInvitation] = useState<Invitation | null>(null);
  const [receivedInvitation, setReceivedInvitation] = useState<Invitation | null>(null);
  const [significantDates, setSignificantDates] = useState<SignificantDate[]>([]);
  const [isDatesLoading, setIsDatesLoading] = useState(true);
  const [isSubmittingDate, setIsSubmittingDate] = useState(false);
  const [isDateDialogOpen, setIsDateDialogOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isUnpairing, setIsUnpairing] = useState(false);
  const [reunionVault, setReunionVault] = useState<{
    pairKey: string;
    counts: Record<string, number>;
    purgeAfterAt: number;
    daysRemaining: number;
    iRequestedRestore: boolean;
    partnerRequestedRestore: boolean;
  } | null>(null);
  const [otherVaults, setOtherVaults] = useState<
    Array<{
      pairKey: string;
      counts: Record<string, number>;
      purgeAfterAt: number;
      daysRemaining: number;
    }>
  >([]);
  const [isVaultActionLoading, setIsVaultActionLoading] = useState(false);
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
  const [canPickContact, setCanPickContact] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);

  useEffect(() => {
    setCanPickContact(supportsContactPicker());
    setCanNativeShare(supportsNativeShare());
  }, []);
  
  const { user, setUser, isLoading, logout } = useUser();
  const { theme, setTheme } = useTheme();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const router = useRouter();

  const invitationForm = useForm<z.infer<typeof PartnerInvitationSchema>>({
    resolver: zodResolver(PartnerInvitationSchema),
    defaultValues: {
      contact: '',
    },
  });

  const profileForm = useForm<z.infer<typeof ProfileSchema>>({
    resolver: zodResolver(ProfileSchema),
    defaultValues: {
      name: user?.name ?? '',
      phoneNumber: formatPhoneNumber(user?.phoneNumber) || '',
    },
  });

  const dateForm = useForm<z.infer<typeof SignificantDateSchema>>({
    resolver: zodResolver(SignificantDateSchema),
    defaultValues: {
      title: "",
      date: "",
    },
  });

  useEffect(() => {
    if (user) {
      profileForm.reset({
        name: user.name ?? '',
        phoneNumber: formatPhoneNumber(user.phoneNumber) || '',
      });
    }
  }, [user, profileForm]);
  
  useEffect(() => {
    if (user?.partnerUid) {
      const partnerDocRef = doc(db, 'users', user.partnerUid);
      const unsubscribe = onSnapshot(partnerDocRef, (docSnap) => {
        if (docSnap.exists()) {
          setPartner(docSnap.data() as User);
        } else {
          setPartner(null);
        }
      }, (error) => {
        logAndToastError(error, "fetchPartnerData", { title: "Error fetching partner data" });
        setPartner(null);
      });
      return () => unsubscribe();
    } else {
      setPartner(null);
    }
  }, [user?.partnerUid, logAndToastError]);

  // Automatically backfill solo items when a user is paired
  useEffect(() => {
    if (user?.uid && user.partnerUid && user.coupleId) {
      syncSoloItemsWithPartner(user.uid, user.partnerUid, user.coupleId).catch((err) => {
        console.warn('Background partner item sync skipped:', err);
      });
    }
  }, [user?.uid, user?.partnerUid, user?.coupleId]);

  // Check Safe Unpair Vault status (reunion restore if re-paired, or 90-day vault purge option)
  const refreshVaultStatus = async () => {
    const current = auth.currentUser;
    if (!current) return;
    try {
      const token = await current.getIdToken();
      const res = await fetch('/api/couple/vault', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      setReunionVault(data.reunionVault || null);
      setOtherVaults(Array.isArray(data.otherVaults) ? data.otherVaults : []);
    } catch {
      // ignore quietly
    }
  };

  useEffect(() => {
    if (user?.uid) {
      refreshVaultStatus();
    } else {
      setReunionVault(null);
      setOtherVaults([]);
    }
  }, [user?.uid, user?.partnerUid]);

  // Comprehensive invitation listener (supports both Email and Phone Number)
  useEffect(() => {
    const userEmail = user?.email ? user.email.toLowerCase() : null;
    const userPhone = normalizePhoneNumber(user?.phoneNumber);
    const myIdentifiers = [userEmail, userPhone].filter((v): v is string => Boolean(v));

    // Only run if we have a user who is not yet paired
    if (user?.uid && myIdentifiers.length > 0 && !user.partnerUid) {
      const invitationsQuery = query(
        collection(db, 'invitations'),
        where('participants', 'array-contains-any', myIdentifiers),
        where('status', '==', 'pending')
      );
  
      const unsubscribe = onSnapshot(
        invitationsQuery,
        (snapshot) => {
          let sent: Invitation | null = null;
          let received: Invitation | null = null;
  
          for (const docSnap of snapshot.docs) {
            const invitation = {
              id: docSnap.id,
              ...docSnap.data(),
            } as Invitation;

            if (invitation.senderUid === user.uid && !sent) {
              sent = invitation;
            } else if (!received) {
              const recEmail = invitation.recipientEmail?.toLowerCase();
              const recPhone = normalizePhoneNumber(invitation.recipientPhone);
              if (
                (recEmail && userEmail && recEmail === userEmail) ||
                (recPhone && userPhone && recPhone === userPhone)
              ) {
                received = invitation;
              }
            }
          }
  
          setSentInvitation(sent);
          setReceivedInvitation(received);
        },
        (error) => {
          logAndToastError(error, 'fetchInvitations', {
            title: 'Error fetching invitations',
          });
        }
      );
  
      return () => unsubscribe();
    } else {
      setSentInvitation(null);
      setReceivedInvitation(null);
    }
  }, [user?.uid, user?.email, user?.phoneNumber, user?.partnerUid, logAndToastError]);


  useEffect(() => {
    if (!user?.coupleId) {
        setSignificantDates([]);
        setIsDatesLoading(false);
        return;
    }

    setIsDatesLoading(true);
    const datesQuery = query(
      collection(db, "significant_dates"),
      where("coupleId", "==", user.coupleId)
    );

    const unsubscribe = onSnapshot(datesQuery, (snapshot) => {
      const datesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SignificantDate));
      datesData.sort((a, b) => (a.date?.toMillis?.() ?? 0) - (b.date?.toMillis?.() ?? 0));
      setSignificantDates(datesData);
      setIsDatesLoading(false);
    }, (error) => {
      logAndToastError(error, "fetchSignificantDates", { title: 'Error fetching dates' });
      setIsDatesLoading(false);
    });

    return () => unsubscribe();
  }, [user?.coupleId, logAndToastError]);

  async function onInviteSubmit(values: z.infer<typeof PartnerInvitationSchema>) {
    if (!user) {
      toast({ variant: 'destructive', title: 'You must be logged in.' });
      return;
    }
    if (user.partnerUid) {
      toast({ variant: 'destructive', title: 'You are already paired with a partner.' });
      return;
    }

    const parsed = parseInviteContact(values.contact);
    if (!parsed) {
      toast({ variant: 'destructive', title: 'Invalid Contact', description: 'Enter a valid email address or phone number.' });
      return;
    }

    const senderEmail = user.email ? user.email.toLowerCase() : null;
    const senderPhone = normalizePhoneNumber(user.phoneNumber);

    if (
      (parsed.type === 'email' && senderEmail && parsed.normalized === senderEmail) ||
      (parsed.type === 'phone' && senderPhone && parsed.normalized === senderPhone)
    ) {
      toast({ variant: 'destructive', title: 'You cannot invite yourself.' });
      return;
    }

    const participants = Array.from(
      new Set([senderEmail, senderPhone, parsed.normalized].filter((v): v is string => Boolean(v)))
    );

    setIsInviteLoading(true);
    
    try {
      await addDoc(collection(db, 'invitations'), {
        senderUid: user.uid,
        senderName: user.name || user.email || formatPhoneNumber(user.phoneNumber) || 'Your partner',
        recipientEmail: parsed.type === 'email' ? parsed.normalized : null,
        recipientPhone: parsed.type === 'phone' ? parsed.normalized : null,
        recipientContact: parsed.display,
        recipientUid: null, 
        status: 'pending',
        createdAt: serverTimestamp(),
        participants,
      });
      
      toast({
        title: 'Invitation Sent!',
        description: `Your invitation has been created for ${parsed.display}. You can also text or copy the invite link below.`,
      });
      invitationForm.reset();
    } catch (error) {
      logAndToastError(error, 'onInviteSubmit', { title: 'Failed to send invitation', description: "This could be due to a network issue or security rules." });
    } finally {
      setIsInviteLoading(false);
    }
  }

  async function onProfileSubmit(values: z.infer<typeof ProfileSchema>) {
    if (!auth.currentUser) {
      toast({ variant: 'destructive', title: 'Not authenticated' });
      return;
    }
    
    setIsProfileLoading(true);
    try {
      const normalizedPhone = values.phoneNumber?.trim()
        ? normalizePhoneNumber(values.phoneNumber)
        : null;

      await updateProfile(auth.currentUser, { displayName: values.name });
      
      const userDocRef = doc(db, 'users', auth.currentUser.uid);
      await updateDoc(userDocRef, {
        name: values.name,
        phoneNumber: normalizedPhone,
      });
      
      if (user) {
          setUser({ ...user, name: values.name, phoneNumber: normalizedPhone });
      }

      toast({
        title: 'Profile Updated',
        description: 'Your profile details have been saved.',
      });
    } catch (error) {
       logAndToastError(error, 'onProfileSubmit', { title: 'Error updating profile' });
    } finally {
      setIsProfileLoading(false);
    }
  }
  
  const uploadProfilePhotoFile = async (file: File) => {
    if (!user || !auth.currentUser) return;
    setIsPhotoUploading(true);
    try {
        const filePath = `profile-pictures/${user.uid}/${Date.now()}-${file.name}`;
        const fileRef = storageRef(storage, filePath);
        await uploadBytes(fileRef, file);
        const photoURL = await getDownloadURL(fileRef);

        await updateProfile(auth.currentUser, { photoURL });
        
        const userDocRef = doc(db, 'users', user.uid);
        await updateDoc(userDocRef, { profilePictureUrl: photoURL });

        if (user) {
          setUser({ ...user, profilePictureUrl: photoURL });
        }

        toast({ title: 'Profile Photo Updated!', description: 'Your new photo has been saved.' });
    } catch (error: any) {
        let description = "Could not upload the photo. Please try again.";
        if (error.code === 'storage/unauthorized') {
            description = "Photo upload failed due to a permission issue. Please check your Firebase Storage rules are set up correctly."
        }
        logAndToastError(error, 'handlePhotoChange', { title: 'Upload Failed', description: description });
    } finally {
        setIsPhotoUploading(false);
    }
  };

  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files) return;
    const file = event.target.files[0];
    if (!file) return;
    await uploadProfilePhotoFile(file);
  };
  
  const handleAcceptInvitation = async () => {
    if (!receivedInvitation || !user) return;

    setIsAccepting(true);
    try {
        const result = await acceptPartnerInvitation(receivedInvitation.id, user);
        
        if (result.success) {
            toast({ title: "You're paired up!", description: result.message });
        } else {
            toast({ variant: 'destructive', title: 'Could Not Pair', description: result.message });
        }

    } catch (error) {
        logAndToastError(error, 'handleAcceptInvitation', {
          title: "Failed to Accept Invitation",
          description: "There was a problem finalizing the pairing process. Please make sure the updated Firestore rules are deployed."
        });
    } finally {
        setIsAccepting(false);
    }
  };
  
  const handleDeclineInvitation = async () => {
    if (!receivedInvitation) return;
    try {
      const invitationRef = doc(db, 'invitations', receivedInvitation.id);
      await updateDoc(invitationRef, { status: 'declined' });
      toast({ title: 'Invitation declined.' });
    } catch (error) {
      logAndToastError(error, 'handleDeclineInvitation', { title: 'Failed to decline invitation' });
    }
  };

  const handleCancelInvitation = async () => {
    if (!sentInvitation) return;
    setIsCancelling(true);
    try {
        await deleteDoc(doc(db, 'invitations', sentInvitation.id));
        toast({ title: 'Invitation cancelled.' });
    } catch (error) {
        logAndToastError(error, 'handleCancelInvitation', { title: 'Failed to cancel invitation' });
    } finally {
        setIsCancelling(false);
    }
  };

  const handleUnpair = async () => {
    if (!user || !user.uid || !user.partnerUid || !auth.currentUser) {
      toast({ variant: 'destructive', title: 'Cannot Unpair', description: 'You are not currently paired with anyone.' });
      return;
    }

    setIsUnpairing(true);
    try {
      const token = await auth.currentUser.getIdToken(true);
      const res = await fetch('/api/couple/unpair', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not unpair accounts.');
      }

      toast({
        title: 'Unpaired & Decoupled Safely',
        description: data.vaultCreated
          ? 'Your personal catalogs & reviews were preserved. Shared photos & chats were unlinked and locked in a 90-day reunion vault (old links revoked immediately).'
          : 'You are now unpaired. Your personal catalogs & reviews stay with you.',
      });
      await refreshVaultStatus();
    } catch (error) {
      logAndToastError(error, 'handleUnpair', { title: 'Failed to unpair.' });
    } finally {
      setIsUnpairing(false);
    }
  };

  const handleRequestRestoreVault = async () => {
    if (!auth.currentUser) return;
    setIsVaultActionLoading(true);
    try {
      const token = await auth.currentUser.getIdToken(true);
      const res = await fetch('/api/couple/vault', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not restore vault.');
      if (data.status === 'restored') {
        toast({
          title: 'Memories Restored!',
          description: 'Your shared posts, albums, and chat have been restored with fresh private links.',
        });
      } else {
        toast({
          title: 'Restore Requested',
          description: 'Waiting for your Schmoopie to confirm in their Account Settings before unlocking.',
        });
      }
      await refreshVaultStatus();
    } catch (error) {
      logAndToastError(error, 'handleRequestRestoreVault', { title: 'Restore Failed' });
    } finally {
      setIsVaultActionLoading(false);
    }
  };

  const handlePurgeVault = async (pairKey: string) => {
    if (!auth.currentUser) return;
    setIsVaultActionLoading(true);
    try {
      const token = await auth.currentUser.getIdToken(true);
      const res = await fetch(`/api/couple/vault?pairKey=${encodeURIComponent(pairKey)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete vault.');
      toast({
        title: 'Vault Permanently Deleted',
        description: 'All archived shared photos, posts, and messages have been irreversibly erased.',
      });
      await refreshVaultStatus();
    } catch (error) {
      logAndToastError(error, 'handlePurgeVault', { title: 'Delete Failed' });
    } finally {
      setIsVaultActionLoading(false);
    }
  };

  async function onDateSubmit(values: z.infer<typeof SignificantDateSchema>) {
    if (!user?.coupleId) {
        toast({ variant: 'destructive', title: 'You must be paired to add dates.' });
        return;
    }
    setIsSubmittingDate(true);
    try {
        await addDoc(collection(db, "significant_dates"), {
            title: values.title,
            date: new Date(values.date),
            coupleId: user.coupleId,
            createdAt: serverTimestamp(),
        });
        toast({ title: "Date added!", description: `${values.title} has been saved.` });
        dateForm.reset();
        setIsDateDialogOpen(false);
    } catch (error) {
        logAndToastError(error, 'onDateSubmit', { title: 'Failed to add date' });
    } finally {
        setIsSubmittingDate(false);
    }
  }

  async function handleDeleteDate(dateId: string) {
    try {
        await deleteDoc(doc(db, 'significant_dates', dateId));
        toast({ title: 'Date removed' });
    } catch (error) {
        logAndToastError(error, 'handleDeleteDate', { title: 'Failed to remove date' });
    }
  }

  // REBUILT: Robust account deletion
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
        const invitationsQuery = query(collection(db, 'invitations'), where('participants', 'array-contains-any', myIdentifiers));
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
  
      toast({ title: "Account Deleted", description: "Your account and all data have been permanently removed." });
      // The logout and redirect is handled by the auth state listener
  
    } catch (error: any) {
      let description = 'An error occurred while deleting your account.';
      if (error.code === 'auth/requires-recent-login') {
        description = 'This is a sensitive operation. Please log out and log back in before trying again.';
      }
      logAndToastError(error, 'handleDeleteAccount', { title: 'Failed to Delete Account', description });
    } finally {
      setIsDeletingAccount(false);
    }
  };
  
  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleLogout = async () => {
    try {
      clearGoogleDriveToken();
      await logout();
      router.replace('/');
    } catch (error) {
      logAndToastError(error, 'handleLogout', { title: 'Failed to log out' });
    }
  };

  const handleExport = async () => {
    if (!user) {
        toast({ variant: 'destructive', title: 'You must be logged in to export data.'});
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
              toast({ variant: 'destructive', title: 'Invalid File Type', description: 'Please select a valid JSON backup file.'});
              return;
          }
          setBackupFile(file);
          setIsConfirmOpen(true);
      }
  };

  const handleImport = async () => {
    if (!backupFile || !user?.uid) {
        toast({ variant: 'destructive', title: 'Could not start import process.'});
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
        if(importFileRef.current) {
            importFileRef.current.value = '';
        }
    }
  };

  const handleDriveBackup = async () => {
    if (!user) {
      toast({ variant: 'destructive', title: 'You must be logged in to back up to Google Drive.' });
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
      const message = error instanceof Error ? error.message : 'Could not back up to Google Drive.';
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
      const message = error instanceof Error ? error.message : 'Could not load backups from Google Drive.';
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
      const message = error instanceof Error ? error.message : 'Could not restore backup from Google Drive.';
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

  const getInviteUrl = (invitationId: string) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/signup?invite=${invitationId}`;
  };

  const handleCopyInviteLink = async (invitation: Invitation) => {
    const url = getInviteUrl(invitation.id);
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: 'Invite Link Copied!', description: 'Share this link with your partner so they can join and accept.' });
    } catch {
      toast({ title: 'Share this link', description: url });
    }
  };

  const handlePickContactForInvite = async () => {
    try {
      const picked = await pickContactForInvite();
      if (picked) {
        invitationForm.setValue('contact', picked.contact, { shouldValidate: true });
        toast({
          title: picked.name ? `Selected ${picked.name}` : 'Contact Selected',
          description: `Filled in ${picked.contact}.`,
        });
      }
    } catch (error) {
      logAndToastError(error, 'account:pickContact', {
        title: 'Could not open contacts',
        description: 'You can still enter their email or phone number directly.',
      });
    }
  };

  const handleNativeShareInvite = async (invitation: Invitation) => {
    try {
      const result = await shareInviteLink({
        url: getInviteUrl(invitation.id),
        recipientLabel:
          invitation.recipientContact ||
          invitation.recipientEmail ||
          formatPhoneNumber(invitation.recipientPhone),
      });
      if (result === 'shared') {
        toast({ title: 'Invite Shared!' });
      }
    } catch (error) {
      logAndToastError(error, 'account:shareInvite', {
        title: 'Could not open share sheet',
      });
    }
  };

  const getSmsHref = (invitation: Invitation) => {
    const url = getInviteUrl(invitation.id);
    const body = `Join me on Schmoopie! Sign up and accept my partner invite here: ${url}`;
    const phone = invitation.recipientPhone || '';
    return `sms:${phone}?&body=${encodeURIComponent(body)}`;
  };

  const userInitial = (user?.name || user?.email || user?.phoneNumber || '?').charAt(0).toUpperCase();

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Account Settings</h1>
      </div>
      <div className="max-w-4xl space-y-6">
        {reunionVault && (
          <Card className="schmoopie-glass border-primary/40 bg-primary/5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <ArchiveRestore className="h-5 w-5 text-primary" />
                Archived Memories Vault Found
              </CardTitle>
              <CardDescription>
                You and your partner have an archived vault from a previous pairing (auto-purges in {reunionVault.daysRemaining} day{reunionVault.daysRemaining === 1 ? '' : 's'}). Both of you must confirm to restore it with fresh private links.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs text-muted-foreground flex flex-wrap gap-3">
                <span>Posts: <strong>{reunionVault.counts.posts || 0}</strong></span>
                <span>Albums: <strong>{reunionVault.counts.albums || 0}</strong></span>
                <span>Messages: <strong>{reunionVault.counts.messages || 0}</strong></span>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={handleRequestRestoreVault}
                  disabled={isVaultActionLoading || reunionVault.iRequestedRestore}
                >
                  {isVaultActionLoading ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <ArchiveRestore className="h-4 w-4 mr-1.5" />
                  )}
                  {reunionVault.iRequestedRestore
                    ? 'Waiting for Partner to Confirm...'
                    : reunionVault.partnerRequestedRestore
                      ? 'Confirm & Restore Together'
                      : 'Request Mutual Restore'}
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="destructive" disabled={isVaultActionLoading}>
                      <Flame className="h-4 w-4 mr-1.5" />
                      Permanently Erase Vault
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Permanently Erase Archived Vault?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This irreversibly deletes all archived shared photos, albums, posts, and messages for both of you. It cannot be undone.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction
                        onClick={() => handlePurgeVault(reunionVault.pairKey)}
                        className="bg-destructive hover:bg-destructive/90"
                      >
                        Yes, Erase Forever
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </CardContent>
          </Card>
        )}

        {otherVaults.length > 0 && (
          <Card className="border-amber-500/30 bg-amber-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-5 w-5 text-amber-400" />
                Decoupled Media Vault ({otherVaults.length})
              </CardTitle>
              <CardDescription>
                Shared photos &amp; messages from a past pairing are unlinked (all old URLs revoked) and scheduled for automatic deletion. Either person can permanently erase them right now.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {otherVaults.map((v) => (
                <div
                  key={v.pairKey}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/50 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      Locked Vault · Auto-purges in {v.daysRemaining} day{v.daysRemaining === 1 ? '' : 's'}
                    </p>
                    <p className="text-muted-foreground">
                      {v.counts.posts || 0} posts · {v.counts.albums || 0} albums · {v.counts.messages || 0} messages
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" variant="destructive" disabled={isVaultActionLoading}>
                        <Flame className="h-3.5 w-3.5 mr-1.5" />
                        Erase Forever Now
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Irreversibly Erase Archived Media?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This permanently deletes every archived photo, album, post, and chat message in this vault from cloud storage right now. It can never be restored.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => handlePurgeVault(v.pairKey)}
                          className="bg-destructive hover:bg-destructive/90"
                        >
                          Yes, Erase Forever
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        <ConnectedSignInCard />
        <NotificationsSettingsCard />
      </div>
      <div className="grid gap-6 md:grid-cols-2 max-w-4xl">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="text-primary" />
              {user?.partnerUid ? 'Your Schmoopie' : 'Partner Invitation'}
            </CardTitle>
            <CardDescription>
              {user?.partnerUid
                ? 'Your account is linked with your partner.'
                : 'Invite your partner to start sharing your catalog.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {user?.partnerUid ? (
                partner ? (
                    <div className="flex items-center gap-4 min-w-0">
                        <Avatar className="h-16 w-16 shrink-0">
                        <AvatarImage
                            src={partner.profilePictureUrl ?? undefined}
                            alt="Partner's profile picture"
                        />
                        <AvatarFallback>
                            {(partner.name || partner.email || '?').charAt(0).toUpperCase()}
                        </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                        <p className="font-bold text-lg truncate">{partner.name}</p>
                        {partner.email && (
                          <p className="text-sm text-muted-foreground break-all">
                              {partner.email}
                          </p>
                        )}
                        {partner.phoneNumber && (
                          <p className="text-sm text-muted-foreground">
                              {formatPhoneNumber(partner.phoneNumber)}
                          </p>
                        )}
                        </div>
                    </div>
                ) : (
                    <Alert variant="destructive">
                    <AlertCircle className="h-4 w-4" />
                    <AlertTitle>Synchronization Error</AlertTitle>
                    <AlertDescription>
                        Could not load your partner's details. This can happen if your accounts are in an inconsistent state. Please use the button in the footer to unpair and then re-connect with your partner.
                    </AlertDescription>
                    </Alert>
                )
            ) : receivedInvitation ? (
              <Card className="bg-muted/50 p-4">
                <CardHeader className="p-2">
                  <CardTitle className="text-lg">Invitation Received!</CardTitle>
                  <CardDescription>
                    <span className="font-semibold">{receivedInvitation.senderName}</span> has invited you to be their Schmoopie.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-2 flex flex-wrap gap-2">
                  <Button onClick={handleAcceptInvitation} disabled={isAccepting}>
                    {isAccepting ? <Loader2 className="animate-spin" /> : <><UserCheck /> Accept</>}
                  </Button>
                  <Button variant="outline" onClick={handleDeclineInvitation} disabled={isAccepting}>
                    <ThumbsDown /> Decline
                  </Button>
                </CardContent>
              </Card>
            ) : sentInvitation ? (
              <Alert>
                  <div className="space-y-3">
                    <div className="flex justify-between items-start gap-2">
                        <div>
                            <AlertTitle>Invitation Pending</AlertTitle>
                            <AlertDescription>
                                An invitation has been sent to{' '}
                                <span className="font-semibold">
                                  {sentInvitation.recipientContact || sentInvitation.recipientEmail || formatPhoneNumber(sentInvitation.recipientPhone)}
                                </span>.
                            </AlertDescription>
                        </div>
                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 -mt-1 -mr-2 text-destructive/70 hover:text-destructive hover:bg-destructive/10">
                                    <Trash2 className="h-4 w-4" />
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>Cancel Invitation?</AlertDialogTitle>
                                    <AlertDialogDescription>
                                        This will withdraw your invitation to {sentInvitation.recipientContact || sentInvitation.recipientEmail || formatPhoneNumber(sentInvitation.recipientPhone)}. They will not be notified.
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>Keep It</AlertDialogCancel>
                                    <AlertDialogAction onClick={handleCancelInvitation} disabled={isCancelling}>
                                        {isCancelling ? <Loader2 className="animate-spin" /> : "Yes, Cancel"}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    </div>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {canNativeShare && (
                        <Button size="sm" variant="default" onClick={() => handleNativeShareInvite(sentInvitation)}>
                          <Share2 className="h-4 w-4 mr-1.5" />
                          Share Invite
                        </Button>
                      )}
                      <Button asChild size="sm" variant="outline">
                        <a href={getSmsHref(sentInvitation)}>
                          <MessageSquare className="h-4 w-4 mr-1.5" />
                          Text Invite
                        </a>
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleCopyInviteLink(sentInvitation)}>
                        <Copy className="h-4 w-4 mr-1.5" />
                        Copy Invite Link
                      </Button>
                    </div>
                  </div>
              </Alert>
            ) : (
              <Form {...invitationForm}>
                <form
                  onSubmit={invitationForm.handleSubmit(onInviteSubmit)}
                  className="space-y-4"
                >
                  <FormField
                    control={invitationForm.control}
                    name="contact"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Schmoopie&apos;s Email or Phone Number</FormLabel>
                        <div className="flex gap-2">
                          <FormControl>
                            <Input
                              type="text"
                              placeholder="partner@example.com or (414) 555-1234"
                              {...field}
                            />
                          </FormControl>
                          {canPickContact && (
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              title="Pick from Contacts"
                              onClick={handlePickContactForInvite}
                              disabled={isInviteLoading}
                            >
                              <Contact className="h-4 w-4" />
                              <span className="sr-only">Pick from Contacts</span>
                            </Button>
                          )}
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <Button type="submit" disabled={isInviteLoading}>
                    {isInviteLoading ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <>
                        <Send />
                        Send Invitation
                      </>
                    )}
                  </Button>
                </form>
              </Form>
            )}
          </CardContent>
          {user?.partnerUid && (
            <CardFooter className="border-t pt-6">
                <AlertDialog>
                    <AlertDialogTrigger asChild>
                        <Button variant="destructive" className="ml-auto">
                            <UserX className="w-4 h-4 mr-2" />
                            Unpair from Partner
                        </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                        <AlertDialogTitle>Safely Unpair &amp; Decouple?</AlertDialogTitle>
                        <AlertDialogDescription className="space-y-2">
                            <span className="block">
                              <strong>What you keep:</strong> Your personal restaurant, wine, cocktail, movie, check-in, and game logs stay with your account (independent of your ex&apos;s reviews).
                            </span>
                            <span className="block">
                              <strong>Privacy protection:</strong> Shared photos, albums, posts, and messages are immediately unlinked (all old media URLs stop working instantly) and locked in a 90-day server vault. They can only be restored if you both reunite and mutually confirm—otherwise they are automatically purged, and either of you can permanently erase them anytime.
                            </span>
                        </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleUnpair} disabled={isUnpairing} className="bg-destructive hover:bg-destructive/90">
                          {isUnpairing ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
                          Unpair Safely
                        </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </CardFooter>
          )}
        </Card>
        <Card>
          <Form {...profileForm}>
            <form onSubmit={profileForm.handleSubmit(onProfileSubmit)}>
              <CardHeader>
                <CardTitle>Your Profile</CardTitle>
                <CardDescription>Manage your account details.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-4">
                  <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handlePhotoChange}
                      className="hidden"
                      accept="image/png, image/jpeg, image/gif"
                  />
                  <Avatar className="h-16 w-16">
                    <AvatarImage
                      src={user?.profilePictureUrl ?? undefined}
                      alt="Your profile picture"
                    />
                    <AvatarFallback>{userInitial}</AvatarFallback>
                  </Avatar>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" onClick={() => setIsProfileCameraOpen(true)} disabled={isPhotoUploading}>
                        <Camera className="h-3.5 w-3.5 mr-1.5 text-primary" />
                        Take Selfie
                      </Button>
                      <Button type="button" variant="outline" size="sm" onClick={triggerFileInput} disabled={isPhotoUploading}>
                          {isPhotoUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Upload Photo'}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      JPG, GIF or PNG. 1MB max.
                    </p>
                  </div>
                </div>
                <FormField
                  control={profileForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Name</FormLabel>
                      <FormControl>
                        <Input placeholder="Your first and last name" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={profileForm.control}
                  name="phoneNumber"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Phone Number (Optional)</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            type="tel"
                            placeholder="(414) 555-1234"
                            className="pl-10"
                            {...field}
                            value={field.value ?? ''}
                          />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input value={user?.email ?? 'Not set (Phone sign-in)'} readOnly className="pl-10" />
                    </div>
                  </FormControl>
                </FormItem>
                <Button type="submit" className="w-full" disabled={isProfileLoading || isPhotoUploading}>
                  {isProfileLoading ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <>
                      <Save className="w-4 h-4 mr-2" />
                      Save Changes
                    </>
                  )}
                </Button>
              </CardContent>
            </form>
          </Form>
          <CardFooter className="border-t pt-6 flex flex-wrap justify-between items-center gap-3">
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="ghost"
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={isDeletingAccount}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete Account
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This action cannot be undone. This will permanently delete
                    your account, irreversibly erase all shared media vaults (cannot be restored), remove your Find My Schmoopie profile if any, and automatically unpair your partner (preserving their own personal reviews).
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
                      "Yes, Delete Account"
                    )}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button variant="destructive" onClick={handleLogout}>
              <LogOut className="w-4 h-4 mr-2" />
              Log Out
            </Button>
          </CardFooter>
        </Card>
      </div>

      <div className="max-w-4xl space-y-8">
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

        {user?.coupleId && (
            <Card>
                <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                        <CalendarDays className="text-primary" />
                        Significant Dates
                    </CardTitle>
                    <CardDescription>
                        Keep track of your special anniversaries, birthdays, and milestones.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {isDatesLoading ? (
                        <div className="flex justify-center items-center h-24">
                            <Loader2 className="h-8 w-8 animate-spin" />
                        </div>
                    ) : significantDates.length > 0 ? (
                        <ul className="space-y-4">
                            {significantDates.map((d) => (
                                <li key={d.id} className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
                                    <div>
                                        <p className="font-semibold">{d.title}</p>
                                        <p className="text-sm text-muted-foreground">{d.date ? format(d.date.toDate(), "PPP") : 'Date not available'}</p>
                                    </div>
                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            <Button variant="ghost" size="icon" className='h-8 w-8'>
                                                <Trash2 className="h-4 w-4 text-destructive/70 hover:text-destructive" />
                                            </Button>
                                        </AlertDialogTrigger>
                                        <AlertDialogContent>
                                            <AlertDialogHeader>
                                                <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                                <AlertDialogDescription>
                                                    This will permanently delete the date for "{d.title}".
                                                </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter>
                                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                <AlertDialogAction onClick={() => handleDeleteDate(d.id)}>Delete</AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <div className="text-center py-8">
                            <p className="text-muted-foreground">No significant dates added yet.</p>
                        </div>
                    )}
                </CardContent>
                <CardFooter>
                     <Dialog open={isDateDialogOpen} onOpenChange={setIsDateDialogOpen}>
                        <DialogTrigger asChild>
                            <Button className="ml-auto">
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Date
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Add a Significant Date</DialogTitle>
                                <DialogDescription>
                                    Add a new anniversary, birthday, or other milestone.
                                </DialogDescription>
                            </DialogHeader>
                            <Form {...dateForm}>
                                <form onSubmit={dateForm.handleSubmit(onDateSubmit)} className="space-y-4 py-4">
                                    <FormField
                                        control={dateForm.control}
                                        name="title"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Title</FormLabel>
                                                <FormControl>
                                                    <Input placeholder="e.g., Our Anniversary" {...field} />
                                                </FormControl>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <FormField
                                        control={dateForm.control}
                                        name="date"
                                        render={({ field }) => (
                                            <FormItem>
                                                <FormLabel>Date</FormLabel>
                                                <Popover>
                                                    <div className="relative flex items-center">
                                                        <FormControl>
                                                            <Input
                                                                placeholder="MM/DD/YYYY"
                                                                className="rounded-r-none"
                                                                {...field}
                                                                value={field.value || ''} 
                                                            />
                                                        </FormControl>
                                                        <PopoverTrigger asChild>
                                                            <Button
                                                                type="button"
                                                                variant={"outline"}
                                                                className="h-10 rounded-l-none border-l-0"
                                                            >
                                                                <CalendarDays className="h-4 w-4" />
                                                            </Button>
                                                        </PopoverTrigger>
                                                    </div>
                                                    <PopoverContent className="w-auto p-0">
                                                        <Calendar
                                                            mode="single"
                                                            selected={field.value && !isNaN(Date.parse(field.value)) ? new Date(field.value) : undefined}
                                                            onSelect={(date) =>
                                                                field.onChange(date ? format(date, "MM/dd/yyyy") : "")
                                                            }
                                                            initialFocus
                                                        />
                                                    </PopoverContent>
                                                </Popover>
                                                <FormMessage />
                                            </FormItem>
                                        )}
                                    />
                                    <DialogFooter>
                                        <Button type="submit" disabled={isSubmittingDate}>
                                            {isSubmittingDate && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                            Save Date
                                        </Button>
                                    </DialogFooter>
                                </form>
                            </Form>
                        </DialogContent>
                    </Dialog>
                </CardFooter>
            </Card>
        )}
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
                                    Last backup: <span className="font-mono text-foreground">{lastDriveBackup.name}</span>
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
                        <input type="file" ref={importFileRef} className="hidden" accept="application/json" onChange={handleFileSelect} />
                        <div className="flex flex-wrap gap-3">
                            <Button onClick={handleExport} variant="secondary" disabled={isExporting || isImporting || isDriveBackingUp}>
                                {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
                                Export to File
                            </Button>
                            <Button onClick={handleImportTrigger} variant="outline" disabled={isExporting || isImporting || isDriveBackingUp}>
                                {isImporting ? <Loader2 className="animate-spin" /> : <Upload />}
                                Import from File
                            </Button>
                        </div>
                    </div>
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
                        <p className="text-sm text-muted-foreground">Loading your Google Drive backups...</p>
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
                <Button variant="ghost" onClick={() => setIsDrivePickerOpen(false)}>Close</Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={isDriveRestoreConfirmOpen} onOpenChange={setIsDriveRestoreConfirmOpen}>
        <AlertDialogContent>
            <AlertDialogHeader>
                <AlertDialogTitle>Restore from Google Drive?</AlertDialogTitle>
                <AlertDialogDescription>
                    This action cannot be undone. This will permanently <span className="font-bold text-destructive">delete all of your current data</span> and replace it with <span className="font-mono">{selectedDriveBackup?.name}</span> from Google Drive.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setSelectedDriveBackup(null)}>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDriveRestoreConfirm} disabled={isImporting} className="bg-destructive hover:bg-destructive/90">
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
                    This action cannot be undone. This will permanently <span className="font-bold text-destructive">delete all of your current data</span> and replace it with the data from the backup file: <span className="font-mono">{backupFile?.name}</span>.
                </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
                <AlertDialogCancel onClick={() => setBackupFile(null)}>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleImport} disabled={isImporting} className="bg-destructive hover:bg-destructive/90">
                     {isImporting ? <Loader2 className="animate-spin" /> : 'Yes, Delete and Import'}
                </AlertDialogAction>
            </AlertDialogFooter>
        </AlertDialogContent>
    </AlertDialog>
      <CameraCaptureModal
        open={isProfileCameraOpen}
        onOpenChange={setIsProfileCameraOpen}
        onCapture={uploadProfilePhotoFile}
        defaultFacingMode="user"
        title="Take Profile Photo"
        description="Snap a fresh profile photo right from your camera."
      />
    </main>
  );
}
