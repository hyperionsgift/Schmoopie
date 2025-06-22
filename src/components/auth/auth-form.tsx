"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  AuthErrorCodes,
} from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";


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

interface AuthFormProps {
  mode: "login" | "signup";
}

export default function AuthForm({ mode }: AuthFormProps) {
  const [isLoading, setIsLoading] = useState(false);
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
          default:
            title = "Authentication Failed";
            description = error.message;
        }
      }
      
      toast({
        variant: "destructive",
        title: title,
        description: description,
      });
    } finally {
      setIsLoading(false);
    }
  }

  return (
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
        <Button type="submit" className="w-full" disabled={isLoading}>
          {isLoading ? (
            <Loader2 className="animate-spin" />
          ) : (
            mode === "login" ? "Log In" : "Create Account"
          )}
        </Button>
      </form>
    </Form>
  );
}
