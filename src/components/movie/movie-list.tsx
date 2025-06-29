
'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Film, User, Calendar, Trash2, Pencil } from "lucide-react";
import type { Timestamp } from 'firebase/firestore';
import { Button } from "@/components/ui/button";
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
} from "@/components/ui/alert-dialog";


export interface Movie {
  id: string;
  title: string;
  addedBy: string;
  userId: string;
  createdAt: Timestamp;
  visibleTo: string[];
}

interface MovieListProps {
  movies: Movie[];
  onDelete: (id: string) => void;
  onEdit: (movie: Movie) => void;
}

export function MovieList({ movies, onDelete, onEdit }: MovieListProps) {
  if (movies.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20 text-center">
        <Film className="w-16 h-16 text-muted-foreground/50 mb-4" />
        <h3 className="text-xl font-semibold font-headline">Your watchlist is empty.</h3>
        <p className="text-muted-foreground mt-2">Add a movie to get started!</p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Watchlist</CardTitle>
        <CardDescription>A shared list of movies to watch together.</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {movies.map((movie) => (
            <div key={movie.id} className="group flex items-center gap-4 p-4 border rounded-lg">
              <Film className="w-6 h-6 text-primary mt-1 flex-shrink-0" />
              <div className="flex-1">
                <p className="font-semibold text-lg">{movie.title}</p>
                <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 mt-1">
                    <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" />
                        <span>Added by {movie.addedBy}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{movie.createdAt ? movie.createdAt.toDate().toLocaleDateString() : '...'}</span>
                    </div>
                </div>
              </div>
              <div className="flex items-center ml-auto opacity-0 group-hover:opacity-100 transition-opacity">
                <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onEdit(movie)}>
                  <Pencil className="h-4 w-4" />
                  <span className="sr-only">Edit movie</span>
                </Button>
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive/70 hover:text-destructive">
                      <Trash2 className="h-4 w-4" />
                      <span className="sr-only">Delete movie</span>
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Delete this movie?</AlertDialogTitle>
                      <AlertDialogDescription>
                        This will permanently remove "{movie.title}" from your watchlist.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Cancel</AlertDialogCancel>
                      <AlertDialogAction onClick={() => onDelete(movie.id)}>
                        Delete
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
