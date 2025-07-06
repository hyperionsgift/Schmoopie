
'use client';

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
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useToast } from "@/hooks/use-toast";

export default function LoginPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    const logoutParam = searchParams.get('logout');
    if (logoutParam === 'true') {
      signOut(auth).then(() => {
        toast({ title: "Logged Out", description: "You have been successfully logged out." });
        // Clean the URL by removing the query parameter
        router.replace('/login', { scroll: false });
      }).catch((error) => {
        console.error("Error signing out:", error);
        toast({ variant: 'destructive', title: "Logout Failed", description: "An error occurred while logging out." });
      });
    }
  }, [searchParams, router, toast]);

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
        </CardContent>
      </Card>
    </div>
  );
}
