
"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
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
  const router = useRouter();
  const { toast } = useToast();

  const formSchema = mode === "login" ? LoginSchema : SignUpSchema;
  type FormValues = z.infer<typeof formSchema>;

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
      ...(mode === "signup" && { name: "" }),
    },
  });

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
            profilePictureUrl: null,
            preferences: {
              enableNotifications: true,
              theme: 'light'
            }
          });
        }
        
        toast({
          title: "Account Created",
          description: "Redirecting to your dashboard...",
        });
      } else {
        await signInWithEmailAndPassword(auth, values.email, values.password);
        toast({
          title: "Login Successful",
          description: "Redirecting to your dashboard...",
        });
      }
      router.push("/dashboard");

    } catch (error: any) {
      console.error("Authentication error:", error);
      let title = "An error occurred";
      let description = "Please try again.";
      let duration: number | undefined;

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
          case 'permission-denied':
             title = "Firestore Rules Error";
             description = "Could not create user profile. Please ensure your Firestore security rules allow new user documents to be created.";
             duration = 9000;
             break;
          default:
            title = "Authentication Failed";
            description = "An unexpected error occurred. Please try again.";
        }
      }
      
      toast({
        variant: "destructive",
        title: title,
        description: description,
        duration: duration,
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    setIsGoogleLoading(true);
    try {
      const userCredential = await signInWithPopup(auth, googleProvider);
      const firebaseUser = userCredential.user;

      const userDocRef = doc(db, 'users', firebaseUser.uid);
      const docSnap = await getDoc(userDocRef);

      if (!docSnap.exists()) {
        // If the user is new, create their profile document in Firestore.
        await setDoc(doc(db, "users", firebaseUser.uid), {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName,
            email: firebaseUser.email,
            createdAt: serverTimestamp(),
            coupleId: null,
            profilePictureUrl: firebaseUser.photoURL,
            preferences: {
              enableNotifications: true,
              theme: 'light'
            }
          });
      }
      toast({
        title: "Login Successful",
        description: "Redirecting to your dashboard...",
      });
      router.push("/dashboard");

    } catch (error: any) {
        console.error("Google sign-in error:", error);
        let title = "Sign-In Failed";
        let description = "An unexpected error occurred. Please try again.";
        let duration: number | undefined = 9000;

        switch (error.code) {
            case 'auth/operation-not-allowed':
                title = "Sign-In Method Disabled";
                description = "Google Sign-In is not enabled for this project. Please enable it in the Firebase Authentication console under the 'Sign-in method' tab.";
                break;
            case 'auth/unauthorized-domain':
                title = "Domain Not Authorized";
                description = "This app's domain is not authorized for sign-in. Please add it to the authorized domains list in your Firebase Authentication settings.";
                break;
            case 'permission-denied':
                title = "Firestore Security Issue";
                description = "Could not access user data. Please ensure your Firestore security rules are configured correctly.";
                break;
            case 'auth/popup-blocked':
                title = "Popup Blocked";
                description = "The sign-in popup was blocked by your browser. Please allow popups for this site and try again.";
                break;
            case 'auth/popup-closed-by-user':
                title = "Sign-In Cancelled";
                description = "You closed the sign-in window before completing the process.";
                duration = 5000;
                break;
        }
      
        toast({
          variant: "destructive",
          title: title,
          description: description,
          duration: duration,
        });
    } finally {
      setIsGoogleLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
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
          <Button type="submit" className="w-full" disabled={isLoading || isGoogleLoading}>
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
