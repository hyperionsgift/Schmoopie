'use client';

import { useState, useEffect, useMemo } from 'react';
import Image from "next/image";
import Link from 'next/link';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, GlassWater, Search } from "lucide-react";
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
        }
    }
    userId: string;
    visibleTo: string[];
}

type SortOption = 'newest' | 'highest-rated' | 'name-asc';

function getAverageRating(summary?: Cocktail['ratingsSummary']): number {
  if (!summary) return 0;
  const entries = Object.values(summary);
  if (entries.length === 0) return 0;
  return entries.reduce((sum, item) => sum + (item.rating || 0), 0) / entries.length;
}

export function CocktailList() {
  const [cocktails, setCocktails] = useState<Cocktail[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setCocktails([]);
      return;
    }

    const cocktailsQuery = query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(cocktailsQuery, (snapshot) => {
      const cocktailsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cocktail));
      setCocktails(cocktailsData);
    }, (error) => {
        logAndToastError(error, "fetchCocktails", { title: "Error fetching cocktails" });
        setCocktails([]);
    });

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
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
    );
  }

  if (cocktails.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20">
          <GlassWater className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">Your cocktail log is empty.</h3>
          <p className="text-muted-foreground mt-2">Add your first cocktail to get started!</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search cocktails, venues, or cities..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortOption)}>
          <SelectTrigger className="w-full sm:w-[180px]">
            <SelectValue placeholder="Sort by" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">Newest First</SelectItem>
            <SelectItem value="highest-rated">Highest Rated</SelectItem>
            <SelectItem value="name-asc">Name (A–Z)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <Card>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="hidden w-[100px] sm:table-cell">
                Image
              </TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Our Ratings</TableHead>
              <TableHead className="hidden md:table-cell">Added</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCocktails.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="py-12 text-center text-muted-foreground">
                  No cocktails match &ldquo;{searchQuery}&rdquo;.
                </TableCell>
              </TableRow>
            ) : (
              filteredCocktails.map((cocktail) => (
                <TableRow key={cocktail.id} className="hover:bg-muted/50">
                  <TableCell className="hidden sm:table-cell">
                    <Link href={`/dashboard/cocktails/${cocktail.id}`}>
                      {cocktail.photoUrl ? (
                        <Image
                          alt={cocktail.cocktailName}
                          className="aspect-square rounded-md object-cover"
                          height={80}
                          src={cocktail.photoUrl}
                          width={80}
                        />
                      ) : (
                        <div className="flex h-20 w-20 items-center justify-center rounded-md bg-primary/10 text-primary">
                          <GlassWater className="h-6 w-6" />
                        </div>
                      )}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link href={`/dashboard/cocktails/${cocktail.id}`} className="font-bold hover:underline">
                      {cocktail.cocktailName}
                    </Link>
                    <div className="text-sm text-muted-foreground">
                      {cocktail.venueName}
                    </div>
                     {(cocktail.locationCity || cocktail.locationState) && (
                      <div className="text-xs text-muted-foreground">
                          {cocktail.locationCity}{cocktail.locationCity && cocktail.locationState && ', '}{cocktail.locationState}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                     <div className="flex flex-col gap-2">
                        {cocktail.ratingsSummary && Object.entries(cocktail.ratingsSummary).length > 0 ? (
                            Object.entries(cocktail.ratingsSummary).map(([userId, summary]) => (
                                <div key={userId} className="flex items-center gap-2">
                                    <Avatar className="h-6 w-6 text-xs">
                                        <AvatarFallback>{(summary.name || '?').charAt(0).toUpperCase()}</AvatarFallback>
                                    </Avatar>
                                    <div className="flex items-center gap-1" title={`${summary.rating} out of 5 by ${summary.name}`}>
                                        {Array.from({ length: 5 }, (_, i) => (
                                        <span
                                            key={i}
                                            className={
                                            i < Math.round(summary.rating)
                                                ? "text-amber-400"
                                                : "opacity-30"
                                            }
                                        >
                                            🍹
                                        </span>
                                        ))}
                                        <span className="text-xs font-semibold text-muted-foreground tabular-nums">({summary.rating.toFixed(1)})</span>
                                    </div>
                                </div>
                            ))
                        ) : (
                            <span className='text-muted-foreground text-xs'>No ratings yet</span>
                        )}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {cocktail.createdAt ? cocktail.createdAt.toDate().toLocaleDateString() : '...'}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </Card>
    </div>
  );
}
