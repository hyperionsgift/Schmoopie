'use client';
import { AddFoodForm } from "@/components/food/add-food-form";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useParams } from "next/navigation";

export default function AddDishToRestaurantPage() {
    const params = useParams();
    const restaurantName = Array.isArray(params.name) ? params.name[0] : String(params.name);
    const decodedName = decodeURIComponent(restaurantName);

  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="flex items-center gap-4 mb-8">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/food">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
            </Link>
        </Button>
        <h1 className="font-headline text-3xl font-bold tracking-tight">Add Dish to {decodedName}</h1>
      </div>
      <div className="max-w-3xl mx-auto">
        <AddFoodForm venueName={decodedName} />
      </div>
    </main>
  );
}
