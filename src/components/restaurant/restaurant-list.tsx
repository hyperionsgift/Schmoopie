
"use client";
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
import { Button } from "@/components/ui/button";
import { ChevronRight, Utensils, Loader2, Star } from "lucide-react";
import { useState, useEffect } from "react";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import Image from "next/image";

interface Restaurant {
    id: string;
    venueName: string;
    locationCity?: string;
    locationState?: string;
    rating: number;
    photoUrl?: string;
    createdAt: Timestamp;
    userId: string;
}

export function RestaurantList() {
    const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
    const { user, isLoading: isUserLoading } = useUser();

    useEffect(() => {
        if (isUserLoading || !user) {
            if (!isUserLoading) setRestaurants([]);
            return;
        }

        let restaurantsQuery;
        if (user.coupleId) {
            restaurantsQuery = query(collection(db, 'restaurants'), where('coupleId', '==', user.coupleId));
        } else {
            restaurantsQuery = query(collection(db, 'restaurants'), where('userId', '==', user.uid));
        }

        const unsubscribe = onSnapshot(restaurantsQuery, (snapshot) => {
            const restaurantsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Restaurant));
            restaurantsData.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
            setRestaurants(restaurantsData);
        }, (error) => {
            console.error("Error fetching restaurants: ", error);
            setRestaurants([]);
        });

        return () => unsubscribe();
    }, [user, isUserLoading]);

    if (isUserLoading) {
        return (
            <div className="flex items-center justify-center py-20">
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        )
    }

    if (restaurants.length === 0) {
        return (
            <Card className="flex flex-col items-center justify-center py-20">
                <Utensils className="w-16 h-16 text-muted-foreground/50 mb-4" />
                <h3 className="text-xl font-semibold font-headline">Your restaurant log is empty.</h3>
                <p className="text-muted-foreground mt-2">Add your first restaurant to get started!</p>
            </Card>
        );
    }

    return (
        <Card>
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead className="hidden w-[100px] sm:table-cell">Image</TableHead>
                        <TableHead>Restaurant</TableHead>
                        <TableHead>Location</TableHead>
                        <TableHead>Our Rating</TableHead>
                        <TableHead className="w-[100px] text-right">Details</TableHead>
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {restaurants.map((restaurant) => (
                        <TableRow key={restaurant.id}>
                             <TableCell className="hidden sm:table-cell">
                                <Image
                                    alt={restaurant.venueName}
                                    className="aspect-square rounded-md object-cover"
                                    height="80"
                                    src={restaurant.photoUrl || "https://placehold.co/100x100.png"}
                                    width="80"
                                    data-ai-hint="restaurant food"
                                />
                            </TableCell>
                            <TableCell className="font-bold">{restaurant.venueName}</TableCell>
                            <TableCell>
                                {restaurant.locationCity || restaurant.locationState ? 
                                `${restaurant.locationCity || ''}${restaurant.locationCity && restaurant.locationState ? ', ' : ''}${restaurant.locationState || ''}` 
                                : 'N/A'}
                            </TableCell>
                            <TableCell>
                                <div className="flex items-center gap-1" title={`${restaurant.rating} out of 5`}>
                                    <Star className={`h-5 w-5 ${restaurant.rating > 0 ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                    <span>{restaurant.rating.toFixed(1)}</span>
                                </div>
                            </TableCell>
                            <TableCell className="text-right">
                                <Button asChild variant="outline" size="sm">
                                    <Link href={`/dashboard/food/${restaurant.id}`}>
                                        View
                                        <ChevronRight className="h-4 w-4 ml-2" />
                                    </Link>
                                </Button>
                            </TableCell>
                        </TableRow>
                    ))}
                </TableBody>
            </Table>
        </Card>
    );
}
