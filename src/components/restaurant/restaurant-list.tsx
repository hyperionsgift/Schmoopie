'use client';

import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ChevronRight,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Search,
  Star,
  Utensils,
} from 'lucide-react';
import { useState, useEffect, useMemo } from 'react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import Image from 'next/image';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface Restaurant {
  id: string;
  venueName: string;
  locationCity?: string;
  locationState?: string;
  photoUrl?: string;
  createdAt: Timestamp;
  userId: string;
  visibleTo: string[];
  reviews?: {
    [key: string]: {
      userName: string;
      rating: number;
      notes?: string;
    };
  };
}

type SortOption = 'newest' | 'highest-rated' | 'name-asc';
type ViewMode = 'grid' | 'list';

function getAverageRating(reviews?: Restaurant['reviews']): number {
  if (!reviews) return 0;
  const entries = Object.values(reviews);
  if (entries.length === 0) return 0;
  return entries.reduce((sum, item) => sum + (item.rating || 0), 0) / entries.length;
}

function isBothLoved(reviews?: Restaurant['reviews']): boolean {
  if (!reviews) return false;
  const entries = Object.values(reviews);
  return entries.length >= 2 && entries.every((item) => item.rating >= 4.5);
}

export function RestaurantList() {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setRestaurants([]);
      return;
    }

    const restaurantsQuery = query(
      collection(db, 'restaurants'),
      where('visibleTo', 'array-contains', user.uid)
    );

    const unsubscribe = onSnapshot(
      restaurantsQuery,
      (snapshot) => {
        const restaurantsData = snapshot.docs.map(
          (doc) => ({ id: doc.id, ...doc.data() } as Restaurant)
        );
        setRestaurants(restaurantsData);
      },
      (error) => {
        logAndToastError(error, 'fetchRestaurants', { title: 'Error fetching restaurants' });
        setRestaurants([]);
      }
    );

    return () => unsubscribe();
  }, [user?.uid, isUserLoading, logAndToastError]);

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? restaurants.filter(
          (r) =>
            r.venueName.toLowerCase().includes(q) ||
            (r.locationCity || '').toLowerCase().includes(q) ||
            (r.locationState || '').toLowerCase().includes(q)
        )
      : [...restaurants];

    list.sort((a, b) => {
      if (sortBy === 'highest-rated') {
        return getAverageRating(b.reviews) - getAverageRating(a.reviews);
      }
      if (sortBy === 'name-asc') {
        return a.venueName.localeCompare(b.venueName);
      }
      return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
    });
    return list;
  }, [restaurants, searchQuery, sortBy]);

  if (isUserLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  if (restaurants.length === 0) {
    return (
      <Card className="schmoopie-glass flex flex-col items-center justify-center rounded-2xl py-20 text-center">
        <Utensils className="w-14 h-14 text-primary/50 mb-4" />
        <h3 className="text-xl font-semibold font-headline">Your restaurant log is empty.</h3>
        <p className="text-muted-foreground mt-2 text-sm">Add your first restaurant to get started!</p>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search restaurants or cities..."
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

      {filteredRestaurants.length === 0 ? (
        <Card className="schmoopie-glass rounded-2xl py-16 text-center text-muted-foreground">
          No restaurants match &ldquo;{searchQuery}&rdquo;.
        </Card>
      ) : viewMode === 'grid' ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredRestaurants.map((restaurant) => {
            const bothLoved = isBothLoved(restaurant.reviews);
            const reviews = restaurant.reviews ? Object.entries(restaurant.reviews) : [];
            const location = [restaurant.locationCity, restaurant.locationState]
              .filter(Boolean)
              .join(', ');
            return (
              <Link key={restaurant.id} href={`/dashboard/food/${restaurant.id}`} className="group block">
                <Card className="schmoopie-glass overflow-hidden rounded-2xl transition-all duration-300 hover:-translate-y-1 hover:border-primary/50 hover:shadow-2xl h-full flex flex-col">
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                    {restaurant.photoUrl ? (
                      <Image
                        src={restaurant.photoUrl}
                        alt={restaurant.venueName}
                        fill
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-emerald-500/20 via-primary/15 to-amber-500/15">
                        <Utensils className="h-12 w-12 text-primary/60" />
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
                        {restaurant.venueName}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">
                        {location || 'Location not set'}
                        {restaurant.createdAt
                          ? ` · ${restaurant.createdAt.toDate().toLocaleDateString()}`
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-border/60">
                      {reviews.length > 0 ? (
                        reviews.map(([uid, review]) => (
                          <div
                            key={uid}
                            className="inline-flex items-center gap-1.5 rounded-full bg-muted/60 px-2.5 py-1 text-xs"
                            title={`${review.rating} out of 5 by ${review.userName}`}
                          >
                            <Avatar className="h-4 w-4 text-[10px]">
                              <AvatarFallback>
                                {(review.userName || '?').charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            <span className="font-semibold tabular-nums">
                              {review.rating.toFixed(1)}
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
                <TableHead>Restaurant</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Our Ratings</TableHead>
                <TableHead className="w-[100px] text-right">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredRestaurants.map((restaurant) => (
                <TableRow key={restaurant.id} className="hover:bg-muted/40">
                  <TableCell className="hidden sm:table-cell">
                    <Link href={`/dashboard/food/${restaurant.id}`}>
                      {restaurant.photoUrl ? (
                        <Image
                          alt={restaurant.venueName}
                          className="aspect-square rounded-md object-cover"
                          height={72}
                          src={restaurant.photoUrl}
                          width={72}
                        />
                      ) : (
                        <div className="flex h-16 w-16 items-center justify-center rounded-md bg-primary/15 text-primary">
                          <Utensils className="h-5 w-5" />
                        </div>
                      )}
                    </Link>
                  </TableCell>
                  <TableCell className="font-bold">
                    <div className="flex items-center gap-2">
                      <Link href={`/dashboard/food/${restaurant.id}`} className="hover:text-primary">
                        {restaurant.venueName}
                      </Link>
                      {isBothLoved(restaurant.reviews) && (
                        <span className="schmoopie-loved-badge">
                          <Heart className="h-2.5 w-2.5 fill-current" />
                          Both Loved It
                        </span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {[restaurant.locationCity, restaurant.locationState].filter(Boolean).join(', ') || 'N/A'}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1.5">
                      {restaurant.reviews && Object.keys(restaurant.reviews).length > 0 ? (
                        Object.entries(restaurant.reviews).map(([userId, review]) => (
                          <div key={userId} className="flex items-center gap-2 text-xs">
                            <Avatar className="h-5 w-5 text-[10px]">
                              <AvatarFallback>
                                {(review.userName || '?').charAt(0).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                            <span className="font-semibold tabular-nums">
                              {review.rating.toFixed(1)} / 5
                            </span>
                          </div>
                        ))
                      ) : (
                        <span className="text-muted-foreground text-xs">No ratings yet</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button asChild variant="outline" size="sm" className="rounded-full">
                      <Link href={`/dashboard/food/${restaurant.id}`}>
                        View
                        <ChevronRight className="h-4 w-4 ml-1" />
                      </Link>
                    </Button>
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
