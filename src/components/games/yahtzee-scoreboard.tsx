'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { db } from '@/lib/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import type { User } from '@/context/user-context';
import {
  computeYahtzeeTotals,
  type CoupleGameDoc,
  type YahtzeeScorecardData,
} from '@/lib/games';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import {
  ArrowLeft,
  Check,
  Crown,
  Dices,
  History,
  Loader2,
  MessageCircleHeart,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface YahtzeeScoreboardProps {
  user: User;
  player1Name: string;
  player2Name: string;
  games: CoupleGameDoc[];
}

interface CategoryDef {
  key: Exclude<keyof YahtzeeScorecardData, 'yahtzeeBonuses'>;
  label: string;
  hint: string;
  section: 'upper' | 'lower';
  fixedScore?: number;
  maxScore: number;
}

const CATEGORIES: CategoryDef[] = [
  { key: 'ones', label: 'Aces (1s)', hint: 'Sum of 1s', section: 'upper', maxScore: 5 },
  { key: 'twos', label: 'Twos (2s)', hint: 'Sum of 2s', section: 'upper', maxScore: 10 },
  { key: 'threes', label: 'Threes (3s)', hint: 'Sum of 3s', section: 'upper', maxScore: 15 },
  { key: 'fours', label: 'Fours (4s)', hint: 'Sum of 4s', section: 'upper', maxScore: 20 },
  { key: 'fives', label: 'Fives (5s)', hint: 'Sum of 5s', section: 'upper', maxScore: 25 },
  { key: 'sixes', label: 'Sixes (6s)', hint: 'Sum of 6s', section: 'upper', maxScore: 30 },
  { key: 'threeOfAKind', label: '3 of a Kind', hint: 'Total of all dice', section: 'lower', maxScore: 30 },
  { key: 'fourOfAKind', label: '4 of a Kind', hint: 'Total of all dice', section: 'lower', maxScore: 30 },
  { key: 'fullHouse', label: 'Full House', hint: '25 pts', section: 'lower', fixedScore: 25, maxScore: 25 },
  { key: 'smallStraight', label: 'Small Straight', hint: '30 pts', section: 'lower', fixedScore: 30, maxScore: 30 },
  { key: 'largeStraight', label: 'Large Straight', hint: '40 pts', section: 'lower', fixedScore: 40, maxScore: 40 },
  { key: 'yahtzee', label: 'YAHTZEE', hint: '50 pts', section: 'lower', fixedScore: 50, maxScore: 50 },
  { key: 'chance', label: 'Chance', hint: 'Total of all dice', section: 'lower', maxScore: 30 },
];

export function YahtzeeScoreboard({
  user,
  player1Name,
  player2Name,
  games,
}: YahtzeeScoreboardProps) {
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const [isBusy, setIsBusy] = useState(false);

  const activeGame = useMemo(() => games.find((g) => g.status === 'active') || null, [games]);
  const completedGames = useMemo(() => games.filter((g) => g.status === 'completed'), [games]);

  const stats = useMemo(() => {
    let p1Wins = 0;
    let p2Wins = 0;
    let highScore = 0;
    let highPlayer = '';
    for (const g of completedGames) {
      if (g.winner === 'p1') p1Wins++;
      else if (g.winner === 'p2') p2Wins++;
      if ((g.player1Total || 0) > highScore) {
        highScore = g.player1Total;
        highPlayer = g.player1Name || player1Name;
      }
      if ((g.player2Total || 0) > highScore) {
        highScore = g.player2Total;
        highPlayer = g.player2Name || player2Name;
      }
    }
    return { p1Wins, p2Wins, highScore, highPlayer };
  }, [completedGames, player1Name, player2Name]);

  const p1Card = activeGame?.yahtzeeP1 || {};
  const p2Card = activeGame?.yahtzeeP2 || {};
  const p1Totals = useMemo(() => computeYahtzeeTotals(p1Card), [p1Card]);
  const p2Totals = useMemo(() => computeYahtzeeTotals(p2Card), [p2Card]);

  const isBoardComplete = activeGame !== null && p1Totals.filledCount === 13 && p2Totals.filledCount === 13;
  const nextGameNum = games.reduce((m, g) => Math.max(m, g.gameNumber || 0), 0) + 1;

  const ensureActiveYahtzee = async (): Promise<CoupleGameDoc> => {
    if (activeGame) return activeGame;
    const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
    const base = {
      gameType: 'yahtzee' as const,
      gameNumber: nextGameNum,
      status: 'active' as const,
      targetScore: 0,
      player1Name,
      player2Name,
      rounds: [],
      yahtzeeP1: {},
      yahtzeeP2: {},
      player1Total: 0,
      player2Total: 0,
      winner: null,
      userId: user.uid,
      coupleId: user.coupleId ?? null,
      visibleTo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      completedAt: null,
    };
    const ref = await addDoc(collection(db, 'couple_games'), base);
    return { ...base, id: ref.id, createdAt: undefined, updatedAt: undefined, completedAt: null };
  };

  const handleUpdateCell = async (
    player: 'p1' | 'p2',
    key: Exclude<keyof YahtzeeScorecardData, 'yahtzeeBonuses'>,
    val: number | null
  ) => {
    try {
      const target = await ensureActiveYahtzee();
      const nextP1: YahtzeeScorecardData = { ...(target.yahtzeeP1 || {}) };
      const nextP2: YahtzeeScorecardData = { ...(target.yahtzeeP2 || {}) };
      if (player === 'p1') nextP1[key] = val;
      else nextP2[key] = val;

      const t1 = computeYahtzeeTotals(nextP1);
      const t2 = computeYahtzeeTotals(nextP2);
      const done = t1.filledCount === 13 && t2.filledCount === 13;
      const winner = done
        ? t1.grandTotal > t2.grandTotal
          ? 'p1'
          : t2.grandTotal > t1.grandTotal
            ? 'p2'
            : 'tie'
        : null;

      await updateDoc(doc(db, 'couple_games', target.id), {
        yahtzeeP1: nextP1,
        yahtzeeP2: nextP2,
        player1Total: t1.grandTotal,
        player2Total: t2.grandTotal,
        winner,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logAndToastError(err, 'yahtzee:updateCell', { title: 'Could not update scorecard' });
    }
  };

  const handleBonusYahtzee = async (player: 'p1' | 'p2', delta: 1 | -1) => {
    try {
      const target = await ensureActiveYahtzee();
      const nextP1: YahtzeeScorecardData = { ...(target.yahtzeeP1 || {}) };
      const nextP2: YahtzeeScorecardData = { ...(target.yahtzeeP2 || {}) };
      if (player === 'p1') {
        nextP1.yahtzeeBonuses = Math.max(0, (nextP1.yahtzeeBonuses || 0) + delta);
      } else {
        nextP2.yahtzeeBonuses = Math.max(0, (nextP2.yahtzeeBonuses || 0) + delta);
      }
      const t1 = computeYahtzeeTotals(nextP1);
      const t2 = computeYahtzeeTotals(nextP2);
      await updateDoc(doc(db, 'couple_games', target.id), {
        yahtzeeP1: nextP1,
        yahtzeeP2: nextP2,
        player1Total: t1.grandTotal,
        player2Total: t2.grandTotal,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logAndToastError(err, 'yahtzee:bonus', { title: 'Could not update Yahtzee bonus' });
    }
  };

  const handleFinishGame = async (startNext = true) => {
    if (!activeGame) return;
    setIsBusy(true);
    try {
      const winner =
        p1Totals.grandTotal > p2Totals.grandTotal
          ? 'p1'
          : p2Totals.grandTotal > p1Totals.grandTotal
            ? 'p2'
            : 'tie';
      await updateDoc(doc(db, 'couple_games', activeGame.id), {
        status: 'completed',
        player1Total: p1Totals.grandTotal,
        player2Total: p2Totals.grandTotal,
        winner,
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({
        title: `🎲 Yahtzee Game #${activeGame.gameNumber} Logged!`,
        description: `${player1Name} ${p1Totals.grandTotal} – ${player2Name} ${p2Totals.grandTotal}`,
      });
      if (startNext) {
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        await addDoc(collection(db, 'couple_games'), {
          gameType: 'yahtzee',
          gameNumber: nextGameNum,
          status: 'active',
          targetScore: 0,
          player1Name,
          player2Name,
          rounds: [],
          yahtzeeP1: {},
          yahtzeeP2: {},
          player1Total: 0,
          player2Total: 0,
          winner: null,
          userId: user.uid,
          coupleId: user.coupleId ?? null,
          visibleTo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: null,
        });
      }
    } catch (err) {
      logAndToastError(err, 'yahtzee:finish', { title: 'Could not finish game' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleShareVictory = async () => {
    if (!user.partnerUid || !activeGame) return;
    setIsBusy(true);
    try {
      const winnerName =
        p1Totals.grandTotal > p2Totals.grandTotal
          ? player1Name
          : p2Totals.grandTotal > p1Totals.grandTotal
            ? player2Name
            : 'Tie';
      await addDoc(collection(db, 'messages'), {
        text: `🎲 Yahtzee Game #${activeGame.gameNumber} Final: ${player1Name} ${p1Totals.grandTotal} – ${player2Name} ${p2Totals.grandTotal}! 🏆 Winner: ${winnerName}!`,
        senderUid: user.uid,
        senderName: user.name || user.email || 'Partner',
        coupleId: user.coupleId ?? null,
        visibleTo: [user.uid, user.partnerUid],
        readBy: [user.uid],
        reactions: {},
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Shared to Couple Chat!' });
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteGame = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'couple_games', id));
      toast({ title: 'Yahtzee game deleted' });
    } catch (err) {
      logAndToastError(err, 'yahtzee:delete', { title: 'Could not delete game' });
    }
  };

  const leader = stats.p1Wins > stats.p2Wins ? 'p1' : stats.p2Wins > stats.p1Wins ? 'p2' : 'tie';

  const renderCell = (cat: CategoryDef, player: 'p1' | 'p2') => {
    const card = player === 'p1' ? p1Card : p2Card;
    const val = card[cat.key];
    const hasVal = typeof val === 'number';

    if (cat.fixedScore !== undefined) {
      return (
        <div className="flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={val === cat.fixedScore ? 'default' : 'outline'}
            className="h-8 rounded-lg px-2 sm:px-2.5 text-xs font-bold tabular-nums"
            onClick={() => handleUpdateCell(player, cat.key, val === cat.fixedScore ? null : cat.fixedScore!)}
          >
            {cat.fixedScore}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={val === 0 ? 'destructive' : 'ghost'}
            className="h-8 rounded-lg px-1.5 sm:px-2 text-xs"
            onClick={() => handleUpdateCell(player, cat.key, val === 0 ? null : 0)}
            title="Scratch (0)"
          >
            0
          </Button>
        </div>
      );
    }

    return (
      <Input
        type="number"
        min={0}
        max={cat.maxScore}
        placeholder="—"
        value={hasVal ? String(val) : ''}
        onChange={(e) => {
          const raw = e.target.value.trim();
          if (raw === '') {
            handleUpdateCell(player, cat.key, null);
          } else {
            const num = Math.max(0, Math.min(cat.maxScore, Math.floor(Number(raw) || 0)));
            handleUpdateCell(player, cat.key, num);
          }
        }}
        className="h-8 w-16 sm:w-20 text-center text-xs sm:text-sm font-bold tabular-nums rounded-lg bg-background/70 px-1.5"
      />
    );
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-6 max-w-5xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="icon" className="h-9 w-9 rounded-full">
            <Link href="/dashboard/games">
              <ArrowLeft className="h-4 w-4" />
              <span className="sr-only">Back to Games</span>
            </Link>
          </Button>
          <div>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2">
              <Dices className="h-6 w-6 text-rose-400" />
              Yahtzee Scorecard
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Full 13-category scorecard with automatic +35 Upper Bonus &amp; Yahtzee bonuses.
            </p>
          </div>
        </div>
        {!activeGame && (
          <Button
            type="button"
            size="sm"
            className="schmoopie-cta rounded-full"
            onClick={() => ensureActiveYahtzee()}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            New Scorecard
          </Button>
        )}
      </div>

      {/* Series Standings */}
      <section className="schmoopie-glass rounded-3xl p-5 md:p-6">
        <div className="grid grid-cols-3 items-center text-center gap-2">
          <div>
            <p className="font-headline font-bold text-base sm:text-xl flex items-center justify-center gap-1">
              {leader === 'p1' && <Crown className="h-4 w-4 text-amber-400" />}
              {player1Name}
            </p>
            <p className="font-headline text-3xl sm:text-5xl font-extrabold text-primary tabular-nums">
              {stats.p1Wins}
            </p>
            <p className="text-[11px] text-muted-foreground">Wins</p>
          </div>
          <div className="space-y-1">
            <Badge variant="secondary" className="rounded-full text-[11px]">
              High Score
            </Badge>
            <p className="font-bold text-sm tabular-nums">
              {stats.highScore > 0 ? `${stats.highScore} (${stats.highPlayer})` : '—'}
            </p>
          </div>
          <div>
            <p className="font-headline font-bold text-base sm:text-xl flex items-center justify-center gap-1">
              {leader === 'p2' && <Crown className="h-4 w-4 text-amber-400" />}
              {player2Name}
            </p>
            <p className="font-headline text-3xl sm:text-5xl font-extrabold text-accent tabular-nums">
              {stats.p2Wins}
            </p>
            <p className="text-[11px] text-muted-foreground">Wins</p>
          </div>
        </div>
      </section>

      {/* Active 13-Category Digital Scorecard */}
      <Card className="schmoopie-glass rounded-3xl overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/60">
          <div>
            <CardTitle className="font-headline text-xl flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-primary" />
              {activeGame ? `Live Scorecard · Game #${activeGame.gameNumber}` : 'Live Scorecard'}
            </CardTitle>
            <CardDescription className="text-xs mt-0.5">
              Tap fixed scores or type dice totals—Grand Total &amp; +35 Upper Bonus calculate automatically.
            </CardDescription>
          </div>
          {activeGame && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" size="sm" className="rounded-full text-xs">
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                  Finish Game
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Finish Yahtzee Game #{activeGame.gameNumber}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Lock in {player1Name}: {p1Totals.grandTotal} vs {player2Name}: {p2Totals.grandTotal} and open a fresh scorecard?
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep Playing</AlertDialogCancel>
                  <AlertDialogAction onClick={() => handleFinishGame(true)}>
                    Finish &amp; Next Game
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </CardHeader>

        <CardContent className="p-3 sm:p-6 space-y-5">
          {isBoardComplete && (
            <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-primary/20 via-amber-500/15 to-accent/20 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Trophy className="h-6 w-6 text-amber-400 shrink-0" />
                <div>
                  <p className="font-headline font-bold text-lg">
                    {p1Totals.grandTotal > p2Totals.grandTotal
                      ? `${player1Name} Wins!`
                      : p2Totals.grandTotal > p1Totals.grandTotal
                        ? `${player2Name} Wins!`
                        : 'Tie Game!'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Final: {player1Name} {p1Totals.grandTotal} – {player2Name} {p2Totals.grandTotal}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {user.partnerUid && (
                  <Button variant="outline" size="sm" className="rounded-full" onClick={handleShareVictory} disabled={isBusy}>
                    <MessageCircleHeart className="h-3.5 w-3.5 mr-1.5 text-primary" />
                    Brag in Chat
                  </Button>
                )}
                <Button size="sm" className="schmoopie-cta rounded-full" onClick={() => handleFinishGame(true)} disabled={isBusy}>
                  {isBusy ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Check className="h-4 w-4 mr-1.5" />}
                  Crown Winner &amp; Next
                </Button>
              </div>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full table-fixed text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border/70 text-[11px] sm:text-xs text-muted-foreground">
                  <th className="py-2 text-left w-[40%] sm:w-[44%]">Category</th>
                  <th className="py-2 text-left w-[30%] sm:w-[28%]">
                    <span className="block sm:inline truncate">{player1Name}</span>{' '}
                    <span className="text-[10px] sm:text-xs opacity-80">({p1Totals.filledCount}/13)</span>
                  </th>
                  <th className="py-2 text-left w-[30%] sm:w-[28%]">
                    <span className="block sm:inline truncate">{player2Name}</span>{' '}
                    <span className="text-[10px] sm:text-xs opacity-80">({p2Totals.filledCount}/13)</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {CATEGORIES.filter((c) => c.section === 'upper').map((cat) => (
                  <tr key={cat.key}>
                    <td className="py-2 pr-1.5 sm:pr-3">
                      <p className="font-medium leading-tight">{cat.label}</p>
                      <p className="text-[10px] sm:text-[11px] text-muted-foreground leading-tight">{cat.hint}</p>
                    </td>
                    <td className="py-2 pr-1 sm:pr-2">{renderCell(cat, 'p1')}</td>
                    <td className="py-2">{renderCell(cat, 'p2')}</td>
                  </tr>
                ))}

                {/* Upper Bonus Summary Row */}
                <tr className="bg-primary/10 font-semibold">
                  <td className="py-2.5 px-1.5 sm:px-2 rounded-l-lg">
                    Upper Bonus <span className="block sm:inline text-[10px] sm:text-xs font-normal text-muted-foreground">(≥ 63 → +35)</span>
                  </td>
                  <td className="py-2.5 pr-1 tabular-nums text-[11px] sm:text-xs">
                    {p1Totals.upperSubtotal}/63{' '}
                    {p1Totals.upperBonus > 0 ? (
                      <Badge className="ml-0.5 sm:ml-1 schmoopie-loved-badge">+35!</Badge>
                    ) : (
                      <span className="block sm:inline text-[10px] text-muted-foreground">({Math.max(0, 63 - p1Totals.upperSubtotal)} left)</span>
                    )}
                  </td>
                  <td className="py-2.5 tabular-nums text-[11px] sm:text-xs rounded-r-lg">
                    {p2Totals.upperSubtotal}/63{' '}
                    {p2Totals.upperBonus > 0 ? (
                      <Badge className="ml-0.5 sm:ml-1 schmoopie-loved-badge">+35!</Badge>
                    ) : (
                      <span className="block sm:inline text-[10px] text-muted-foreground">({Math.max(0, 63 - p2Totals.upperSubtotal)} left)</span>
                    )}
                  </td>
                </tr>

                {CATEGORIES.filter((c) => c.section === 'lower').map((cat) => (
                  <tr key={cat.key}>
                    <td className="py-2 pr-1.5 sm:pr-3">
                      <p className="font-medium leading-tight">{cat.label}</p>
                      <p className="text-[10px] sm:text-[11px] text-muted-foreground leading-tight">{cat.hint}</p>
                    </td>
                    <td className="py-2 pr-1 sm:pr-2">{renderCell(cat, 'p1')}</td>
                    <td className="py-2">{renderCell(cat, 'p2')}</td>
                  </tr>
                ))}

                {/* Yahtzee Bonus Counter */}
                <tr>
                  <td className="py-2.5 pr-1.5 sm:pr-3">
                    <p className="font-medium leading-tight">Bonus Yahtzees</p>
                    <p className="text-[10px] sm:text-[11px] text-muted-foreground">+100 each</p>
                  </td>
                  <td className="py-2.5 pr-1 sm:pr-2">
                    <div className="flex items-center gap-0.5 sm:gap-1.5">
                      <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 sm:px-2 text-xs" onClick={() => handleBonusYahtzee('p1', -1)}>-</Button>
                      <span className="font-bold tabular-nums w-8 sm:w-12 text-center text-[11px] sm:text-xs">+{p1Totals.yahtzeeBonusPoints}</span>
                      <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 sm:px-2 text-[10px] sm:text-xs" onClick={() => handleBonusYahtzee('p1', 1)}>+100</Button>
                    </div>
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-0.5 sm:gap-1.5">
                      <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 sm:px-2 text-xs" onClick={() => handleBonusYahtzee('p2', -1)}>-</Button>
                      <span className="font-bold tabular-nums w-8 sm:w-12 text-center text-[11px] sm:text-xs">+{p2Totals.yahtzeeBonusPoints}</span>
                      <Button type="button" size="sm" variant="outline" className="h-7 px-1.5 sm:px-2 text-[10px] sm:text-xs" onClick={() => handleBonusYahtzee('p2', 1)}>+100</Button>
                    </div>
                  </td>
                </tr>

                {/* Grand Total */}
                <tr className="bg-muted/40 font-headline text-lg font-extrabold">
                  <td className="py-3 px-2 rounded-l-xl">GRAND TOTAL</td>
                  <td className="py-3 tabular-nums text-primary">{p1Totals.grandTotal}</td>
                  <td className="py-3 tabular-nums text-accent rounded-r-xl">{p2Totals.grandTotal}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* History */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardHeader>
          <CardTitle className="font-headline text-lg flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            Completed Yahtzee Games
          </CardTitle>
        </CardHeader>
        <CardContent>
          {completedGames.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Finish a Yahtzee scorecard above to record your first game!
            </p>
          ) : (
            <div className="space-y-2.5">
              {completedGames.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Badge variant="outline" className="rounded-full font-mono text-xs">
                      Game #{g.gameNumber}
                    </Badge>
                    <span className="font-headline font-bold tabular-nums">
                      {g.player1Name} {g.player1Total} – {g.player2Name} {g.player2Total}
                    </span>
                    <Badge className="schmoopie-loved-badge">
                      <Trophy className="h-3 w-3" />
                      {g.winner === 'p1' ? `${g.player1Name} won` : g.winner === 'p2' ? `${g.player2Name} won` : 'Tie'}
                    </Badge>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-destructive/70 hover:text-destructive"
                    onClick={() => handleDeleteGame(g.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
