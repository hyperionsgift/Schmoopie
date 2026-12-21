'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useUser, type User } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ArrowLeft,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  History,
  Loader2,
  MessageCircleHeart,
  Plus,
  RotateCcw,
  Settings2,
  Spade,
  Sparkles,
  Trash2,
  Trophy,
  Undo2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import {
  computeRummyTotals,
  determineRummyWinner,
  generateRoundId,
  type RummyGame,
  type RummyRound,
  type RummySeries,
} from '@/lib/rummy';
import {
  RummyImportModal,
  type ReviewedImportGame,
} from '@/components/rummy/rummy-import-modal';

const QUICK_CHIPS = [-10, -5, 5, 10, 25, 50];
const TARGET_PRESETS = [100, 250, 500, 1000];

export default function RummyPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const [partner, setPartner] = useState<User | null>(null);
  const [series, setSeries] = useState<RummySeries | null>(null);
  const [games, setGames] = useState<RummyGame[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  // Live Play round entry state
  const [p1Input, setP1Input] = useState('');
  const [p2Input, setP2Input] = useState('');
  const [wentOut, setWentOut] = useState<'p1' | 'p2' | null>(null);
  const [roundNote, setRoundNote] = useState('');
  const [isSavingRound, setIsSavingRound] = useState(false);
  const [isFinishingGame, setIsFinishingGame] = useState(false);
  const [isSharingVictory, setIsSharingVictory] = useState(false);

  // Modals & UI state
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [expandedGameId, setExpandedGameId] = useState<string | null>(null);

  // Settings form state
  const [settingsP1Name, setSettingsP1Name] = useState('');
  const [settingsP2Name, setSettingsP2Name] = useState('');
  const [settingsTarget, setSettingsTarget] = useState('500');
  const [settingsLegacyP1, setSettingsLegacyP1] = useState('0');
  const [settingsLegacyP2, setSettingsLegacyP2] = useState('0');
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Load partner profile if paired
  useEffect(() => {
    if (!user?.partnerUid) {
      setPartner(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'users', user.partnerUid),
      (snap) => {
        setPartner(snap.exists() ? ({ uid: snap.id, ...snap.data() } as User) : null);
      },
      () => setPartner(null)
    );
    return () => unsub();
  }, [user?.partnerUid]);

  // Subscribe to rummy_series and rummy_games
  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setIsLoadingData(false);
      return;
    }

    let seriesLoaded = false;
    let gamesLoaded = false;
    const maybeDone = () => {
      if (seriesLoaded && gamesLoaded) setIsLoadingData(false);
    };

    const unsubSeries = onSnapshot(
      query(collection(db, 'rummy_series'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        if (!snap.empty) {
          const sorted = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as RummySeries))
            .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
          setSeries(sorted[0]);
        } else {
          setSeries(null);
        }
        seriesLoaded = true;
        maybeDone();
      },
      (err) => {
        logAndToastError(err, 'fetchRummySeries', { title: 'Could not load Rummy settings' });
        seriesLoaded = true;
        maybeDone();
      }
    );

    const unsubGames = onSnapshot(
      query(collection(db, 'rummy_games'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as RummyGame))
          .sort((a, b) => (b.gameNumber ?? 0) - (a.gameNumber ?? 0));
        setGames(list);
        gamesLoaded = true;
        maybeDone();
      },
      (err) => {
        logAndToastError(err, 'fetchRummyGames', { title: 'Could not load Rummy games' });
        gamesLoaded = true;
        maybeDone();
      }
    );

    return () => {
      unsubSeries();
      unsubGames();
    };
  }, [user?.uid, isUserLoading, logAndToastError]);

  const defaultP1Name = useMemo(() => {
    const raw = user?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Player 1';
  }, [user?.name]);

  const defaultP2Name = useMemo(() => {
    const raw = partner?.name?.trim();
    if (raw && !/^[\d\s()+-]+$/.test(raw)) return raw.split(/\s+/)[0];
    return 'Partner';
  }, [partner?.name]);

  const player1Name = series?.player1Name || defaultP1Name;
  const player2Name = series?.player2Name || defaultP2Name;
  const targetScore = series?.targetScore || 500;
  const legacyP1Wins = series?.legacyPlayer1Wins || 0;
  const legacyP2Wins = series?.legacyPlayer2Wins || 0;

  const activeGame = useMemo(
    () => games.find((g) => g.status === 'active') || null,
    [games]
  );

  const completedGames = useMemo(
    () => games.filter((g) => g.status === 'completed'),
    [games]
  );

  // Series statistics
  const stats = useMemo(() => {
    let p1CompletedWins = 0;
    let p2CompletedWins = 0;
    let p1AllTimePts = 0;
    let p2AllTimePts = 0;
    let bestHandScore = 0;
    let bestHandPlayer = '';
    let totalHands = 0;

    for (const g of games) {
      p1AllTimePts += g.player1Total || 0;
      p2AllTimePts += g.player2Total || 0;
      const rounds = Array.isArray(g.rounds) ? g.rounds : [];
      totalHands += rounds.length;
      for (const r of rounds) {
        if (r.p1 > bestHandScore) {
          bestHandScore = r.p1;
          bestHandPlayer = g.player1Name || player1Name;
        }
        if (r.p2 > bestHandScore) {
          bestHandScore = r.p2;
          bestHandPlayer = g.player2Name || player2Name;
        }
      }
      if (g.status === 'completed') {
        if (g.winner === 'p1') p1CompletedWins++;
        else if (g.winner === 'p2') p2CompletedWins++;
      }
    }

    // Current win streak from newest completed games
    let streakPlayer: 'p1' | 'p2' | null = null;
    let streakCount = 0;
    for (const g of completedGames) {
      if (g.winner !== 'p1' && g.winner !== 'p2') break;
      if (!streakPlayer) {
        streakPlayer = g.winner;
        streakCount = 1;
      } else if (g.winner === streakPlayer) {
        streakCount++;
      } else {
        break;
      }
    }

    return {
      p1Wins: legacyP1Wins + p1CompletedWins,
      p2Wins: legacyP2Wins + p2CompletedWins,
      p1AllTimePts,
      p2AllTimePts,
      bestHandScore,
      bestHandPlayer,
      totalHands,
      totalGamesCompleted: legacyP1Wins + legacyP2Wins + completedGames.length,
      streakPlayer,
      streakCount,
    };
  }, [games, completedGames, legacyP1Wins, legacyP2Wins, player1Name, player2Name]);

  const ensureSeriesDoc = async (overrides?: Partial<RummySeries>): Promise<RummySeries> => {
    if (!user?.uid) throw new Error('Not signed in');
    if (series) {
      if (overrides && Object.keys(overrides).length > 0) {
        await updateDoc(doc(db, 'rummy_series', series.id), {
          ...overrides,
          updatedAt: serverTimestamp(),
        });
        return { ...series, ...overrides };
      }
      return series;
    }

    const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
    const payload = {
      player1Name: overrides?.player1Name ?? player1Name,
      player2Name: overrides?.player2Name ?? player2Name,
      targetScore: overrides?.targetScore ?? targetScore,
      legacyPlayer1Wins: overrides?.legacyPlayer1Wins ?? 0,
      legacyPlayer2Wins: overrides?.legacyPlayer2Wins ?? 0,
      userId: user.uid,
      coupleId: user.coupleId ?? null,
      visibleTo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    const ref = await addDoc(collection(db, 'rummy_series'), payload);
    return {
      id: ref.id,
      player1Name: payload.player1Name,
      player2Name: payload.player2Name,
      targetScore: payload.targetScore,
      legacyPlayer1Wins: payload.legacyPlayer1Wins,
      legacyPlayer2Wins: payload.legacyPlayer2Wins,
      userId: payload.userId,
      coupleId: payload.coupleId,
      visibleTo,
    };
  };

  const getNextGameNumber = () => {
    const maxNum = games.reduce((max, g) => Math.max(max, g.gameNumber || 0), 0);
    return maxNum + 1;
  };

  const handleStartNewGame = async () => {
    if (!user?.uid) return;
    try {
      await ensureSeriesDoc();
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const nextNum = getNextGameNumber();
      await addDoc(collection(db, 'rummy_games'), {
        gameNumber: nextNum,
        status: 'active',
        targetScore,
        player1Name,
        player2Name,
        rounds: [],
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
      toast({
        title: `Game #${nextNum} Started!`,
        description: `First to ${targetScore} points wins.`,
      });
    } catch (err) {
      logAndToastError(err, 'handleStartNewGame', { title: 'Could not start a new game' });
    }
  };

  const applyQuickChip = (player: 'p1' | 'p2', delta: number) => {
    if (player === 'p1') {
      const current = Number(p1Input) || 0;
      setP1Input(String(current + delta));
    } else {
      const current = Number(p2Input) || 0;
      setP2Input(String(current + delta));
    }
  };

  const handleLogHand = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;

    const p1Val = p1Input.trim() === '' ? 0 : Number(p1Input);
    const p2Val = p2Input.trim() === '' ? 0 : Number(p2Input);

    if (isNaN(p1Val) || isNaN(p2Val)) {
      toast({ variant: 'destructive', title: 'Enter valid numbers for each player.' });
      return;
    }

    if (p1Input.trim() === '' && p2Input.trim() === '') {
      toast({ variant: 'destructive', title: 'Enter at least one score for this hand.' });
      return;
    }

    setIsSavingRound(true);
    try {
      await ensureSeriesDoc();
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const newRound: RummyRound = {
        id: generateRoundId(),
        p1: p1Val,
        p2: p2Val,
        wentOut,
        ...(roundNote.trim() ? { note: roundNote.trim() } : {}),
        createdAt: new Date().toISOString(),
      };

      if (activeGame) {
        const nextRounds = [...(activeGame.rounds || []), newRound];
        const { p1Total, p2Total } = computeRummyTotals(nextRounds);
        const winner = determineRummyWinner(p1Total, p2Total, activeGame.targetScore || targetScore);

        await updateDoc(doc(db, 'rummy_games', activeGame.id), {
          rounds: nextRounds,
          player1Total: p1Total,
          player2Total: p2Total,
          winner,
          updatedAt: serverTimestamp(),
        });

        if (winner && winner !== 'tie') {
          const winnerName = winner === 'p1' ? player1Name : player2Name;
          toast({
            title: `🏆 ${winnerName} reached ${activeGame.targetScore || targetScore}!`,
            description: `Final score ${p1Total} – ${p2Total}. Confirm victory to lock it into the series tally!`,
          });
        }
      } else {
        const nextRounds = [newRound];
        const { p1Total, p2Total } = computeRummyTotals(nextRounds);
        const winner = determineRummyWinner(p1Total, p2Total, targetScore);
        await addDoc(collection(db, 'rummy_games'), {
          gameNumber: getNextGameNumber(),
          status: 'active',
          targetScore,
          player1Name,
          player2Name,
          rounds: nextRounds,
          player1Total: p1Total,
          player2Total: p2Total,
          winner,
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
      setWentOut(null);
      setRoundNote('');
    } catch (err) {
      logAndToastError(err, 'handleLogHand', { title: 'Could not save hand score' });
    } finally {
      setIsSavingRound(false);
    }
  };

  const handleUndoLastHand = async () => {
    if (!activeGame || !activeGame.rounds || activeGame.rounds.length === 0) return;
    try {
      const nextRounds = activeGame.rounds.slice(0, -1);
      const { p1Total, p2Total } = computeRummyTotals(nextRounds);
      const winner = determineRummyWinner(p1Total, p2Total, activeGame.targetScore || targetScore);
      await updateDoc(doc(db, 'rummy_games', activeGame.id), {
        rounds: nextRounds,
        player1Total: p1Total,
        player2Total: p2Total,
        winner,
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Last hand undone' });
    } catch (err) {
      logAndToastError(err, 'handleUndoLastHand', { title: 'Could not undo hand' });
    }
  };

  const handleDeleteRound = async (roundId: string) => {
    if (!activeGame) return;
    try {
      const nextRounds = (activeGame.rounds || []).filter((r) => r.id !== roundId);
      const { p1Total, p2Total } = computeRummyTotals(nextRounds);
      const winner = determineRummyWinner(p1Total, p2Total, activeGame.targetScore || targetScore);
      await updateDoc(doc(db, 'rummy_games', activeGame.id), {
        rounds: nextRounds,
        player1Total: p1Total,
        player2Total: p2Total,
        winner,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      logAndToastError(err, 'handleDeleteRound', { title: 'Could not delete hand' });
    }
  };

  const handleFinishActiveGame = async (startNextImmediately = true) => {
    if (!activeGame || !user?.uid) return;
    setIsFinishingGame(true);
    try {
      const { p1Total, p2Total } = computeRummyTotals(activeGame.rounds || []);
      const computedWinner =
        p1Total > p2Total ? 'p1' : p2Total > p1Total ? 'p2' : 'tie';

      await updateDoc(doc(db, 'rummy_games', activeGame.id), {
        status: 'completed',
        player1Total: p1Total,
        player2Total: p2Total,
        winner: computedWinner,
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const winnerLabel =
        computedWinner === 'p1'
          ? player1Name
          : computedWinner === 'p2'
            ? player2Name
            : 'Tie Game';

      toast({
        title: `🏆 Game #${activeGame.gameNumber} Logged!`,
        description: `${winnerLabel} (${p1Total} – ${p2Total}) added to your all-time series.`,
      });

      if (startNextImmediately) {
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        await addDoc(collection(db, 'rummy_games'), {
          gameNumber: getNextGameNumber(),
          status: 'active',
          targetScore,
          player1Name,
          player2Name,
          rounds: [],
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
      logAndToastError(err, 'handleFinishActiveGame', { title: 'Could not finish game' });
    } finally {
      setIsFinishingGame(false);
    }
  };

  const handleShareVictoryToChat = async () => {
    if (!user?.uid || !user.partnerUid || !activeGame) return;
    setIsSharingVictory(true);
    try {
      const winnerLabel =
        activeGame.winner === 'p1'
          ? player1Name
          : activeGame.winner === 'p2'
            ? player2Name
            : 'Tie';
      const text = `🃏 Gin Rummy Game #${activeGame.gameNumber} Final: ${player1Name} ${activeGame.player1Total} – ${player2Name} ${activeGame.player2Total}! 🏆 Winner: ${winnerLabel}!`;
      await addDoc(collection(db, 'messages'), {
        text,
        senderUid: user.uid,
        senderName: user.name || user.email || user.phoneNumber || 'Partner',
        coupleId: user.coupleId ?? null,
        visibleTo: [user.uid, user.partnerUid],
        readBy: [user.uid],
        reactions: {},
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Shared to Couple Chat!' });
    } catch (err) {
      logAndToastError(err, 'handleShareVictoryToChat', { title: 'Could not share to chat' });
    } finally {
      setIsSharingVictory(false);
    }
  };

  const handleImportGames = async (
    importedGames: ReviewedImportGame[],
    importedFromPhoto: boolean
  ) => {
    if (!user?.uid || importedGames.length === 0) return;
    try {
      await ensureSeriesDoc();
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      let nextNum = getNextGameNumber();

      // If importing an active game and one already exists with 0 rounds, delete the empty active game first
      const importsAnActiveGame = importedGames.some((g) => g.status === 'active');
      if (importsAnActiveGame && activeGame && (activeGame.rounds?.length || 0) === 0) {
        await deleteDoc(doc(db, 'rummy_games', activeGame.id));
      } else if (importsAnActiveGame && activeGame) {
        // Archive previous active game if user imports a new active game
        await updateDoc(doc(db, 'rummy_games', activeGame.id), {
          status: 'completed',
          completedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      for (const g of importedGames) {
        const rounds: RummyRound[] = g.rounds.map((r) => ({
          id: r.id || generateRoundId(),
          p1: Number(r.p1) || 0,
          p2: Number(r.p2) || 0,
          ...(r.note ? { note: r.note } : {}),
          createdAt: new Date().toISOString(),
        }));
        const { p1Total, p2Total } = computeRummyTotals(rounds);
        const winner =
          g.status === 'completed'
            ? p1Total > p2Total
              ? 'p1'
              : p2Total > p1Total
                ? 'p2'
                : 'tie'
            : determineRummyWinner(p1Total, p2Total, targetScore);

        await addDoc(collection(db, 'rummy_games'), {
          gameNumber: nextNum++,
          status: g.status,
          targetScore,
          player1Name,
          player2Name,
          rounds,
          player1Total: p1Total,
          player2Total: p2Total,
          winner,
          importedFromPhoto,
          notes: g.label,
          userId: user.uid,
          coupleId: user.coupleId ?? null,
          visibleTo,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          completedAt: g.status === 'completed' ? serverTimestamp() : null,
        });
      }

      toast({
        title: `Imported ${importedGames.length} ${importedGames.length === 1 ? 'Game' : 'Games'}!`,
        description: 'Your Rummy ledger and series win counts have been updated.',
      });
    } catch (err) {
      logAndToastError(err, 'handleImportGames', { title: 'Could not import games' });
    }
  };

  const handleSaveLegacyWins = async (p1Wins: number, p2Wins: number) => {
    try {
      await ensureSeriesDoc({
        legacyPlayer1Wins: p1Wins,
        legacyPlayer2Wins: p2Wins,
      });
      toast({
        title: 'Series Standings Updated!',
        description: `Prior wins set to ${player1Name}: ${p1Wins}, ${player2Name}: ${p2Wins}.`,
      });
    } catch (err) {
      logAndToastError(err, 'handleSaveLegacyWins', { title: 'Could not save prior wins' });
    }
  };

  const openSettingsModal = () => {
    setSettingsP1Name(player1Name);
    setSettingsP2Name(player2Name);
    setSettingsTarget(String(targetScore));
    setSettingsLegacyP1(String(legacyP1Wins));
    setSettingsLegacyP2(String(legacyP2Wins));
    setIsSettingsOpen(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedTarget = Math.max(50, Math.min(10000, Math.floor(Number(settingsTarget) || 500)));
    const p1 = settingsP1Name.trim() || defaultP1Name;
    const p2 = settingsP2Name.trim() || defaultP2Name;
    const leg1 = Math.max(0, Math.floor(Number(settingsLegacyP1) || 0));
    const leg2 = Math.max(0, Math.floor(Number(settingsLegacyP2) || 0));

    setIsSavingSettings(true);
    try {
      await ensureSeriesDoc({
        player1Name: p1,
        player2Name: p2,
        targetScore: parsedTarget,
        legacyPlayer1Wins: leg1,
        legacyPlayer2Wins: leg2,
      });

      // Also update active game's targetScore and player names so live play updates immediately
      if (activeGame) {
        const winner = determineRummyWinner(
          activeGame.player1Total,
          activeGame.player2Total,
          parsedTarget
        );
        await updateDoc(doc(db, 'rummy_games', activeGame.id), {
          targetScore: parsedTarget,
          player1Name: p1,
          player2Name: p2,
          winner,
          updatedAt: serverTimestamp(),
        });
      }

      toast({
        title: 'Rummy Settings Saved!',
        description: `Playing to ${parsedTarget} points (${p1} vs ${p2}).`,
      });
      setIsSettingsOpen(false);
    } catch (err) {
      logAndToastError(err, 'handleSaveSettings', { title: 'Could not save settings' });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleDeleteGame = async (gameId: string) => {
    try {
      await deleteDoc(doc(db, 'rummy_games', gameId));
      toast({ title: 'Game deleted from ledger' });
    } catch (err) {
      logAndToastError(err, 'handleDeleteGame', { title: 'Could not delete game' });
    }
  };

  if (isUserLoading || isLoadingData) {
    return (
      <main className="flex-1 p-4 md:p-8 flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </main>
    );
  }

  const activeTarget = activeGame?.targetScore || targetScore;
  const activeP1Total = activeGame?.player1Total || 0;
  const activeP2Total = activeGame?.player2Total || 0;
  const p1Progress = Math.max(0, Math.min(100, (activeP1Total / activeTarget) * 100));
  const p2Progress = Math.max(0, Math.min(100, (activeP2Total / activeTarget) * 100));
  const previewP1 = activeP1Total + (Number(p1Input) || 0);
  const previewP2 = activeP2Total + (Number(p2Input) || 0);
  const activeWinner = activeGame
    ? determineRummyWinner(activeP1Total, activeP2Total, activeTarget)
    : null;

  // Running totals for the current game's round ledger
  const runningLedger = (() => {
    const rows: Array<{
      round: RummyRound;
      handNumber: number;
      p1Running: number;
      p2Running: number;
    }> = [];
    let r1 = 0;
    let r2 = 0;
    (activeGame?.rounds || []).forEach((round, idx) => {
      r1 += round.p1;
      r2 += round.p2;
      rows.push({ round, handNumber: idx + 1, p1Running: r1, p2Running: r2 });
    });
    return rows.reverse(); // Most recent hand on top
  })();

  const seriesLeader =
    stats.p1Wins > stats.p2Wins
      ? 'p1'
      : stats.p2Wins > stats.p1Wins
        ? 'p2'
        : 'tie';

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8 max-w-6xl w-full mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Button asChild variant="outline" size="icon" className="h-9 w-9 rounded-full mt-1 shrink-0">
            <Link href="/dashboard/games">
              <ArrowLeft className="h-4 w-4" />
              <span className="sr-only">Back to Games</span>
            </Link>
          </Button>
          <div>
            <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-2.5">
              <Spade className="h-7 w-7 text-primary" />
              Gin Rummy
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Live table scoring to {targetScore}, multi-page paper sheet scanning &amp; all-time series wins.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => setIsImportOpen(true)}
          >
            <Camera className="h-4 w-4 mr-1.5 text-primary" />
            Import Score Sheets
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={openSettingsModal}
          >
            <Settings2 className="h-4 w-4 mr-1.5" />
            Play to {targetScore}
          </Button>
          {!activeGame && (
            <Button
              type="button"
              size="sm"
              className="schmoopie-cta rounded-full"
              onClick={handleStartNewGame}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              New Game
            </Button>
          )}
        </div>
      </div>

      {/* ALL-TIME SERIES STANDINGS HERO */}
      <section className="schmoopie-glass relative overflow-hidden rounded-3xl p-6 md:p-8">
        <div
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-52 w-96 rounded-full bg-primary/20 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative z-10 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-amber-400" />
              <span className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                All-Time Series Standings
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stats.streakPlayer && stats.streakCount >= 2 && (
                <Badge className="schmoopie-loved-badge">
                  <Flame className="h-3 w-3" />
                  {stats.streakPlayer === 'p1' ? player1Name : player2Name} on a {stats.streakCount}-game streak
                </Badge>
              )}
              <Badge variant="secondary" className="rounded-full tabular-nums text-xs">
                {stats.totalGamesCompleted} {stats.totalGamesCompleted === 1 ? 'game' : 'games'} won total
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-3 items-center gap-3 text-center">
            {/* Player 1 Wins */}
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1.5">
                {seriesLeader === 'p1' && (
                  <Crown className="h-5 w-5 text-amber-400 fill-amber-400/30" />
                )}
                <p className="font-headline text-lg md:text-2xl font-bold truncate">{player1Name}</p>
              </div>
              <p className="font-headline text-4xl md:text-6xl font-extrabold tabular-nums text-primary">
                {stats.p1Wins}
              </p>
              <p className="text-xs text-muted-foreground">
                {stats.p1Wins === 1 ? 'Game Won' : 'Games Won'}
              </p>
            </div>

            {/* VS Divider */}
            <div className="space-y-1">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-background/60 text-xs font-bold text-muted-foreground">
                VS
              </span>
              <p className="text-[11px] text-muted-foreground">
                {seriesLeader === 'tie'
                  ? 'All Tied Up'
                  : `${seriesLeader === 'p1' ? player1Name : player2Name} leads by ${Math.abs(stats.p1Wins - stats.p2Wins)}`}
              </p>
            </div>

            {/* Player 2 Wins */}
            <div className="space-y-1">
              <div className="flex items-center justify-center gap-1.5">
                {seriesLeader === 'p2' && (
                  <Crown className="h-5 w-5 text-amber-400 fill-amber-400/30" />
                )}
                <p className="font-headline text-lg md:text-2xl font-bold truncate">{player2Name}</p>
              </div>
              <p className="font-headline text-4xl md:text-6xl font-extrabold tabular-nums text-accent">
                {stats.p2Wins}
              </p>
              <p className="text-xs text-muted-foreground">
                {stats.p2Wins === 1 ? 'Game Won' : 'Games Won'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-border/60 pt-4 text-center">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Target</p>
              <p className="font-semibold text-sm tabular-nums">{targetScore} pts</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Hands Logged</p>
              <p className="font-semibold text-sm tabular-nums">{stats.totalHands}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">All-Time Pts</p>
              <p className="font-semibold text-sm tabular-nums">
                {stats.p1AllTimePts.toLocaleString()} · {stats.p2AllTimePts.toLocaleString()}
              </p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Best Hand</p>
              <p className="font-semibold text-sm tabular-nums">
                {stats.bestHandScore > 0 ? `+${stats.bestHandScore} (${stats.bestHandPlayer})` : '—'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* LIVE PLAY SCOREBOARD */}
      <Card className="schmoopie-glass rounded-3xl overflow-hidden">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60">
          <div>
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
              <CardTitle className="font-headline text-xl">
                {activeGame ? `Live Play · Game #${activeGame.gameNumber}` : 'Live Play'}
              </CardTitle>
              <Badge variant="outline" className="rounded-full text-xs tabular-nums">
                First to {activeTarget}
              </Badge>
            </div>
            <CardDescription className="mt-1">
              {activeGame
                ? `Hand #${(activeGame.rounds?.length || 0) + 1} · Negative scores supported for cards left in hand.`
                : 'Log your first hand below or import your ongoing paper score sheet to continue.'}
            </CardDescription>
          </div>

          {activeGame && (
            <div className="flex items-center gap-2">
              {(activeGame.rounds?.length || 0) > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full text-xs"
                  onClick={handleUndoLastHand}
                >
                  <Undo2 className="h-3.5 w-3.5 mr-1.5" />
                  Undo Hand
                </Button>
              )}
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                    End Game
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Finish Game #{activeGame.gameNumber}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will archive the current score ({player1Name}: {activeP1Total}, {player2Name}: {activeP2Total}) to your completed history and start a fresh game.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep Playing</AlertDialogCancel>
                    <AlertDialogAction onClick={() => handleFinishActiveGame(true)}>
                      Finish &amp; Start Next
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-5 md:p-6 space-y-6">
          {/* VICTORY BANNER when Target Score is reached */}
          {activeGame && activeWinner && (
            <div className="rounded-2xl border border-amber-400/50 bg-gradient-to-r from-primary/20 via-amber-500/15 to-accent/20 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-400">
                  <Trophy className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="font-headline text-xl font-bold">
                    {activeWinner === 'tie'
                      ? `It's a ${activeP1Total}–${activeP2Total} Tie! Play 1 more tiebreaker hand.`
                      : `${activeWinner === 'p1' ? player1Name : player2Name} Wins Game #${activeGame.gameNumber}!`}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Final score: {player1Name} {activeP1Total} – {player2Name} {activeP2Total} (Target: {activeTarget})
                  </p>
                </div>
              </div>
              {activeWinner !== 'tie' && (
                <div className="flex flex-wrap items-center gap-2">
                  {user?.partnerUid && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={handleShareVictoryToChat}
                      disabled={isSharingVictory}
                    >
                      {isSharingVictory ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      ) : (
                        <MessageCircleHeart className="h-3.5 w-3.5 mr-1.5 text-primary" />
                      )}
                      Brag in Chat
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    className="schmoopie-cta rounded-full px-5"
                    onClick={() => handleFinishActiveGame(true)}
                    disabled={isFinishingGame}
                  >
                    {isFinishingGame ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                    ) : (
                      <Check className="h-4 w-4 mr-1.5" />
                    )}
                    Crown Winner &amp; Next Game
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* Side-by-Side Live Race Progress Cards + Tactile Score Entry */}
          <form onSubmit={handleLogHand} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              {/* PLAYER 1 LIVE CARD */}
              <div className="rounded-2xl border border-primary/30 bg-background/50 p-4 md:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-headline text-lg font-bold">{player1Name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {activeP1Total >= activeTarget
                        ? 'Target reached!'
                        : `${activeTarget - activeP1Total} pts to win`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-headline text-4xl font-extrabold tabular-nums text-primary leading-none">
                      {activeP1Total}
                    </p>
                    {p1Input.trim() !== '' && !isNaN(Number(p1Input)) && Number(p1Input) !== 0 && (
                      <p className="text-xs text-primary/80 font-semibold tabular-nums mt-1">
                        → {previewP1}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/60">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500"
                    style={{ width: `${p1Progress}%` }}
                  />
                </div>

                {/* Score Input & Quick Chips */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="p1-hand-score" className="text-xs text-muted-foreground">
                      Hand #{(activeGame?.rounds?.length || 0) + 1} Points
                    </Label>
                    <button
                      type="button"
                      onClick={() => setWentOut(wentOut === 'p1' ? null : 'p1')}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                        wentOut === 'p1'
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border/80 text-muted-foreground hover:border-primary/40'
                      }`}
                    >
                      {wentOut === 'p1' ? '★ Went Out' : 'Mark Went Out'}
                    </button>
                  </div>
                  <Input
                    id="p1-hand-score"
                    type="number"
                    inputMode="numeric"
                    placeholder="e.g., 45 or -15"
                    value={p1Input}
                    onChange={(e) => setP1Input(e.target.value)}
                    className="text-lg font-bold tabular-nums h-11 rounded-xl bg-background/80"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => applyQuickChip('p1', chip)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                          chip < 0
                            ? 'border-destructive/30 text-destructive hover:bg-destructive/10'
                            : 'border-border/80 bg-muted/40 hover:border-primary/50 hover:bg-primary/10'
                        }`}
                      >
                        {chip > 0 ? `+${chip}` : chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* PLAYER 2 LIVE CARD */}
              <div className="rounded-2xl border border-accent/35 bg-background/50 p-4 md:p-5 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-headline text-lg font-bold">{player2Name}</p>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      {activeP2Total >= activeTarget
                        ? 'Target reached!'
                        : `${activeTarget - activeP2Total} pts to win`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-headline text-4xl font-extrabold tabular-nums text-accent leading-none">
                      {activeP2Total}
                    </p>
                    {p2Input.trim() !== '' && !isNaN(Number(p2Input)) && Number(p2Input) !== 0 && (
                      <p className="text-xs text-accent font-semibold tabular-nums mt-1">
                        → {previewP2}
                      </p>
                    )}
                  </div>
                </div>

                {/* Progress bar */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted/60">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-500"
                    style={{ width: `${p2Progress}%` }}
                  />
                </div>

                {/* Score Input & Quick Chips */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="p2-hand-score" className="text-xs text-muted-foreground">
                      Hand #{(activeGame?.rounds?.length || 0) + 1} Points
                    </Label>
                    <button
                      type="button"
                      onClick={() => setWentOut(wentOut === 'p2' ? null : 'p2')}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
                        wentOut === 'p2'
                          ? 'border-accent bg-accent text-accent-foreground'
                          : 'border-border/80 text-muted-foreground hover:border-accent/50'
                      }`}
                    >
                      {wentOut === 'p2' ? '★ Went Out' : 'Mark Went Out'}
                    </button>
                  </div>
                  <Input
                    id="p2-hand-score"
                    type="number"
                    inputMode="numeric"
                    placeholder="e.g., 60 or -20"
                    value={p2Input}
                    onChange={(e) => setP2Input(e.target.value)}
                    className="text-lg font-bold tabular-nums h-11 rounded-xl bg-background/80"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_CHIPS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => applyQuickChip('p2', chip)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition ${
                          chip < 0
                            ? 'border-destructive/30 text-destructive hover:bg-destructive/10'
                            : 'border-border/80 bg-muted/40 hover:border-accent/50 hover:bg-accent/15'
                        }`}
                      >
                        {chip > 0 ? `+${chip}` : chip}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Optional Hand Note & Submit Row */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Input
                value={roundNote}
                onChange={(e) => setRoundNote(e.target.value)}
                placeholder="Optional hand note (e.g., Rummy! / 3 Aces meld / Stuck with Kings)"
                className="flex-1 rounded-full bg-background/50 h-11"
              />
              <Button
                type="submit"
                size="lg"
                className="schmoopie-cta rounded-full px-8 font-semibold"
                disabled={isSavingRound}
              >
                {isSavingRound ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                Log Hand #{(activeGame?.rounds?.length || 0) + 1}
              </Button>
            </div>
          </form>

          {/* Current Game Hand-by-Hand Score Sheet */}
          {runningLedger.length > 0 && (
            <div className="space-y-3 border-t border-border/60 pt-5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Current Game Score Sheet ({runningLedger.length} {runningLedger.length === 1 ? 'hand' : 'hands'})
              </h3>
              <div className="overflow-x-auto rounded-xl border border-border/70">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/70 bg-muted/30 text-xs text-muted-foreground">
                      <th className="py-2.5 px-3 text-left w-20">Hand</th>
                      <th className="py-2.5 px-3 text-left">{player1Name}</th>
                      <th className="py-2.5 px-3 text-left">{player2Name}</th>
                      <th className="py-2.5 px-3 text-left hidden sm:table-cell">Note</th>
                      <th className="py-2.5 px-3 w-10"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {runningLedger.map(({ round, handNumber, p1Running, p2Running }) => (
                      <tr key={round.id} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-mono text-xs text-muted-foreground">
                          #{handNumber}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          <span
                            className={`font-semibold ${
                              round.p1 < 0 ? 'text-destructive' : 'text-foreground'
                            }`}
                          >
                            {round.p1 > 0 ? `+${round.p1}` : round.p1}
                          </span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            ({p1Running})
                          </span>
                          {round.wentOut === 'p1' && (
                            <Badge variant="secondary" className="ml-2 rounded-full text-[10px] py-0">
                              Out
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">
                          <span
                            className={`font-semibold ${
                              round.p2 < 0 ? 'text-destructive' : 'text-foreground'
                            }`}
                          >
                            {round.p2 > 0 ? `+${round.p2}` : round.p2}
                          </span>
                          <span className="ml-2 text-xs text-muted-foreground">
                            ({p2Running})
                          </span>
                          {round.wentOut === 'p2' && (
                            <Badge variant="secondary" className="ml-2 rounded-full text-[10px] py-0">
                              Out
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-xs text-muted-foreground hidden sm:table-cell">
                          {round.note || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-muted-foreground hover:text-destructive"
                            onClick={() => handleDeleteRound(round.id)}
                            title="Remove hand"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* COMPLETED GAMES HISTORY */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle className="font-headline text-xl flex items-center gap-2">
              <History className="h-5 w-5 text-primary" />
              Game History
            </CardTitle>
            <CardDescription>
              Every completed game from live play and scanned historical score sheets.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-full"
            onClick={() => setIsImportOpen(true)}
          >
            <Sparkles className="h-3.5 w-3.5 mr-1.5 text-primary" />
            Import Old Sheets
          </Button>
        </CardHeader>
        <CardContent>
          {completedGames.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 py-10 text-center space-y-2">
              <p className="text-sm font-medium">No completed games logged yet.</p>
              <p className="text-xs text-muted-foreground">
                Finish a live game above or scan your old multi-page paper score pads to import your rivalry history!
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {completedGames.map((game) => {
                const isExpanded = expandedGameId === game.id;
                const gP1 = game.player1Name || player1Name;
                const gP2 = game.player2Name || player2Name;
                const winnerText =
                  game.winner === 'p1'
                    ? `${gP1} won`
                    : game.winner === 'p2'
                      ? `${gP2} won`
                      : 'Tie game';

                return (
                  <div
                    key={game.id}
                    className="rounded-2xl border border-border/70 bg-background/40 overflow-hidden"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <button
                        type="button"
                        onClick={() => setExpandedGameId(isExpanded ? null : game.id)}
                        className="flex flex-1 flex-wrap items-center gap-3 text-left min-w-0"
                      >
                        <Badge variant="outline" className="rounded-full font-mono text-xs">
                          Game #{game.gameNumber}
                        </Badge>
                        <div className="flex items-center gap-2 font-headline font-bold tabular-nums">
                          <span className={game.winner === 'p1' ? 'text-primary' : ''}>
                            {gP1} {game.player1Total}
                          </span>
                          <span className="text-muted-foreground font-normal">–</span>
                          <span className={game.winner === 'p2' ? 'text-accent' : ''}>
                            {gP2} {game.player2Total}
                          </span>
                        </div>
                        <Badge className="schmoopie-loved-badge">
                          <Trophy className="h-3 w-3" />
                          {winnerText}
                        </Badge>
                        {game.importedFromPhoto && (
                          <Badge variant="secondary" className="rounded-full text-[10px]">
                            <Camera className="h-3 w-3 mr-1" />
                            Scanned Sheet
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground">
                          {game.rounds?.length || 0} {(game.rounds?.length || 0) === 1 ? 'hand' : 'hands'} · to {game.targetScore}
                        </span>
                      </button>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          onClick={() => setExpandedGameId(isExpanded ? null : game.id)}
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-4 w-4" />
                          ) : (
                            <ChevronDown className="h-4 w-4" />
                          )}
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full text-destructive/70 hover:text-destructive"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete Game #{game.gameNumber}?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will permanently remove Game #{game.gameNumber} and adjust the series win count.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => handleDeleteGame(game.id)}>
                                Delete Game
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </div>

                    {isExpanded && (game.rounds?.length || 0) > 0 && (
                      <div className="border-t border-border/60 bg-muted/20 p-4 overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="border-b border-border/60 text-muted-foreground">
                              <th className="py-1.5 text-left w-16">Hand</th>
                              <th className="py-1.5 text-left">{gP1}</th>
                              <th className="py-1.5 text-left">{gP2}</th>
                              <th className="py-1.5 text-left">Note</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            {(() => {
                              let r1 = 0;
                              let r2 = 0;
                              return game.rounds.map((r, i) => {
                                r1 += r.p1;
                                r2 += r.p2;
                                return (
                                  <tr key={r.id || i}>
                                    <td className="py-1.5 font-mono text-muted-foreground">#{i + 1}</td>
                                    <td className="py-1.5 tabular-nums">
                                      <span className="font-semibold">
                                        {r.p1 > 0 ? `+${r.p1}` : r.p1}
                                      </span>{' '}
                                      <span className="text-muted-foreground">({r1})</span>
                                    </td>
                                    <td className="py-1.5 tabular-nums">
                                      <span className="font-semibold">
                                        {r.p2 > 0 ? `+${r.p2}` : r.p2}
                                      </span>{' '}
                                      <span className="text-muted-foreground">({r2})</span>
                                    </td>
                                    <td className="py-1.5 text-muted-foreground">{r.note || '—'}</td>
                                  </tr>
                                );
                              });
                            })()}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* MULTI-PAGE AI IMPORTER & MANUAL HISTORICAL TALLY MODAL */}
      <RummyImportModal
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        player1Name={player1Name}
        player2Name={player2Name}
        targetScore={targetScore}
        currentLegacyP1Wins={legacyP1Wins}
        currentLegacyP2Wins={legacyP2Wins}
        onImportGames={handleImportGames}
        onSaveLegacyWins={handleSaveLegacyWins}
      />

      {/* RUMMY SETTINGS MODAL (Target Score, Player Names, Prior Wins) */}
      <Dialog open={isSettingsOpen} onOpenChange={setIsSettingsOpen}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-primary" />
              Gin Rummy Rules &amp; Players
            </DialogTitle>
            <DialogDescription>
              Customize your target score, player names, and prior series wins.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSettings} className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="rummy-target">Target Score to Win</Label>
              <div className="flex flex-wrap gap-1.5 pb-1">
                {TARGET_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setSettingsTarget(String(preset))}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold tabular-nums transition ${
                      Number(settingsTarget) === preset
                        ? 'border-primary bg-primary/15 text-primary'
                        : 'border-border/80 text-muted-foreground hover:border-primary/40'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <Input
                id="rummy-target"
                type="number"
                min={50}
                max={10000}
                value={settingsTarget}
                onChange={(e) => setSettingsTarget(e.target.value)}
                className="tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rummy-p1-name">Player 1 Name</Label>
                <Input
                  id="rummy-p1-name"
                  value={settingsP1Name}
                  onChange={(e) => setSettingsP1Name(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rummy-p2-name">Player 2 Name</Label>
                <Input
                  id="rummy-p2-name"
                  value={settingsP2Name}
                  onChange={(e) => setSettingsP2Name(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="rummy-leg-p1">Prior Wins ({settingsP1Name || 'P1'})</Label>
                <Input
                  id="rummy-leg-p1"
                  type="number"
                  min={0}
                  value={settingsLegacyP1}
                  onChange={(e) => setSettingsLegacyP1(e.target.value)}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rummy-leg-p2">Prior Wins ({settingsP2Name || 'P2'})</Label>
                <Input
                  id="rummy-leg-p2"
                  type="number"
                  min={0}
                  value={settingsLegacyP2}
                  onChange={(e) => setSettingsLegacyP2(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => setIsSettingsOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" className="schmoopie-cta rounded-full" disabled={isSavingSettings}>
                {isSavingSettings && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Save Settings
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
