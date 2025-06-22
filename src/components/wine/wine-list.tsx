
'use client';

import { useState, useEffect } from 'react';
import Image from "next/image";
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
import { collection, query, where, onSnapshot, Timestamp } from 'firebase/firestore';

interface Wine {
    id: string;
    wineName: string;
    winery: string;
    vintage: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
}

export function WineList() {
  const [wines, setWines] = useState<Wine[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { user } = useUser();

  useEffect(() => {
    if (!user) {
      // If there's no user, we might not want to query at all,
      // or wait until the user object is available.
      // For now, let's just stop loading and show an empty list.
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    
    // If the user is paired, fetch wines for the couple. Otherwise, fetch for the individual user.
    const winesQuery = user.coupleId
      ? query(
          collection(db, 'wines'),
          where('coupleId', '==', user.coupleId)
        )
      : query(
          collection(db, 'wines'),
          where('userId', '==', user.uid)
        );

    const unsubscribe = onSnapshot(winesQuery, (snapshot) => {
      const winesData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Wine));
      winesData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setWines(winesData);
      setIsLoading(false);
    }, (error) => {
        console.error("Error fetching wines: ", error);
        setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user]);

  if (isLoading) {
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
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {wines.map((wine) => (
            <TableRow key={wine.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={wine.wineName}
                  className="aspect-[2/3] rounded-md object-cover"
                  height="96"
                  src={wine.photoUrl || "https://placehold.co/100x150.png"}
                  width="64"
                  data-ai-hint="wine bottle"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{wine.wineName}</div>
                <div className="text-sm text-muted-foreground">
                  {wine.winery}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="outline">{wine.vintage}</Badge>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-1" title={`${wine.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(wine.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      🍷
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {wine.createdAt.toDate().toLocaleDateString()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
