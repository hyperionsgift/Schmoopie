import type { Metadata } from 'next';
import Link from 'next/link';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Mail, Trash2 } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Delete Account & Data',
  description: 'Instructions for permanently deleting your Schmoopie: Shared Moments account and personal data.',
};

export default function DeleteAccountPage() {
  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/70 bg-background/80 backdrop-blur-xl sticky top-0 z-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <SchmoopieLogo className="h-8 w-8" />
            <span className="font-headline text-lg font-bold">Schmoopie</span>
          </Link>
          <Button asChild variant="ghost" size="sm" className="rounded-full">
            <Link href="/">
              <ArrowLeft className="h-4 w-4 mr-1.5" />
              Home
            </Link>
          </Button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-2">
          <h1 className="font-headline text-3xl sm:text-4xl font-bold flex items-center gap-2.5">
            <Trash2 className="h-7 w-7 text-destructive" />
            Delete Your Account &amp; Data
          </h1>
          <p className="text-sm text-muted-foreground">
            You are always in full control of your Schmoopie account and memories.
          </p>
        </div>

        <Card className="schmoopie-glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-lg">Option 1: Delete Immediately Inside Schmoopie</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-foreground/90">
            <ol className="list-decimal pl-5 space-y-2">
              <li>Sign in to Schmoopie on the web, Android, or iOS app.</li>
              <li>Open <strong>Account Settings</strong> (recommended: download a JSON or Google Drive backup first if you want a personal copy).</li>
              <li>Scroll to the <strong>Danger Zone</strong> at the bottom and tap <strong>Delete Account</strong>.</li>
              <li>Confirm deletion—your Firebase Authentication credentials, profile document, and personal notifications are permanently deleted immediately.</li>
            </ol>
            <div className="pt-2">
              <Button asChild className="rounded-full">
                <Link href="/dashboard/account">Open Account Settings</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="schmoopie-glass rounded-2xl">
          <CardHeader>
            <CardTitle className="text-lg">Option 2: Request Deletion by Email</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-foreground/90">
            <p>
              If you cannot sign in to the app, email us from the address associated with your account and we will verify and permanently delete your account and associated data within 7 days.
            </p>
            <Button asChild variant="outline" className="rounded-full">
              <a href="mailto:info@arxgroup.co?subject=Schmoopie%20Account%20Deletion%20Request">
                <Mail className="h-4 w-4 mr-1.5" />
                Request Account Deletion
              </a>
            </Button>
            <p className="text-xs text-muted-foreground pt-1">
              Operated by{' '}
              <a
                href="https://arxgroup.co"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                The Arx Group LLC
              </a>{' '}
              · 1020 E Land Pl, Milwaukee, WI 53202
            </p>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
