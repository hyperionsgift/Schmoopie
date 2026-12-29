'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useUser } from '@/context/user-context';
import { useToast } from '@/hooks/use-toast';
import { containsObjectionableContent } from '@/lib/content-moderation';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Ban,
  Check,
  Flag,
  Heart,
  HeartHandshake,
  Loader2,
  MapPin,
  MessageCircleHeart,
  RefreshCw,
  Save,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  UserX,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';

const TASTE_VIBE_OPTIONS = [
  'Wine Lover',
  'Craft Cocktails',
  'Foodie',
  'Coffee & Cafes',
  'Game Night',
  'Live Music',
  'Movie Buff',
  'Outdoors & Walks',
  'Travel & Weekends',
  'Cozy Nights In',
  'Art & Museums',
  'Brunch',
] as const;

const REPORT_REASONS = [
  'Harassment or inappropriate behavior',
  'Fake profile or spam',
  'Explicit or offensive content',
  'Safety concern',
  'Other',
] as const;

interface MatchCandidate {
  uid: string;
  displayName: string;
  bio: string;
  coarseArea: string;
  compatibilityScore: number;
  sharedReasons: string[];
  showcasePhotos: string[];
  favoriteSpots: string[];
  tasteTags: string[];
  sameArea: boolean;
}

interface DatingMatch {
  id: string;
  memberUids: string[];
  profiles: Record<
    string,
    { displayName: string; photoUrl?: string | null; coarseArea?: string | null }
  >;
  createdAt?: Timestamp;
}

interface MatchChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  createdAt?: Timestamp;
}

interface OptInPhotoOption {
  url: string;
  sourceLabel: string;
}

