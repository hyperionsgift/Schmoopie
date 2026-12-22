'use client';

import { useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2, Sparkles } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  setDoc,
  serverTimestamp,
  doc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { MovieList, type Movie } from '@/components/movie/movie-list';
import { MovieShowtimesModal } from '@/components/movie/movie-showtimes-modal';
import type { MovieTheaterInfo } from '@/app/actions/movie-theaters';
import { MovieSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { sendPartnerPushNotification } from '@/lib/notifications';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EditMovieForm } from '@/components/movie/edit-movie-form';

function sanitizeTheaterInfo(
  raw: Partial<MovieTheaterInfo> | null | undefined,
  fallbackTitle: string
): MovieTheaterInfo {
  const status =
    raw?.status === 'in_theaters' ||
    raw?.status === 'coming_soon' ||
    raw?.status === 'home' ||
    raw?.status === 'unknown'
      ? raw.status
      : 'unknown';

  const clean: MovieTheaterInfo = {
    status,
    canonicalTitle:
      typeof raw?.canonicalTitle === 'string' && raw.canonicalTitle.trim()
        ? raw.canonicalTitle.trim()
        : fallbackTitle,
    checkedAt:
      typeof raw?.checkedAt === 'string' && raw.checkedAt
        ? raw.checkedAt
        : new Date().toISOString(),
  };

  if (typeof raw?.releaseDate === 'string' && raw.releaseDate) {
    clean.releaseDate = raw.releaseDate;
  }
  if (typeof raw?.releaseDateLabel === 'string' && raw.releaseDateLabel) {
    clean.releaseDateLabel = raw.releaseDateLabel;
  }
  if (typeof raw?.runtimeMinutes === 'number' && Number.isFinite(raw.runtimeMinutes)) {
    clean.runtimeMinutes = raw.runtimeMinutes;
  }
  if (typeof raw?.overview === 'string' && raw.overview) {
    clean.overview = raw.overview;
  }
  if (typeof raw?.wikipediaUrl === 'string' && raw.wikipediaUrl) {
    clean.wikipediaUrl = raw.wikipediaUrl;
  }
  return clean;
}

async function fetchTheaterStatus(rawTitle: string): Promise<MovieTheaterInfo> {
  const title = rawTitle.trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch('/api/movies/theater-status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title }),
      signal: controller.signal,
    });
    if (!res.ok) {
      return sanitizeTheaterInfo(null, title);
    }
    const data = await res.json().catch(() => ({}));
    return sanitizeTheaterInfo(data?.theaterInfo, title);
  } catch {
    return sanitizeTheaterInfo(null, title);
  } finally {
    clearTimeout(timer);
  }
}

