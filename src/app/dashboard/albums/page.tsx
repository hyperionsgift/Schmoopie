'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  addDoc,
  collection,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  FolderHeart,
  Image as ImageIcon,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface PhotoAlbum {
  id: string;
  title: string;
  description?: string;
  location?: string;
  coverPhotoUrl?: string | null;
  photoCount: number;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export default function PhotoAlbumsPage() {
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const [albums, setAlbums] = useState<PhotoAlbum[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [isCreating, setIsCreating] = useState(false);

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setIsLoading(false);
      return;
    }

    const unsub = onSnapshot(
      query(collection(db, 'albums'), where('visibleTo', 'array-contains', user.uid)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as PhotoAlbum))
          .sort(
            (a, b) =>
              (b.updatedAt?.toMillis?.() ?? b.createdAt?.toMillis?.() ?? 0) -
              (a.updatedAt?.toMillis?.() ?? a.createdAt?.toMillis?.() ?? 0)
          );
        setAlbums(list);
        setIsLoading(false);
      },
      (err) => {
        logAndToastError(err, 'fetchAlbums', { title: 'Could not load photo albums' });
        setIsLoading(false);
      }
    );

    return () => unsub();
  }, [user?.uid, isUserLoading, logAndToastError]);

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.uid) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      toast({ variant: 'destructive', title: 'Please give your album a name.' });
      return;
    }

    setIsCreating(true);
    try {
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      await addDoc(collection(db, 'albums'), {
        title: trimmedTitle,
        description: description.trim(),
        location: location.trim(),
        coverPhotoUrl: null,
        photoCount: 0,
        userId: user.uid,
        coupleId: user.coupleId ?? null,
        visibleTo,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Album Created!', description: `"${trimmedTitle}" is ready for photos.` });
      setTitle('');
      setDescription('');
      setLocation('');
      setIsCreateOpen(false);
    } catch (err) {
      logAndToastError(err, 'createAlbum', { title: 'Could not create album' });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8 max-w-6xl w-full mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl md:text-4xl font-bold tracking-tight flex items-center gap-2.5">
            <FolderHeart className="h-7 w-7 text-primary" />
            {user?.partnerUid ? 'Shared Albums' : 'My Photo Albums'}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {user?.partnerUid
              ? 'Organize trips, date nights, and favorite memories into private shared galleries.'
              : 'Organize trips, hangouts, and favorite memories into your personal photo galleries.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm" className="rounded-full">
            <Link href="/dashboard/feed">
              <Sparkles className="h-4 w-4 mr-1.5 text-primary" />
              Moments Feed
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            className="schmoopie-cta rounded-full px-5"
            onClick={() => setIsCreateOpen(true)}
          >
            <Plus className="h-4 w-4 mr-1.5" />
            New Album
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      ) : albums.length === 0 ? (
        <Card className="schmoopie-glass rounded-3xl border-dashed">
          <CardContent className="py-16 text-center space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <FolderHeart className="h-8 w-8" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <h3 className="font-headline text-2xl font-bold">
                {user?.partnerUid ? 'Create your first shared album' : 'Create your first photo album'}
              </h3>
              <p className="text-sm text-muted-foreground">
                Group photos from vacations, weekend getaways, anniversaries, or cozy nights at home.
              </p>
            </div>
            <Button
              type="button"
              className="schmoopie-cta rounded-full px-6"
              onClick={() => setIsCreateOpen(true)}
            >
              <Plus className="h-4 w-4 mr-1.5" />
              Create Photo Album
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {albums.map((album) => (
            <Link key={album.id} href={`/dashboard/albums/${album.id}`} className="group block">
              <Card className="schmoopie-glass overflow-hidden rounded-2xl h-full flex flex-col transition-all duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-2xl">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                  {album.coverPhotoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={album.coverPhotoUrl}
                      alt={album.title}
                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/20 via-muted/40 to-accent/15">
                      <ImageIcon className="h-12 w-12 text-primary/50" />
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-headline text-xl font-bold text-white truncate">
                        {album.title}
                      </h3>
                      {album.location && (
                        <p className="text-xs text-white/80 flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3 shrink-0" />
                          {album.location}
                        </p>
                      )}
                    </div>
                    <Badge className="shrink-0 rounded-full bg-black/60 text-white border-0 backdrop-blur-md tabular-nums text-[11px]">
                      {album.photoCount || 0} {(album.photoCount || 0) === 1 ? 'photo' : 'photos'}
                    </Badge>
                  </div>
                </div>
                {album.description && (
                  <CardContent className="p-4">
                    <p className="text-xs text-muted-foreground line-clamp-2">{album.description}</p>
                  </CardContent>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Create Album Modal */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
        <DialogContent className="sm:max-w-md bg-card border-primary/25 shadow-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline text-xl flex items-center gap-2">
              <FolderHeart className="h-5 w-5 text-primary" />
              New Photo Album
            </DialogTitle>
            <DialogDescription>
              Start a shared album that both you and your partner can add photos to.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateAlbum} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label htmlFor="album-title">Album Name</Label>
              <Input
                id="album-title"
                placeholder="e.g., Napa Valley Weekend, Date Nights 2026"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="album-location">Location (Optional)</Label>
              <Input
                id="album-location"
                placeholder="e.g., Napa, CA"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="album-desc">Description (Optional)</Label>
              <Textarea
                id="album-desc"
                placeholder="Notes about this trip or collection..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" className="rounded-full" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="schmoopie-cta rounded-full" disabled={isCreating}>
                {isCreating && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                Create Album
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
