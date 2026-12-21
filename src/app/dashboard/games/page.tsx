'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useUser, type User } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  ArrowRight,
  Crown,
  Dices,
  Gamepad2,
  Loader2,
  Spade,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { COUPLE_GAMES_CATALOG, type CoupleGameDoc, type CoupleGameType } from '@/lib/games';
import type { RummyGame, RummySeries } from '@/lib/rummy';

export default function GamesHubPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const [partner, setPartner] = useState<User | null>(null);
  const [rummySeries, setRummySeries] = useState<RummySeries | null>(null);
  const [rummyGames, setRummyGames] = useState<RummyGame[]>([]);
  const [coupleGames, setCoupleGames] = useState<CoupleGameDoc[]>([]);

  useEffect(() => {
    if (!user?.partnerUid) {
      setPartner(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', user.partnerUid),
      (snap) => setPartner(snap.exists() ? ({ uid: snap.id, ...snap.data() } as User) : null),
      () => setPartner(null)
    );
    return () => unsub();
  }, [user?.partnerUid]);

  useEffect(() => {
    if (!user?.uid) return;
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'rummy_series'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          if (!snap.empty) {
            setRummySeries({ id: snap.docs[0].id, ...snap.docs[0].data() } as RummySeries);
          } else {
            setRummySeries(null);
          }
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'rummy_games'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setRummyGames(snap.docs.map((d) => ({ id: d.id, ...d.data() } as RummyGame)));
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couple_games'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCoupleGames(snap.docs.map((d) => ({ id: d.id, ...d.data() } as CoupleGameDoc)));
        },
        () => {}
      )
    );

    return () => unsubs.forEach((u) => u());
  }, [user?.uid]);

  const player1Name = useMemo(() => {
    if (rummySeries?.player1Name) return rummySeries.player1Name;
    const raw = user?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Player 1';
  }, [rummySeries?.player1Name, user?.name]);

  const player2Name = useMemo(() => {
    if (rummySeries?.player2Name) return rummySeries.player2Name;
    const raw = partner?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Partner';
  }, [rummySeries?.player2Name, partner?.name]);

  const perGameSummary = useMemo(() => {
    const map: Record<
      CoupleGameType,
      { p1Wins: number; p2Wins: number; hasActive: boolean; activeLabel?: string }
    > = {
      'gin-rummy': {
        p1Wins: rummySeries?.legacyPlayer1Wins || 0,
        p2Wins: rummySeries?.legacyPlayer2Wins || 0,
        hasActive: false,
      },
      cribbage: { p1Wins: 0, p2Wins: 0, hasActive: false },
      yahtzee: { p1Wins: 0, p2Wins: 0, hasActive: false },
      euchre: { p1Wins: 0, p2Wins: 0, hasActive: false },
      spades: { p1Wins: 0, p2Wins: 0, hasActive: false },
      match: { p1Wins: 0, p2Wins: 0, hasActive: false },
    };

    for (const g of rummyGames) {
      if (g.status === 'active') {
        map['gin-rummy'].hasActive = true;
        map['gin-rummy'].activeLabel = `Live · ${g.player1Total}–${g.player2Total}`;
      } else if (g.status === 'completed') {
        if (g.winner === 'p1') map['gin-rummy'].p1Wins++;
        else if (g.winner === 'p2') map['gin-rummy'].p2Wins++;
      }
    }

    for (const g of coupleGames) {
      const bucket = map[g.gameType];
      if (!bucket) continue;
      if (g.status === 'active') {
        bucket.hasActive = true;
        bucket.activeLabel = `Live · ${g.player1Total}–${g.player2Total}`;
      } else if (g.status === 'completed') {
        if (g.winner === 'p1') bucket.p1Wins++;
        else if (g.winner === 'p2') bucket.p2Wins++;
      }
    }

    return map;
  }, [rummySeries, rummyGames, coupleGames]);

  const overallTotals = useMemo(() => {
    let p1 = 0;
    let p2 = 0;
    for (const s of Object.values(perGameSummary)) {
      p1 += s.p1Wins;
      p2 += s.p2Wins;
    }
    return { p1, p2, total: p1 + p2 };
  }, [perGameSummary]);

  if (isUserLoading) {
    return (
      <main className="flex-1 p-8 flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </main>
    );
  }

  const overallLeader =
    overallTotals.p1 > overallTotals.p2
      ? 'p1'
      : overallTotals.p2 > overallTotals.p1
        ? 'p2'
        : 'tie';

  const getIcon = (type: CoupleGameType) => {
    if (type === 'gin-rummy' || type === 'spades' || type === 'euchre') return Spade;
    if (type === 'yahtzee') return Dices;
    return Gamepad2;
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8 max-w-6xl w-full mx-auto">
      <div>
        <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-2.5">
          <Gamepad2 className="h-7 w-7 text-primary" />
          Game Night
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Dedicated live scoreboards, all-time rivalry standings &amp; AI paper score-sheet scanning.
        </p>
      </div>

      {/* Combined All-Time Game Night Championship Banner */}
      <section className="schmoopie-glass relative overflow-hidden rounded-3xl p-6 md:p-8">
        <div
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-52 w-96 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative z-10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-amber-400" />
              All-Time Game Night Crown
            </span>
            <Badge variant="secondary" className="rounded-full tabular-nums text-xs">
              {overallTotals.total} {overallTotals.total === 1 ? 'win' : 'wins'} across all games
            </Badge>
          </div>

          <div className="grid grid-cols-3 items-center text-center gap-3">
            <div>
              <p className="font-headline text-lg md:text-2xl font-bold flex items-center justify-center gap-1.5">
                {overallLeader === 'p1' && <Crown className="h-5 w-5 text-amber-400 fill-amber-400/30" />}
                {player1Name}
              </p>
              <p className="font-headline text-4xl md:text-6xl font-extrabold text-primary tabular-nums">
                {overallTotals.p1}
              </p>
              <p className="text-xs text-muted-foreground">Total Wins</p>
            </div>
            <div>
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-background/60 text-xs font-bold text-muted-foreground">
                VS
              </span>
              <p className="text-[11px] text-muted-foreground mt-1">
                {overallLeader === 'tie'
                  ? 'All Tied Up'
                  : `${overallLeader === 'p1' ? player1Name : player2Name} leads`}
              </p>
            </div>
            <div>
              <p className="font-headline text-lg md:text-2xl font-bold flex items-center justify-center gap-1.5">
                {overallLeader === 'p2' && <Crown className="h-5 w-5 text-amber-400 fill-amber-400/30" />}
                {player2Name}
              </p>
              <p className="font-headline text-4xl md:text-6xl font-extrabold text-accent tabular-nums">
                {overallTotals.p2}
              </p>
              <p className="text-xs text-muted-foreground">Total Wins</p>
            </div>
          </div>
        </div>
      </section>

      {/* 6 Couple Games Grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {COUPLE_GAMES_CATALOG.map((game) => {
          const Icon = getIcon(game.type);
          const s = perGameSummary[game.type];
          return (
            <Link key={game.type} href={game.href} className="group block h-full">
              <Card className="schmoopie-glass rounded-2xl h-full flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 hover:border-primary/50 hover:shadow-xl">
                <CardHeader className="pb-3 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${game.accent}`}>
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge
                      variant={s.hasActive ? 'default' : 'secondary'}
                      className={s.hasActive ? 'schmoopie-cta rounded-full border-0 text-[11px]' : 'rounded-full text-[11px]'}
                    >
                      {s.hasActive ? (
                        <>
                          <Sparkles className="h-3 w-3 mr-1" />
                          {s.activeLabel}
                        </>
                      ) : (
                        game.badge
                      )}
                    </Badge>
                  </div>
                  <div>
                    <CardTitle className="font-headline text-xl group-hover:text-primary transition-colors">
                      {game.name}
                    </CardTitle>
                    <CardDescription className="text-xs mt-1 leading-relaxed">
                      {game.tagline}
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="pt-0 flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold tabular-nums text-muted-foreground">
                    {s.p1Wins + s.p2Wins > 0 ? (
                      <span>
                        {player1Name} <span className="text-primary">{s.p1Wins}</span> · {player2Name}{' '}
                        <span className="text-accent">{s.p2Wins}</span>
                      </span>
                    ) : (
                      <span>Ready to play</span>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" className="h-8 rounded-full px-3 text-xs text-primary">
                    {s.hasActive ? 'Resume' : 'Open'}
                    <ArrowRight className="h-3.5 w-3.5 ml-1 transition-transform group-hover:translate-x-0.5" />
                  </Button>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </main>
  );
}
