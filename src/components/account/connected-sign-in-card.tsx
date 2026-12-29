'use client';

import { useEffect, useRef, useState } from 'react';
import { PhoneAuthProvider, RecaptchaVerifier } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import {
  checkEmailAccountExists,
  linkOrMergePhoneWithOtp,
  sendAccountMergeLink,
} from '@/lib/account-linking';
import { formatPhoneNumber, normalizePhoneNumber } from '@/lib/phone';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Mail,
  MailCheck,
  Phone,
  ShieldCheck,
} from 'lucide-react';

export function ConnectedSignInCard() {
  const { user, refreshAuthUser } = useUser();
  const { toast } = useToast();

  const providers = user?.authProviders || [];
  const hasGoogle = providers.includes('google.com');
  const hasApple = providers.includes('apple.com');
  const hasPassword = providers.includes('password');
  const hasPhoneAuth = providers.includes('phone');
  const isPhoneOnlyAccount = hasPhoneAuth && !hasGoogle && !hasApple && !hasPassword;

  // Direction 1 (Phone-only account -> merge into existing Email/Google account)
  const [mergeEmail, setMergeEmail] = useState(user?.email || '');
  const [detectedExistingEmail, setDetectedExistingEmail] = useState<string | null>(null);
  const [isCheckingMerge, setIsCheckingMerge] = useState(false);
  const [isSendingMergeLink, setIsSendingMergeLink] = useState(false);
  const [mergeLinkSentTo, setMergeLinkSentTo] = useState<string | null>(null);

  // Direction 2 (Email/Google account -> link Phone SMS via OTP, auto-merging duplicate phone account if any)
  const [isPhoneDialogOpen, setIsPhoneDialogOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState(formatPhoneNumber(user?.phoneNumber) || '');
  const [verificationId, setVerificationId] = useState<string | null>(null);
  const [smsCode, setSmsCode] = useState('');
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [isVerifyingSms, setIsVerifyingSms] = useState(false);
  const [isCaptchaReady, setIsCaptchaReady] = useState(false);
  const [isCaptchaSolved, setIsCaptchaSolved] = useState(false);
  const [captchaNonce, setCaptchaNonce] = useState(0);

  const recaptchaContainerRef = useRef<HTMLDivElement>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (user?.email && !mergeEmail) {
      setMergeEmail(user.email);
    }
    if (user?.phoneNumber && !phoneInput) {
      setPhoneInput(formatPhoneNumber(user.phoneNumber) || '');
    }
  }, [user?.email, user?.phoneNumber, mergeEmail, phoneInput]);

  // Auto-detect if a phone-only user's saved email belongs to an existing Schmoopie account!
  useEffect(() => {
    if (!isPhoneOnlyAccount || !user?.email) {
      setDetectedExistingEmail(null);
      return;
    }

    let cancelled = false;
    checkEmailAccountExists(user.email)
      .then((res) => {
        if (!cancelled && res.exists) {
          setDetectedExistingEmail(user.email);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isPhoneOnlyAccount, user?.email]);

  const resetRecaptcha = () => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaContainerRef.current) {
      recaptchaContainerRef.current.innerHTML = '';
    }
    setIsCaptchaReady(false);
    setIsCaptchaSolved(false);
  };

  useEffect(() => {
    if (!isPhoneDialogOpen || verificationId) {
      return;
    }

    let cancelled = false;
    const mount = async () => {
      await new Promise((r) => setTimeout(r, 80));
      if (cancelled || !recaptchaContainerRef.current || recaptchaVerifierRef.current) return;
      try {
        const verifier = new RecaptchaVerifier(auth, recaptchaContainerRef.current, {
          size: 'normal',
          callback: () => {
            if (!cancelled) setIsCaptchaSolved(true);
          },
          'expired-callback': () => {
            if (!cancelled) setIsCaptchaSolved(false);
          },
        });
        recaptchaVerifierRef.current = verifier;
        await verifier.render();
        if (!cancelled) setIsCaptchaReady(true);
      } catch (err) {
        console.error('reCAPTCHA mount error:', err);
      }
    };

    mount();
    return () => {
      cancelled = true;
      resetRecaptcha();
    };
  }, [isPhoneDialogOpen, verificationId, captchaNonce]);

  const handleRequestEmailMerge = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = mergeEmail.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      toast({
        variant: 'destructive',
        title: 'Enter a Valid Email',
        description: 'Enter the email address of your existing Schmoopie account.',
      });
      return;
    }

    setIsCheckingMerge(true);
    try {
      const check = await checkEmailAccountExists(cleaned);
      if (!check.exists) {
        toast({
          variant: 'destructive',
          title: 'No Existing Account Found',
          description: `We didn't find another Schmoopie account using ${cleaned}.`,
        });
        return;
      }

      setIsSendingMergeLink(true);
      await sendAccountMergeLink(cleaned);
      setMergeLinkSentTo(cleaned);
      toast({
        title: 'Verification Link Sent!',
        description: `Check ${cleaned} and click the link to merge your phone number into your existing account.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Send Link',
        description: error?.message || 'Please try again.',
      });
    } finally {
      setIsCheckingMerge(false);
      setIsSendingMergeLink(false);
    }
  };

  const handleSendLinkSms = async (e: React.FormEvent) => {
    e.preventDefault();
    const e164 = normalizePhoneNumber(phoneInput);
    if (!e164) {
      toast({
        variant: 'destructive',
        title: 'Invalid Phone Number',
        description: 'Enter a valid phone number like (414) 555-1234 or +14145551234.',
      });
      return;
    }
    if (!recaptchaVerifierRef.current || !isCaptchaSolved) {
      toast({
        variant: 'destructive',
        title: 'Complete Verification First',
        description: 'Please check the reCAPTCHA box before requesting your SMS code.',
      });
      return;
    }

    setIsSendingSms(true);
    try {
      const provider = new PhoneAuthProvider(auth);
      const vid = await provider.verifyPhoneNumber(e164, recaptchaVerifierRef.current);
      setVerificationId(vid);
      setSmsCode('');
      toast({
        title: 'SMS Code Sent',
        description: `Enter the 6-digit verification code sent to ${formatPhoneNumber(e164)}.`,
      });
    } catch (error: any) {
      resetRecaptcha();
      setCaptchaNonce((n) => n + 1);
      toast({
        variant: 'destructive',
        title: 'Could Not Send SMS Code',
        description: error?.message || 'Please double-check your number and try again.',
      });
    } finally {
      setIsSendingSms(false);
    }
  };

  const handleVerifyLinkSms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verificationId || smsCode.trim().length < 6) return;

    setIsVerifyingSms(true);
    try {
      const res = await linkOrMergePhoneWithOtp(verificationId, smsCode.trim());
      await refreshAuthUser();
      setIsPhoneDialogOpen(false);
      setVerificationId(null);
      setSmsCode('');
      toast({
        title: res.mergedDuplicateAccount ? 'Phone Account Merged & Linked!' : 'Phone Linked!',
        description: res.mergedDuplicateAccount
          ? `We linked ${formatPhoneNumber(res.phoneNumber)} and merged your separate phone login into this account.`
          : `${formatPhoneNumber(res.phoneNumber)} is now enabled for SMS sign-in.`,
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Link Phone',
        description: error?.message || 'Check your code and try again.',
      });
    } finally {
      setIsVerifyingSms(false);
    }
  };

  if (!user) return null;

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Connected Sign-In Methods &amp; Account Linking
          </CardTitle>
          <CardDescription>
            Keep your email, Apple, Google, and phone number connected to one single Schmoopie account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {hasApple && (
              <Badge variant="secondary" className="rounded-full px-3 py-1 gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Apple ({user.email || 'Private Relay'})
              </Badge>
            )}
            {hasGoogle && (
              <Badge variant="secondary" className="rounded-full px-3 py-1 gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Google ({user.email})
              </Badge>
            )}
            {hasPassword && (
              <Badge variant="secondary" className="rounded-full px-3 py-1 gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Email &amp; Password ({user.email})
              </Badge>
            )}
            {hasPhoneAuth ? (
              <Badge variant="secondary" className="rounded-full px-3 py-1 gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                Phone SMS ({formatPhoneNumber(user.phoneNumber)})
              </Badge>
            ) : (
              <Badge variant="outline" className="rounded-full px-3 py-1 gap-1.5 text-muted-foreground">
                <Phone className="h-3.5 w-3.5" />
                Phone SMS Not Linked Yet
              </Badge>
            )}
          </div>

          {/* Direction 2: Email/Google user linking their Phone Number via SMS OTP */}
          {!hasPhoneAuth && (
            <div className="rounded-2xl border border-border/70 bg-muted/30 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold flex items-center gap-1.5">
                  <Phone className="h-4 w-4 text-primary" />
                  Link Your Phone Number for SMS Sign-In
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Verify your phone via SMS so you can log in with a text code anytime (even inside in-app browsers). If you already logged in with this phone once before, we&apos;ll automatically merge it here!
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 rounded-full"
                onClick={() => {
                  setVerificationId(null);
                  setSmsCode('');
                  setIsPhoneDialogOpen(true);
                }}
              >
                <Link2 className="h-4 w-4 mr-1.5" />
                Link Phone via SMS
              </Button>
            </div>
          )}

          {/* Direction 1: Phone-only user merging into an existing Email/Google account */}
          {isPhoneOnlyAccount && (
            <div className="rounded-2xl border border-primary/35 bg-primary/5 p-4 space-y-3">
              <div className="space-y-1">
                <p className="text-sm font-semibold flex items-center gap-1.5 text-foreground">
                  {detectedExistingEmail ? (
                    <AlertCircle className="h-4 w-4 text-primary shrink-0" />
                  ) : (
                    <Link2 className="h-4 w-4 text-primary shrink-0" />
                  )}
                  {detectedExistingEmail
                    ? `Existing Account Found for ${detectedExistingEmail}`
                    : 'Already Have an Email or Google Schmoopie Account?'}
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {detectedExistingEmail
                    ? 'You signed in with Phone SMS, which created a separate account. Verify your email below to permanently link your phone number and merge into your main Schmoopie account.'
                    : 'Verify your existing email address to link this phone number and merge into your main account so all your memories and partner pairing stay in one place.'}
                </p>
              </div>

              {mergeLinkSentTo ? (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <MailCheck className="h-4 w-4" />
                    Verification Link Sent to {mergeLinkSentTo}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Open your email inbox and click the sign-in link to confirm ownership and merge your accounts. It works seamlessly in your default browser too.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs"
                    onClick={() => setMergeLinkSentTo(null)}
                  >
                    Send Again or Use Another Email
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleRequestEmailMerge} className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      type="email"
                      placeholder="your-existing@email.com"
                      value={mergeEmail}
                      onChange={(e) => setMergeEmail(e.target.value)}
                      className="pl-9"
                      disabled={isCheckingMerge || isSendingMergeLink}
                      required
                    />
                  </div>
                  <Button
                    type="submit"
                    disabled={isCheckingMerge || isSendingMergeLink}
                    className="schmoopie-cta shrink-0 rounded-full"
                  >
                    {isCheckingMerge || isSendingMergeLink ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    ) : (
                      <MailCheck className="h-4 w-4 mr-1.5" />
                    )}
                    Send Verification Link
                  </Button>
                </form>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* SMS OTP Dialog for Linking / Merging Phone */}
      <Dialog
        open={isPhoneDialogOpen}
        onOpenChange={(open) => {
          setIsPhoneDialogOpen(open);
          if (!open) {
            setVerificationId(null);
            setSmsCode('');
            resetRecaptcha();
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-headline text-xl">
              <Phone className="h-5 w-5 text-primary" />
              Link Phone for SMS Sign-In
            </DialogTitle>
            <DialogDescription>
              We&apos;ll text a 6-digit code to verify your number. Any separate phone-only account using this number will automatically merge into your profile.
            </DialogDescription>
          </DialogHeader>

          {!verificationId ? (
            <form onSubmit={handleSendLinkSms} className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="link-phone-input">Phone Number</Label>
                <Input
                  id="link-phone-input"
                  type="tel"
                  placeholder="(414) 555-1234"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  disabled={isSendingSms}
                  required
                />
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

              <Button
                type="submit"
                className="schmoopie-cta w-full rounded-full"
                disabled={isSendingSms || !isCaptchaSolved}
              >
                {isSendingSms ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : null}
                Send 6-Digit SMS Code
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyLinkSms} className="space-y-4 pt-2">
              <div className="space-y-2">
                <Label htmlFor="link-sms-code">6-Digit SMS Code</Label>
                <Input
                  id="link-sms-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={smsCode}
                  onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))}
                  disabled={isVerifyingSms}
                  autoFocus
                />
              </div>
              <Button
                type="submit"
                className="schmoopie-cta w-full rounded-full"
                disabled={isVerifyingSms || smsCode.length < 6}
              >
                {isVerifyingSms ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : null}
                Verify &amp; Link Phone
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full"
                disabled={isVerifyingSms}
                onClick={() => {
                  setVerificationId(null);
                  setSmsCode('');
                  resetRecaptcha();
                }}
              >
                Use a different phone number
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
