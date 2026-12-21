'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  ArrowRight,
  CalendarDays,
  Film,
  FolderHeart,
  Gamepad2,
  GlassWater,
  Heart,
  ListTodo,
  Plus,
  Sparkles,
  Star,
  Utensils,
  Wine,
} from 'lucide-react';
import { useUser, type User } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { format, differenceInCalendarDays } from 'date-fns';

interface Counts {
  wines: number;
  cocktails: number;
  restaurants: number;
  moviesToWatch: number;
  todosOpen: number;
  posts: number;
  albums: number;
  rummyPlayed: number;
  rummyActiveScore: string | null;
  coupleGamesPlayed: number;
  coupleGamesActiveCount: number;
}

interface SignificantDateItem {
  id: string;
  title: string;
  date: Timestamp;
}

interface MomentPreview {
  id: string;
  type: 'wine' | 'cocktail' | 'restaurant';
  href: string;
  title: string;
  subtitle: string;
  photoUrl?: string | null;
  createdAtMs: number;
  createdLabel: string;
  ratings: Array<{ name: string; rating: number }>;
  bothLoved: boolean;
}

function getNextAnnualMilestone(dates: SignificantDateItem[]): {
  title: string;
  daysUntil: number;
  dateLabel: string;
} | null {
  if (dates.length === 0) return null;
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  let best: { title: string; daysUntil: number; dateLabel: string } | null = null;
  for (const item of dates) {
    const raw = item.date?.toDate?.();
    if (!raw) continue;
    let nextOcc = new Date(today.getFullYear(), raw.getMonth(), raw.getDate());
    if (nextOcc < startOfToday) {
      nextOcc = new Date(today.getFullYear() + 1, raw.getMonth(), raw.getDate());
    }
    const days = differenceInCalendarDays(nextOcc, startOfToday);
    if (!best || days < best.daysUntil) {
      best = {
        title: item.title,
        daysUntil: days,
        dateLabel: format(nextOcc, 'MMM d'),
      };
    }
  }
  return best;
}

