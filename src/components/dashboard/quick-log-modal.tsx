'use client';

import { useRouter } from 'next/navigation';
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
  Sparkles,
  Utensils,
  Wine,
} from 'lucide-react';

interface QuickLogModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const quickActions = [
  {
    href: '/dashboard/calendar',
    icon: CalendarDays,
    title: 'Plan a Date',
    subtitle: 'Shared calendar & Google sync',
    accent: 'from-fuchsia-500/20 to-pink-500/20 text-fuchsia-400',
  },
  {
    href: '/dashboard/albums',
    icon: FolderHeart,
    title: 'Photo Albums',
    subtitle: 'Organize shared memories',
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
    subtitle: 'Shared couple checklist',
    accent: 'from-violet-500/20 to-fuchsia-500/20 text-violet-400',
  },
];

export function QuickLogModal({ open, onOpenChange }: QuickLogModalProps) {
  const router = useRouter();

  const handleNavigate = (href: string) => {
    onOpenChange(false);
    router.push(href);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-card border-primary/25 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-headline text-2xl">
            <Sparkles className="h-5 w-5 text-primary" />
            Quick Log
          </DialogTitle>
          <DialogDescription>
            Capture a shared moment in one tap.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3 pt-2">
          {quickActions.map((item) => (
            <button
              key={item.href}
              type="button"
              onClick={() => handleNavigate(item.href)}
              className="group flex flex-col items-start gap-2.5 rounded-xl border border-border/70 bg-background/50 p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:bg-muted/50 hover:shadow-md"
            >
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br ${item.accent}`}
              >
                <item.icon className="h-5 w-5" />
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
  );
}
