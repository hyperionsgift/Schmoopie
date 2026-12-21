'use client';

import AuthForm from "@/components/auth/auth-form";
import { BrandHero } from "@/components/shared/brand-hero";
import { SchmoopieLogo } from "@/components/shared/schmoopie-logo";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function LoginPage() {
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
          <CardTitle className="font-headline text-2xl">Welcome Back</CardTitle>
          <CardDescription>
            Log in to continue your shared journey.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <AuthForm mode="login" />
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Don&apos;t have an account?{" "}
            <Link
              href="/signup"
              className="font-medium text-primary hover:underline"
            >
              Sign up
            </Link>
          </p>
          <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-center gap-2.5 text-xs text-muted-foreground">
            <Link href="/privacy" className="hover:text-foreground">Privacy Policy</Link>
            <span>·</span>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
            <span>·</span>
            <Link href="/support" className="hover:text-foreground">Support</Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
