
'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp, doc, updateDoc, deleteDoc } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { MovieList, type Movie } from '@/components/movie/movie-list';
import { MovieSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EditMovieForm } from '@/components/movie/edit-movie-form';


export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingMovie, setEditingMovie] = useState<Movie | null>(null);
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

    const unsubscribe = onSnapshot(moviesQuery, (snapshot) => {
      const moviesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Movie));
      moviesData.sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      setMovies(moviesData);
    }, (error) => {
        logAndToastError(error, "fetchMovies", { title: 'Error fetching movies' });
        setMovies([]);
    });

    return () => unsubscribe();
  }, [user?.uid, isUserLoading, logAndToastError]);


  async function onSubmit(values: z.infer<typeof MovieSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a movie." });
        return;
    }
    setIsSubmitting(true);
    
    try {
        const visibleTo = user.partnerUid ? [user.uid, user.partnerUid] : [user.uid];
        
        await addDoc(collection(db, "movies"), {
            title: values.title,
            watched: false,
            addedBy: user.name || user.email,
            userId: user.uid,
            coupleId: user.coupleId, 
            visibleTo,
            createdAt: serverTimestamp(),
        });
        
        if (user.partnerUid) {
            await addDoc(collection(db, "notifications"), {
                recipientUid: user.partnerUid,
                senderUid: user.uid,
                senderName: user.name || user.email,
                type: "movie",
                message: `added "${values.title}" to the watchlist`,
                link: `/dashboard/movies`,
                isRead: false,
                createdAt: serverTimestamp(),
            });
        }
        
        toast({
            title: "Movie Added!",
            description: `"${values.title}" has been added to your watchlist.`,
        });
        
        form.reset();

    } catch (error) {
        logAndToastError(error, 'onSubmit:addMovie', { title: 'Failed to add movie' });
    } finally {
        setIsSubmitting(false);
    }
  }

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
      logAndToastError(error, "handleDeleteMovie", { title: 'Failed to delete movie' });
    }
  };

  return (
    <main className="flex-1 p-4 md:p-8 space-y-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Movie Watchlist</h1>
      </div>

      <Card>
        <CardHeader>
            <CardTitle>Add a New Movie</CardTitle>
            <CardDescription>Quickly add a movie you want to watch together.</CardDescription>
        </CardHeader>
        <CardContent>
            <Form {...form}>
                <form onSubmit={form.handleSubmit(onSubmit)} className="flex items-start gap-4">
                    <FormField
                        control={form.control}
                        name="title"
                        render={({ field }) => (
                            <FormItem className="flex-1">
                            <FormLabel className="sr-only">Movie Title</FormLabel>
                            <FormControl>
                                <Input placeholder="e.g., The Matrix" {...field} />
                            </FormControl>
                            <FormMessage />
                            </FormItem>
                        )}
                    />
                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? (
                            <Loader2 className="animate-spin" />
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
          onToggleWatched={handleToggleWatched}
          onDelete={handleDeleteMovie}
          onEdit={setEditingMovie}
        />
      )}
      <Dialog open={!!editingMovie} onOpenChange={(isOpen) => !isOpen && setEditingMovie(null)}>
          <DialogContent>
              <DialogHeader>
                  <DialogTitle>Edit Movie</DialogTitle>
                  <DialogDescription>
                      Update the movie title below.
                  </DialogDescription>
              </DialogHeader>
              {editingMovie && (
                  <EditMovieForm 
                      movie={editingMovie}
                      onFinished={() => setEditingMovie(null)}
                  />
              )}
          </DialogContent>
      </Dialog>
    </main>
  );
}
