import type { Metadata } from 'next';
import Link from 'next/link';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ArrowLeft, Mail, ShieldCheck, Trash2 } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Support & Help',
  description: 'Get help with Schmoopie: Shared Moments, partner pairing, backups, and account management.',
};

export default function SupportPage() {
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

      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="space-y-2">
          <h1 className="font-headline text-3xl sm:text-4xl font-bold">Support &amp; Help</h1>
          <p className="text-muted-foreground">
            Need help with Schmoopie? We&apos;re here for you.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="schmoopie-glass rounded-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Mail className="h-5 w-5 text-primary" />
                Contact Support
              </CardTitle>
              <CardDescription>
                Questions, feedback, or bug reports—reach us directly by email.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              <Button asChild className="schmoopie-cta rounded-full">
                <a href="mailto:info@arxgroup.co?subject=Schmoopie%20Support">
                  Email info@arxgroup.co
                </a>
              </Button>
              <p className="text-xs text-muted-foreground">
                Operated by{' '}
                <a
                  href="https://arxgroup.co"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary underline"
                >
                  The Arx Group LLC
                </a>{' '}
                · (414) 455-4949
              </p>
            </CardContent>
          </Card>

          <Card className="schmoopie-glass rounded-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Trash2 className="h-5 w-5 text-destructive" />
                Account &amp; Data Deletion
              </CardTitle>
              <CardDescription>
                Learn how to export your data or permanently delete your Schmoopie account.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" className="rounded-full">
                <Link href="/delete-account">View Deletion Guide</Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        <Card className="schmoopie-glass rounded-2xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Common Questions
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm">
            <div>
              <p className="font-semibold">How do I link my phone number with my Google account?</p>
              <p className="text-muted-foreground mt-1">
                Sign into your account and open <strong>Account Settings → Connected Sign-In Methods</strong>. You can link your phone via SMS code or merge a separate phone login with a single verification email.
              </p>
            </div>
            <div>
              <p className="font-semibold">How do I pair with my partner?</p>
              <p className="text-muted-foreground mt-1">
                Go to <strong>Account Settings</strong> and invite your partner by email or phone number. Once they accept, your feed, albums, calendar, games, wines, cocktails, restaurants, and private chat sync automatically.
              </p>
            </div>
            <div>
              <p className="font-semibold">How do I sync a date night to Google or Apple Calendar?</p>
              <p className="text-muted-foreground mt-1">
                Open <strong>Our Calendar</strong>, select any event, and tap <strong>Push to Google Cal</strong> or <strong>Apple / Outlook (.ics)</strong>.
              </p>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
