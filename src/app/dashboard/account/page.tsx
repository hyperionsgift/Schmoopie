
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
import { Mail, LogOut, Heart, Loader2, Send, Save, UserX, UserCheck, ThumbsDown } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PartnerInvitationSchema, ProfileSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useUser, type User } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import { updateProfile, signOut } from 'firebase/auth';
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

type Invitation = {
  id: string;
  senderUid: string;
  senderName: string;
  recipientEmail: string;
  status: 'pending' | 'accepted' | 'declined';
};

export default function AccountPage() {
  const [isInviteLoading, setIsInviteLoading] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const [isAccepting, setIsAccepting] = useState(false);
  const [partner, setPartner] = useState<User | null>(null);
  const [sentInvitation, setSentInvitation] = useState<Invitation | null>(null);
  const [receivedInvitation, setReceivedInvitation] = useState<Invitation | null>(null);
  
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

  useEffect(() => {
    if (user) {
      profileForm.reset({ name: user.name ?? '' });
    }
  }, [user, profileForm]);
  
  useEffect(() => {
    if (!user) return;

    // 1. Listen for partner data if paired
    if (user.coupleId) {
      const usersRef = collection(db, "users");
      const partnerQuery = query(
        usersRef,
        where("coupleId", "==", user.coupleId),
        where("uid", "!=", user.uid),
        limit(1)
      );
      const unsubscribe = onSnapshot(partnerQuery, (snapshot) => {
        if (!snapshot.empty) {
          const partnerData = snapshot.docs[0].data() as User;
          setPartner(partnerData);
        } else {
          setPartner(null);
        }
      }, (error) => {
        console.error("Error fetching partner data:", error);
        toast({ variant: 'destructive', title: 'Error fetching partner data', description: 'Please check your connection and security rules.' });
      });
      return unsubscribe;
    } else {
      // Not paired, so clear partner and listen for invitations
      setPartner(null);

      // 2. Listen for invitations sent *by me*
      const sentInvitesQuery = query(
        collection(db, "invitations"),
        where("senderUid", "==", user.uid),
        where("status", "==", "pending"),
        limit(1)
      );
      const unsubSent = onSnapshot(sentInvitesQuery, (snapshot) => {
        if (!snapshot.empty) {
          setSentInvitation(snapshot.docs[0].data() as Invitation);
        } else {
          setSentInvitation(null);
        }
      }, (error) => {
        console.error("Error fetching sent invitations:", error);
      });

      // 3. Listen for invitations sent *to me*
      const receivedInvitesQuery = query(
        collection(db, "invitations"),
        where("recipientUid", "==", user.uid),
        where("status", "==", "pending"),
        limit(1)
      );
      const unsubReceived = onSnapshot(receivedInvitesQuery, (snapshot) => {
        if (!snapshot.empty) {
          const invitation = { id: snapshot.docs[0].id, ...snapshot.docs[0].data() } as Invitation;
          setReceivedInvitation(invitation);
        } else {
          setReceivedInvitation(null);
        }
      }, (error) => {
        console.error("Error fetching received invitations:", error);
      });

      return () => {
        unsubSent();
        unsubReceived();
      };
    }
  }, [user, toast]);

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
      if (recipient.coupleId) {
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
        const batch = writeBatch(db);
        const newCoupleRef = doc(collection(db, "couples"));
        const coupleId = newCoupleRef.id;

        const senderRef = doc(db, "users", receivedInvitation.senderUid);
        batch.update(senderRef, { coupleId });

        const currentUserRef = doc(db, "users", user.uid);
        batch.update(currentUserRef, { coupleId });

        const invitationRef = doc(db, "invitations", receivedInvitation.id);
        batch.update(invitationRef, { status: "accepted" });

        await batch.commit();

        toast({ title: "You're paired up!", description: `You are now connected with ${receivedInvitation.senderName}.` });
    } catch (error) {
        console.error("Error accepting invitation:", error);
        toast({ variant: "destructive", title: "Failed to accept invitation" });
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
    if (!user || !user.coupleId || !partner) return;
    
    try {
        const batch = writeBatch(db);

        const currentUserRef = doc(db, "users", user.uid);
        batch.update(currentUserRef, { coupleId: null });

        const partnerRef = doc(db, "users", partner.uid);
        batch.update(partnerRef, { coupleId: null });

        await batch.commit();

        toast({ title: "Unpaired Successfully", description: "You are no longer connected to your partner." });
    } catch (error) {
        console.error("Error unpairing:", error);
        toast({ variant: "destructive", title: "Failed to unpair." });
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

  const userInitial = user?.name ? user.name.charAt(0).toUpperCase() : '?';

  return (
    <main className="flex-1 p-4 md:p-8 space-y-4">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Account Settings</h1>
      </div>
      <div className="grid gap-6 md:grid-cols-2 max-w-4xl">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Heart className="text-primary" />
              {partner ? 'Your Schmoopie' : 'Partner Invitation'}
            </CardTitle>
            <CardDescription>
              {partner
                ? 'Your account is linked with your partner.'
                : 'Invite your partner to start sharing your catalog.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {partner ? (
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage
                    src={partner.profilePictureUrl ?? undefined}
                    alt="Partner's profile picture"
                  />
                  <AvatarFallback>
                    {partner.name ? partner.name.charAt(0) : '?'}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-bold text-lg">{partner.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {partner.email}
                  </p>
                </div>
              </div>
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
          {partner && (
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
                            This will unlink your accounts and you will stop sharing all items.
                            This action cannot be undone, but you can invite them again later.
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
          <CardFooter className="border-t pt-6">
            <Button variant="destructive" className="ml-auto" onClick={handleLogout}>
              <LogOut className="w-4 h-4 mr-2" />
              Log Out
            </Button>
          </CardFooter>
        </Card>
      </div>
    </main>
  );
}
