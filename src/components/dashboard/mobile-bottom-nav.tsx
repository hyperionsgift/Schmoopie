'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Home, Lock, MessageCircleHeart, Plus, Gamepad2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUnreadMessagesCount } from '@/hooks/use-unread-messages';
import { useScrollDirection } from '@/hooks/use-scroll-direction';
import { useUser } from '@/context/user-context';

interface MobileBottomNavProps {
  onQuickLog: () => void;
}

export function MobileBottomNav({ onQuickLog }: MobileBottomNavProps) {
  const pathname = usePathname();
  const { user } = useUser();
  const unreadCount = useUnreadMessagesCount();
  const isNavVisible = useScrollDirection();
  const isPaired = Boolean(user?.partnerUid);

  const isHome = pathname === '/dashboard' || pathname.startsWith('/dashboard/feed');
  const isCalendar = pathname.startsWith('/dashboard/calendar');
  const isGames =
    pathname.startsWith('/dashboard/games') || pathname.startsWith('/dashboard/rummy');
  const isMessages = pathname.startsWith('/dashboard/messages');

  return (
    <nav
      aria-label="Mobile navigation"
      className={cn(
        'fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] inset-x-3 z-30 sm:hidden transition-all duration-300 ease-out will-change-transform',
        isNavVisible
          ? 'translate-y-0 opacity-100'
          : 'translate-y-[140%] opacity-0 pointer-events-none'
      )}
    >
      <div className="schmoopie-glass mx-auto flex max-w-md items-center justify-around rounded-2xl px-2 py-2">
        <Link
          href="/dashboard"
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isHome ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </Link>

        <Link
          href="/dashboard/calendar"
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isCalendar ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <CalendarDays className="h-5 w-5" />
          <span>Calendar</span>
        </Link>

        <button
          type="button"
          onClick={onQuickLog}
          aria-label="Quick Log"
          className="schmoopie-cta -mt-5 flex h-12 w-12 items-center justify-center rounded-full shadow-xl ring-4 ring-background"
        >
          <Plus className="h-6 w-6" />
        </button>

        <Link
          href="/dashboard/games"
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isGames ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Gamepad2 className="h-5 w-5" />
          <span>Games</span>
        </Link>

        <Link
          href="/dashboard/messages"
          className={cn(
            'relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isMessages
              ? 'text-primary'
              : isPaired
                ? 'text-muted-foreground hover:text-foreground'
                : 'text-muted-foreground/65 hover:text-foreground'
          )}
        >
          <div className="relative">
            <MessageCircleHeart className="h-5 w-5" />
            {isPaired && unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
            {!isPaired && (
              <span
                className="absolute -top-1 -right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-background"
                title="Pair with your partner to unlock chat"
              >
                <Lock className="h-2 w-2" />
              </span>
            )}
          </div>
          <span>Chat</span>
        </Link>
      </div>
    </nav>
  );
}
