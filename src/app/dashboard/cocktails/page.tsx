import { Button } from "@/components/ui/button";
import { PlusCircle } from "lucide-react";
import Link from "next/link";
import { CocktailList } from "@/components/cocktail/cocktail-list";

export default function CocktailsPage() {
  return (
    <main className="flex flex-1 flex-col gap-4 p-4 md:gap-8 md:p-8">
      <div className="flex items-center">
        <h1 className="font-headline text-3xl font-bold">Cocktail Log</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild>
            <Link href="/dashboard/cocktails/add">
              <PlusCircle className="h-4 w-4 mr-2" />
              Add Cocktail
            </Link>
          </Button>
        </div>
      </div>
      <CocktailList />
    </main>
  );
}
