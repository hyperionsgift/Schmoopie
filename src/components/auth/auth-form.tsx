"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signInWithPhoneNumber,
  sendEmailVerification,
  RecaptchaVerifier,
  updateProfile,
  onAuthStateChanged,
  AuthErrorCodes,
  type ConfirmationResult,
} from "firebase/auth";
import { auth, db, googleProvider, appleProvider } from "@/lib/firebase";
import { doc, setDoc, updateDoc, serverTimestamp, getDoc } from "firebase/firestore";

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
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoginSchema, SignUpSchema } from "@/lib/schemas";
import { Loader2, Mail, Phone, ArrowLeft, ExternalLink, Fingerprint } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Separator } from "../ui/separator";
import { logError } from "@/lib/error-logger";
import { formatPhoneNumber, normalizePhoneNumber } from "@/lib/phone";
import { detectInAppBrowser } from "@/lib/account-linking";
import { CURRENT_LEGAL_VERSION } from "@/lib/releases";
import { isNativeMobileApp, startNativeGoogleSignIn, startNativeAppleSignIn, startNativePasskeySignIn } from "@/lib/mobile-app";
import { isWebPasskeySupported, markBiometricSessionUnlocked, signInWithPasskey } from "@/lib/biometrics";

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

const AppleIcon = () => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 fill-current" aria-hidden="true">
    <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z" />
  </svg>
);

