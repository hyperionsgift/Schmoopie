'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useUser, type User } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNow,
  startOfDay,
} from 'date-fns';
import {
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Camera,
  FolderHeart,
  Gamepad2,
  GlassWater,
  Heart,
  History,
  ImagePlus,
  Link2,
  Loader2,
  MapPin,
  MapPinCheckInside,
  MessageSquare,
  Send,
  Sparkles,
  Star,
  ThumbsDown,
  Trash2,
  Trophy,
  Utensils,
  Wine,
  X,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { Switch } from '@/components/ui/switch';
import { DeskPhotoFrame, type DeskFramePhoto } from '@/components/dashboard/desk-photo-frame';
import { TasteDnaCard, type TasteDnaSummary } from '@/components/dashboard/taste-dna-card';
import { CheckInDialog } from '@/components/checkins/check-in-dialog';
import { EventEditorDialog } from '@/components/calendar/event-editor-dialog';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';
import { GifPickerDialog, type SelectedGif } from '@/components/shared/gif-picker-dialog';
import { SharedLinkCard, type SharedLinkData } from '@/components/dashboard/shared-link-card';
import { EVENT_CATEGORY_META, type CoupleEvent } from '@/lib/calendar-sync';
import { trackEvent } from '@/lib/analytics';
import { sendPartnerPushNotification } from '@/lib/notifications';
import { consumeNativeSharedPhotos } from '@/lib/mobile-app';
import { cn } from '@/lib/utils';

const POST_TAGS = [
  'Date Night',
  'Travel',
  'Foodie',
  'Home',
  'Game Night',
  'Milestone',
  'Funny',
  'Throwback',
] as const;

const FEED_REACTIONS = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '🔥', label: 'Fire' },
  { emoji: '🥂', label: 'Cheers' },
  { emoji: '🥹', label: 'Aww' },
];

interface FeedPost {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhotoUrl?: string | null;
  caption: string;
  photoUrls: string[];
  gifUrl?: string | null;
  sharedLink?: SharedLinkData | null;
  tag?: string | null;
  location?: string | null;
  albumId?: string | null;
  albumTitle?: string | null;
  reactions?: Record<string, string>;
  commentCount?: number;
  includeInDatingProfile?: boolean;
  visibleTo: string[];
  coupleId: string | null;
  createdAt?: Timestamp;
}

interface VenueCheckIn {
  id: string;
  authorUid: string;
  authorName: string;
  authorPhotoUrl?: string | null;
  venueName: string;
  venueAddress?: string | null;
  city?: string | null;
  state?: string | null;
  vibe?: string | null;
  note?: string | null;
  photoUrl?: string | null;
  includeInDatingProfile?: boolean;
  visibleTo: string[];
  coupleId: string | null;
  createdAt?: Timestamp;
}

interface FeedMatchSuggestion {
  uid: string;
  displayName: string;
  bio: string;
  coarseArea: string;
  compatibilityScore: number;
  sharedReasons: string[];
  showcasePhotos: string[];
  favoriteSpots: string[];
  sameArea: boolean;
}

interface FeedComment {
  id: string;
  authorUid: string;
  authorName: string;
  text: string;
  gifUrl?: string | null;
  createdAt?: Timestamp;
}

interface AlbumOption {
  id: string;
  title: string;
  coverPhotoUrl?: string | null;
  createdAtMs: number;
}

interface SignificantDateItem {
  id: string;
  title: string;
  date: Timestamp;
}

type UnifiedFeedItem =
  | {
      kind: 'post';
      id: string;
      createdAtMs: number;
      post: FeedPost;
    }
  | {
      kind: 'moment';
      id: string;
      momentType: 'wine' | 'cocktail' | 'restaurant';
      href: string;
      title: string;
      subtitle: string;
      photoUrl?: string | null;
      createdAtMs: number;
      createdLabel: string;
      ratings: Array<{ name: string; rating: number }>;
      bothLoved: boolean;
    }
  | {
      kind: 'checkin';
      id: string;
      createdAtMs: number;
      checkin: VenueCheckIn;
    }
  | {
      kind: 'game';
      id: string;
      gameLabel: string;
      href: string;
      summary: string;
      winnerName?: string | null;
      createdAtMs: number;
    };

interface RemembranceItem {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  photoUrl?: string | null;
  href: string;
  dateLabel: string;
}

