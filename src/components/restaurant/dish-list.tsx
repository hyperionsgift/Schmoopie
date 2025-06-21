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

export function DishList({ restaurantName }: { restaurantName: string }) {
  // In a real app, you would fetch this data from Firestore and filter it.
  const foodItems = mockFood.filter(dish => dish.venueName === restaurantName);

  if (foodItems.length === 0) {
    return (
      <Card className="flex flex-col items-center justify-center py-20 text-center">
          <h3 className="text-xl font-semibold font-headline">No dishes logged for {restaurantName} yet.</h3>
          <p className="text-muted-foreground mt-2">Add your first dish to get started!</p>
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
            <TableHead>Dish</TableHead>
            <TableHead>Rating</TableHead>
            <TableHead className="hidden md:table-cell">Added</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {foodItems.map((food) => (
            <TableRow key={food.id}>
              <TableCell className="hidden sm:table-cell">
                <Image
                  alt={food.dishName}
                  className="aspect-video rounded-md object-cover"
                  height="64"
                  src={food.photoUrl}
                  width="96"
                  data-ai-hint="food dish"
                />
              </TableCell>
              <TableCell className="font-medium">
                <div className="font-bold">{food.dishName}</div>
              </TableCell>
              <TableCell>
                 <div className="flex items-center gap-1" title={`${food.rating} out of 5`}>
                  {Array.from({ length: 5 }, (_, i) => (
                    <span
                      key={i}
                      className={
                        i < Math.round(food.rating)
                          ? "text-amber-400"
                          : "text-gray-300"
                      }
                    >
                      ⭐
                    </span>
                  ))}
                </div>
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {food.addedAt}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
