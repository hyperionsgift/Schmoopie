
import { EditRestaurantForm } from "@/components/restaurant/edit-restaurant-form";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function EditRestaurantPage() {
  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="flex items-center gap-4 mb-8">
        <h1 className="font-headline text-3xl font-bold tracking-tight">Edit Restaurant</h1>
      </div>
      <div className="max-w-3xl mx-auto">
        <EditRestaurantForm />
      </div>
    </main>
  );
}
