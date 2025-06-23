import AuthForm from "@/components/auth/auth-form";
import { Wine } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md shadow-xl overflow-hidden">
        <div className="relative aspect-[16/10] w-full">
            <Image
                src="https://firebasestorage.googleapis.com/v0/b/schmoopie-shared-moments.appspot.com/o/assets%2Flogin-hero.png?alt=media"
                alt="An illustration representing shared moments: wine, food, and movies."
                fill
                className="object-cover"
                data-ai-hint="couple love lineart"
            />
        </div>
        <CardHeader className="text-center pt-6">
          <Link
            href="/"
            className="flex items-center justify-center gap-2 font-bold text-3xl text-primary mb-2"
          >
            <Wine className="h-9 w-9" />
            <span className="font-headline">Schmoopie</span>
          </Link>
          <CardTitle className="font-headline text-2xl">
            Create Your Account
          </CardTitle>
          <CardDescription>
            Start cataloging your shared moments together.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm mode="signup" />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-primary hover:underline"
            >
              Log in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
