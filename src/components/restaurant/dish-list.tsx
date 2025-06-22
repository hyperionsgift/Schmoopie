'use client';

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
import { useState, useEffect } from 'react';
import { useUser } from '@/context/user-context';
import { db } from '@/lib/firebase';
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import { Loader2, Utensils } from 'lucide-react';

interface Food {
    id: string;
    dishName: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
}

export function DishList({ restaurantName }: { restaurantName: string }) {
  const [foodItems, setFoodItems] = useState<Food[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const { user } = useUser();

  useEffect(() => {
    if (!user) {
        setIsLoading(false);
        return;
    }

    setIsLoading(true);

    const baseQueryConstraints = [
        where('venueName', '==', restaurantName),
    ];
    
    const foodsQuery = user.coupleId
        ? query(
            collection(db, 'foods'),
            where('coupleId', '==', user.coupleId),
            ...baseQueryConstraints
            )
        : query(
            collection(db, 'foods'),
            where('userId', '==', user.uid),
            ...baseQueryConstraints
            );

    const unsubscribe = onSnapshot(foodsQuery, (snapshot) => {
        const foodsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Food));
        foodsData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setFoodItems(foodsData);
        setIsLoading(false);
    }, (error) => {
        console.error(`Error fetching dishes for ${restaurantName}: `, error);
        setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user, restaurantName]);


  if (isLoading) {
    return (
        <div className="flex items-center justify-center py-20">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
    )
  }

  if (foodItems.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20 text-center">
          <Utensils className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">No dishes logged for {restaurantName} yet.</h3>
          <p className="text-muted-foreground mt-2">Add your first dish to get started!</p>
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
            <TableHead>Dish</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {foodItems.map((food) => (
            <TableRow key={food.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={food.dishName}
                  className="aspect-video rounded-md object-cover"
                  height="64"
                  src={food.photoUrl || "https://placehold.co/150x100.png"}
                  width="96"
                  data-ai-hint="food dish"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{food.dishName}</div>
              </TableCell>
              <TableCell>
                 <div className="flex items-center gap-1" title={`${food.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(food.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      ⭐
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {food.createdAt.toDate().toLocaleDateString()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
