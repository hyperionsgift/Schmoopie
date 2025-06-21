import { AddCocktailForm } from "@/components/cocktail/add-cocktail-form";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function AddCocktailPage() {
  return (
    <main className="flex-1 p-4 md:p-8">
      <div className="flex items-center gap-4 mb-8">
        <Button asChild variant="outline" size="icon" className="h-8 w-8">
            <Link href="/dashboard/cocktails">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back</span>
            </Link>
        </Button>
        <h1 className="font-headline text-3xl font-bold tracking-tight">Log a New Cocktail</h1>
      </div>
      <div className="max-w-3xl mx-auto">
        <AddCocktailForm />
      </div>
    </main>
  );
}
