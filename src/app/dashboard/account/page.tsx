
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
import { Mail, LogOut, Heart, Loader2, Send, Save, UserX, UserCheck, ThumbsDown, CalendarDays, PlusCircle, Trash2, AlertCircle, Download, Upload, AlertTriangle } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PartnerInvitationSchema, ProfileSchema, SignificantDateSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useUser, type User } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import { updateProfile, signOut, deleteUser } from 'firebase/auth';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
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
import { useRouter } from 'next/navigation';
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
import { exportData } from '@/ai/flows/export-data';
import { importData } from '@/ai/flows/import-data';


type Invitation = {
  id: string;
  senderUid: string;
  senderName: string;
  recipientEmail: string; // Stored as lowercase
  recipientUid: string | null;
  status: 'pending' | 'accepted' | 'declined';
  participants: string[]; // Stored as lowercase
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
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  
  const { user, setUser } = useUser();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importFileRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const invitationForm = useForm<z.infer<typeof PartnerInvitationSchema>>({
    resolver: zodResolver(PartnerInvitationSchema),
    defaultValues: {
      email: '',
    },
  });

  const profileForm = useForm<z.infer<typeof ProfileSchema>>({
    resolver: zodResolver(ProfileSchema),
    defaultValues: {
      name: user?.name ?? '',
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
      profileForm.reset({ name: user.name ?? '' });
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

  useEffect(() => {
    if (user?.uid && user.email && !user.partnerUid) {
        const userEmail = user.email.toLowerCase();

        // Listener for invitations SENT BY the current user
        const sentQuery = query(
            collection(db, 'invitations'),
            where('senderUid', '==', user.uid),
            where('status', '==', 'pending')
        );
        const unsubSent = onSnapshot(sentQuery, (snapshot) => {
            const sent = snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Invitation;
            setSentInvitation(sent);
        }, (error) => {
            logAndToastError(error, "fetchSentInvitations", { title: "Error fetching sent invitations" });
        });

        // Listener for invitations RECEIVED BY the current user
        const receivedQuery = query(
            collection(db, 'invitations'),
            where('recipientEmail', '==', userEmail),
            where('status', '==', 'pending')
        );
        const unsubReceived = onSnapshot(receivedQuery, (snapshot) => {
            const received = snapshot.empty ? null : { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Invitation;
            
            if (received && user.uid && !received.recipientUid) {
                // Claim the invitation by setting our UID on it if it's not already set
                updateDoc(doc(db, 'invitations', received.id), { recipientUid: user.uid })
                    .catch(err => {
                        logAndToastError(err, 'claimInvitation', { title: 'Error Claiming Invitation' });
                    });
            }
            setReceivedInvitation(received);

        }, (error) => {
            logAndToastError(error, "fetchReceivedInvitations", { title: "Error fetching received invitations" });
        });

        return () => {
            unsubSent();
            unsubReceived();
        };
    } else {
        setSentInvitation(null);
        setReceivedInvitation(null);
    }
  }, [user, logAndToastError]);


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
      datesData.sort((a, b) => a.date.toMillis() - b.date.toMillis());
      setSignificantDates(datesData);
      setIsDatesLoading(false);
    }, (error) => {
      logAndToastError(error, "fetchSignificantDates", { title: 'Error fetching dates' });
      setIsDatesLoading(false);
    });

    return () => unsubscribe();
  }, [user?.coupleId, logAndToastError]);

  async function onInviteSubmit(values: z.infer<typeof PartnerInvitationSchema>) {
    if (!user || !user.email) {
      toast({ variant: 'destructive', title: 'You must be logged in.' });
      return;
    }
    if (user.partnerUid) {
      toast({ variant: 'destructive', title: 'You are already paired with a partner.' });
      return;
    }
    
    const senderEmail = user.email.toLowerCase();
    const recipientEmail = values.email.toLowerCase();

    if (recipientEmail === senderEmail) {
      toast({ variant: 'destructive', title: 'You cannot invite yourself.' });
      return;
    }
    setIsInviteLoading(true);
    
    try {
      await addDoc(collection(db, 'invitations'), {
        senderUid: user.uid,
        senderName: user.name,
        recipientEmail: recipientEmail,
        recipientUid: null, 
        status: 'pending',
        createdAt: serverTimestamp(),
        participants: [senderEmail, recipientEmail],
      });
      
      toast({
        title: 'Invitation Sent!',
        description: `Your invitation has been sent to ${values.email}.`,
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
      await updateProfile(auth.currentUser, { displayName: values.name });
      
      const userDocRef = doc(db, 'users', auth.currentUser.uid);
      await updateDoc(userDocRef, { name: values.name });
      
      if (user) {
          setUser({ ...user, name: values.name });
      }

      toast({
        title: 'Profile Updated',
        description: 'Your name has been successfully changed.',
      });
    } catch (error) {
       logAndToastError(error, 'onProfileSubmit', { title: 'Error updating profile' });
    } finally {
      setIsProfileLoading(false);
    }
  }
  
  const handlePhotoChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files || !user || !auth.currentUser) return;
    const file = event.target.files[0];
    if (!file) return;

    setIsPhotoUploading(true);
    try {
        const filePath = `profile-pictures/${user.uid}/${file.name}`;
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
  
  const handleAcceptInvitation = async () => {
    if (!user || !receivedInvitation || !receivedInvitation.recipientUid) return;

    if (user.partnerUid) {
        toast({ variant: 'destructive', title: 'Already Paired', description: 'You are already paired with someone.' });
        return;
    }

    setIsAccepting(true);
    const partnerUid = receivedInvitation.senderUid;
    try {
        const partnerDocRef = doc(db, 'users', partnerUid);
        const partnerDocSnap = await getDoc(partnerDocRef);

        if (!partnerDocSnap.exists() || partnerDocSnap.data().partnerUid) {
            toast({ variant: 'destructive', title: 'Invitation No Longer Valid', description: 'The sender is already paired with someone else.' });
            await deleteDoc(doc(db, 'invitations', receivedInvitation.id));
            setIsAccepting(false);
            return;
        }

        const coupleId = doc(collection(db, "couples")).id;
        
        const batch = writeBatch(db);

        const senderRef = doc(db, "users", partnerUid);
        batch.update(senderRef, { coupleId, partnerUid: user.uid });

        const currentUserRef = doc(db, "users", user.uid);
        batch.update(currentUserRef, { coupleId, partnerUid: partnerUid });

        const invitationRef = doc(db, "invitations", receivedInvitation.id);
        batch.update(invitationRef, { status: "accepted" });
        
        const notificationRef = doc(collection(db, 'notifications'));
        batch.set(notificationRef, {
            recipientUid: partnerUid,
            senderUid: user.uid,
            senderName: user.name || user.email,
            type: "partner",
            message: `accepted your Schmoopie invitation! You are now paired.`,
            link: '/dashboard/account',
            isRead: false,
            createdAt: serverTimestamp(),
        });
        
        await batch.commit();
        
        toast({ title: "You're paired up!", description: `You are now connected with ${receivedInvitation.senderName}.` });

    } catch (error) {
        logAndToastError(error, 'handleAcceptInvitation', {
          title: "Failed to Accept Invitation",
          description: "There was a problem finalizing the pairing process. This could be a permission issue or a network problem."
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
    if (!user || !user.uid || !user.partnerUid) {
        toast({ variant: "destructive", title: "Cannot Unpair", description: "You are not currently paired with anyone." });
        return;
    }
    
    try {
        const batch = writeBatch(db);
        
        const currentUserRef = doc(db, "users", user.uid);
        batch.update(currentUserRef, { coupleId: null, partnerUid: null });

        const partnerRef = doc(db, "users", user.partnerUid);
        batch.update(partnerRef, { coupleId: null, partnerUid: null });
        
        await batch.commit();
        
        toast({ 
          title: "Unpaired Successfully", 
          description: "You and your partner are now unlinked.",
        });

    } catch (error) {
        logAndToastError(error, 'handleUnpair', { title: "Failed to unpair." });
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

  const handleDeleteAccount = async () => {
    const firebaseUser = auth.currentUser;
    if (!firebaseUser || !user) {
      toast({ variant: 'destructive', title: 'Authentication Error' });
      return;
    }

    setIsDeletingAccount(true);

    try {
      // First, unpair the partner if one exists.
      if (user.partnerUid) {
        try {
          const partnerDocRef = doc(db, 'users', user.partnerUid);
          await updateDoc(partnerDocRef, { coupleId: null, partnerUid: null });
        } catch (partnerError) {
          // Log that the partner unpair failed, but proceed with deletion.
          logAndToastError(partnerError, 'handleDeleteAccount:unpairPartner', {
            title: 'Partner Unpair Failed',
            description: 'Could not update partner during deletion. The account deletion will proceed.',
          });
        }
      }

      // Delete the user's document from Firestore.
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      await deleteDoc(userDocRef);
      
      // Finally, delete the user from Firebase Authentication.
      await deleteUser(firebaseUser);

      toast({ title: "Account Deleted", description: "Your account and all data have been removed." });
      router.push('/login');

    } catch (error: any) {
      let description = 'An error occurred while deleting your account.';
      if (error.code === 'auth/requires-recent-login') {
        description = 'This is a sensitive operation. Please log out and log back in before trying again.';
      }
      logAndToastError(error, 'handleDeleteAccount', { title: 'Failed to Delete Account', description });
      setIsDeletingAccount(false);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      router.push('/login');
    } catch (error) {
      logAndToastError(error, 'handleLogout', { title: 'Logout Failed' });
    }
  };

  const handleExport = async () => {
    if (!user?.coupleId) {
        toast({ variant: 'destructive', title: 'Could not determine your couple ID.'});
        return;
    }
    setIsExporting(true);
    try {
        const backupJson = await exportData({ coupleId: user.coupleId });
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
          if (file.type !== 'application/json') {
              toast({ variant: 'destructive', title: 'Invalid File Type', description: 'Please select a valid JSON backup file.'});
              return;
          }
          setBackupFile(file);
          setIsConfirmOpen(true);
      }
  };

  const handleImport = async () => {
    if (!backupFile || !user?.coupleId || !user.uid) {
        toast({ variant: 'destructive', title: 'Could not start import process.'});
        return;
    }
    setIsImporting(true);
    setIsConfirmOpen(false);

    try {
        const backupJson = await backupFile.text();
        const result = await importData({
            coupleId: user.coupleId,
            userId: user.uid,
            backupJson
        });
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

  const userInitial = (user?.name || user?.email || '?').charAt(0).toUpperCase();

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Account Settings</h1>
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
                    <div className="flex items-center gap-4">
                        <Avatar className="h-16 w-16">
                        <AvatarImage
                            src={partner.profilePictureUrl ?? undefined}
                            alt="Partner's profile picture"
                        />
                        <AvatarFallback>
                            {(partner.name || partner.email || '?').charAt(0).toUpperCase()}
                        </AvatarFallback>
                        </Avatar>
                        <div>
                        <p className="font-bold text-lg">{partner.name}</p>
                        <p className="text-sm text-muted-foreground">
                            {partner.email}
                        </p>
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
                  <div className="flex justify-between items-start">
                      <div>
                          <AlertTitle>Invitation Pending</AlertTitle>
                          <AlertDescription>
                              An invitation has been sent to{' '}
                              <span className="font-semibold">{sentInvitation.recipientEmail}</span>.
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
                                      This will withdraw your invitation to {sentInvitation.recipientEmail}. They will not be notified.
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
              </Alert>
            ) : (
              <Form {...invitationForm}>
                <form
                  onSubmit={invitationForm.handleSubmit(onInviteSubmit)}
                  className="space-y-4"
                >
                  <FormField
                    control={invitationForm.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Schmoopie&apos;s Email</FormLabel>
                        <FormControl>
                          <Input
                            type="email"
                            placeholder="partner@example.com"
                            {...field}
                          />
                        </FormControl>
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
                        <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will unlink your account from your partner's. This action cannot be undone, but you can always re-invite them.
                        </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleUnpair}>Unpair</AlertDialogAction>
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
                  <div>
                    <Button type="button" variant="outline" size="sm" onClick={triggerFileInput} disabled={isPhotoUploading}>
                        {isPhotoUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Change Photo'}
                    </Button>
                    <p className="text-xs text-muted-foreground mt-2">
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
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input value={user?.email ?? 'Loading...'} readOnly className="pl-10" />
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
          <CardFooter className="border-t pt-6 flex justify-between items-center">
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
                    your account and all associated data. Your partner will be automatically unpaired.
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

      {user?.coupleId && (
        <div className="max-w-4xl space-y-8">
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
            <Card>
                <CardHeader>
                    <CardTitle>Data Management</CardTitle>
                    <CardDescription>
                        Export your memories for safekeeping or import them into a new build.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                     <Alert variant="destructive">
                        <AlertTriangle className="h-4 w-4" />
                        <AlertTitle>Warning</AlertTitle>
                        <AlertDescription>
                           Importing data is a destructive action. It will first <span className="font-bold">delete all existing data</span> for you and your partner before restoring from the backup file. Use with caution.
                        </AlertDescription>
                    </Alert>
                    <input type="file" ref={importFileRef} className="hidden" accept="application/json" onChange={handleFileSelect} />
                     <div className="flex flex-wrap gap-4">
                        <Button onClick={handleExport} disabled={isExporting || isImporting}>
                            {isExporting ? <Loader2 className="animate-spin" /> : <Download />}
                            Export All Data
                        </Button>
                        <Button onClick={handleImportTrigger} variant="outline" disabled={isExporting || isImporting}>
                             {isImporting ? <Loader2 className="animate-spin" /> : <Upload />}
                            Import from Backup
                        </Button>
                     </div>
                </CardContent>
            </Card>
        </div>
      )}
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
    </main>
  );
}
