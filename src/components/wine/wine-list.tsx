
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
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Loader2, Wine as WineIcon } from "lucide-react";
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

export function WineList() {
  const [wines, setWines] = useState<Wine[]>([]);
  const { user, isLoading: isUserLoading } = useUser();
  const logAndToastError = useErrorLogger();

  useEffect(() => {
    if (isUserLoading || !user) {
      if (!isUserLoading) setWines([]);
      return;
    }

    const winesQuery = query(collection(db, 'wines'), where('visibleTo', 'array-contains', user.uid));

    const unsubscribe = onSnapshot(winesQuery, (snapshot) => {
      const winesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Wine));
      winesData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setWines(winesData);
    }, (error) => {
        logAndToastError(error, "fetchWines", { title: "Error fetching wines" });
        setWines([]);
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
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="hidden w-[100px] sm:table-cell">
              Image
            </TableHead>
            <TableHead>Name & Winery</TableHead>
            <TableHead>Vintage</TableHead>
            <TableHead>Our Ratings</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {wines.map((wine) => (
            <TableRow key={wine.id} className="hover:bg-muted/50">
              <TableCell className="hidden sm:table-cell">
                <Link href={`/dashboard/wines/${wine.id}`}>
                  <Image
                    alt={wine.wineName}
                    className="aspect-[2/3] rounded-md object-cover"
                    height="96"
                    src={wine.photoUrl || "https://placehold.co/100x150.png"}
                    width="64"
                    data-ai-hint="wine bottle"
                  />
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
                <Badge variant="outline">{wine.vintage}</Badge>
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
                                            : "text-gray-300"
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
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
