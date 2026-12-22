import type { Metadata } from 'next';
import Link from 'next/link';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'How Schmoopie collects, protects, and lets you control your private couples data.',
};

export default function PrivacyPolicyPage() {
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
          <h1 className="font-headline text-3xl sm:text-4xl font-bold">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground">
            Effective Date: December 21, 2026 · Operated by The Arx Group LLC
          </p>
        </div>

        <div className="space-y-6 text-sm leading-relaxed text-foreground/90">
          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">1. Private by Design</h2>
            <p>
              Schmoopie: Shared Moments (&ldquo;Schmoopie&rdquo;), operated by{' '}
              <a
                href="https://arxgroup.co"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                The Arx Group LLC
              </a>
              , is built as a private space for you and your paired partner. Your posts, photos, albums, wine/cocktail/restaurant logs, games, calendar events, and messages are stored securely in Google Firebase and restricted via strict access rules so only you and your explicitly linked partner can view them.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">2. Information We Collect</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li><strong>Account Information:</strong> Your display name, email address, phone number (if using SMS sign-in or partner invites), and optional profile photo.</li>
              <li><strong>User-Created Content:</strong> Moments posts, photo albums, tasting notes, dining logs, movie watchlists, game scores, calendar events, to-dos, and private couple messages.</li>
              <li><strong>Optional Device Permissions:</strong>
                <ul className="list-disc pl-5 mt-1 space-y-1">
                  <li><em>Camera &amp; Photos:</em> Used only when you choose to upload photos or scan wine labels, menus, or score sheets.</li>
                  <li><em>Location (Optional):</em> Used only when you tap &ldquo;Use My Location&rdquo; to find nearby restaurants, venues, or movie theaters. We do not track background location.</li>
                  <li><em>Contacts (Optional):</em> Used only if you choose a partner from your phone&apos;s native Contact Picker; we never upload your address book.</li>
                  <li><em>Notifications (Optional):</em> Used only when enabled to alert you to partner messages, calendar invites, and shared moments.</li>
                </ul>
              </li>
              <li><strong>Analytics:</strong> We use privacy-safe Google Analytics 4 (with IP anonymization and no personal message content) to understand feature usage and improve app reliability.</li>
            </ul>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">3. Google API Services (Drive &amp; Calendar)</h2>
            <p>
              If you choose to back up your data to Google Drive or post a Schmoopie date-night event to Google Calendar, Schmoopie accesses only the specific files it creates (<code>drive.file</code>) or events you explicitly push (<code>calendar.events</code>). Schmoopie&apos;s use and transfer of information received from Google APIs adheres to the{' '}
              <a
                href="https://developers.google.com/terms/api-services-user-data-policy"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                Google API Services User Data Policy
              </a>
              , including the Limited Use requirements. We never sell Google user data or use it for advertising.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">4. AI Features</h2>
            <p>
              When you choose to scan a wine label, cocktail menu, restaurant photo, or Gin Rummy score sheet, that image is processed via Google Gemini AI solely to extract the structured text fields for your log.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">5. Data Retention &amp; Account Deletion</h2>
            <p>
              You can export a full JSON backup or permanently delete your account and associated personal data at any time from <strong>Account Settings</strong> inside the app, or view our{' '}
              <Link href="/delete-account" className="text-primary underline">
                Account Deletion Guide
              </Link>
              .
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">6. Children&apos;s Privacy</h2>
            <p>
              Schmoopie is not directed to individuals under the age of 13 (or 16 where applicable by law), and we do not knowingly collect personal information from children.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="font-headline text-xl font-bold text-foreground">7. Contact Us</h2>
            <p>
              Questions about privacy or your data? Reach{' '}
              <a
                href="https://arxgroup.co"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline"
              >
                The Arx Group LLC
              </a>{' '}
              anytime via our{' '}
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
