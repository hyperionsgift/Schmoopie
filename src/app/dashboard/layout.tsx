'use client';

import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AppSidebar } from '@/components/dashboard/app-sidebar';
import { AppHeader } from '@/components/dashboard/app-header';
import { OnboardingModal } from '@/components/dashboard/onboarding-modal';
import { EmailVerificationGate } from '@/components/dashboard/email-verification-gate';
import { LegalAcceptanceModal } from '@/components/dashboard/legal-acceptance-modal';
import { WhatsNewModal } from '@/components/dashboard/whats-new-modal';
import { LiveNotificationWatcher } from '@/components/dashboard/live-notification-watcher';
import { BiometricLockGate } from '@/components/dashboard/biometric-lock-gate';
import { CallOverlay } from '@/components/messages/call-overlay';
import { MobileBottomNav } from '@/components/dashboard/mobile-bottom-nav';
import { QuickLogModal } from '@/components/dashboard/quick-log-modal';
import { CallProvider } from '@/context/call-context';
import { UserProvider, useUser } from '@/context/user-context';
import { Loader2 } from 'lucide-react';

function DashboardLayoutContent({ children }: { children: ReactNode }) {
  const { user, isLoading } = useUser();
  const [isQuickLogOpen, setIsQuickLogOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.push('/login');
    }
  }, [user, isLoading, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (user.needsEmailVerification) {
    return <EmailVerificationGate />;
  }

  return (
    <div className="flex min-h-screen w-full">
      <AppSidebar />
      <div className="flex flex-1 flex-col sm:pl-64 pb-24 sm:pb-0 min-w-0">
        <AppHeader onQuickLog={() => setIsQuickLogOpen(true)} />
        <OnboardingModal />
        <LegalAcceptanceModal />
        <WhatsNewModal />
        <BiometricLockGate />
        <LiveNotificationWatcher />
        <CallOverlay />
        <QuickLogModal open={isQuickLogOpen} onOpenChange={setIsQuickLogOpen} />
        {children}
        <MobileBottomNav onQuickLog={() => setIsQuickLogOpen(true)} />
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <UserProvider>
      <CallProvider>
        <DashboardLayoutContent>{children}</DashboardLayoutContent>
      </CallProvider>
    </UserProvider>
  );
}
