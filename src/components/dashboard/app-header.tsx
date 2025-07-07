
"use client";
import Link from 'next/link';
import {
  Wine,
  GlassWater,
  Utensils,
  Film,
  ListTodo,
  Settings,
  Menu,
  LogOut,
  User as UserIcon,
  Bug,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { usePathname, useRouter } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useState, useEffect } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { NotificationBell } from './notification-bell';
import { collection, query, limit, onSnapshot } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';


const navItems = [
    { href: "/dashboard/wines", icon: Wine, label: "Wines" },
    { href: "/dashboard/cocktails", icon: GlassWater, label: "Cocktails" },
    { href: "/dashboard/food", icon: Utensils, label: "Restaurants" },
    { href: "/dashboard/movies", icon: Film, label: "Movies" },
    { href: "/dashboard/todos", icon: ListTodo, label: "To-Dos" },
  ];

export function AppHeader() {
    const pathname = usePathname();
    const router = useRouter();
    const [isSheetOpen, setIsSheetOpen] = useState(false);
    const { user, logout } = useUser();
    const { toast } = useToast();
    const [hasNewErrors, setHasNewErrors] = useState(false);

    const ADMIN_EMAIL = "hyperions.gift@gmail.com";

    useEffect(() => {
        if (user?.email !== ADMIN_EMAIL) {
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
    }, [user]);

    const handleLogout = () => {
      // Navigate away first to unmount protected components.
      router.push('/');
      
      // Sign out after a short delay to ensure navigation has started.
      setTimeout(() => {
        logout().then(() => {
          toast({ title: "Logged Out", description: "You have been successfully logged out." });
        });
      }, 100);
    };

    const userInitial = (user?.name || user?.email || '?').charAt(0).toUpperCase();

    return (
        <header className="flex h-14 items-center justify-between border-b bg-background px-4 sm:h-[60px] sm:justify-end sm:px-6">
            <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
                <SheetTrigger asChild>
                    <Button
                        variant="outline"
                        size="icon"
                        className="shrink-0 sm:hidden"
                    >
                        <Menu className="h-5 w-5" />
                        <span className="sr-only">Toggle navigation menu</span>
                    </Button>
                </SheetTrigger>
                <SheetContent side="left" className="flex flex-col">
                    <SheetHeader>
                        <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
                    </SheetHeader>
                    <nav className="grid gap-2 text-lg font-medium">
                        <Link
                          href="/dashboard"
                          className="flex items-center gap-2 text-lg font-semibold mb-4"
                          onClick={() => setIsSheetOpen(false)}
                        >
                          <Wine className="h-6 w-6 text-primary" />
                          <span className="font-headline">Schmoopie</span>
                        </Link>
                        {navItems.map((item) => (
                            <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setIsSheetOpen(false)}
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
                    <nav className="mt-auto grid gap-2 text-lg font-medium">
                        <Link
                            href="/dashboard/account"
                            onClick={() => setIsSheetOpen(false)}
                            className={cn(
                                "flex items-center gap-3 rounded-lg px-3 py-2 text-muted-foreground transition-all hover:text-primary",
                                pathname.startsWith('/dashboard/account') && "bg-muted text-primary"
                            )}
                        >
                            <Settings className="h-4 w-4" />
                            Account
                        </Link>
                        {user?.email === ADMIN_EMAIL && (
                            <Link
                                href="/dashboard/error-logs"
                                onClick={() => setIsSheetOpen(false)}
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
                </SheetContent>
            </Sheet>
            
            <div className="flex items-center gap-2">
                <NotificationBell />
                <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="secondary" size="icon" className="rounded-full">
                        <Avatar className="h-8 w-8">
                            <AvatarImage src={user?.profilePictureUrl ?? undefined} alt="User's profile picture" />
                            <AvatarFallback>{userInitial}</AvatarFallback>
                        </Avatar>
                        <span className="sr-only">Toggle user menu</span>
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                    <DropdownMenuLabel>My Account</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                        <Link href="/dashboard/account">
                            <UserIcon className="mr-2 h-4 w-4" />
                            <span>Profile</span>
                        </Link>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={handleLogout}>
                        <LogOut className="mr-2 h-4 w-4" />
                        <span>Log Out</span>
                    </DropdownMenuItem>
                </DropdownMenuContent>
                </DropdownMenu>
            </div>
        </header>
    )
}
