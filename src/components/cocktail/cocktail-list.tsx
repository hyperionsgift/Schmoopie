
'use client';

import { useState, useEffect } from 'react';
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
import { Loader2, GlassWater } from "lucide-react";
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

export function CocktailList() {
  const [cocktails, setCocktails] = useState<Cocktail[]>([]);
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user) {
      if (!isUserLoading) setCocktails([]);
      return;
    }

    const cocktailsQuery = query(collection(db, 'cocktails'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(cocktailsQuery, (snapshot) => {
      const cocktailsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cocktail));
      cocktailsData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setCocktails(cocktailsData);
    }, (error) => {
        logAndToastError(error, "fetchCocktails", { title: "Error fetching cocktails" });
        setCocktails([]);
    });

    return () => unsubscribe();
  }, [user, isUserLoading, logAndToastError]);

  if (isUserLoading) {
    return (
        <div className="flex items-center justify-center py-20">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
    )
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
          {cocktails.map((cocktail) => (
            <TableRow key={cocktail.id} className="hover:bg-muted/50">
              <TableCell className="hidden sm:table-cell">
                <Link href={`/dashboard/cocktails/${cocktail.id}`}>
                  <Image
                    alt={cocktail.cocktailName}
                    className="aspect-square rounded-md object-cover"
                    height="80"
                    src={cocktail.photoUrl || "https://placehold.co/100x100.png"}
                    width="80"
                    data-ai-hint="cocktail glass"
                  />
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
                                            : "text-gray-300"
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
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
