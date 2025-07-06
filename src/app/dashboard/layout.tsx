
'use client';

import type { ReactNode } from "react";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { AppHeader } from "@/components/dashboard/app-header";
import { UserProvider, useUser } from "@/context/user-context";
import { Loader2 } from "lucide-react";

function DashboardLayoutContent({ children }: { children: ReactNode }) {
  const { user, isLoading, isLoggingOut } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (isLoggingOut) {
      router.push('/');
      return;
    }

    if (isLoading) return; // Don't redirect until we know the user's state.

    if (!user) {
        router.push('/login');
    }
  }, [user, isLoading, isLoggingOut, router]);

  if (isLoading || isLoggingOut) {
    return (
      <div className="flex min-h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-16 w-16 animate-spin text-primary" />
      </div>
    );
  }

  if (user) {
    return (
      <div className="flex min-h-screen w-full bg-muted/10">
        <AppSidebar />
        <div className="flex flex-1 flex-col sm:pl-64">
          <AppHeader />
          {children}
        </div>
      </div>
    );
  }
  
  // This state is hit when `!isLoading`, `!isLoggingOut`, and `!user`. A redirect to /login is in progress.
  // Showing a loader here is better than `null`.
  return (
    <div className="flex min-h-screen w-full items-center justify-center bg-background">
        <Loader2 className="h-16 w-16 animate-spin text-primary" />
    </div>
  );
}


export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <UserProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </UserProvider>
  );
}
