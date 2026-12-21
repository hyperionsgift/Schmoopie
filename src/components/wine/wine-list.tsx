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
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Search, Wine as WineIcon } from "lucide-react";
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { useErrorLogger } from '@/hooks/use-error-logger';

interface Wine {
    id: string;
    wineName: string;
    winery: string;
    vintage: string;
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

function getAverageRating(summary?: Wine['ratingsSummary']): number {
  if (!summary) return 0;
  const entries = Object.values(summary);
  if (entries.length === 0) return 0;
  return entries.reduce((sum, item) => sum + (item.rating || 0), 0) / entries.length;
}

export function WineList() {
  const [wines, setWines] = useState<Wine[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('newest');
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user?.uid) {
      if (!isUserLoading) setWines([]);
      return;
    }

    const winesQuery = query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(winesQuery, (snapshot) => {
      const winesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Wine));
      setWines(winesData);
    }, (error) => {
        logAndToastError(error, "fetchWines", { title: "Error fetching wines" });
        setWines([]);
    });

    return () => unsubscribe();
  }, [user?.uid, isUserLoading, logAndToastError]);

  const filteredWines = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? wines.filter(
          (w) =>
            w.wineName.toLowerCase().includes(q) ||
            (w.winery || '').toLowerCase().includes(q) ||
            (w.vintage || '').toLowerCase().includes(q)
        )
      : [...wines];

    list.sort((a, b) => {
      if (sortBy === 'highest-rated') {
        return getAverageRating(b.ratingsSummary) - getAverageRating(a.ratingsSummary);
      }
      if (sortBy === 'name-asc') {
        return a.wineName.localeCompare(b.wineName);
      }
      return (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0);
    });
    return list;
  }, [wines, searchQuery, sortBy]);

  if (isUserLoading) {
    return (
        <div className="flex items-center justify-center py-20">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
    );
  }

  if (wines.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20">
          <WineIcon className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">Your wine catalog is empty.</h3>
          <p className="text-muted-foreground mt-2">Add your first wine to get started!</p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search wines, wineries, or vintages..."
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
              <TableHead>Name &amp; Winery</TableHead>
              <TableHead>Vintage</TableHead>
              <TableHead>Our Ratings</TableHead>
              <TableHead className="hidden md:table-cell">Added</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredWines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                  No wines match &ldquo;{searchQuery}&rdquo;.
                </TableCell>
              </TableRow>
            ) : (
              filteredWines.map((wine) => (
                <TableRow key={wine.id} className="hover:bg-muted/50">
                  <TableCell className="hidden sm:table-cell">
                    <Link href={`/dashboard/wines/${wine.id}`}>
                      {wine.photoUrl ? (
                        <Image
                          alt={wine.wineName}
                          className="aspect-[2/3] rounded-md object-cover"
                          height={96}
                          src={wine.photoUrl}
                          width={64}
                        />
                      ) : (
                        <div className="flex h-24 w-16 items-center justify-center rounded-md bg-primary/10 text-primary">
                          <WineIcon className="h-6 w-6" />
                        </div>
                      )}
                    </Link>
                  </TableCell>
                  <TableCell className="font-medium">
                    <Link href={`/dashboard/wines/${wine.id}`} className="font-bold hover:underline">
                        {wine.wineName}
                    </Link>
                    <div className="text-sm text-muted-foreground">
                      {wine.winery}
                    </div>
                  </TableCell>
                  <TableCell>
                    {wine.vintage ? <Badge variant="outline">{wine.vintage}</Badge> : <span className="text-muted-foreground text-xs">NV</span>}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-2">
                        {wine.ratingsSummary && Object.entries(wine.ratingsSummary).length > 0 ? (
                            Object.entries(wine.ratingsSummary).map(([userId, summary]) => (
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
                                            🍷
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
                    {wine.createdAt ? wine.createdAt.toDate().toLocaleDateString() : '...'}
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