function PostComments({
  postId,
  userUid,
  userName,
  onExpandMedia,
}: {
  postId: string;
  userUid: string;
  userName: string;
  onExpandMedia?: (url: string) => void;
}) {
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [draft, setDraft] = useState('');
  const [selectedGif, setSelectedGif] = useState<SelectedGif | null>(null);
  const [pendingGifFile, setPendingGifFile] = useState<File | null>(null);
  const [isGifPickerOpen, setIsGifPickerOpen] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const isSendingRef = useRef(false);
  const commentInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyboardMedia = async (
      ev: CustomEvent<{ dataUri?: string; mimeType?: string; fileName?: string }>
    ) => {
      if (document.activeElement !== commentInputRef.current) return;
      const dataUri = ev.detail?.dataUri;
      if (!dataUri || !dataUri.startsWith('data:image/')) return;
      ev.preventDefault();
      try {
        const res = await fetch(dataUri);
        const blob = await res.blob();
        const mime = ev.detail?.mimeType || blob.type || 'image/gif';
        const ext = mime.includes('gif') ? 'gif' : mime.includes('png') ? 'png' : 'jpg';
        const file = new File([blob], ev.detail?.fileName || `comment-gif.${ext}`, { type: mime });
        setPendingGifFile(file);
        setSelectedGif({ title: 'GIF', url: dataUri, previewUrl: dataUri });
      } catch {
        // ignore invalid media
      }
    };
    window.addEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    return () => {
      window.removeEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activeUnsub: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const subscribe = (attempt: number) => {
      if (cancelled) return;
      activeUnsub = onSnapshot(
        collection(db, 'posts', postId, 'comments'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as FeedComment))
            .sort(
              (a, b) =>
                (a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER) -
                (b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER)
            );
          setComments(list);
        },
        () => {
          if (!cancelled && attempt < 3) {
            retryTimer = setTimeout(() => subscribe(attempt + 1), 600 * (attempt + 1));
          }
        }
      );
    };

    subscribe(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (activeUnsub) activeUnsub();
    };
  }, [postId]);

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if ((!text && !selectedGif) || isSendingRef.current) return;
    isSendingRef.current = true;
    setIsSending(true);
    try {
      let resolvedGifUrl = selectedGif?.url || null;
      if (pendingGifFile) {
        const safeName = pendingGifFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const fileRef = storageRef(storage, `posts/${userUid}/comments/${Date.now()}-${safeName}`);
        await uploadBytes(fileRef, pendingGifFile);
        resolvedGifUrl = await getDownloadURL(fileRef);
      }
      await setDoc(doc(collection(db, 'posts', postId, 'comments')), {
        authorUid: userUid,
        authorName: userName,
        text,
        gifUrl: resolvedGifUrl,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', postId), { commentCount: increment(1) }).catch(() => {});
      setDraft('');
      setSelectedGif(null);
      setPendingGifFile(null);
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', postId, 'comments', commentId));
      await updateDoc(doc(db, 'posts', postId), { commentCount: increment(-1) }).catch(() => {});
    } catch {
      // ignore
    }
  };

  return (
    <div className="border-t border-border/60 pt-3 space-y-3">
      {comments.length > 0 && (
        <div className="space-y-2">
          {comments.map((c) => (
            <div
              key={c.id}
              className="group flex items-start justify-between gap-2 rounded-xl bg-muted/35 px-3 py-2 text-xs"
            >
              <div className="min-w-0 space-y-1.5">
                <div>
                  <span className="font-semibold text-foreground">{c.authorName}</span>
                  {c.text && (
                    <>
                      {' '}
                      <span className="text-foreground/90 whitespace-pre-wrap break-words">{c.text}</span>
                    </>
                  )}
                </div>
                {c.gifUrl && (
                  <button
                    type="button"
                    onClick={() => onExpandMedia?.(c.gifUrl!)}
                    className="relative block overflow-hidden rounded-xl border border-border/60 bg-black/25 max-w-[220px]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={c.gifUrl}
                      alt="Comment GIF"
                      className="max-h-40 w-auto max-w-full object-contain"
                    />
                    <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1 py-0.5 text-[8px] font-extrabold tracking-wider text-white">
                      GIF
                    </span>
                  </button>
                )}
                {c.createdAt?.toDate && (
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {formatDistanceToNow(c.createdAt.toDate(), { addSuffix: true })}
                  </p>
                )}
              </div>
              {c.authorUid === userUid && (
                <button
                  type="button"
                  onClick={() => handleDeleteComment(c.id)}
                  className="text-muted-foreground/60 hover:text-destructive opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                  title="Delete comment"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {selectedGif && (
        <div className="relative inline-block overflow-hidden rounded-xl border border-primary/40 bg-black/25">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={selectedGif.previewUrl || selectedGif.url}
            alt="Selected comment GIF"
            className="max-h-28 w-auto max-w-[180px] object-contain"
          />
          <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[8px] font-extrabold text-white">
            GIF
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedGif(null);
              setPendingGifFile(null);
            }}
            className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-destructive"
            aria-label="Remove GIF"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <form onSubmit={handleAddComment} className="flex items-center gap-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-full shrink-0"
          onClick={() => setIsGifPickerOpen(true)}
          disabled={isSending}
          title="Add a GIF to your comment"
        >
          <span className="inline-flex items-center justify-center rounded border border-primary/40 bg-primary/10 px-1 py-0.5 text-[9px] font-extrabold tracking-tight text-primary">
            GIF
          </span>
        </Button>
        <Input
          ref={commentInputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a comment or drop a GIF..."
          className="h-9 rounded-full text-xs bg-background/60"
          disabled={isSending}
        />
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          className="h-9 w-9 rounded-full shrink-0 text-primary"
          disabled={isSending || (!draft.trim() && !selectedGif)}
        >
          {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>

      <GifPickerDialog
        open={isGifPickerOpen}
        onOpenChange={setIsGifPickerOpen}
        onSelectGif={(gif) => {
          setPendingGifFile(null);
          setSelectedGif(gif);
        }}
      />
    </div>
  );
}

function getRemembranceBadge(createdAtMs: number, now: Date): string | null {
  if (!createdAtMs) return null;
  const d = new Date(createdAtMs);
  const diffDays = differenceInCalendarDays(startOfDay(now), startOfDay(d));
  if (diffDays < 25) return null;

  // Check annual anniversaries (+/- 4 days window)
  const yearsAgo = now.getFullYear() - d.getFullYear();
  if (yearsAgo >= 1) {
    const annivThisYear = new Date(now.getFullYear(), d.getMonth(), d.getDate());
    const dist = Math.abs(differenceInCalendarDays(startOfDay(now), startOfDay(annivThisYear)));
    if (dist <= 4) {
      return yearsAgo === 1 ? '1 Year Ago Today' : `${yearsAgo} Years Ago`;
    }
  }

  // 6 months ago (+/- 4 days)
  if (diffDays >= 176 && diffDays <= 188) return '6 Months Ago';
  // 1 month ago (+/- 2 days)
  if (diffDays >= 28 && diffDays <= 32) return '1 Month Ago';

  return null;
}

function isAnimatedGifUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    /\.gif(\?|$|#)/.test(lower) ||
    lower.includes('giphy.com/media/') ||
    lower.includes('static.klipy.com/') ||
    lower.includes('tenor.com/')
  );
}

export default function DashboardHomeFeedPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [partner, setPartner] = useState<User | null>(null);
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [checkins, setCheckins] = useState<VenueCheckIn[]>([]);
  const [albums, setAlbums] = useState<AlbumOption[]>([]);
  const [wineItems, setWineItems] = useState<Extract<UnifiedFeedItem, { kind: 'moment' }>[]>([]);
  const [cocktailItems, setCocktailItems] = useState<Extract<UnifiedFeedItem, { kind: 'moment' }>[]>([]);
  const [restaurantItems, setRestaurantItems] = useState<Extract<UnifiedFeedItem, { kind: 'moment' }>[]>([]);
  const [gameItems, setGameItems] = useState<Extract<UnifiedFeedItem, { kind: 'game' }>[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<CoupleEvent[]>([]);
  const [significantDates, setSignificantDates] = useState<SignificantDateItem[]>([]);
  const [isLoadingFeed, setIsLoadingFeed] = useState(true);

  const [feedFilter, setFeedFilter] = useState<'all' | 'posts' | 'checkins' | 'tastes' | 'games'>('all');
  const [isEventDialogOpen, setIsEventDialogOpen] = useState(false);
  const [isCheckInDialogOpen, setIsCheckInDialogOpen] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isGifPickerOpen, setIsGifPickerOpen] = useState(false);

  // Solo Date Mode inline suggestion (strictly disabled & cleared when paired)
  const [feedMatch, setFeedMatch] = useState<FeedMatchSuggestion | null>(null);
  const [isRespondingMatch, setIsRespondingMatch] = useState(false);

  // Composer state
  const [caption, setCaption] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [location, setLocation] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('NONE');
  const [includePostInDating, setIncludePostInDating] = useState(false);
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [selectedGif, setSelectedGif] = useState<SelectedGif | null>(null);
  const [sharedLink, setSharedLink] = useState<SharedLinkData | null>(null);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkDraft, setLinkDraft] = useState('');
  const [isLoadingLinkPreview, setIsLoadingLinkPreview] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const isPostingRef = useRef(false);
  const [showComposerExtras, setShowComposerExtras] = useState(false);

  const isPaired = Boolean(user?.partnerUid);

  // Lightbox state
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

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

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setIsLoadingFeed(false);
      return;
    }

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'posts'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as FeedPost))
            .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setPosts(list);
          setIsLoadingFeed(false);
        },
        () => setIsLoadingFeed(false)
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'checkins'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as VenueCheckIn))
            .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
          setCheckins(list);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'albums'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setAlbums(
            snap.docs.map((d) => ({
              id: d.id,
              title: String(d.data().title || 'Untitled Album'),
              coverPhotoUrl: d.data().coverPhotoUrl || null,
              createdAtMs: d.data().createdAt?.toMillis?.() ?? 0,
            }))
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setWineItems(
            snap.docs.map((d) => {
              const data = d.data();
              const summary = data.ratingsSummary
                ? (Object.values(data.ratingsSummary) as Array<{ name: string; rating: number }>)
                : [];
              const rawName = String(data.wineName || 'Untitled Wine');
              const rawVintage = data.vintage ? String(data.vintage) : '';
              const displayTitle =
                rawVintage && !rawName.includes(rawVintage) ? `${rawName} ${rawVintage}` : rawName;
              const createdDate = data.createdAt?.toDate?.();
              return {
                kind: 'moment',
                id: `wine-${d.id}`,
                momentType: 'wine',
                href: `/dashboard/wines/${d.id}`,
                title: displayTitle,
                subtitle: data.winery || 'Wine Cellar',
                photoUrl: data.photoUrl || null,
                createdAtMs: data.createdAt?.toMillis?.() ?? 0,
                createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
                ratings: summary,
                bothLoved: summary.length >= 2 && summary.every((r) => r.rating >= 4.5),
              };
            })
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setCocktailItems(
            snap.docs.map((d) => {
              const data = d.data();
              const summary = data.ratingsSummary
                ? (Object.values(data.ratingsSummary) as Array<{ name: string; rating: number }>)
                : [];
              const createdDate = data.createdAt?.toDate?.();
              return {
                kind: 'moment',
                id: `cocktail-${d.id}`,
                momentType: 'cocktail',
                href: `/dashboard/cocktails/${d.id}`,
                title: data.cocktailName || 'Untitled Cocktail',
                subtitle:
                  [data.venueName, data.locationCity].filter(Boolean).join(' · ') || 'Cocktail Log',
                photoUrl: data.photoUrl || null,
                createdAtMs: data.createdAt?.toMillis?.() ?? 0,
                createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
                ratings: summary,
                bothLoved: summary.length >= 2 && summary.every((r) => r.rating >= 4.5),
              };
            })
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          setRestaurantItems(
            snap.docs.map((d) => {
              const data = d.data();
              const reviews = data.reviews
                ? (Object.values(data.reviews) as Array<{ userName: string; rating: number }>).map(
                    (r) => ({ name: r.userName, rating: r.rating })
                  )
                : [];
              const createdDate = data.createdAt?.toDate?.();
              return {
                kind: 'moment',
                id: `restaurant-${d.id}`,
                momentType: 'restaurant',
                href: `/dashboard/food/${d.id}`,
                title: data.venueName || 'Untitled Restaurant',
                subtitle:
                  [data.locationCity, data.locationState].filter(Boolean).join(', ') || 'Restaurant',
                photoUrl: data.photoUrl || null,
                createdAtMs: data.createdAt?.toMillis?.() ?? 0,
                createdLabel: createdDate ? format(createdDate, 'MMM d, yyyy') : '',
                ratings: reviews,
                bothLoved: reviews.length >= 2 && reviews.every((r) => r.rating >= 4.5),
              };
            })
          );
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couple_games'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const completed = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as Record<string, any>))
            .filter((g) => g.status === 'completed')
            .map((g) => ({
              kind: 'game' as const,
              id: `cgame-${g.id}`,
              gameLabel: g.customGameName || String(g.gameType || 'Game Night').toUpperCase(),
              href: `/dashboard/games/${g.gameType || 'match'}`,
              summary: `${g.player1Name || 'Player 1'} ${g.player1Total ?? 0} – ${g.player2Total ?? 0} ${g.player2Name || 'Player 2'}`,
              winnerName: g.winnerName || null,
              createdAtMs:
                g.completedAt?.toMillis?.() ?? g.updatedAt?.toMillis?.() ?? g.createdAt?.toMillis?.() ?? 0,
            }));
          setGameItems(completed);
        },
        () => {}
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'couple_events'), where('visibleTo', 'array-contains', user.uid)),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() } as CoupleEvent))
            .sort((a, b) => (a.startAt?.toMillis?.() ?? 0) - (b.startAt?.toMillis?.() ?? 0));
          setCalendarEvents(list);
        },
        () => {}
      )
    );

    if (user.coupleId) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'significant_dates'), where('coupleId', '==', user.coupleId)),
          (snap) => {
            setSignificantDates(
              snap.docs
                .map((d) => ({ id: d.id, ...d.data() } as SignificantDateItem))
                .filter((m) => m.date && typeof m.date.toDate === 'function')
            );
          },
          () => setSignificantDates([])
        )
      );
    } else {
      setSignificantDates([]);
    }

    return () => unsubs.forEach((u) => u());
  }, [user?.uid, user?.coupleId, isUserLoading]);

  // Gather collected personal/couple photos for the Desktop Digital Picture Frame
  // (intentionally excludes wine, cocktail, and restaurant/food log photos as well as animated GIFs)
  const deskPhotos = useMemo<DeskFramePhoto[]>(() => {
    const out: DeskFramePhoto[] = [];
    const seenUrls = new Set<string>();

    const pushPhoto = (item: DeskFramePhoto) => {
      if (!item.url || seenUrls.has(item.url) || isAnimatedGifUrl(item.url)) return;
      seenUrls.add(item.url);
      out.push(item);
    };

    for (const p of posts) {
      for (let i = 0; i < (p.photoUrls || []).length; i++) {
        pushPhoto({
          id: `post-${p.id}-${i}`,
          url: p.photoUrls[i],
          title: p.caption ? p.caption.slice(0, 60) : p.tag || 'Shared Moment',
          subtitle: p.location || p.authorName,
          dateLabel: p.createdAt?.toDate ? format(p.createdAt.toDate(), 'MMM d, yyyy') : '',
          href: p.albumId ? `/dashboard/albums/${p.albumId}` : undefined,
        });
      }
    }

    for (const a of albums) {
      if (a.coverPhotoUrl) {
        pushPhoto({
          id: `album-${a.id}`,
          url: a.coverPhotoUrl,
          title: a.title,
          subtitle: 'Photo Album',
          href: `/dashboard/albums/${a.id}`,
        });
      }
    }

    for (const c of checkins) {
      if (c.photoUrl) {
        pushPhoto({
          id: `checkin-${c.id}`,
          url: c.photoUrl,
          title: c.venueName,
          subtitle: [c.vibe, c.city].filter(Boolean).join(' · ') || 'Check-In',
          dateLabel: c.createdAt?.toDate ? format(c.createdAt.toDate(), 'MMM d, yyyy') : '',
        });
      }
    }

    return out;
  }, [posts, checkins, albums]);

  // Compute Taste DNA profile from user's activity
  const tasteDna = useMemo<TasteDnaSummary>(() => {
    const tagFreq = new Map<string, number>();
    const cityFreq = new Map<string, number>();
    const bump = (map: Map<string, number>, raw?: string | null) => {
      const cleaned = (raw || '').trim();
      if (!cleaned) return;
      map.set(cleaned, (map.get(cleaned) || 0) + 1);
    };

    for (const c of checkins) {
      bump(tagFreq, c.vibe);
      bump(cityFreq, [c.city, c.state].filter(Boolean).join(', '));
    }
    for (const p of posts) {
      bump(tagFreq, p.tag);
    }
    for (const r of restaurantItems) {
      if (r.subtitle && r.subtitle !== 'Restaurant') bump(cityFreq, r.subtitle);
    }
    if (wineItems.length > 0) bump(tagFreq, 'Wine Lover');
    if (cocktailItems.length > 0) bump(tagFreq, 'Craft Cocktails');
    if (gameItems.length > 0) bump(tagFreq, 'Game Night');

    const topTags = Array.from(tagFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
    const topCities = Array.from(cityFreq.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);

    return {
      wineCount: wineItems.length,
      cocktailCount: cocktailItems.length,
      restaurantCount: restaurantItems.length,
      checkinCount: checkins.length,
      gameCount: gameItems.length,
      topTags,
      topCities,
      favoriteSpot: restaurantItems[0]?.title || checkins[0]?.venueName || null,
    };
  }, [checkins, posts, restaurantItems, wineItems, cocktailItems, gameItems]);

  // Fetch at most 1 tasteful solo Date Mode suggestion if solo & opted in (NEVER when paired)
  useEffect(() => {
    if (isPaired || !user?.uid) {
      setFeedMatch(null);
      return;
    }
    let cancelled = false;
    const loadSuggestion = async () => {
      try {
        const current = auth.currentUser;
        if (!current) return;
        const token = await current.getIdToken();
        const res = await fetch('/api/dating/matches?limit=1', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) return;
        const data = await res.json().catch(() => ({}));
        if (!cancelled && data.enabled && Array.isArray(data.candidates) && data.candidates.length > 0) {
          setFeedMatch(data.candidates[0]);
        } else if (!cancelled) {
          setFeedMatch(null);
        }
      } catch {
        // ignore quietly
      }
    };
    loadSuggestion();
    return () => {
      cancelled = true;
    };
  }, [isPaired, user?.uid]);

  const handleFeedMatchRespond = async (decision: 'interested' | 'pass') => {
    if (!feedMatch || !auth.currentUser) return;
    setIsRespondingMatch(true);
    try {
      const token = await auth.currentUser.getIdToken();
      const res = await fetch('/api/dating/respond', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ targetUid: feedMatch.uid, action: decision }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not save response');
      if (data.matched) {
        toast({
          title: "It's a Mutual Match!",
          description: `You and ${feedMatch.displayName} are both interested. Open Find My Schmoopie to chat!`,
        });
      } else if (decision === 'interested') {
        toast({
          title: 'Interest Sent Privately',
          description: `${feedMatch.displayName} will only know if they're interested too.`,
        });
      }
      setFeedMatch(null);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Action Failed', description: err?.message });
    } finally {
      setIsRespondingMatch(false);
    }
  };

  // Build upcoming calendar events + anniversaries combined
  const upcomingItems = useMemo(() => {
    const todayStart = startOfDay(new Date());
    const now = new Date();
    const list: Array<{
      id: string;
      title: string;
      date: Date;
      daysUntil: number;
      subtitle: string;
      isMilestone: boolean;
      emoji: string;
    }> = [];

    for (const ev of calendarEvents) {
      const d = ev.startAt?.toDate?.();
      if (!d || d < todayStart) continue;
      const meta = EVENT_CATEGORY_META[ev.category] || EVENT_CATEGORY_META.date_night;
      list.push({
        id: `ev-${ev.id}`,
        title: ev.title,
        date: d,
        daysUntil: differenceInCalendarDays(startOfDay(d), todayStart),
        subtitle: [ev.allDay ? 'All day' : format(d, 'h:mm a'), ev.location].filter(Boolean).join(' · '),
        isMilestone: false,
        emoji: meta.emoji,
      });
    }

    for (const m of significantDates) {
      const raw = m.date.toDate();
      let next = new Date(now.getFullYear(), raw.getMonth(), raw.getDate());
      if (next < todayStart) {
        next = new Date(now.getFullYear() + 1, raw.getMonth(), raw.getDate());
      }
      const years = next.getFullYear() - raw.getFullYear();
      list.push({
        id: `ms-${m.id}`,
        title: m.title,
        date: next,
        daysUntil: differenceInCalendarDays(next, todayStart),
        subtitle: years > 0 ? `Year ${years} milestone` : 'Milestone',
        isMilestone: true,
        emoji: '🥂',
      });
    }

    return list.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, 4);
  }, [calendarEvents, significantDates]);

  // Build "On This Day / Remember When..." remembrances
  const remembrances = useMemo<RemembranceItem[]>(() => {
    const now = new Date();
    const matched: RemembranceItem[] = [];

    for (const p of posts) {
      const ms = p.createdAt?.toMillis?.() ?? 0;
      const badge = getRemembranceBadge(ms, now);
      if (badge) {
        matched.push({
          id: `rem-post-${p.id}`,
          badge,
          title: p.caption || p.tag || 'A favorite moment together',
          subtitle: [p.location, p.authorName].filter(Boolean).join(' · '),
          photoUrl: p.photoUrls?.[0] || null,
          href: p.albumId ? `/dashboard/albums/${p.albumId}` : '/dashboard',
          dateLabel: format(new Date(ms), 'MMM d, yyyy'),
        });
      }
    }

    for (const m of [...wineItems, ...cocktailItems, ...restaurantItems]) {
      const badge = getRemembranceBadge(m.createdAtMs, now);
      if (badge) {
        matched.push({
          id: `rem-${m.id}`,
          badge,
          title: m.title,
          subtitle: m.subtitle,
          photoUrl: m.photoUrl,
          href: m.href,
          dateLabel: m.createdLabel,
        });
      }
    }

    // If no exact anniversary match today, show a warm Flashback memory if anything is > 7 days old
    if (matched.length === 0) {
      const older = [...wineItems, ...cocktailItems, ...restaurantItems]
        .filter((m) => m.photoUrl && m.createdAtMs > 0 && Date.now() - m.createdAtMs > 7 * 86400_000)
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      if (older.length > 0) {
        const pick = older[new Date().getDate() % older.length];
        matched.push({
          id: `flashback-${pick.id}`,
          badge: 'Memory Flashback',
          title: pick.title,
          subtitle: pick.subtitle,
          photoUrl: pick.photoUrl,
          href: pick.href,
          dateLabel: pick.createdLabel,
        });
      }
    }

    return matched.slice(0, 3);
  }, [posts, wineItems, cocktailItems, restaurantItems]);

  // Unified chronological timeline
  const unifiedFeed = useMemo<UnifiedFeedItem[]>(() => {
    const postItems: UnifiedFeedItem[] = posts.map((post) => ({
      kind: 'post',
      id: `post-${post.id}`,
      createdAtMs: post.createdAt?.toMillis?.() ?? Date.now(),
      post,
    }));

    const checkinItems: UnifiedFeedItem[] = checkins.map((checkin) => ({
      kind: 'checkin',
      id: `checkin-${checkin.id}`,
      createdAtMs: checkin.createdAt?.toMillis?.() ?? Date.now(),
      checkin,
    }));

    const tasteItems: UnifiedFeedItem[] = [...wineItems, ...cocktailItems, ...restaurantItems];

    let combined: UnifiedFeedItem[];
    if (feedFilter === 'posts') combined = postItems;
    else if (feedFilter === 'checkins') combined = checkinItems;
    else if (feedFilter === 'tastes') combined = tasteItems;
    else if (feedFilter === 'games') combined = gameItems;
    else combined = [...postItems, ...checkinItems, ...tasteItems, ...gameItems];

    return combined.sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, 45);
  }, [posts, checkins, wineItems, cocktailItems, restaurantItems, gameItems, feedFilter]);

  const handleSelectPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6 - photoFiles.length);
    if (files.length === 0) return;

    setPhotoFiles((prev) => [...prev, ...files]);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => setPhotoPreviews((prev) => [...prev, reader.result as string]);
      reader.readAsDataURL(file);
    });
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const addCapturedPhotoFile = (file: File) => {
    if (photoFiles.length >= 6) return;
    setPhotoFiles((prev) => [...prev, file]);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreviews((prev) => [...prev, reader.result as string]);
    reader.readAsDataURL(file);
  };

  const removeSelectedPhoto = (idx: number) => {
    setPhotoFiles((prev) => prev.filter((_, i) => i !== idx));
    setPhotoPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const pastedFiles = Array.from(e.clipboardData?.files || []).filter((f) =>
      f.type.startsWith('image/')
    );
    if (pastedFiles.length === 0) return;
    e.preventDefault();
    const available = pastedFiles.slice(0, Math.max(0, 6 - photoFiles.length));
    if (available.length === 0) return;
    setPhotoFiles((prev) => [...prev, ...available]);
    available.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => setPhotoPreviews((prev) => [...prev, reader.result as string]);
      reader.readAsDataURL(file);
    });
    setShowComposerExtras(true);
  };

  const attachLinkFromUrl = async (rawUrl: string, fallbackTitle?: string | null) => {
    const cleaned = rawUrl.trim();
    if (!cleaned) return;
    setIsLoadingLinkPreview(true);
    try {
      const res = await fetch('/api/link-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: cleaned }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.preview) {
        setSharedLink({
          ...data.preview,
          title:
            data.preview.title && data.preview.title !== data.preview.domain
              ? data.preview.title
              : fallbackTitle || data.preview.title || cleaned,
        });
      } else {
        const normalized = cleaned.startsWith('http') ? cleaned : `https://${cleaned}`;
        setSharedLink({
          url: normalized,
          title: fallbackTitle || normalized,
          kind: /(youtube\.com|youtu\.be|tiktok\.com|instagram\.com|vimeo\.com)/i.test(normalized)
            ? 'video'
            : 'article',
        });
      }
      setLinkDraft('');
      setShowLinkInput(false);
      setShowComposerExtras(true);
    } catch {
      const normalized = cleaned.startsWith('http') ? cleaned : `https://${cleaned}`;
      setSharedLink({ url: normalized, title: fallbackTitle || normalized, kind: 'article' });
    } finally {
      setIsLoadingLinkPreview(false);
    }
  };

  // Handle incoming shares from Android System Share Sheet & PWA Web Share Target
  useEffect(() => {
    if (typeof window === 'undefined' || !user?.uid) return;
    const params = new URLSearchParams(window.location.search);
    const shareUrl = params.get('shareUrl') || '';
    const shareTitle = params.get('shareTitle') || '';
    const shareText = params.get('shareText') || '';
    const sharePhotos = params.get('sharePhotos') === '1';
    const shareIncoming =
      params.get('shareIncoming') === '1' ||
      Boolean(shareUrl || shareTitle || shareText || sharePhotos);

    if (!shareIncoming) return;

    // Pull any URL embedded inside shareText if shareUrl wasn't passed separately
    let targetUrl = shareUrl.trim();
    let cleanText = shareText.trim();
    if (!targetUrl && cleanText) {
      const match = cleanText.match(/https?:\/\/[^\s<>"'()]+/i);
      if (match?.[0]) {
        targetUrl = match[0].replace(/[.,;!?]+$/, '');
        cleanText = cleanText.replace(match[0], '').trim();
      }
    }

    if (cleanText) {
      setCaption(cleanText);
    } else if (shareTitle && !targetUrl) {
      setCaption(shareTitle);
    }

    if (targetUrl) {
      attachLinkFromUrl(targetUrl, shareTitle || null);
    }

    // Consume any photos handed over via native Android or iOS JS bridge
    try {
      const dataUris = consumeNativeSharedPhotos();
      if (dataUris.length > 0) {
        Promise.all(
          dataUris.slice(0, 6).map(async (dataUri, idx) => {
            const resp = await fetch(dataUri);
            const blob = await resp.blob();
            return {
              file: new File([blob], `shared-photo-${Date.now()}-${idx}.jpg`, {
                type: blob.type || 'image/jpeg',
              }),
              preview: dataUri,
            };
          })
        )
          .then((items) => {
            setPhotoFiles((prev) => [...prev, ...items.map((i) => i.file)].slice(0, 6));
            setPhotoPreviews((prev) => [...prev, ...items.map((i) => i.preview)].slice(0, 6));
          })
          .catch(() => {});
      }
    } catch {
      // ignore bridge errors
    }

    setShowComposerExtras(true);
    window.history.replaceState({}, '', '/dashboard');
    toast({
      title: 'Ready to Post!',
      description: 'Review your shared item above and tap Post Moment.',
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  // Listen for native Android/iOS keyboard GIF/sticker insertions (e.g. Gboard) for the Moments composer
  useEffect(() => {
    const onKeyboardMedia = async (
      ev: CustomEvent<{ dataUri?: string; mimeType?: string; fileName?: string }>
    ) => {
      if (ev.defaultPrevented) return;
      const dataUri = ev.detail?.dataUri;
      if (!dataUri || !dataUri.startsWith('data:image/')) return;
      try {
        const res = await fetch(dataUri);
        const blob = await res.blob();
        const mime = ev.detail?.mimeType || blob.type || 'image/gif';
        const ext = mime.includes('gif') ? 'gif' : mime.includes('png') ? 'png' : 'jpg';
        const file = new File([blob], ev.detail?.fileName || `keyboard-gif.${ext}`, { type: mime });
        setPhotoFiles((prev) => [...prev, file].slice(0, 6));
        setPhotoPreviews((prev) => [...prev, dataUri].slice(0, 6));
        setShowComposerExtras(true);
      } catch {
        // ignore invalid media payload
      }
    };
    window.addEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    return () => {
      window.removeEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    };
  }, []);

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid || isPostingRef.current) return;
    const trimmedCaption = caption.trim();
    if (!trimmedCaption && photoFiles.length === 0 && !sharedLink && !selectedGif) {
      toast({ variant: 'destructive', title: 'Write something, pick a GIF, attach a link, or add a photo first.' });
      return;
    }

    isPostingRef.current = true;
    setIsPosting(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of photoFiles) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const ref = storageRef(
          storage,
          `posts/${user.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeName}`
        );
        await uploadBytes(ref, file);
        uploadedUrls.push(await getDownloadURL(ref));
      }

      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const chosenAlbum =
        selectedAlbumId !== 'NONE' ? albums.find((a) => a.id === selectedAlbumId) : null;

      const cleanSharedLink = sharedLink
        ? Object.fromEntries(
            Object.entries(sharedLink).filter(([, value]) => value !== undefined)
          )
        : null;

      // Use setDoc with a freshly generated doc ref instead of addDoc so network retries
      // after a dropped ACK are idempotent and never throw "Document already exists".
      const newPostRef = doc(collection(db, 'posts'));
      await setDoc(newPostRef, {
        authorUid: user.uid,
        authorName: user.name || 'Schmoopie',
        authorPhotoUrl: user.profilePictureUrl || null,
        caption: trimmedCaption,
        photoUrls: uploadedUrls,
        gifUrl: selectedGif?.url || null,
        sharedLink: cleanSharedLink,
        tag: selectedTag || null,
        location: location.trim() || null,
        albumId: chosenAlbum?.id || null,
        albumTitle: chosenAlbum?.title || null,
        reactions: {},
        commentCount: 0,
        includeInDatingProfile: !isPaired && includePostInDating,
        visibleTo,
        coupleId: user.coupleId || null,
        createdAt: serverTimestamp(),
      });

      if (chosenAlbum && uploadedUrls.length > 0) {
        for (const url of uploadedUrls) {
          await setDoc(doc(collection(db, 'albums', chosenAlbum.id, 'photos')), {
            url,
            caption: trimmedCaption || null,
            uploadedByUid: user.uid,
            uploadedByName: user.name || 'Schmoopie',
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        await updateDoc(doc(db, 'albums', chosenAlbum.id), {
          photoCount: increment(uploadedUrls.length),
          ...(!chosenAlbum.coverPhotoUrl ? { coverPhotoUrl: uploadedUrls[0] } : {}),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (user.partnerUid) {
        const senderLabel = user.name || 'Your Schmoopie';
        const notifBody = trimmedCaption
          ? `posted a moment: "${trimmedCaption.slice(0, 90)}"`
          : selectedGif
            ? 'shared a GIF on Moments Feed'
            : sharedLink
              ? `shared a ${sharedLink.kind === 'video' ? 'video' : 'link'}: "${sharedLink.title.slice(0, 80)}"`
              : `shared ${uploadedUrls.length} ${uploadedUrls.length === 1 ? 'photo' : 'photos'} on Moments Feed`;
        await addDoc(collection(db, 'notifications'), {
          recipientUid: user.partnerUid,
          senderUid: user.uid,
          senderName: senderLabel,
          type: 'feed',
          message: notifBody,
          link: '/dashboard',
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        sendPartnerPushNotification({
          title: `${senderLabel} shared a moment`,
          body: trimmedCaption
            ? trimmedCaption.slice(0, 120)
            : selectedGif
              ? 'Sent an animated GIF'
              : sharedLink
                ? sharedLink.title.slice(0, 120)
                : notifBody,
          href: '/dashboard',
        });
      }

      trackEvent('moment_posted', {
        photo_count: uploadedUrls.length,
        has_link: Boolean(sharedLink),
        has_gif: Boolean(selectedGif),
      });

      setCaption('');
      setSelectedTag('');
      setLocation('');
      setSelectedAlbumId('NONE');
      setIncludePostInDating(false);
      setPhotoFiles([]);
      setPhotoPreviews([]);
      setSelectedGif(null);
      setSharedLink(null);
      setShowLinkInput(false);
      setLinkDraft('');
      setShowComposerExtras(false);
      toast({
        title: 'Moment Posted!',
        description: chosenAlbum
          ? `Added to your feed and "${chosenAlbum.title}".`
          : isPaired
            ? 'Live on your shared home feed.'
            : 'Saved to your personal timeline.',
      });
    } catch (err) {
      logAndToastError(err, 'publishFeedPost', { title: 'Could not publish post' });
    } finally {
      isPostingRef.current = false;
      setIsPosting(false);
    }
  };

  const handleToggleReaction = async (post: FeedPost, emoji: string) => {
    if (!user?.uid) return;
    const current = post.reactions?.[user.uid];
    const nextReactions = { ...(post.reactions || {}) };
    if (current === emoji) {
      delete nextReactions[user.uid];
    } else {
      nextReactions[user.uid] = emoji;
    }
    try {
      await updateDoc(doc(db, 'posts', post.id), { reactions: nextReactions });
    } catch {
      // ignore
    }
  };

  const handleDeletePost = async (postId: string) => {
    try {
      await deleteDoc(doc(db, 'posts', postId));
      toast({ title: 'Post deleted' });
    } catch (err) {
      logAndToastError(err, 'deleteFeedPost', { title: 'Could not delete post' });
    }
  };

  const handleDeleteCheckIn = async (checkinId: string) => {
    try {
      await deleteDoc(doc(db, 'checkins', checkinId));
      toast({ title: 'Check-in removed' });
    } catch (err) {
      logAndToastError(err, 'deleteCheckIn', { title: 'Could not delete check-in' });
    }
  };

  const trimmedName = user?.name?.trim() || '';
  const firstName =
    trimmedName && !/^[\d\s()+-]+$/.test(trimmedName) ? trimmedName.split(/\s+/)[0] : 'there';
  const partnerFirstName = partner?.name?.trim()?.split(/\s+/)[0] || null;
  const userInitial = (trimmedName || user?.email || user?.phoneNumber || '?').charAt(0).toUpperCase();
  const partnerInitial = (partner?.name || partner?.email || '?').charAt(0).toUpperCase();

  return (
    <main className="flex-1 p-4 md:p-6 lg:p-8 max-w-7xl w-full mx-auto">
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px] items-start">
        {/* CENTER COLUMN: Living Moments Feed */}
        <div className="space-y-6 min-w-0 max-w-2xl xl:max-w-none w-full mx-auto">
          {/* Intimate Couple Header Strip */}
          <section className="schmoopie-glass rounded-3xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex items-center shrink-0">
                <Avatar className="h-12 w-12 ring-2 ring-primary/60 shadow-md">
                  <AvatarImage src={user?.profilePictureUrl ?? undefined} alt={firstName} />
                  <AvatarFallback className="font-bold bg-primary/20 text-primary">
                    {userInitial}
                  </AvatarFallback>
                </Avatar>
                {partner ? (
                  <Avatar className="-ml-3.5 h-12 w-12 ring-2 ring-accent/70 shadow-md">
                    <AvatarImage src={partner.profilePictureUrl ?? undefined} alt={partner.name || 'Partner'} />
                    <AvatarFallback className="font-bold bg-accent/25 text-foreground">
                      {partnerInitial}
                    </AvatarFallback>
                  </Avatar>
                ) : (
                  <Link
                    href="/dashboard/account"
                    title="Invite your partner"
                    className="-ml-3.5 flex h-12 w-12 items-center justify-center rounded-full border-2 border-dashed border-primary/50 bg-background/60 text-primary transition hover:border-primary hover:bg-primary/10"
                  >
                    <Heart className="h-4 w-4" />
                  </Link>
                )}
              </div>

              <div className="min-w-0">
                <h1 className="font-headline text-xl sm:text-2xl font-bold tracking-tight truncate">
                  {partnerFirstName ? `${firstName} & ${partnerFirstName}` : `Hey ${firstName} — You Do You`}
                </h1>
                <p className="text-xs text-muted-foreground">
                  {isPaired ? 'Your private shared timeline' : 'Your personal taste & life journal'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-full text-xs"
                onClick={() => setIsCheckInDialogOpen(true)}
              >
                <MapPinCheckInside className="h-3.5 w-3.5 mr-1.5 text-primary" />
                Check In
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-full text-xs"
                onClick={() => setIsEventDialogOpen(true)}
              >
                <CalendarPlus className="h-3.5 w-3.5 mr-1.5 text-primary" />
                {isPaired ? 'Plan Date' : 'Plan Event'}
              </Button>
            </div>
          </section>

          {/* Solo-Only Opt-In Inline Match Card (Strictly invisible when paired) */}
          {!isPaired && feedMatch && (
            <Card className="schmoopie-glass rounded-3xl border-primary/30 overflow-hidden">
              <CardContent className="p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge className="rounded-full bg-primary/15 text-primary border-primary/30 text-[11px] gap-1">
                    <Sparkles className="h-3 w-3" />
                    {feedMatch.sameArea ? 'Potential Schmoopie in Your Area' : 'Taste Match Suggestion'}
                  </Badge>
                  <span className="text-xs font-bold text-primary tabular-nums">
                    {feedMatch.compatibilityScore}% taste match
                  </span>
                </div>
                <div className="flex items-start gap-3.5">
                  {feedMatch.showcasePhotos[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={feedMatch.showcasePhotos[0]}
                      alt={feedMatch.displayName}
                      className="h-16 w-16 rounded-2xl object-cover shrink-0 border border-border/60"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary font-headline text-xl font-bold">
                      {feedMatch.displayName.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-headline text-lg font-bold truncate">{feedMatch.displayName}</p>
                    {feedMatch.coarseArea && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <MapPin className="h-3 w-3 text-primary" />
                        {feedMatch.coarseArea}
                      </p>
                    )}
                    {feedMatch.sharedReasons.length > 0 && (
                      <p className="text-xs text-foreground/85 line-clamp-2">
                        {feedMatch.sharedReasons.slice(0, 2).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Link
                    href="/dashboard/discover"
                    className="text-xs font-medium text-primary hover:underline"
                  >
                    Open Find My Schmoopie
                  </Link>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="rounded-full h-8 text-xs"
                      disabled={isRespondingMatch}
                      onClick={() => handleFeedMatchRespond('pass')}
                    >
                      <ThumbsDown className="h-3.5 w-3.5 mr-1" />
                      Not Interested
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="schmoopie-cta rounded-full h-8 text-xs font-semibold"
                      disabled={isRespondingMatch}
                      onClick={() => handleFeedMatchRespond('interested')}
                    >
                      <Heart className="h-3.5 w-3.5 mr-1" />
                      Interested
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Upcoming Dates & Anniversaries Strip (shown inline on mobile/tablet; also in right rail on xl) */}
          {upcomingItems.length > 0 && (
            <section className="space-y-2.5 xl:hidden">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <CalendarDays className="h-3.5 w-3.5 text-primary" />
                  Coming Up
                </h2>
                <Link
                  href="/dashboard/calendar"
                  className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-0.5"
                >
                  Calendar
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {upcomingItems.map((item) => (
                  <Link
                    key={item.id}
                    href="/dashboard/calendar"
                    className="schmoopie-glass shrink-0 w-56 rounded-2xl p-3 flex items-center gap-3 hover:border-primary/40 transition"
                  >
                    <span className="text-xl shrink-0">{item.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {format(item.date, 'EEE, MMM d')} ·{' '}
                        {item.daysUntil === 0
                          ? 'Today!'
                          : item.daysUntil === 1
                            ? 'Tomorrow'
                            : `In ${item.daysUntil}d`}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Remembrances ("1 Year Ago" / Flashback) */}
          {remembrances.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 px-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <History className="h-3.5 w-3.5 text-primary" />
                Remember When...
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {remembrances.map((rem) => (
                  <Link
                    key={rem.id}
                    href={rem.href}
                    className="group schmoopie-glass overflow-hidden rounded-2xl flex items-center gap-3 p-3 hover:border-primary/40 transition"
                  >
                    {rem.photoUrl ? (
                      <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-muted">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={rem.photoUrl}
                          alt={rem.title}
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      </div>
                    ) : (
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                        <Sparkles className="h-6 w-6" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <Badge className="rounded-full text-[10px] py-0 bg-primary/15 text-primary border-primary/25 mb-1">
                        {rem.badge}
                      </Badge>
                      <p className="font-headline text-sm font-bold line-clamp-1 group-hover:text-primary transition-colors">
                        {rem.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground line-clamp-1">
                        {rem.dateLabel}
                        {rem.subtitle ? ` · ${rem.subtitle}` : ''}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Quick Moments Composer */}
          <Card className="schmoopie-glass rounded-3xl">
            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handlePublishPost} className="space-y-3.5">
                <div className="flex items-start gap-3">
                  <Avatar className="h-9 w-9 shrink-0 ring-1 ring-primary/30 mt-0.5">
                    <AvatarImage src={user?.profilePictureUrl ?? undefined} />
                    <AvatarFallback>{userInitial}</AvatarFallback>
                  </Avatar>
                  <Textarea
                    value={caption}
                    onFocus={() => setShowComposerExtras(true)}
                    onChange={(e) => setCaption(e.target.value)}
                    onPaste={handleComposerPaste}
                    placeholder={
                      isPaired
                        ? 'Share a favorite moment, snap a photo, drop a GIF, or leave a note for your Schmoopie...'
                        : 'Capture a favorite spot, photo, GIF, or personal note for your timeline...'
                    }
                    className="min-h-[68px] resize-none rounded-2xl bg-background/50 border-border/70 text-sm"
                    disabled={isPosting}
                  />
                </div>

                {photoPreviews.length > 0 && (
                  <div className="grid grid-cols-3 gap-2">
                    {photoPreviews.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-square overflow-hidden rounded-xl border border-border/70"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={src} alt="Upload preview" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => removeSelectedPhoto(idx)}
                          className="absolute top-1.5 right-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {selectedGif && (
                  <div className="relative overflow-hidden rounded-2xl border border-primary/35 bg-black/25 flex items-center justify-center max-h-64">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={selectedGif.previewUrl || selectedGif.url}
                      alt={selectedGif.title || 'Selected GIF'}
                      className="max-h-64 w-auto max-w-full object-contain"
                    />
                    <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white backdrop-blur-sm">
                      GIF
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedGif(null)}
                      className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/75 text-white hover:bg-destructive transition"
                      aria-label="Remove GIF"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {isLoadingLinkPreview && (
                  <div className="flex items-center gap-2 rounded-2xl border border-border/60 bg-background/50 px-3.5 py-2.5 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    Fetching link preview...
                  </div>
                )}

                {sharedLink && (
                  <SharedLinkCard
                    link={sharedLink}
                    compact
                    onRemove={() => setSharedLink(null)}
                  />
                )}

                {showLinkInput && !sharedLink && (
                  <div className="flex items-center gap-2">
                    <Input
                      value={linkDraft}
                      onChange={(e) => setLinkDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          attachLinkFromUrl(linkDraft);
                        }
                      }}
                      placeholder="Paste an article, YouTube, TikTok, or Reel URL..."
                      className="h-9 rounded-full text-xs bg-background/60"
                      disabled={isLoadingLinkPreview}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="rounded-full h-9 text-xs shrink-0"
                      onClick={() => attachLinkFromUrl(linkDraft)}
                      disabled={isLoadingLinkPreview || !linkDraft.trim()}
                    >
                      Attach
                    </Button>
                  </div>
                )}

                {(showComposerExtras || photoPreviews.length > 0 || caption.length > 0 || Boolean(sharedLink) || Boolean(selectedGif)) && (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap gap-1.5">
                      {POST_TAGS.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedTag(selectedTag === tag ? '' : tag)}
                          className={cn(
                            'rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition',
                            selectedTag === tag
                              ? 'border-primary bg-primary/15 text-primary'
                              : 'border-border/70 text-muted-foreground hover:border-primary/40'
                          )}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="relative">
                        <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          placeholder="Location (optional)"
                          className="h-8 pl-8 rounded-full text-xs bg-background/50"
                          disabled={isPosting}
                        />
                      </div>
                      {albums.length > 0 && (
                        <Select value={selectedAlbumId} onValueChange={setSelectedAlbumId}>
                          <SelectTrigger className="h-8 rounded-full text-xs bg-background/50">
                            <SelectValue placeholder="Also add photos to album..." />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="NONE">Don&apos;t link to an album</SelectItem>
                            {albums.map((a) => (
                              <SelectItem key={a.id} value={a.id}>
                                Album: {a.title}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    {!isPaired && (
                      <div className="flex items-center justify-between gap-2 rounded-2xl border border-border/60 bg-background/40 px-3 py-2">
                        <span className="text-[11px] text-muted-foreground">
                          Opt this post into my <strong className="text-foreground">Find My Schmoopie</strong> profile (off by default)
                        </span>
                        <Switch
                          checked={includePostInDating}
                          onCheckedChange={setIncludePostInDating}
                        />
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={handleSelectPhotos}
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full h-8 text-xs"
                      onClick={() => setIsCameraOpen(true)}
                      disabled={isPosting || photoFiles.length >= 6}
                    >
                      <Camera className="h-3.5 w-3.5 mr-1.5 text-primary" />
                      Camera
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full h-8 text-xs"
                      onClick={() => photoInputRef.current?.click()}
                      disabled={isPosting || photoFiles.length >= 6}
                    >
                      <ImagePlus className="h-3.5 w-3.5 mr-1.5 text-primary" />
                      Photos {photoFiles.length > 0 ? `(${photoFiles.length}/6)` : ''}
                    </Button>
                    <Button
                      type="button"
                      variant={selectedGif ? 'secondary' : 'outline'}
                      size="sm"
                      className="rounded-full h-8 text-xs font-bold"
                      onClick={() => setIsGifPickerOpen(true)}
                      disabled={isPosting}
                    >
                      <span className="inline-flex items-center justify-center rounded bg-primary/15 px-1 py-0.2 mr-1 text-[10px] font-extrabold tracking-wider text-primary">
                        GIF
                      </span>
                      {selectedGif ? 'Change' : 'GIF'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full h-8 text-xs"
                      onClick={() => setShowLinkInput((v) => !v)}
                      disabled={isPosting || Boolean(sharedLink)}
                    >
                      <Link2 className="h-3.5 w-3.5 mr-1.5 text-primary" />
                      Link
                    </Button>
                  </div>

                  <Button
                    type="submit"
                    size="sm"
                    className="schmoopie-cta rounded-full px-5 h-8 text-xs font-semibold"
                    disabled={isPosting || (!caption.trim() && photoFiles.length === 0 && !sharedLink && !selectedGif)}
                  >
                    {isPosting ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                        Posting...
                      </>
                    ) : (
                      'Post Moment'
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Feed Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'Everything'],
                ['posts', `Posts (${posts.length})`],
                ['checkins', `Check-Ins (${checkins.length})`],
                ['tastes', 'Food & Drinks'],
                ['games', 'Game Night'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFeedFilter(key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-medium transition',
                  feedFilter === key
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border/70 text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Unified Stream */}
          {isLoadingFeed ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-9 w-9 animate-spin text-primary" />
            </div>
          ) : unifiedFeed.length === 0 ? (
            <Card className="schmoopie-glass rounded-3xl border-dashed">
              <CardContent className="py-14 text-center space-y-3">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                  <Camera className="h-7 w-7" />
                </div>
                <h3 className="font-headline text-xl font-bold">
                  {isPaired ? 'Start your shared story' : 'Start your personal journal'}
                </h3>
                <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                  {isPaired
                    ? 'Post a photo above, check in somewhere fun, log a favorite bottle or restaurant, or plan a date night—everything flows right here!'
                    : 'Post a moment, check in at a favorite spot, or log wines, restaurants, and movies to build your Taste DNA.'}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-5">
              {unifiedFeed.map((item) => {
                if (item.kind === 'post') {
                  const post = item.post;
                  const myReaction = user?.uid ? post.reactions?.[user.uid] : undefined;
                  const reactionCounts = Object.values(post.reactions || {}).reduce<
                    Record<string, number>
                  >((acc, emoji) => {
                    acc[emoji] = (acc[emoji] || 0) + 1;
                    return acc;
                  }, {});

                  return (
                    <Card key={item.id} className="schmoopie-glass rounded-3xl overflow-hidden">
                      <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar className="h-10 w-10 ring-1 ring-border">
                            <AvatarImage src={post.authorPhotoUrl ?? undefined} />
                            <AvatarFallback>
                              {(post.authorName || '?').charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="font-semibold text-sm truncate">{post.authorName}</p>
                              {post.tag && (
                                <Badge variant="secondary" className="rounded-full text-[10px] py-0">
                                  {post.tag}
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                              <span>
                                {post.createdAt?.toDate
                                  ? formatDistanceToNow(post.createdAt.toDate(), { addSuffix: true })
                                  : 'Just now'}
                              </span>
                              {post.location && (
                                <>
                                  <span>·</span>
                                  <span className="inline-flex items-center gap-0.5">
                                    <MapPin className="h-3 w-3" />
                                    {post.location}
                                  </span>
                                </>
                              )}
                              {post.albumId && post.albumTitle && (
                                <>
                                  <span>·</span>
                                  <Link
                                    href={`/dashboard/albums/${post.albumId}`}
                                    className="text-primary hover:underline inline-flex items-center gap-0.5"
                                  >
                                    <FolderHeart className="h-3 w-3" />
                                    {post.albumTitle}
                                  </Link>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        {post.authorUid === user?.uid && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                            onClick={() => handleDeletePost(post.id)}
                            title="Delete post"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </CardHeader>

                      <CardContent className="space-y-4">
                        {post.caption && (
                          <p className="text-sm sm:text-base whitespace-pre-wrap leading-relaxed">
                            {post.caption}
                          </p>
                        )}

                        {post.sharedLink && <SharedLinkCard link={post.sharedLink} />}

                        {post.gifUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(post.gifUrl || null)}
                            className="relative w-full overflow-hidden rounded-2xl border border-border/60 bg-black/25 flex items-center justify-center group"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={post.gifUrl}
                              alt="Shared GIF"
                              className="max-h-[420px] w-auto max-w-full object-contain"
                            />
                            <span className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-white backdrop-blur-sm">
                              GIF
                            </span>
                          </button>
                        )}

                        {post.photoUrls && post.photoUrls.length > 0 && (
                          <div
                            className={cn(
                              'grid gap-2',
                              post.photoUrls.length === 1
                                ? 'grid-cols-1'
                                : post.photoUrls.length === 2
                                  ? 'grid-cols-2'
                                  : 'grid-cols-2 sm:grid-cols-3'
                            )}
                          >
                            {post.photoUrls.map((url, idx) => {
                              const isGif = isAnimatedGifUrl(url);
                              const isSingleGif = isGif && post.photoUrls.length === 1;
                              return (
                                <button
                                  key={idx}
                                  type="button"
                                  onClick={() => setLightboxUrl(url)}
                                  className={cn(
                                    'relative overflow-hidden rounded-2xl border border-border/60 group',
                                    isSingleGif
                                      ? 'bg-black/25 flex items-center justify-center'
                                      : post.photoUrls.length === 1
                                        ? 'aspect-[16/10] bg-muted/40'
                                        : 'aspect-square bg-muted/40'
                                  )}
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={url}
                                    alt={isGif ? 'Moment GIF' : 'Moment photo'}
                                    className={cn(
                                      isSingleGif
                                        ? 'max-h-[420px] w-auto max-w-full object-contain'
                                        : 'h-full w-full object-cover transition-transform duration-500 group-hover:scale-105'
                                    )}
                                  />
                                  {isGif && (
                                    <span className="pointer-events-none absolute bottom-2 left-2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wider text-white backdrop-blur-sm">
                                      GIF
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Reaction Bar */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {FEED_REACTIONS.map(({ emoji, label }) => {
                              const count = reactionCounts[emoji] || 0;
                              const active = myReaction === emoji;
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  title={label}
                                  onClick={() => handleToggleReaction(post, emoji)}
                                  className={cn(
                                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition',
                                    active
                                      ? 'border-primary bg-primary/15 text-foreground font-semibold scale-105'
                                      : 'border-border/70 bg-background/40 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                                  )}
                                >
                                  <span>{emoji}</span>
                                  {count > 0 && <span className="tabular-nums">{count}</span>}
                                </button>
                              );
                            })}
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <MessageSquare className="h-3.5 w-3.5" />
                            {post.commentCount ?? 0}
                          </span>
                        </div>

                        {user?.uid && (
                          <PostComments
                            postId={post.id}
                            userUid={user.uid}
                            userName={user.name || 'Schmoopie'}
                            onExpandMedia={(url) => setLightboxUrl(url)}
                          />
                        )}
                      </CardContent>
                    </Card>
                  );
                }

                if (item.kind === 'checkin') {
                  const c = item.checkin;
                  const placeMeta = [c.city, c.state].filter(Boolean).join(', ');
                  return (
                    <Card key={item.id} className="schmoopie-glass rounded-3xl overflow-hidden">
                      <CardContent className="p-4 sm:p-5 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                              <MapPinCheckInside className="h-5 w-5" />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge variant="secondary" className="rounded-full text-[10px] py-0">
                                  Checked In
                                </Badge>
                                {c.vibe && (
                                  <Badge className="rounded-full text-[10px] py-0 bg-primary/15 text-primary border-primary/25">
                                    {c.vibe}
                                  </Badge>
                                )}
                              </div>
                              <h3 className="font-headline text-lg font-bold truncate mt-0.5">
                                {c.venueName}
                              </h3>
                              <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1.5">
                                <span>{c.authorName}</span>
                                {placeMeta && (
                                  <>
                                    <span>·</span>
                                    <span>{placeMeta}</span>
                                  </>
                                )}
                                {c.createdAt?.toDate && (
                                  <>
                                    <span>·</span>
                                    <span>{formatDistanceToNow(c.createdAt.toDate(), { addSuffix: true })}</span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>
                          {c.authorUid === user?.uid && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 rounded-full text-muted-foreground hover:text-destructive shrink-0"
                              onClick={() => handleDeleteCheckIn(c.id)}
                              title="Delete check-in"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                        {c.note && (
                          <p className="text-sm text-foreground/90 whitespace-pre-wrap">{c.note}</p>
                        )}
                        {c.photoUrl && (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(c.photoUrl!)}
                            className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border/60 bg-muted/40 block group"
                          >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={c.photoUrl}
                              alt={c.venueName}
                              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                            />
                          </button>
                        )}
                      </CardContent>
                    </Card>
                  );
                }

                if (item.kind === 'moment') {
                  const Icon =
                    item.momentType === 'wine'
                      ? Wine
                      : item.momentType === 'cocktail'
                        ? GlassWater
                        : Utensils;

                  return (
                    <Link key={item.id} href={item.href} className="group block">
                      <Card className="schmoopie-glass overflow-hidden rounded-3xl transition-all duration-300 hover:border-primary/50 hover:shadow-xl">
                        <div className="flex flex-col sm:flex-row">
                          <div className="relative aspect-[16/10] sm:aspect-auto sm:w-48 shrink-0 overflow-hidden bg-muted/40">
                            {item.photoUrl ? (
                              <Image
                                src={item.photoUrl}
                                alt={item.title}
                                fill
                                className="object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full min-h-[140px] w-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted/40 to-accent/15">
                                <Icon className="h-10 w-10 text-primary/60" />
                              </div>
                            )}
                          </div>
                          <CardContent className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-2">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="secondary"
                                  className="rounded-full text-[10px] py-0 capitalize gap-1"
                                >
                                  <Icon className="h-3 w-3" />
                                  Logged {item.momentType}
                                </Badge>
                                {item.bothLoved && (
                                  <span className="schmoopie-loved-badge text-[10px] py-0.5 px-2">
                                    <Heart className="h-2.5 w-2.5 fill-current" />
                                    Both Loved It
                                  </span>
                                )}
                              </div>
                              <h3 className="font-headline text-lg font-bold group-hover:text-primary transition-colors">
                                {item.title}
                              </h3>
                              <p className="text-xs text-muted-foreground">
                                {item.subtitle}
                                {item.createdLabel ? ` · ${item.createdLabel}` : ''}
                              </p>
                            </div>
                            {item.ratings.length > 0 && (
                              <div className="flex items-center gap-1.5 text-xs font-semibold tabular-nums">
                                <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                                <span>
                                  {item.ratings.map((r) => `${r.name.split(' ')[0]} ${r.rating.toFixed(1)}`).join(' · ')}
                                </span>
                              </div>
                            )}
                          </CardContent>
                        </div>
                      </Card>
                    </Link>
                  );
                }

                // Game Night highlight card
                return (
                  <Link key={item.id} href={item.href} className="group block">
                    <Card className="schmoopie-glass rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-4 hover:border-primary/50 transition">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-400">
                          <Trophy className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="rounded-full text-[10px] py-0 gap-1">
                              <Gamepad2 className="h-3 w-3" />
                              {item.gameLabel}
                            </Badge>
                            {item.createdAtMs > 0 && (
                              <span className="text-[11px] text-muted-foreground">
                                {formatDistanceToNow(new Date(item.createdAtMs), { addSuffix: true })}
                              </span>
                            )}
                          </div>
                          <p className="font-headline text-base font-bold mt-0.5 truncate">
                            {item.winnerName ? `${item.winnerName} won!` : 'Match Completed'} · {item.summary}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition shrink-0" />
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT RAIL (Desktop xl+ only): Digital Picture Frame + Upcoming Dates */}
        <aside className="hidden xl:block sticky top-24 space-y-6">
          <TasteDnaCard
            summary={tasteDna}
            isPaired={isPaired}
            onCheckIn={() => setIsCheckInDialogOpen(true)}
          />

          <DeskPhotoFrame
            photos={deskPhotos}
            onExpandPhoto={(url) => setLightboxUrl(url)}
          />

          <Card className="schmoopie-glass rounded-3xl">
            <CardHeader className="pb-2.5 flex flex-row items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-primary" />
                <h2 className="font-headline text-base font-bold">Coming Up</h2>
              </div>
              <Link
                href="/dashboard/calendar"
                className="text-xs font-medium text-primary hover:underline"
              >
                Open
              </Link>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {upcomingItems.length === 0 ? (
                <div className="space-y-2.5 py-2 text-center">
                  <p className="text-xs text-muted-foreground">
                    No dates planned yet. Schedule a date night or anniversary!
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="rounded-full text-xs w-full"
                    onClick={() => setIsEventDialogOpen(true)}
                  >
                    <CalendarPlus className="h-3.5 w-3.5 mr-1.5 text-primary" />
                    Add Event
                  </Button>
                </div>
              ) : (
                <>
                  {upcomingItems.map((item) => (
                    <Link
                      key={item.id}
                      href="/dashboard/calendar"
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-border/60 bg-background/40 p-2.5 hover:border-primary/40 transition"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-lg shrink-0">{item.emoji}</span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{item.title}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {format(item.date, 'MMM d')}
                            {item.subtitle ? ` · ${item.subtitle}` : ''}
                          </p>
                        </div>
                      </div>
                      <Badge variant="secondary" className="rounded-full text-[10px] shrink-0 tabular-nums">
                        {item.daysUntil === 0 ? 'Today' : `${item.daysUntil}d`}
                      </Badge>
                    </Link>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="rounded-full text-xs w-full text-primary"
                    onClick={() => setIsEventDialogOpen(true)}
                  >
                    <CalendarPlus className="h-3.5 w-3.5 mr-1.5" />
                    Plan Another Date
                  </Button>
                </>
              )}
            </CardContent>
          </Card>
        </aside>
      </div>

      {/* Fullscreen Lightbox */}
      <Dialog open={Boolean(lightboxUrl)} onOpenChange={(open) => !open && setLightboxUrl(null)}>
        <DialogContent className="max-w-4xl bg-card border-primary/25 p-2 shadow-2xl">
          <DialogTitle className="sr-only">Photo Preview</DialogTitle>
          {lightboxUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={lightboxUrl}
              alt="Full size moment"
              className="max-h-[82vh] w-full object-contain rounded-xl"
            />
          )}
        </DialogContent>
      </Dialog>

      <EventEditorDialog open={isEventDialogOpen} onOpenChange={setIsEventDialogOpen} />
      <CheckInDialog open={isCheckInDialogOpen} onOpenChange={setIsCheckInDialogOpen} />
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={addCapturedPhotoFile}
        title="Snap a Moment"
        description="Take a photo right into your Schmoopie feed."
      />
      <GifPickerDialog
        open={isGifPickerOpen}
        onOpenChange={setIsGifPickerOpen}
        onSelectGif={(gif) => {
          setSelectedGif(gif);
          setShowComposerExtras(true);
        }}
      />
    </main>
  );
}
