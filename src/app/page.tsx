import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { BrandHero } from '@/components/shared/brand-hero';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { MobileReturningUserRedirect } from '@/components/shared/mobile-returning-user-redirect';
import { CookiePreferencesButton } from '@/components/shared/cookie-preferences-button';
import { StoreDownloadBadges } from '@/components/shared/store-download-badges';

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <MobileReturningUserRedirect />
      <header className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex justify-between items-center gap-3">
          <Link
            href="/"
            className="flex items-center gap-2.5 font-bold text-xl sm:text-2xl text-foreground shrink-0"
          >
            <SchmoopieLogo className="h-8 w-8 sm:h-9 sm:w-9" />
            <span className="font-headline">Schmoopie</span>
          </Link>
          <ThemeSwitcher />
        </div>
      </header>
      <main className="flex-grow flex items-center py-8 sm:py-12">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-10 md:gap-12 items-center">
            <div className="text-center md:text-left">
              <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1 text-xs font-semibold text-primary mb-5">
                <Sparkles className="h-3.5 w-3.5" />
                Built for Couples · Open to Solo Explorers
              </div>
              <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-primary font-headline mb-4 leading-[1.08]">
                Share Every Moment.
                <br />
                Or Find Your Schmoopie.
              </h1>
              <p className="max-w-xl mx-auto md:mx-0 text-lg md:text-xl text-muted-foreground mb-7">
                A private home for couples to share daily moments, photo albums,
                date-night plans, wines, dining spots, movies, and game
                nights—all in one place built for two.
              </p>
              <div className="flex flex-wrap justify-center md:justify-start gap-3 sm:gap-4">
                <Button asChild size="lg" className="schmoopie-cta rounded-full px-7">
                  <Link href="/signup">Get Started for Free</Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-full px-7">
                  <Link href="/login">Log In</Link>
                </Button>
              </div>
              <StoreDownloadBadges />
              <div className="mt-7 max-w-xl mx-auto md:mx-0 rounded-2xl border border-border/70 bg-muted/30 px-4 py-3 text-left text-xs sm:text-sm text-muted-foreground leading-relaxed">
                <span className="font-semibold text-foreground">Flying solo?</span>{' '}
                Log the places, flavors, and movies you love, then opt into{' '}
                <span className="font-semibold text-primary">Find My Schmoopie</span>{' '}
                whenever you&apos;re ready to match by real taste. Discovery disappears
                automatically the moment you pair up.
              </div>
            </div>
            <BrandHero />
          </div>
        </div>
      </main>
      <footer className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center text-xs text-muted-foreground space-y-2">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
          <Link href="/privacy" className="hover:text-foreground transition-colors">
            Privacy Policy
          </Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-foreground transition-colors">
            Terms of Service
          </Link>
          <span>·</span>
          <Link href="/support" className="hover:text-foreground transition-colors">
            Support
          </Link>
          <span>·</span>
          <Link href="/delete-account" className="hover:text-foreground transition-colors">
            Delete Account
          </Link>
          <span>·</span>
          <CookiePreferencesButton />
        </div>
        <p>
          &copy; {new Date().getFullYear()} Schmoopie · Operated by{' '}
          <a
            href="https://arxgroup.co"
            target="_blank"
            rel="noopener noreferrer"
            className="hover:text-foreground underline underline-offset-4 transition-colors"
          >
            The Arx Group LLC
          </a>
          . All rights reserved.
        </p>
      </footer>
    </div>
  );
}
