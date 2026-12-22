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
  Home,
  MessageCircleHeart,
  Plus,
  Gamepad2,
  FolderHeart,
  CalendarDays,
  Lock,
  Shield,
  Sparkles,
} from 'lucide-react';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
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
import { useScrollDirection } from '@/hooks/use-scroll-direction';

const navItems = [
  { href: '/dashboard', icon: Home, label: 'Home Feed', exact: true },
  { href: '/dashboard/calendar', icon: CalendarDays, label: 'Calendar' },
  { href: '/dashboard/albums', icon: FolderHeart, label: 'Albums' },
  { href: '/dashboard/games', icon: Gamepad2, label: 'Games' },
  { href: '/dashboard/wines', icon: Wine, label: 'Wines' },
  { href: '/dashboard/cocktails', icon: GlassWater, label: 'Cocktails' },
  { href: '/dashboard/food', icon: Utensils, label: 'Restaurants' },
  { href: '/dashboard/movies', icon: Film, label: 'Movies' },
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
  const isNavVisible = useScrollDirection({ disabled: isSheetOpen });
  const isPaired = Boolean(user?.partnerUid);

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
    <header
      className={cn(
        'sticky top-0 z-10 flex h-16 items-center justify-between border-b border-border/70 bg-background/80 backdrop-blur-xl px-4 sm:px-6 transition-transform duration-300 ease-out will-change-transform sm:translate-y-0',
        isNavVisible ? 'translate-y-0' : '-translate-y-full'
      )}
    >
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
                <SchmoopieLogo className="h-8 w-8 shrink-0" />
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
                    {item.href === '/dashboard/messages' && isPaired && unreadMessages > 0 && (
                      <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                        {unreadMessages}
                      </span>
                    )}
                    {item.href === '/dashboard/messages' && !isPaired && (
                      <Lock className="h-3.5 w-3.5 text-muted-foreground/70" />
                    )}
                  </Link>
                );
              })}
              {/* STRICTLY HIDDEN WHEN PAIRED */}
              {!isPaired && (
                <Link
                  href="/dashboard/discover"
                  onClick={() => setIsSheetOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 mt-1 border border-primary/20 bg-primary/5 transition-all',
                    pathname.startsWith('/dashboard/discover')
                      ? 'bg-primary/15 text-primary font-semibold'
                      : 'text-primary hover:bg-primary/10'
                  )}
                >
                  <Sparkles className="h-4 w-4" />
                  <span className="flex-1">Find My Schmoopie</span>
                </Link>
              )}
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
                <UserIcon className="h-4 w-4" />
                Profile
              </Link>
              <Link
                href="/dashboard/settings"
                onClick={() => setIsSheetOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:text-primary',
                  pathname.startsWith('/dashboard/settings') && 'bg-primary/15 text-primary font-semibold'
                )}
              >
                <Settings className="h-4 w-4" />
                Settings
              </Link>
              {isAdmin && (
                <Link
                  href="/admin"
                  onClick={() => setIsSheetOpen(false)}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-all hover:text-primary',
                    pathname.startsWith('/admin') && 'bg-primary/15 text-primary font-semibold'
                  )}
                >
                  <Shield className="h-4 w-4 text-primary" />
                  <span className="flex-1">Admin Panel</span>
                  {hasNewErrors && <span className="h-2 w-2 rounded-full bg-destructive" />}
                </Link>
              )}
              <div className="mt-2 pt-2.5 border-t border-border/60 flex items-center justify-center gap-2.5 text-xs text-muted-foreground">
                <Link href="/privacy" onClick={() => setIsSheetOpen(false)} className="hover:text-foreground">
                  Privacy
                </Link>
                <span>·</span>
                <Link href="/terms" onClick={() => setIsSheetOpen(false)} className="hover:text-foreground">
                  Terms
                </Link>
                <span>·</span>
                <Link href="/support" onClick={() => setIsSheetOpen(false)} className="hover:text-foreground">
                  Support
                </Link>
              </div>
            </nav>
          </SheetContent>
        </Sheet>

        <Link href="/dashboard" className="flex items-center gap-2 sm:hidden">
          <SchmoopieLogo className="h-7 w-7 shrink-0" />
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
                <span>Profile</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/dashboard/settings">
                <Settings className="mr-2 h-4 w-4" />
                <span>Settings</span>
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
