'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import { PlusCircle, Loader2 } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { MovieList, type Movie } from '@/components/movie/movie-list';
import { MovieSchema } from '@/lib/schemas';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';

// Mock data, to be replaced with Firestore data
const initialMovies: Movie[] = [
  {
    id: "1",
    title: "Dune: Part Two",
    addedBy: "Partner B",
    addedAt: "May 12, 2024",
  },
  {
    id: "2",
    title: "The Holdovers",
    addedBy: "Partner A",
    addedAt: "May 5, 2024",
  },
   {
    id: "3",
    title: "Past Lives",
    addedBy: "Partner B",
    addedAt: "April 28, 2024",
  },
].sort((a, b) => new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime());


export default function MoviesPage() {
  const [movies, setMovies] = useState<Movie[]>(initialMovies);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const form = useForm<z.infer<typeof MovieSchema>>({
    resolver: zodResolver(MovieSchema),
    defaultValues: {
      title: '',
    },
  });

  async function onSubmit(values: z.infer<typeof MovieSchema>) {
    setIsLoading(true);
    // Simulate API call to add movie
    await new Promise(resolve => setTimeout(resolve, 500));
    
    const newMovie: Movie = {
        id: crypto.randomUUID(),
        title: values.title,
        addedBy: "You", // Placeholder for current user
        addedAt: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }),
    };

    setMovies(prevMovies => [newMovie, ...prevMovies]);
    
    toast({
        title: "Movie Added!",
        description: `"${values.title}" has been added to your watchlist.`,
    });
    
    form.reset();
    setIsLoading(false);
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
      
      <MovieList movies={movies} />
    </main>
  );
}
