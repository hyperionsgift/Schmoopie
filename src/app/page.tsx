import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { Heart } from 'lucide-react';
import { BrandHero } from '@/components/shared/brand-hero';
import { ThemeSwitcher } from '@/components/shared/theme-switcher';

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <header className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex justify-between items-center gap-2">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold text-xl sm:text-2xl text-foreground shrink-0"
          >
            <div className="schmoopie-cta flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl shrink-0">
              <Heart className="h-4 w-4 fill-current" />
            </div>
            <span className="font-headline">Schmoopie</span>
          </Link>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeSwitcher />
            <Button asChild variant="ghost" size="sm" className="rounded-full px-2.5 sm:px-4 text-xs sm:text-sm">
              <Link href="/login">Log In</Link>
            </Button>
            <Button asChild size="sm" className="schmoopie-cta rounded-full px-3 sm:px-5 text-xs sm:text-sm">
              <Link href="/signup">Sign Up</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-grow flex items-center py-12">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-2 gap-12 items-center">
            <div className="text-center md:text-left">
              <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight text-primary font-headline mb-4">
                Share Moments,
                <br />
                Create Memories.
              </h1>
              <p className="max-w-xl mx-auto md:mx-0 text-lg md:text-xl text-muted-foreground mb-8">
                Schmoopie is your private space to catalog every shared sip,
                bite, and experience. From fine wines to your next movie night,
                build your story together.
              </p>
              <div className="flex justify-center md:justify-start gap-4">
                <Button asChild size="lg" className="schmoopie-cta rounded-full px-7">
                  <Link href="/signup">Get Started for Free</Link>
                </Button>
                <Button asChild size="lg" variant="outline" className="rounded-full px-7">
                  <Link href="/login">Log In</Link>
                </Button>
              </div>
            </div>
            <BrandHero />
          </div>
        </div>
      </main>
      <footer className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center text-muted-foreground">
        <p>&copy; {new Date().getFullYear()} Schmoopie. All rights reserved.</p>
      </footer>
    </div>
  );
}
