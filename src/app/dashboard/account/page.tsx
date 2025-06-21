'use client';

import { useState } from 'react';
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
import { User, Mail, LogOut, Heart, Loader2, Send } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { PartnerInvitationSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

// Mock data - in a real app, this would come from a user context/store
const MOCK_USER = {
  name: 'Alex (Placeholder)',
  email: 'user@example.com',
  profilePictureUrl: null,
};
const MOCK_PARTNER = {
  name: 'Jordan (Placeholder)',
  email: 'partner@example.com',
  profilePictureUrl: 'https://placehold.co/100x100.png',
};

export default function AccountPage() {
  const [isLoading, setIsLoading] = useState(false);
  // 'pending', 'accepted', or null
  const [invitationStatus, setInvitationStatus] = useState<
    'pending' | 'accepted' | null
  >(null);
  const [inviteeEmail, setInviteeEmail] = useState<string | null>(null);
  const { toast } = useToast();

  const isPaired = invitationStatus === 'accepted';

  const form = useForm<z.infer<typeof PartnerInvitationSchema>>({
    resolver: zodResolver(PartnerInvitationSchema),
    defaultValues: {
      email: '',
    },
  });

  async function onSubmit(values: z.infer<typeof PartnerInvitationSchema>) {
    setIsLoading(true);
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
    form.reset();
    setIsLoading(false);
  }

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
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="space-y-4"
                >
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Partner&apos;s Email</FormLabel>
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
                  <Button type="submit" disabled={isLoading}>
                    {isLoading ? (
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
          <CardHeader>
            <CardTitle>Your Profile</CardTitle>
            <CardDescription>Manage your account details.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16">
                <AvatarImage
                  src={MOCK_USER.profilePictureUrl ?? undefined}
                  alt="Your profile picture"
                />
                <AvatarFallback>{MOCK_USER.name.charAt(0)}</AvatarFallback>
              </Avatar>
              <div>
                <Button variant="outline" size="sm">
                  Change Photo
                </Button>
                <p className="text-xs text-muted-foreground mt-2">
                  JPG, GIF or PNG. 1MB max.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-4">
              <User className="w-5 h-5 text-muted-foreground" />
              <p className="font-semibold">{MOCK_USER.name}</p>
            </div>
            <div className="flex items-center gap-4">
              <Mail className="w-5 h-5 text-muted-foreground" />
              <p className="text-muted-foreground">{MOCK_USER.email}</p>
            </div>
          </CardContent>
          <CardFooter className="border-t pt-6">
            <Button variant="destructive" className="ml-auto">
              <LogOut className="w-4 h-4 mr-2" />
              Log Out
            </Button>
          </CardFooter>
        </Card>
      </div>
    </main>
  );
}
