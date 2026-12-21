'use client';

import { useState, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Camera,
  Check,
  History,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import {
  compressScoreSheetImage,
  computeRummyTotals,
  determineRummyWinner,
  generateRoundId,
  type RummyRound,
} from '@/lib/rummy';
import { extractRummyScoresFromPages } from '@/ai/flows/extract-rummy-scores';
import { useToast } from '@/hooks/use-toast';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';

export interface ReviewedImportGame {
  tempId: string;
  label: string;
  status: 'completed' | 'active';
  rounds: Array<{ id: string; p1: number; p2: number; note?: string }>;
}

interface PageUpload {
  id: string;
  name: string;
  dataUri: string;
}

interface RummyImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  player1Name: string;
  player2Name: string;
  targetScore: number;
  currentLegacyP1Wins: number;
  currentLegacyP2Wins: number;
  onImportGames: (games: ReviewedImportGame[], importedFromPhoto: boolean) => Promise<void>;
  onSaveLegacyWins: (p1Wins: number, p2Wins: number) => Promise<void>;
}

export function RummyImportModal({
  open,
  onOpenChange,
  player1Name,
  player2Name,
  targetScore,
  currentLegacyP1Wins,
  currentLegacyP2Wins,
  onImportGames,
  onSaveLegacyWins,
}: RummyImportModalProps) {
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Multi-page AI photo import state
  const [pages, setPages] = useState<PageUpload[]>([]);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<string | null>(null);
  const [detectedP1, setDetectedP1] = useState<string>(player1Name);
  const [detectedP2, setDetectedP2] = useState<string>(player2Name);
  const [reviewedGames, setReviewedGames] = useState<ReviewedImportGame[]>([]);

  // Quick manual historical import state
  const [legacyP1, setLegacyP1] = useState(String(currentLegacyP1Wins));
  const [legacyP2, setLegacyP2] = useState(String(currentLegacyP2Wins));
  const [ongoingP1, setOngoingP1] = useState('');
  const [ongoingP2, setOngoingP2] = useState('');
  const [isSavingManual, setIsSavingManual] = useState(false);

  const resetPhotoFlow = () => {
    setPages([]);
    setReviewedGames([]);
    setScanSummary(null);
    setDetectedFormat(null);
  };

  const appendScoreSheetFiles = async (files: File[]) => {
    if (files.length === 0) return;

    const remaining = 10 - pages.length;
    const toProcess = files.slice(0, remaining);

    try {
      const compressed = await Promise.all(
        toProcess.map(async (file) => ({
          id: generateRoundId(),
          name: file.name,
          dataUri: await compressScoreSheetImage(file),
        }))
      );
      setPages((prev) => [...prev, ...compressed]);
      if (files.length > remaining) {
        toast({
          title: 'Page limit reached',
          description: 'You can scan up to 10 pages per batch.',
        });
      }
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'Could not read image',
        description: err instanceof Error ? err.message : 'Please try another photo.',
      });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    await appendScoreSheetFiles(Array.from(e.target.files || []));
  };

  const movePage = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= pages.length) return;
    setPages((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const removePage = (id: string) => {
    setPages((prev) => prev.filter((p) => p.id !== id));
  };

  const handleScanPages = async () => {
    if (pages.length === 0) return;
    setIsScanning(true);
    try {
      const result = await extractRummyScoresFromPages({
        pageDataUris: pages.map((p) => p.dataUri),
        targetScore,
        player1Hint: player1Name,
        player2Hint: player2Name,
      });

      setDetectedP1(result.player1Name || player1Name);
      setDetectedP2(result.player2Name || player2Name);
      setScanSummary(result.summary);
      setDetectedFormat(result.detectedFormat);

      const mapped: ReviewedImportGame[] = result.games.map((g, idx) => ({
        tempId: generateRoundId(),
        label: g.label || `Imported Game ${idx + 1}`,
        status: g.status,
        rounds: g.rounds.map((r) => ({
          id: generateRoundId(),
          p1: Number(r.p1) || 0,
          p2: Number(r.p2) || 0,
          note: r.note,
        })),
      }));

      if (mapped.length === 0) {
        toast({
          variant: 'destructive',
          title: 'No scores detected',
          description: 'Try taking closer, well-lit photos of each score sheet page.',
        });
        return;
      }

      setReviewedGames(mapped);
      toast({
        title: `Read ${mapped.length} ${mapped.length === 1 ? 'game' : 'games'} across ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}!`,
        description: 'Review and tweak any digits below before importing.',
      });
    } catch (err) {
      toast({
        variant: 'destructive',
        title: 'AI Score Scan Failed',
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleSwapColumns = () => {
    setDetectedP1(detectedP2);
    setDetectedP2(detectedP1);
    setReviewedGames((prev) =>
      prev.map((g) => ({
        ...g,
        rounds: g.rounds.map((r) => ({ ...r, p1: r.p2, p2: r.p1 })),
      }))
    );
  };

  const updateRoundCell = (gameId: string, roundId: string, field: 'p1' | 'p2', value: string) => {
    const parsed = value === '' || value === '-' ? 0 : Number(value);
    if (isNaN(parsed)) return;
    setReviewedGames((prev) =>
      prev.map((g) =>
        g.tempId !== gameId
          ? g
          : {
              ...g,
              rounds: g.rounds.map((r) => (r.id === roundId ? { ...r, [field]: parsed } : r)),
            }
      )
    );
  };

  const addRoundRow = (gameId: string) => {
    setReviewedGames((prev) =>
      prev.map((g) =>
        g.tempId !== gameId
          ? g
          : {
              ...g,
              rounds: [...g.rounds, { id: generateRoundId(), p1: 0, p2: 0 }],
            }
      )
    );
  };

  const removeRoundRow = (gameId: string, roundId: string) => {
    setReviewedGames((prev) =>
      prev.map((g) =>
        g.tempId !== gameId
          ? g
          : { ...g, rounds: g.rounds.filter((r) => r.id !== roundId) }
      )
    );
  };

  const toggleGameStatus = (gameId: string) => {
    setReviewedGames((prev) =>
      prev.map((g) =>
        g.tempId !== gameId
          ? g
          : { ...g, status: g.status === 'completed' ? 'active' : 'completed' }
      )
    );
  };

  const removeReviewedGame = (gameId: string) => {
    setReviewedGames((prev) => prev.filter((g) => g.tempId !== gameId));
  };

  const handleConfirmPhotoImport = async () => {
    const validGames = reviewedGames.filter((g) => g.rounds.length > 0);
    if (validGames.length === 0) return;
    setIsImporting(true);
    try {
      await onImportGames(validGames, true);
      resetPhotoFlow();
      onOpenChange(false);
    } finally {
      setIsImporting(false);
    }
  };

  const handleSaveManualImport = async () => {
    setIsSavingManual(true);
    try {
      const p1Wins = Math.max(0, Math.floor(Number(legacyP1) || 0));
      const p2Wins = Math.max(0, Math.floor(Number(legacyP2) || 0));
      await onSaveLegacyWins(p1Wins, p2Wins);

      const curP1 = Number(ongoingP1);
      const curP2 = Number(ongoingP2);
      const hasOngoing =
        (ongoingP1.trim() !== '' || ongoingP2.trim() !== '') && !isNaN(curP1) && !isNaN(curP2);

      if (hasOngoing) {
        await onImportGames(
          [
            {
              tempId: generateRoundId(),
              label: 'Continued Paper Game',
              status: 'active',
              rounds: [
                {
                  id: generateRoundId(),
                  p1: curP1 || 0,
                  p2: curP2 || 0,
                  note: 'Imported starting balance from paper sheet',
                },
              ],
            },
          ],
          false
        );
      }

      setOngoingP1('');
      setOngoingP2('');
      onOpenChange(false);
    } finally {
      setIsSavingManual(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setLegacyP1(String(currentLegacyP1Wins));
          setLegacyP2(String(currentLegacyP2Wins));
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-3xl bg-card border-primary/25 shadow-2xl">
        <DialogHeader>
          <DialogTitle className="font-headline text-2xl flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            Import Historical Rummy Scores
          </DialogTitle>
          <DialogDescription>
            Scan multi-page paper score pads with AI or enter your all-time wins &amp; current game tally manually.
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="scan" className="pt-2">
          <TabsList className="grid w-full grid-cols-2 rounded-full">
            <TabsTrigger value="scan" className="rounded-full">
              <Camera className="h-4 w-4 mr-2" />
              Scan Score Sheets (Multi-Page)
            </TabsTrigger>
            <TabsTrigger value="manual" className="rounded-full">
              <History className="h-4 w-4 mr-2" />
              Quick Tally / Continue Game
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: MULTI-PAGE AI PHOTO SCANNER */}
          <TabsContent value="scan" className="space-y-5 pt-4">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleFilesSelected}
            />

            {reviewedGames.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl border-2 border-dashed border-border/80 bg-background/40 p-6 text-center space-y-3">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <Upload className="h-6 w-6" />
                  </div>
                  <div>
                    <p className="font-semibold text-sm">
                      Upload 1 to 10 photos of your Rummy score sheets in order
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Games that continue from Page 1 onto Page 2+ are automatically stitched together!
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button
                      type="button"
                      className="schmoopie-cta rounded-full"
                      onClick={() => setIsCameraOpen(true)}
                      disabled={isScanning || pages.length >= 10}
                    >
                      <Camera className="h-4 w-4 mr-1.5" />
                      {pages.length === 0 ? 'Snap Score Sheet' : 'Snap Next Page'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="rounded-full"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isScanning || pages.length >= 10}
                    >
                      <Plus className="h-4 w-4 mr-1.5" />
                      {pages.length === 0 ? 'Upload Photos' : 'Add from Library'}
                    </Button>
                  </div>
                </div>

                {pages.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Page Order ({pages.length} {pages.length === 1 ? 'page' : 'pages'})
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs text-muted-foreground"
                        onClick={resetPhotoFlow}
                      >
                        Clear All
                      </Button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {pages.map((page, index) => (
                        <div
                          key={page.id}
                          className="relative rounded-xl border border-border/80 bg-background/60 p-2 space-y-2"
                        >
                          <div className="relative aspect-[3/4] w-full overflow-hidden rounded-lg bg-muted">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={page.dataUri}
                              alt={`Score sheet page ${index + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute top-1.5 left-1.5 rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-bold text-white">
                              Page {index + 1}
                            </span>
                            <button
                              type="button"
                              onClick={() => removePage(page.id)}
                              className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground shadow"
                              title="Remove page"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              disabled={index === 0}
                              onClick={() => movePage(index, -1)}
                              title="Move earlier"
                            >
                              <ArrowLeft className="h-3.5 w-3.5" />
                            </Button>
                            <span className="text-[10px] text-muted-foreground truncate">
                              {page.name}
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6"
                              disabled={index === pages.length - 1}
                              onClick={() => movePage(index, 1)}
                              title="Move later"
                            >
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end pt-2">
                      <Button
                        type="button"
                        className="schmoopie-cta rounded-full px-6"
                        onClick={handleScanPages}
                        disabled={isScanning}
                      >
                        {isScanning ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin mr-2" />
                            Reading {pages.length} {pages.length === 1 ? 'Page' : 'Pages'} with AI...
                          </>
                        ) : (
                          <>
                            <Sparkles className="h-4 w-4 mr-2" />
                            Scan {pages.length} {pages.length === 1 ? 'Page' : 'Pages'} with AI
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* REVIEW & EDIT EXTRACTED GAMES */
              <div className="space-y-4">
                <div className="rounded-xl border border-primary/30 bg-primary/10 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">AI Extraction Ready for Review</p>
                      {detectedFormat && (
                        <Badge variant="secondary" className="rounded-full text-[10px] capitalize">
                          {detectedFormat.replace('-', ' ')}
                        </Badge>
                      )}
                    </div>
                    {scanSummary && (
                      <p className="text-xs text-muted-foreground">{scanSummary}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      Columns mapped: <span className="font-semibold text-foreground">{player1Name}</span> (sheet: {detectedP1}) vs{' '}
                      <span className="font-semibold text-foreground">{player2Name}</span> (sheet: {detectedP2})
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full text-xs"
                      onClick={handleSwapColumns}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 mr-1.5" />
                      Swap Columns
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="rounded-full text-xs"
                      onClick={() => setReviewedGames([])}
                    >
                      Re-scan
                    </Button>
                  </div>
                </div>

                <div className="space-y-4">
                  {reviewedGames.map((game) => {
                    const { p1Total, p2Total } = computeRummyTotals(game.rounds);
                    const autoWinner = determineRummyWinner(p1Total, p2Total, targetScore);
                    return (
                      <div
                        key={game.tempId}
                        className="rounded-xl border border-border/80 bg-background/50 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-headline font-bold text-base">{game.label}</span>
                            <Badge variant="outline" className="rounded-full tabular-nums text-xs">
                              {player1Name}: {p1Total} · {player2Name}: {p2Total}
                            </Badge>
                            {autoWinner && autoWinner !== 'tie' && (
                              <Badge className="schmoopie-loved-badge">
                                <Trophy className="h-3 w-3" />
                                {autoWinner === 'p1' ? player1Name : player2Name} wins
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant={game.status === 'active' ? 'default' : 'outline'}
                              size="sm"
                              className="h-7 rounded-full text-xs"
                              onClick={() => toggleGameStatus(game.tempId)}
                            >
                              {game.status === 'active' ? 'Active (Continue Playing)' : 'Completed Game'}
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive/70 hover:text-destructive"
                              onClick={() => removeReviewedGame(game.tempId)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="border-b border-border/60 text-muted-foreground">
                                <th className="py-1.5 text-left w-14">Hand</th>
                                <th className="py-1.5 text-left">{player1Name}</th>
                                <th className="py-1.5 text-left">{player2Name}</th>
                                <th className="py-1.5 w-8"></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border/40">
                              {game.rounds.map((r, rIdx) => (
                                <tr key={r.id}>
                                  <td className="py-1.5 text-muted-foreground font-mono">#{rIdx + 1}</td>
                                  <td className="py-1.5 pr-2">
                                    <Input
                                      type="number"
                                      value={r.p1}
                                      onChange={(e) => updateRoundCell(game.tempId, r.id, 'p1', e.target.value)}
                                      className="h-8 w-24 tabular-nums"
                                    />
                                  </td>
                                  <td className="py-1.5 pr-2">
                                    <Input
                                      type="number"
                                      value={r.p2}
                                      onChange={(e) => updateRoundCell(game.tempId, r.id, 'p2', e.target.value)}
                                      className="h-8 w-24 tabular-nums"
                                    />
                                  </td>
                                  <td className="py-1.5 text-right">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                      onClick={() => removeRoundRow(game.tempId, r.id)}
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-7 rounded-full text-xs"
                          onClick={() => addRoundRow(game.tempId)}
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          Add Hand Row
                        </Button>
                      </div>
                    );
                  })}
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => setReviewedGames([])}
                    disabled={isImporting}
                  >
                    Back
                  </Button>
                  <Button
                    type="button"
                    className="schmoopie-cta rounded-full px-6"
                    onClick={handleConfirmPhotoImport}
                    disabled={isImporting || reviewedGames.length === 0}
                  >
                    {isImporting ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Check className="h-4 w-4 mr-2" />
                    )}
                    Import {reviewedGames.length} {reviewedGames.length === 1 ? 'Game' : 'Games'}
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 2: QUICK MANUAL TALLY / CONTINUE PAPER GAME */}
          <TabsContent value="manual" className="space-y-5 pt-4">
            <div className="rounded-2xl border border-border/80 bg-background/40 p-4 space-y-4">
              <div>
                <h4 className="font-headline font-semibold text-base">
                  Prior Games Won (Historical Tallies)
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Already have a running series count from paper sheets? Enter prior wins here—they add onto games won in Schmoopie.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="legacy-p1">{player1Name}&apos;s Prior Wins</Label>
                  <Input
                    id="legacy-p1"
                    type="number"
                    min={0}
                    value={legacyP1}
                    onChange={(e) => setLegacyP1(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="legacy-p2">{player2Name}&apos;s Prior Wins</Label>
                  <Input
                    id="legacy-p2"
                    type="number"
                    min={0}
                    value={legacyP2}
                    onChange={(e) => setLegacyP2(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-border/80 bg-background/40 p-4 space-y-4">
              <div>
                <h4 className="font-headline font-semibold text-base">
                  Continue an In-Progress Paper Game (Optional)
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Enter your current paper totals (e.g., 315 to 280) to pick up right where you left off in Live Play!
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ongoing-p1">{player1Name}&apos;s Current Score</Label>
                  <Input
                    id="ongoing-p1"
                    type="number"
                    placeholder="e.g., 315"
                    value={ongoingP1}
                    onChange={(e) => setOngoingP1(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ongoing-p2">{player2Name}&apos;s Current Score</Label>
                  <Input
                    id="ongoing-p2"
                    type="number"
                    placeholder="e.g., 280"
                    value={ongoingP2}
                    onChange={(e) => setOngoingP2(e.target.value)}
                    className="tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-full"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="schmoopie-cta rounded-full px-6"
                onClick={handleSaveManualImport}
                disabled={isSavingManual}
              >
                {isSavingManual ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                ) : (
                  <Check className="h-4 w-4 mr-2" />
                )}
                Save Historical Scores
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={(file) => appendScoreSheetFiles([file])}
        title="Snap Score Sheet Page"
        description="Hold steady above the paper score sheet for clearest AI reading."
      />
    </Dialog>
  );
}
