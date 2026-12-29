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
            Effective Date: December 22, 2026 · Operated by The Arx Group LLC
          </p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-foreground/90">
          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">1. Acceptance of Terms</h2>
            <p>
              By creating an account or using Schmoopie (&ldquo;Schmoopie&rdquo;), operated by{' '}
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
              . If we make material updates, we will notify you and ask you to review and accept the updated terms before continuing to use the app.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">2. Eligibility &amp; Accounts</h2>
            <p>
              You must be at least 13 years old (or 16 where required by applicable law) to create a Schmoopie account, and you must be at least <strong>18 years old</strong> to opt into <strong>Find My Schmoopie</strong> discovery and matchmaking features. You are responsible for keeping your sign-in credentials secure and accurate.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">3. Your Content &amp; Ownership</h2>
            <p>
              You retain full ownership of every photo, review, note, event, and message you upload to Schmoopie. You grant The Arx Group LLC a limited license solely to host, store, display, back up, and sync your content for you, your explicitly paired partner, and—only if you opt in—the specific profile items you choose to share in Find My Schmoopie.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">4. Find My Schmoopie (Optional Discovery &amp; Safety)</h2>
            <p>
              Find My Schmoopie is a strictly opt-in feature available only to unpaired adults (18+) who choose to enable discovery. Only the bio details, taste signals, and photos you explicitly opt in are shown to potential matches, and all discovery features are automatically hidden the moment you pair with a partner.
            </p>
            <p>
              We have zero tolerance for objectionable content, harassment, hate speech, impersonation, spam, or non-consensual or intimate imagery. You can block or report any user directly inside the app at any time—blocking immediately removes that user and their content from your feed and deletes any active match chat. Our moderation team reviews all safety reports within 24 hours, removes violating content, and suspends or permanently terminates offending accounts. The Arx Group LLC does not conduct criminal background checks on users—please use sound personal judgment and meet in public spaces if you ever meet a match in person.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">5. Safe Unpair &amp; Decoupled Media Vault</h2>
            <p>
              You may unpair from a partner at any time in <strong>Profile</strong>. When you unpair, your individual catalogs and reviews (wines, cocktails, restaurants, check-ins, movies, and game logs) remain with your account. To prevent misuse of shared memories, shared photos, albums, posts, and messages are immediately unlinked (all previous media URLs are revoked) and placed in a locked 90-day vault. Archived memories can only be restored if both partners reunite and mutually confirm; otherwise they are automatically purged after 90 days. Either partner may permanently erase the vault immediately at any time, and deleting your account irreversibly purges your vaults.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">6. Acceptable Use</h2>
            <p>
              You agree not to use Schmoopie for unlawful, abusive, or harmful content, attempt to bypass security controls, scrape user data, or interfere with service availability. You may delete your account at any time in <strong>Settings &rarr; Danger Zone</strong>.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">7. Third-Party Services</h2>
            <p>
              Optional integrations such as Google Sign-In, Google Drive Backup, Google Calendar Export, Google Places Venue Info, push notification services, and GIF search are provided subject to each provider&apos;s applicable terms.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">8. Disclaimers &amp; Contact</h2>
            <p>
              Schmoopie is provided &ldquo;as is&rdquo; by The Arx Group LLC without warranties of uninterrupted availability. We recommend using the built-in JSON or Google Drive Backup feature in <strong>Settings</strong> to keep personal copies of your catalogs. For support, visit our{' '}
              <Link href="/support" className="text-primary underline">
                Support Page
              </Link>
              , email{' '}
              <a href="mailto:info@arxgroup.co" className="text-primary underline">
                info@arxgroup.co
              </a>
              , or write to The Arx Group LLC, 1020 E Land Pl, Milwaukee, WI 53202.
            </p>
          </section>
        </div>
      </main>
    </div>
  );
}