export default function FindMySchmoopiePage() {
  const router = useRouter();
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();

  const isPaired = Boolean(user?.partnerUid);

  // Hard mutual exclusivity: immediately redirect paired users away
  useEffect(() => {
    if (!isUserLoading && isPaired) {
      router.replace('/dashboard');
    }
  }, [isUserLoading, isPaired, router]);

  const [activeTab, setActiveTab] = useState<'discover' | 'matches' | 'profile'>('discover');

  // Date profile state
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [ageConfirmed18Plus, setAgeConfirmed18Plus] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [coarseCity, setCoarseCity] = useState('');
  const [coarseState, setCoarseState] = useState('');
  const [localAlertsEnabled, setLocalAlertsEnabled] = useState(true);
  const [includeProfilePhoto, setIncludeProfilePhoto] = useState(false);
  const [tasteTags, setTasteTags] = useState<string[]>([]);
  const [showcasePhotos, setShowcasePhotos] = useState<string[]>([]);
  const [favoriteSpots, setFavoriteSpots] = useState<string[]>([]);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // User's own media & spots for explicit per-item opt-in
  const [availablePhotos, setAvailablePhotos] = useState<OptInPhotoOption[]>([]);
  const [availableSpots, setAvailableSpots] = useState<string[]>([]);

  // Discovery queue
  const [candidates, setCandidates] = useState<MatchCandidate[]>([]);
  const [isLoadingCandidates, setIsLoadingCandidates] = useState(false);
  const [isResponding, setIsResponding] = useState(false);

  // Mutual matches & chat
  const [matches, setMatches] = useState<DatingMatch[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<MatchChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [isMatchActionBusy, setIsMatchActionBusy] = useState(false);

  // Block / Report modal
  const [reportTarget, setReportTarget] = useState<{ uid: string; name: string } | null>(null);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [isSubmittingReport, setIsSubmittingReport] = useState(false);

  const authedFetch = useCallback(async (url: string, init?: RequestInit) => {
    const current = auth.currentUser;
    if (!current) throw new Error('Not signed in');
    const token = await current.getIdToken();
    const res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(init?.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  }, []);

  // Subscribe to own dating_profiles/{uid}
  useEffect(() => {
    if (!user?.uid || isPaired) return;
    const unsub = onSnapshot(
      doc(db, 'dating_profiles', user.uid),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() as Record<string, any>;
          setEnabled(Boolean(d.enabled));
          setAgeConfirmed18Plus(Boolean(d.ageConfirmed18Plus));
          setDisplayName(String(d.displayName || user.name || '').trim());
          setBio(String(d.bio || ''));
          setCoarseCity(String(d.coarseCity || ''));
          setCoarseState(String(d.coarseState || ''));
          setLocalAlertsEnabled(d.localAlertsEnabled !== false);
          setIncludeProfilePhoto(Boolean(d.includeProfilePhoto));
          setTasteTags(Array.isArray(d.tasteTags) ? d.tasteTags : []);
          setShowcasePhotos(Array.isArray(d.showcasePhotos) ? d.showcasePhotos : []);
          setFavoriteSpots(Array.isArray(d.favoriteSpots) ? d.favoriteSpots : []);
        } else {
          setDisplayName((user.name || '').trim().split(/\s+/)[0] || '');
          setActiveTab('profile');
        }
        setProfileLoaded(true);
      },
      () => setProfileLoaded(true)
    );
    return () => unsub();
  }, [user?.uid, user?.name, isPaired]);

  // Load user's own photos & venues so they can explicitly opt items in (default strictly private!)
  useEffect(() => {
    if (!user?.uid || isPaired) return;
    let cancelled = false;

    const loadOwnedItems = async () => {
      try {
        const [postsSnap, checkinsSnap, restSnap] = await Promise.all([
          getDocs(query(collection(db, 'posts'), where('visibleTo', 'array-contains', user.uid))),
          getDocs(query(collection(db, 'checkins'), where('visibleTo', 'array-contains', user.uid))),
          getDocs(query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid))),
        ]);
        if (cancelled) return;

        const photos: OptInPhotoOption[] = [];
        const seenPhoto = new Set<string>();
        const pushPhoto = (url?: string | null, sourceLabel = 'Photo') => {
          if (!url || seenPhoto.has(url)) return;
          seenPhoto.add(url);
          photos.push({ url, sourceLabel });
        };

        for (const d of postsSnap.docs) {
          const data = d.data();
          if (data.authorUid !== user.uid) continue;
          const urls: string[] = Array.isArray(data.photoUrls) ? data.photoUrls : [];
          for (const u of urls) {
            pushPhoto(u, data.tag || 'Moment Post');
          }
        }
        for (const d of checkinsSnap.docs) {
          const data = d.data();
          if (data.authorUid !== user.uid) continue;
          if (data.photoUrl) pushPhoto(data.photoUrl, `Check-In: ${data.venueName}`);
        }

        const spotSet = new Set<string>();
        for (const d of restSnap.docs) {
          const name = String(d.data().venueName || '').trim();
          if (name) spotSet.add(name);
        }
        for (const d of checkinsSnap.docs) {
          const name = String(d.data().venueName || '').trim();
          if (name) spotSet.add(name);
        }

        setAvailablePhotos(photos.slice(0, 24));
        setAvailableSpots(Array.from(spotSet).sort());
      } catch {
        // ignore
      }
    };

    loadOwnedItems();
    return () => {
      cancelled = true;
    };
  }, [user?.uid, isPaired]);

  // Load mutual matches
  useEffect(() => {
    if (!user?.uid || isPaired) return;
    const unsub = onSnapshot(
      query(collection(db, 'dating_matches'), where('memberUids', 'array-contains', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as DatingMatch))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setMatches(list);
        if (list.length > 0 && !selectedMatchId) {
          setSelectedMatchId(list[0].id);
        }
      },
      () => {}
    );
    return () => unsub();
  }, [user?.uid, isPaired, selectedMatchId]);

  // Load chat messages for selected match
  useEffect(() => {
    if (!selectedMatchId || isPaired) {
      setChatMessages([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'dating_matches', selectedMatchId, 'messages'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as MatchChatMessage))
          .sort(
            (a, b) =>
              (a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER) -
              (b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER)
          );
        setChatMessages(list);
      },
      () => {}
    );
    return () => unsub();
  }, [selectedMatchId, isPaired]);

  const fetchCandidates = useCallback(async () => {
    if (!user?.uid || isPaired || !enabled || !ageConfirmed18Plus) {
      setCandidates([]);
      return;
    }
    setIsLoadingCandidates(true);
    try {
      const data = await authedFetch('/api/dating/matches?limit=15');
      setCandidates(Array.isArray(data.candidates) ? data.candidates : []);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not load matches', description: err?.message });
    } finally {
      setIsLoadingCandidates(false);
    }
  }, [user?.uid, isPaired, enabled, ageConfirmed18Plus, authedFetch, toast]);

  useEffect(() => {
    if (profileLoaded && enabled && ageConfirmed18Plus && !isPaired) {
      fetchCandidates();
    }
  }, [profileLoaded, enabled, ageConfirmed18Plus, isPaired, fetchCandidates]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || isPaired) return;
    if (enabled && !ageConfirmed18Plus) {
      toast({
        variant: 'destructive',
        title: '18+ Confirmation Required',
        description: 'Please confirm you are 18 or older to opt into Find My Schmoopie.',
      });
      return;
    }

    if (
      containsObjectionableContent(displayName) ||
      containsObjectionableContent(bio) ||
      containsObjectionableContent(coarseCity)
    ) {
      toast({
        variant: 'destructive',
        title: 'Content Not Allowed',
        description:
          'Your Find My Schmoopie profile contains language that violates our zero-tolerance Community Guidelines. Please edit and try again.',
      });
      return;
    }

    setIsSavingProfile(true);
    try {
      await setDoc(
        doc(db, 'dating_profiles', user.uid),
        {
          uid: user.uid,
          enabled,
          ageConfirmed18Plus,
          displayName: displayName.trim() || (user.name || 'Member').split(/\s+/)[0],
          bio: bio.trim().slice(0, 320),
          coarseCity: coarseCity.trim(),
          coarseState: coarseState.trim(),
          localAlertsEnabled,
          includeProfilePhoto,
          tasteTags,
          showcasePhotos: showcasePhotos.slice(0, 6),
          favoriteSpots: favoriteSpots.slice(0, 8),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast({
        title: enabled ? 'Find My Schmoopie Active!' : 'Date Mode Paused',
        description: enabled
          ? 'Only the photos, vibes, and coarse city you opted into are visible to other opted-in solo members.'
          : 'Your dating profile is hidden and paused.',
      });

      if (enabled) {
        setActiveTab('discover');
        setTimeout(() => fetchCandidates(), 300);
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Save Failed', description: err?.message });
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleRespond = async (candidate: MatchCandidate, action: 'interested' | 'pass') => {
    setIsResponding(true);
    try {
      const data = await authedFetch('/api/dating/respond', {
        method: 'POST',
        body: JSON.stringify({ targetUid: candidate.uid, action }),
      });
      setCandidates((prev) => prev.filter((c) => c.uid !== candidate.uid));
      if (data.matched) {
        toast({
          title: "It's a Mutual Match!",
          description: `You and ${candidate.displayName} are both interested! Say hi in Matches & Chat.`,
        });
        setActiveTab('matches');
        if (data.matchId) setSelectedMatchId(data.matchId);
      } else if (action === 'interested') {
        toast({
          title: 'Interest Sent Privately',
          description: `${candidate.displayName} will only know if they're interested too.`,
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action Failed', description: err?.message });
    } finally {
      setIsResponding(false);
    }
  };

  const handleSendMatchChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatDraft.trim();
    if (!text || !selectedMatchId || !user?.uid) return;
    if (containsObjectionableContent(text)) {
      toast({
        variant: 'destructive',
        title: 'Message Blocked',
        description:
          'This message contains language that violates our zero-tolerance Community Guidelines.',
      });
      return;
    }
    setIsSendingChat(true);
    try {
      await addDoc(collection(db, 'dating_matches', selectedMatchId, 'messages'), {
        senderUid: user.uid,
        senderName: displayName || user.name || 'Member',
        text,
        createdAt: serverTimestamp(),
      });
      setChatDraft('');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not send message', description: err?.message });
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleMatchAction = async (matchId: string, action: 'unmatch' | 'go_exclusive') => {
    setIsMatchActionBusy(true);
    try {
      const data = await authedFetch('/api/dating/respond', {
        method: 'POST',
        body: JSON.stringify({ matchId, action }),
      });
      if (action === 'unmatch') {
        toast({ title: 'Unmatched', description: 'Match and conversation removed.' });
        if (selectedMatchId === matchId) setSelectedMatchId(null);
      } else {
        toast({
          title: 'Exclusive Invite Sent!',
          description:
            data.message ||
            'When they accept in Account Settings, Date Mode turns off automatically for both of you.',
        });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action Failed', description: err?.message });
    } finally {
      setIsMatchActionBusy(false);
    }
  };

  const handleSubmitBlockReport = async () => {
    if (!reportTarget) return;
    setIsSubmittingReport(true);
    try {
      await authedFetch('/api/dating/report', {
        method: 'POST',
        body: JSON.stringify({
          targetUid: reportTarget.uid,
          reason: reportReason,
          details: reportDetails,
          includeReport: true,
        }),
      });
      setCandidates((prev) => prev.filter((c) => c.uid !== reportTarget.uid));
      toast({
        title: `${reportTarget.name} Blocked & Reported`,
        description: 'They can no longer see you or contact you, and our safety team has been notified.',
      });
      setReportTarget(null);
      setReportDetails('');
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Report Failed', description: err?.message });
    } finally {
      setIsSubmittingReport(false);
    }
  };

  if (isUserLoading || isPaired) {
    return (
      <div className="flex flex-1 items-center justify-center py-20">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  const currentCandidate = candidates[0] || null;
  const activeMatch = matches.find((m) => m.id === selectedMatchId) || null;
  const activeMatchOtherUid = activeMatch?.memberUids.find((u) => u !== user?.uid) || null;
  const activeMatchOther =
    activeMatch && activeMatchOtherUid ? activeMatch.profiles?.[activeMatchOtherUid] : null;

  return (
    <main className="flex-1 p-4 md:p-8 max-w-5xl w-full mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl sm:text-4xl font-bold tracking-tight flex items-center gap-2.5">
            <Sparkles className="h-7 w-7 text-primary" />
            Find My Schmoopie
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Opt-in, taste-first local matching for solo members. Completely hidden &amp; auto-disabled the moment you pair up.
          </p>
        </div>

        <Badge
          variant={enabled ? 'default' : 'secondary'}
          className="rounded-full px-3.5 py-1 text-xs self-start sm:self-center gap-1.5"
        >
          <ShieldCheck className="h-3.5 w-3.5" />
          {enabled ? 'Date Mode Active' : 'Date Mode Off (Private)'}
        </Badge>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['discover', 'Discover'],
            ['matches', `Matches (${matches.length})`],
            ['profile', 'Date Profile & Privacy'],
          ] as const
        ).map(([tabKey, label]) => (
          <button
            key={tabKey}
            type="button"
            onClick={() => setActiveTab(tabKey)}
            className={cn(
              'rounded-full border px-4 py-1.5 text-xs font-semibold transition',
              activeTab === tabKey
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border/70 text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* DISCOVER TAB */}
      {activeTab === 'discover' && (
        <div className="space-y-4">
          {!enabled || !ageConfirmed18Plus ? (
            <Card className="schmoopie-glass rounded-3xl border-primary/25">
              <CardContent className="py-12 px-6 text-center space-y-4 max-w-lg mx-auto">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <ShieldCheck className="h-7 w-7" />
                </div>
                <h2 className="font-headline text-2xl font-bold">Safety-First Opt-In Required</h2>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Your journal, photos, and check-ins are <strong>100% private by default</strong>. Turn on Find My Schmoopie and hand-pick only the specific photos, vibes, and coarse city you want to share. We never share your exact live GPS location.
                </p>
                <Button
                  className="schmoopie-cta rounded-full px-6"
                  onClick={() => setActiveTab('profile')}
                >
                  <Sparkles className="h-4 w-4 mr-1.5" />
                  Set Up Date Profile
                </Button>
              </CardContent>
            </Card>
          ) : isLoadingCandidates ? (
            <div className="flex justify-center py-20">
              <Loader2 className="h-10 w-10 animate-spin text-primary" />
            </div>
          ) : !currentCandidate ? (
            <Card className="schmoopie-glass rounded-3xl border-dashed">
              <CardContent className="py-14 text-center space-y-4 max-w-md mx-auto">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <HeartHandshake className="h-7 w-7" />
                </div>
                <h3 className="font-headline text-xl font-bold">You&apos;re all caught up!</h3>
                <p className="text-sm text-muted-foreground">
                  No more opted-in profiles right now. Keep checking in at favorite spots &amp; refining your Taste DNA—new local matches will appear here automatically.
                </p>
                <Button
                  variant="outline"
                  className="rounded-full"
                  onClick={fetchCandidates}
                >
                  <RefreshCw className="h-4 w-4 mr-1.5" />
                  Refresh Matches
                </Button>
              </CardContent>
            </Card>
          ) : (
            <Card className="schmoopie-glass rounded-3xl overflow-hidden max-w-xl mx-auto">
              {/* Showcase Photo */}
              {currentCandidate.showcasePhotos.length > 0 ? (
                <div className="relative aspect-[4/3] w-full bg-muted overflow-hidden">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={currentCandidate.showcasePhotos[0]}
                    alt={currentCandidate.displayName}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20" />
                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                    <Badge className="rounded-full bg-primary text-primary-foreground font-bold shadow">
                      {currentCandidate.compatibilityScore}% Taste Match
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="rounded-full h-8 text-xs bg-black/55 text-white hover:bg-black/75 border-0"
                      onClick={() =>
                        setReportTarget({
                          uid: currentCandidate.uid,
                          name: currentCandidate.displayName,
                        })
                      }
                    >
                      <Flag className="h-3.5 w-3.5 mr-1" />
                      Safety
                    </Button>
                  </div>
                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <h2 className="font-headline text-3xl font-bold">{currentCandidate.displayName}</h2>
                    {currentCandidate.coarseArea && (
                      <p className="text-xs text-white/85 flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3.5 w-3.5" />
                        {currentCandidate.coarseArea}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <CardHeader className="pb-2 flex flex-row items-start justify-between gap-3">
                  <div>
                    <Badge className="rounded-full bg-primary/15 text-primary border-primary/25 mb-2">
                      {currentCandidate.compatibilityScore}% Taste Match
                    </Badge>
                    <CardTitle className="font-headline text-2xl">
                      {currentCandidate.displayName}
                    </CardTitle>
                    {currentCandidate.coarseArea && (
                      <CardDescription className="flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3.5 w-3.5 text-primary" />
                        {currentCandidate.coarseArea}
                      </CardDescription>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="rounded-full text-xs text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      setReportTarget({
                        uid: currentCandidate.uid,
                        name: currentCandidate.displayName,
                      })
                    }
                  >
                    <Flag className="h-3.5 w-3.5 mr-1" />
                    Block / Report
                  </Button>
                </CardHeader>
              )}

              <CardContent className="p-5 space-y-4">
                {currentCandidate.sharedReasons.length > 0 && (
                  <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3 space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                      Why Schmoopie Matched You
                    </p>
                    <ul className="text-xs text-foreground/90 space-y-0.5">
                      {currentCandidate.sharedReasons.map((r, i) => (
                        <li key={i}>• {r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {currentCandidate.bio && (
                  <p className="text-sm text-foreground/90 leading-relaxed whitespace-pre-wrap">
                    {currentCandidate.bio}
                  </p>
                )}

                {currentCandidate.tasteTags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {currentCandidate.tasteTags.map((t) => (
                      <Badge key={t} variant="secondary" className="rounded-full text-xs">
                        {t}
                      </Badge>
                    ))}
                  </div>
                )}

                {currentCandidate.favoriteSpots.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      Opted-In Favorite Spots
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {currentCandidate.favoriteSpots.map((spot) => (
                        <Badge
                          key={spot}
                          variant="outline"
                          className="rounded-full text-xs gap-1"
                        >
                          <MapPin className="h-3 w-3 text-primary" />
                          {spot}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {currentCandidate.showcasePhotos.length > 1 && (
                  <div className="grid grid-cols-3 gap-2">
                    {currentCandidate.showcasePhotos.slice(1, 4).map((u, idx) => (
                      <div key={idx} className="aspect-square rounded-xl overflow-hidden border border-border/60">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={u} alt="Showcase" className="h-full w-full object-cover" />
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <Button
                    type="button"
                    size="lg"
                    variant="outline"
                    className="rounded-full font-semibold"
                    disabled={isResponding}
                    onClick={() => handleRespond(currentCandidate, 'pass')}
                  >
                    <ThumbsDown className="h-4 w-4 mr-2" />
                    Not Interested
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    className="schmoopie-cta rounded-full font-semibold"
                    disabled={isResponding}
                    onClick={() => handleRespond(currentCandidate, 'interested')}
                  >
                    {isResponding ? (
                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    ) : (
                      <Heart className="h-4 w-4 mr-2" />
                    )}
                    Interested
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* MATCHES & SAFE CHAT TAB */}
      {activeTab === 'matches' && (
        <div className="grid gap-5 md:grid-cols-[260px_1fr] items-start">
          <Card className="schmoopie-glass rounded-3xl">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-headline">Mutual Matches</CardTitle>
              <CardDescription className="text-xs">
                Chat safely before deciding whether to pair exclusively.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {matches.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No mutual matches yet. Check the Discover tab!
                </p>
              ) : (
                matches.map((m) => {
                  const otherUid = m.memberUids.find((u) => u !== user?.uid);
                  const other = otherUid ? m.profiles?.[otherUid] : null;
                  const isSelected = m.id === selectedMatchId;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatchId(m.id)}
                      className={cn(
                        'w-full flex items-center gap-3 rounded-2xl p-2.5 text-left transition border',
                        isSelected
                          ? 'border-primary bg-primary/10'
                          : 'border-transparent hover:bg-muted/40'
                      )}
                    >
                      <Avatar className="h-10 w-10 shrink-0">
                        <AvatarImage src={other?.photoUrl ?? undefined} />
                        <AvatarFallback>
                          {(other?.displayName || '?').charAt(0).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">
                          {other?.displayName || 'Match'}
                        </p>
                        {other?.coarseArea && (
                          <p className="text-[11px] text-muted-foreground truncate">
                            {other.coarseArea}
                          </p>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card className="schmoopie-glass rounded-3xl min-h-[420px] flex flex-col">
            {!activeMatch || !activeMatchOther || !activeMatchOtherUid ? (
              <CardContent className="flex-1 flex flex-col items-center justify-center py-16 text-center space-y-2">
                <MessageCircleHeart className="h-10 w-10 text-primary/60" />
                <p className="text-sm font-semibold">Select a match to chat</p>
                <p className="text-xs text-muted-foreground max-w-xs">
                  Mutual matches stay completely separate from your private journal until you choose to go exclusive.
                </p>
              </CardContent>
            ) : (
              <>
                <CardHeader className="border-b border-border/60 pb-3 flex flex-row flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={activeMatchOther.photoUrl ?? undefined} />
                      <AvatarFallback>
                        {activeMatchOther.displayName.charAt(0).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <CardTitle className="text-base truncate">
                        {activeMatchOther.displayName}
                      </CardTitle>
                      {activeMatchOther.coarseArea && (
                        <CardDescription className="text-xs">
                          {activeMatchOther.coarseArea}
                        </CardDescription>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      size="sm"
                      className="schmoopie-cta rounded-full h-8 text-xs"
                      disabled={isMatchActionBusy}
                      onClick={() => handleMatchAction(activeMatch.id, 'go_exclusive')}
                    >
                      <Heart className="h-3.5 w-3.5 mr-1" />
                      Go Exclusive
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-full h-8 text-xs"
                      disabled={isMatchActionBusy}
                      onClick={() => handleMatchAction(activeMatch.id, 'unmatch')}
                    >
                      <UserX className="h-3.5 w-3.5 mr-1" />
                      Unmatch
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="rounded-full h-8 text-xs text-destructive hover:bg-destructive/10"
                      onClick={() =>
                        setReportTarget({
                          uid: activeMatchOtherUid,
                          name: activeMatchOther.displayName,
                        })
                      }
                    >
                      <Ban className="h-3.5 w-3.5 mr-1" />
                      Block
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="flex-1 flex flex-col justify-between p-4 gap-4">
                  <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
                    {chatMessages.length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-10">
                        Say hello! Mention a spot or vibe you both love.
                      </p>
                    ) : (
                      chatMessages.map((msg) => {
                        const mine = msg.senderUid === user?.uid;
                        return (
                          <div
                            key={msg.id}
                            className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}
                          >
                            <div
                              className={cn(
                                'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm',
                                mine
                                  ? 'bg-primary text-primary-foreground rounded-br-sm'
                                  : 'bg-muted/70 text-foreground rounded-bl-sm'
                              )}
                            >
                              {msg.text}
                            </div>
                            {msg.createdAt?.toDate && (
                              <span className="text-[10px] text-muted-foreground mt-0.5 px-1">
                                {formatDistanceToNow(msg.createdAt.toDate(), { addSuffix: true })}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  <form onSubmit={handleSendMatchChat} className="flex items-center gap-2 pt-2 border-t border-border/60">
                    <Input
                      value={chatDraft}
                      onChange={(e) => setChatDraft(e.target.value)}
                      placeholder={`Message ${activeMatchOther.displayName}...`}
                      className="rounded-full text-sm bg-background/60"
                      disabled={isSendingChat}
                    />
                    <Button
                      type="submit"
                      size="icon"
                      className="schmoopie-cta rounded-full shrink-0"
                      disabled={isSendingChat || !chatDraft.trim()}
                    >
                      {isSendingChat ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </form>
                </CardContent>
              </>
            )}
          </Card>
        </div>
      )}

      {/* DATE PROFILE & PRIVACY TAB */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="space-y-6">
          <Card className="schmoopie-glass rounded-3xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-headline text-xl">
                <ShieldCheck className="h-5 w-5 text-primary" />
                Opt-In &amp; Safety Controls
              </CardTitle>
              <CardDescription>
                Nothing in your Schmoopie journal is ever shared unless you explicitly check it below.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-start gap-3 rounded-2xl border border-border/70 bg-background/40 p-3.5">
                <Checkbox
                  id="age-18-confirm"
                  checked={ageConfirmed18Plus}
                  onCheckedChange={(v) => setAgeConfirmed18Plus(Boolean(v))}
                  className="mt-0.5"
                />
                <Label htmlFor="age-18-confirm" className="text-xs leading-relaxed cursor-pointer">
                  I confirm I am at least <strong>18 years old</strong> and agree to Schmoopie&apos;s{' '}
                  <Link href="/terms" className="text-primary underline">
                    Terms of Service &amp; EULA
                  </Link>
                  , including our zero-tolerance policy for objectionable content or abusive behavior.
                </Label>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-4">
                <div>
                  <p className="text-sm font-semibold">Enable Find My Schmoopie (Date Mode)</p>
                  <p className="text-xs text-muted-foreground">
                    Let other opted-in solo members discover your selected Taste DNA &amp; showcase photos. Automatically turns off if you pair with a partner.
                  </p>
                </div>
                <Switch checked={enabled} onCheckedChange={setEnabled} />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="date-name">First Name / Display Name</Label>
                  <Input
                    id="date-name"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="First name only recommended"
                    className="rounded-xl"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="date-city">City (Coarse Area)</Label>
                    <Input
                      id="date-city"
                      value={coarseCity}
                      onChange={(e) => setCoarseCity(e.target.value)}
                      placeholder="Milwaukee"
                      className="rounded-xl"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="date-state">State / Region</Label>
                    <Input
                      id="date-state"
                      value={coarseState}
                      onChange={(e) => setCoarseState(e.target.value)}
                      placeholder="WI"
                      className="rounded-xl"
                    />
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                <ShieldAlert className="h-3.5 w-3.5 text-primary shrink-0" />
                For your safety, Schmoopie only matches by coarse city/region—never exact GPS coordinates or live real-time venue stalking.
              </p>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-background/40 p-3.5">
                <div>
                  <p className="text-xs font-semibold">Show Local Match Cards in Home Feed</p>
                  <p className="text-[11px] text-muted-foreground">
                    Occasionally show a single Interested / Not Interested suggestion card in your solo feed.
                  </p>
                </div>
                <Switch
                  checked={localAlertsEnabled}
                  onCheckedChange={setLocalAlertsEnabled}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="date-bio">Short Bio</Label>
                <Textarea
                  id="date-bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Looking for someone who loves trying new tapas spots, Pinot Noir, and competitive Gin Rummy..."
                  className="min-h-[84px] rounded-2xl text-sm"
                  maxLength={320}
                />
              </div>

              <div className="space-y-2">
                <Label>Your Taste Vibes (pick as many as fit)</Label>
                <div className="flex flex-wrap gap-1.5">
                  {TASTE_VIBE_OPTIONS.map((tag) => {
                    const selected = tasteTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() =>
                          setTasteTags((prev) =>
                            prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
                          )
                        }
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition inline-flex items-center gap-1',
                          selected
                            ? 'border-primary bg-primary/15 text-primary'
                            : 'border-border/70 text-muted-foreground hover:border-primary/40'
                        )}
                      >
                        {selected && <Check className="h-3 w-3" />}
                        {tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Per-Item Opt-In Media & Favorite Spots */}
          <Card className="schmoopie-glass rounded-3xl">
            <CardHeader>
              <CardTitle className="font-headline text-xl">
                Hand-Pick What Appears on Your Card
              </CardTitle>
              <CardDescription>
                Default is strictly private. Select up to 6 photos and up to 8 favorite spots you want potential matches to see.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {user?.profilePictureUrl && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-background/40 p-3">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={user.profilePictureUrl} />
                      <AvatarFallback>?</AvatarFallback>
                    </Avatar>
                    <div>
                      <p className="text-xs font-semibold">Include my Profile Photo</p>
                      <p className="text-[11px] text-muted-foreground">
                        Uses your main account avatar as a showcase photo.
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={includeProfilePhoto}
                    onCheckedChange={setIncludeProfilePhoto}
                  />
                </div>
              )}

              {availablePhotos.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs">
                    Your Uploaded Photos ({showcasePhotos.length}/6 opted in)
                  </Label>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
                    {availablePhotos.map((item) => {
                      const picked = showcasePhotos.includes(item.url);
                      return (
                        <button
                          key={item.url}
                          type="button"
                          onClick={() => {
                            setShowcasePhotos((prev) => {
                              if (prev.includes(item.url)) {
                                return prev.filter((u) => u !== item.url);
                              }
                              if (prev.length >= 6) return prev;
                              return [...prev, item.url];
                            });
                          }}
                          className={cn(
                            'relative aspect-square rounded-2xl overflow-hidden border-2 transition group',
                            picked
                              ? 'border-primary ring-2 ring-primary/30'
                              : 'border-border/60 opacity-75 hover:opacity-100'
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.url}
                            alt={item.sourceLabel}
                            className="h-full w-full object-cover"
                          />
                          <div
                            className={cn(
                              'absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-full shadow',
                              picked
                                ? 'bg-primary text-primary-foreground'
                                : 'bg-black/60 text-white'
                            )}
                          >
                            {picked ? <Check className="h-3.5 w-3.5" /> : '+'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {availableSpots.length > 0 && (
                <div className="space-y-2">
                  <Label className="text-xs">
                    Opt-In Favorite Spots ({favoriteSpots.length}/8 selected)
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {availableSpots.map((spot) => {
                      const picked = favoriteSpots.includes(spot);
                      return (
                        <button
                          key={spot}
                          type="button"
                          onClick={() => {
                            setFavoriteSpots((prev) => {
                              if (prev.includes(spot)) return prev.filter((s) => s !== spot);
                              if (prev.length >= 8) return prev;
                              return [...prev, spot];
                            });
                          }}
                          className={cn(
                            'rounded-full border px-3 py-1 text-xs font-medium transition inline-flex items-center gap-1',
                            picked
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border/70 text-muted-foreground hover:border-primary/40'
                          )}
                        >
                          {picked && <Check className="h-3 w-3" />}
                          {spot}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <Button
                  type="submit"
                  className="schmoopie-cta rounded-full px-6"
                  disabled={isSavingProfile}
                >
                  {isSavingProfile ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Date Profile &amp; Privacy
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}

      {/* Block / Report Safety Dialog */}
      <Dialog
        open={Boolean(reportTarget)}
        onOpenChange={(open) => {
          if (!open) setReportTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <ShieldAlert className="h-5 w-5" />
              Block &amp; Report {reportTarget?.name}
            </DialogTitle>
            <DialogDescription>
              Blocking immediately hides you from each other and deletes any active match chat. Your safety report goes directly to Schmoopie Admin.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Reason</Label>
              <Select value={reportReason} onValueChange={setReportReason}>
                <SelectTrigger className="rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPORT_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Optional Details</Label>
              <Textarea
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Share anything that will help our safety review..."
                className="rounded-xl min-h-[80px] text-sm"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReportTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleSubmitBlockReport}
              disabled={isSubmittingReport}
            >
              {isSubmittingReport && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Block &amp; Report
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </main>
  );
}
