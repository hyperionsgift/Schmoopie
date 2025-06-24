
'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, addDoc, serverTimestamp } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { MovieList, type Movie } from '@/components/movie/movie-list';
import { MovieSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useErrorLogger } from '@/hooks/use-error-logger';

export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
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
    if (isUserLoading || !user) {
      if (!isUserLoading) setMovies([]);
      return;
    }
    
    let moviesQuery;
    if (user.partnerUid) {
      moviesQuery = query(collection(db, 'movies'), where('userId', 'in', [user.uid, user.partnerUid]));
    } else {
      moviesQuery = query(collection(db, 'movies'), where('userId', '==', user.uid));
    }

    const unsubscribe = onSnapshot(moviesQuery, (snapshot) => {
      const moviesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Movie));
      moviesData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setMovies(moviesData);
    }, (error) => {
        logAndToastError(error, "fetchMovies", { title: 'Error fetching movies' });
        setMovies([]);
    });

    return () => unsubscribe();
  }, [user, isUserLoading, logAndToastError]);


  async function onSubmit(values: z.infer<typeof MovieSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a movie." });
        return;
    }
    setIsSubmitting(true);
    
    try {
        await addDoc(collection(db, "movies"), {
            title: values.title,
            addedBy: user.name || "Anonymous",
            userId: user.uid,
            coupleId: user.coupleId, 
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
        <MovieList movies={movies} />
      )}
    </main>
  );
}