export default function AuthForm({ mode }: AuthFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);
  const [isAppleLoading, setIsAppleLoading] = useState(false);
  const [isBiometricLoading, setIsBiometricLoading] = useState(false);
  const [canUseBiometricSignIn, setCanUseBiometricSignIn] = useState(false);
  const [isPhoneLoading, setIsPhoneLoading] = useState(false);
  const [isHydrated, setIsHydrated] = useState(false);
  const [inAppBrowser, setInAppBrowser] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);

  // Phone SMS Auth state
  const [activeTab, setActiveTab] = useState<"email" | "phone">("email");
  const [phoneName, setPhoneName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [normalizedPhone, setNormalizedPhone] = useState<string | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [isCaptchaReady, setIsCaptchaReady] = useState(false);
  const [isCaptchaSolved, setIsCaptchaSolved] = useState(false);
  const [captchaNonce, setCaptchaNonce] = useState(0);

  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const router = useRouter();
  const { toast } = useToast();

  useEffect(() => {
    setIsHydrated(true);
    setInAppBrowser(detectInAppBrowser());

    // Complete redirect-based Google Sign-In if returning from a mobile browser redirect
    getRedirectResult(auth)
      .then(async (result) => {
        if (!result?.user) return;
        const firebaseUser = result.user;
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const docSnap = await getDoc(userDocRef);
        if (!docSnap.exists()) {
          await setDoc(userDocRef, {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName,
            email: firebaseUser.email?.toLowerCase() || null,
            phoneNumber: firebaseUser.phoneNumber || null,
            createdAt: serverTimestamp(),
            coupleId: null,
            partnerUid: null,
            profilePictureUrl: firebaseUser.photoURL,
            onboardingCompleted: true,
            preferences: {
              enableNotifications: true,
              theme: 'neo-glass',
            },
          });
        }
        router.replace('/dashboard');
      })
      .catch(() => {});

    return () => {
      if (recaptchaVerifierRef.current) {
        recaptchaVerifierRef.current.clear();
        recaptchaVerifierRef.current = null;
      }
    };
  }, [router]);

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
      if (firebaseUser && !isSubmittingRef.current) {
        router.replace('/dashboard');
      }
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (mode !== "login") return;
    if (isNativeMobileApp()) {
      setCanUseBiometricSignIn(true);
      return;
    }
    isWebPasskeySupported()
      .then((ok) => setCanUseBiometricSignIn(ok))
      .catch(() => setCanUseBiometricSignIn(false));
  }, [mode]);

  const resetRecaptcha = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaContainerRef.current) {
      recaptchaContainerRef.current.innerHTML = "";
    }
    setIsCaptchaReady(false);
    setIsCaptchaSolved(false);
  };

  // Mount and render a visible reCAPTCHA widget whenever the Phone tab is active (Step 1)
  useEffect(() => {
    if (!isHydrated || activeTab !== "phone" || confirmationResult) {
      return;
    }

    let cancelled = false;
    const mountCaptcha = async () => {
      // Wait a tick for the TabsContent DOM node to mount
      await new Promise((r) => setTimeout(r, 50));
      if (cancelled || !recaptchaContainerRef.current || recaptchaVerifierRef.current) return;

      try {
        const verifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
          size: "normal",
          callback: () => {
            if (!cancelled) setIsCaptchaSolved(true);
          },
          "expired-callback": () => {
            if (!cancelled) setIsCaptchaSolved(false);
          },
        });
        recaptchaVerifierRef.current = verifier;
        await verifier.render();
        if (!cancelled) setIsCaptchaReady(true);
      } catch (err) {
        console.error("Failed to render reCAPTCHA:", err);
      }
    };

    mountCaptcha();

    return () => {
      cancelled = true;
      resetRecaptcha();
    };
  }, [isHydrated, activeTab, confirmationResult, captchaNonce]);

  async function onSubmit(values: FormValues) {
    setIsLoading(true);
    isSubmittingRef.current = true;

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
            email: signUpValues.email.trim().toLowerCase(),
            phoneNumber: null,
            createdAt: serverTimestamp(),
            coupleId: null,
            partnerUid: null,
            profilePictureUrl: null,
            onboardingCompleted: true,
            legalAcceptedVersion: CURRENT_LEGAL_VERSION,
            legalAcceptedAt: serverTimestamp(),
            preferences: {
              enableNotifications: true,
              theme: 'neo-glass'
            }
          });

          await sendEmailVerification(firebaseUser, {
            url: `${window.location.origin}/dashboard`,
          });
        }

        toast({
          title: "Verify Your Email",
          description: `We sent a verification link to ${signUpValues.email}. Click it to unlock your account.`,
        });
      } else {
        await signInWithEmailAndPassword(auth, values.email, values.password);
        toast({
          title: "Login Successful!",
          description: "Welcome to Schmoopie.",
        });
      }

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
      isSubmittingRef.current = false;
      setIsLoading(false);
    }
  }

  async function handleSendPhoneCode(e: React.FormEvent) {
    e.preventDefault();
    if (mode === "signup" && phoneName.trim().length < 2) {
      toast({ variant: "destructive", title: "Name Required", description: "Please enter your name (at least 2 characters)." });
      return;
    }

    const e164 = normalizePhoneNumber(phoneInput);
    if (!e164) {
      toast({
        variant: "destructive",
        title: "Invalid Phone Number",
        description: "Enter a valid phone number like 414-555-1234 or +14145551234.",
      });
      return;
    }

    if (!recaptchaVerifierRef.current) {
      toast({
        variant: "destructive",
        title: "Verification Loading",
        description: "Please wait a moment for the reCAPTCHA checkbox to finish loading.",
      });
      return;
    }

    if (!isCaptchaSolved) {
      toast({
        variant: "destructive",
        title: "Complete Verification First",
        description: "Please check the \"I'm not a robot\" box before requesting your SMS code.",
      });
      return;
    }

    setIsPhoneLoading(true);
    try {
      const result = await signInWithPhoneNumber(auth, e164, recaptchaVerifierRef.current);
      setConfirmationResult(result);
      setNormalizedPhone(e164);
      setVerificationCode("");
      toast({
        title: "Verification Code Sent",
        description: `We sent a 6-digit SMS code to ${formatPhoneNumber(e164)}.`,
      });
    } catch (error: any) {
      resetRecaptcha();
      setCaptchaNonce((n) => n + 1);
      let title = "Could Not Send Code";
      let description = "Please check your phone number and try again.";

      switch (error?.code) {
        case "auth/operation-not-allowed":
          title = "Phone Sign-In Not Enabled";
          description = "Enable the Phone sign-in provider in Firebase Console → Authentication → Sign-in method.";
          break;
        case "auth/billing-not-enabled":
          title = "Firebase Blaze Required for Real SMS";
          description = "Upgrade to Firebase Blaze for live SMS, or add a test phone number in Firebase Console → Authentication → Phone.";
          break;
        case "auth/invalid-app-credential":
          title = "App Verification Rejected";
          description = "reCAPTCHA verification was rejected in this browser window. Try opening http://localhost:9002/login in your regular Chrome or Safari browser.";
          break;
        case "auth/invalid-phone-number":
          title = "Invalid Phone Number";
          description = "Please double-check the number format (e.g., +14145551234).";
          break;
        case "auth/too-many-requests":
          title = "Too Many Attempts";
          description = "Please wait a few minutes before requesting another SMS code.";
          break;
        case "auth/captcha-check-failed":
          title = "Verification Check Failed";
          description = "Could not complete reCAPTCHA verification. Please try again.";
          break;
      }

      const currentUrl = typeof window !== "undefined" ? window.location.href : "URL not available";
      logError(error, null, "auth:phoneSendCode", currentUrl);
      toast({ variant: "destructive", title, description });
    } finally {
      setIsPhoneLoading(false);
    }
  }

  async function handleVerifyPhoneCode(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmationResult || !normalizedPhone) return;
    const code = verificationCode.trim();
    if (code.length < 6) {
      toast({ variant: "destructive", title: "Enter 6-Digit Code", description: "Please enter the full 6-digit code from your SMS." });
      return;
    }

    setIsPhoneLoading(true);
    try {
      const credential = await confirmationResult.confirm(code);
      const firebaseUser = credential.user;
      const userDocRef = doc(db, "users", firebaseUser.uid);
      const docSnap = await getDoc(userDocRef);

      const providedName = phoneName.trim();

      if (!docSnap.exists()) {
        if (providedName) {
          await updateProfile(firebaseUser, { displayName: providedName });
        }
        await setDoc(userDocRef, {
          uid: firebaseUser.uid,
          name: providedName || firebaseUser.displayName || null,
          email: firebaseUser.email || null,
          phoneNumber: firebaseUser.phoneNumber || normalizedPhone,
          onboardingCompleted: Boolean(providedName || firebaseUser.displayName),
          ...(mode === 'signup'
            ? {
                legalAcceptedVersion: CURRENT_LEGAL_VERSION,
                legalAcceptedAt: serverTimestamp(),
              }
            : {}),
          createdAt: serverTimestamp(),
          coupleId: null,
          partnerUid: null,
          profilePictureUrl: firebaseUser.photoURL || null,
          preferences: {
            enableNotifications: true,
            theme: "light",
          },
        });
      } else {
        const existingData = docSnap.data();
        const updates: Record<string, string | boolean> = {};
        if (!existingData.phoneNumber) {
          updates.phoneNumber = firebaseUser.phoneNumber || normalizedPhone;
        }
        if (providedName && !existingData.name) {
          updates.name = providedName;
          updates.onboardingCompleted = true;
          await updateProfile(firebaseUser, { displayName: providedName });
        }
        if (Object.keys(updates).length > 0) {
          await updateDoc(userDocRef, updates);
        }
      }

      toast({
        title: mode === "signup" ? "Account Created!" : "Login Successful!",
        description: "Welcome to Schmoopie.",
      });
      router.replace("/dashboard");
    } catch (error: any) {
      let title = "Verification Failed";
      let description = "Could not verify that code. Please try again.";
      if (error?.code === "auth/invalid-verification-code") {
        title = "Invalid Code";
        description = "That 6-digit code doesn't match. Please double-check your text message.";
      } else if (error?.code === "auth/code-expired") {
        title = "Code Expired";
        description = "That verification code expired. Request a new code to try again.";
      }
      const currentUrl = typeof window !== "undefined" ? window.location.href : "URL not available";
      logError(error, null, "auth:phoneVerifyCode", currentUrl);
      toast({ variant: "destructive", title, description });
    } finally {
      setIsPhoneLoading(false);
    }
  }

  async function handleGoogleSignIn() {
    // Inside the Schmoopie Android/iOS native apps, hand off Google OAuth to a real
    // Chrome Custom Tab (Android) or ASWebAuthenticationSession (iOS) so Google never
    // blocks the embedded WebView with `disallowed_useragent`.
    if (startNativeGoogleSignIn()) {
      setIsGoogleLoading(true);
      setTimeout(() => setIsGoogleLoading(false), 1500);
      return;
    }

    setIsGoogleLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const firebaseUser = result.user;
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      const docSnap = await getDoc(userDocRef);

      if (!docSnap.exists()) {
        await setDoc(doc(db, "users", firebaseUser.uid), {
          uid: firebaseUser.uid,
          name: firebaseUser.displayName,
          email: firebaseUser.email?.toLowerCase() || null,
          phoneNumber: firebaseUser.phoneNumber || null,
          createdAt: serverTimestamp(),
          coupleId: null,
          partnerUid: null,
          profilePictureUrl: firebaseUser.photoURL,
          onboardingCompleted: true,
          ...(mode === 'signup'
            ? {
                legalAcceptedVersion: CURRENT_LEGAL_VERSION,
                legalAcceptedAt: serverTimestamp(),
              }
            : {}),
          preferences: {
            enableNotifications: true,
            theme: 'neo-glass'
          }
        });
      }
      toast({
        title: "Login Successful!",
        description: "Welcome to Schmoopie.",
      });
      router.replace('/dashboard');

    } catch (error: any) {
      if (
        error?.code === 'auth/popup-blocked' ||
        error?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          // fall through to user-friendly error below
        }
      }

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

  async function handleAppleSignIn() {
    if (startNativeAppleSignIn()) {
      setIsAppleLoading(true);
      setTimeout(() => setIsAppleLoading(false), 1500);
      return;
    }

    setIsAppleLoading(true);
    try {
      const result = await signInWithPopup(auth, appleProvider);
      const firebaseUser = result.user;
      const userDocRef = doc(db, 'users', firebaseUser.uid);
      const docSnap = await getDoc(userDocRef);

      if (!docSnap.exists()) {
        await setDoc(userDocRef, {
          uid: firebaseUser.uid,
          name: firebaseUser.displayName || null,
          email: firebaseUser.email?.toLowerCase() || null,
          phoneNumber: firebaseUser.phoneNumber || null,
          createdAt: serverTimestamp(),
          coupleId: null,
          partnerUid: null,
          profilePictureUrl: firebaseUser.photoURL || null,
          onboardingCompleted: true,
          ...(mode === 'signup'
            ? {
                legalAcceptedVersion: CURRENT_LEGAL_VERSION,
                legalAcceptedAt: serverTimestamp(),
              }
            : {}),
          preferences: {
            enableNotifications: true,
            theme: 'neo-glass',
          },
        });
      }
      toast({
        title: "Login Successful!",
        description: "Welcome to Schmoopie.",
      });
      router.replace('/dashboard');
    } catch (error: any) {
      if (
        error?.code === 'auth/popup-blocked' ||
        error?.code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          await signInWithRedirect(auth, appleProvider);
          return;
        } catch {
          // fall through to user-friendly error below
        }
      }

      let title = "Sign-In Failed";
      let description = "An unexpected error occurred. Please try again.";

      if (error.code === 'auth/popup-closed-by-user') {
        title = "Sign-In Cancelled";
        description = "You closed the sign-in window before completing the process.";
      } else if (error.code === 'auth/account-exists-with-different-credential') {
        title = "Email already in use";
        description = "An account with this email already exists using a different sign-in method (e.g., Google or password). Try logging in with that method.";
      }

      const currentUrl = typeof window !== 'undefined' ? window.location.href : 'URL not available';
      logError(error, null, 'handleAppleSignIn', currentUrl);
      toast({ variant: 'destructive', title, description });
    } finally {
      setIsAppleLoading(false);
    }
  }

  const handleBiometricSignIn = async () => {
    // Inside native Android / iOS builds, hand off to Chrome Custom Tab / ASWebAuthenticationSession
    if (startNativePasskeySignIn()) {
      return;
    }

    setIsBiometricLoading(true);
    try {
      const { uid } = await signInWithPasskey();
      markBiometricSessionUnlocked(uid);
      toast({
        title: "Welcome Back!",
        description: "Signed in securely with biometrics.",
      });
      router.replace('/dashboard');
    } catch (error: any) {
      if (error?.name === "NotAllowedError") {
        toast({
          title: "No Passkey Used",
          description:
            "Prompt cancelled or no passkey saved yet. Sign in with Google, Email, or Phone first, then add a passkey in Settings.",
        });
      } else {
        toast({
          variant: "destructive",
          title: "Biometric Sign-In Unavailable",
          description:
            error?.message ||
            "Make sure you added a Biometric Passkey in Settings first, or sign in with Google, Email, or Phone.",
        });
      }
    } finally {
      setIsBiometricLoading(false);
    }
  };

  const anyLoading = isLoading || isGoogleLoading || isAppleLoading || isPhoneLoading || isBiometricLoading;

  return (
    <div className="space-y-4">
      {inAppBrowser && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-foreground space-y-1">
          <p className="font-semibold flex items-center gap-1.5 text-amber-500">
            <ExternalLink className="h-3.5 w-3.5 shrink-0" />
            Opened inside {inAppBrowser}&apos;s browser
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Google blocks Sign-In inside embedded app browsers. Tap the menu to open in Safari/Chrome, or sign in with <strong>Phone SMS</strong> below (you can link your existing email account right after!).
          </p>
        </div>
      )}
      <Button
        type="button"
        variant="outline"
        className="w-full h-11 font-medium"
        onClick={handleAppleSignIn}
        disabled={!isHydrated || anyLoading}
      >
        {isAppleLoading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <>
            <AppleIcon />
            <span>Continue with Apple</span>
          </>
        )}
      </Button>

      <Button
        type="button"
        variant="outline"
        className="w-full h-11 font-medium"
        onClick={handleGoogleSignIn}
        disabled={!isHydrated || anyLoading}
      >
        {isGoogleLoading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <>
            <GoogleIcon />
            <span>Continue with Google</span>
          </>
        )}
      </Button>

      {mode === "login" && canUseBiometricSignIn && (
        <Button
          type="button"
          variant="secondary"
          className="w-full h-11 font-medium border border-primary/25 bg-primary/10 hover:bg-primary/15 text-foreground"
          onClick={handleBiometricSignIn}
          disabled={!isHydrated || anyLoading}
        >
          {isBiometricLoading ? (
            <Loader2 className="animate-spin" />
          ) : (
            <>
              <Fingerprint className="h-5 w-5 text-primary" />
              <span>Sign in with Face ID / Fingerprint</span>
            </>
          )}
        </Button>
      )}

      <div className="relative">
        <div className="absolute inset-0 flex items-center">
          <Separator />
        </div>
        <div className="relative flex justify-center text-xs uppercase">
          <span className="bg-card px-2 text-muted-foreground">Or continue with</span>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "email" | "phone")} className="w-full">
        <TabsList className="grid w-full grid-cols-2 mb-4">
          <TabsTrigger value="email" disabled={anyLoading}>
            <Mail className="h-4 w-4 mr-1.5" />
            Email
          </TabsTrigger>
          <TabsTrigger value="phone" disabled={anyLoading}>
            <Phone className="h-4 w-4 mr-1.5" />
            Phone
          </TabsTrigger>
        </TabsList>

        <TabsContent value="email">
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
              <Button type="submit" className="w-full" disabled={!isHydrated || anyLoading}>
                {isLoading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  mode === "login" ? "Log In" : "Create Account"
                )}
              </Button>
            </form>
          </Form>
        </TabsContent>

        <TabsContent value="phone">
          {!confirmationResult ? (
            <form method="post" onSubmit={handleSendPhoneCode} className="space-y-4">
              {mode === "signup" && (
                <div className="space-y-2">
                  <Label htmlFor="phone-name">Name</Label>
                  <Input
                    id="phone-name"
                    placeholder="Your Name"
                    value={phoneName}
                    onChange={(e) => setPhoneName(e.target.value)}
                    disabled={anyLoading}
                  />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="phone-number">Phone Number</Label>
                <Input
                  id="phone-number"
                  type="tel"
                  autoComplete="tel"
                  placeholder="(414) 555-1234"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  disabled={anyLoading}
                />
                <p className="text-xs text-muted-foreground">
                  US numbers default to +1. Include +country code for international numbers.
                </p>
              </div>
              <div className="flex justify-center min-h-[78px] items-center">
                <div ref={recaptchaContainerRef} />
                {!isCaptchaReady && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Loading verification...
                  </div>
                )}
              </div>
              <Button type="submit" className="w-full" disabled={!isHydrated || !isCaptchaSolved || anyLoading}>
                {isPhoneLoading ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  "Send Verification Code"
                )}
              </Button>
            </form>
          ) : (
            <form method="post" onSubmit={handleVerifyPhoneCode} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sms-code">Verification Code</Label>
                <Input
                  id="sms-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={verificationCode}
                  onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ""))}
                  disabled={anyLoading}
                />
                <p className="text-xs text-muted-foreground">
                  Enter the 6-digit SMS code sent to {formatPhoneNumber(normalizedPhone)}.
                </p>
              </div>
              <Button type="submit" className="w-full" disabled={anyLoading || verificationCode.length < 6}>
                {isPhoneLoading ? <Loader2 className="animate-spin" /> : "Verify & Continue"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                disabled={anyLoading}
                onClick={() => {
                  setConfirmationResult(null);
                  setVerificationCode("");
                  resetRecaptcha();
                }}
              >
                <ArrowLeft className="h-4 w-4 mr-1.5" />
                Use a different phone number
              </Button>
            </form>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
