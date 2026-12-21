
"use client";

import Link from "next/link";
import {
  Wine,
  GlassWater,
  Utensils,
  Film,
  ListTodo,
  Settings,
  Bug,
} from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { useUser } from "@/context/user-context";
import { useState, useEffect } from "react";
import { db } from "@/lib/firebase";
import { collection, query, onSnapshot, limit } from "firebase/firestore";

const navItems = [
  { href: "/dashboard/wines", icon: Wine, label: "Wines" },
  { href: "/dashboard/cocktails", icon: GlassWater, label: "Cocktails" },
  { href: "/dashboard/food", icon: Utensils, label: "Restaurants" },
  { href: "/dashboard/movies", icon: Film, label: "Movies" },
  { href: "/dashboard/todos", icon: ListTodo, label: "To-Dos" },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useUser();
  const [hasNewErrors, setHasNewErrors] = useState(false);

  const ADMIN_EMAIL = "hyperions.gift@gmail.com";

  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  useEffect(() => {
    if (!isAdmin) {
      setHasNewErrors(false);
      return;
    }

    const errorLogsQuery = query(collection(db, 'error_logs'), limit(1));
    const unsubscribe = onSnapshot(errorLogsQuery, (snapshot) => {
      setHasNewErrors(!snapshot.empty);
    }, (error) => {
      console.error("Failed to check for new error logs:", error);
      setHasNewErrors(false);
    });

    return () => unsubscribe();
  }, [isAdmin]);

  return (
    <aside className="fixed inset-y-0 left-0 z-10 hidden w-64 flex-col border-r bg-background sm:flex">
        <div className="flex h-[60px] items-center border-b px-6">
            <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
                <Wine className="h-6 w-6 text-primary" />
                <span className="font-headline text-lg">Schmoopie</span>
            </Link>
        </div>
        <div className="flex-1 overflow-auto py-4">
            <nav className="grid items-start px-4 text-sm font-medium">
                {navItems.map((item) => (
                    <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                            "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                            pathname.startsWith(item.href) && "bg-muted text-primary"
                        )}
                        >
                        <item.icon className="h-4 w-4" />
                        {item.label}
                    </Link>
                ))}
            </nav>
        </div>
        <div className="mt-auto border-t p-2">
            <nav className="grid items-start px-2 text-sm font-medium">
                <Link
                    href="/dashboard/account"
                    className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                        pathname.startsWith('/dashboard/account') && "bg-muted text-primary"
                    )}
                    >
                    <Settings className="h-4 w-4" />
                    Account
                </Link>
                {isAdmin && (
                    <Link
                        href="/dashboard/error-logs"
                        className={cn(
                            "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                            pathname.startsWith('/dashboard/error-logs') && "bg-muted text-primary"
                        )}
                        >
                        <Bug className="h-4 w-4" />
                        <span className="flex-1">Error Logs</span>
                        {hasNewErrors && (
                            <span className="h-2 w-2 rounded-full bg-destructive" />
                        )}
                    </Link>
                )}
            </nav>
        </div>
    </aside>
  );
}
