import Image from "next/image";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Wine } from "lucide-react";

// Mock data, to be replaced with Firestore data
const mockWines = [
  {
    id: "1",
    wineName: "Chateau Montelena Chardonnay",
    winery: "Chateau Montelena",
    vintage: 2021,
    rating: 4.5,
    photoUrl: "https://placehold.co/100x150.png",
    addedAt: "May 10, 2024",
  },
  {
    id: "2",
    wineName: "Caymus Cabernet Sauvignon",
    winery: "Caymus Vineyards",
    vintage: 2020,
    rating: 5,
    photoUrl: "https://placehold.co/100x150.png",
    addedAt: "April 22, 2024",
  },
  {
    id: "3",
    wineName: "Whispering Angel Rosé",
    winery: "Château d'Esclans",
    vintage: 2022,
    rating: 4.0,
    photoUrl: "https://placehold.co/100x150.png",
    addedAt: "March 15, 2024",
  },
];

export function WineList() {
  // In a real app, you would fetch this data from Firestore.
  const wines = mockWines;

  if (wines.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20">
          <Wine className="w-16 h-16 text-muted-foreground/50 mb-4" />
          <h3 className="text-xl font-semibold font-headline">Your wine catalog is empty.</h3>
          <p className="text-muted-foreground mt-2">Add your first wine to get started!</p>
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
            <TableHead>Name & Winery</TableHead>
            <TableHead>Vintage</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {wines.map((wine) => (
            <TableRow key={wine.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={wine.wineName}
                  className="aspect-[2/3] rounded-md object-cover"
                  height="96"
                  src={wine.photoUrl}
                  width="64"
                  data-ai-hint="wine bottle"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{wine.wineName}</div>
                <div className="text-sm text-muted-foreground">
                  {wine.winery}
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="outline">{wine.vintage}</Badge>
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-1" title={`${wine.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(wine.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      🍷
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {wine.addedAt}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
