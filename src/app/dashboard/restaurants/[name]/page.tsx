'use client';
import { Button } from "@/components/ui/button";
import { ArrowLeft, PlusCircle } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DishList } from "@/components/restaurant/dish-list";

export default function RestaurantDetailPage() {
    const params = useParams();
    const restaurantName = decodeURIComponent(Array.isArray(params.name) ? params.name[0] : String(params.name));

  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
      <div className="flex items-center gap-4">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/food">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back to Restaurants</span>
            </Link>
        </Button>
        <h1 className="font-headline text-3xl font-bold">{restaurantName}</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild>
            <Link href={`/dashboard/restaurants/${params.name}/add`}>
              <PlusCircle className="h-4 w-4 mr-2" />
              Add Dish
            </Link>
          </Button>
        </div>
      </div>
      <DishList restaurantName={restaurantName} />
    </main>
  );
}
