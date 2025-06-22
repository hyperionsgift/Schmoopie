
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
import { Card } from "@/components/ui/card";
import { Loader2, GlassWater } from "lucide-react";
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, orderBy, type Timestamp } from 'firebase/firestore';

interface Cocktail {
    id: string;
    cocktailName: string;
    venueName: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
}

export function CocktailList() {
  const [cocktails, setCocktails] = useState<Cocktail[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { user, isLoading: isUserLoading } = useUser();

  useEffect(() => {
    if (isUserLoading) return;
    if (!user) {
      setIsLoading(false);
      return;
    }
    
    let uidsToQuery = [user.uid];
    if (user.partnerUid) {
      uidsToQuery.push(user.partnerUid);
    }
    
    const cocktailsQuery = query(
      collection(db, 'cocktails'),
      where('userId', 'in', uidsToQuery)
    );

    const unsubscribe = onSnapshot(cocktailsQuery, (snapshot) => {
      const cocktailsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Cocktail));
      cocktailsData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
      setCocktails(cocktailsData);
      setIsLoading(false);
    }, (error) => {
        console.error("Error fetching cocktails: ", error);
        setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user, isUserLoading]);

  if (isLoading || isUserLoading) {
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
            <TableHead>Name & Venue</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cocktails.map((cocktail) => (
            <TableRow key={cocktail.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={cocktail.cocktailName}
                  className="aspect-[2/3] rounded-md object-cover"
                  height="96"
                  src={cocktail.photoUrl || "https://placehold.co/100x150.png"}
                  width="64"
                  data-ai-hint="cocktail glass"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{cocktail.cocktailName}</div>
                <div className="text-sm text-muted-foreground">
                  {cocktail.venueName}
                </div>
              </TableCell>
              <TableCell>
                 <div className="flex items-center gap-1" title={`${cocktail.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(cocktail.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      🍹
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {cocktail.createdAt.toDate().toLocaleDateString()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
