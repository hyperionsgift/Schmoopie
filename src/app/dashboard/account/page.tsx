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
import { Mail, LogOut, Heart, Loader2, Send, Save } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PartnerInvitationSchema, ProfileSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { useUser } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import { updateProfile, signOut } from 'firebase/auth';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { doc, updateDoc } from 'firebase/firestore';
import { useRouter } from 'next/navigation';

// Mock data for partner - in a real app, this would come from a user context/store
const MOCK_PARTNER = {
  name: 'Jordan (Placeholder)',
  email: 'partner@example.com',
  profilePictureUrl: 'https://placehold.co/100x100.png',
};

export default function AccountPage() {
  const [isInviteLoading, setIsInviteLoading] = useState(false);
  const [isProfileLoading, setIsProfileLoading] = useState(false);
  const [isPhotoUploading, setIsPhotoUploading] = useState(false);
  const { user, setUser } = useUser();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // 'pending', 'accepted', or null
  const [invitationStatus, setInvitationStatus] = useState<
    'pending' | 'accepted' | null
  >(null);
  const [inviteeEmail, setInviteeEmail] = useState<string | null>(null);
  const { toast } = useToast();

  const isPaired = invitationStatus === 'accepted';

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

  async function onInviteSubmit(values: z.infer<typeof PartnerInvitationSchema>) {
    setIsInviteLoading(true);
    setInviteeEmail(values.email);

    // Simulate calling the sendPartnerInvitation Firebase Function
    await new Promise((resolve) => setTimeout(resolve, 1500));

    // In a real app, you'd handle the function's response.
    // We'll simulate the "request_sent" status.
    setInvitationStatus('pending');
    toast({
      title: 'Invitation Sent!',
      description: `Your invitation has been sent to ${values.email}.`,
    });
    invitationForm.reset();
    setIsInviteLoading(false);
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
              {isPaired ? 'Your Schmoopie' : 'Partner Invitation'}
            </CardTitle>
            <CardDescription>
              {isPaired
                ? 'Your account is linked with your partner.'
                : 'Invite your partner to start sharing your catalog.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {isPaired ? (
              <div className="flex items-center gap-4">
                <Avatar className="h-16 w-16">
                  <AvatarImage
                    src={MOCK_PARTNER.profilePictureUrl ?? undefined}
                    alt="Partner's profile picture"
                  />
                  <AvatarFallback>
                    {MOCK_PARTNER.name.charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-bold text-lg">{MOCK_PARTNER.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {MOCK_PARTNER.email}
                  </p>
                </div>
              </div>
            ) : invitationStatus === 'pending' ? (
              <Alert>
                <AlertTitle>Invitation Pending</AlertTitle>
                <AlertDescription>
                  An invitation has been sent to{' '}
                  <span className="font-semibold">{inviteeEmail}</span>. They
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
          {!isPaired && (
            <CardFooter>
              <p className="text-xs text-muted-foreground">
                Once they accept, your accounts will be linked.
              </p>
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
                    <Button variant="outline" size="sm" onClick={triggerFileInput} disabled={isPhotoUploading}>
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
