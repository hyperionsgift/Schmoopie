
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

export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isDataLoading, setIsDataLoading] = useState(true);
  const { toast } = useToast();
  const { user, isLoading: isUserLoading } = useUser();

  const form = useForm<z.infer<typeof MovieSchema>>({
    resolver: zodResolver(MovieSchema),
    defaultValues: {
      title: '',
    },
  });
  
  useEffect(() => {
    if (isUserLoading) return;
    if (!user) {
      setIsDataLoading(false);
      return;
    }
    
    let uidsToQuery = [user.uid];
    if (user.partnerUid) {
      uidsToQuery.push(user.partnerUid);
    }
    
    const moviesQuery = query(
      collection(db, 'movies'),
      where('userId', 'in', uidsToQuery)
    );

    const unsubscribe = onSnapshot(moviesQuery, (snapshot) => {
      const moviesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Movie));
      moviesData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setMovies(moviesData);
      setIsDataLoading(false);
    }, (error) => {
        console.error("Error fetching movies: ", error);
        toast({ variant: 'destructive', title: 'Error fetching movies' });
        setIsDataLoading(false);
    });

    return () => unsubscribe();
  }, [user, isUserLoading, toast]);


  async function onSubmit(values: z.infer<typeof MovieSchema>) {
    if (!user) {
        toast({ variant: "destructive", title: "You must be logged in to add a movie." });
        return;
    }
    setIsLoading(true);
    
    try {
        await addDoc(collection(db, "movies"), {
            title: values.title,
            addedBy: user.name || "Anonymous",
            userId: user.uid,
            coupleId: user.coupleId, // Keep coupleId for potential future rule optimizations
            createdAt: serverTimestamp(),
        });
        
        toast({
            title: "Movie Added!",
            description: `"${values.title}" has been added to your watchlist.`,
        });
        
        form.reset();

    } catch (error) {
        console.error("Error adding movie: ", error);
        toast({ variant: 'destructive', title: 'Failed to add movie' });
    } finally {
        setIsLoading(false);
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
                    <Button type="submit" disabled={isLoading}>
                        {isLoading ? (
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
      
       {isDataLoading || isUserLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
      ) : (
        <MovieList movies={movies} />
      )}
    </main>
  );
}
