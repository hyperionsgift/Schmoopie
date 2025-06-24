
import { AddRestaurantForm } from "@/components/restaurant/create-restaurant-form";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AddRestaurantPage() {
  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="flex items-center gap-4 mb-8">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/restaurants">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
            </Link>
        </Button>
        <h1 className="font-headline text-3xl font-bold tracking-tight">Add a New Restaurant</h1>
      </div>
      <div className="max-w-3xl mx-auto">
        <AddRestaurantForm />
      </div>
    </main>
  );
}
