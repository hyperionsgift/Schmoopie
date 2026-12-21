'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GlassWater, Heart, LayoutGrid, List, Loader2, MapPin, Search } from 'lucide-react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface Cocktail {
  id: string;
  cocktailName: string;
  venueName: string;
  locationCity?: string;
  locationState?: string;
  photoUrl?: string;
  createdAt: Timestamp;
  ratingsSummary?: {
    [userId: string]: {
      name: string;
      rating: number;
    };
  };
  userId: string;
  visibleTo: string[];
}

type SortOption = 'newest' | 'highest-rated' | 'name-asc';
type ViewMode = 'grid' | 'list';

function getAverageRating(summary?: Cocktail['ratingsSummary']): number {
  if (!summary) return 0;
  const entries = Object.values(summary);
  if (entries.length === 0) return 0;
  return entries.reduce((sum, item) => sum + (item.rating || 0), 0) / entries.length;
}

function isBothLoved(summary?: Cocktail['ratingsSummary']): boolean {
  if (!summary) return false;
  const entries = Object.values(summary);
  return entries.length >= 2 && entries.every((item) => item.rating >= 4.5);
}

export function CocktailList() {
  const [cocktails, setCocktails] = useState<Cocktail[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setCocktails([]);
      return;
    }

    const cocktailsQuery = query(
      collection(db, 'cocktails'),
      where('visibleTo', 'array-contains', user.uid)
    );

    const unsubscribe = onSnapshot(
      cocktailsQuery,
      (snapshot) => {
        const cocktailsData = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() } as Cocktail));
        setCocktails(cocktailsData);
      },
      (error) => {
        logAndToastError(error, 'fetchCocktails', { title: 'Error fetching cocktails' });
        setCocktails([]);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, isUserLoading, logAndToastError]);

  const filteredCocktails = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? cocktails.filter(
          (c) =>
            c.cocktailName.toLowerCase().includes(q) ||
            (c.venueName || '').toLowerCase().includes(q) ||
            (c.locationCity || '').toLowerCase().includes(q) ||
            (c.locationState || '').toLowerCase().includes(q)
        )
      : [...cocktails];

    list.sort((a, b) => {
      if (sortBy === 'highest-rated') {
        return getAverageRating(b.ratingsSummary) - getAverageRating(a.ratingsSummary);
      }
      if (sortBy === 'name-asc') {
        return a.cocktailName.localeCompare(b.cocktailName);
      }
      return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
    });
    return list;
  }, [cocktails, searchQuery, sortBy]);

  if (isUserLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (cocktails.length === 0) {
    return (
      <Card className="schmoopie-glass flex flex-col items-center justify-center rounded-2xl py-20 text-center">
        <GlassWater className="w-14 h-14 text-primary/50 mb-4" />
        <h3 className="text-xl font-semibold font-headline">Your cocktail log is empty.</h3>
        <p className="text-muted-foreground mt-2 text-sm">Log your first cocktail to get started!</p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search cocktails, venues, or cities..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 rounded-full bg-card/70"
          />
        </div>
        <div className="flex items-center gap-2">
          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
            <SelectTrigger className="w-full sm:w-[170px] rounded-full bg-card/70">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Newest First</SelectItem>
              <SelectItem value="highest-rated">Highest Rated</SelectItem>
              <SelectItem value="name-asc">Name (A–Z)</SelectItem>
            </SelectContent>
          </Select>

          <div className="inline-flex rounded-full border border-border/80 bg-card/70 p-0.5">
            <Button
              type="button"
              variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setViewMode('grid')}
              title="Gallery view"
            >
              <LayoutGrid className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant={viewMode === 'list' ? 'secondary' : 'ghost'}
              size="icon"
              className="h-8 w-8 rounded-full"
              onClick={() => setViewMode('list')}
              title="Table view"
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {filteredCocktails.length === 0 ? (
        <Card className="schmoopie-glass rounded-2xl py-16 text-center text-muted-foreground">
          No cocktails match &ldquo;{searchQuery}&rdquo;.
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredCocktails.map((cocktail) => {
            const bothLoved = isBothLoved(cocktail.ratingsSummary);
            const ratings = cocktail.ratingsSummary ? Object.entries(cocktail.ratingsSummary) : [];
            const location = [cocktail.locationCity, cocktail.locationState].filter(Boolean).join(', ');
            return (
              <Link key={cocktail.id} href={`/dashboard/cocktails/${cocktail.id}`} className="group block">
                <Card className="schmoopie-glass overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-2xl h-full flex flex-col">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                    {cocktail.photoUrl ? (
                      <Image
                        src={cocktail.photoUrl}
                        alt={cocktail.cocktailName}
                        fill
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-amber-500/20 via-primary/15 to-orange-500/15">
                        <GlassWater className="h-12 w-12 text-primary/60" />
                      </div>
                    )}
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-transparent" />

                    {location && (
                      <div className="absolute top-3 left-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-md">
                          <MapPin className="h-3 w-3" />
                          {location}
                        </span>
                      </div>
                    )}

                    {bothLoved && (
                      <div className="absolute top-3 right-3">
                        <span className="schmoopie-loved-badge shadow-md">
                          <Heart className="h-3 w-3 fill-current" />
                          Both Loved It
                        </span>
                      </div>
                    )}
                  </div>

                  <CardContent className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="font-headline text-lg font-bold leading-snug group-hover:text-primary transition-colors line-clamp-1">
                        {cocktail.cocktailName}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {cocktail.venueName}
                        {cocktail.createdAt ? ` · ${cocktail.createdAt.toDate().toLocaleDateString()}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
                      {ratings.length > 0 ? (
                        ratings.map(([uid, summary]) => (
                          <div
                            key={uid}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-xs"
                            title={`${summary.rating} out of 5 by ${summary.name}`}
                          >
                            <Avatar className="h-4 w-4 text-[10px]">
                              <AvatarFallback>
                                {(summary.name || '?').charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-semibold tabular-nums">
                              🍹 {summary.rating.toFixed(1)}
                            </span>
                          </div>
                        ))
                      ) : (
                        <span className="text-xs text-muted-foreground">No ratings yet</span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      ) : (
        <Card className="schmoopie-glass overflow-hidden rounded-2xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="hidden w-[90px] sm:table-cell">Image</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Our Ratings</TableHead>
                <TableHead className="hidden md:table-cell">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredCocktails.map((cocktail) => (
                <TableRow key={cocktail.id} className="hover:bg-muted/40">
                  <TableCell className="hidden sm:table-cell">
                    <Link href={`/dashboard/cocktails/${cocktail.id}`}>
                      {cocktail.photoUrl ? (
                        <Image
                          alt={cocktail.cocktailName}
                          className="aspect-square rounded-md object-cover"
                          height={72}
                          src={cocktail.photoUrl}
                          width={72}
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-md bg-primary/15 text-primary">
                          <GlassWater className="h-5 w-5" />
                        </div>
                      )}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <Link href={`/dashboard/cocktails/${cocktail.id}`} className="font-bold hover:text-primary">
                        {cocktail.cocktailName}
                      </Link>
                      {isBothLoved(cocktail.ratingsSummary) && (
                        <span className="schmoopie-loved-badge">
                          <Heart className="h-2.5 w-2.5 fill-current" />
                          Both Loved It
                        </span>
                      )}
                    </div>
                    <div className="text-sm text-muted-foreground">{cocktail.venueName}</div>
                    {(cocktail.locationCity || cocktail.locationState) && (
                      <div className="text-xs text-muted-foreground">
                        {[cocktail.locationCity, cocktail.locationState].filter(Boolean).join(', ')}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      {cocktail.ratingsSummary && Object.entries(cocktail.ratingsSummary).length > 0 ? (
                        Object.entries(cocktail.ratingsSummary).map(([userId, summary]) => (
                          <div key={userId} className="flex items-center gap-2 text-xs">
                            <Avatar className="h-5 w-5 text-[10px]">
                              <AvatarFallback>
                                {(summary.name || '?').charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <span className="font-semibold tabular-nums">
                              🍹 {summary.rating.toFixed(1)} / 5
                            </span>
                          </div>
                        ))
                      ) : (
                        <span className="text-muted-foreground text-xs">No ratings yet</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                    {cocktail.createdAt ? cocktail.createdAt.toDate().toLocaleDateString() : '...'}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </div>
  );
}
