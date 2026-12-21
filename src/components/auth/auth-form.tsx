
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  onAuthStateChanged,
  AuthErrorCodes,
} from "firebase/auth";
import { auth, db, googleProvider } from "@/lib/firebase";
import { doc, setDoc, serverTimestamp, getDoc } from "firebase/firestore";


import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { LoginSchema, SignUpSchema } from "@/lib/schemas";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Separator } from "../ui/separator";
import { logError } from "@/lib/error-logger";

interface AuthFormProps {
  mode: "login" | "signup";
}

const GoogleIcon = () => (
    <svg viewBox="0 0 48 48" className="h-5 w-5">
      <path fill="#FFC107" d="M43.611,20.083H42V20H24v8h11.303c-1.649,4.657-6.08,8-11.303,8c-6.627,0-12-5.373-12-12c0-6.627,5.373-12,12-12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C12.955,4,4,12.955,4,24c0,11.045,8.955,20,20,20c11.045,0,20-8.955,20-20C44,22.659,43.862,21.35,43.611,20.083z"></path>
      <path fill="#FF3D00" d="M6.306,14.691l6.571,4.819C14.655,15.108,18.961,12,24,12c3.059,0,5.842,1.154,7.961,3.039l5.657-5.657C34.046,6.053,29.268,4,24,4C16.318,4,9.656,8.337,6.306,14.691z"></path>
      <path fill="#4CAF50" d="M24,44c5.166,0,9.86-1.977,13.409-5.192l-6.19-5.238C29.211,35.091,26.715,36,24,36c-5.222,0-9.619-3.317-11.283-7.946l-6.522,5.025C9.505,39.556,16.227,44,24,44z"></path>
      <path fill="#1976D2" d="M43.611,20.083H42V20H24v8h11.303c-0.792,2.237-2.231,4.166-4.087,5.571l6.19,5.238C42.022,35.462,44,30.038,44,24C44,22.659,43.862,21.35,43.611,20.083z"></path>
    </svg>
);


export default function AuthForm({ mode }: AuthFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    setIsHydrated(true);
  }, []);

  const formSchema = mode === "login" ? LoginSchema : SignUpSchema;
  type FormValues = {
    name?: string;
    email: string;
    password: string;
  };

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      name: "",
      email: "",
      password: "",
    },
  });

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      if (firebaseUser) {
        router.replace('/dashboard');
      }
    });
    return () => unsubscribe();
  }, [router]);

  async function onSubmit(values: FormValues) {
    setIsLoading(true);
    
    try {
      if (mode === 'signup') {
        const signUpValues = values as z.infer<typeof SignUpSchema>;
        const userCredential = await createUserWithEmailAndPassword(auth, signUpValues.email, signUpValues.password);
        
        const firebaseUser = userCredential.user;
        if (firebaseUser) {
          await updateProfile(firebaseUser, {
            displayName: signUpValues.name,
          });

          await setDoc(doc(db, "users", firebaseUser.uid), {
            uid: firebaseUser.uid,
            name: signUpValues.name,
            email: signUpValues.email,
            createdAt: serverTimestamp(),
            coupleId: null,
            partnerUid: null,
            profilePictureUrl: null,
            preferences: {
              enableNotifications: true,
              theme: 'light'
            }
          });
        }
      } else {
        await signInWithEmailAndPassword(auth, values.email, values.password);
      }
      
      toast({
        title: mode === "signup" ? "Account Created!" : "Login Successful!",
        description: "Welcome to Schmoopie.",
      });
      router.replace('/dashboard');

    } catch (error: any) {
      let title = "An error occurred";
      let description = "Please try again.";
      const context = mode === 'signup' ? 'auth:signup' : 'auth:login';

      if (error.code) {
        switch (error.code) {
          case AuthErrorCodes.INVALID_EMAIL:
            title = "Invalid Email";
            description = "Please enter a valid email address.";
            break;
          case AuthErrorCodes.EMAIL_EXISTS:
            title = "Email Already in Use";
            description = "An account with this email already exists. Please log in.";
            break;
          case AuthErrorCodes.WEAK_PASSWORD:
            title = "Weak Password";
            description = "Your password should be at least 6 characters long.";
            break;
          case 'auth/user-not-found':
          case 'auth/wrong-password':
          case 'auth/invalid-credential':
             title = "Invalid Credentials";
             description = "The email or password you entered is incorrect.";
             break;
          case 'auth/operation-not-allowed':
             title = "Sign-In Method Disabled";
             description = "Email/Password sign-in is not enabled in Firebase Authentication yet. Try signing in with Google or enable Email/Password in the Firebase Console.";
             break;
          case 'permission-denied':
             title = "Firestore Rules Error";
             description = "Could not create user profile. Please ensure your Firestore security rules allow new user documents to be created.";
             break;
          default:
            title = "Authentication Failed";
            description = "An unexpected error occurred. Please try again.";
        }
      }
      
      const currentUrl = typeof window !== 'undefined' ? window.location.href : 'URL not available';
      logError(error, null, context, currentUrl);
      toast({ variant: 'destructive', title, description });

    } finally {
      setIsLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setIsGoogleLoading(true);
    try {
        const result = await signInWithPopup(auth, googleProvider);
        const firebaseUser = result.user;
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const docSnap = await getDoc(userDocRef);

        if (!docSnap.exists()) {
            // New user, create their profile.
            await setDoc(doc(db, "users", firebaseUser.uid), {
                uid: firebaseUser.uid,
                name: firebaseUser.displayName,
                email: firebaseUser.email,
                createdAt: serverTimestamp(),
                coupleId: null,
                partnerUid: null,
                profilePictureUrl: firebaseUser.photoURL,
                preferences: {
                  enableNotifications: true,
                  theme: 'light'
                }
              });
        }
        toast({
            title: "Login Successful!",
            description: "Welcome to Schmoopie.",
        });
        router.replace('/dashboard');

    } catch (error: any) {
        let title = "Sign-In Failed";
        let description = "An unexpected error occurred. Please try again.";

        if (error.code === 'auth/popup-closed-by-user') {
            title = "Sign-In Cancelled";
            description = "You closed the sign-in window before completing the process.";
        } else if (error.code === 'auth/account-exists-with-different-credential') {
             title = "Email already in use";
             description = "An account with this email already exists using a different sign-in method (e.g., password). Try logging in with your password.";
        }
        
        const currentUrl = typeof window !== 'undefined' ? window.location.href : 'URL not available';
        logError(error, null, 'handleGoogleSignIn', currentUrl);
        toast({ variant: 'destructive', title, description });
    } finally {
        setIsGoogleLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Form {...form}>
        <form method="post" onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          {mode === "signup" && (
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="Your Name" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Email</FormLabel>
                <FormControl>
                  <Input type="email" placeholder="you@example.com" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Password</FormLabel>
                <FormControl>
                  <Input type="password" placeholder="••••••••" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" className="w-full" disabled={!isHydrated || isLoading || isGoogleLoading}>
            {isLoading ? (
              <Loader2 className="animate-spin" />
            ) : (
              mode === "login" ? "Log In" : "Create Account"
            )}
          </Button>
        </form>
      </Form>
      <div className="relative">
        <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2 text-muted-foreground">Or continue with</span>
        </div>
      </div>
      <Button variant="outline" className="w-full" onClick={handleGoogleSignIn} disabled={isLoading || isGoogleLoading}>
        {isGoogleLoading ? (
            <Loader2 className="animate-spin" />
        ) : (
            <>
                <GoogleIcon />
                <span>Google</span>
            </>
        )}
      </Button>
    </div>
  );
}
