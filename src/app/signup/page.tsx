'use client';

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import AuthForm from "@/components/auth/auth-form";
import { BrandHero } from "@/components/shared/brand-hero";
import { SchmoopieLogo } from "@/components/shared/schmoopie-logo";
import { Heart } from "lucide-react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

function InviteBanner() {
  const searchParams = useSearchParams();
  const hasInvite = Boolean(searchParams.get("invite"));
  if (!hasInvite) return null;

  return (
    <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3 text-xs text-primary">
      <Heart className="h-4 w-4 shrink-0 fill-primary/20 mt-0.5" />
      <span>
        You&apos;ve been invited to Schmoopie! Sign up using the email or phone number your partner invited, then accept on your Account page.
      </span>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 p-4">
      <Card className="w-full max-w-md shadow-xl overflow-hidden">
        <BrandHero compact />
        <CardHeader className="text-center pt-6">
          <Link
            href="/"
            className="flex items-center justify-center gap-2.5 font-bold text-3xl text-primary mb-2"
          >
            <SchmoopieLogo className="h-9 w-9 shrink-0 shadow-sm" />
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
          <Suspense fallback={null}>
            <InviteBanner />
          </Suspense>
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
          <p className="mt-3 text-center text-[11px] text-muted-foreground leading-relaxed">
            By creating an account, you agree to our{" "}
            <Link href="/terms" className="text-primary hover:underline">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="text-primary hover:underline">
              Privacy Policy
            </Link>
            .
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
