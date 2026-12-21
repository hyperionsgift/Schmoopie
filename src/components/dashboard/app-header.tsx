'use client';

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
  Home,
  MessageCircleHeart,
  Plus,
  Heart,
  Spade,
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
import { ThemeSwitcher } from '@/components/shared/theme-switcher';
import { collection, query, limit, onSnapshot } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { useUnreadMessagesCount } from '@/hooks/use-unread-messages';

const navItems = [
  { href: '/dashboard', icon: Home, label: 'Home', exact: true },
  { href: '/dashboard/wines', icon: Wine, label: 'Wines' },
  { href: '/dashboard/cocktails', icon: GlassWater, label: 'Cocktails' },
  { href: '/dashboard/food', icon: Utensils, label: 'Restaurants' },
  { href: '/dashboard/movies', icon: Film, label: 'Movies' },
  { href: '/dashboard/rummy', icon: Spade, label: 'Rummy' },
  { href: '/dashboard/todos', icon: ListTodo, label: 'To-Dos' },
  { href: '/dashboard/messages', icon: MessageCircleHeart, label: 'Messages' },
];

interface AppHeaderProps {
  onQuickLog?: () => void;
}

export function AppHeader({ onQuickLog }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [isSheetOpen, setIsSheetOpen] = useState(false);
  const { user, logout } = useUser();
  const { toast } = useToast();
  const [hasNewErrors, setHasNewErrors] = useState(false);
  const unreadMessages = useUnreadMessagesCount();

  const ADMIN_EMAIL = 'hyperions.gift@gmail.com';
  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;

  useEffect(() => {
    if (!isAdmin) {
      setHasNewErrors(false);
      return;
    }

    const errorLogsQuery = query(collection(db, 'error_logs'), limit(1));
    const unsubscribe = onSnapshot(
      errorLogsQuery,
      (snapshot) => {
        setHasNewErrors(!snapshot.empty);
      },
      () => {
        setHasNewErrors(false);
      }
    );

    return () => unsubscribe();
  }, [isAdmin]);

  const handleLogout = async () => {
    try {
      await logout();
      toast({ title: 'Logged Out', description: 'You have been successfully logged out.' });
      router.replace('/');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const userInitial = (user?.name || user?.email || user?.phoneNumber || '?').charAt(0).toUpperCase();

  return (
    <header className="sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border/70 bg-background/70 backdrop-blur-xl px-4 sm:px-6">
      <div className="flex items-center gap-3">
        <Sheet open={isSheetOpen} onOpenChange={setIsSheetOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="shrink-0 rounded-xl sm:hidden">
              <Menu className="h-5 w-5" />
              <span className="sr-only">Toggle navigation menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="flex flex-col">
            <SheetHeader>
              <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
            </SheetHeader>
            <nav className="grid gap-1.5 text-base font-medium">
              <Link
                href="/dashboard"
                className="flex items-center gap-2.5 text-lg font-semibold mb-4"
                onClick={() => setIsSheetOpen(false)}
              >
                <div className="schmoopie-cta flex h-8 w-8 items-center justify-center rounded-xl">
                  <Heart className="h-4 w-4 fill-current" />
                </div>
                <span className="font-headline">Schmoopie</span>
              </Link>
              {navItems.map((item) => {
                const isActive = item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setIsSheetOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all',
                      isActive
                        ? 'bg-primary/15 text-primary font-semibold'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <item.icon className="h-4 w-4" />
                    <span className="flex-1">{item.label}</span>
                    {item.href === '/dashboard/messages' && unreadMessages > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                        {unreadMessages}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
            <nav className="mt-auto grid gap-1.5 text-base font-medium border-t pt-4">
              <Link
                href="/dashboard/account"
                onClick={() => setIsSheetOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:text-primary',
                  pathname.startsWith('/dashboard/account') && 'bg-primary/15 text-primary font-semibold'
                )}
              >
                <Settings className="h-4 w-4" />
                Account &amp; Theme
              </Link>
              {isAdmin && (
                <Link
                  href="/dashboard/error-logs"
                  onClick={() => setIsSheetOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:text-primary',
                    pathname.startsWith('/dashboard/error-logs') && 'bg-primary/15 text-primary font-semibold'
                  )}
                >
                  <Bug className="h-4 w-4" />
                  <span className="flex-1">Error Logs</span>
                  {hasNewErrors && <span className="h-2 w-2 rounded-full bg-destructive" />}
                </Link>
              )}
            </nav>
          </SheetContent>
        </Sheet>

        <Link href="/dashboard" className="flex items-center gap-2 sm:hidden">
          <span className="font-headline text-lg font-bold">Schmoopie</span>
        </Link>
      </div>

      <div className="flex items-center gap-2">
        {onQuickLog && (
          <Button
            size="sm"
            onClick={onQuickLog}
            className="schmoopie-cta hidden sm:inline-flex h-9 rounded-full px-4 text-xs font-semibold"
          >
            <Plus className="h-4 w-4 mr-1" />
            Quick Log
          </Button>
        )}

        <ThemeSwitcher />

        <Button asChild variant="ghost" size="icon" className="relative rounded-full hidden sm:inline-flex">
          <Link href="/dashboard/messages" title="Messages">
            <MessageCircleHeart className="h-5 w-5" />
            {unreadMessages > 0 && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {unreadMessages > 9 ? '9+' : unreadMessages}
              </span>
            )}
            <span className="sr-only">Messages</span>
          </Link>
        </Button>

        <NotificationBell />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="secondary" size="icon" className="rounded-full ring-1 ring-border/70">
              <Avatar className="h-8 w-8">
                <AvatarImage src={user?.profilePictureUrl ?? undefined} alt="User's profile picture" />
                <AvatarFallback>{userInitial}</AvatarFallback>
              </Avatar>
              <span className="sr-only">Toggle user menu</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{user?.name || 'My Account'}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/account">
                <UserIcon className="mr-2 h-4 w-4" />
                <span>Profile &amp; Theme</span>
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
  );
}
