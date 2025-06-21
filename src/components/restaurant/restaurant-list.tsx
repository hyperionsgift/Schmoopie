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
import { ChevronRight, Utensils } from "lucide-react";

// Mock data, to be replaced with Firestore data
const mockFood = [
  {
    id: "1",
    dishName: "Alinea's Edible Helium Balloon",
    venueName: "Alinea",
    rating: 5,
    photoUrl: "https://placehold.co/150x100.png",
    addedAt: "May 5, 2024",
  },
  {
    id: "2",
    dishName: "Deep Dish Pizza",
    venueName: "Giordano's",
    rating: 4.0,
    photoUrl: "https://placehold.co/150x100.png",
    addedAt: "April 1, 2024",
  },
    {
    id: "3",
    dishName: "Hot Dog",
    venueName: "Giordano's",
    rating: 3.0,
    photoUrl: "https://placehold.co/150x100.png",
    addedAt: "April 1, 2024",
  },
];

interface Restaurant {
    name: string;
    averageRating: number;
    dishCount: number;
}

export function RestaurantList() {
    const foodItems = mockFood;

    const restaurants = foodItems.reduce((acc, dish) => {
        if (!acc[dish.venueName]) {
            acc[dish.venueName] = { name: dish.venueName, totalRating: 0, dishCount: 0 };
        }
        acc[dish.venueName].totalRating += dish.rating;
        acc[dish.venueName].dishCount++;
        return acc;
    }, {} as Record<string, {name: string, totalRating: number, dishCount: number}>);

    const restaurantList: Restaurant[] = Object.values(restaurants).map(r => ({
        name: r.name,
        averageRating: r.dishCount > 0 ? r.totalRating / r.dishCount : 0,
        dishCount: r.dishCount
    })).sort((a,b) => a.name.localeCompare(b.name));

  if (restaurantList.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20">
          <Utensils className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">Your restaurant log is empty.</h3>
          <p className="text-muted-foreground mt-2">Add your first dish to get started!</p>
      </Card>
    );
  }

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Restaurant</TableHead>
            <TableHead>Dishes Logged</TableHead>
            <TableHead>Average Rating</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {restaurantList.map((restaurant) => (
            <TableRow key={restaurant.name}>
              <TableCell className="font-bold">{restaurant.name}</TableCell>
              <TableCell>{restaurant.dishCount}</TableCell>
              <TableCell>
                <div className="flex items-center gap-2" title={`${restaurant.averageRating.toFixed(1)} out of 5`}>
                  <span>{restaurant.averageRating.toFixed(1)}</span>
                  <span className="text-amber-400">⭐</span>
                </div>
              </TableCell>
              <TableCell>
                <Button asChild variant="outline" size="icon">
                  <Link href={`/dashboard/restaurants/${encodeURIComponent(restaurant.name)}`}>
                    <ChevronRight className="h-4 w-4" />
                    <span className="sr-only">View Restaurant</span>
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
