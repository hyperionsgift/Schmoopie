import Image from "next/image";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card } from "@/components/ui/card";
import { GlassWater } from "lucide-react";

// Mock data, to be replaced with Firestore data
const mockCocktails = [
  {
    id: "1",
    cocktailName: "Espresso Martini",
    venueName: "The Aviary",
    rating: 5,
    photoUrl: "https://placehold.co/100x150.png",
    addedAt: "May 12, 2024",
  },
  {
    id: "2",
    cocktailName: "Spicy Margarita",
    venueName: "The Broken Shaker",
    rating: 4.5,
    photoUrl: "https://placehold.co/100x150.png",
    addedAt: "April 28, 2024",
  },
];

export function CocktailList() {
  // In a real app, you would fetch this data from Firestore.
  const cocktails = mockCocktails;

  if (cocktails.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20">
          <GlassWater className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">Your cocktail log is empty.</h3>
          <p className="text-muted-foreground mt-2">Add your first cocktail to get started!</p>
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
            <TableHead>Name & Venue</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {cocktails.map((cocktail) => (
            <TableRow key={cocktail.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={cocktail.cocktailName}
                  className="aspect-[2/3] rounded-md object-cover"
                  height="96"
                  src={cocktail.photoUrl}
                  width="64"
                  data-ai-hint="cocktail glass"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{cocktail.cocktailName}</div>
                <div className="text-sm text-muted-foreground">
                  {cocktail.venueName}
                </div>
              </TableCell>
              <TableCell>
                 <div className="flex items-center gap-1" title={`${cocktail.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(cocktail.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      🍹
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {cocktail.addedAt}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
