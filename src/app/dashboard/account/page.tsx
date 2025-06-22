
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
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Mail, LogOut, Heart, Loader2, Send, Save, UserX, UserCheck, ThumbsDown, CalendarDays, PlusCircle, Trash2, Calendar as CalendarIcon, AlertCircle } from 'lucide-react';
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
  limit,
  deleteDoc,
  type Timestamp,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';

type Invitation = {
  id: string;
  senderUid: string;
  senderName: string;
  recipientEmail: string;
  status: 'pending' | 'accepted' | 'declined';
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
  const [partner, setPartner] = useState<User | null>(null);
  const [sentInvitation, setSentInvitation] = useState<Invitation | null>(null);
  const [receivedInvitation, setReceivedInvitation] = useState<Invitation | null>(null);
  const [significantDates, setSignificantDates] = useState<SignificantDate[]>([]);
  const [isDatesLoading, setIsDatesLoading] = useState(true);
  const [isSubmittingDate, setIsSubmittingDate] = useState(false);
  const [isDateDialogOpen, setIsDateDialogOpen] = useState(false);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  
  const { user, setUser } = useUser();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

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
      date: undefined,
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
        console.error("Error fetching partner data:", error);
        toast({ variant: "destructive", title: "Error fetching partner data", description: "Please check your connection and security rules."});
        setPartner(null);
      });
      return () => unsubscribe();
    } else {
      setPartner(null);
    }
  }, [user?.partnerUid, toast]);

  useEffect(() => {
    if (user && !user.coupleId) {
      const sentInvitesQuery = query(
        collection(db, 'invitations'),
        where('senderUid', '==', user.uid),
        where('status', '==', 'pending'),
        limit(1)
      );
      const unsubscribe = onSnapshot(sentInvitesQuery, (snapshot) => {
        if (!snapshot.empty) {
          setSentInvitation({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Invitation);
        } else {
          setSentInvitation(null);
        }
      }, (error) => {
        console.error("Error fetching sent invitations:", error);
      });
      return () => unsubscribe();
    } else {
       setSentInvitation(null);
    }
  }, [user?.uid, user?.coupleId]);

  useEffect(() => {
    if (user && !user.coupleId) {
      const receivedInvitesQuery = query(
        collection(db, 'invitations'),
        where('recipientUid', '==', user.uid),
        where('status', '==', 'pending'),
        limit(1)
      );
      const unsubscribe = onSnapshot(receivedInvitesQuery, (snapshot) => {
        if (!snapshot.empty) {
          setReceivedInvitation({ id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Invitation);
        } else {
          setReceivedInvitation(null);
        }
      }, (error) => {
        console.error("Error fetching received invitations:", error);
      });
      return () => unsubscribe();
    } else {
      setReceivedInvitation(null);
    }
  }, [user?.uid, user?.coupleId]);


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
      console.error("Error fetching significant dates:", error);
      toast({ variant: 'destructive', title: 'Error fetching dates' });
      setIsDatesLoading(false);
    });

    return () => unsubscribe();
  }, [user?.coupleId, toast]);

  async function onInviteSubmit(values: z.infer<typeof PartnerInvitationSchema>) {
    if (!user || !user.email) {
      toast({ variant: 'destructive', title: 'You must be logged in.' });
      return;
    }
    if (values.email === user.email) {
      toast({ variant: 'destructive', title: 'You cannot invite yourself.' });
      return;
    }
    setIsInviteLoading(true);
    
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('email', '==', values.email), limit(1));
      const querySnapshot = await getDocs(q);

      if (querySnapshot.empty) {
        toast({ variant: 'destructive', title: 'User not found', description: 'No user exists with that email address.' });
        return;
      }
      
      const recipient = querySnapshot.docs[0].data();
      if (recipient.coupleId || recipient.partnerUid) {
        toast({ variant: 'destructive', title: 'User already paired', description: 'This user is already in a partnership.' });
        return;
      }
      
      await addDoc(collection(db, 'invitations'), {
        senderUid: user.uid,
        senderName: user.name,
        recipientEmail: values.email,
        recipientUid: recipient.uid,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      
      toast({
        title: 'Invitation Sent!',
        description: `Your invitation has been sent to ${values.email}.`,
      });
      invitationForm.reset();
    } catch (error) {
      console.error('Error sending invitation:', error);
      toast({ variant: 'destructive', title: 'Failed to send invitation' });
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
       toast({
        variant: 'destructive',
        title: 'Error updating profile',
        description: 'Could not update your profile. Please try again.',
      });
      console.error('Profile update error:', error);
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
    } catch (error) {
        console.error("Error uploading profile photo:", error);
        toast({ variant: 'destructive', title: 'Upload Failed', description: 'Could not update your profile photo.' });
    } finally {
        setIsPhotoUploading(false);
    }
  };
  
  const handleAcceptInvitation = async () => {
    if (!user || !receivedInvitation) return;
    setIsAccepting(true);

    try {
        const coupleId = doc(collection(db, "couples")).id;
        const partnerUid = receivedInvitation.senderUid;
        
        const batch = writeBatch(db);

        const senderRef = doc(db, "users", partnerUid);
        batch.update(senderRef, { coupleId, partnerUid: user.uid });

        const currentUserRef = doc(db, "users", user.uid);
        batch.update(currentUserRef, { coupleId, partnerUid: partnerUid });

        const invitationRef = doc(db, "invitations", receivedInvitation.id);
        batch.update(invitationRef, { status: "accepted" });
        
        await batch.commit();

        toast({ title: "You're paired up!", description: `You are now connected with ${receivedInvitation.senderName}.` });
    } catch (error) {
        console.error("Error accepting invitation:", error);
        toast({ variant: "destructive", title: "Failed to accept invitation", description: "Please check your Firestore rules and connection."});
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
      console.error('Error declining invitation:', error);
      toast({ variant: 'destructive', title: 'Failed to decline invitation' });
    }
  };

  const handleUnpair = async () => {
    if (!user) {
      toast({ variant: "destructive", title: "Cannot Unpair", description: "You are not logged in." });
      return;
    }
    
    try {
      // Prioritize unpairing the current user.
      const currentUserRef = doc(db, "users", user.uid);
      await updateDoc(currentUserRef, { coupleId: null, partnerUid: null });

      // Then, attempt to unpair the partner. This might fail if permissions are wrong
      // or the accounts are in a weird state, but it won't block the user from unpairing themselves.
      if (user.partnerUid) {
        try {
          const partnerRef = doc(db, "users", user.partnerUid);
          await updateDoc(partnerRef, { coupleId: null, partnerUid: null });
        } catch (partnerError) {
           console.error("Could not unpair partner, but you have been unpaired.", partnerError);
        }
      }

      toast({ 
        title: "Unpaired Successfully", 
        description: "Your account is now unlinked. Your partner may need to do the same to fully reset the connection.",
        duration: 8000
      });
      
    } catch (error) {
        console.error("Error during unpairing:", error);
        toast({ variant: "destructive", title: "Failed to unpair.", description: "A problem occurred while unlinking your account. Please try again." });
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
            date: values.date,
            coupleId: user.coupleId,
            createdAt: serverTimestamp(),
        });
        toast({ title: "Date added!", description: `${values.title} has been saved.` });
        dateForm.reset();
        setIsDateDialogOpen(false);
    } catch (error) {
        console.error('Error adding date:', error);
        toast({ variant: 'destructive', title: 'Failed to add date' });
    } finally {
        setIsSubmittingDate(false);
    }
  }

  async function handleDeleteDate(dateId: string) {
    try {
        await deleteDoc(doc(db, 'significant_dates', dateId));
        toast({ title: 'Date removed' });
    } catch (error) {
        console.error('Error removing date:', error);
        toast({ variant: 'destructive', title: 'Failed to remove date' });
    }
  }

  const handleDeleteAccount = async () => {
    if (!auth.currentUser || !user) {
        toast({ variant: 'destructive', title: 'Authentication Error' });
        return;
    }
    setIsDeletingAccount(true);

    try {
        const currentUser = auth.currentUser;
        
        // Step 1: Attempt to unpair the partner first, without using a batch.
        // This makes the process more resilient if accounts are in a weird state.
        if (user.partnerUid) {
            try {
                const partnerDocRef = doc(db, 'users', user.partnerUid);
                await updateDoc(partnerDocRef, { coupleId: null, partnerUid: null });
            } catch (partnerError) {
                console.error("Could not update partner during account deletion. This is okay, the primary account will still be deleted.", partnerError);
            }
        }
        
        // Step 2: Delete the current user's Firestore document.
        const userDocRef = doc(db, 'users', currentUser.uid);
        await deleteDoc(userDocRef);

        // Step 3: Finally, delete the user from Firebase Auth.
        await deleteUser(currentUser);
        
        toast({ title: "Account Deleted", description: "Your account and all data have been removed." });
        router.push('/login');

    } catch (error: any) {
        console.error("Error deleting account:", error);
        let description = 'An error occurred while deleting your account.';
        if (error.code === 'auth/requires-recent-login') {
            description = 'This is a sensitive operation. Please log out and log back in before trying again.';
        }
        toast({ variant: 'destructive', title: 'Failed to Delete Account', description, duration: 8000 });
    } finally {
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
      console.error("Error signing out: ", error);
      toast({ variant: 'destructive', title: 'Logout Failed' });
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
              {user?.coupleId ? 'Your Schmoopie' : 'Partner Invitation'}
            </CardTitle>
            <CardDescription>
              {user?.coupleId
                ? 'Your account is linked with your partner.'
                : 'Invite your partner to start sharing your catalog.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {user?.coupleId ? (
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
                <AlertTitle>Invitation Pending</AlertTitle>
                <AlertDescription>
                  An invitation has been sent to{' '}
                  <span className="font-semibold">{sentInvitation.recipientEmail}</span>. They
                  need to accept it from their account.
                </AlertDescription>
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
          {user?.coupleId && (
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
                            This will unlink your account from your partner's. To fully reset the connection, your partner may need to unpair from their account as well. This action cannot be undone.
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
                    <Button variant="ghost" className="text-destructive hover:bg-destructive/10 hover:text-destructive">
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete Account
                    </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                    <AlertDialogDescription>
                        This action cannot be undone. This will permanently delete your
                        account and all associated data. If you are paired, your partner's
                        account will be unlinked.
                    </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                        onClick={handleDeleteAccount}
                        disabled={isDeletingAccount}
                        className={buttonVariants({ variant: "destructive" })}
                    >
                        {isDeletingAccount ? <Loader2 className="animate-spin" /> : "Delete Account"}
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
        <div className="max-w-4xl">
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

                                        <p className="text-sm text-muted-foreground">{format(d.date.toDate(), "PPP")}</p>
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
                                            <FormItem className="flex flex-col">
                                                <FormLabel>Date</FormLabel>
                                                <Popover>
                                                    <PopoverTrigger asChild>
                                                        <FormControl>
                                                            <Button
                                                                variant={"outline"}
                                                                className={cn(
                                                                    "w-full pl-3 text-left font-normal",
                                                                    !field.value && "text-muted-foreground"
                                                                )}
                                                            >
                                                                {field.value ? (
                                                                    format(field.value, "PPP")
                                                                ) : (
                                                                    <span>Pick a date</span>
                                                                )}
                                                                <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                                            </Button>
                                                        </FormControl>
                                                    </PopoverTrigger>
                                                    <PopoverContent className="w-auto p-0" align="start">
                                                        <Calendar
                                                            mode="single"
                                                            selected={field.value}
                                                            onSelect={field.onChange}
                                                            disabled={(date) =>
                                                                date > new Date() || date < new Date("1900-01-01")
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
        </div>
      )}
    </main>
  );

    

    