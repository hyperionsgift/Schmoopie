'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, MessageCircleHeart, Plus, Utensils, Wine } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useUnreadMessagesCount } from '@/hooks/use-unread-messages';

interface MobileBottomNavProps {
  onQuickLog: () => void;
}

export function MobileBottomNav({ onQuickLog }: MobileBottomNavProps) {
  const pathname = usePathname();
  const unreadCount = useUnreadMessagesCount();

  const isHome = pathname === '/dashboard';
  const isDrinks =
    pathname.startsWith('/dashboard/wines') || pathname.startsWith('/dashboard/cocktails');
  const isFood = pathname.startsWith('/dashboard/food');
  const isMessages = pathname.startsWith('/dashboard/messages');

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-3 inset-x-3 z-30 sm:hidden"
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
          href="/dashboard/wines"
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isDrinks ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Wine className="h-5 w-5" />
          <span>Drinks</span>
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
          href="/dashboard/food"
          className={cn(
            'flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isFood ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <Utensils className="h-5 w-5" />
          <span>Food</span>
        </Link>

        <Link
          href="/dashboard/messages"
          className={cn(
            'relative flex flex-col items-center gap-0.5 rounded-xl px-3 py-1.5 text-[11px] font-medium transition-colors',
            isMessages ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          <div className="relative">
            <MessageCircleHeart className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -right-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </div>
          <span>Chat</span>
        </Link>
      </div>
    </nav>
  );
}
