
'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useErrorLogger } from '@/hooks/use-error-logger';
import { MovieSchema } from '@/lib/schemas';
import type { Movie } from './movie-list';

interface EditMovieFormProps {
  movie: Movie;
  onFinished: () => void;
}

type FormValues = z.infer<typeof MovieSchema>;

export function EditMovieForm({ movie, onFinished }: EditMovieFormProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const logAndToastError = useErrorLogger();

  const form = useForm<FormValues>({
    resolver: zodResolver(MovieSchema),
    defaultValues: {
      title: movie.title,
    },
  });

  async function onSubmit(values: FormValues) {
    setIsSubmitting(true);
    const movieRef = doc(db, 'movies', movie.id);

    try {
      await updateDoc(movieRef, {
        title: values.title,
      });
      toast({ title: 'Movie updated!' });
      onFinished();
    } catch (error) {
      logAndToastError(error, 'updateMovie', {
        title: 'Failed to update movie',
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-4">
        <FormField
          control={form.control}
          name="title"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Movie Title</FormLabel>
              <FormControl>
                <Input {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onFinished}>
            Cancel
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting ? (
              <Loader2 className="animate-spin" />
            ) : (
              'Save Changes'
            )}
          </Button>
        </div>
      </form>
    </Form>
  );
}
