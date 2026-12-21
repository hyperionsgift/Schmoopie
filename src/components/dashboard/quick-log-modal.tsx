'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/context/user-context';
import { CheckInDialog } from '@/components/checkins/check-in-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CalendarDays,
  Film,
  FolderHeart,
  Gamepad2,
  GlassWater,
  ListTodo,
  MapPinCheckInside,
  Sparkles,
  Utensils,
  Wine,
} from 'lucide-react';

interface QuickLogModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function QuickLogModal({ open, onOpenChange }: QuickLogModalProps) {
  const router = useRouter();
  const { user } = useUser();
  const [isCheckInOpen, setIsCheckInOpen] = useState(false);
  const isPaired = Boolean(user?.partnerUid);

  const quickActions = [
    {
      href: '__CHECKIN__',
      icon: MapPinCheckInside,
      title: 'Check In',
      subtitle: isPaired ? 'Log where you two are right now' : 'Drop a pin & build Taste DNA',
      accent: 'from-primary/25 to-rose-500/20 text-primary',
    },
    {
      href: '/dashboard/calendar',
      icon: CalendarDays,
      title: isPaired ? 'Plan a Date' : 'Plan an Event',
      subtitle: isPaired ? 'Shared calendar & Google sync' : 'Personal calendar & Google sync',
      accent: 'from-fuchsia-500/20 to-pink-500/20 text-fuchsia-400',
    },
    {
      href: '/dashboard/albums',
      icon: FolderHeart,
      title: 'Photo Albums',
      subtitle: isPaired ? 'Organize shared memories' : 'Organize your memories',
      accent: 'from-rose-500/20 to-amber-500/20 text-rose-400',
    },
    {
      href: '/dashboard/games',
      icon: Gamepad2,
      title: 'Game Night',
      subtitle: 'Gin Rummy, Cribbage, Yahtzee & more',
      accent: 'from-amber-500/20 to-orange-500/20 text-amber-400',
    },
    {
      href: '/dashboard/wines/add',
      icon: Wine,
      title: 'Log a Wine',
      subtitle: 'Scan label or search web',
      accent: 'from-rose-500/20 to-purple-500/20 text-rose-400',
    },
    {
      href: '/dashboard/cocktails/add',
      icon: GlassWater,
      title: 'Log a Cocktail',
      subtitle: 'Scan menu or rate a drink',
      accent: 'from-amber-500/20 to-yellow-500/20 text-amber-400',
    },
    {
      href: '/dashboard/food/add',
      icon: Utensils,
      title: 'Log a Restaurant',
      subtitle: 'AI location & dish log',
      accent: 'from-emerald-500/20 to-teal-500/20 text-emerald-400',
    },
    {
      href: '/dashboard/movies',
      icon: Film,
      title: 'Add a Movie',
      subtitle: 'Queue & theater showtimes',
      accent: 'from-sky-500/20 to-indigo-500/20 text-sky-400',
    },
    {
      href: '/dashboard/todos',
      icon: ListTodo,
      title: 'Add a To-Do',
      subtitle: isPaired ? 'Shared couple checklist' : 'Personal bucket list & tasks',
      accent: 'from-violet-500/20 to-fuchsia-500/20 text-violet-400',
    },
  ];

  const handleNavigate = (href: string) => {
    onOpenChange(false);
    if (href === '__CHECKIN__') {
      setIsCheckInOpen(true);
      return;
    }
    router.push(href);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[88vh] overflow-y-auto bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-headline text-2xl">
              <Sparkles className="h-5 w-5 text-primary" />
              Quick Log
            </DialogTitle>
            <DialogDescription>
              {isPaired
                ? 'Capture a shared moment in one tap.'
                : 'Capture a favorite moment, spot, or vibe in one tap.'}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 pt-2">
            {quickActions.map((item) => (
              <button
                key={item.href}
                type="button"
                onClick={() => handleNavigate(item.href)}
                className="group flex flex-col items-start gap-2.5 rounded-xl border border-border/70 bg-background/50 p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-muted/50 hover:shadow-md"
              >
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br ${item.accent}`}
                >
                  <item.icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="font-semibold text-sm text-foreground">{item.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.subtitle}</p>
                </div>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <CheckInDialog open={isCheckInOpen} onOpenChange={setIsCheckInOpen} />
    </>
  );
}
