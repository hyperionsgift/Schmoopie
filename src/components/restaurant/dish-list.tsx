
'use client';

import Image from "next/image";
import Link from "next/link";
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
import { Avatar, AvatarFallback } from "../ui/avatar";

interface Food {
    id: string;
    dishName: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
    addedBy: string;
    userId: string;
}

interface GroupedDish {
    dishName: string;
    photoUrl?: string;
    experiences: Food[];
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
        setFoodItems(foodsData);
        setIsLoading(false);
    }, (error) => {
        console.error(`Error fetching dishes for ${restaurantName}: `, error);
        setIsLoading(false);
    });

    return () => unsubscribe();
  }, [user, restaurantName]);


    const groupedDishes = foodItems.reduce((acc, dish) => {
        const key = dish.dishName;
        if (!acc[key]) {
            acc[key] = {
                dishName: dish.dishName,
                experiences: [],
                photoUrl: dish.photoUrl,
            };
        }
        acc[key].experiences.push(dish);
        if (dish.photoUrl) {
            acc[key].photoUrl = dish.photoUrl;
        }
        return acc;
    }, {} as Record<string, GroupedDish>);

    const dishList = Object.values(groupedDishes).sort((a, b) => {
        const lastA = Math.max(...a.experiences.map(e => e.createdAt?.toMillis() ?? 0));
        const lastB = Math.max(...b.experiences.map(e => e.createdAt?.toMillis() ?? 0));
        return lastB - lastA;
    });

  if (isLoading) {
    return (
        <div className="flex items-center justify-center py-20">
            <Loader2 className="h-16 w-16 animate-spin text-primary" />
        </div>
    )
  }

  if (dishList.length === 0) {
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
            <TableHead>Ratings</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {dishList.map((dish) => (
            <TableRow key={dish.dishName}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={dish.dishName}
                  className="aspect-video rounded-md object-cover"
                  height="64"
                  src={dish.photoUrl || "https://placehold.co/150x100.png"}
                  width="96"
                  data-ai-hint="food dish"
                />
              </TableCell>
              <TableCell className="font-medium">
                 <Link href={`/dashboard/restaurants/${encodeURIComponent(restaurantName)}/${encodeURIComponent(dish.dishName)}`} className="font-bold hover:underline">
                    {dish.dishName}
                </Link>
              </TableCell>
              <TableCell>
                <div className="flex flex-col gap-2">
                    {dish.experiences.map(exp => (
                        <div key={exp.id} className="flex items-center gap-2">
                             <Avatar className="h-6 w-6 text-xs">
                                <AvatarFallback>{(exp.addedBy || '?').charAt(0).toUpperCase()}</AvatarFallback>
                            </Avatar>
                            <div className="flex items-center gap-1" title={`${exp.rating} out of 5 by ${exp.addedBy}`}>
                                {Array.from({ length: 5 }, (_, i) => (
                                <span
                                    key={i}
                                    className={
                                    i < Math.round(exp.rating)
                                        ? "text-amber-400"
                                        : "text-gray-300"
                                    }
                                >
                                    ⭐
                                </span>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
