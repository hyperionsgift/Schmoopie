'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/user-context';
import { db, storage } from '@/lib/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { formatDistanceToNow } from 'date-fns';
import {
  Camera,
  FolderHeart,
  Heart,
  ImagePlus,
  Loader2,
  MapPin,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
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
  tag?: string | null;
  location?: string | null;
  albumId?: string | null;
  albumTitle?: string | null;
  reactions?: Record<string, string>; // uid -> emoji
  commentCount?: number;
  visibleTo: string[];
  coupleId: string | null;
  createdAt?: Timestamp;
}

interface FeedComment {
  id: string;
  authorUid: string;
  authorName: string;
  text: string;
  createdAt?: Timestamp;
}

interface AlbumOption {
  id: string;
  title: string;
  coverPhotoUrl?: string | null;
}

function PostComments({
  postId,
  userUid,
  userName,
}: {
  postId: string;
  userUid: string;
  userName: string;
}) {
  const [comments, setComments] = useState<FeedComment[]>([]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let activeUnsub: (() => void) | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const subscribe = (attempt: number) => {
      if (cancelled) return;
      const q = collection(db, 'posts', postId, 'comments');
      activeUnsub = onSnapshot(
        q,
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
          // A freshly published post may still be committing on the server when
          // the comment listener first attaches; retry briefly so live comments never stall.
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
    if (!text) return;
    setIsSending(true);
    try {
      await addDoc(collection(db, 'posts', postId, 'comments'), {
        authorUid: userUid,
        authorName: userName,
        text,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'posts', postId), { commentCount: increment(1) }).catch(() => {});
      setDraft('');
    } finally {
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
              <div className="min-w-0">
                <span className="font-semibold text-foreground">{c.authorName}</span>{' '}
                <span className="text-foreground/90 whitespace-pre-wrap break-words">{c.text}</span>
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

      <form onSubmit={handleAddComment} className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a comment..."
          className="h-9 rounded-full text-xs bg-background/60"
          disabled={isSending}
        />
        <Button
          type="submit"
          size="icon"
          variant="ghost"
          className="h-9 w-9 rounded-full shrink-0 text-primary"
          disabled={isSending || !draft.trim()}
        >
          {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </Button>
      </form>
    </div>
  );
}

export default function ActivityFeedPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [albums, setAlbums] = useState<AlbumOption[]>([]);
  const [isLoadingPosts, setIsLoadingPosts] = useState(true);
  const [activeTagFilter, setActiveTagFilter] = useState<string>('ALL');

  // Composer state
  const [caption, setCaption] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [location, setLocation] = useState('');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('NONE');
  const [photoFiles, setPhotoFiles] = useState<File[]>([]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  const [isPosting, setIsPosting] = useState(false);

  // Lightbox state
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setIsLoadingPosts(false);
      return;
    }

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as FeedPost))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setPosts(list);
        setIsLoadingPosts(false);
      },
      (err) => {
        logAndToastError(err, 'fetchFeedPosts', { title: 'Could not load activity feed' });
        setIsLoadingPosts(false);
      }
    );

    const unsubAlbums = onSnapshot(
      query(collection(db, 'albums'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        setAlbums(
          snap.docs.map((d) => ({
            id: d.id,
            title: String(d.data().title || 'Untitled Album'),
            coverPhotoUrl: d.data().coverPhotoUrl || null,
          }))
        );
      },
      () => {}
    );

    return () => {
      unsubPosts();
      unsubAlbums();
    };
  }, [user?.uid, isUserLoading, logAndToastError]);

  const handleSelectPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6 - photoFiles.length);
    if (files.length === 0) return;

    setPhotoFiles((prev) => [...prev, ...files]);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        setPhotoPreviews((prev) => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
    if (photoInputRef.current) photoInputRef.current.value = '';
  };

  const removeSelectedPhoto = (idx: number) => {
    setPhotoFiles((prev) => prev.filter((_, i) => i !== idx));
    setPhotoPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    const trimmedCaption = caption.trim();
    if (!trimmedCaption && photoFiles.length === 0) {
      toast({ variant: 'destructive', title: 'Write something or add a photo first.' });
      return;
    }

    setIsPosting(true);
    try {
      const uploadedUrls: string[] = [];
      for (const file of photoFiles) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const ref = storageRef(storage, `posts/${user.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeName}`);
        await uploadBytes(ref, file);
        uploadedUrls.push(await getDownloadURL(ref));
      }

      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      const chosenAlbum =
        selectedAlbumId !== 'NONE' ? albums.find((a) => a.id === selectedAlbumId) : null;

      await addDoc(collection(db, 'posts'), {
        authorUid: user.uid,
        authorName: user.name || user.email || user.phoneNumber || 'Partner',
        authorPhotoUrl: user.profilePictureUrl || null,
        caption: trimmedCaption,
        photoUrls: uploadedUrls,
        tag: selectedTag || null,
        location: location.trim() || null,
        albumId: chosenAlbum?.id || null,
        albumTitle: chosenAlbum?.title || null,
        reactions: {},
        commentCount: 0,
        userId: user.uid,
        coupleId: user.coupleId ?? null,
        visibleTo,
        createdAt: serverTimestamp(),
      });

      // Also save uploaded photos into the chosen Photo Album if selected
      if (chosenAlbum && uploadedUrls.length > 0) {
        for (const url of uploadedUrls) {
          await addDoc(collection(db, 'albums', chosenAlbum.id, 'photos'), {
            photoUrl: url,
            caption: trimmedCaption || '',
            uploadedBy: user.name || user.email || 'Partner',
            userId: user.uid,
            createdAt: serverTimestamp(),
          });
        }
        await updateDoc(doc(db, 'albums', chosenAlbum.id), {
          photoCount: increment(uploadedUrls.length),
          ...(!chosenAlbum.coverPhotoUrl ? { coverPhotoUrl: uploadedUrls[0] } : {}),
          updatedAt: serverTimestamp(),
        });
      }

      if (user.partnerUid) {
        await addDoc(collection(db, 'notifications'), {
          recipientUid: user.partnerUid,
          senderUid: user.uid,
          senderName: user.name || user.email || 'Your partner',
          type: 'feed',
          message:
            uploadedUrls.length > 0
              ? `shared ${uploadedUrls.length} ${uploadedUrls.length === 1 ? 'photo' : 'photos'} on Moments Feed`
              : 'posted a new moment on your feed',
          link: '/dashboard/feed',
          isRead: false,
          createdAt: serverTimestamp(),
        });
      }

      setCaption('');
      setSelectedTag('');
      setLocation('');
      setSelectedAlbumId('NONE');
      setPhotoFiles([]);
      setPhotoPreviews([]);
      toast({ title: 'Moment Posted!' });
    } catch (err) {
      logAndToastError(err, 'publishFeedPost', { title: 'Could not publish post' });
    } finally {
      setIsPosting(false);
    }
  };

  const handleToggleReaction = async (post: FeedPost, emoji: string) => {
    if (!user?.uid) return;
    const next = { ...(post.reactions || {}) };
    if (next[user.uid] === emoji) {
      delete next[user.uid];
    } else {
      next[user.uid] = emoji;
    }
    try {
      await updateDoc(doc(db, 'posts', post.id), { reactions: next });
    } catch {
      toast({ variant: 'destructive', title: 'Could not update reaction' });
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

  const filteredPosts = useMemo(() => {
    if (activeTagFilter === 'ALL') return posts;
    return posts.filter((p) => p.tag === activeTagFilter);
  }, [posts, activeTagFilter]);

  const userDisplayName = user?.name || user?.email || 'You';

  return (
    <main className="flex-1 p-4 md:p-8 space-y-6 max-w-3xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            Moments Feed
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Your private timeline for photos, stories, reactions &amp; comments—just for the two of you.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="rounded-full">
          <Link href="/dashboard/albums">
            <FolderHeart className="h-4 w-4 mr-1.5 text-primary" />
            Photo Albums
          </Link>
        </Button>
      </div>

      {/* Post Composer Card */}
      <Card className="schmoopie-glass rounded-3xl">
        <CardContent className="p-4 sm:p-5">
          <form onSubmit={handlePublishPost} className="space-y-4">
            <div className="flex items-start gap-3">
              <Avatar className="h-10 w-10 ring-2 ring-primary/40 shrink-0 mt-0.5">
                <AvatarImage src={user?.profilePictureUrl ?? undefined} />
                <AvatarFallback>{userDisplayName.charAt(0).toUpperCase()}</AvatarFallback>
              </Avatar>
              <Textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Share a favorite moment, snap a photo, or leave a note for your Schmoopie..."
                className="min-h-[84px] resize-none rounded-2xl bg-background/50 border-border/70"
                disabled={isPosting}
              />
            </div>

            {photoPreviews.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photoPreviews.map((src, idx) => (
                  <div key={idx} className="relative aspect-square overflow-hidden rounded-xl border border-border/70">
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

            {/* Tag chips */}
            <div className="flex flex-wrap gap-1.5">
              {POST_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setSelectedTag(selectedTag === tag ? '' : tag)}
                  className={cn(
                    'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                    selectedTag === tag
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border/70 text-muted-foreground hover:border-primary/40'
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="relative">
                <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location (optional)"
                  className="h-9 pl-8 rounded-full text-xs bg-background/50"
                  disabled={isPosting}
                />
              </div>
              {albums.length > 0 && (
                <Select value={selectedAlbumId} onValueChange={setSelectedAlbumId}>
                  <SelectTrigger className="h-9 rounded-full text-xs bg-background/50">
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

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleSelectPhotos}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => photoInputRef.current?.click()}
                disabled={isPosting || photoFiles.length >= 6}
              >
                <ImagePlus className="h-4 w-4 mr-1.5 text-primary" />
                Add Photos {photoFiles.length > 0 ? `(${photoFiles.length}/6)` : ''}
              </Button>

              <Button
                type="submit"
                size="sm"
                className="schmoopie-cta rounded-full px-6 font-semibold"
                disabled={isPosting || (!caption.trim() && photoFiles.length === 0)}
              >
                {isPosting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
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

      {/* Filter Bar */}
      {posts.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setActiveTagFilter('ALL')}
            className={cn(
              'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition',
              activeTagFilter === 'ALL'
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border/70 text-muted-foreground hover:text-foreground'
            )}
          >
            All ({posts.length})
          </button>
          {POST_TAGS.filter((t) => posts.some((p) => p.tag === t)).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTagFilter(tag)}
              className={cn(
                'shrink-0 rounded-full border px-3 py-1 text-xs font-medium transition',
                activeTagFilter === tag
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border/70 text-muted-foreground hover:text-foreground'
              )}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Timeline Feed */}
      {isLoadingPosts ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      ) : filteredPosts.length === 0 ? (
        <Card className="schmoopie-glass rounded-3xl border-dashed">
          <CardContent className="py-14 text-center space-y-3">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <Camera className="h-7 w-7" />
            </div>
            <h3 className="font-headline text-xl font-bold">Your private feed awaits</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Snap a photo from date night, share a quick memory, and react &amp; comment back and forth!
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {filteredPosts.map((post) => {
            const myReaction = user?.uid ? post.reactions?.[user.uid] : undefined;
            const reactionCounts = Object.values(post.reactions || {}).reduce<Record<string, number>>(
              (acc, emoji) => {
                acc[emoji] = (acc[emoji] || 0) + 1;
                return acc;
              },
              {}
            );

            return (
              <Card key={post.id} className="schmoopie-glass rounded-3xl overflow-hidden">
                <CardHeader className="pb-3 flex flex-row items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="h-10 w-10 ring-1 ring-border">
                      <AvatarImage src={post.authorPhotoUrl ?? undefined} />
                      <AvatarFallback>{(post.authorName || '?').charAt(0).toUpperCase()}</AvatarFallback>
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
                      {post.photoUrls.map((url, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setLightboxUrl(url)}
                          className={cn(
                            'relative overflow-hidden rounded-2xl border border-border/60 bg-muted/30 group',
                            post.photoUrls.length === 1 ? 'max-h-[460px]' : 'aspect-square'
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={url}
                            alt="Shared moment"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Reactions Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {FEED_REACTIONS.map((r) => {
                        const isMine = myReaction === r.emoji;
                        const count = reactionCounts[r.emoji] || 0;
                        return (
                          <button
                            key={r.emoji}
                            type="button"
                            onClick={() => handleToggleReaction(post, r.emoji)}
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition',
                              isMine
                                ? 'border-primary bg-primary/15 text-foreground font-semibold shadow-sm'
                                : 'border-border/70 bg-background/40 text-muted-foreground hover:border-primary/40 hover:text-foreground'
                            )}
                            title={r.label}
                          >
                            <span>{r.emoji}</span>
                            {count > 0 && <span className="tabular-nums">{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <MessageSquare className="h-3.5 w-3.5" />
                      {Math.max(0, post.commentCount || 0)}
                    </span>
                  </div>

                  {user?.uid && (
                    <PostComments
                      postId={post.id}
                      userUid={user.uid}
                      userName={userDisplayName}
                    />
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Fullscreen Photo Lightbox */}
      <Dialog open={!!lightboxUrl} onOpenChange={(o) => !o && setLightboxUrl(null)}>
        <DialogContent className="sm:max-w-4xl p-2 bg-black/95 border-border/40">
          <DialogTitle className="sr-only">Photo Preview</DialogTitle>
          {lightboxUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={lightboxUrl}
              alt="Full-screen moment"
              className="max-h-[85vh] w-full object-contain rounded-lg"
            />
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
