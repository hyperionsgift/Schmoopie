'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useUser } from '@/context/user-context';
import { db, storage } from '@/lib/firebase';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  writeBatch,
  type Timestamp,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import {
  ArrowLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  MapPin,
  Share2,
  Star,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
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
import { CameraCaptureModal } from '@/components/shared/camera-capture-modal';

interface AlbumDoc {
  id: string;
  title: string;
  description?: string;
  location?: string;
  coverPhotoUrl?: string | null;
  photoCount: number;
  visibleTo: string[];
}

interface AlbumPhoto {
  id: string;
  photoUrl: string;
  caption?: string;
  uploadedBy: string;
  createdAt?: Timestamp;
}

export default function AlbumDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, isLoading: isUserLoading } = useUser();
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();
  const albumId = String(params.albumId || '');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isDeletingAlbumRef = useRef(false);

  const [album, setAlbum] = useState<AlbumDoc | null>(null);
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [captionDraft, setCaptionDraft] = useState('');
  const [isSharingToFeed, setIsSharingToFeed] = useState(false);

  useEffect(() => {
    if (!albumId) return;
    const unsub = onSnapshot(
      doc(db, 'albums', albumId),
      (snap) => {
        if (snap.exists()) {
          setAlbum({ id: snap.id, ...snap.data() } as AlbumDoc);
          setIsLoading(false);
        } else if (!isDeletingAlbumRef.current) {
          toast({ variant: 'destructive', title: 'Album not found' });
          router.push('/dashboard/albums');
        }
      },
      (err) => {
        if (!isDeletingAlbumRef.current) {
          logAndToastError(err, 'fetchAlbumDetail', { title: 'Could not load album' });
        }
        setIsLoading(false);
      }
    );
    return () => unsub();
  }, [albumId, router, toast, logAndToastError]);

  useEffect(() => {
    if (!albumId) return;
    const unsub = onSnapshot(
      query(collection(db, 'albums', albumId, 'photos')),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() } as AlbumPhoto))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setPhotos(list);
      },
      () => {}
    );
    return () => unsub();
  }, [albumId]);

  const activePhoto = activeIndex !== null ? photos[activeIndex] ?? null : null;

  useEffect(() => {
    if (activePhoto) {
      setCaptionDraft(activePhoto.caption || '');
    }
  }, [activePhoto]);

  const uploadAlbumFiles = async (files: File[]) => {
    if (files.length === 0 || !user?.uid || !album) return;

    setIsUploading(true);
    try {
      let firstUrl: string | null = null;
      for (const file of files) {
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const ref = storageRef(
          storage,
          `albums/${user.uid}/${album.id}/${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${safeName}`
        );
        await uploadBytes(ref, file);
        const url = await getDownloadURL(ref);
        if (!firstUrl) firstUrl = url;

        await addDoc(collection(db, 'albums', album.id, 'photos'), {
          photoUrl: url,
          caption: '',
          uploadedBy: user.name || user.email || 'Partner',
          userId: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'albums', album.id), {
        photoCount: increment(files.length),
        ...(!album.coverPhotoUrl && firstUrl ? { coverPhotoUrl: firstUrl } : {}),
        updatedAt: serverTimestamp(),
      });

      toast({
        title: `Added ${files.length} ${files.length === 1 ? 'Photo' : 'Photos'}!`,
      });
    } catch (err) {
      logAndToastError(err, 'uploadAlbumPhotos', { title: 'Could not upload photos' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    await uploadAlbumFiles(files);
  };

  const handleSaveCaption = async () => {
    if (!activePhoto || !album) return;
    try {
      await updateDoc(doc(db, 'albums', album.id, 'photos', activePhoto.id), {
        caption: captionDraft.trim(),
      });
      toast({ title: 'Caption saved' });
    } catch (err) {
      logAndToastError(err, 'savePhotoCaption', { title: 'Could not save caption' });
    }
  };

  const handleSetCover = async (photoUrl: string) => {
    if (!album) return;
    try {
      await updateDoc(doc(db, 'albums', album.id), {
        coverPhotoUrl: photoUrl,
        updatedAt: serverTimestamp(),
      });
      toast({ title: 'Album cover updated!' });
    } catch (err) {
      logAndToastError(err, 'setAlbumCover', { title: 'Could not update cover' });
    }
  };

  const handleSharePhotoToFeed = async (photo: AlbumPhoto) => {
    if (!user?.uid || !album) return;
    setIsSharingToFeed(true);
    try {
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
      await addDoc(collection(db, 'posts'), {
        authorUid: user.uid,
        authorName: user.name || user.email || 'Partner',
        authorPhotoUrl: user.profilePictureUrl || null,
        caption: photo.caption || `From our "${album.title}" album`,
        photoUrls: [photo.photoUrl],
        tag: 'Throwback',
        location: album.location || null,
        albumId: album.id,
        albumTitle: album.title,
        reactions: {},
        commentCount: 0,
        userId: user.uid,
        coupleId: user.coupleId ?? null,
        visibleTo,
        createdAt: serverTimestamp(),
      });
      toast({ title: 'Shared to Moments Feed!' });
    } catch (err) {
      logAndToastError(err, 'shareAlbumPhotoToFeed', { title: 'Could not share to feed' });
    } finally {
      setIsSharingToFeed(false);
    }
  };

  const handleDeletePhoto = async (photo: AlbumPhoto) => {
    if (!album) return;
    try {
      await deleteDoc(doc(db, 'albums', album.id, 'photos', photo.id));
      await updateDoc(doc(db, 'albums', album.id), {
        photoCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      setActiveIndex(null);
      toast({ title: 'Photo removed' });
    } catch (err) {
      logAndToastError(err, 'deleteAlbumPhoto', { title: 'Could not delete photo' });
    }
  };

  const handleDeleteAlbum = async () => {
    if (!album) return;
    isDeletingAlbumRef.current = true;
    try {
      const snap = await getDocs(collection(db, 'albums', album.id, 'photos'));
      const batch = writeBatch(db);
      snap.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(doc(db, 'albums', album.id));
      await batch.commit();
      toast({ title: 'Album deleted' });
      router.push('/dashboard/albums');
    } catch (err) {
      isDeletingAlbumRef.current = false;
      logAndToastError(err, 'deleteAlbum', { title: 'Could not delete album' });
    }
  };

  if (isLoading || isUserLoading || !album) {
    return (
      <main className="flex-1 p-8 flex items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </main>
    );
  }

  return (
    <main className="flex-1 p-4 md:p-8 space-y-6 max-w-6xl w-full mx-auto">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={handleUploadPhotos}
      />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <Button asChild variant="outline" size="icon" className="h-9 w-9 rounded-full mt-0.5">
            <Link href="/dashboard/albums">
              <ArrowLeft className="h-4 w-4" />
              <span className="sr-only">Back to Albums</span>
            </Link>
          </Button>
          <div>
            <h1 className="font-headline text-2xl sm:text-3xl font-bold tracking-tight">
              {album.title}
            </h1>
            <p className="text-sm text-muted-foreground flex flex-wrap items-center gap-2 mt-0.5">
              <span>{photos.length} {photos.length === 1 ? 'photo' : 'photos'}</span>
              {album.location && (
                <span className="inline-flex items-center gap-1">
                  · <MapPin className="h-3.5 w-3.5" /> {album.location}
                </span>
              )}
            </p>
            {album.description && (
              <p className="text-xs text-muted-foreground mt-1 max-w-xl">{album.description}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-full px-4"
            onClick={() => setIsCameraOpen(true)}
            disabled={isUploading}
          >
            <Camera className="h-4 w-4 mr-1.5 text-primary" />
            Take Photo
          </Button>
          <Button
            type="button"
            size="sm"
            className="schmoopie-cta rounded-full px-5"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
          >
            {isUploading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <ImagePlus className="h-4 w-4 mr-1.5" />
            )}
            {isUploading ? 'Uploading...' : 'Add Photos'}
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" size="icon" className="h-9 w-9 rounded-full">
                <Trash2 className="h-4 w-4" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete &ldquo;{album.title}&rdquo;?</AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently removes this album and its {photos.length} photos.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={handleDeleteAlbum}>Delete Album</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      </div>

      {photos.length === 0 ? (
        <Card className="schmoopie-glass rounded-3xl border-dashed">
          <CardContent className="py-16 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
              <ImagePlus className="h-7 w-7" />
            </div>
            <p className="font-headline text-xl font-bold">No photos in this album yet</p>
            <Button
              type="button"
              className="schmoopie-cta rounded-full px-6"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
            >
              Upload Photos
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {photos.map((photo, idx) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              className="group relative aspect-square overflow-hidden rounded-2xl border border-border/70 bg-muted/30"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.photoUrl}
                alt={photo.caption || `Album photo ${idx + 1}`}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              {photo.caption && (
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2.5 text-left">
                  <p className="text-[11px] text-white line-clamp-1">{photo.caption}</p>
                </div>
              )}
            </button>
          ))}
        </div>
      )}

      {/* Lightbox Modal */}
      <Dialog open={activePhoto !== null} onOpenChange={(o) => !o && setActiveIndex(null)}>
        <DialogContent className="sm:max-w-4xl bg-card border-primary/25 shadow-2xl p-4 sm:p-5 space-y-4">
          <DialogTitle className="sr-only">Album Photo Viewer</DialogTitle>
          {activePhoto && (
            <>
              <div className="relative flex items-center justify-center bg-black/80 rounded-2xl overflow-hidden min-h-[320px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={activePhoto.photoUrl}
                  alt={activePhoto.caption || 'Album photo'}
                  className="max-h-[65vh] w-full object-contain"
                />
                {activeIndex !== null && activeIndex > 0 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="absolute left-3 rounded-full bg-black/60 text-white hover:bg-black/80"
                    onClick={() => setActiveIndex(activeIndex - 1)}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                )}
                {activeIndex !== null && activeIndex < photos.length - 1 && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon"
                    className="absolute right-3 rounded-full bg-black/60 text-white hover:bg-black/80"
                    onClick={() => setActiveIndex(activeIndex + 1)}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={captionDraft}
                  onChange={(e) => setCaptionDraft(e.target.value)}
                  placeholder="Add a caption for this memory..."
                  className="flex-1 rounded-full"
                />
                <Button type="button" variant="outline" size="sm" className="rounded-full" onClick={handleSaveCaption}>
                  Save Caption
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs"
                    onClick={() => handleSetCover(activePhoto.photoUrl)}
                  >
                    <Star className="h-3.5 w-3.5 mr-1.5 text-amber-400" />
                    Set as Cover
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="rounded-full text-xs"
                    disabled={isSharingToFeed}
                    onClick={() => handleSharePhotoToFeed(activePhoto)}
                  >
                    {isSharingToFeed ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                    ) : (
                      <Share2 className="h-3.5 w-3.5 mr-1.5 text-primary" />
                    )}
                    Share to Feed
                  </Button>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="rounded-full text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  onClick={() => handleDeletePhoto(activePhoto)}
                >
                  <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                  Delete Photo
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <CameraCaptureModal
        open={isCameraOpen}
        onOpenChange={setIsCameraOpen}
        onCapture={(file) => uploadAlbumFiles([file])}
        title="Add Photo to Album"
        description={`Snap a photo straight into "${album?.title || 'your album'}".`}
      />
    </main>
  );
}
