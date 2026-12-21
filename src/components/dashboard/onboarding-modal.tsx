'use client';

import { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Camera, Contact, Heart, Loader2, Mail, Sparkles, User as UserIcon } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import { updateProfile } from 'firebase/auth';
import { addDoc, collection, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { formatPhoneNumber, normalizePhoneNumber, parseInviteContact } from '@/lib/phone';
import { pickContactForInvite, supportsContactPicker } from '@/lib/contacts';

function looksLikePhoneNumber(value?: string | null): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[\d\s()+-]+$/.test(trimmed);
}

export function OnboardingModal() {
  const { user, setUser } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const needsOnboarding = Boolean(
    user &&
      (user.onboardingCompleted === false ||
        (user.onboardingCompleted !== true && looksLikePhoneNumber(user.name)))
  );

  const [name, setName] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [partnerContact, setPartnerContact] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [canPickContact, setCanPickContact] = useState(false);

  useEffect(() => {
    setCanPickContact(supportsContactPicker());
  }, []);

  const handlePickContact = async () => {
    try {
      const picked = await pickContactForInvite();
      if (picked) {
        setPartnerContact(picked.contact);
        toast({
          title: picked.name ? `Selected ${picked.name}` : 'Contact Selected',
          description: `Filled in ${picked.contact}.`,
        });
      }
    } catch (error) {
      logAndToastError(error, 'onboarding:pickContact', {
        title: 'Could not open contacts',
        description: 'You can still type their email or phone number directly.',
      });
    }
  };

  if (!needsOnboarding || !user) {
    return null;
  }

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      toast({
        variant: 'destructive',
        title: 'Please enter your name',
        description: 'Name must be at least 2 characters.',
      });
      return;
    }

    const trimmedEmail = email.trim().toLowerCase();
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast({
        variant: 'destructive',
        title: 'Invalid Email',
        description: 'Please enter a valid email address or leave it blank.',
      });
      return;
    }

    const trimmedPartner = partnerContact.trim();
    const parsedPartner = trimmedPartner ? parseInviteContact(trimmedPartner) : null;
    if (trimmedPartner && !parsedPartner) {
      toast({
        variant: 'destructive',
        title: 'Invalid Partner Contact',
        description: 'Enter a valid email or phone number for your partner, or leave it blank for now.',
      });
      return;
    }

    setIsSaving(true);
    try {
      let profilePictureUrl = user.profilePictureUrl;
      if (photoFile) {
        const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const fileRef = storageRef(storage, `profile-pictures/${user.uid}/${Date.now()}-${safeName}`);
        await uploadBytes(fileRef, photoFile);
        profilePictureUrl = await getDownloadURL(fileRef);
      }

      if (auth.currentUser) {
        await updateProfile(auth.currentUser, {
          displayName: trimmedName,
          ...(profilePictureUrl ? { photoURL: profilePictureUrl } : {}),
        });
      }

      const finalEmail = user.email || trimmedEmail || null;
      const normalizedUserPhone = normalizePhoneNumber(user.phoneNumber);

      await setDoc(
        doc(db, 'users', user.uid),
        {
          uid: user.uid,
          name: trimmedName,
          email: finalEmail,
          phoneNumber: normalizedUserPhone,
          profilePictureUrl: profilePictureUrl || null,
          onboardingCompleted: true,
        },
        { merge: true }
      );

      let inviteSentTo: string | null = null;
      if (parsedPartner && !user.partnerUid) {
        const isSelf =
          (parsedPartner.type === 'email' && finalEmail && parsedPartner.normalized === finalEmail.toLowerCase()) ||
          (parsedPartner.type === 'phone' && normalizedUserPhone && parsedPartner.normalized === normalizedUserPhone);

        if (!isSelf) {
          const participants = Array.from(
            new Set(
              [finalEmail?.toLowerCase(), normalizedUserPhone, parsedPartner.normalized].filter(
                (v): v is string => Boolean(v)
              )
            )
          );
          await addDoc(collection(db, 'invitations'), {
            senderUid: user.uid,
            senderName: trimmedName,
            recipientEmail: parsedPartner.type === 'email' ? parsedPartner.normalized : null,
            recipientPhone: parsedPartner.type === 'phone' ? parsedPartner.normalized : null,
            recipientContact: parsedPartner.display,
            recipientUid: null,
            status: 'pending',
            createdAt: serverTimestamp(),
            participants,
          });
          inviteSentTo = parsedPartner.display;
        }
      }

      setUser({
        ...user,
        name: trimmedName,
        email: finalEmail,
        profilePictureUrl: profilePictureUrl || null,
        onboardingCompleted: true,
      });

      toast({
        title: `Welcome to Schmoopie, ${trimmedName.split(' ')[0]}!`,
        description: inviteSentTo
          ? `Your profile is set and an invite was created for ${inviteSentTo}.`
          : 'Your profile is all set.',
      });
    } catch (error) {
      logAndToastError(error, 'completeOnboarding', {
        title: 'Could not save profile',
        description: 'Please try again.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={needsOnboarding} onOpenChange={() => {}}>
      <DialogContent
        className="sm:max-w-md [&>button]:hidden"
        onPointerDownOutside={(e) => e.preventDefault()}
        onEscapeKeyDown={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-2xl">
            <Sparkles className="h-5 w-5 text-primary" />
            Welcome to Schmoopie!
          </DialogTitle>
          <DialogDescription>
            Let&apos;s finish setting up your profile
            {user.phoneNumber ? ` for ${formatPhoneNumber(user.phoneNumber)}` : ''}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleCompleteOnboarding} className="space-y-5 py-2">
          <div className="flex items-center gap-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png, image/jpeg, image/gif, image/webp"
              className="hidden"
              onChange={handlePhotoSelect}
            />
            <Avatar className="h-16 w-16">
              <AvatarImage src={photoPreview ?? user.profilePictureUrl ?? undefined} alt="Profile preview" />
              <AvatarFallback className="text-lg">
                {(name.trim() || '?').charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSaving}
              >
                <Camera className="h-4 w-4 mr-1.5" />
                {photoPreview ? 'Change Photo' : 'Add Photo (Optional)'}
              </Button>
              <p className="text-xs text-muted-foreground mt-1">
                Shown alongside your ratings and reviews.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="onboarding-name">Your Name</Label>
            <div className="relative">
              <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                id="onboarding-name"
                placeholder="e.g., Marc Powell"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="pl-9"
                autoFocus
                disabled={isSaving}
                required
              />
            </div>
          </div>

          {!user.email && (
            <div className="space-y-2">
              <Label htmlFor="onboarding-email">Email Address (Optional)</Label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  id="onboarding-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="pl-9"
                  disabled={isSaving}
                />
              </div>
              <p className="text-xs text-muted-foreground">
                Handy if your partner invites you by email instead of phone.
              </p>
            </div>
          )}

          {!user.partnerUid && (
            <div className="space-y-2 border-t pt-4">
              <Label htmlFor="onboarding-partner" className="flex items-center gap-1.5">
                <Heart className="h-4 w-4 text-primary" />
                Invite Your Partner Now (Optional)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="onboarding-partner"
                  placeholder="partner@example.com or (414) 555-1234"
                  value={partnerContact}
                  onChange={(e) => setPartnerContact(e.target.value)}
                  disabled={isSaving}
                />
                {canPickContact && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    title="Pick from Contacts"
                    onClick={handlePickContact}
                    disabled={isSaving}
                  >
                    <Contact className="h-4 w-4" />
                    <span className="sr-only">Pick from Contacts</span>
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                You can also invite or text them a link later from Account Settings.
              </p>
            </div>
          )}

          <DialogFooter>
            <Button type="submit" className="w-full" disabled={isSaving || name.trim().length < 2}>
              {isSaving ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                'Save & Get Started'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
