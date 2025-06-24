
'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Film, User, Calendar } from "lucide-react";
import type { Timestamp } from 'firebase/firestore';

export interface Movie {
  id: string;
  title: string;
  addedBy: string;
  createdAt: Timestamp;
  visibleTo: string[];
}

interface MovieListProps {
  movies: Movie[];
}

export function MovieList({ movies }: MovieListProps) {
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
            <div key={movie.id} className="flex items-start gap-4 p-4 border rounded-lg">
              <Film className="w-6 h-6 text-primary mt-1" />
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
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
