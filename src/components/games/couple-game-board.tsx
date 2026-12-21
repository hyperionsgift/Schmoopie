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
  BOARD_GAME_PRESETS,
  COUPLE_GAMES_CATALOG,
  type CoupleGameDoc,
  type CoupleGameRound,
} from '@/lib/games';
import { generateRoundId } from '@/lib/rummy';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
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
  Flame,
  Gamepad2,
  History,
  Loader2,
  MessageCircleHeart,
  Plus,
  RotateCcw,
  Trash2,
  Trophy,
  Undo2,
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface CoupleGameBoardProps {
  gameType: 'cribbage' | 'euchre' | 'spades' | 'match';
  user: User;
  player1Name: string;
  player2Name: string;
  games: CoupleGameDoc[];
}

const CRIBBAGE_CHIPS = [
  { label: '+1 Go', value: 1 },
  { label: '+2 (15/Pair)', value: 2 },
  { label: '+3 Run', value: 3 },
  { label: '+4', value: 4 },
  { label: '+6', value: 6 },
  { label: '+8', value: 8 },
  { label: '+12', value: 12 },
  { label: '+24', value: 24 },
];

const EUCHRE_PLAYS = [
  { label: 'Made It (+1)', points: 1 },
  { label: 'March / All 5 (+2)', points: 2 },
  { label: 'Euchred Opponent (+2)', points: 2 },
  { label: 'Loner March (+4)', points: 4 },
];

const SPADES_CHIPS = [-100, -50, 20, 40, 60, 100];

