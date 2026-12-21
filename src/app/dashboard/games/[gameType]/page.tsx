'use client';

import { useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useUser, type User } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { Loader2 } from 'lucide-react';
import type { CoupleGameDoc } from '@/lib/games';
import type { RummySeries } from '@/lib/rummy';
import { YahtzeeScoreboard } from '@/components/games/yahtzee-scoreboard';
import { CoupleGameBoard } from '@/components/games/couple-game-board';

const VALID_TYPES = new Set(['cribbage', 'yahtzee', 'euchre', 'spades', 'match']);

export default function CoupleGameDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: isUserLoading } = useUser();
  const gameType = String(params.gameType || '');

  const [partner, setPartner] = useState<User | null>(null);
  const [series, setSeries] = useState<RummySeries | null>(null);
  const [games, setGames] = useState<CoupleGameDoc[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (gameType === 'gin-rummy') {
      router.replace('/dashboard/games/gin-rummy');
      return;
    }
    if (!VALID_TYPES.has(gameType)) {
      router.replace('/dashboard/games');
    }
  }, [gameType, router]);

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
    if (!user?.uid || !VALID_TYPES.has(gameType)) {
      setIsLoading(false);
      return;
    }

    const unsubSeries = onSnapshot(
      query(collection(db, 'rummy_series'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        if (!snap.empty) {
          setSeries({ id: snap.docs[0].id, ...snap.docs[0].data() } as RummySeries);
        }
      },
      () => {}
    );

    const unsubGames = onSnapshot(
      query(collection(db, 'couple_games'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as CoupleGameDoc))
          .filter((g) => g.gameType === gameType)
          .sort((a, b) => (b.gameNumber || 0) - (a.gameNumber || 0));
        setGames(list);
        setIsLoading(false);
      },
      () => setIsLoading(false)
    );

    return () => {
      unsubSeries();
      unsubGames();
    };
  }, [user?.uid, gameType]);

  const player1Name = useMemo(() => {
    if (series?.player1Name) return series.player1Name;
    const raw = user?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Player 1';
  }, [series?.player1Name, user?.name]);

  const player2Name = useMemo(() => {
    if (series?.player2Name) return series.player2Name;
    const raw = partner?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Partner';
  }, [series?.player2Name, partner?.name]);

  if (isUserLoading || isLoading || !user || !VALID_TYPES.has(gameType)) {
    return (
      <main className="flex-1 p-8 flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </main>
    );
  }

  if (gameType === 'yahtzee') {
    return (
      <YahtzeeScoreboard
        user={user}
        player1Name={player1Name}
        player2Name={player2Name}
        games={games}
      />
    );
  }

  return (
    <CoupleGameBoard
      gameType={gameType as 'cribbage' | 'euchre' | 'spades' | 'match'}
      user={user}
      player1Name={player1Name}
      player2Name={player2Name}
      games={games}
    />
  );
}
