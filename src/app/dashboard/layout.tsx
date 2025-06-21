import type { ReactNode } from "react";
import { AppSidebar } from "@/components/dashboard/app-sidebar";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen w-full bg-muted/10">
      <AppSidebar />
      <div className="flex flex-1 flex-col sm:pl-14">
        {children}
      </div>
    </div>
  );
}