export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
  const [showtimesMovie, setShowtimesMovie] = useState<Movie | null>(null);
  const [checkingMovieId, setCheckingMovieId] = useState<string | null>(null);
  const { toast } = useToast();
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  const form = useForm<z.infer<typeof MovieSchema>>({
    resolver: zodResolver(MovieSchema),
    defaultValues: {
      title: '',
    },
  });

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setMovies([]);
      return;
    }

    const moviesQuery = query(collection(db, 'movies'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(
      moviesQuery,
      (snapshot) => {
        const moviesData = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Movie));
        moviesData.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        setMovies(moviesData);
      },
      (error) => {
        logAndToastError(error, 'fetchMovies', { title: 'Error fetching movies' });
        setMovies([]);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, isUserLoading, logAndToastError]);

  async function onSubmit(values: z.infer<typeof MovieSchema>) {
    if (!user) {
      toast({ variant: 'destructive', title: 'You must be logged in to add a movie.' });
      return;
    }
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    try {
      const cleanTitle = values.title.trim();
      const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];

      // Auto-detect whether the movie is currently in theaters, coming soon, or home/streaming.
      // Always resolves to a sanitized, non-undefined MovieTheaterInfo object via version-stable REST API.
      const theaterInfo = await fetchTheaterStatus(cleanTitle);

      const newMovieRef = doc(collection(db, 'movies'));
      await setDoc(newMovieRef, {
        title: cleanTitle,
        watched: false,
        theaterInfo,
        addedBy: user.name || user.email || user.phoneNumber || 'Partner',
        userId: user.uid,
        coupleId: user.coupleId ?? null,
        visibleTo,
        createdAt: serverTimestamp(),
      });

      if (user.partnerUid) {
        const senderLabel = user.name || user.email || user.phoneNumber || 'Your partner';
        await addDoc(collection(db, 'notifications'), {
          recipientUid: user.partnerUid,
          senderUid: user.uid,
          senderName: senderLabel,
          type: 'movie',
          message:
            theaterInfo.status === 'in_theaters'
              ? `added "${cleanTitle}" (In Theaters Now!) to the watchlist`
              : `added "${cleanTitle}" to the watchlist`,
          link: `/dashboard/movies`,
          isRead: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        sendPartnerPushNotification({
          title: `${senderLabel} added a movie 🎬`,
          body: cleanTitle,
          href: '/dashboard/movies',
        });
      }

      if (theaterInfo.status === 'in_theaters') {
        toast({
          title: '🍿 In Theaters Now!',
          description: `"${cleanTitle}" is playing in theaters—tap Showtimes & Tickets to pick a nearby cinema.`,
        });
      } else if (theaterInfo.status === 'coming_soon' && theaterInfo.releaseDateLabel) {
        toast({
          title: 'Movie Added (Coming Soon)',
          description: `"${cleanTitle}" opens ${theaterInfo.releaseDateLabel}.`,
        });
      } else {
        toast({
          title: 'Movie Added!',
          description: `"${cleanTitle}" has been added to your watchlist.`,
        });
      }

      form.reset();
    } catch (error) {
      logAndToastError(error, 'onSubmit:addMovie', { title: 'Failed to add movie' });
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  const handleCheckTheaterStatus = async (movie: Movie) => {
    setCheckingMovieId(movie.id);
    try {
      const theaterInfo = await fetchTheaterStatus(movie.title);
      await updateDoc(doc(db, 'movies', movie.id), { theaterInfo });
      if (theaterInfo.status === 'in_theaters') {
        toast({
          title: '🍿 In Theaters Now!',
          description: `"${movie.title}" is playing in theaters right now.`,
        });
      } else if (theaterInfo.status === 'coming_soon') {
        toast({
          title: 'Coming Soon to Theaters',
          description: theaterInfo.releaseDateLabel
            ? `Opens ${theaterInfo.releaseDateLabel}.`
            : 'Upcoming theatrical release detected.',
        });
      } else if (theaterInfo.status === 'home') {
        toast({
          title: 'Home / Streaming Release',
          description: theaterInfo.releaseDateLabel
            ? `"${movie.title}" originally released ${theaterInfo.releaseDateLabel}.`
            : `"${movie.title}" is not currently in wide theatrical release.`,
        });
      } else {
        toast({
          title: 'Could not confirm theatrical status',
          description: 'You can still click Find Showtimes to check local cinemas.',
        });
      }
    } catch (error) {
      logAndToastError(error, 'handleCheckTheaterStatus', {
        title: 'Could not check theater status',
      });
    } finally {
      setCheckingMovieId(null);
    }
  };

  const handleToggleWatched = async (id: string, currentWatched: boolean) => {
    const movieRef = doc(db, 'movies', id);
    try {
      await updateDoc(movieRef, {
        watched: !currentWatched,
      });
    } catch (error) {
      logAndToastError(error, 'handleToggleWatched', { title: 'Failed to update movie' });
    }
  };

  const handleDeleteMovie = async (id: string) => {
    const movieRef = doc(db, 'movies', id);
    try {
      await deleteDoc(movieRef);
      toast({ title: 'Movie removed from watchlist' });
    } catch (error) {
      logAndToastError(error, 'handleDeleteMovie', { title: 'Failed to delete movie' });
    }
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8 max-w-5xl w-full mx-auto">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="font-headline text-3xl font-bold tracking-tight">Movie Night</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Auto-detects movies currently in theaters with nearby cinemas, showtimes &amp; ticket links.
          </p>
        </div>
      </div>

      <Card className="schmoopie-glass rounded-2xl">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 font-headline text-xl">
            <Sparkles className="h-5 w-5 text-primary" />
            Add a New Movie
          </CardTitle>
          <CardDescription>
            We&apos;ll automatically check if it&apos;s playing in theaters right now.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col sm:flex-row items-stretch sm:items-start gap-3">
              <FormField
                control={form.control}
                name="title"
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <FormLabel className="sr-only">Movie Title</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="e.g., Dune: Part Three, Avengers: Doomsday, The Matrix..."
                        className="rounded-full bg-background/60"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="schmoopie-cta rounded-full px-6" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Checking...
                  </>
                ) : (
                  <>
                    <PlusCircle className="h-4 w-4 mr-2" />
                    Add Movie
                  </>
                )}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>

      {isUserLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
      ) : (
        <MovieList
          movies={movies}
          checkingMovieId={checkingMovieId}
          onToggleWatched={handleToggleWatched}
          onDelete={handleDeleteMovie}
          onEdit={setEditingMovie}
          onOpenShowtimes={setShowtimesMovie}
          onCheckTheaterStatus={handleCheckTheaterStatus}
        />
      )}

      <MovieShowtimesModal
        open={!!showtimesMovie}
        onOpenChange={(isOpen) => !isOpen && setShowtimesMovie(null)}
        movieTitle={showtimesMovie?.title || ''}
        theaterInfo={showtimesMovie?.theaterInfo}
      />

      <Dialog open={!!editingMovie} onOpenChange={(isOpen) => !isOpen && setEditingMovie(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Movie</DialogTitle>
            <DialogDescription>Update the movie title below.</DialogDescription>
          </DialogHeader>
          {editingMovie && (
            <EditMovieForm movie={editingMovie} onFinished={() => setEditingMovie(null)} />
          )}
        </DialogContent>
      </Dialog>
    </main>
  );
}
