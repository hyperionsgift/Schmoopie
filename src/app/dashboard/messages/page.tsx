'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useUser, type User } from '@/context/user-context';
import { auth, db, storage } from '@/lib/firebase';
import {
  addDoc,
  arrayUnion,
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  CalendarPlus,
  Camera,
  CheckCheck,
  EyeOff,
  Flame,
  GlassWater,
  Heart,
  ImagePlus,
  Loader2,
  Lock,
  MessageCircleHeart,
  Phone,
  PhoneCall,
  PhoneMissed,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Utensils,
  Video,
  Wine,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { format, isSameDay, isThisYear, isToday, isYesterday } from 'date-fns';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { detectPlanInMessage, type EventDraft } from '@/lib/calendar-sync';
import { EventEditorDialog } from '@/components/calendar/event-editor-dialog';
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';
import { GifPickerDialog, type SelectedGif } from '@/components/shared/gif-picker-dialog';
import { sendPartnerPushNotification } from '@/lib/notifications';
import { trackEvent } from '@/lib/analytics';
import { useCall } from '@/context/call-context';
import {
  getNativePrivateSnapSupport,
  openNativeIosPrivateSnap,
  setAndroidSecureScreen,
} from '@/lib/mobile-app';
import {
  PrivateSnapViewer,
  type ActivePrivateSnap,
} from '@/components/messages/private-snap-viewer';

interface SnapMeta {
  status: 'unopened' | 'opened';
  storagePath?: string | null;
  durationSeconds?: number;
  mimeType?: string;
  openedAt?: Timestamp | null;
  openedByUid?: string | null;
  screenshotAttemptedAt?: Timestamp | null;
  screenshotByName?: string | null;
}

interface LinkedMoment {
  type: 'wine' | 'cocktail' | 'restaurant';
  id: string;
  title: string;
  subtitle?: string;
  photoUrl?: string | null;
  href: string;
}

interface CallLogMeta {
  callId: string;
  mode: 'audio' | 'video';
  status: 'completed' | 'missed' | 'declined';
  durationSeconds: number;
}

interface ChatMessage {
  id: string;
  senderUid: string;
  senderName: string;
  text: string;
  imageUrl?: string | null;
  gifUrl?: string | null;
  snap?: SnapMeta | null;
  linkedMoment?: LinkedMoment | null;
  callLog?: CallLogMeta | null;
  reactions?: Record<string, string>; // { [uid]: emoji }
  readBy?: string[];
  visibleTo: string[];
  coupleId?: string | null;
  createdAt?: Timestamp | null;
}

const QUICK_REACTIONS = ['❤️', '🍷', '🔥', '😂'];

function formatMessageDateDivider(date: Date): string {
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  return isThisYear(date) ? format(date, 'EEE, MMM d') : format(date, 'EEE, MMM d, yyyy');
}

function formatMessageTimestamp(date: Date): string {
  if (isToday(date)) return format(date, 'p');
  return isThisYear(date)
    ? format(date, "MMM d · p")
    : format(date, "MMM d, yyyy · p");
}

export default function MessagesPage() {
  const { user } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const { startCall, status: callStatus } = useCall();

  const [partner, setPartner] = useState<User | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(true);
  const [draft, setDraft] = useState('');
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [isPrivateSnap, setIsPrivateSnap] = useState(false);
  const [snapDuration, setSnapDuration] = useState<5 | 10>(10);
  const [openingSnapId, setOpeningSnapId] = useState<string | null>(null);
  const [activeAndroidSnap, setActiveAndroidSnap] = useState<ActivePrivateSnap | null>(null);
  const [selectedGif, setSelectedGif] = useState<SelectedGif | null>(null);
  const [isCameraOpen, setIsCameraOpen] = useState(false);
  const [isGifPickerOpen, setIsGifPickerOpen] = useState(false);
  const [selectedMoment, setSelectedMoment] = useState<LinkedMoment | null>(null);
  const [isSending, setIsSending] = useState(false);
  const isSendingRef = useRef(false);

  // Moment Picker Modal
  const [isMomentPickerOpen, setIsMomentPickerOpen] = useState(false);
  const [isLoadingMoments, setIsLoadingMoments] = useState(false);
  const [catalogMoments, setCatalogMoments] = useState<LinkedMoment[]>([]);

  // Chat-to-Calendar Modal
  const [isCalendarDialogOpen, setIsCalendarDialogOpen] = useState(false);
  const [calendarDraft, setCalendarDraft] = useState<Partial<EventDraft> | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  // Partner profile listener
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

  // Real-time messages listener
  useEffect(() => {
    if (!user?.uid) {
      setMessages([]);
      setIsLoadingMessages(false);
      return;
    }

    const q = query(
      collection(db, 'messages'),
      where('visibleTo', 'array-contains', user.uid)
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() } as ChatMessage));
        list.sort((a, b) => (a.createdAt?.toMillis?.() ?? Date.now()) - (b.createdAt?.toMillis?.() ?? Date.now()));
        setMessages(list);
        setIsLoadingMessages(false);

        // Mark incoming unread messages as read
        const unread = list.filter(
          (m) => m.senderUid !== user.uid && !(m.readBy || []).includes(user.uid)
        );
        if (unread.length > 0) {
          const batch = writeBatch(db);
          unread.forEach((m) => {
            batch.update(doc(db, 'messages', m.id), {
              readBy: arrayUnion(user.uid),
            });
          });
          batch.commit().catch(() => {});
        }
      },
      (error) => {
        logAndToastError(error, 'fetchMessages', { title: 'Could not load messages' });
        setIsLoadingMessages(false);
      }
    );

    return () => unsub();
  }, [user?.uid, logAndToastError]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleOpenMomentPicker = async () => {
    if (!user?.uid) return;
    setIsMomentPickerOpen(true);
    setIsLoadingMoments(true);
    try {
      const [winesSnap, cocktailsSnap, restSnap] = await Promise.all([
        getDocs(query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid))),
        getDocs(query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid))),
        getDocs(query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid))),
      ]);

      const items: LinkedMoment[] = [
        ...winesSnap.docs.map((d) => {
          const data = d.data();
          const rawWineName = String(data.wineName || 'Wine');
          const rawVintage = data.vintage ? String(data.vintage) : '';
          return {
            type: 'wine' as const,
            id: d.id,
            title:
              rawVintage && !rawWineName.includes(rawVintage)
                ? `${rawWineName} ${rawVintage}`
                : rawWineName,
            subtitle: data.winery || '',
            photoUrl: data.photoUrl || null,
            href: `/dashboard/wines/${d.id}`,
          };
        }),
        ...cocktailsSnap.docs.map((d) => {
          const data = d.data();
          return {
            type: 'cocktail' as const,
            id: d.id,
            title: data.cocktailName || 'Cocktail',
            subtitle: data.venueName || '',
            photoUrl: data.photoUrl || null,
            href: `/dashboard/cocktails/${d.id}`,
          };
        }),
        ...restSnap.docs.map((d) => {
          const data = d.data();
          return {
            type: 'restaurant' as const,
            id: d.id,
            title: data.venueName || 'Restaurant',
            subtitle: [data.locationCity, data.locationState].filter(Boolean).join(', '),
            photoUrl: data.photoUrl || null,
            href: `/dashboard/food/${d.id}`,
          };
        }),
      ];
      setCatalogMoments(items);
    } catch (error) {
      logAndToastError(error, 'loadMomentsForChat', { title: 'Could not load shared moments' });
    } finally {
      setIsLoadingMoments(false);
    }
  };

  const attachPhotoFile = (file: File) => {
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = () => setPhotoPreview(reader.result as string);
    reader.readAsDataURL(file);
  };

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    attachPhotoFile(file);
  };

  const clearAttachments = () => {
    setPhotoFile(null);
    setPhotoPreview(null);
    setIsPrivateSnap(false);
    setSelectedGif(null);
    setSelectedMoment(null);
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const handleInputPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedImage = Array.from(e.clipboardData?.files || []).find((f) =>
      f.type.startsWith('image/')
    );
    if (pastedImage) {
      e.preventDefault();
      attachPhotoFile(pastedImage);
      return;
    }

    const pastedText = e.clipboardData?.getData('text/plain')?.trim() || '';
    if (/^https?:\/\/\S+\.gif(\?\S*)?$/i.test(pastedText)) {
      e.preventDefault();
      setSelectedGif({
        title: 'GIF',
        url: pastedText,
        previewUrl: pastedText,
      });
    }
  };

  // Listen for native Android/iOS keyboard GIF/image insertions (e.g. Gboard commitContent)
  useEffect(() => {
    const onKeyboardMedia = async (
      ev: CustomEvent<{ dataUri?: string; mimeType?: string; fileName?: string }>
    ) => {
      const dataUri = ev.detail?.dataUri;
      if (!dataUri || !dataUri.startsWith('data:image/')) return;
      try {
        const res = await fetch(dataUri);
        const blob = await res.blob();
        const mime = ev.detail?.mimeType || blob.type || 'image/gif';
        const ext = mime.includes('gif') ? 'gif' : mime.includes('png') ? 'png' : 'jpg';
        const file = new File([blob], ev.detail?.fileName || `keyboard-media.${ext}`, { type: mime });
        attachPhotoFile(file);
      } catch {
        // ignore invalid media payload
      }
    };
    window.addEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    return () => {
      window.removeEventListener('schmoopie:keyboard-media', onKeyboardMedia as unknown as EventListener);
    };
  }, []);

  // Listen for native iOS screenshot alerts during a Private Snap
  useEffect(() => {
    const onSnapScreenshot = async (ev: CustomEvent<{ messageId?: string }>) => {
      const messageId = ev.detail?.messageId;
      if (!messageId || !auth.currentUser) return;
      try {
        const idToken = await auth.currentUser.getIdToken();
        await fetch('/api/messages/snap/screenshot', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({ messageId }),
        });
      } catch {
        // best-effort alert
      }
    };
    window.addEventListener('schmoopie:snap-screenshot', onSnapScreenshot as unknown as EventListener);
    return () => {
      window.removeEventListener('schmoopie:snap-screenshot', onSnapScreenshot as unknown as EventListener);
    };
  }, []);

  const handleOpenPrivateSnap = async (msg: ChatMessage) => {
    if (!msg.snap || msg.snap.status !== 'unopened' || !user?.uid) return;
    if (msg.senderUid === user.uid) return;
    if (openingSnapId) return;

    const nativeSupport = getNativePrivateSnapSupport();
    if (!nativeSupport) {
      toast({
        title: 'Open in the Schmoopie App',
        description:
          'Private Snaps are screenshot-protected and can only be viewed in the Schmoopie iOS or Android app (v1.3.0+). Your snap is still unopened.',
      });
      return;
    }

    setOpeningSnapId(msg.id);
    if (nativeSupport === 'android') {
      // Engage FLAG_SECURE before the image bytes ever enter memory
      setAndroidSecureScreen(true);
    }

    try {
      const idToken = await auth.currentUser?.getIdToken(true);
      if (!idToken) throw new Error('Please sign in again to view this Private Snap.');

      const res = await fetch('/api/messages/snap/open', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ messageId: msg.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.dataUrl) {
        throw new Error(data.error || 'Could not open this Private Snap.');
      }

      if (nativeSupport === 'ios') {
        const opened = openNativeIosPrivateSnap({
          messageId: msg.id,
          dataUrl: data.dataUrl,
          durationSeconds: data.durationSeconds || msg.snap.durationSeconds || 10,
          senderName: data.senderName || msg.senderName || 'Your Schmoopie',
          caption: data.caption || '',
        });
        if (!opened) {
          throw new Error('Could not launch the secure iOS viewer. Please update Schmoopie.');
        }
      } else {
        setActiveAndroidSnap({
          messageId: msg.id,
          dataUrl: data.dataUrl,
          durationSeconds: data.durationSeconds || msg.snap.durationSeconds || 10,
          senderName: data.senderName || msg.senderName || 'Your Schmoopie',
          caption: data.caption || '',
        });
      }
    } catch (err: any) {
      if (nativeSupport === 'android') {
        setAndroidSecureScreen(false);
      }
      toast({
        variant: 'destructive',
        title: 'Private Snap Unavailable',
        description: err?.message || 'This Private Snap could not be opened.',
      });
    } finally {
      setOpeningSnapId(null);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSendingRef.current) return;
    if (!user?.uid || !user.partnerUid) {
      toast({
        variant: 'destructive',
        title: 'Partner required',
        description: 'Pair with your Schmoopie in Profile to unlock Couple Chat.',
      });
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed && !photoFile && !selectedMoment && !selectedGif) return;

    isSendingRef.current = true;
    setIsSending(true);
    try {
      let imageUrl: string | null = null;
      let snapPayload: SnapMeta | null = null;

      if (photoFile) {
        const safeName = photoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        if (isPrivateSnap) {
          const storagePath = `ephemeral/${user.uid}/${Date.now()}-${safeName}`;
          const fileRef = storageRef(storage, storagePath);
          await uploadBytes(fileRef, photoFile);
          snapPayload = {
            status: 'unopened',
            storagePath,
            durationSeconds: snapDuration,
            mimeType: photoFile.type || 'image/jpeg',
            openedAt: null,
            openedByUid: null,
            screenshotAttemptedAt: null,
            screenshotByName: null,
          };
        } else {
          const fileRef = storageRef(storage, `messages/${user.uid}/${Date.now()}-${safeName}`);
          await uploadBytes(fileRef, photoFile);
          imageUrl = await getDownloadURL(fileRef);
        }
      }

      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      await setDoc(doc(collection(db, 'messages')), {
        senderUid: user.uid,
        senderName: user.name || user.email || 'You',
        text: trimmed,
        imageUrl,
        gifUrl: selectedGif?.url || null,
        snap: snapPayload,
        linkedMoment: selectedMoment,
        reactions: {},
        readBy: [user.uid],
        visibleTo,
        coupleId: user.coupleId ?? null,
        createdAt: serverTimestamp(),
      });

      sendPartnerPushNotification({
        title: `${user.name || 'Your Schmoopie'} sent a message`,
        body: snapPayload
          ? 'Sent a Private Snap 🔒 (view once)'
          : trimmed
            ? trimmed.slice(0, 120)
            : selectedGif
              ? 'Sent a GIF'
              : 'Sent a photo or shared moment',
        href: '/dashboard/messages',
      });
      trackEvent('chat_message_sent', {
        has_photo: Boolean(imageUrl),
        has_gif: Boolean(selectedGif),
        has_snap: Boolean(snapPayload),
      });

      setDraft('');
      clearAttachments();
    } catch (error) {
      logAndToastError(error, 'sendMessage', {
        title: 'Could not send message',
        description: 'Please check your connection and try again.',
      });
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  const handleToggleReaction = async (message: ChatMessage, emoji: string) => {
    if (!user?.uid) return;
    const current = message.reactions?.[user.uid];
    const nextReactions = { ...(message.reactions || {}) };
    if (current === emoji) {
      delete nextReactions[user.uid];
    } else {
      nextReactions[user.uid] = emoji;
    }
    try {
      await updateDoc(doc(db, 'messages', message.id), { reactions: nextReactions });
    } catch {
      toast({ variant: 'destructive', title: 'Could not update reaction' });
    }
  };

  const partnerInitial = (partner?.name || partner?.email || '?').charAt(0).toUpperCase();

  if (!user?.partnerUid) {
    return (
      <main className="flex-1 flex items-center justify-center p-4 md:p-8 max-w-2xl w-full mx-auto">
        <div className="schmoopie-glass relative overflow-hidden rounded-3xl p-8 md:p-10 text-center space-y-6 w-full">
          <div
            className="pointer-events-none absolute -top-20 left-1/2 -translate-x-1/2 h-44 w-72 rounded-full bg-primary/20 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col items-center space-y-4">
            <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-primary ring-1 ring-primary/30">
              <MessageCircleHeart className="h-8 w-8" />
              <span className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-card border border-border shadow">
                <Lock className="h-3.5 w-3.5 text-primary" />
              </span>
            </div>

            <div className="space-y-2 max-w-md">
              <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
                Pair Up to Unlock Couple Chat
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Couple Chat is a private 1-on-1 messenger exclusively for you and your Schmoopie. Invite your partner by email, phone number, or invite link to share photos, send wines &amp; restaurants, and plan date nights together.
              </p>
            </div>

            <div className="pt-2">
              <Button asChild size="lg" className="schmoopie-cta rounded-full px-7 font-semibold">
                <Link href="/dashboard/account">
                  <Heart className="h-4 w-4 mr-2 fill-current" />
                  Invite Your Partner
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="flex-1 flex flex-col max-w-4xl w-full mx-auto p-3 sm:p-6 h-[calc(100vh-4rem)] sm:h-[calc(100vh-4rem)]">
      {/* Chat Header */}
      <div className="schmoopie-glass rounded-t-2xl px-5 py-3.5 flex items-center justify-between gap-3 border-b">
        <div className="flex items-center gap-3 min-w-0">
          {partner ? (
            <Avatar className="h-10 w-10 ring-2 ring-primary/50">
              <AvatarImage src={partner.profilePictureUrl ?? undefined} alt={partner.name || 'Partner'} />
              <AvatarFallback>{partnerInitial}</AvatarFallback>
            </Avatar>
          ) : (
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 text-primary">
              <MessageCircleHeart className="h-5 w-5" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="font-headline text-lg font-bold truncate">
              {partner ? partner.name || partner.email : 'Private Couple Messenger'}
            </h1>
            <p className="text-xs text-muted-foreground truncate">
              {partner
                ? 'Private chat · Voice & video calls'
                : 'Pair with your partner to chat live (or leave notes here now)'}
            </p>
          </div>
        </div>
        {partner ? (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="icon"
              variant="outline"
              disabled={callStatus !== 'idle'}
              onClick={() =>
                startCall('audio', {
                  uid: partner.uid,
                  name: partner.name || partner.email || 'Your Partner',
                  photoUrl: partner.profilePictureUrl,
                })
              }
              className="h-10 w-10 rounded-full border-primary/35 hover:bg-primary/15 text-primary"
              title="Start voice call"
              aria-label="Start voice call"
            >
              <Phone className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              disabled={callStatus !== 'idle'}
              onClick={() =>
                startCall('video', {
                  uid: partner.uid,
                  name: partner.name || partner.email || 'Your Partner',
                  photoUrl: partner.profilePictureUrl,
                })
              }
              className="h-10 w-10 rounded-full schmoopie-cta"
              title="Start video call"
              aria-label="Start video call"
            >
              <Video className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button asChild size="sm" variant="outline" className="rounded-full shrink-0">
            <Link href="/dashboard/account">
              <Heart className="h-3.5 w-3.5 mr-1.5 text-primary" />
              Invite Partner
            </Link>
          </Button>
        )}
      </div>

      {/* Messages Feed */}
      <div className="schmoopie-glass flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 rounded-none border-y-0">
        {isLoadingMessages ? (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center space-y-3 py-10">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <MessageCircleHeart className="h-7 w-7" />
            </div>
            <div className="space-y-1 max-w-sm">
              <p className="font-headline text-xl font-bold">Say hi to your Schmoopie</p>
              <p className="text-sm text-muted-foreground">
                Plan your next date night, send a photo, or attach a favorite wine or restaurant right into the chat.
              </p>
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMine = msg.senderUid === user?.uid;
            const seenByPartner =
              isMine && user?.partnerUid && (msg.readBy || []).includes(user.partnerUid);
            const reactionList = Object.values(msg.reactions || {});
            const msgDate = msg.createdAt?.toDate?.() || null;
            const prevMsgDate = idx > 0 ? messages[idx - 1]?.createdAt?.toDate?.() || null : null;
            const showDateDivider = Boolean(
              msgDate && (!prevMsgDate || !isSameDay(msgDate, prevMsgDate))
            );

            return (
              <Fragment key={msg.id}>
                {showDateDivider && msgDate && (
                  <div className="flex items-center justify-center py-2">
                    <span className="rounded-full border border-border/70 bg-background/75 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground shadow-sm backdrop-blur-sm">
                      {formatMessageDateDivider(msgDate)}
                    </span>
                  </div>
                )}
              <div
                className={cn('group flex flex-col gap-1', isMine ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] sm:max-w-[72%] rounded-2xl px-4 py-2.5 shadow-sm space-y-2',
                    isMine
                      ? 'bg-primary text-primary-foreground rounded-br-sm'
                      : 'bg-secondary/90 text-secondary-foreground rounded-bl-sm border border-border/60'
                  )}
                >
                  {msg.snap && (
                    <div className="space-y-1.5">
                      {msg.snap.status === 'unopened' ? (
                        isMine ? (
                          <div className="flex items-center gap-2.5 rounded-xl bg-black/20 px-3 py-2.5">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/15">
                              <Flame className="h-4 w-4 text-amber-200" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold leading-tight">
                                Private Snap · Unopened
                              </p>
                              <p className="text-[11px] opacity-80">
                                Single view ({msg.snap.durationSeconds || 10}s) · Screenshot-protected
                              </p>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={openingSnapId === msg.id}
                            onClick={() => handleOpenPrivateSnap(msg)}
                            className="flex w-full items-center gap-3 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 px-3.5 py-2.5 text-left text-white shadow-md transition hover:brightness-110 active:scale-[0.99] disabled:opacity-70"
                          >
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/20">
                              {openingSnapId === msg.id ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                              ) : (
                                <Flame className="h-4 w-4" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-bold leading-tight">
                                {openingSnapId === msg.id ? 'Unlocking Snap...' : 'Tap to View Private Snap'}
                              </p>
                              <p className="text-[11px] text-white/85 flex items-center gap-1 mt-0.5">
                                <ShieldCheck className="h-3 w-3 shrink-0" />
                                Single view · {msg.snap.durationSeconds || 10}s · Protected
                              </p>
                            </div>
                          </button>
                        )
                      ) : (
                        <div
                          className={cn(
                            'flex items-center gap-2 rounded-xl px-3 py-2 text-xs',
                            isMine ? 'bg-black/15 text-primary-foreground/85' : 'bg-muted/70 text-muted-foreground'
                          )}
                        >
                          <EyeOff className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-medium">
                            Private Snap · Opened &amp; permanently erased
                          </span>
                        </div>
                      )}
                      {msg.snap.screenshotAttemptedAt && (
                        <div className="flex items-center gap-1.5 rounded-lg bg-destructive/20 border border-destructive/35 px-2.5 py-1 text-[11px] font-semibold text-destructive">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {msg.snap.screenshotByName || 'Partner'} attempted a screenshot
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  {msg.imageUrl && (
                    <div className="relative overflow-hidden rounded-xl border border-white/15">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={msg.imageUrl}
                        alt="Shared in chat"
                        className="max-h-64 w-auto rounded-xl object-contain"
                      />
                    </div>
                  )}

                  {msg.gifUrl && (
                    <div className="relative overflow-hidden rounded-xl border border-white/15 bg-black/20">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={msg.gifUrl}
                        alt="Shared GIF"
                        className="max-h-60 w-auto max-w-full rounded-xl object-contain"
                      />
                      <span className="pointer-events-none absolute bottom-1.5 left-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wider text-white">
                        GIF
                      </span>
                    </div>
                  )}

                  {msg.linkedMoment && (
                    <Link
                      href={msg.linkedMoment.href}
                      className={cn(
                        'flex items-center gap-3 rounded-xl p-2.5 transition-colors',
                        isMine
                          ? 'bg-black/20 hover:bg-black/30 text-primary-foreground'
                          : 'bg-background/70 hover:bg-background text-foreground border border-border/60'
                      )}
                    >
                      <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-muted/40 flex items-center justify-center">
                        {msg.linkedMoment.photoUrl ? (
                          <Image
                            src={msg.linkedMoment.photoUrl}
                            alt={msg.linkedMoment.title}
                            fill
                            className="object-cover"
                          />
                        ) : msg.linkedMoment.type === 'wine' ? (
                          <Wine className="h-5 w-5" />
                        ) : msg.linkedMoment.type === 'cocktail' ? (
                          <GlassWater className="h-5 w-5" />
                        ) : (
                          <Utensils className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[10px] uppercase tracking-wider opacity-75 font-semibold">
                          Shared {msg.linkedMoment.type}
                        </p>
                        <p className="text-sm font-bold truncate">{msg.linkedMoment.title}</p>
                        {msg.linkedMoment.subtitle && (
                          <p className="text-xs opacity-80 truncate">{msg.linkedMoment.subtitle}</p>
                        )}
                      </div>
                    </Link>
                  )}

                  {msg.callLog ? (
                    <div className="flex items-center gap-3">
                      <div
                        className={cn(
                          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                          msg.callLog.status === 'missed' || msg.callLog.status === 'declined'
                            ? 'bg-destructive/20 text-destructive'
                            : isMine
                              ? 'bg-white/20 text-primary-foreground'
                              : 'bg-primary/15 text-primary'
                        )}
                      >
                        {msg.callLog.status === 'missed' || msg.callLog.status === 'declined' ? (
                          <PhoneMissed className="h-4 w-4" />
                        ) : msg.callLog.mode === 'video' ? (
                          <Video className="h-4 w-4" />
                        ) : (
                          <PhoneCall className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold leading-tight">{msg.text}</p>
                        {partner && (
                          <button
                            type="button"
                            disabled={callStatus !== 'idle'}
                            onClick={() =>
                              startCall(msg.callLog!.mode, {
                                uid: partner.uid,
                                name: partner.name || partner.email || 'Your Partner',
                                photoUrl: partner.profilePictureUrl,
                              })
                            }
                            className={cn(
                              'text-xs font-medium underline underline-offset-2 mt-0.5 disabled:opacity-50',
                              isMine ? 'text-primary-foreground/90' : 'text-primary'
                            )}
                          >
                            Call back
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    msg.text && !msg.snap && (
                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                        {msg.text}
                      </p>
                    )
                  )}
                </div>

                {/* Metadata + Reactions */}
                {(() => {
                  const detectedPlan = msg.text
                    ? detectPlanInMessage(msg.text, msg.createdAt?.toDate?.() || new Date())
                    : null;
                  if (!detectedPlan) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarDraft({ ...detectedPlan, sourceMessageId: msg.id });
                        setIsCalendarDialogOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary hover:bg-primary/20 transition"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>
                        Add &ldquo;{detectedPlan.title}&rdquo; to Calendar
                      </span>
                    </button>
                  );
                })()}
                <div className="flex items-center gap-2 px-1">
                  {reactionList.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded-full border border-border/70 bg-card/90 px-2 py-0.5 text-xs shadow-sm">
                      {reactionList.join(' ')}
                    </span>
                  )}
                  <span className="text-[11px] text-muted-foreground">
                    {msgDate ? formatMessageTimestamp(msgDate) : 'Sending...'}
                  </span>
                  {seenByPartner && (
                    <span className="inline-flex items-center gap-0.5 text-[11px] text-primary">
                      <CheckCheck className="h-3.5 w-3.5" />
                      Seen
                    </span>
                  )}

                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleToggleReaction(msg, emoji)}
                        className="rounded-full px-1 py-0.5 text-xs hover:bg-muted transition-transform hover:scale-125"
                        title={`React with ${emoji}`}
                      >
                        {emoji}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const detected = msg.text
                          ? detectPlanInMessage(msg.text, msg.createdAt?.toDate?.() || new Date())
                          : null;
                        setCalendarDraft(
                          detected
                            ? { ...detected, sourceMessageId: msg.id }
                            : {
                                title: msg.text?.slice(0, 60) || 'Date Night',
                                notes: msg.text || '',
                                sourceMessageId: msg.id,
                              }
                        );
                        setIsCalendarDialogOpen(true);
                      }}
                      className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-primary transition"
                      title="Add this message to Couple Calendar"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
              </Fragment>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Attachment Preview Strip + Composer */}
      <div className="schmoopie-glass rounded-b-2xl border-t px-4 py-3 space-y-2.5">
        {(photoPreview || selectedGif || selectedMoment) && (
          <div className="flex flex-wrap items-center gap-2">
            {photoPreview && (
              <div className="flex items-center gap-2 flex-wrap">
                <div className="relative h-14 w-14 overflow-hidden rounded-lg border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photoPreview}
                    alt="Upload preview"
                    className={cn('h-full w-full object-cover', isPrivateSnap && 'blur-[3px]')}
                  />
                  {isPrivateSnap && (
                    <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
                      <Flame className="h-5 w-5 text-fuchsia-300" />
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoFile(null);
                      setPhotoPreview(null);
                      setIsPrivateSnap(false);
                    }}
                    className="absolute -top-1 -right-1 rounded-full bg-destructive p-0.5 text-destructive-foreground"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setIsPrivateSnap((v) => !v)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    isPrivateSnap
                      ? 'border-fuchsia-500/60 bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-sm'
                      : 'border-border bg-muted/60 text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Flame className="h-3.5 w-3.5" />
                  {isPrivateSnap ? 'Private Snap (View Once)' : 'Make View Once'}
                </button>

                {isPrivateSnap && (
                  <button
                    type="button"
                    onClick={() => setSnapDuration((d) => (d === 10 ? 5 : 10))}
                    className="inline-flex items-center rounded-full border border-primary/35 bg-primary/10 px-2.5 py-1.5 text-xs font-bold text-primary hover:bg-primary/20 transition"
                    title="Toggle view timer (5s or 10s)"
                  >
                    {snapDuration}s
                  </button>
                )}
              </div>
            )}
            {selectedGif && (
              <div className="relative h-16 overflow-hidden rounded-lg border border-primary/40 bg-black/25">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={selectedGif.previewUrl || selectedGif.url}
                  alt="Selected GIF preview"
                  className="h-full w-auto max-w-[120px] object-contain"
                />
                <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-black/70 px-1 text-[8px] font-extrabold text-white">
                  GIF
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedGif(null)}
                  className="absolute top-0.5 right-0.5 rounded-full bg-destructive p-0.5 text-destructive-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
            {selectedMoment && (
              <Badge variant="secondary" className="gap-1.5 py-1.5 px-3 rounded-full">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span className="max-w-[180px] truncate">{selectedMoment.title}</span>
                <button
                  type="button"
                  onClick={() => setSelectedMoment(null)}
                  className="ml-1 hover:text-destructive"
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
          </div>
        )}

        <form onSubmit={handleSend} className="space-y-2">
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*,image/gif"
            className="hidden"
            onChange={handlePhotoSelect}
          />
          <div className="flex items-center gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onPaste={handleInputPaste}
              placeholder={
                partner
                  ? `Message ${partner.name?.split(' ')[0] || 'your partner'}...`
                  : 'Write a message or attach a moment...'
              }
              className="flex-1 rounded-full bg-background/60 h-11 px-4"
              disabled={isSending}
            />
            <Button
              type="submit"
              size="icon"
              className="schmoopie-cta rounded-full shrink-0 h-11 w-11"
              disabled={isSending || (!draft.trim() && !photoFile && !selectedMoment && !selectedGif)}
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 rounded-full px-3 text-xs font-semibold shrink-0 bg-primary/15 text-primary hover:bg-primary/25 border border-primary/25"
              onClick={() => setIsGifPickerOpen(true)}
              disabled={isSending}
              title="Search and send a GIF"
            >
              GIF
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="h-8 rounded-full px-3 text-xs font-semibold shrink-0 bg-fuchsia-500/15 text-fuchsia-600 dark:text-fuchsia-300 hover:bg-fuchsia-500/25 border border-fuchsia-500/30"
              onClick={() => {
                setIsPrivateSnap(true);
                setIsCameraOpen(true);
              }}
              disabled={isSending}
              title="Send a single-view screenshot-protected Private Snap"
            >
              <Flame className="h-3.5 w-3.5 mr-1" />
              Snap
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setIsPrivateSnap(false);
                setIsCameraOpen(true);
              }}
              disabled={isSending}
              title="Take photo with camera"
            >
              <Camera className="h-3.5 w-3.5 mr-1 text-primary" />
              Camera
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => photoInputRef.current?.click()}
              disabled={isSending}
              title="Attach photo or GIF from library"
            >
              <ImagePlus className="h-3.5 w-3.5 mr-1" />
              Photo
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs shrink-0 text-muted-foreground hover:text-foreground"
              onClick={handleOpenMomentPicker}
              disabled={isSending}
              title="Share a Wine, Cocktail, or Restaurant"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1 text-primary" />
              Moment
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-full px-2.5 text-xs shrink-0 text-muted-foreground hover:text-foreground"
              onClick={() => {
                setCalendarDraft(null);
                setIsCalendarDialogOpen(true);
              }}
              disabled={isSending}
              title="Add Event to Couple Calendar"
            >
              <CalendarPlus className="h-3.5 w-3.5 mr-1" />
              Plan Date
            </Button>
          </div>
        </form>
      </div>

      {/* Share a Moment Modal */}
      <Dialog open={isMomentPickerOpen} onOpenChange={setIsMomentPickerOpen}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl">Share a Moment</DialogTitle>
            <DialogDescription>
              Pick a Wine, Cocktail, or Restaurant to attach to your message.
            </DialogDescription>
          </DialogHeader>
          <ScrollArea className="max-h-72 pr-2">
            {isLoadingMoments ? (
              <div className="flex justify-center py-10">
                <Loader2 className="h-7 w-7 animate-spin text-primary" />
              </div>
            ) : catalogMoments.length === 0 ? (
              <p className="text-center py-10 text-sm text-muted-foreground">
                Log a wine, cocktail, or restaurant first to share it in chat!
              </p>
            ) : (
              <div className="space-y-2">
                {catalogMoments.map((item) => (
                  <button
                    key={`${item.type}-${item.id}`}
                    type="button"
                    onClick={() => {
                      setSelectedMoment(item);
                      setIsMomentPickerOpen(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-xl border border-border/70 bg-background/50 p-2.5 text-left transition hover:border-primary/50 hover:bg-muted/50"
                  >
                    <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                      {item.photoUrl ? (
                        <Image src={item.photoUrl} alt={item.title} fill className="object-cover" />
                      ) : item.type === 'wine' ? (
                        <Wine className="h-5 w-5" />
                      ) : item.type === 'cocktail' ? (
                        <GlassWater className="h-5 w-5" />
                      ) : (
                        <Utensils className="h-5 w-5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{item.title}</p>
                      <p className="text-xs text-muted-foreground capitalize truncate">
                        {item.type}
                        {item.subtitle ? ` · ${item.subtitle}` : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Chat-to-Calendar Event Modal */}
      <EventEditorDialog
        open={isCalendarDialogOpen}
        onOpenChange={setIsCalendarDialogOpen}
        initialDraft={calendarDraft}
        onSaved={async (saved) => {
          if (!user?.uid) return;
          const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
          const whenStr = format(saved.startDate, 'EEE, MMM d · h:mm a');
          const locStr = saved.location ? ` @ ${saved.location}` : '';
          await addDoc(collection(db, 'messages'), {
            senderUid: user.uid,
            senderName: user.name || 'Schmoopie',
            text: `📅 Added to Our Calendar: "${saved.title}" (${whenStr}${locStr})`,
            imageUrl: null,
            linkedMoment: null,
            reactions: {},
            readBy: [user.uid],
            visibleTo,
            coupleId: user.coupleId || null,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }}
      />
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={attachPhotoFile}
        title="Snap a Photo for Chat"
        description="Take a photo to send right into your private chat."
      />
      <GifPickerDialog
        open={isGifPickerOpen}
        onOpenChange={setIsGifPickerOpen}
        onSelectGif={(gif) => setSelectedGif(gif)}
      />
      <PrivateSnapViewer
        snap={activeAndroidSnap}
        onClose={() => setActiveAndroidSnap(null)}
      />
    </main>
  );
}
