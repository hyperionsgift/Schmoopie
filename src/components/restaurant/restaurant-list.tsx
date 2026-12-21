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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChevronRight, Utensils, Loader2, Search, Star } from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { useUser } from "@/context/user-context";
import { db } from "@/lib/firebase";
import { collection, query, where, onSnapshot, type Timestamp } from 'firebase/firestore';
import Image from "next/image";
import { Avatar, AvatarFallback } from "../ui/avatar";
import { useErrorLogger } from "@/hooks/use-error-logger";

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
        }
    }
}

type SortOption = 'newest' | 'highest-rated' | 'name-asc';

function getAverageRating(reviews?: Restaurant['reviews']): number {
    if (!reviews) return 0;
    const entries = Object.values(reviews);
    if (entries.length === 0) return 0;
    return entries.reduce((sum, item) => sum + (item.rating || 0), 0) / entries.length;
}

export function RestaurantList() {
    const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<SortOption>('newest');
    const { user, isLoading: isUserLoading } = useUser();
    const logAndToastError = useErrorLogger();

    useEffect(() => {
        if (isUserLoading || !user?.uid) {
            if (!isUserLoading) setRestaurants([]);
            return;
        }

        const restaurantsQuery = query(collection(db, 'restaurants'), where('visibleTo', 'array-contains', user.uid));

        const unsubscribe = onSnapshot(restaurantsQuery, (snapshot) => {
            const restaurantsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Restaurant));
            setRestaurants(restaurantsData);
        }, (error) => {
            logAndToastError(error, "fetchRestaurants", { title: "Error fetching restaurants" });
            setRestaurants([]);
        });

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
                <Loader2 className="h-16 w-16 animate-spin text-primary" />
            </div>
        );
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
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 max-w-sm">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                        placeholder="Search restaurants or cities..."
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
                            <TableHead className="hidden w-[100px] sm:table-cell">Image</TableHead>
                            <TableHead>Restaurant</TableHead>
                            <TableHead>Location</TableHead>
                            <TableHead>Our Ratings</TableHead>
                            <TableHead className="w-[100px] text-right">Details</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filteredRestaurants.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5} className="py-12 text-center text-muted-foreground">
                                    No restaurants match &ldquo;{searchQuery}&rdquo;.
                                </TableCell>
                            </TableRow>
                        ) : (
                            filteredRestaurants.map((restaurant) => (
                                <TableRow key={restaurant.id} className="hover:bg-muted/50">
                                     <TableCell className="hidden sm:table-cell">
                                        <Link href={`/dashboard/food/${restaurant.id}`}>
                                            {restaurant.photoUrl ? (
                                                <Image
                                                    alt={restaurant.venueName}
                                                    className="aspect-square rounded-md object-cover"
                                                    height={80}
                                                    src={restaurant.photoUrl}
                                                    width={80}
                                                />
                                            ) : (
                                                <div className="flex h-20 w-20 items-center justify-center rounded-md bg-primary/10 text-primary">
                                                    <Utensils className="h-6 w-6" />
                                                </div>
                                            )}
                                        </Link>
                                    </TableCell>
                                    <TableCell className="font-bold">
                                        <Link href={`/dashboard/food/${restaurant.id}`} className="hover:underline">
                                            {restaurant.venueName}
                                        </Link>
                                    </TableCell>
                                    <TableCell>
                                        {restaurant.locationCity || restaurant.locationState ? 
                                        `${restaurant.locationCity || ''}${restaurant.locationCity && restaurant.locationState ? ', ' : ''}${restaurant.locationState || ''}` 
                                        : 'N/A'}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex flex-col gap-2">
                                            {restaurant.reviews && Object.keys(restaurant.reviews).length > 0 ? (
                                                Object.entries(restaurant.reviews).map(([userId, review]) => (
                                                    <div key={userId} className="flex items-center gap-2">
                                                        <Avatar className="h-6 w-6 text-xs">
                                                            <AvatarFallback>{(review.userName || '?').charAt(0).toUpperCase()}</AvatarFallback>
                                                        </Avatar>
                                                        <div className="flex items-center gap-1" title={`${review.rating} out of 5 by ${review.userName}`}>
                                                            {Array.from({ length: 5 }, (_, i) => (
                                                                <Star key={i} className={`h-4 w-4 ${i < Math.round(review.rating) ? "text-amber-400 fill-amber-400" : "text-gray-300"}`} />
                                                            ))}
                                                            <span className="text-xs font-semibold text-muted-foreground tabular-nums">({review.rating.toFixed(1)})</span>
                                                        </div>
                                                    </div>
                                                ))
                                            ) : (
                                                <span className='text-muted-foreground text-xs'>No ratings yet</span>
                                            )}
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
                            ))
                        )}
                    </TableBody>
                </Table>
            </Card>
        </div>
    );
}
