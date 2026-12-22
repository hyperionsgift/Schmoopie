import type { Metadata } from 'next';
import Link from 'next/link';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'Terms governing use of Schmoopie: Shared Moments.',
};

export default function TermsOfServicePage() {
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
          <h1 className="font-headline text-3xl sm:text-4xl font-bold">Terms of Service</h1>
          <p className="text-sm text-muted-foreground">
            Effective Date: December 21, 2026 · Operated by The Arx Group LLC
          </p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-foreground/90">
          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">1. Acceptance of Terms</h2>
            <p>
              By creating an account or using Schmoopie: Shared Moments (&ldquo;Schmoopie&rdquo;), operated by{' '}
              <a
                href="https://arxgroup.co"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                The Arx Group LLC
              </a>
              , you agree to these Terms of Service and our{' '}
              <Link href="/privacy" className="text-primary underline">
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">2. Your Content &amp; Ownership</h2>
            <p>
              You retain full ownership of every photo, review, note, event, and message you upload to Schmoopie. You grant Schmoopie a limited license solely to store, display, back up, and sync your content for you and your paired partner.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">3. Acceptable Use</h2>
            <p>
              You agree not to use Schmoopie for unlawful, abusive, or harmful content, attempt to bypass security controls, or interfere with service availability. You may unpair from a partner or delete your account at any time.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">4. Third-Party Services</h2>
            <p>
              Optional integrations such as Google Sign-In, Google Drive Backup, Google Calendar Export, and Google Places Venue Info are provided subject to Google&apos;s applicable terms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">5. Disclaimers &amp; Contact</h2>
            <p>
              Schmoopie is provided &ldquo;as is&rdquo; by The Arx Group LLC without warranties of uninterrupted availability. We recommend using the built-in JSON or Google Drive Backup feature to keep personal copies of treasured memories. For support, visit our{' '}
              <Link href="/support" className="text-primary underline">
                Support Page
              </Link>{' '}
              or email{' '}
              <a href="mailto:info@arxgroup.co" className="text-primary underline">
                info@arxgroup.co
              </a>
              .
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
