'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ArrowRight,
  CalendarDays,
  Film,
  GlassWater,
  Heart,
  ListTodo,
  Plus,
  Utensils,
  Wine,
} from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { format } from 'date-fns';

interface Counts {
  wines: number;
  cocktails: number;
  restaurants: number;
  moviesToWatch: number;
  moviesTotal: number;
  todosOpen: number;
  todosTotal: number;
}

interface SignificantDateItem {
  id: string;
  title: string;
  date: Timestamp;
}

export default function DashboardPage() {
  const { user } = useUser();
  const [partnerName, setPartnerName] = useState<string | null>(null);
  const [counts, setCounts] = useState<Counts>({
    wines: 0,
    cocktails: 0,
    restaurants: 0,
    moviesToWatch: 0,
    moviesTotal: 0,
    todosOpen: 0,
    todosTotal: 0,
  });
  const [dates, setDates] = useState<SignificantDateItem[]>([]);

  useEffect(() => {
    if (!user?.partnerUid) {
      setPartnerName(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', user.partnerUid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setPartnerName(data.name || data.email || 'Your Partner');
        }
      },
      () => setPartnerName(null)
    );
    return () => unsub();
  }, [user?.partnerUid]);

  useEffect(() => {
    if (!user?.uid) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => setCounts((prev) => ({ ...prev, wines: snap.size })),
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => setCounts((prev) => ({ ...prev, cocktails: snap.size })),
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => setCounts((prev) => ({ ...prev, restaurants: snap.size })),
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'movies'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const toWatch = snap.docs.filter((d) => !d.data().watched).length;
          setCounts((prev) => ({
            ...prev,
            moviesToWatch: toWatch,
            moviesTotal: snap.size,
          }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'todos'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const open = snap.docs.filter((d) => !d.data().completed).length;
          setCounts((prev) => ({
            ...prev,
            todosOpen: open,
            todosTotal: snap.size,
          }));
        },
        () => {}
      )
    );

    if (user.coupleId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'significant_dates'), where('coupleId', '==', user.coupleId)),
          (snap) => {
            const list = snap.docs
              .map((d) => ({ id: d.id, ...d.data() } as SignificantDateItem))
              .filter((d) => d.date && typeof d.date.toDate === 'function');
            list.sort((a, b) => a.date.toMillis() - b.date.toMillis());
            setDates(list);
          },
          () => setDates([])
        )
      );
    } else {
      setDates([]);
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [user?.uid, user?.coupleId]);

  const trimmedName = user?.name?.trim() || '';
  const firstName =
    trimmedName && !/^[\d\s()+-]+$/.test(trimmedName)
      ? trimmedName.split(/\s+/)[0]
      : 'there';

  const dashboardItems = [
    {
      href: '/dashboard/wines',
      addHref: '/dashboard/wines/add',
      icon: Wine,
      title: 'Wine Catalog',
      description: 'Revisit every bottle and the memories you shared.',
      stat: `${counts.wines} ${counts.wines === 1 ? 'wine' : 'wines'}`,
    },
    {
      href: '/dashboard/cocktails',
      addHref: '/dashboard/cocktails/add',
      icon: GlassWater,
      title: 'Cocktail Log',
      description: 'Remember every cocktail and conversation.',
      stat: `${counts.cocktails} ${counts.cocktails === 1 ? 'cocktail' : 'cocktails'}`,
    },
    {
      href: '/dashboard/food',
      addHref: '/dashboard/food/add',
      icon: Utensils,
      title: 'Restaurant Log',
      description: 'A diary of your culinary adventures together.',
      stat: `${counts.restaurants} ${counts.restaurants === 1 ? 'spot' : 'spots'}`,
    },
    {
      href: '/dashboard/movies',
      icon: Film,
      title: 'Movie Watchlist',
      description: 'Your shared list of movies to watch next.',
      stat: `${counts.moviesToWatch} to watch`,
    },
    {
      href: '/dashboard/todos',
      icon: ListTodo,
      title: 'Shared To-Do List',
      description: 'Tackle your goals and tasks as a team.',
      stat: `${counts.todosOpen} open`,
    },
  ];

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-headline text-3xl font-bold">
            Welcome back, {firstName}
          </h1>
          <p className="text-muted-foreground">
            Here&apos;s an overview of your shared world.
          </p>
        </div>
        {partnerName ? (
          <Link href="/dashboard/account">
            <Badge
              variant="secondary"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm hover:bg-secondary/80"
            >
              <Heart className="h-3.5 w-3.5 fill-primary text-primary" />
              Paired with {partnerName}
            </Badge>
          </Link>
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/account">
              <Heart className="h-4 w-4 mr-2 text-primary" />
              Invite Your Partner
            </Link>
          </Button>
        )}
      </div>

      <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
        {dashboardItems.map((item) => (
          <Card
            key={item.href}
            className="group h-full transition-all duration-200 hover:shadow-xl hover:border-primary/50 flex flex-col justify-between"
          >
            <CardHeader>
              <div className="flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <CardTitle className="font-headline text-xl">
                      <Link href={item.href} className="hover:underline">
                        {item.title}
                      </Link>
                    </CardTitle>
                  </div>
                  <CardDescription>{item.description}</CardDescription>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <item.icon className="h-5 w-5" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-3">
                <Badge variant="outline" className="font-medium tabular-nums">
                  {item.stat}
                </Badge>
                <Link
                  href={item.href}
                  className="flex items-center gap-1.5 text-sm font-semibold text-accent transition-colors group-hover:text-primary"
                >
                  <span>Open</span>
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
              </div>
              {item.addHref && (
                <Button asChild variant="ghost" size="sm" className="h-8 px-2.5">
                  <Link href={item.addHref}>
                    <Plus className="h-4 w-4 mr-1" />
                    Add
                  </Link>
                </Button>
              )}
            </CardContent>
          </Card>
        ))}

        {dates.length > 0 && (
          <Card className="h-full flex flex-col justify-between border-primary/20 bg-primary/[0.03]">
            <CardHeader>
              <div className="flex items-start justify-between">
                <div className="space-y-1">
                  <CardTitle className="font-headline text-xl">
                    Significant Dates
                  </CardTitle>
                  <CardDescription>Your special milestones</CardDescription>
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <CalendarDays className="h-5 w-5" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {dates.slice(0, 3).map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between text-sm rounded-md bg-background/80 px-3 py-2 border"
                >
                  <span className="font-medium truncate pr-2">{d.title}</span>
                  <span className="text-xs text-muted-foreground whitespace-nowrap">
                    {format(d.date.toDate(), 'MMM d, yyyy')}
                  </span>
                </div>
              ))}
              <div className="pt-1">
                <Link
                  href="/dashboard/account"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
                >
                  Manage dates
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </main>
  );
}
