'use client';

import Link from 'next/link';
import {
  Wine,
  GlassWater,
  Utensils,
  Film,
  ListTodo,
  Settings,
  User,
  Home,
  MessageCircleHeart,
  Gamepad2,
  FolderHeart,
  CalendarDays,
  Lock,
  Shield,
  Sparkles,
} from 'lucide-react';
import { SchmoopieLogo } from '@/components/shared/schmoopie-logo';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { useUser } from '@/context/user-context';
import { useState, useEffect } from 'react';
import { db } from '@/lib/firebase';
import { collection, query, onSnapshot, limit } from 'firebase/firestore';
import { useUnreadMessagesCount } from '@/hooks/use-unread-messages';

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
  { href: '/dashboard/messages', icon: MessageCircleHeart, label: 'Messages', showUnread: true },
];

export function AppSidebar() {
  const pathname = usePathname();
  const { user } = useUser();
  const [hasNewErrors, setHasNewErrors] = useState(false);
  const unreadMessages = useUnreadMessagesCount();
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

  return (
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar/80 backdrop-blur-xl sm:flex">
      <div className="flex h-16 items-center border-b border-sidebar-border px-5">
        <Link href="/dashboard" className="flex items-center gap-2.5 group">
          <SchmoopieLogo className="h-9 w-9 shrink-0 shadow-sm transition-transform group-hover:scale-105" />
          <div>
            <span className="font-headline text-lg font-bold tracking-tight block leading-none">
              Schmoopie
            </span>
            <span className="text-[11px] text-muted-foreground tracking-wide">
              {isPaired ? 'Shared Moments' : 'You Do You'}
            </span>
          </div>
        </Link>
      </div>

      <div className="flex-1 overflow-auto py-4">
        <nav className="grid gap-1 px-3 text-sm font-medium">
          {navItems.map((item) => {
            const isActive = item.exact
              ? pathname === item.href
              : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all',
                  isActive
                    ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/25 shadow-sm'
                    : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
                )}
              >
                <item.icon className={cn('h-4 w-4', isActive && 'text-primary')} />
                <span className="flex-1">{item.label}</span>
                {item.showUnread && isPaired && unreadMessages > 0 && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-bold text-primary-foreground tabular-nums">
                    {unreadMessages > 99 ? '99+' : unreadMessages}
                  </span>
                )}
                {item.showUnread && !isPaired && (
                  <Lock className="h-3.5 w-3.5 text-muted-foreground/70" />
                )}
              </Link>
            );
          })}
          {/* STRICTLY HIDDEN WHEN PAIRED */}
          {!isPaired && (
            <Link
              href="/dashboard/discover"
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all mt-1 border border-primary/20 bg-primary/5',
                pathname.startsWith('/dashboard/discover')
                  ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/30 shadow-sm'
                  : 'text-primary hover:bg-primary/10'
              )}
            >
              <Sparkles className="h-4 w-4 text-primary" />
              <span className="flex-1">Find My Schmoopie</span>
            </Link>
          )}
        </nav>
      </div>

      <div className="mt-auto border-t border-sidebar-border p-3">
        <nav className="grid gap-1 text-sm font-medium">
          <Link
            href="/dashboard/account"
            className={cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all',
              pathname.startsWith('/dashboard/account')
                ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/25'
                : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
            )}
          >
            <User className={cn('h-4 w-4', pathname.startsWith('/dashboard/account') && 'text-primary')} />
            Profile
          </Link>
          <Link
            href="/dashboard/settings"
            className={cn(
              'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all',
              pathname.startsWith('/dashboard/settings')
                ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/25'
                : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
            )}
          >
            <Settings className={cn('h-4 w-4', pathname.startsWith('/dashboard/settings') && 'text-primary')} />
            Settings
          </Link>
          {isAdmin && (
            <Link
              href="/admin"
              className={cn(
                'flex items-center gap-3 rounded-xl px-3 py-2.5 transition-all',
                pathname.startsWith('/admin')
                  ? 'bg-primary/15 text-primary font-semibold ring-1 ring-primary/25'
                  : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'
              )}
            >
              <Shield className="h-4 w-4 text-primary" />
              <span className="flex-1">Admin Panel</span>
              {hasNewErrors && (
                <span className="h-2 w-2 rounded-full bg-destructive" />
              )}
            </Link>
          )}
        </nav>
        <div className="mt-3 pt-2.5 border-t border-sidebar-border/60 flex items-center justify-center gap-2 text-[11px] text-muted-foreground">
          <Link href="/privacy" className="hover:text-foreground transition-colors">
            Privacy
          </Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-foreground transition-colors">
            Terms
          </Link>
          <span>·</span>
          <Link href="/support" className="hover:text-foreground transition-colors">
            Support
          </Link>
        </div>
      </div>
    </aside>
  );
}