export default function DashboardPage() {
  const { user } = useUser();
  const [partner, setPartner] = useState<User | null>(null);

  const [counts, setCounts] = useState<Counts>({
    wines: 0,
    cocktails: 0,
    restaurants: 0,
    moviesToWatch: 0,
    todosOpen: 0,
    posts: 0,
    albums: 0,
    rummyPlayed: 0,
    rummyActiveScore: null,
    coupleGamesPlayed: 0,
    coupleGamesActiveCount: 0,
  });
  const [wineMoments, setWineMoments] = useState<MomentPreview[]>([]);
  const [cocktailMoments, setCocktailMoments] = useState<MomentPreview[]>([]);
  const [restaurantMoments, setRestaurantMoments] = useState<MomentPreview[]>([]);
  const [dates, setDates] = useState<SignificantDateItem[]>([]);

  useEffect(() => {
    if (!user?.partnerUid) {
      setPartner(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', user.partnerUid),
      (snap) => {
        if (snap.exists()) {
          setPartner({ uid: snap.id, ...snap.data() } as User);
        } else {
          setPartner(null);
        }
      },
      () => setPartner(null)
    );
    return () => unsub();
  }, [user?.partnerUid]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCounts((prev) => ({ ...prev, wines: snap.size }));
          const list: MomentPreview[] = snap.docs.map((d) => {
            const data = d.data();
            const summary = data.ratingsSummary
              ? (Object.values(data.ratingsSummary) as Array<{ name: string; rating: number }>)
              : [];
            const bothLoved = summary.length >= 2 && summary.every((r) => r.rating >= 4.5);
            const createdDate = data.createdAt?.toDate?.();
            const rawWineName = String(data.wineName || 'Untitled Wine');
            const rawVintage = data.vintage ? String(data.vintage) : '';
            const displayWineTitle =
              rawVintage && !rawWineName.includes(rawVintage)
                ? `${rawWineName} ${rawVintage}`
                : rawWineName;
            return {
              id: d.id,
              type: 'wine',
              href: `/dashboard/wines/${d.id}`,
              title: displayWineTitle,
              subtitle: data.winery || 'Wine Cellar',
              photoUrl: data.photoUrl || null,
              createdAtMs: data.createdAt?.toMillis?.() ?? 0,
              createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
              ratings: summary,
              bothLoved,
            };
          });
          setWineMoments(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCounts((prev) => ({ ...prev, cocktails: snap.size }));
          const list: MomentPreview[] = snap.docs.map((d) => {
            const data = d.data();
            const summary = data.ratingsSummary
              ? (Object.values(data.ratingsSummary) as Array<{ name: string; rating: number }>)
              : [];
            const bothLoved = summary.length >= 2 && summary.every((r) => r.rating >= 4.5);
            const createdDate = data.createdAt?.toDate?.();
            return {
              id: d.id,
              type: 'cocktail',
              href: `/dashboard/cocktails/${d.id}`,
              title: data.cocktailName || 'Untitled Cocktail',
              subtitle: [data.venueName, data.locationCity].filter(Boolean).join(' · ') || 'Cocktail Log',
              photoUrl: data.photoUrl || null,
              createdAtMs: data.createdAt?.toMillis?.() ?? 0,
              createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
              ratings: summary,
              bothLoved,
            };
          });
          setCocktailMoments(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCounts((prev) => ({ ...prev, restaurants: snap.size }));
          const list: MomentPreview[] = snap.docs.map((d) => {
            const data = d.data();
            const reviews = data.reviews
              ? (Object.values(data.reviews) as Array<{ userName: string; rating: number }>).map(
                  (r) => ({ name: r.userName, rating: r.rating })
                )
              : [];
            const bothLoved = reviews.length >= 2 && reviews.every((r) => r.rating >= 4.5);
            const createdDate = data.createdAt?.toDate?.();
            return {
              id: d.id,
              type: 'restaurant',
              href: `/dashboard/food/${d.id}`,
              title: data.venueName || 'Untitled Restaurant',
              subtitle:
                [data.locationCity, data.locationState].filter(Boolean).join(', ') || 'Restaurant Log',
              photoUrl: data.photoUrl || null,
              createdAtMs: data.createdAt?.toMillis?.() ?? 0,
              createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
              ratings: reviews,
              bothLoved,
            };
          });
          setRestaurantMoments(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'movies'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const toWatch = snap.docs.filter((d) => !d.data().watched).length;
          setCounts((prev) => ({ ...prev, moviesToWatch: toWatch }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'todos'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const open = snap.docs.filter((d) => !d.data().completed).length;
          setCounts((prev) => ({ ...prev, todosOpen: open }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'rummy_games'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const docs = snap.docs.map((d) => d.data());
          const active = docs.find((g) => g.status === 'active');
          const completedCount = docs.filter((g) => g.status === 'completed').length;
          setCounts((prev) => ({
            ...prev,
            rummyPlayed: completedCount,
            rummyActiveScore: active
              ? `${active.player1Total ?? 0}–${active.player2Total ?? 0}`
              : null,
          }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couple_games'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const docs = snap.docs.map((d) => d.data());
          const completedCount = docs.filter((g) => g.status === 'completed').length;
          const activeCount = docs.filter((g) => g.status === 'active').length;
          setCounts((prev) => ({
            ...prev,
            coupleGamesPlayed: completedCount,
            coupleGamesActiveCount: activeCount,
          }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'posts'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCounts((prev) => ({ ...prev, posts: snap.size }));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'albums'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCounts((prev) => ({ ...prev, albums: snap.size }));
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

    return () => unsubs.forEach((u) => u());
  }, [user?.uid, user?.coupleId]);

  const recentMoments = useMemo(() => {
    return [...wineMoments, ...cocktailMoments, ...restaurantMoments]
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 6);
  }, [wineMoments, cocktailMoments, restaurantMoments]);

  const nextMilestone = useMemo(() => getNextAnnualMilestone(dates), [dates]);

  const trimmedName = user?.name?.trim() || '';
  const firstName =
    trimmedName && !/^[\d\s()+-]+$/.test(trimmedName)
      ? trimmedName.split(/\s+/)[0]
      : 'there';
  const partnerFirstName = partner?.name?.trim()?.split(/\s+/)[0] || null;

  const userInitial = (trimmedName || user?.email || user?.phoneNumber || '?').charAt(0).toUpperCase();
  const partnerInitial = (partner?.name || partner?.email || '?').charAt(0).toUpperCase();

  const totalGamesPlayed = counts.rummyPlayed + counts.coupleGamesPlayed;
  const activeGamesCount = (counts.rummyActiveScore ? 1 : 0) + counts.coupleGamesActiveCount;
  const gamesStat = counts.rummyActiveScore
    ? `Live · ${counts.rummyActiveScore}`
    : activeGamesCount > 0
      ? `${activeGamesCount} live`
      : totalGamesPlayed > 0
        ? `${totalGamesPlayed} ${totalGamesPlayed === 1 ? 'game' : 'games'}`
        : '6 games';

  const bentoTiles = [
    {
      href: '/dashboard/feed',
      icon: Sparkles,
      title: 'Moments Feed',
      stat: `${counts.posts} ${counts.posts === 1 ? 'post' : 'posts'}`,
      description: 'Photos, updates & reactions',
    },
    {
      href: '/dashboard/albums',
      icon: FolderHeart,
      title: 'Photo Albums',
      stat: `${counts.albums} ${counts.albums === 1 ? 'album' : 'albums'}`,
      description: 'Curated shared galleries',
    },
    {
      href: '/dashboard/games',
      icon: Gamepad2,
      title: 'Games',
      stat: gamesStat,
      description: 'Gin Rummy, Cribbage, Yahtzee & more',
    },
    {
      href: '/dashboard/wines',
      addHref: '/dashboard/wines/add',
      icon: Wine,
      title: 'Wine Cellar',
      stat: `${counts.wines} ${counts.wines === 1 ? 'bottle' : 'bottles'}`,
      description: 'Bottles & tasting notes',
    },
    {
      href: '/dashboard/cocktails',
      addHref: '/dashboard/cocktails/add',
      icon: GlassWater,
      title: 'Cocktails',
      stat: `${counts.cocktails} ${counts.cocktails === 1 ? 'drink' : 'drinks'}`,
      description: 'Craft pours & bars',
    },
    {
      href: '/dashboard/food',
      addHref: '/dashboard/food/add',
      icon: Utensils,
      title: 'Restaurants',
      stat: `${counts.restaurants} ${counts.restaurants === 1 ? 'spot' : 'spots'}`,
      description: 'Venues & standout dishes',
    },
    {
      href: '/dashboard/movies',
      icon: Film,
      title: 'Movie Night',
      stat: `${counts.moviesToWatch} to watch`,
      description: 'Watchlist & showtimes',
    },
    {
      href: '/dashboard/todos',
      icon: ListTodo,
      title: 'Shared To-Dos',
      stat: `${counts.todosOpen} open`,
      description: 'Goals & date ideas',
    },
  ];

  const totalCataloged = counts.wines + counts.cocktails + counts.restaurants + counts.posts;

  return (
    <main className="flex-1 p-4 md:p-8 space-y-6 md:space-y-8 max-w-7xl w-full mx-auto">
      {/* Spatial Bento Couple Hero */}
      <section className="schmoopie-glass relative overflow-hidden rounded-3xl p-5 md:p-7">
        <div
          className="pointer-events-none absolute -top-24 right-10 h-56 w-56 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative z-10 flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4 min-w-0">
            {/* Overlapping couple avatar rings */}
            <div className="flex items-center shrink-0">
              <Avatar className="h-14 w-14 md:h-16 md:w-16 ring-2 ring-primary/60 shadow-lg">
                <AvatarImage src={user?.profilePictureUrl ?? undefined} alt={firstName} />
                <AvatarFallback className="text-lg font-bold bg-primary/20 text-primary">
                  {userInitial}
                </AvatarFallback>
              </Avatar>
              {partner ? (
                <Avatar className="-ml-4 h-14 w-14 md:h-16 md:w-16 ring-2 ring-accent/70 shadow-lg">
                  <AvatarImage src={partner.profilePictureUrl ?? undefined} alt={partner.name || 'Partner'} />
                  <AvatarFallback className="text-lg font-bold bg-accent/25 text-foreground">
                    {partnerInitial}
                  </AvatarFallback>
                </Avatar>
              ) : (
                <Link
                  href="/dashboard/account"
                  title="Invite your partner"
                  className="-ml-4 flex h-14 w-14 md:h-16 md:w-16 items-center justify-center rounded-full border-2 border-dashed border-primary/50 bg-background/60 text-primary transition hover:border-primary hover:bg-primary/10"
                >
                  <Heart className="h-5 w-5" />
                </Link>
              )}
            </div>

            <div className="space-y-1.5 min-w-0">
              <h1 className="font-headline text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight truncate">
                Welcome back, {firstName}
              </h1>
              <div className="flex flex-wrap items-center gap-2">
                {partnerFirstName ? (
                  <Link href="/dashboard/account">
                    <Badge
                      variant="secondary"
                      className="rounded-full px-3 py-0.5 text-xs font-medium bg-secondary/80 hover:bg-secondary"
                    >
                      <Heart className="h-3 w-3 mr-1.5 fill-primary text-primary" />
                      {firstName} &amp; {partnerFirstName}
                    </Badge>
                  </Link>
                ) : (
                  <Link href="/dashboard/account">
                    <Badge
                      variant="outline"
                      className="rounded-full px-3 py-0.5 text-xs font-medium border-primary/40 text-primary hover:bg-primary/10"
                    >
                      <Heart className="h-3 w-3 mr-1.5" />
                      Invite Your Partner
                    </Badge>
                  </Link>
                )}

                {nextMilestone && (
                  <Link href="/dashboard/account">
                    <Badge
                      variant="secondary"
                      className="rounded-full px-3 py-0.5 text-xs font-semibold bg-primary/15 text-primary border border-primary/25"
                    >
                      <CalendarDays className="h-3 w-3 mr-1.5" />
                      {nextMilestone.daysUntil === 0
                        ? `Today · ${nextMilestone.title}!`
                        : `${nextMilestone.daysUntil} ${nextMilestone.daysUntil === 1 ? 'day' : 'days'} · ${nextMilestone.title}`}
                    </Badge>
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* Compact Couple Snapshot Stats */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 shrink-0 md:w-auto">
            <Link
              href="/dashboard/feed"
              className="min-w-[82px] rounded-2xl border border-border/60 bg-background/40 px-3 py-2 text-center transition hover:border-primary/40"
            >
              <p className="font-headline text-lg md:text-xl font-bold tabular-nums leading-tight">
                {totalCataloged}
              </p>
              <p className="text-[11px] text-muted-foreground whitespace-nowrap">Moments</p>
            </Link>
            <Link
              href="/dashboard/albums"
              className="min-w-[82px] rounded-2xl border border-border/60 bg-background/40 px-3 py-2 text-center transition hover:border-primary/40"
            >
              <p className="font-headline text-lg md:text-xl font-bold tabular-nums leading-tight">
                {counts.albums}
              </p>
              <p className="text-[11px] text-muted-foreground whitespace-nowrap">Albums</p>
            </Link>
            <Link
              href="/dashboard/games"
              className="min-w-[82px] rounded-2xl border border-border/60 bg-background/40 px-3 py-2 text-center transition hover:border-primary/40"
            >
              <p className="font-headline text-sm md:text-base font-bold tabular-nums leading-tight truncate pt-0.5">
                {gamesStat.replace(/^Live · /, '')}
              </p>
              <p className="text-[11px] text-muted-foreground whitespace-nowrap">Games</p>
            </Link>
          </div>
        </div>
      </section>

      {/* Recent Shared Moments Photo Strip */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline text-2xl font-bold tracking-tight">
              Recent Shared Moments
            </h2>
            <p className="text-sm text-muted-foreground">
              Your latest bottles, pours, and dining adventures together.
            </p>
          </div>
          {recentMoments.length > 0 && (
            <Button asChild variant="ghost" size="sm" className="rounded-full">
              <Link href="/dashboard/food">
                Explore All
                <ArrowRight className="h-4 w-4 ml-1.5" />
              </Link>
            </Button>
          )}
        </div>

        {recentMoments.length === 0 ? (
          <Card className="schmoopie-glass rounded-2xl border-dashed">
            <CardContent className="flex flex-col items-center justify-center py-12 text-center space-y-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <Sparkles className="h-7 w-7" />
              </div>
              <div className="space-y-1 max-w-md">
                <h3 className="font-headline text-xl font-bold">Start your shared story</h3>
                <p className="text-sm text-muted-foreground">
                  Log your first wine, cocktail, or favorite restaurant—complete with AI label scanning and automatic web photos.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <Button asChild size="sm" className="rounded-full">
                  <Link href="/dashboard/wines/add">
                    <Wine className="h-4 w-4 mr-1.5" />
                    Log a Wine
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="rounded-full">
                  <Link href="/dashboard/cocktails/add">
                    <GlassWater className="h-4 w-4 mr-1.5" />
                    Log a Cocktail
                  </Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="rounded-full">
                  <Link href="/dashboard/food/add">
                    <Utensils className="h-4 w-4 mr-1.5" />
                    Log a Restaurant
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {recentMoments.map((moment) => {
              const Icon =
                moment.type === 'wine' ? Wine : moment.type === 'cocktail' ? GlassWater : Utensils;
              return (
                <Link key={`${moment.type}-${moment.id}`} href={moment.href} className="group block">
                  <Card className="schmoopie-glass overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-2xl h-full flex flex-col">
                    <div className="relative aspect-[16/10] w-full overflow-hidden bg-muted/40">
                      {moment.photoUrl ? (
                        <Image
                          src={moment.photoUrl}
                          alt={moment.title}
                          fill
                          className="object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted/40 to-accent/15">
                          <Icon className="h-12 w-12 text-primary/60" />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />

                      <div className="absolute top-3 left-3 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md capitalize">
                          <Icon className="h-3 w-3" />
                          {moment.type}
                        </span>
                      </div>

                      {moment.bothLoved && (
                        <div className="absolute top-3 right-3">
                          <span className="schmoopie-loved-badge shadow-md">
                            <Heart className="h-3 w-3 fill-current" />
                            Both Loved It
                          </span>
                        </div>
                      )}

                      {moment.ratings.length > 0 && (
                        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-md tabular-nums">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          <span>
                            {moment.ratings.map((r) => r.rating.toFixed(1)).join(' · ')}
                          </span>
                        </div>
                      )}
                    </div>

                    <CardContent className="p-4 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="font-headline text-lg font-bold leading-snug group-hover:text-primary transition-colors line-clamp-1">
                          {moment.title}
                        </h3>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                          {moment.subtitle}
                          {moment.createdLabel ? ` · ${moment.createdLabel}` : ''}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {/* Bento Category Overview */}
      <section className="space-y-4">
        <h2 className="font-headline text-2xl font-bold tracking-tight">Your Shared World</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {bentoTiles.map((tile) => (
            <Card
              key={tile.href}
              className="schmoopie-glass group rounded-2xl transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/50 flex flex-col justify-between"
            >
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="font-headline text-lg">
                      <Link href={tile.href} className="hover:text-primary transition-colors">
                        {tile.title}
                      </Link>
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">{tile.description}</CardDescription>
                  </div>
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <tile.icon className="h-5 w-5" />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex items-center justify-between pt-0">
                <div className="flex items-center gap-2.5">
                  <Badge variant="secondary" className="rounded-full font-semibold tabular-nums">
                    {tile.stat}
                  </Badge>
                  <Link
                    href={tile.href}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  >
                    Open
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
                {tile.addHref && (
                  <Button asChild variant="ghost" size="sm" className="h-7 rounded-full px-2.5 text-xs">
                    <Link href={tile.addHref}>
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Add
                    </Link>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </main>
  );
}
