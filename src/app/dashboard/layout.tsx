import type { ReactNode } from "react";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { AppHeader } from "@/components/dashboard/app-header";
import { UserProvider } from "@/context/user-context";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <UserProvider>
      <div className="flex min-h-screen w-full bg-muted/10">
        <AppSidebar />
        <div className="flex flex-1 flex-col sm:pl-64">
          <AppHeader />
          {children}
        </div>
      </div>
    </UserProvider>
  );
}