export function CoupleGameBoard({
  gameType,
  user,
  player1Name,
  player2Name,
  games,
}: CoupleGameBoardProps) {
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const meta = COUPLE_GAMES_CATALOG.find((g) => g.type === gameType)!;

  const [targetScore, setTargetScore] = useState(meta.defaultTarget);
  const [lowScoreWins, setLowScoreWins] = useState(false); // For Hearts mode in Spades & Hearts
  const [p1Input, setP1Input] = useState('');
  const [p2Input, setP2Input] = useState('');
  const [roundNote, setRoundNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Custom / Board Game Match state
  const [customTitle, setCustomTitle] = useState('Chess');
  const [matchP1Score, setMatchP1Score] = useState('');
  const [matchP2Score, setMatchP2Score] = useState('');
  const [filterGameTitle, setFilterGameTitle] = useState<string>('ALL');

  const activeGame = useMemo(() => games.find((g) => g.status === 'active') || null, [games]);
  const completedGames = useMemo(() => games.filter((g) => g.status === 'completed'), [games]);

  const effectiveTarget = activeGame?.targetScore || targetScore;
  const effectiveLowWins = activeGame?.lowScoreWins ?? lowScoreWins;
  const nextGameNum = games.reduce((m, g) => Math.max(m, g.gameNumber || 0), 0) + 1;

  const filteredCompleted = useMemo(() => {
    if (gameType !== 'match' || filterGameTitle === 'ALL') return completedGames;
    return completedGames.filter((g) => (g.customTitle || 'Custom') === filterGameTitle);
  }, [completedGames, gameType, filterGameTitle]);

  const distinctBoardGames = useMemo(() => {
    if (gameType !== 'match') return [];
    return Array.from(new Set(completedGames.map((g) => g.customTitle || 'Custom')));
  }, [completedGames, gameType]);

  const stats = useMemo(() => {
    let p1Wins = 0;
    let p2Wins = 0;
    let p1Skunks = 0;
    let p2Skunks = 0;

    for (const g of filteredCompleted) {
      if (g.winner === 'p1') {
        p1Wins++;
        if (g.skunkType) p1Skunks++;
      } else if (g.winner === 'p2') {
        p2Wins++;
        if (g.skunkType) p2Skunks++;
      }
    }

    let streakPlayer: 'p1' | 'p2' | null = null;
    let streakCount = 0;
    for (const g of filteredCompleted) {
      if (g.winner !== 'p1' && g.winner !== 'p2') break;
      if (!streakPlayer) {
        streakPlayer = g.winner;
        streakCount = 1;
      } else if (g.winner === streakPlayer) {
        streakCount++;
      } else break;
    }

    return { p1Wins, p2Wins, p1Skunks, p2Skunks, streakPlayer, streakCount };
  }, [filteredCompleted]);

  const computeWinner = (
    p1: number,
    p2: number,
    target: number,
    lowWins: boolean
  ): 'p1' | 'p2' | 'tie' | null => {
    if (p1 < target && p2 < target) return null;
    if (p1 === p2) return 'tie';
    if (lowWins) return p1 < p2 ? 'p1' : 'p2';
    return p1 > p2 ? 'p1' : 'p2';
  };

  const computeCribbageSkunk = (
    p1: number,
    p2: number,
    target: number
  ): 'skunk' | 'double-skunk' | null => {
    if (gameType !== 'cribbage' || target !== 121) return null;
    const loser = Math.min(p1, p2);
    if (loser < 61) return 'double-skunk';
    if (loser < 91) return 'skunk';
    return null;
  };

  const logRoundDelta = async (p1Delta: number, p2Delta: number, label?: string) => {
    if (!user.uid) return;
    setIsSaving(true);
    try {
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const newRound: CoupleGameRound = {
        id: generateRoundId(),
        p1: p1Delta,
        p2: p2Delta,
        ...(label ? { label } : {}),
        createdAt: new Date().toISOString(),
      };

      if (activeGame) {
        const nextRounds = [...(activeGame.rounds || []), newRound];
        const p1Total = nextRounds.reduce((s, r) => s + r.p1, 0);
        const p2Total = nextRounds.reduce((s, r) => s + r.p2, 0);
        const winner = computeWinner(p1Total, p2Total, effectiveTarget, effectiveLowWins);
        const skunkType = winner ? computeCribbageSkunk(p1Total, p2Total, effectiveTarget) : null;

        await updateDoc(doc(db, 'couple_games', activeGame.id), {
          rounds: nextRounds,
          player1Total: p1Total,
          player2Total: p2Total,
          winner,
          skunkType,
          updatedAt: serverTimestamp(),
        });
      } else {
        const p1Total = p1Delta;
        const p2Total = p2Delta;
        const winner = computeWinner(p1Total, p2Total, targetScore, lowScoreWins);
        const skunkType = winner ? computeCribbageSkunk(p1Total, p2Total, targetScore) : null;
        await addDoc(collection(db, 'couple_games'), {
          gameType,
          gameNumber: nextGameNum,
          status: 'active',
          targetScore,
          lowScoreWins,
          player1Name,
          player2Name,
          rounds: [newRound],
          player1Total: p1Total,
          player2Total: p2Total,
          winner,
          skunkType,
          userId: user.uid,
          coupleId: user.coupleId ?? null,
          visibleTo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: null,
        });
      }

      setP1Input('');
      setP2Input('');
      setRoundNote('');
    } catch (err) {
      logAndToastError(err, `${gameType}:logRound`, { title: 'Could not save round' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUndo = async () => {
    if (!activeGame || !activeGame.rounds.length) return;
    try {
      const nextRounds = activeGame.rounds.slice(0, -1);
      const p1Total = nextRounds.reduce((s, r) => s + r.p1, 0);
      const p2Total = nextRounds.reduce((s, r) => s + r.p2, 0);
      const winner = computeWinner(p1Total, p2Total, effectiveTarget, effectiveLowWins);
      await updateDoc(doc(db, 'couple_games', activeGame.id), {
        rounds: nextRounds,
        player1Total: p1Total,
        player2Total: p2Total,
        winner,
        skunkType: null,
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Last play undone' });
    } catch (err) {
      logAndToastError(err, `${gameType}:undo`, { title: 'Could not undo' });
    }
  };

  const handleFinishGame = async (startNext = true) => {
    if (!activeGame) return;
    setIsSaving(true);
    try {
      const p1 = activeGame.player1Total;
      const p2 = activeGame.player2Total;
      const winner =
        p1 === p2
          ? 'tie'
          : effectiveLowWins
            ? p1 < p2
              ? 'p1'
              : 'p2'
            : p1 > p2
              ? 'p1'
              : 'p2';
      const skunkType = computeCribbageSkunk(p1, p2, effectiveTarget);

      await updateDoc(doc(db, 'couple_games', activeGame.id), {
        status: 'completed',
        winner,
        skunkType,
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({
        title: `🏆 ${meta.name} Game #${activeGame.gameNumber} Logged!`,
        description: `${player1Name} ${p1} – ${player2Name} ${p2}`,
      });

      if (startNext) {
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        await addDoc(collection(db, 'couple_games'), {
          gameType,
          gameNumber: nextGameNum,
          status: 'active',
          targetScore: effectiveTarget,
          lowScoreWins: effectiveLowWins,
          player1Name,
          player2Name,
          rounds: [],
          player1Total: 0,
          player2Total: 0,
          winner: null,
          skunkType: null,
          userId: user.uid,
          coupleId: user.coupleId ?? null,
          visibleTo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: null,
        });
      }
    } catch (err) {
      logAndToastError(err, `${gameType}:finish`, { title: 'Could not finish game' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleLogQuickMatch = async (winner: 'p1' | 'p2' | 'tie') => {
    const title = customTitle.trim();
    if (!title) {
      toast({ variant: 'destructive', title: 'Enter a game name first' });
      return;
    }
    setIsSaving(true);
    try {
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const s1 = matchP1Score.trim() !== '' ? Number(matchP1Score) : winner === 'p1' ? 1 : 0;
      const s2 = matchP2Score.trim() !== '' ? Number(matchP2Score) : winner === 'p2' ? 1 : 0;
      await addDoc(collection(db, 'couple_games'), {
        gameType: 'match',
        customTitle: title,
        gameNumber: nextGameNum,
        status: 'completed',
        targetScore: 1,
        player1Name,
        player2Name,
        rounds: [],
        player1Total: isNaN(s1) ? 0 : s1,
        player2Total: isNaN(s2) ? 0 : s2,
        winner,
        notes: roundNote.trim() || undefined,
        userId: user.uid,
        coupleId: user.coupleId ?? null,
        visibleTo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        completedAt: serverTimestamp(),
      });
      toast({
        title: `🏆 ${title} Match Logged!`,
        description:
          winner === 'p1'
            ? `${player1Name} takes the win!`
            : winner === 'p2'
              ? `${player2Name} takes the win!`
              : 'Logged as a tie!',
      });
      setMatchP1Score('');
      setMatchP2Score('');
      setRoundNote('');
    } catch (err) {
      logAndToastError(err, 'match:log', { title: 'Could not log match' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleShareVictory = async () => {
    if (!user.partnerUid || !activeGame) return;
    setIsSaving(true);
    try {
      const wName =
        activeGame.winner === 'p1'
          ? player1Name
          : activeGame.winner === 'p2'
            ? player2Name
            : 'Tie';
      const skunkTag =
        activeGame.skunkType === 'double-skunk'
          ? ' (DOUBLE SKUNK! 🦨🦨)'
          : activeGame.skunkType === 'skunk'
            ? ' (SKUNKED! 🦨)'
            : '';
      await addDoc(collection(db, 'messages'), {
        text: `🎮 ${meta.name} Final: ${player1Name} ${activeGame.player1Total} – ${player2Name} ${activeGame.player2Total}! 🏆 Winner: ${wName}${skunkTag}`,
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
      setIsSaving(false);
    }
  };

  const handleDeleteGame = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'couple_games', id));
      toast({ title: 'Game deleted from history' });
    } catch (err) {
      logAndToastError(err, `${gameType}:delete`, { title: 'Could not delete game' });
    }
  };

  const p1Total = activeGame?.player1Total || 0;
  const p2Total = activeGame?.player2Total || 0;
  const p1Pct = Math.max(0, Math.min(100, (p1Total / Math.max(1, effectiveTarget)) * 100));
  const p2Pct = Math.max(0, Math.min(100, (p2Total / Math.max(1, effectiveTarget)) * 100));
  const activeWinner = activeGame
    ? computeWinner(p1Total, p2Total, effectiveTarget, effectiveLowWins)
    : null;
  const leader = stats.p1Wins > stats.p2Wins ? 'p1' : stats.p2Wins > stats.p1Wins ? 'p2' : 'tie';

  return (
    <main className="flex-1 p-4 md:p-8 space-y-6 max-w-5xl w-full mx-auto">
      {/* Header */}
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
              <Gamepad2 className="h-6 w-6 text-primary" />
              {meta.name}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">{meta.tagline}</p>
          </div>
        </div>

        {/* Target Score Presets */}
        {meta.targetPresets.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {meta.targetPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setTargetScore(preset);
                  if (activeGame) {
                    updateDoc(doc(db, 'couple_games', activeGame.id), {
                      targetScore: preset,
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }}
                className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                  effectiveTarget === preset
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/80 text-muted-foreground hover:border-primary/40'
                }`}
              >
                To {preset}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Series Standings Hero */}
      <section className="schmoopie-glass rounded-3xl p-5 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
            <Trophy className="h-4 w-4 text-amber-400" />
            {gameType === 'match' && filterGameTitle !== 'ALL'
              ? `${filterGameTitle} Standings`
              : `${meta.name} Series Standings`}
          </span>
          {stats.streakPlayer && stats.streakCount >= 2 && (
            <Badge className="schmoopie-loved-badge">
              <Flame className="h-3 w-3" />
              {stats.streakPlayer === 'p1' ? player1Name : player2Name} · {stats.streakCount}-game streak
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-3 items-center text-center gap-2">
          <div>
            <p className="font-headline font-bold text-base sm:text-xl flex items-center justify-center gap-1">
              {leader === 'p1' && <Crown className="h-4 w-4 text-amber-400" />}
              {player1Name}
            </p>
            <p className="font-headline text-4xl sm:text-5xl font-extrabold text-primary tabular-nums">
              {stats.p1Wins}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {gameType === 'cribbage' && stats.p1Skunks > 0 ? `${stats.p1Skunks} skunks` : 'Wins'}
            </p>
          </div>
          <div>
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-background/60 text-xs font-bold text-muted-foreground">
              VS
            </span>
          </div>
          <div>
            <p className="font-headline font-bold text-base sm:text-xl flex items-center justify-center gap-1">
              {leader === 'p2' && <Crown className="h-4 w-4 text-amber-400" />}
              {player2Name}
            </p>
            <p className="font-headline text-4xl sm:text-5xl font-extrabold text-accent tabular-nums">
              {stats.p2Wins}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {gameType === 'cribbage' && stats.p2Skunks > 0 ? `${stats.p2Skunks} skunks` : 'Wins'}
            </p>
          </div>
        </div>
      </section>

      {/* BOARD & CUSTOM QUICK MATCH TRACKER */}
      {gameType === 'match' ? (
        <Card className="schmoopie-glass rounded-3xl">
          <CardHeader>
            <CardTitle className="font-headline text-xl">Log a Match Result</CardTitle>
            <CardDescription>
              Pick any popular couples&apos; game or type your own, add optional final scores, and tap the winner.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label>Quick Game Presets</Label>
              <div className="flex flex-wrap gap-1.5">
                {BOARD_GAME_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCustomTitle(preset)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      customTitle === preset
                        ? 'border-primary bg-primary/15 text-primary font-semibold'
                        : 'border-border/80 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="custom-game-name">Game Name</Label>
                <Input
                  id="custom-game-name"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="e.g., Chess, Scrabble, Catan"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="match-p1-score">{player1Name} Score (Optional)</Label>
                <Input
                  id="match-p1-score"
                  type="number"
                  value={matchP1Score}
                  onChange={(e) => setMatchP1Score(e.target.value)}
                  placeholder="e.g., 342"
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="match-p2-score">{player2Name} Score (Optional)</Label>
                <Input
                  id="match-p2-score"
                  type="number"
                  value={matchP2Score}
                  onChange={(e) => setMatchP2Score(e.target.value)}
                  placeholder="e.g., 298"
                  className="tabular-nums"
                />
              </div>
            </div>

            <Input
              value={roundNote}
              onChange={(e) => setRoundNote(e.target.value)}
              placeholder="Optional match note (e.g., Comeback win on the final turn!)"
              className="rounded-full bg-background/50"
            />

            <div className="grid grid-cols-3 gap-2.5 pt-1">
              <Button
                type="button"
                className="schmoopie-cta rounded-2xl h-12 font-semibold"
                disabled={isSaving}
                onClick={() => handleLogQuickMatch('p1')}
              >
                <Trophy className="h-4 w-4 mr-1.5" />
                {player1Name} Won
              </Button>
              <Button
                type="button"
                variant="outline"
                className="rounded-2xl h-12 font-semibold"
                disabled={isSaving}
                onClick={() => handleLogQuickMatch('tie')}
              >
                Tie / Draw
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="rounded-2xl h-12 font-semibold"
                disabled={isSaving}
                onClick={() => handleLogQuickMatch('p2')}
              >
                <Trophy className="h-4 w-4 mr-1.5 text-amber-400" />
                {player2Name} Won
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        /* LIVE PLAY BOARD (Cribbage, Euchre, Spades & Hearts) */
        <Card className="schmoopie-glass rounded-3xl overflow-hidden">
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3 border-b border-border/60">
            <div>
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <CardTitle className="font-headline text-xl">
                  Live Play {activeGame ? `· Game #${activeGame.gameNumber}` : ''}
                </CardTitle>
                <Badge variant="outline" className="rounded-full text-xs tabular-nums">
                  To {effectiveTarget}
                </Badge>
              </div>
              {gameType === 'spades' && (
                <div className="flex items-center gap-2 mt-2">
                  <Switch
                    id="hearts-mode"
                    checked={effectiveLowWins}
                    onCheckedChange={(checked) => {
                      setLowScoreWins(checked);
                      if (activeGame) {
                        updateDoc(doc(db, 'couple_games', activeGame.id), {
                          lowScoreWins: checked,
                          updatedAt: serverTimestamp(),
                        }).catch(() => {});
                      }
                    }}
                  />
                  <Label htmlFor="hearts-mode" className="text-xs text-muted-foreground cursor-pointer">
                    Hearts Mode (Lowest score wins when someone hits {effectiveTarget})
                  </Label>
                </div>
              )}
            </div>

            {activeGame && (
              <div className="flex items-center gap-2">
                {activeGame.rounds.length > 0 && (
                  <Button type="button" variant="ghost" size="sm" className="rounded-full text-xs" onClick={handleUndo}>
                    <Undo2 className="h-3.5 w-3.5 mr-1" />
                    Undo
                  </Button>
                )}
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button type="button" variant="outline" size="sm" className="rounded-full text-xs">
                      <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      End Game
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Finish {meta.name} Game #{activeGame.gameNumber}?</AlertDialogTitle>
                      <AlertDialogDescription>
                        Archive {player1Name} {p1Total} – {player2Name} {p2Total} and start the next game?
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Keep Playing</AlertDialogCancel>
                      <AlertDialogAction onClick={() => handleFinishGame(true)}>
                        Finish &amp; Start Next
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            )}
          </CardHeader>

          <CardContent className="p-5 space-y-6">
            {/* Victory Banner */}
            {activeGame && activeWinner && (
              <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-primary/20 via-amber-500/15 to-accent/20 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <Trophy className="h-6 w-6 text-amber-400 shrink-0" />
                  <div>
                    <p className="font-headline font-bold text-lg">
                      {activeWinner === 'tie'
                        ? 'Tied! Play a tiebreaker.'
                        : `${activeWinner === 'p1' ? player1Name : player2Name} Wins!`}
                      {activeGame.skunkType === 'double-skunk' && ' (DOUBLE SKUNK!)'}
                      {activeGame.skunkType === 'skunk' && ' (SKUNK!)'}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Final: {player1Name} {p1Total} – {player2Name} {p2Total}
                    </p>
                  </div>
                </div>
                {activeWinner !== 'tie' && (
                  <div className="flex flex-wrap gap-2">
                    {user.partnerUid && (
                      <Button variant="outline" size="sm" className="rounded-full" onClick={handleShareVictory} disabled={isSaving}>
                        <MessageCircleHeart className="h-3.5 w-3.5 mr-1.5 text-primary" />
                        Brag in Chat
                      </Button>
                    )}
                    <Button size="sm" className="schmoopie-cta rounded-full" onClick={() => handleFinishGame(true)} disabled={isSaving}>
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : <Check className="h-4 w-4 mr-1.5" />}
                      Crown Winner &amp; Next
                    </Button>
                  </div>
                )}
              </div>
            )}

            {/* CRIBBAGE VISUAL PEG TRACK */}
            {gameType === 'cribbage' && (
              <div className="rounded-2xl border border-amber-500/30 bg-background/50 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>0 Start</span>
                  {effectiveTarget === 121 && <span>61 (2x Skunk)</span>}
                  {effectiveTarget === 121 && <span>91 (Skunk)</span>}
                  <span>{effectiveTarget} Finish</span>
                </div>
                <div className="space-y-2.5">
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-primary">{player1Name}</span>
                      <span className="tabular-nums">{p1Total} / {effectiveTarget}</span>
                    </div>
                    <div className="relative h-4 rounded-full bg-muted/70 overflow-hidden">
                      {effectiveTarget === 121 && (
                        <>
                          <div className="absolute inset-y-0 left-[50.4%] w-0.5 bg-amber-400/50" />
                          <div className="absolute inset-y-0 left-[75.2%] w-0.5 bg-rose-400/50" />
                        </>
                      )}
                      <div className="h-full rounded-full bg-primary transition-all duration-500" style={{ width: `${p1Pct}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs font-semibold mb-1">
                      <span className="text-accent">{player2Name}</span>
                      <span className="tabular-nums">{p2Total} / {effectiveTarget}</span>
                    </div>
                    <div className="relative h-4 rounded-full bg-muted/70 overflow-hidden">
                      {effectiveTarget === 121 && (
                        <>
                          <div className="absolute inset-y-0 left-[50.4%] w-0.5 bg-amber-400/50" />
                          <div className="absolute inset-y-0 left-[75.2%] w-0.5 bg-rose-400/50" />
                        </>
                      )}
                      <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${p2Pct}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAILORED SCORING CONTROLS BY GAME TYPE */}
            {gameType === 'euchre' ? (
              <div className="grid gap-4 md:grid-cols-2">
                {(['p1', 'p2'] as const).map((slot) => {
                  const name = slot === 'p1' ? player1Name : player2Name;
                  const score = slot === 'p1' ? p1Total : p2Total;
                  const pct = slot === 'p1' ? p1Pct : p2Pct;
                  return (
                    <div key={slot} className="rounded-2xl border border-border/80 bg-background/50 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <p className="font-headline text-lg font-bold">{name}</p>
                        <p className={`font-headline text-4xl font-extrabold tabular-nums ${slot === 'p1' ? 'text-primary' : 'text-accent'}`}>
                          {score}
                        </p>
                      </div>
                      <div className="h-2 rounded-full bg-muted/60 overflow-hidden">
                        <div className={`h-full rounded-full transition-all ${slot === 'p1' ? 'bg-primary' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        {EUCHRE_PLAYS.map((play) => (
                          <Button
                            key={play.label}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSaving}
                            className="rounded-xl text-xs h-10"
                            onClick={() =>
                              logRoundDelta(
                                slot === 'p1' ? play.points : 0,
                                slot === 'p2' ? play.points : 0,
                                `${name}: ${play.label}`
                              )
                            }
                          >
                            {play.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : gameType === 'cribbage' ? (
              <div className="grid gap-4 md:grid-cols-2">
                {(['p1', 'p2'] as const).map((slot) => {
                  const name = slot === 'p1' ? player1Name : player2Name;
                  return (
                    <div key={slot} className="rounded-2xl border border-border/80 bg-background/50 p-4 space-y-3">
                      <p className="font-headline font-bold text-base">Peg Points for {name}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {CRIBBAGE_CHIPS.map((chip) => (
                          <Button
                            key={chip.label}
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isSaving}
                            className="rounded-full text-xs font-semibold tabular-nums"
                            onClick={() =>
                              logRoundDelta(
                                slot === 'p1' ? chip.value : 0,
                                slot === 'p2' ? chip.value : 0,
                                `${name} ${chip.label}`
                              )
                            }
                          >
                            {chip.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* SPADES & HEARTS HAND INPUT */
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const v1 = Number(p1Input) || 0;
                  const v2 = Number(p2Input) || 0;
                  if (p1Input.trim() === '' && p2Input.trim() === '') return;
                  logRoundDelta(v1, v2, roundNote.trim() || undefined);
                }}
                className="space-y-4"
              >
                <div className="grid gap-4 md:grid-cols-2">
                  {(['p1', 'p2'] as const).map((slot) => {
                    const name = slot === 'p1' ? player1Name : player2Name;
                    const score = slot === 'p1' ? p1Total : p2Total;
                    const val = slot === 'p1' ? p1Input : p2Input;
                    const setVal = slot === 'p1' ? setP1Input : setP2Input;
                    return (
                      <div key={slot} className="rounded-2xl border border-border/80 bg-background/50 p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="font-headline text-lg font-bold">{name}</p>
                          <p className={`font-headline text-4xl font-extrabold tabular-nums ${slot === 'p1' ? 'text-primary' : 'text-accent'}`}>
                            {score}
                          </p>
                        </div>
                        <Input
                          type="number"
                          placeholder="Hand points (e.g., 60 or -100)"
                          value={val}
                          onChange={(e) => setVal(e.target.value)}
                          className="h-11 text-lg font-bold tabular-nums rounded-xl"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {SPADES_CHIPS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setVal(String((Number(val) || 0) + c))}
                              className={`rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums ${
                                c < 0
                                  ? 'border-destructive/30 text-destructive hover:bg-destructive/10'
                                  : 'border-border/80 bg-muted/40 hover:border-primary/50'
                              }`}
                            >
                              {c > 0 ? `+${c}` : c}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <Input
                    value={roundNote}
                    onChange={(e) => setRoundNote(e.target.value)}
                    placeholder="Optional note (e.g., Nil made!, Shot the Moon!, Bag penalty)"
                    className="flex-1 rounded-full bg-background/50"
                  />
                  <Button type="submit" className="schmoopie-cta rounded-full px-7" disabled={isSaving}>
                    <Plus className="h-4 w-4 mr-1.5" />
                    Log Hand
                  </Button>
                </div>
              </form>
            )}

            {/* Recent Plays Log */}
            {activeGame && activeGame.rounds.length > 0 && (
              <div className="border-t border-border/60 pt-4 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Recent Plays ({activeGame.rounds.length})
                </p>
                <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                  {[...activeGame.rounds].reverse().slice(0, 12).map((r, idx) => (
                    <div
                      key={r.id || idx}
                      className="flex items-center justify-between text-xs rounded-lg bg-muted/30 px-3 py-2"
                    >
                      <span className="text-muted-foreground">{r.label || `Hand #${activeGame.rounds.length - idx}`}</span>
                      <span className="font-semibold tabular-nums">
                        {player1Name}: {r.p1 >= 0 ? `+${r.p1}` : r.p1} · {player2Name}: {r.p2 >= 0 ? `+${r.p2}` : r.p2}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Completed Games History */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <CardTitle className="font-headline text-lg flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            Match History
          </CardTitle>
          {gameType === 'match' && distinctBoardGames.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setFilterGameTitle('ALL')}
                className={`rounded-full border px-2.5 py-0.5 text-xs ${
                  filterGameTitle === 'ALL'
                    ? 'border-primary bg-primary/15 text-primary font-semibold'
                    : 'border-border/70 text-muted-foreground'
                }`}
              >
                All Games
              </button>
              {distinctBoardGames.map((title) => (
                <button
                  key={title}
                  type="button"
                  onClick={() => setFilterGameTitle(title)}
                  className={`rounded-full border px-2.5 py-0.5 text-xs ${
                    filterGameTitle === title
                      ? 'border-primary bg-primary/15 text-primary font-semibold'
                      : 'border-border/70 text-muted-foreground'
                  }`}
                >
                  {title}
                </button>
              ))}
            </div>
          )}
        </CardHeader>
        <CardContent>
          {filteredCompleted.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No completed matches yet—log your first game above!
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredCompleted.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-background/40 p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Badge variant="outline" className="rounded-full text-xs">
                      {g.customTitle || `Game #${g.gameNumber}`}
                    </Badge>
                    <span className="font-headline font-bold tabular-nums">
                      {g.player1Name} {g.player1Total} – {g.player2Name} {g.player2Total}
                    </span>
                    <Badge className="schmoopie-loved-badge">
                      <Trophy className="h-3 w-3" />
                      {g.winner === 'p1' ? `${g.player1Name} won` : g.winner === 'p2' ? `${g.player2Name} won` : 'Tie'}
                    </Badge>
                    {g.skunkType && (
                      <Badge variant="destructive" className="rounded-full text-[10px] uppercase">
                        {g.skunkType === 'double-skunk' ? 'Double Skunk' : 'Skunk'}
                      </Badge>
                    )}
                    {g.notes && <span className="text-xs text-muted-foreground">· {g.notes}</span>}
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
