import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { Wine } from 'lucide-react';
import Image from 'next/image';

export default function Home() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <header className="container mx-auto px-4 sm:px-6 lg:px-8 py-4">
        <div className="flex justify-between items-center">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold text-2xl text-primary"
          >
            <Wine className="h-8 w-8" />
            <span className="font-headline">Schmoopie</span>
          </Link>
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost">
              <Link href="/login">Log In</Link>
            </Button>
            <Button asChild>
              <Link href="/signup">Sign Up</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-grow flex items-center">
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
                <Button asChild size="lg">
                  <Link href="/signup">Get Started for Free</Link>
                </Button>
              </div>
            </div>
            <div className="relative h-64 md:h-96">
              <Image
                src="https://placehold.co/600x400/5C4B88/F9F9FA.png"
                alt="An illustration representing shared moments: wine, food, and movies."
                fill
                className="object-cover rounded-xl shadow-2xl"
                data-ai-hint="wine movie"
              />
            </div>
          </div>
        </div>
      </main>
      <footer className="container mx-auto px-4 sm:px-6 lg:px-8 py-6 text-center text-muted-foreground">
        <p>&copy; {new Date().getFullYear()} Schmoopie. All rights reserved.</p>
      </footer>
    </div>
  );
}
