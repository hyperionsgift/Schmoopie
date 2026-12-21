'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Clock,
  Film,
  Home,
  Loader2,
  Pencil,
  RefreshCw,
  Sparkles,
  Ticket,
  Trash2,
  User,
} from 'lucide-react';
import type { Timestamp } from 'firebase/firestore';
import type { MovieTheaterInfo } from '@/app/actions/movie-theaters';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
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

export interface Movie {
  id: string;
  title: string;
  watched?: boolean;
  addedBy: string;
  userId: string;
  createdAt: Timestamp;
  visibleTo: string[];
  theaterInfo?: MovieTheaterInfo | null;
}

interface MovieListProps {
  movies: Movie[];
  checkingMovieId?: string | null;
  onToggleWatched: (id: string, watched: boolean) => void;
  onDelete: (id: string) => void;
  onEdit: (movie: Movie) => void;
  onOpenShowtimes: (movie: Movie) => void;
  onCheckTheaterStatus: (movie: Movie) => void;
}

export function MovieList({
  movies,
  checkingMovieId,
  onToggleWatched,
  onDelete,
  onEdit,
  onOpenShowtimes,
  onCheckTheaterStatus,
}: MovieListProps) {
  if (movies.length === 0) {
    return (
      <Card className="schmoopie-glass rounded-2xl flex flex-col items-center justify-center py-20 text-center">
        <Film className="w-16 h-16 text-primary/40 mb-4" />
        <h3 className="text-xl font-semibold font-headline">Your watchlist is empty.</h3>
        <p className="text-muted-foreground mt-2 text-sm">
          Add a movie to check if it&apos;s in theaters and start your watchlist!
        </p>
      </Card>
    );
  }

  const sortedMovies = [...movies].sort((a, b) => {
    const watchedA = Boolean(a.watched);
    const watchedB = Boolean(b.watched);
    if (watchedA !== watchedB) return watchedA ? 1 : -1;
    // Bubble "In Theaters Now" unwatched movies to the top
    const inTheatersA = !watchedA && a.theaterInfo?.status === 'in_theaters';
    const inTheatersB = !watchedB && b.theaterInfo?.status === 'in_theaters';
    if (inTheatersA !== inTheatersB) return inTheatersA ? -1 : 1;
    return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
  });

  const toWatchCount = movies.filter((m) => !m.watched).length;
  const inTheatersCount = movies.filter(
    (m) => !m.watched && m.theaterInfo?.status === 'in_theaters'
  ).length;
  const watchedCount = movies.length - toWatchCount;

  return (
    <Card className="schmoopie-glass rounded-2xl">
      <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <CardTitle className="font-headline text-xl">Watchlist</CardTitle>
          <CardDescription>
            Movies currently in theaters are automatically detected with nearby showtimes &amp; tickets.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {inTheatersCount > 0 && (
            <Badge className="schmoopie-cta rounded-full border-0">
              <Ticket className="h-3 w-3 mr-1" />
              {inTheatersCount} in theaters
            </Badge>
          )}
          <Badge variant="outline" className="rounded-full">
            {toWatchCount} to watch
          </Badge>
          {watchedCount > 0 && (
            <Badge variant="secondary" className="rounded-full">
              {watchedCount} watched
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {sortedMovies.map((movie) => {
            const isWatched = Boolean(movie.watched);
            const info = movie.theaterInfo;
            const isInTheaters = info?.status === 'in_theaters';
            const isComingSoon = info?.status === 'coming_soon';
            const isHome = info?.status === 'home';
            const isChecking = checkingMovieId === movie.id;

            return (
              <div
                key={movie.id}
                className={cn(
                  'group flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl border transition-all',
                  isInTheaters && !isWatched
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-border/70 bg-background/40'
                )}
              >
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <Checkbox
                    id={`movie-${movie.id}`}
                    checked={isWatched}
                    onCheckedChange={() => onToggleWatched(movie.id, isWatched)}
                    className="mt-1"
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <label
                        htmlFor={`movie-${movie.id}`}
                        className={cn(
                          'font-headline font-semibold text-lg cursor-pointer leading-snug',
                          isWatched && 'line-through text-muted-foreground'
                        )}
                      >
                        {movie.title}
                      </label>

                      {isInTheaters && !isWatched && (
                        <Badge className="schmoopie-cta rounded-full border-0 text-[11px]">
                          <Sparkles className="h-3 w-3 mr-1" />
                          In Theaters Now
                        </Badge>
                      )}

                      {isComingSoon && !isWatched && (
                        <Badge variant="secondary" className="rounded-full text-[11px]">
                          <Calendar className="h-3 w-3 mr-1" />
                          {info?.releaseDateLabel ? `Opens ${info.releaseDateLabel}` : 'Coming Soon'}
                        </Badge>
                      )}

                      {isHome && !isWatched && (
                        <Badge variant="outline" className="rounded-full text-[11px] text-muted-foreground">
                          <Home className="h-3 w-3 mr-1" />
                          Home / Streaming
                        </Badge>
                      )}
                    </div>

                    {info?.overview && !isWatched && (
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                        {info.overview}
                      </p>
                    )}

                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
                      <div className="flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5" />
                        <span>Added by {movie.addedBy}</span>
                      </div>
                      {info?.releaseDateLabel && (
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Released {info.releaseDateLabel}</span>
                        </div>
                      )}
                      {info?.runtimeMinutes && (
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{info.runtimeMinutes} min</span>
                        </div>
                      )}
                      {!info?.releaseDateLabel && (
                        <div className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5" />
                          <span>
                            {movie.createdAt ? movie.createdAt.toDate().toLocaleDateString() : '...'}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto pl-7 sm:pl-0 shrink-0">
                  {!isWatched && (isInTheaters || isComingSoon) && (
                    <Button
                      type="button"
                      size="sm"
                      className="schmoopie-cta rounded-full h-8 px-3 text-xs font-semibold"
                      onClick={() => onOpenShowtimes(movie)}
                    >
                      <Ticket className="h-3.5 w-3.5 mr-1.5" />
                      Showtimes &amp; Tickets
                    </Button>
                  )}

                  {!isWatched && !isInTheaters && !isComingSoon && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full h-8 px-3 text-xs"
                      disabled={isChecking}
                      onClick={() =>
                        info ? onOpenShowtimes(movie) : onCheckTheaterStatus(movie)
                      }
                    >
                      {isChecking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      ) : info ? (
                        <Ticket className="h-3.5 w-3.5 mr-1.5" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5 mr-1.5" />
                      )}
                      {info ? 'Find Showtimes' : 'Check Theaters'}
                    </Button>
                  )}

                  {info && !isWatched && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-full text-muted-foreground hover:text-primary"
                      title="Re-check theater status"
                      disabled={isChecking}
                      onClick={() => onCheckTheaterStatus(movie)}
                    >
                      {isChecking ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="h-3.5 w-3.5" />
                      )}
                      <span className="sr-only">Re-check theater status</span>
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full"
                    onClick={() => onEdit(movie)}
                  >
                    <Pencil className="h-4 w-4" />
                    <span className="sr-only">Edit movie</span>
                  </Button>

                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full text-destructive/70 hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Delete movie</span>
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete this movie?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will permanently remove &ldquo;{movie.title}&rdquo; from your watchlist.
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
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
